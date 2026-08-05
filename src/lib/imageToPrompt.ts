/**
 * Reverse prompt engineering: describe an image as the generation prompt
 * that would re-create it. Pure prompt text and response parsing; the
 * vision call lives in the /api/image-to-prompt route.
 */

export const IMAGE_TO_PROMPT_SYSTEM = [
  "You are an expert image-generation prompt engineer. Given an image, write ONE complete, self-contained prompt that would re-create it as faithfully as possible.",
  "Cover, in flowing descriptive sentences (not keyword lists):",
  "- the subject and what it is doing",
  "- the setting and environment",
  "- the style, medium, and realism qualifiers (photorealistic, illustration, film stock, grain, render style…)",
  "- the lighting and time of day",
  "- the color palette and mood",
  "- the camera work: angle, shot type, lens or focal impression, focus and depth of field",
  "- the composition and framing",
  "- any distinctive details that define the image",
  "Describe only what is visible — do not invent names, brands, or backstory.",
  'Respond as JSON: {"prompt": "..."} and nothing else.',
].join("\n");

export const IMAGE_TO_PROMPT_INSTRUCTION =
  "Write the generation prompt that re-creates this image.";

/** Parse the model's JSON response into a trimmed, non-empty prompt. */
export function parseImageToPrompt(raw: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The vision model did not return valid JSON");
  }
  const prompt = (parsed as { prompt?: unknown })?.prompt;
  if (typeof prompt !== "string" || !prompt.trim()) {
    throw new Error("The vision model did not return a prompt");
  }
  return prompt.trim();
}
