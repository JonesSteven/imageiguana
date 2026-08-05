import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { fileResponse, readDataFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const image = await prisma.image.findUnique({ where: { id } });
  if (!image) return NextResponse.json({ error: "Image not found" }, { status: 404 });
  try {
    if (image.thumbPath) {
      return fileResponse(await readDataFile(image.thumbPath), "image/webp");
    }
    // Thumbnail generation failed at creation time — serve the original.
    return fileResponse(await readDataFile(image.filePath), image.mimeType);
  } catch {
    return NextResponse.json({ error: "File missing from storage" }, { status: 404 });
  }
}
