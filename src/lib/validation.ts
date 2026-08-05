import { z } from "zod";
import { VARIATION_MODES } from "./promptVariations";
import {
  ASPECT_RATIOS,
  IMAGE_SIZES,
  MODEL_CAPS,
  MODEL_IDS,
  REFERENCE_ROLES,
  SEARCH_TYPES,
  THINKING_LEVELS,
  type ModelId,
  type SearchType,
} from "./models";

// Must stay below experimental.proxyClientMaxBodySize in next.config.ts, or the
// proxy silently truncates uploads before this check runs.
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const UPLOAD_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"];

const paramsSchema = z.object({
  model: z.enum(MODEL_IDS as [ModelId, ...ModelId[]]),
  aspectRatio: z.enum(ASPECT_RATIOS),
  imageSize: z.enum(IMAGE_SIZES),
  thinkingLevel: z.enum(THINKING_LEVELS),
  // searchTypes may be empty: models without grounding support clamp to [].
  // "At least one type" is enforced in superRefine only when grounding is on.
  grounding: z.object({
    enabled: z.boolean(),
    searchTypes: z.array(z.enum(SEARCH_TYPES)),
  }),
  youtubeUrl: z
    .string()
    .url()
    .refine(
      (u) => /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u),
      "Must be a YouTube URL"
    )
    .optional(),
});

export const generateRequestSchema = z
  .object({
    conversationId: z.string().min(1),
    prompt: z.string().min(1, "Prompt is required").max(32_000),
    // Library prompt this draft was seeded from; the server snapshots its
    // name and computes whether the sent text was customized.
    promptTemplateId: z.string().min(1).optional(),
    // Variant fan-out: number of independent jobs to create for this prompt.
    variants: z.number().int().min(1).max(4).default(1),
    // Prompt-varied fan-out: one job per prompt (from the Vary flow).
    variantPrompts: z.array(z.string().min(1).max(32_000)).min(2).max(4).optional(),
    // Keyframe pair: the end frame's prompt, generated as a chained edit of
    // the start frame (this request's `prompt`).
    endPrompt: z.string().min(1).max(32_000).optional(),
    params: paramsSchema,
    references: z
      .array(
        z.object({
          uploadId: z.string().min(1),
          role: z.enum(REFERENCE_ROLES).default("object"),
          label: z.string().max(200).optional(),
        })
      )
      .max(14)
      .default([]),
    continueConversation: z.boolean().default(true),
  })
  .superRefine((req, ctx) => {
    // The three fan-out shapes are mutually exclusive.
    const shapes = [req.variants > 1, Boolean(req.variantPrompts), Boolean(req.endPrompt)];
    if (shapes.filter(Boolean).length > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["variants"],
        message: "Choose one of: variant count, varied prompts, or a keyframe pair",
      });
    }
    const caps = MODEL_CAPS[req.params.model];
    if (!(caps.sizes as readonly string[]).includes(req.params.imageSize)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["params", "imageSize"],
        message: `${caps.label} supports sizes: ${caps.sizes.join(", ")}`,
      });
    }
    if (!(caps.thinking as readonly string[]).includes(req.params.thinkingLevel)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["params", "thinkingLevel"],
        message: `${caps.label} supports thinking levels: ${caps.thinking.join(", ")}`,
      });
    }
    if (req.params.grounding.enabled) {
      if (caps.searchTypes.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["params", "grounding"],
          message: `${caps.label} does not support Google Search grounding`,
        });
      } else if (req.params.grounding.searchTypes.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["params", "grounding", "searchTypes"],
          message: "Select at least one search type for grounding",
        });
      } else {
        const unsupported = req.params.grounding.searchTypes.filter(
          (t) => !(caps.searchTypes as readonly SearchType[]).includes(t)
        );
        if (unsupported.length > 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["params", "grounding", "searchTypes"],
            message: `${caps.label} supports only: ${caps.searchTypes.join(", ")}`,
          });
        }
      }
    }
    if (req.params.youtubeUrl && !caps.videoInput) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["params", "youtubeUrl"],
        message: `${caps.label} does not support video-to-image input`,
      });
    }
    const budgets = caps.referenceBudgets;
    if (req.references.length > budgets.total) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["references"],
        message: `${caps.label} supports at most ${budgets.total} reference images`,
      });
    }
    for (const role of REFERENCE_ROLES) {
      const cap: number = budgets[role];
      const count = req.references.filter((r) => r.role === role).length;
      if (count > cap) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["references"],
          message:
            cap === 0
              ? `${caps.label} does not support ${role} references`
              : `${caps.label} supports at most ${cap} ${role} reference${cap === 1 ? "" : "s"}`,
        });
      }
    }
  });

export type GenerateRequest = z.infer<typeof generateRequestSchema>;

export const createConversationSchema = z.object({
  model: z.enum(MODEL_IDS as [ModelId, ...ModelId[]]).optional(),
  title: z.string().min(1).max(200).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Shared tag-list shape. Double quotes are banned so the gallery's tag filter
 * (tagsJson contains `"<tag>"`) can never false-positive.
 */
export const tagsSchema = z
  .array(
    z
      .string()
      .min(1)
      .max(50)
      .regex(/^[^"]*$/, 'Tags may not contain "')
  )
  .max(20);

export const patchConversationSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  status: z.enum(["active", "abandoned"]).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  tags: tagsSchema.optional(),
});

export const imageToPromptSchema = z
  .object({
    imageId: z.string().min(1).optional(),
    uploadId: z.string().min(1).optional(),
  })
  .superRefine((req, ctx) => {
    if (Boolean(req.imageId) === Boolean(req.uploadId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["imageId"],
        message: "Provide exactly one of imageId or uploadId",
      });
    }
  });

export const promptVariationsSchema = z.object({
  prompt: z.string().min(1, "Prompt is required").max(32_000),
  count: z.number().int().min(2).max(4),
  mode: z.enum(VARIATION_MODES),
});

export const patchImageSchema = z.object({
  tags: tagsSchema.optional(),
  starred: z.boolean().optional(),
});

export const bulkImageSchema = z
  .object({
    ids: z.array(z.string().min(1)).min(1).max(200),
    action: z.enum(["delete", "star", "unstar", "addTag", "removeTag"]),
    tag: z
      .string()
      .min(1)
      .max(50)
      .regex(/^[^"]*$/, 'Tags may not contain "')
      .optional(),
  })
  .superRefine((req, ctx) => {
    if ((req.action === "addTag" || req.action === "removeTag") && !req.tag?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tag"],
        message: "A tag is required for tag actions",
      });
    }
  });

const promptAnswersSchema = z.record(
  z.string(),
  z.object({
    selected: z.array(z.string().max(500)).default([]),
    custom: z.string().max(4000).optional(),
  })
);

export const createPromptSchema = z.object({
  name: z.string().min(1, "Name is required").max(200),
  tags: tagsSchema.default([]),
  answers: promptAnswersSchema.default({}),
  text: z.string().max(32_000),
  customized: z.boolean().default(false),
});

export const patchPromptSchema = createPromptSchema.partial();
