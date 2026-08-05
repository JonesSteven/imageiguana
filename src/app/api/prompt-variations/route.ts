import { NextRequest, NextResponse } from "next/server";
import { GeminiError, runTextGeneration } from "@/lib/gemini";
import { buildVariationSystemPrompt, parseVariations } from "@/lib/promptVariations";
import { withTextThrottle } from "@/lib/throttle";
import { promptVariationsSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Expand a source prompt into N varied prompts via the text model. */
async function handler(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = promptVariationsSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }
  const { prompt, count, mode } = parsed.data;

  try {
    const raw = await runTextGeneration({
      prompt,
      system: buildVariationSystemPrompt(mode, count),
    });
    return NextResponse.json({ variations: parseVariations(raw, count) });
  } catch (err) {
    const message =
      err instanceof GeminiError && err.code === "RATE_LIMITED"
        ? "The text model is rate-limited right now — try again in a moment"
        : err instanceof Error
          ? err.message
          : "Variation generation failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export const POST = withTextThrottle(handler);
