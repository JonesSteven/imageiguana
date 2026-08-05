import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeJob } from "@/lib/serialize";
import { deleteDataFile } from "@/lib/storage";
import { applyTagDiff, diffTags } from "@/lib/tags";
import { patchConversationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: {
      jobs: {
        // id tiebreaker: batch-created jobs share one transaction timestamp.
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          images: { orderBy: { outputIndex: "asc" } },
          referenceImages: { include: { upload: true }, orderBy: { order: "asc" } },
        },
      },
    },
  });
  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  return NextResponse.json({
    id: conversation.id,
    title: conversation.title,
    model: conversation.model,
    status: conversation.status,
    settings: JSON.parse(conversation.settingsJson),
    tags: JSON.parse(conversation.tagsJson),
    lastInteractionId: conversation.lastInteractionId,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
    turns: conversation.jobs.map((job) => ({
      ...serializeJob(job),
      referenceImages: job.referenceImages.map((r) => ({
        id: r.upload.id,
        url: `/api/uploads/${r.upload.id}`,
        originalName: r.upload.originalName,
        role: r.role,
        label: r.label,
      })),
    })),
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const parsed = patchConversationSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  const existing = await prisma.conversation.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  const data = {
    ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.settings !== undefined
      ? { settingsJson: JSON.stringify(parsed.data.settings) }
      : {}),
    ...(parsed.data.tags !== undefined ? { tagsJson: JSON.stringify(parsed.data.tags) } : {}),
  };

  let conversation;
  if (parsed.data.tags !== undefined) {
    // Copy & sync: propagate the tag diff to every image in the conversation,
    // preserving tags each image gained or lost individually. Atomic so
    // conversation and image tags can't diverge.
    const { added, removed } = diffTags(JSON.parse(existing.tagsJson), parsed.data.tags);
    const images =
      added.length > 0 || removed.length > 0
        ? await prisma.image.findMany({
            where: { conversationId: id },
            select: { id: true, tagsJson: true },
          })
        : [];
    conversation = await prisma.$transaction(async (tx) => {
      for (const img of images) {
        const nextJson = JSON.stringify(applyTagDiff(JSON.parse(img.tagsJson), added, removed));
        if (nextJson !== img.tagsJson) {
          await tx.image.update({ where: { id: img.id }, data: { tagsJson: nextJson } });
        }
      }
      return tx.conversation.update({ where: { id }, data });
    });
  } else {
    conversation = await prisma.conversation.update({ where: { id }, data });
  }

  return NextResponse.json({
    id: conversation.id,
    title: conversation.title,
    status: conversation.status,
    settings: JSON.parse(conversation.settingsJson),
    tags: JSON.parse(conversation.tagsJson),
  });
}

/** Permanently delete a conversation, its jobs, and its images (files too). */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const existing = await prisma.conversation.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  const active = await prisma.job.count({
    where: { conversationId: id, status: { in: ["pending", "running"] } },
  });
  if (active > 0) {
    return NextResponse.json(
      { error: "Wait for the running generation to finish before deleting" },
      { status: 409 }
    );
  }

  const images = await prisma.image.findMany({
    where: { conversationId: id },
    select: { filePath: true, thumbPath: true },
  });
  // Images first (they RESTRICT job/conversation deletion), then the
  // conversation (jobs + reference links cascade; uploads are kept). Storage
  // cleanup is best-effort after the DB commit.
  await prisma.$transaction([
    prisma.image.deleteMany({ where: { conversationId: id } }),
    prisma.conversation.delete({ where: { id } }),
  ]);
  for (const img of images) {
    await deleteDataFile(img.filePath);
    if (img.thumbPath) await deleteDataFile(img.thumbPath);
  }
  return NextResponse.json({ deleted: true, images: images.length });
}
