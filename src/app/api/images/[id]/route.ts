import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeImage } from "@/lib/serialize";
import { deleteDataFile } from "@/lib/storage";
import { patchImageSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const image = await prisma.image.findUnique({ where: { id } });
  if (!image) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }
  // DB first (source of truth), storage cleanup best-effort after.
  await prisma.image.delete({ where: { id } });
  await deleteDataFile(image.filePath);
  if (image.thumbPath) await deleteDataFile(image.thumbPath);
  return NextResponse.json({ deleted: 1 });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const parsed = patchImageSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }
  const existing = await prisma.image.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }
  const image = await prisma.image.update({
    where: { id },
    data: {
      ...(parsed.data.tags !== undefined ? { tagsJson: JSON.stringify(parsed.data.tags) } : {}),
      ...(parsed.data.starred !== undefined ? { starred: parsed.data.starred } : {}),
    },
  });
  return NextResponse.json(serializeImage(image));
}
