import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { enqueue } from "@/lib/jobs/runner";
import { maxPendingJobs } from "@/lib/limits";
import { generateRequestSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = generateRequestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: issue?.message ?? "Invalid request", field: issue?.path.join(".") },
      { status: 400 }
    );
  }
  const data = parsed.data;

  const conversation = await prisma.conversation.findUnique({
    where: { id: data.conversationId },
  });
  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const previousInteractionId =
    data.continueConversation && conversation.lastInteractionId
      ? conversation.lastInteractionId
      : null;

  // Chained turns are strictly sequential, so fan-out (and keyframe pairs,
  // which chain internally) only applies to independent generations —
  // checked against the *resolved* chain intent.
  if ((data.variants > 1 || data.variantPrompts || data.endPrompt) && previousInteractionId) {
    return NextResponse.json(
      { error: "Variants and keyframe pairs can only be generated when not continuing the conversation" },
      { status: 400 }
    );
  }

  // Interaction chains are sequential: a chained turn must wait for the
  // previous turn in the same conversation to finish.
  if (previousInteractionId) {
    const activeInConversation = await prisma.job.count({
      where: {
        conversationId: conversation.id,
        status: { in: ["pending", "running"] },
      },
    });
    if (activeInConversation > 0) {
      return NextResponse.json(
        { error: "A generation is already running in this conversation. Wait for it to finish, or turn off \"continue conversation\" to run an independent generation." },
        { status: 409 }
      );
    }
  }

  // Resolve the library prompt this draft came from, if any. A template
  // deleted between seeding and sending simply drops the association.
  const template = data.promptTemplateId
    ? await prisma.promptTemplate.findUnique({ where: { id: data.promptTemplateId } })
    : null;

  const uploadIds = data.references.map((r) => r.uploadId);
  const uploads = await prisma.upload.findMany({
    where: { id: { in: uploadIds } },
  });
  if (uploads.length !== uploadIds.length) {
    // Also rejects duplicate uploadIds, which the join table's PK forbids.
    return NextResponse.json({ error: "One or more reference uploads were not found or duplicated" }, { status: 400 });
  }

  // One prompt per job: identical for plain ×N, distinct for varied prompts.
  const prompts = data.variantPrompts ?? Array.from({ length: data.variants }, () => data.prompt);
  const batchId = prompts.length > 1 || data.endPrompt ? randomUUID() : null;

  // Global cost circuit-breaker: cap the total unfinished queue so a loop can't
  // enqueue an unbounded (billable) backlog. This is advisory, not an invariant
  // — two concurrent requests can both pass, overshooting by at most one batch
  // (<=5 jobs), which is acceptable for a single-user app.
  const jobsToCreate = prompts.length + (data.endPrompt ? 1 : 0);
  const cap = maxPendingJobs();
  const activeJobs = await prisma.job.count({
    where: { status: { in: ["pending", "running"] } },
  });
  if (activeJobs + jobsToCreate > cap) {
    return NextResponse.json(
      { error: `Too many generations queued (${activeJobs} unfinished, limit ${cap}). Wait for some to finish or cancel them.` },
      { status: 429 }
    );
  }

  const jobs = await prisma.$transaction(async (tx) => {
    const created = [];
    for (const prompt of prompts) {
      created.push(
        await tx.job.create({
          data: {
            conversationId: conversation.id,
            batchId,
            prompt,
            promptTemplateId: template?.id ?? null,
            promptTemplateName: template?.name ?? null,
            promptCustomized: template ? prompt.trim() !== template.text.trim() : false,
            paramsJson: JSON.stringify(data.params),
            previousInteractionId,
            referenceImages: {
              create: data.references.map((ref, order) => ({
                uploadId: ref.uploadId,
                order,
                role: ref.role,
                label: ref.label ?? null,
              })),
            },
          },
        })
      );
    }
    if (data.endPrompt) {
      // Keyframe pair: the end frame waits for the start frame and chains
      // from its interaction (stamped when the start frame succeeds). No
      // refs — visual continuity comes from the chain.
      created.push(
        await tx.job.create({
          data: {
            conversationId: conversation.id,
            batchId,
            dependsOnJobId: created[0].id,
            prompt: data.endPrompt,
            paramsJson: JSON.stringify(data.params),
          },
        })
      );
    }
    // Remember the last-used model + settings so reopening the conversation
    // restores them.
    await tx.conversation.update({
      where: { id: conversation.id },
      data: { model: data.params.model, settingsJson: JSON.stringify(data.params) },
    });
    return created;
  });

  enqueue();
  return NextResponse.json({ jobId: jobs[0].id, jobIds: jobs.map((j) => j.id) }, { status: 202 });
}
