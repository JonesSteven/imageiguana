import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeImage } from "@/lib/serialize";
import { deleteDataFile } from "@/lib/storage";
import { applyTagDiff } from "@/lib/tags";
import { bulkImageSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Bulk gallery actions: delete, star/unstar, add/remove one tag. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = bulkImageSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }
  const { ids, action } = parsed.data;
  const tag = parsed.data.tag?.trim();

  if (action === "delete") {
    const images = await prisma.image.findMany({
      where: { id: { in: ids } },
      select: { id: true, filePath: true, thumbPath: true },
    });
    // DB first (source of truth), storage cleanup best-effort after.
    await prisma.image.deleteMany({ where: { id: { in: images.map((i) => i.id) } } });
    for (const img of images) {
      await deleteDataFile(img.filePath);
      if (img.thumbPath) await deleteDataFile(img.thumbPath);
    }
    return NextResponse.json({ deleted: images.length });
  }

  if (action === "star" || action === "unstar") {
    await prisma.image.updateMany({
      where: { id: { in: ids } },
      data: { starred: action === "star" },
    });
  } else {
    // addTag / removeTag: read-modify-write each row's tag list.
    const images = await prisma.image.findMany({
      where: { id: { in: ids } },
      select: { id: true, tagsJson: true },
    });
    await prisma.$transaction(async (tx) => {
      for (const img of images) {
        const next = JSON.stringify(
          applyTagDiff(
            JSON.parse(img.tagsJson),
            action === "addTag" ? [tag!] : [],
            action === "removeTag" ? [tag!] : []
          )
        );
        if (next !== img.tagsJson) {
          await tx.image.update({ where: { id: img.id }, data: { tagsJson: next } });
        }
      }
    });
  }

  const updated = await prisma.image.findMany({ where: { id: { in: ids } } });
  return NextResponse.json({ images: updated.map(serializeImage) });
}
