"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MODEL_CAPS, type ModelId } from "@/lib/models";
import { groupTurns } from "@/lib/turnGroups";
import type { ConversationDetailDto, ImageDto, TurnDto } from "@/lib/types";
import { TagIcon } from "@/components/TagIcon";
import { TagInput } from "@/components/TagInput";
import { Lightbox, type LightboxImage } from "./Lightbox";

function ParamChips({ turn }: { turn: TurnDto }) {
  const p = turn.params;
  const chips = [
    MODEL_CAPS[p.model as ModelId]?.label ?? p.model,
    p.aspectRatio,
    p.imageSize,
    ...(p.thinkingLevel !== "default" ? [`thinking: ${p.thinkingLevel}`] : []),
    ...(p.grounding?.enabled ? ["🔍 grounded"] : []),
    ...(p.youtubeUrl ? ["▶ video"] : []),
    ...(turn.previousInteractionId ? [] : ["fresh start"]),
  ];
  return (
    <div className="flex flex-wrap gap-1">
      {chips.map((c, i) => (
        <span key={i} className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
          {c}
        </span>
      ))}
    </div>
  );
}

function StatusChip({ turn, onCancel }: { turn: TurnDto; onCancel: (jobId: string) => void }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (turn.status !== "running" && turn.status !== "pending") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [turn.status]);

  if (turn.status === "succeeded") return null;
  if (turn.status === "pending")
    return (
      <span className="inline-flex items-center gap-2 text-xs text-neutral-400">
        <span className="w-3 h-3 rounded-full border-2 border-neutral-600 border-t-transparent animate-spin" />
        queued
        <button onClick={() => onCancel(turn.id)} className="text-neutral-500 hover:text-red-400 underline">
          cancel
        </button>
      </span>
    );
  if (turn.status === "running") {
    const s =
      now && turn.startedAt
        ? Math.max(0, Math.round((now - new Date(turn.startedAt).getTime()) / 1000))
        : 0;
    return (
      <span className="inline-flex items-center gap-2 text-xs text-emerald-300">
        <span className="w-3 h-3 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
        generating… {s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`}
      </span>
    );
  }
  if (turn.status === "canceled")
    return <span className="text-xs text-neutral-500">canceled</span>;
  return null;
}

interface TurnResultProps {
  turn: TurnDto;
  /** The conversation's current chain tail; hides "continue from" on it. */
  lastInteractionId: string | null;
  editTagsFor: string | null;
  setEditTagsFor: React.Dispatch<React.SetStateAction<string | null>>;
  setLightbox: (l: LightboxImage) => void;
  allTags?: string[];
  onCancelJob: (jobId: string) => void;
  onRetry: (turn: TurnDto) => void;
  onToggleStar: (img: ImageDto) => void;
  onUpdateImageTags: (img: ImageDto, tags: string[]) => void;
  onUseAsReference: (img: ImageDto) => void;
  /** Open the markup editor on this image to draw where an edit should go. */
  onMarkupImage: (img: ImageDto) => void;
  onStartFreshFromImage: (img: ImageDto) => void;
  onContinueFrom: (turn: TurnDto) => void;
  onReusePrompt: (turn: TurnDto) => void;
  onReuseInNew: (turn: TurnDto) => void;
}

/** One turn's model-side output: status, failure, blocks, per-image actions. */
function TurnResult({
  turn,
  lastInteractionId,
  editTagsFor,
  setEditTagsFor,
  setLightbox,
  allTags,
  onCancelJob,
  onRetry,
  onToggleStar,
  onUpdateImageTags,
  onUseAsReference,
  onMarkupImage,
  onStartFreshFromImage,
  onContinueFrom,
  onReusePrompt,
  onReuseInNew,
}: TurnResultProps) {
  const canContinueFrom =
    turn.status === "succeeded" && turn.interactionId && turn.interactionId !== lastInteractionId;
  return (
    <div className="space-y-2">
      <StatusChip turn={turn} onCancel={onCancelJob} />
      {turn.status === "failed" && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 space-y-2">
          <div className="font-medium">
            {turn.errorCode === "EXPIRED_CHAIN" ? "Conversation state expired" : "Generation failed"}
          </div>
          <div className="text-red-300/80">{turn.error}</div>
          <div className="flex gap-3 text-xs">
            <button onClick={() => onRetry(turn)} className="underline hover:text-white">
              Retry
            </button>
          </div>
        </div>
      )}
      {(turn.outputBlocks ?? []).map((block, i) =>
        block.type === "text" ? (
          <div key={i} className="text-sm text-neutral-300 whitespace-pre-wrap">
            {block.text}
          </div>
        ) : (
          (() => {
            const img = turn.images?.find((im) => im.id === block.imageId);
            if (!img) return null;
            return (
              <div key={i} className="space-y-1">
                <div className="group relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.thumbUrl}
                    alt={img.prompt}
                    onClick={() =>
                      setLightbox({
                        src: img.fileUrl,
                        prompt: img.prompt,
                        width: img.width,
                        height: img.height,
                        sizeBytes: img.sizeBytes,
                        downloadUrl: img.downloadUrl,
                        onReusePrompt: () => onReusePrompt(turn),
                        onReuseInNew: () => onReuseInNew(turn),
                        onMarkup: () => onMarkupImage(img),
                      })
                    }
                    className="max-w-full w-96 rounded-xl border border-neutral-800 cursor-zoom-in hover:border-neutral-600 transition-colors"
                  />
                  {img.starred && (
                    <div className="absolute top-2 right-2 text-emerald-400 text-sm drop-shadow group-hover:opacity-0 transition-opacity">
                      ★
                    </div>
                  )}
                  <div className="absolute bottom-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => onToggleStar(img)}
                      title={img.starred ? "Unstar" : "Star this image"}
                      className={`px-2 py-1 rounded-md bg-black/70 text-xs hover:bg-black ${
                        img.starred ? "text-emerald-400" : ""
                      }`}
                    >
                      {img.starred ? "★" : "☆"}
                    </button>
                    <button
                      onClick={() => setEditTagsFor((prev) => (prev === img.id ? null : img.id))}
                      title="Edit this image's tags"
                      className="px-2 py-1 rounded-md bg-black/70 text-xs hover:bg-black"
                    >
                      <TagIcon />
                    </button>
                    <a
                      href={img.downloadUrl}
                      title="Download original"
                      className="px-2 py-1 rounded-md bg-black/70 text-xs hover:bg-black"
                    >
                      ⬇
                    </a>
                    <button
                      onClick={() => onUseAsReference(img)}
                      title="Use as reference in the composer"
                      className="px-2 py-1 rounded-md bg-black/70 text-xs hover:bg-black"
                    >
                      📎
                    </button>
                    <button
                      onClick={() => onMarkupImage(img)}
                      title="Mark up this image to show where an edit should go"
                      className="px-2 py-1 rounded-md bg-black/70 text-xs hover:bg-black"
                    >
                      ✏️
                    </button>
                    <button
                      onClick={() => onStartFreshFromImage(img)}
                      title="Start a fresh conversation seeded with this image"
                      className="px-2 py-1 rounded-md bg-black/70 text-xs hover:bg-black"
                    >
                      ✨
                    </button>
                  </div>
                  {img.width && (
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/60 text-[10px] text-neutral-300 opacity-0 group-hover:opacity-100 transition-opacity">
                      {img.width}×{img.height}
                    </div>
                  )}
                </div>
                {editTagsFor === img.id ? (
                  <div className="max-w-96">
                    <TagInput
                      tags={img.tags}
                      suggestions={allTags}
                      onChange={(tags) => onUpdateImageTags(img, tags)}
                      placeholder="Tag this image…"
                    />
                  </div>
                ) : (
                  img.tags.length > 0 && (
                    <button
                      onClick={() => setEditTagsFor(img.id)}
                      title="Edit this image's tags"
                      className="text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors"
                    >
                      <TagIcon /> {img.tags.join(", ")}
                    </button>
                  )
                )}
              </div>
            );
          })()
        )
      )}
      {canContinueFrom && (
        <button
          onClick={() => onContinueFrom(turn)}
          title="Make the next chained turn edit this result instead of the latest one"
          className="text-[11px] text-neutral-500 hover:text-emerald-300 transition-colors"
        >
          ⤴ Continue from this result
        </button>
      )}
    </div>
  );
}

export function ChatThread({
  detail,
  hasConversation,
  onRetry,
  onStartFreshFromImage,
  onUseAsReference,
  onMarkupImage,
  onToggleStar,
  onUpdateImageTags,
  allTags,
  onCancelJob,
  onReusePrompt,
  onReuseInNew,
  onContinueFrom,
}: {
  detail: ConversationDetailDto | null;
  hasConversation: boolean;
  onRetry: (turn: TurnDto) => void;
  onStartFreshFromImage: (img: ImageDto) => void;
  onUseAsReference: (img: ImageDto) => void;
  /** Open the markup editor on this image to draw where an edit should go. */
  onMarkupImage: (img: ImageDto) => void;
  onToggleStar: (img: ImageDto) => void;
  /** Save an individual image's tags (photo-specific edits). */
  onUpdateImageTags: (img: ImageDto, tags: string[]) => void;
  /** Tag suggestions for the inline editor (all known tags). */
  allTags?: string[];
  onCancelJob: (jobId: string) => void;
  /** Put this turn's prompt (and its library link) back in the composer. */
  onReusePrompt: (turn: TurnDto) => void;
  /** Start a new conversation with this turn's prompt in the composer. */
  onReuseInNew: (turn: TurnDto) => void;
  /** Re-tail the chain so the next chained turn continues from this turn. */
  onContinueFrom: (turn: TurnDto) => void;
}) {
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  // Image id whose inline tag editor is open.
  const [editTagsFor, setEditTagsFor] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const turnCount = detail?.turns.length ?? 0;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turnCount, detail?.id]);

  if (!hasConversation) {
    return (
      <div className="flex-1 flex items-center justify-center text-neutral-600">
        <div className="text-center space-y-2">
          <div className="text-4xl">🦎</div>
          <p className="text-sm">Create a conversation to start generating images.</p>
        </div>
      </div>
    );
  }

  const resultProps = {
    lastInteractionId: detail?.lastInteractionId ?? null,
    editTagsFor,
    setEditTagsFor,
    setLightbox: (l: LightboxImage) => setLightbox(l),
    allTags,
    onCancelJob,
    onRetry,
    onToggleStar,
    onUpdateImageTags,
    onUseAsReference,
    onMarkupImage,
    onStartFreshFromImage,
    onContinueFrom,
    onReusePrompt,
    onReuseInNew,
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-6">
      {detail?.status === "stale" && (
        <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 text-orange-200 text-sm px-4 py-3">
          Google&apos;s server-side state for this conversation has expired, so further turns can&apos;t
          continue the chain. Your images are safe on disk — use{" "}
          <em>Start fresh from this image</em> on any image below, or send a new prompt with
          &quot;continue conversation&quot; off.
        </div>
      )}
      {groupTurns(detail?.turns ?? []).map((group) => {
        const first = group.turns[0];
        const isPair = group.turns.length === 2 && Boolean(group.turns[1].dependsOnJobId);
        const promptsDiffer = new Set(group.turns.map((t) => t.prompt)).size > 1;
        return (
          <div key={first.id} className="space-y-3">
            {/* user side (shared refs/params; varied prompts caption per card) */}
            <div className="flex justify-end">
              <div className="max-w-[80%] space-y-1.5">
                <div className="rounded-2xl rounded-br-sm bg-neutral-800 px-4 py-2.5 text-sm whitespace-pre-wrap">
                  {isPair || !promptsDiffer ? (
                    first.prompt
                  ) : (
                    <span className="text-neutral-400">
                      ✨ {group.turns.length} prompt variations — see each card below
                    </span>
                  )}
                </div>
                {first.promptTemplateId && (
                  <div className="flex items-center justify-end gap-1.5 text-[11px] text-neutral-500">
                    <span>📚 From prompt</span>
                    <Link
                      href={`/prompts?prompt=${first.promptTemplateId}`}
                      title="View this prompt in the library"
                      className="text-emerald-400/90 hover:text-emerald-300 underline truncate max-w-48"
                    >
                      {first.promptTemplateName ?? "untitled"}
                    </Link>
                    {first.promptCustomized && (
                      <span
                        className="px-1.5 py-0.5 rounded-full border border-emerald-500/40 text-emerald-300 text-[10px]"
                        title="The prompt was edited in this conversation before sending, so it differs from the library version"
                      >
                        customized
                      </span>
                    )}
                  </div>
                )}
                {first.engineeredPrompt && (
                  <details className="text-left">
                    <summary className="cursor-pointer text-[11px] text-neutral-500 hover:text-neutral-300 select-none">
                      <TagIcon /> Reference tagging sent to the model
                    </summary>
                    <div className="mt-1 rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-[11px] text-neutral-400 whitespace-pre-wrap">
                      {first.engineeredPrompt.startsWith(first.prompt)
                        ? first.engineeredPrompt.slice(first.prompt.length).trim()
                        : first.engineeredPrompt}
                    </div>
                  </details>
                )}
                {first.referenceImages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 justify-end">
                    {first.referenceImages.map((r) => {
                      const caption = `${r.role.charAt(0).toUpperCase() + r.role.slice(1)} reference${r.label ? ` "${r.label}"` : ""}: ${r.originalName}`;
                      return (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={r.id}
                          src={r.url}
                          alt={r.originalName}
                          title={caption}
                          onClick={() => setLightbox({ src: r.url, caption })}
                          className={`w-12 h-12 rounded-md object-cover border cursor-zoom-in hover:brightness-110 transition ${
                            r.role === "character"
                              ? "border-emerald-500/70"
                              : r.role === "style"
                                ? "border-purple-500/70"
                                : r.role === "markup"
                                  ? "border-amber-500/70"
                                  : "border-neutral-700"
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2.5">
                  {group.turns.length > 1 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-emerald-500/40 text-emerald-300">
                      {isPair ? "🎬 keyframe pair" : `×${group.turns.length} variants`}
                    </span>
                  )}
                  {(isPair || !promptsDiffer) && (
                    <>
                      <button
                        onClick={() => onReusePrompt(first)}
                        title="Put this prompt back in the composer of this conversation"
                        className="text-[11px] text-neutral-500 hover:text-neutral-200 transition-colors"
                      >
                        ↺ Reuse
                      </button>
                      <button
                        onClick={() => onReuseInNew(first)}
                        title="Start a new conversation with this prompt in the composer"
                        className="text-[11px] text-neutral-500 hover:text-neutral-200 transition-colors"
                      >
                        ✨ Reuse in new
                      </button>
                    </>
                  )}
                  <ParamChips turn={first} />
                </div>
              </div>
            </div>

            {/* model side: single turn inline, variants as a comparison strip */}
            {group.turns.length === 1 ? (
              <div className="flex">
                <div className="max-w-[80%]">
                  <TurnResult turn={first} {...resultProps} />
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="flex gap-3 items-start">
                  {group.turns.map((turn, i) => (
                    <div
                      key={turn.id}
                      className="w-80 shrink-0 space-y-2 rounded-xl border border-neutral-800 bg-neutral-900/40 p-3"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                        {isPair ? (i === 0 ? "🎬 Start frame" : "🎬 End frame") : `Variant ${i + 1}`}
                      </div>
                      {promptsDiffer && (
                        <div className="space-y-1">
                          <div
                            className="text-[11px] text-neutral-400 line-clamp-3"
                            title={turn.prompt}
                          >
                            {turn.prompt}
                          </div>
                          <div className="flex items-center gap-2.5">
                            <button
                              onClick={() => onReusePrompt(turn)}
                              title="Put this variant's prompt back in the composer of this conversation"
                              className="text-[11px] text-neutral-500 hover:text-neutral-200 transition-colors"
                            >
                              ↺ Reuse
                            </button>
                            <button
                              onClick={() => onReuseInNew(turn)}
                              title="Start a new conversation with this variant's prompt in the composer"
                              className="text-[11px] text-neutral-500 hover:text-neutral-200 transition-colors"
                            >
                              ✨ Reuse in new
                            </button>
                          </div>
                        </div>
                      )}
                      <TurnResult turn={turn} {...resultProps} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div ref={bottomRef} />
      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
