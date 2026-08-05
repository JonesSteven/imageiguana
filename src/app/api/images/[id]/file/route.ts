import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { extensionForMime, fileResponse, readDataFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const image = await prisma.image.findUnique({ where: { id } });
  if (!image) return NextResponse.json({ error: "Image not found" }, { status: 404 });
  try {
    const data = await readDataFile(image.filePath);
    const download = new URL(req.url).searchParams.get("download");
    return fileResponse(data, image.mimeType, {
      downloadName: download
        ? `${image.prompt.slice(0, 40).replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "image"}-${image.id.slice(0, 8)}.${extensionForMime(image.mimeType)}`
        : undefined,
    });
  } catch {
    return NextResponse.json({ error: "File missing from storage" }, { status: 404 });
  }
}
