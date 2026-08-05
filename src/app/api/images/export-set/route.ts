import { NextRequest, NextResponse } from "next/server";
import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { buildManifest, orderedUniqueIds, shotFilename, type ShotEntry } from "@/lib/exportSet";
import { readDataFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const exportSetSchema = z.object({
  // Request order defines shot order.
  ids: z.array(z.string().min(1)).min(1).max(200),
});

/** Download the given images as an ordered zip (shot-01… + prompts.txt). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = exportSetSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  const ids = orderedUniqueIds(parsed.data.ids);
  const rows = await prisma.image.findMany({ where: { id: { in: ids } } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const images = ids.flatMap((id) => byId.get(id) ?? []);
  if (images.length === 0) {
    return NextResponse.json({ error: "No matching images" }, { status: 404 });
  }

  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;

  // Pull one image per invocation so a client that reads the response slowly
  // (or not at all) never forces the whole set into memory at once — the stream
  // only advances when its output queue drains.
  const manifest: ShotEntry[] = [];
  let zip: Zip;
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((err, chunk, final) => {
        if (err) {
          controller.error(err);
          return;
        }
        controller.enqueue(chunk);
        if (final) controller.close();
      });
    },
    async pull(controller) {
      try {
        // Advance past any images whose file is missing so the stream always
        // makes progress within a single pull().
        while (index < images.length) {
          const img = images[index++];
          const filename = shotFilename(index - 1, img.prompt, img.mimeType);
          let data: Buffer;
          try {
            data = await readDataFile(img.filePath);
          } catch {
            continue; // file missing from storage — skip, keep the rest
          }
          manifest.push({
            filename,
            model: img.model,
            width: img.width,
            height: img.height,
            prompt: img.prompt,
          });
          // Store, don't deflate: the images are already compressed.
          const entry = new ZipPassThrough(filename);
          zip.add(entry);
          entry.push(new Uint8Array(data), true);
          return;
        }
        // All images consumed: append the manifest and close the archive once.
        const txt = new ZipDeflate("prompts.txt");
        zip.add(txt);
        txt.push(new TextEncoder().encode(buildManifest(manifest)), true);
        zip.end();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="shot-set-${stamp}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
