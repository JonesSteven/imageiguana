import type { ImageSize, ModelId } from "./models";

/**
 * Estimated USD cost per generated image, by model and output size.
 *
 * These are ESTIMATES for the usage dashboard, not billing data. Sourced from
 * public pricing trackers (aifreeapi.com, laozhang.ai, curlscape.com) — last
 * verified 2026-08-03. Values marked "interpolated" had no published number
 * for that size tier. Update this table when Google changes pricing:
 * https://ai.google.dev/pricing
 */
export const PRICING_LAST_VERIFIED = "2026-08-03";

const PRICING: Record<ModelId, Partial<Record<ImageSize, number>>> = {
  "gemini-3-pro-image": {
    "512": 0.134, // 1K rate; no separate 512 price published
    "1K": 0.134,
    "2K": 0.134,
    "4K": 0.24,
  },
  "gemini-3.1-flash-image": {
    "512": 0.045,
    "1K": 0.067, // interpolated between published 512 and 4K rates
    "2K": 0.1, // interpolated
    "4K": 0.15,
  },
  "gemini-3.1-flash-lite-image": {
    "512": 0.0336, // 1K rate; no separate 512 price published
    "1K": 0.0336,
  },
  "gemini-2.5-flash-image": {
    "512": 0.039, // flat per-image rate
    "1K": 0.039,
    "2K": 0.039,
    "4K": 0.039,
  },
};

/** Estimated USD for one generated image; null when the combo is unknown. */
export function estimateImageCost(model: string, imageSize: string): number | null {
  return PRICING[model as ModelId]?.[imageSize as ImageSize] ?? null;
}
