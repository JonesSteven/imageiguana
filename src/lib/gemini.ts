import { GoogleGenAI } from "@google/genai";
import { OUTPUT_MIME, type GenerationParams } from "./models";

const globalForGenAI = globalThis as unknown as { genai?: GoogleGenAI };

export function getGenAI(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not set");
  }
  globalForGenAI.genai ??= new GoogleGenAI({});
  return globalForGenAI.genai;
}

export interface InteractionInput {
  prompt: string;
  referenceImages: { mimeType: string; base64: string }[];
  youtubeUrl?: string;
  previousInteractionId?: string;
  params: GenerationParams;
  timeoutMs?: number;
}

// Text model for auxiliary tasks (prompt variation); not an image model.
// The rolling alias always resolves to the current lite text model, so it
// survives Google's model retirements.
export const TEXT_MODEL = "gemini-flash-lite-latest";

/**
 * Plain text generation (JSON output) with the shared client, optionally
 * grounded on one input image (vision). Distinct from the interactions API
 * used for image generation: `models.generateContent` takes one camelCase
 * params object, with the timeout inside config.httpOptions.
 */
export async function runTextGeneration(opts: {
  prompt: string;
  system: string;
  image?: { mimeType: string; base64: string };
  timeoutMs?: number;
}): Promise<string> {
  const ai = getGenAI();
  try {
    const res = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: opts.image
        ? [
            { inlineData: { mimeType: opts.image.mimeType, data: opts.image.base64 } },
            { text: opts.prompt },
          ]
        : opts.prompt,
      config: {
        systemInstruction: opts.system,
        responseMimeType: "application/json",
        temperature: 1.0,
        httpOptions: { timeout: opts.timeoutMs ?? 60_000 },
      },
    });
    return res.text ?? "";
  } catch (err) {
    // hadPreviousInteraction=false: the EXPIRED_CHAIN branch can't fire.
    throw mapError(err, false);
  }
}

export interface InteractionOutputBlock {
  type: "text" | "image";
  text?: string;
  imageData?: Buffer;
  imageMime?: string;
}

export interface InteractionResult {
  interactionId: string;
  blocks: InteractionOutputBlock[];
}

export type GeminiErrorCode =
  | "EXPIRED_CHAIN"
  | "CHAIN_TRANSIENT"
  | "RATE_LIMITED"
  | "INVALID_REQUEST"
  | "NO_IMAGE"
  | "TIMEOUT"
  | "SERVER_ERROR"
  | "UNKNOWN";

export class GeminiError extends Error {
  constructor(
    public code: GeminiErrorCode,
    message: string,
    public retryable = false
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

type ContentBlock = {
  type?: string;
  text?: string;
  data?: string;
  mime_type?: string;
  uri?: string;
};

export function mapError(err: unknown, hadPreviousInteraction: boolean): GeminiError {
  if (err instanceof GeminiError) return err;
  if (err instanceof Error && (err.name === "AbortError" || /timed? ?out/i.test(err.message))) {
    return new GeminiError("TIMEOUT", "Generation timed out", true);
  }
  // The SDK throws several error classes (ApiError, BadRequestError, …) that
  // don't share a common base we can rely on; all carry a numeric `status`.
  const status = (err as { status?: unknown })?.status;
  if (err instanceof Error && typeof status === "number") {
    const msg = err.message ?? "";
    // Params are pre-validated against the live capability matrix, so a 400
    // "invalid argument" on a chained request almost always means the
    // previous interaction has expired server-side (free tier: 1 day).
    if (
      hadPreviousInteraction &&
      (status === 404 ||
        ((status === 400 || status === 422) &&
          /interaction|invalid argument|not found|expired/i.test(msg)))
    ) {
      return new GeminiError(
        "EXPIRED_CHAIN",
        `The previous conversation state is no longer available on Google's servers. Start a fresh generation, optionally using a saved image as a reference. (API said: ${msg.slice(0, 200)})`,
        false
      );
    }
    if (status === 429) {
      return new GeminiError("RATE_LIMITED", "Rate limited by the Gemini API — try again shortly.", true);
    }
    if (status >= 500) {
      return new GeminiError("SERVER_ERROR", `Gemini API server error (${status}): ${msg}`, true);
    }
    if (status >= 400) {
      return new GeminiError("INVALID_REQUEST", `Gemini API rejected the request: ${msg}`, false);
    }
  }
  const message = err instanceof Error ? err.message : String(err);
  return new GeminiError("UNKNOWN", message, false);
}

/** True if the interaction is still retrievable server-side. Errs on the side
 * of "exists" (→ retry) for anything other than a definitive 404. */
async function interactionExists(ai: GoogleGenAI, id: string): Promise<boolean> {
  try {
    await ai.interactions.get(id, null, { timeout_ms: 30_000 });
    return true;
  } catch (err) {
    return (err as { status?: unknown })?.status !== 404;
  }
}

/**
 * Runs one image-generation interaction and returns the ordered output blocks
 * (text + images). Interaction-scoped params (response_format, tools,
 * generation_config) are sent on every call, as the API requires.
 */
export async function runInteraction(req: InteractionInput): Promise<InteractionResult> {
  const ai = getGenAI();
  const { params } = req;

  const input: Record<string, unknown>[] = [{ type: "text", text: req.prompt }];
  for (const ref of req.referenceImages) {
    input.push({ type: "image", mime_type: ref.mimeType, data: ref.base64 });
  }
  if (req.youtubeUrl) {
    input.push({ type: "video", uri: req.youtubeUrl });
  }

  let interaction;
  try {
    interaction = await ai.interactions.create(
      {
        model: params.model,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: input as any,
        previous_interaction_id: req.previousInteractionId,
        response_format: {
          type: "image",
          mime_type: OUTPUT_MIME,
          aspect_ratio: params.aspectRatio,
          image_size: params.imageSize,
        },
        tools: params.grounding.enabled
          ? [{ type: "google_search", search_types: [...params.grounding.searchTypes] }]
          : undefined,
        generation_config:
          params.thinkingLevel === "default"
            ? undefined
            : { thinking_level: params.thinkingLevel },
      },
      { timeout_ms: req.timeoutMs ?? 10 * 60 * 1000 }
    );
  } catch (err) {
    const mapped = mapError(err, Boolean(req.previousInteractionId));
    // A chained request can 404 transiently even though the previous
    // interaction still exists (observed with high-res Pro turns). Verify
    // before declaring the chain expired: if the previous turn is still
    // retrievable, this is a retryable server flake, not expiry.
    if (mapped.code === "EXPIRED_CHAIN" && req.previousInteractionId) {
      if (await interactionExists(ai, req.previousInteractionId)) {
        throw new GeminiError(
          "CHAIN_TRANSIENT",
          "Google's image service transiently failed to continue this conversation (the previous turn still exists). This usually resolves on retry.",
          true
        );
      }
    }
    throw mapped;
  }

  const blocks: InteractionOutputBlock[] = [];
  const steps = (interaction.steps ?? []) as { type?: string; content?: ContentBlock[] }[];
  for (const step of steps) {
    if (step.type !== "model_output" || !step.content) continue;
    for (const block of step.content) {
      if (block.type === "text" && block.text) {
        blocks.push({ type: "text", text: block.text });
      } else if (block.type === "image" && block.data) {
        blocks.push({
          type: "image",
          imageData: Buffer.from(block.data, "base64"),
          imageMime: block.mime_type ?? OUTPUT_MIME,
        });
      }
    }
  }

  // Fallback for responses where steps carry no image but output_image does.
  if (!blocks.some((b) => b.type === "image") && interaction.output_image?.data) {
    blocks.push({
      type: "image",
      imageData: Buffer.from(interaction.output_image.data, "base64"),
      imageMime: interaction.output_image.mime_type ?? OUTPUT_MIME,
    });
  }

  if (!blocks.some((b) => b.type === "image")) {
    const text =
      blocks
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n") ||
      interaction.output_text ||
      "";
    throw new GeminiError(
      "NO_IMAGE",
      text
        ? `The model returned no image. Its response: ${text.slice(0, 2000)}`
        : "The model returned no image (the request may have been blocked).",
      false
    );
  }

  return { interactionId: interaction.id, blocks };
}
