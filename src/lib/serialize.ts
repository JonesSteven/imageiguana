import type { Image, Job, PromptTemplate, Upload } from "@prisma/client";
import type { OutputBlock } from "./models";
import type { PromptAnswers } from "./promptQuestions";

export function serializeImage(img: Image) {
  return {
    id: img.id,
    conversationId: img.conversationId,
    jobId: img.jobId,
    fileUrl: `/api/images/${img.id}/file`,
    thumbUrl: img.thumbPath ? `/api/images/${img.id}/thumb` : `/api/images/${img.id}/file`,
    downloadUrl: `/api/images/${img.id}/file?download=1`,
    mimeType: img.mimeType,
    width: img.width,
    height: img.height,
    sizeBytes: img.sizeBytes,
    model: img.model,
    prompt: img.prompt,
    tags: JSON.parse(img.tagsJson) as string[],
    starred: img.starred,
    outputIndex: img.outputIndex,
    createdAt: img.createdAt.toISOString(),
  };
}

export function serializeUpload(u: Upload) {
  return {
    id: u.id,
    url: `/api/uploads/${u.id}`,
    mimeType: u.mimeType,
    sizeBytes: u.sizeBytes,
    originalName: u.originalName,
  };
}

export function serializePrompt(p: PromptTemplate) {
  return {
    id: p.id,
    name: p.name,
    tags: JSON.parse(p.tagsJson) as string[],
    answers: JSON.parse(p.answersJson) as PromptAnswers,
    text: p.text,
    customized: p.customized,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function serializeJob(job: Job & { images?: Image[] }) {
  return {
    id: job.id,
    conversationId: job.conversationId,
    status: job.status,
    batchId: job.batchId,
    dependsOnJobId: job.dependsOnJobId,
    prompt: job.prompt,
    promptTemplateId: job.promptTemplateId,
    promptTemplateName: job.promptTemplateName,
    promptCustomized: job.promptCustomized,
    engineeredPrompt: job.engineeredPrompt,
    params: JSON.parse(job.paramsJson),
    previousInteractionId: job.previousInteractionId,
    interactionId: job.interactionId,
    outputBlocks: job.outputBlocksJson
      ? (JSON.parse(job.outputBlocksJson) as OutputBlock[])
      : null,
    errorCode: job.errorCode,
    error: job.error,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    images: job.images?.map(serializeImage),
  };
}
