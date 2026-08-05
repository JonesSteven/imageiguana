import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializePrompt } from "@/lib/serialize";
import { createPromptSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const tag = req.nextUrl.searchParams.get("tag");
  const q = req.nextUrl.searchParams.get("q")?.toLowerCase();
  const rows = await prisma.promptTemplate.findMany({ orderBy: { updatedAt: "desc" } });
  const prompts = rows.map(serializePrompt).filter((p) => {
    if (tag && !p.tags.includes(tag)) return false;
    if (q && !p.name.toLowerCase().includes(q) && !p.text.toLowerCase().includes(q)) return false;
    return true;
  });
  return NextResponse.json(prompts);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createPromptSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }
  const data = parsed.data;
  const prompt = await prisma.promptTemplate.create({
    data: {
      name: data.name,
      tagsJson: JSON.stringify(data.tags),
      answersJson: JSON.stringify(data.answers),
      text: data.text,
      customized: data.customized,
    },
  });
  return NextResponse.json(serializePrompt(prompt), { status: 201 });
}
