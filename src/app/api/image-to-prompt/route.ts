import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { GeminiError, runTextGeneration } from "@/lib/gemini";
import {
  IMAGE_TO_PROMPT_INSTRUCTION,
  IMAGE_TO_PROMPT_SYSTEM,
  parseImageToPrompt,
} from "@/lib/imageToPrompt";
import { readDataFile } from "@/lib/storage";
import { withTextThrottle } from "@/lib/throttle";
import { imageToPromptSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Reverse prompt engineering: describe a stored image (generated or an
 * uploaded reference) as a prompt that would re-create it.
 */
async function handler(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = imageToPromptSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  const row = parsed.data.imageId
    ? await prisma.image.findUnique({ where: { id: parsed.data.imageId } })
    : await prisma.upload.findUnique({ where: { id: parsed.data.uploadId! } });
  if (!row) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  let base64: string;
  try {
    const original = await readDataFile(row.filePath);
    // The model only describes the image — a modest JPEG keeps tokens low.
    const scaled = await sharp(original)
      .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    base64 = scaled.toString("base64");
  } catch {
    return NextResponse.json({ error: "File missing from storage" }, { status: 404 });
  }

  try {
    const raw = await runTextGeneration({
      prompt: IMAGE_TO_PROMPT_INSTRUCTION,
      system: IMAGE_TO_PROMPT_SYSTEM,
      image: { mimeType: "image/jpeg", base64 },
    });
    return NextResponse.json({ prompt: parseImageToPrompt(raw) });
  } catch (err) {
    const message =
      err instanceof GeminiError && err.code === "RATE_LIMITED"
        ? "The vision model is rate-limited right now — try again in a moment"
        : err instanceof Error
          ? err.message
          : "Image analysis failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export const POST = withTextThrottle(handler);
