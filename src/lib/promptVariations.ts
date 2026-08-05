/**
 * Prompt-variation generation for video-seed image sets: expand one source
 * prompt into N purposefully varied prompts along a single dimension. Pure
 * prompt-building and response-parsing; the network call lives in the route.
 */

export const VARIATION_MODES = ["camera", "moments", "poses", "free"] as const;
export type VariationMode = (typeof VARIATION_MODES)[number];

export const VARIATION_MODE_META: Record<VariationMode, { label: string; hint: string }> = {
  camera: {
    label: "Camera angles",
    hint: "Same scene from different shot types and angles (wide, medium, close-up, low angle…)",
  },
  moments: {
    label: "Moments in time",
    hint: "The same action at successive beats — before, during, after",
  },
  poses: {
    label: "Poses & expressions",
    hint: "The same subject with different poses, expressions, or gestures",
  },
  free: {
    label: "Free variation",
    hint: "Any tasteful variation while keeping subject and style",
  },
};

const MODE_INSTRUCTIONS: Record<VariationMode, string> = {
  camera:
    "Vary ONLY the camera work: shot type, angle, distance, and framing (e.g. wide establishing shot, medium shot, close-up, low-angle, over-the-shoulder). The scene, subject, action, lighting, and moment in time stay identical.",
  moments:
    "Vary ONLY the moment in time: depict successive beats of the same action or scene, in chronological order (e.g. just before, at the peak, just after). The subject, setting, camera framing, and style stay identical.",
  poses:
    "Vary ONLY the subject's pose, expression, or gesture. The scene, setting, camera framing, lighting, and style stay identical.",
  free:
    "Vary the scene in any tasteful way that would make a compelling set, while keeping the same subject, overall style, and level of realism.",
};

export function buildVariationSystemPrompt(mode: VariationMode, count: number): string {
  return [
    `You rewrite an image-generation prompt into exactly ${count} varied prompts for producing a cohesive set of images (seed frames for video generation).`,
    MODE_INSTRUCTIONS[mode],
    "Rules:",
    "- Each output must be a complete, self-contained image prompt — never reference the other prompts or the original.",
    "- Preserve the subject's identity and every style, realism, medium, and quality qualifier from the source prompt.",
    "- Keep each prompt roughly the same length as the source.",
    `Respond with a JSON array of exactly ${count} strings and nothing else.`,
  ].join("\n");
}

/**
 * Parse the model's JSON response into trimmed, non-empty prompt strings.
 * Tolerates over-generation by slicing to `count`; throws when fewer than
 * two usable prompts come back.
 */
export function parseVariations(raw: string, count: number): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The variation model did not return valid JSON");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("The variation model did not return a list of prompts");
  }
  const prompts = parsed
    .filter((p): p is string => typeof p === "string")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, count);
  if (prompts.length < 2) {
    throw new Error("The variation model returned too few usable prompts");
  }
  return prompts;
}
