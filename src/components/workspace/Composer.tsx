"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  MODEL_CAPS,
  sortByRole,
  supportedRoles,
  type GenerationParams,
  type ModelId,
  type ReferenceRole,
} from "@/lib/models";
import { analyzeImageFile } from "@/lib/analyzeImage";
import { TagIcon } from "@/components/TagIcon";
import { composeGuidance } from "@/lib/promptEngine";
import { estimateImageCost } from "@/lib/pricing";
import {
  VARIATION_MODE_META,
  VARIATION_MODES,
  type VariationMode,
} from "@/lib/promptVariations";
import { Lightbox, type LightboxImage } from "./Lightbox";
import type {
  ConversationDetailDto,
  ConversationSummaryDto,
  PromptSeed,
  StagedRef,
  UploadDto,
} from "@/lib/types";

/** Everything one Generate click submits; Workspace maps this onto the API. */
export interface ComposerSubmit {
  prompt: string;
  continueConversation: boolean;
  promptTemplateId?: string;
  variants?: number;
  variantPrompts?: string[];
  endPrompt?: string;
}

const ROLE_META: Record<
  ReferenceRole,
  { title: string; hint: string; accent: string; labelPlaceholder: string }
> = {
  markup: {
    title: "Markup",
    hint: "annotated image to edit",
    accent: "border-amber-500/70",
    labelPlaceholder: "what the markup means",
  },
  object: {
    title: "Objects",
    hint: "to include in the image",
    accent: "border-neutral-700",
    labelPlaceholder: "label (optional)",
  },
  character: {
    title: "Characters",
    hint: "keep identity consistent",
    accent: "border-emerald-500/70",
    labelPlaceholder: "name",
  },
  style: {
    title: "Style",
    hint: "match look & palette",
    accent: "border-purple-500/70",
    labelPlaceholder: "label (optional)",
  },
};

export function Composer({
  params,
  conversation,
  detail,
  pendingRefs,
  setPendingRefs,
  promptSeed,
  onPromptSeedConsumed,
  error,
  setError,
  onGenerate,
  onYoutubeUrl,
  onMarkupUpload,
}: {
  params: GenerationParams;
  conversation: ConversationSummaryDto | null;
  detail: ConversationDetailDto | null;
  pendingRefs: StagedRef[];
  setPendingRefs: React.Dispatch<React.SetStateAction<StagedRef[]>>;
  /** Prompt draft injected from the library or a turn's reuse action; consumed once. */
  promptSeed?: PromptSeed | null;
  onPromptSeedConsumed?: () => void;
  error: string | null;
  setError: (e: string | null) => void;
  onGenerate: (opts: ComposerSubmit) => Promise<boolean>;
  onYoutubeUrl: (url: string) => void;
  /** Open the markup editor on a staged upload; the annotated copy replaces it. */
  onMarkupUpload?: (upload: UploadDto) => void;
}) {
  const [prompt, setPrompt] = useState("");
  // Variant fan-out count; only applies to non-chained generations.
  const [variants, setVariants] = useState(1);
  // Keyframe-pair mode: a second "end state" prompt chained from the first.
  const [pairMode, setPairMode] = useState(false);
  const [endPrompt, setEndPrompt] = useState("");
  // Prompt-variation (Vary) panel state.
  const [varyOpen, setVaryOpen] = useState(false);
  const [varyMode, setVaryMode] = useState<VariationMode>("camera");
  const [varyLoading, setVaryLoading] = useState(false);
  const [variations, setVariations] = useState<string[] | null>(null);
  // Library prompt the current draft came from; sent with the generation so
  // the turn links back to it. Detached explicitly or when the draft is
  // cleared to empty.
  const [template, setTemplate] = useState<{ id: string; name: string } | null>(null);
  const [continueConversation, setContinueConversation] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showRefs, setShowRefs] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Which role section the hidden file input is adding to.
  const uploadRoleRef = useRef<ReferenceRole>("object");
  const caps = MODEL_CAPS[params.model as ModelId];
  const budgets = caps.referenceBudgets;
  const roles = supportedRoles(params.model as ModelId);
  const roleCount = useCallback(
    (role: ReferenceRole) => pendingRefs.filter((r) => r.role === role).length,
    [pendingRefs]
  );
  // The component is keyed by conversation id, so state resets on switch;
  // the toggle simply becomes effective once a chain exists.
  const canChain = Boolean(conversation?.lastInteractionId) && conversation?.status !== "stale";

  // Consume a seeded draft exactly once (Workspace holds it until consumed,
  // surviving the keyed remount on conversation select).
  useEffect(() => {
    if (promptSeed != null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPrompt(promptSeed.text);
      setTemplate(
        promptSeed.templateId
          ? { id: promptSeed.templateId, name: promptSeed.templateName ?? "untitled" }
          : null
      );
      onPromptSeedConsumed?.();
    }
  }, [promptSeed, onPromptSeedConsumed]);

  const uploadFiles = useCallback(
    async (files: File[], role: ReferenceRole) => {
      if (files.length === 0) return;
      const room = Math.min(
        budgets[role] - pendingRefs.filter((r) => r.role === role).length,
        budgets.total - pendingRefs.length
      );
      if (files.length > room) {
        setError(
          room <= 0
            ? `No room for more ${ROLE_META[role].title.toLowerCase()} on ${caps.label} (${budgets[role]} ${role}, ${budgets.total} total)`
            : `Only ${room} more ${role} reference${room === 1 ? "" : "s"} allowed on ${caps.label}`
        );
        files = files.slice(0, Math.max(0, room));
        if (files.length === 0) return;
      }
      setShowRefs(true);
      setUploading(true);
      setError(null);
      try {
        const form = new FormData();
        files.forEach((f, i) => form.append(`file${i}`, f));
        const res = await fetch("/api/uploads", { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Upload failed");
          return;
        }
        const staged = (data.uploads as UploadDto[]).map((upload) => ({ upload, role, label: "" }));
        setPendingRefs((prev) => sortByRole([...prev, ...staged]));
      } catch {
        setError("Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [budgets, caps.label, pendingRefs, setError, setPendingRefs]
  );

  const pickFiles = useCallback((role: ReferenceRole) => {
    uploadRoleRef.current = role;
    fileInputRef.current?.click();
  }, []);

  // Upload id currently being described by the vision model, if any.
  const [describingId, setDescribingId] = useState<string | null>(null);
  // "Create prompt from image" flow (direct upload, not a staged ref).
  const [analyzingUpload, setAnalyzingUpload] = useState(false);
  const analyzeInputRef = useRef<HTMLInputElement>(null);

  const createPromptFromImage = useCallback(
    async (file: File) => {
      if (analyzingUpload) return;
      setAnalyzingUpload(true);
      setError(null);
      try {
        const { prompt: described } = await analyzeImageFile(file);
        setPrompt(described);
        setTemplate(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not analyze the image");
      } finally {
        setAnalyzingUpload(false);
      }
    },
    [analyzingUpload, setError]
  );

  /** Reverse prompt engineering: replace the draft with a re-creation prompt. */
  const describeRef = useCallback(
    async (uploadId: string) => {
      if (describingId) return;
      setDescribingId(uploadId);
      setError(null);
      try {
        const res = await fetch("/api/image-to-prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uploadId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? "Could not analyze the image");
          return;
        }
        setPrompt(data.prompt);
        setTemplate(null);
      } catch {
        setError("Could not analyze the image");
      } finally {
        setDescribingId(null);
      }
    },
    [describingId, setError]
  );

  const moveRef = useCallback(
    (uploadId: string, role: ReferenceRole) => {
      setPendingRefs((prev) =>
        sortByRole(prev.map((r) => (r.upload.id === uploadId ? { ...r, role } : r)))
      );
    },
    [setPendingRefs]
  );

  const chaining = continueConversation && canChain;
  const pairing = pairMode && !chaining;

  // A staged markup ref's note can stand in for the prompt: the drawing shows
  // where, the note says what, so typing it again would be redundant.
  const markupNote =
    pendingRefs.find((r) => r.role === "markup")?.label.trim() || undefined;

  const submit = useCallback(async () => {
    const effectivePrompt = prompt.trim() || markupNote;
    if (!effectivePrompt || submitting || uploading) return;
    if (pairing && !endPrompt.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onGenerate({
        prompt: effectivePrompt,
        continueConversation: chaining,
        promptTemplateId: template?.id,
        variants: chaining || pairing ? 1 : variants,
        endPrompt: pairing ? endPrompt.trim() : undefined,
      });
      if (ok) {
        setPrompt("");
        setEndPrompt("");
        setTemplate(null);
      }
    } finally {
      setSubmitting(false);
    }
  }, [prompt, markupNote, submitting, uploading, onGenerate, chaining, pairing, endPrompt, template, variants]);

  /** Fetch N varied prompts for the current draft into the Vary panel. */
  const fetchVariations = useCallback(async () => {
    if (!prompt.trim() || varyLoading) return;
    setVaryLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/prompt-variations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          count: Math.max(2, variants),
          mode: varyMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not generate variations");
        return;
      }
      setVariations(data.variations);
    } catch {
      setError("Could not generate variations");
    } finally {
      setVaryLoading(false);
    }
  }, [prompt, varyLoading, variants, varyMode, setError]);

  /** Fan out one image job per (possibly edited) variation. */
  const submitVariations = useCallback(async () => {
    const prompts = (variations ?? []).map((v) => v.trim()).filter(Boolean);
    if (prompts.length < 2 || submitting || uploading) return;
    setSubmitting(true);
    try {
      const ok = await onGenerate({
        prompt: prompts[0],
        continueConversation: false,
        promptTemplateId: template?.id,
        variantPrompts: prompts,
      });
      if (ok) {
        setPrompt("");
        setTemplate(null);
        setVariations(null);
        setVaryOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  }, [variations, submitting, uploading, onGenerate, template]);

  const activeInConversation =
    detail?.turns.some((t) => t.status === "pending" || t.status === "running") ?? false;

  // With reviewed variations on screen, every send path must submit THOSE —
  // otherwise the main button/Enter would silently fan out the original draft
  // prompt ×N and the variations would be discarded.
  const varyReady =
    varyOpen &&
    !chaining &&
    !pairing &&
    (variations ?? []).filter((v) => v.trim()).length >= 2;

  const refsVisible = showRefs || pendingRefs.length > 0;
  // Live read-only preview of the tagging block appended to the prompt,
  // mirroring exactly what the server's prompt engine will send.
  const guidance = composeGuidance(
    sortByRole(pendingRefs).map((r) => ({ role: r.role, label: r.label.trim() || undefined }))
  );

  return (
    <div
      className="shrink-0 border-t border-neutral-800 bg-neutral-950 p-4 space-y-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        uploadFiles(
          [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")),
          "object"
        );
      }}
    >
      {error && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="shrink-0 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {refsVisible && (
        <div className="space-y-2">
          {roles.map((role) => {
            const meta = ROLE_META[role];
            const roleCap: number = budgets[role];
            const inRole = pendingRefs.filter((r) => r.role === role);
            const full = roleCount(role) >= roleCap || pendingRefs.length >= budgets.total;
            return (
              <div
                key={role}
                className="flex items-start gap-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  uploadFiles(
                    [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")),
                    role
                  );
                }}
              >
                <div className="w-28 shrink-0 pt-1">
                  <div
                    className={`text-[11px] font-semibold uppercase tracking-wider ${
                      roleCount(role) > budgets[role] ? "text-red-400" : "text-neutral-400"
                    }`}
                  >
                    {meta.title} {roleCount(role)}/{budgets[role]}
                  </div>
                  <div className="text-[10px] text-neutral-600">{meta.hint}</div>
                </div>
                <div className="flex flex-wrap gap-2 min-w-0">
                  {inRole.map((r) => (
                    <div key={r.upload.id} className="w-14 space-y-1">
                      <div className="relative group">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={r.upload.url}
                          alt={r.upload.originalName}
                          title={`${r.upload.originalName} — click to view full size`}
                          onClick={() =>
                            setLightbox({
                              src: r.upload.url,
                              caption: r.label.trim() || r.upload.originalName,
                              sizeBytes: r.upload.sizeBytes,
                              onMarkup: onMarkupUpload
                                ? () => onMarkupUpload(r.upload)
                                : undefined,
                            })
                          }
                          className={`w-14 h-14 rounded-md object-cover border cursor-zoom-in ${meta.accent}`}
                        />
                        <button
                          onClick={() =>
                            setPendingRefs((prev) => prev.filter((p) => p.upload.id !== r.upload.id))
                          }
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-neutral-700 hover:bg-red-500 text-[10px] leading-4 text-center opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Remove"
                        >
                          ✕
                        </button>
                        {onMarkupUpload && (
                          <button
                            onClick={() => onMarkupUpload(r.upload)}
                            className="absolute -top-1.5 right-3 w-4 h-4 rounded-full bg-neutral-700 hover:bg-amber-500 hover:text-neutral-950 text-[9px] leading-4 text-center opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Mark up this image — draw where an edit should go (the annotated copy replaces this reference)"
                          >
                            ✏️
                          </button>
                        )}
                        <button
                          onClick={() => describeRef(r.upload.id)}
                          disabled={describingId !== null}
                          className={`absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-neutral-700 hover:bg-emerald-500 hover:text-neutral-950 text-[9px] leading-4 text-center transition-opacity ${
                            describingId === r.upload.id
                              ? "opacity-100 animate-pulse"
                              : "opacity-0 group-hover:opacity-100"
                          }`}
                          title="Describe as a prompt to re-create this image (replaces the current draft)"
                        >
                          📝
                        </button>
                        {roles.length > 1 && (
                          <div className="absolute inset-x-0 bottom-0 flex justify-center gap-0.5 pb-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            {/* Markup refs come from the ✏️ editor, so retag
                                offers only the demotion back to object; other
                                refs never retag INTO markup un-annotated. */}
                            {(role === "markup"
                              ? (["object"] as ReferenceRole[])
                              : roles.filter((target) => target !== role && target !== "markup")
                            ).map((target) => {
                                const targetFull =
                                  roleCount(target) >= budgets[target];
                                return (
                                  <button
                                    key={target}
                                    disabled={targetFull}
                                    onClick={() => moveRef(r.upload.id, target)}
                                    title={
                                      targetFull
                                        ? `${ROLE_META[target].title} is full`
                                        : `Move to ${ROLE_META[target].title}`
                                    }
                                    className="px-1 rounded bg-black/75 text-[9px] uppercase text-neutral-300 hover:text-white disabled:opacity-40"
                                  >
                                    →{target.slice(0, 4)}
                                  </button>
                                );
                              })}
                          </div>
                        )}
                      </div>
                      <input
                        type="text"
                        value={r.label}
                        placeholder={meta.labelPlaceholder}
                        title="Label used to describe this image to the model"
                        onChange={(e) =>
                          setPendingRefs((prev) =>
                            prev.map((p) =>
                              p.upload.id === r.upload.id ? { ...p, label: e.target.value } : p
                            )
                          )
                        }
                        className="w-14 bg-neutral-900 border border-neutral-800 rounded px-1 py-0.5 text-[10px] placeholder:text-neutral-700 focus:outline-none focus:border-neutral-600"
                      />
                    </div>
                  ))}
                  <button
                    onClick={() => pickFiles(role)}
                    disabled={uploading || full}
                    title={
                      full
                        ? `${caps.label} allows ${roleCap} ${role} reference${roleCap === 1 ? "" : "s"} (${budgets.total} total)`
                        : `Add ${meta.title.toLowerCase()} (drop images here to add directly)`
                    }
                    className="w-14 h-14 rounded-md border border-dashed border-neutral-700 text-neutral-500 hover:border-neutral-500 hover:text-neutral-300 disabled:opacity-30 disabled:hover:border-neutral-700 transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
          {!roles.includes("character") && !roles.includes("style") && (
            <p className="text-[10px] text-neutral-600">
              {caps.label} supports object references only — no character or style references.
            </p>
          )}
          {guidance && (
            <div
              title="Generated from your reference tags; sent to the model after your prompt"
              className="rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-[11px] text-neutral-500 whitespace-pre-wrap"
            >
              <div className="text-neutral-400 font-medium mb-1">
                <TagIcon /> Appended to your prompt (read-only):
              </div>
              {guidance}
            </div>
          )}
          {caps?.videoInput && (
            <input
              type="url"
              placeholder="Optional: YouTube URL for video-to-image"
              value={params.youtubeUrl ?? ""}
              onChange={(e) => onYoutubeUrl(e.target.value)}
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
            />
          )}
        </div>
      )}

      {template && (
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <span>
            📚 Draft from prompt{" "}
            <Link
              href={`/prompts?prompt=${template.id}`}
              className="text-emerald-400/90 hover:text-emerald-300 underline"
              title="View this prompt in the library"
            >
              {template.name}
            </Link>{" "}
            — the generated turn will link back to it
          </span>
          <button
            onClick={() => setTemplate(null)}
            title="Detach from the library prompt"
            className="hover:text-neutral-200"
          >
            ✕
          </button>
        </div>
      )}

      {varyOpen && !chaining && !pairing && (
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-neutral-300">✨ Prompt variations</span>
            <select
              value={varyMode}
              onChange={(e) => {
                setVaryMode(e.target.value as VariationMode);
                setVariations(null);
              }}
              className="bg-neutral-950 border border-neutral-800 rounded-md px-2 py-1"
            >
              {VARIATION_MODES.map((m) => (
                <option key={m} value={m}>
                  {VARIATION_MODE_META[m].label}
                </option>
              ))}
            </select>
            <span className="text-neutral-600">{VARIATION_MODE_META[varyMode].hint}</span>
          </div>
          {variations === null ? (
            <button
              onClick={fetchVariations}
              disabled={!prompt.trim() || varyLoading}
              className="px-3 py-1.5 rounded-lg border border-emerald-500/50 text-emerald-300 text-xs hover:bg-emerald-500/10 disabled:opacity-40 transition-colors"
            >
              {varyLoading
                ? "Generating variations…"
                : `Generate ${Math.max(2, variants)} varied prompts from the draft`}
            </button>
          ) : (
            <div className="space-y-2">
              {variations.map((v, i) => (
                <textarea
                  key={i}
                  value={v}
                  rows={2}
                  onChange={(e) =>
                    setVariations((prev) =>
                      prev ? prev.map((p, j) => (j === i ? e.target.value : p)) : prev
                    )
                  }
                  className="w-full resize-none bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-neutral-600"
                />
              ))}
              <div className="flex items-center gap-3 text-xs">
                <button
                  onClick={submitVariations}
                  disabled={submitting || varyLoading}
                  title="Any cost shown is an estimate, not billing data — confirm real spending in your Google billing console."
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold disabled:opacity-40 transition-colors"
                >
                  {(() => {
                    const n = (variations ?? []).filter((v) => v.trim()).length;
                    const unit = estimateImageCost(params.model, params.imageSize);
                    return `Generate ${n} images${unit != null ? ` (≈$${(unit * n).toFixed(2)})` : ""}`;
                  })()}
                </button>
                <button
                  onClick={fetchVariations}
                  disabled={varyLoading}
                  className="text-neutral-400 hover:text-neutral-200 disabled:opacity-40"
                >
                  {varyLoading ? "…" : "↻ Reroll"}
                </button>
                <button
                  onClick={() => {
                    setVariations(null);
                    setVaryOpen(false);
                  }}
                  className="text-neutral-500 hover:text-neutral-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* items-stretch: the textarea grows to match the buttons column height */}
      <div className="flex gap-3 items-stretch">
        <textarea
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            if (!e.target.value.trim()) setTemplate(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (varyReady) submitVariations();
              else submit();
            }
          }}
          onPaste={(e) => {
            const imgs = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
            if (imgs.length > 0) {
              e.preventDefault();
              uploadFiles(imgs, "object");
            }
          }}
          placeholder={
            markupNote
              ? `Optional — your markup note (“${markupNote}”) is sent as the prompt if this is left empty`
              : canChain && continueConversation
                ? "Describe how to change the image… (Enter to send)"
                : "Describe the image to generate… (Enter to send, Shift+Enter for newline, paste or drop reference images)"
          }
          rows={2}
          className="flex-1 resize-none bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
        />
        <div className="flex flex-col gap-2 items-stretch shrink-0">
          <button
            onClick={() => (refsVisible ? pickFiles("object") : setShowRefs(true))}
            disabled={uploading || pendingRefs.length >= budgets.total}
            className="px-3 py-1.5 rounded-lg border border-neutral-700 text-sm text-neutral-300 hover:bg-neutral-800 disabled:opacity-40 transition-colors"
            title={`Add reference images (up to ${budgets.total} on ${caps.label})`}
          >
            {uploading ? "Uploading…" : "📎 Refs"}
          </button>
          {!chaining && !pairing && (
            <div className="flex gap-2">
              <select
                value={variants}
                onChange={(e) => setVariants(Number(e.target.value))}
                title="Generate several independent versions of this prompt to compare"
                className="flex-1 px-2 py-1.5 rounded-lg border border-neutral-700 bg-neutral-900 text-sm text-neutral-300 focus:outline-none focus:border-neutral-600"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    ×{n}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  setVaryOpen((v) => !v);
                  setVariations(null);
                }}
                title="Autogenerate varied prompts (angles, moments, poses) from the draft, review, then generate a set"
                className={`px-2 py-1.5 rounded-lg border text-sm transition-colors ${
                  varyOpen
                    ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300"
                    : "border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                }`}
              >
                ✨
              </button>
            </div>
          )}
          {!chaining && (
            <button
              onClick={() => {
                setPairMode((v) => !v);
                setVaryOpen(false);
                setVariations(null);
              }}
              title="Keyframe pair: a start frame plus an end frame generated as an edit of it — for first/last-frame video generation"
              className={`px-3 py-1.5 rounded-lg border text-sm transition-colors ${
                pairing
                  ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300"
                  : "border-neutral-700 text-neutral-300 hover:bg-neutral-800"
              }`}
            >
              🎬 Pair
            </button>
          )}
          <button
            onClick={varyReady ? submitVariations : submit}
            disabled={
              (!prompt.trim() && !markupNote && !varyReady) ||
              submitting ||
              uploading ||
              (pairing && !endPrompt.trim()) ||
              (chaining && activeInConversation)
            }
            className="px-5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:hover:bg-emerald-500 text-neutral-950 font-semibold text-sm transition-colors"
            title={
              chaining && activeInConversation
                ? "Wait for the current turn to finish"
                : varyReady
                  ? "Generate one image per varied prompt shown above"
                  : pairing
                    ? "Generate the start frame, then the end frame as an edit of it"
                    : variants > 1 && !chaining
                      ? `Generate ${variants} variants`
                      : "Generate"
            }
          >
            {submitting
              ? "…"
              : varyReady
                ? `Generate ${(variations ?? []).filter((v) => v.trim()).length} varied`
                : pairing
                  ? "Generate pair"
                  : variants > 1 && !chaining
                    ? `Generate ×${variants}`
                    : "Generate"}
          </button>
        </div>
      </div>

      {pairing && (
        <textarea
          value={endPrompt}
          onChange={(e) => setEndPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="🎬 End state — what has changed by the final frame? (generated as an edit of the start frame)"
          rows={2}
          className="w-full resize-none bg-neutral-900 border border-emerald-500/30 rounded-xl px-4 py-3 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500/60"
        />
      )}

      <div className="flex items-center justify-between text-xs text-neutral-500">
        <label
          className={`flex items-center gap-1.5 ${canChain ? "cursor-pointer" : "opacity-40"}`}
          title={
            canChain
              ? "Continue editing the previous image in this conversation"
              : "Becomes available after the first successful generation"
          }
        >
          <input
            type="checkbox"
            checked={continueConversation && canChain}
            disabled={!canChain}
            onChange={(e) => setContinueConversation(e.target.checked)}
            className="accent-emerald-500"
          />
          Continue conversation (edit previous result)
        </label>
        <span className="flex items-center gap-3">
          <button
            onClick={() => analyzeInputRef.current?.click()}
            disabled={analyzingUpload}
            title="Upload an image and have the AI write a prompt that would re-create it (replaces the current draft)"
            className="hover:text-neutral-300 disabled:opacity-60 transition-colors"
          >
            {analyzingUpload ? "🖼 Analyzing image…" : "🖼 Create prompt from image"}
          </button>
          <Link
            href="/prompts"
            title="Build or reuse a prompt from the library"
            className="hover:text-neutral-300 transition-colors"
          >
            📚 Prompts
          </Link>
          {caps?.label} · {params.aspectRatio} · {params.imageSize}
          {params.youtubeUrl && (
            <button
              onClick={() => setShowRefs(true)}
              title={`Video input is set (${params.youtubeUrl}) — click to open the panel`}
              className="text-emerald-400/90 hover:text-emerald-300"
            >
              ▶ video
            </button>
          )}
          {(() => {
            const unit = estimateImageCost(params.model, params.imageSize);
            if (unit == null) return null;
            const n = chaining ? 1 : pairing ? 2 : variants;
            return (
              <span
                title={`Estimated cost of this generation (${n} × $${unit.toFixed(3)}/image). Estimate only, not billing data — confirm real spending in your Google billing console.`}
              >
                ≈ ${(unit * n).toFixed(2)}
              </span>
            );
          })()}
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        onChange={(e) => {
          uploadFiles([...(e.target.files ?? [])], uploadRoleRef.current);
          e.target.value = "";
        }}
      />
      <input
        ref={analyzeInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) createPromptFromImage(file);
          e.target.value = "";
        }}
      />

      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
