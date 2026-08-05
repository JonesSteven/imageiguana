import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Distinct tags across all images and conversations, sorted. */
export async function GET() {
  const [images, conversations] = await Promise.all([
    prisma.image.findMany({ select: { tagsJson: true } }),
    prisma.conversation.findMany({ select: { tagsJson: true } }),
  ]);
  const tags = new Set<string>();
  for (const row of [...images, ...conversations]) {
    for (const tag of JSON.parse(row.tagsJson) as string[]) tags.add(tag);
  }
  return NextResponse.json({ tags: [...tags].sort((a, b) => a.localeCompare(b)) });
}
