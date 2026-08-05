import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma } from "../db";
import { GeminiError, mapError, runInteraction } from "../gemini";
import { MODEL_CAPS, OUTPUT_MIME, type GenerationParams, type OutputBlock, type ReferenceRole } from "../models";
import { composePrompt, type RefMeta } from "../promptEngine";
import { readDataFile, writeGeneratedImage, writeThumb } from "../storage";

const THUMB_SIZE = 512;

async function persistImage(opts: {
  jobId: string;
  conversationId: string;
  model: string;
  prompt: string;
  interactionId: string;
  outputIndex: number;
  data: Buffer;
  mime: string;
  // Conversation tags at generation time; the image starts with these.
  tagsJson: string;
}): Promise<string> {
  const id = randomUUID();
  const filePath = await writeGeneratedImage(id, opts.mime, opts.data);

  let width: number | null = null;
  let height: number | null = null;
  let thumbPath: string | null = null;
  try {
    const img = sharp(opts.data);
    const meta = await img.metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
    const thumb = await img
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    thumbPath = await writeThumb(id, thumb);
  } catch (err) {
    // A missing thumbnail must never lose a generated image.
    console.error(`Thumbnail generation failed for image ${id}:`, err);
  }

  await prisma.image.create({
    data: {
      id,
      jobId: opts.jobId,
      conversationId: opts.conversationId,
      filePath,
      thumbPath,
      mimeType: opts.mime,
      width,
      height,
      sizeBytes: opts.data.byteLength,
      model: opts.model,
      prompt: opts.prompt,
      interactionId: opts.interactionId,
      outputIndex: opts.outputIndex,
      tagsJson: opts.tagsJson,
    },
  });
  return id;
}

/**
 * Runs fn, retrying retryable failures (rate limits, 5xx, transient chain
 * 404s) with backoff; the longer delays cover the store-propagation window
 * observed on chained high-res requests (~20s).
 */
async function runWithRetries<T>(
  jobId: string,
  hadPreviousInteraction: boolean,
  fn: () => Promise<T>
): Promise<T> {
  const retryDelaysMs = [8_000, 25_000];
  for (let attemptNo = 0; ; attemptNo++) {
    try {
      return await fn();
    } catch (err) {
      const mapped = mapError(err, hadPreviousInteraction);
      if (!mapped.retryable || attemptNo >= retryDelaysMs.length) throw mapped;
      console.log(
        `Job ${jobId}: retryable failure [${mapped.code}], retrying in ${retryDelaysMs[attemptNo] / 1000}s`
      );
      await new Promise((r) => setTimeout(r, retryDelaysMs[attemptNo]));
    }
  }
}

/**
 * Latest generated image in the conversation, downscaled for use as a
 * reference input (full-res references risk the same server-side limits the
 * fallback is working around).
 */
async function loadSeedImage(
  conversationId: string
): Promise<{ mimeType: string; base64: string } | null> {
  const latest = await prisma.image.findFirst({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
  });
  if (!latest) return null;
  try {
    const original = await readDataFile(latest.filePath);
    const scaled = await sharp(original)
      .resize(1536, 1536, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 92 })
      .toBuffer();
    return { mimeType: "image/jpeg", base64: scaled.toString("base64") };
  } catch (err) {
    console.error(`Could not load seed image ${latest.id} for fallback:`, err);
    return null;
  }
}

export async function executeJob(jobId: string): Promise<void> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      referenceImages: { include: { upload: true }, orderBy: { order: "asc" } },
      conversation: { select: { tagsJson: true } },
    },
  });
  if (!job || job.status !== "running") return;

  const params = JSON.parse(job.paramsJson) as GenerationParams;

  try {
    const referenceImages = await Promise.all(
      job.referenceImages.map(async (ref) => ({
        mimeType: ref.upload.mimeType,
        base64: (await readDataFile(ref.upload.filePath)).toString("base64"),
      }))
    );
    const refMetas: RefMeta[] = job.referenceImages.map((ref) => ({
      role: ref.role as ReferenceRole,
      label: ref.label,
    }));
    const enginePrompt = composePrompt(job.prompt, refMetas);
    // The prompt actually sent to Gemini (the fallback path re-composes it).
    let sentPrompt = enginePrompt;

    const attemptChained = () =>
      runInteraction({
        prompt: enginePrompt,
        referenceImages,
        youtubeUrl: params.youtubeUrl,
        previousInteractionId: job.previousInteractionId ?? undefined,
        params,
      });

    let result;
    let usedReferenceFallback = false;
    try {
      result = await runWithRetries(job.id, Boolean(job.previousInteractionId), attemptChained);
    } catch (err) {
      const mapped = err instanceof GeminiError ? err : mapError(err, Boolean(job.previousInteractionId));
      // Google's backend refuses some chained requests outright (observed:
      // chains whose history contains high-res images persistently 404 at
      // >1K output) and chains can genuinely expire. In both cases, fall
      // back to a fresh request seeded with the conversation's latest image
      // as a reference — visual continuity is preserved and the chain gets
      // a new root, so subsequent turns work again.
      const canFallback =
        (mapped.code === "CHAIN_TRANSIENT" || mapped.code === "EXPIRED_CHAIN") &&
        job.previousInteractionId;
      if (!canFallback) throw mapped;
      const seed = await loadSeedImage(job.conversationId);
      if (!seed) throw mapped;
      console.log(`Job ${job.id}: chain unavailable [${mapped.code}]; falling back to reference-seeded generation`);
      // The seed shifts every ordinal by one, so the prompt is re-composed
      // with the seed's meta prepended to keep image numbers accurate.
      const maxRefs = MODEL_CAPS[params.model].referenceBudgets.total;
      const seedMeta: RefMeta = {
        role: "object",
        label: "the previous result in this conversation; edit/continue from this image",
      };
      const fallbackPrompt = composePrompt(
        job.prompt,
        [seedMeta, ...refMetas].slice(0, maxRefs)
      );
      sentPrompt = fallbackPrompt;
      result = await runWithRetries(job.id, false, () =>
        runInteraction({
          prompt: fallbackPrompt,
          referenceImages: [seed, ...referenceImages].slice(0, maxRefs),
          youtubeUrl: params.youtubeUrl,
          params,
        })
      );
      usedReferenceFallback = true;
    }

    const outputBlocks: OutputBlock[] = [];
    if (usedReferenceFallback) {
      outputBlocks.push({
        type: "text",
        text: "ℹ️ Google's service couldn't continue this conversation's chain, so this turn was generated fresh using the previous image as a reference. The conversation continues from here.",
      });
    }
    let outputIndex = 0;
    for (const block of result.blocks) {
      if (block.type === "text" && block.text) {
        outputBlocks.push({ type: "text", text: block.text });
      } else if (block.type === "image" && block.imageData) {
        const imageId = await persistImage({
          jobId: job.id,
          conversationId: job.conversationId,
          model: params.model,
          prompt: job.prompt,
          interactionId: result.interactionId,
          outputIndex: outputIndex++,
          data: block.imageData,
          mime: block.imageMime ?? OUTPUT_MIME,
          tagsJson: job.conversation.tagsJson,
        });
        outputBlocks.push({ type: "image", imageId });
      }
    }

    await prisma.$transaction([
      prisma.job.update({
        where: { id: job.id },
        data: {
          status: "succeeded",
          interactionId: result.interactionId,
          engineeredPrompt: sentPrompt !== job.prompt ? sentPrompt : null,
          outputBlocksJson: JSON.stringify(outputBlocks),
          finishedAt: new Date(),
          // Clear any interim state (e.g. boot reconciliation marked this job
          // interrupted while the old process was still finishing it).
          errorCode: null,
          error: null,
        },
      }),
      prisma.conversation.update({
        where: { id: job.conversationId },
        data: { lastInteractionId: result.interactionId, status: "active" },
      }),
      // Keyframe pairs: stamp waiting end-frame jobs with this interaction so
      // they chain from this result when the runner picks them up.
      prisma.job.updateMany({
        where: { dependsOnJobId: job.id, status: "pending" },
        data: { previousInteractionId: result.interactionId },
      }),
    ]);
  } catch (err) {
    const mapped = err instanceof GeminiError ? err : mapError(err, Boolean(job.previousInteractionId));
    console.error(`Job ${job.id} failed [${mapped.code}]:`, mapped.message);
    await prisma.job.update({
      where: { id: job.id },
      data: {
        status: "failed",
        errorCode: mapped.code,
        error: mapped.message,
        finishedAt: new Date(),
      },
    });
    if (mapped.code === "EXPIRED_CHAIN") {
      await prisma.conversation.update({
        where: { id: job.conversationId },
        data: { status: "stale" },
      });
    }
  }
}
