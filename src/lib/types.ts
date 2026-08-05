import type {
  ConversationStatus,
  GenerationParams,
  JobStatus,
  OutputBlock,
  ReferenceRole,
} from "./models";
import type { PromptAnswers } from "./promptQuestions";

export interface ImageDto {
  id: string;
  conversationId: string;
  jobId: string;
  fileUrl: string;
  thumbUrl: string;
  downloadUrl: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  model: string;
  prompt: string;
  tags: string[];
  starred: boolean;
  outputIndex: number;
  createdAt: string;
}

export interface UploadDto {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
}

export interface JobDto {
  id: string;
  conversationId: string;
  conversationTitle?: string;
  status: JobStatus;
  /** Groups turns created by one variant fan-out; null for single turns. */
  batchId: string | null;
  /** Keyframe pairs: the start-frame job this end frame waits on. */
  dependsOnJobId: string | null;
  prompt: string;
  /** Library prompt that seeded this turn; name snapshotted at use time. */
  promptTemplateId: string | null;
  promptTemplateName: string | null;
  /** True when the sent text differed from the library text at use time. */
  promptCustomized: boolean;
  /** Full prompt sent to Gemini when reference tagging was injected; null otherwise. */
  engineeredPrompt: string | null;
  params: GenerationParams;
  previousInteractionId: string | null;
  interactionId: string | null;
  outputBlocks: OutputBlock[] | null;
  errorCode: string | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  images?: ImageDto[];
}

export interface TurnDto extends JobDto {
  referenceImages: {
    id: string;
    url: string;
    originalName: string;
    role: ReferenceRole;
    label: string | null;
  }[];
}

/**
 * A prompt draft delivered into the composer (from the library or a turn's
 * reuse action), optionally carrying the library prompt it came from.
 */
export interface PromptSeed {
  text: string;
  templateId?: string;
  templateName?: string;
}

/** A reference image staged in the composer, with its role and optional label. */
export interface StagedRef {
  upload: UploadDto;
  role: ReferenceRole;
  label: string;
}

export interface ConversationSummaryDto {
  id: string;
  title: string;
  model: string;
  status: ConversationStatus;
  settings: Partial<GenerationParams>;
  tags: string[];
  lastInteractionId: string | null;
  updatedAt: string;
  createdAt: string;
  latestThumbUrl: string | null;
  activeJobCount: number;
}

export interface ConversationDetailDto {
  id: string;
  title: string;
  model: string;
  status: ConversationStatus;
  settings: Partial<GenerationParams>;
  tags: string[];
  lastInteractionId: string | null;
  createdAt: string;
  updatedAt: string;
  turns: TurnDto[];
}

export interface GalleryResponseDto {
  items: ImageDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PromptDto {
  id: string;
  name: string;
  tags: string[];
  answers: PromptAnswers;
  text: string;
  customized: boolean;
  createdAt: string;
  updatedAt: string;
}
