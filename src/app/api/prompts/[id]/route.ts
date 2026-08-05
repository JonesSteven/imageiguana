import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializePrompt } from "@/lib/serialize";
import { patchPromptSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const prompt = await prisma.promptTemplate.findUnique({ where: { id } });
  if (!prompt) {
    return NextResponse.json({ error: "Prompt not found" }, { status: 404 });
  }
  return NextResponse.json(serializePrompt(prompt));
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const parsed = patchPromptSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }
  const existing = await prisma.promptTemplate.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Prompt not found" }, { status: 404 });
  }
  const data = parsed.data;
  const prompt = await prisma.promptTemplate.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.tags !== undefined ? { tagsJson: JSON.stringify(data.tags) } : {}),
      ...(data.answers !== undefined ? { answersJson: JSON.stringify(data.answers) } : {}),
      ...(data.text !== undefined ? { text: data.text } : {}),
      ...(data.customized !== undefined ? { customized: data.customized } : {}),
    },
  });
  return NextResponse.json(serializePrompt(prompt));
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const existing = await prisma.promptTemplate.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Prompt not found" }, { status: 404 });
  }
  await prisma.promptTemplate.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
