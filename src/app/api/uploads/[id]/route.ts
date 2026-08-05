import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { fileResponse, readDataFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const upload = await prisma.upload.findUnique({ where: { id } });
  if (!upload) return NextResponse.json({ error: "Upload not found" }, { status: 404 });
  try {
    const data = await readDataFile(upload.filePath);
    return fileResponse(data, upload.mimeType);
  } catch {
    return NextResponse.json({ error: "File missing from storage" }, { status: 404 });
  }
}
