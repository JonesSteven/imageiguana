export const IMAGE_SIZES = ["512", "1K", "2K", "4K"] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

export const ASPECT_RATIOS = [
  "1:1",
  "3:2",
  "2:3",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

// The live API accepts only JPEG output (verified: PNG is rejected on all models).
export const OUTPUT_MIME = "image/jpeg";

// "default" means the thinking_level field is omitted from the request.
export const THINKING_LEVELS = ["default", "low", "high"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export const SEARCH_TYPES = ["web_search", "image_search"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

// Reference-image roles. The API has no field for these — they are conveyed
// to the model purely via prompt text (see promptEngine.ts) — but the docs
// give per-model budgets for each kind, which we enforce. "markup" is ours,
// not the docs': the image being edited with drawn annotations (rectangles,
// arrows) showing where the requested change goes. It sorts first so it is
// always "Image 1" in the engineered prompt.
export const REFERENCE_ROLES = ["markup", "object", "character", "style"] as const;
export type ReferenceRole = (typeof REFERENCE_ROLES)[number];

export interface ReferenceBudgets {
  markup: number;
  object: number;
  character: number;
  style: number;
  /** Overall cap across all roles (can be less than the sum of the parts). */
  total: number;
}

export interface ModelCaps {
  label: string;
  description: string;
  sizes: readonly ImageSize[];
  thinking: readonly ThinkingLevel[];
  /** Search grounding types the model accepts; empty = grounding unsupported. */
  searchTypes: readonly SearchType[];
  videoInput: boolean;
  interleaved: boolean;
  /** Per-role reference-image budgets. These are the documented limits; the
   *  API does not actually enforce them, so we do. */
  referenceBudgets: ReferenceBudgets;
  legacy?: boolean;
}

/**
 * Single source of truth for per-model capabilities, verified empirically
 * against the live API (2026-08). Consumed by both the UI (to disable invalid
 * options) and server-side zod validation (to reject invalid combos before a
 * job is created).
 */
export const MODEL_CAPS = {
  "gemini-3.1-flash-lite-image": {
    label: "3.1 Flash Lite",
    description: "Fastest and cheapest; up to 1K, no search grounding",
    sizes: ["512", "1K"],
    thinking: ["default", "high"],
    searchTypes: [],
    videoInput: false,
    interleaved: false,
    referenceBudgets: { markup: 1, object: 14, character: 0, style: 0, total: 14 },
  },
  "gemini-3.1-flash-image": {
    label: "3.1 Flash",
    description: "Versatile generalist; up to 4K, web + image search grounding, video-to-image",
    sizes: ["512", "1K", "2K", "4K"],
    thinking: ["default", "high"],
    searchTypes: ["web_search", "image_search"],
    videoInput: true,
    interleaved: false,
    referenceBudgets: { markup: 1, object: 10, character: 4, style: 0, total: 14 },
  },
  "gemini-3-pro-image": {
    label: "3 Pro",
    description: "Premium quality; up to 4K, web search grounding, interleaved text + images",
    sizes: ["512", "1K", "2K", "4K"],
    thinking: ["default", "low", "high"],
    searchTypes: ["web_search"],
    videoInput: false,
    interleaved: true,
    referenceBudgets: { markup: 1, object: 6, character: 5, style: 3, total: 14 },
  },
  "gemini-2.5-flash-image": {
    label: "2.5 Flash (legacy)",
    description: "Legacy model; up to 4K, no thinking control or grounding",
    sizes: ["512", "1K", "2K", "4K"],
    thinking: ["default"],
    searchTypes: [],
    videoInput: false,
    interleaved: false,
    referenceBudgets: { markup: 1, object: 3, character: 0, style: 0, total: 3 },
    legacy: true,
  },
} as const satisfies Record<string, ModelCaps>;

export type ModelId = keyof typeof MODEL_CAPS;
export const MODEL_IDS = Object.keys(MODEL_CAPS) as ModelId[];
export const DEFAULT_MODEL: ModelId = "gemini-3.1-flash-image";

/** Roles with a non-zero budget on the given model, in display order. */
export function supportedRoles(model: ModelId): ReferenceRole[] {
  const budgets = MODEL_CAPS[model].referenceBudgets;
  return REFERENCE_ROLES.filter((role) => budgets[role] > 0);
}

/**
 * Stable-sort references into canonical role order (markup, objects,
 * characters, styles). The composer displays refs grouped by role, and the prompt
 * engine's "Image N" ordinals follow array order — sorting keeps the two
 * consistent.
 */
export function sortByRole<T extends { role: ReferenceRole }>(refs: T[]): T[] {
  return [...refs].sort(
    (a, b) => REFERENCE_ROLES.indexOf(a.role) - REFERENCE_ROLES.indexOf(b.role)
  );
}

export interface GenerationParams {
  model: ModelId;
  aspectRatio: AspectRatio;
  imageSize: ImageSize;
  thinkingLevel: ThinkingLevel;
  grounding: {
    enabled: boolean;
    searchTypes: SearchType[];
  };
  youtubeUrl?: string;
}

export const DEFAULT_PARAMS: GenerationParams = {
  model: DEFAULT_MODEL,
  aspectRatio: "1:1",
  imageSize: "1K",
  thinkingLevel: "default",
  grounding: { enabled: false, searchTypes: ["web_search", "image_search"] },
};

export type JobStatus = "pending" | "running" | "succeeded" | "failed" | "canceled";
export type ConversationStatus = "active" | "abandoned" | "stale";
export const ACTIVE_JOB_STATUSES: JobStatus[] = ["pending", "running"];

export type OutputBlock =
  | { type: "text"; text: string }
  | { type: "image"; imageId: string };
