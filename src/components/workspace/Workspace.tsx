"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_PARAMS,
  MODEL_CAPS,
  sortByRole,
  type GenerationParams,
  type ModelId,
  type ReferenceRole,
} from "@/lib/models";
import type {
  ConversationDetailDto,
  ConversationSummaryDto,
  PromptSeed,
  StagedRef,
  TurnDto,
  UploadDto,
} from "@/lib/types";
import { ChatThread } from "./ChatThread";
import { Composer } from "./Composer";
import { ConversationSidebar } from "./ConversationSidebar";
import { MarkupEditor } from "./MarkupEditor";
import { SettingsPanel } from "./SettingsPanel";

/** Clamp params to the chosen model's capabilities. */
export function clampParams(params: GenerationParams, model: ModelId): GenerationParams {
  const caps = MODEL_CAPS[model];
  const searchTypes = params.grounding.searchTypes.filter((t) =>
    (caps.searchTypes as readonly string[]).includes(t)
  );
  return {
    ...params,
    model,
    imageSize: (caps.sizes as readonly string[]).includes(params.imageSize)
      ? params.imageSize
      : caps.sizes[caps.sizes.length - 1],
    thinkingLevel: (caps.thinking as readonly string[]).includes(params.thinkingLevel)
      ? params.thinkingLevel
      : "default",
    grounding: {
      enabled: params.grounding.enabled && caps.searchTypes.length > 0,
      searchTypes: searchTypes.length > 0 ? searchTypes : [...caps.searchTypes],
    },
    youtubeUrl: caps.videoInput ? params.youtubeUrl : undefined,
  };
}

/**
 * Fit staged references to the chosen model's per-role budgets: refs whose
 * role the model doesn't support are demoted to "object" (labels kept), then
 * overflow demotes to "object" when there's room and drops otherwise.
 */
export function clampRefs(
  refs: StagedRef[],
  model: ModelId
): { refs: StagedRef[]; notice: string | null } {
  const budgets = MODEL_CAPS[model].referenceBudgets;
  const counts: Record<ReferenceRole, number> = { markup: 0, object: 0, character: 0, style: 0 };
  const kept: StagedRef[] = [];
  let demoted = 0;
  let dropped = 0;

  for (const ref of refs) {
    if (kept.length >= budgets.total) {
      dropped++;
      continue;
    }
    if (budgets[ref.role] > counts[ref.role]) {
      counts[ref.role]++;
      kept.push(ref);
    } else if (ref.role !== "object" && budgets.object > counts.object) {
      counts.object++;
      demoted++;
      kept.push({ ...ref, role: "object" });
    } else {
      dropped++;
    }
  }
  if (demoted === 0 && dropped === 0) return { refs, notice: null };

  const parts: string[] = [];
  if (demoted > 0) parts.push(`${demoted} retagged as object${demoted === 1 ? "" : "s"}`);
  if (dropped > 0) parts.push(`${dropped} removed`);
  return {
    refs: sortByRole(kept),
    notice: `Switched to ${MODEL_CAPS[model].label}: reference images adjusted to its limits (${parts.join(", ")})`,
  };
}

function mergeSettings(settings: Partial<GenerationParams> | undefined): GenerationParams {
  const merged = {
    ...DEFAULT_PARAMS,
    ...settings,
    grounding: { ...DEFAULT_PARAMS.grounding, ...settings?.grounding },
  } as GenerationParams;
  return clampParams(merged, merged.model in MODEL_CAPS ? merged.model : DEFAULT_PARAMS.model);
}

/** How many conversations the sidebar loads at a time. */
const CONV_PAGE = 60;

export function Workspace() {
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetailDto | null>(null);
  const [params, setParams] = useState<GenerationParams>(DEFAULT_PARAMS);
  const [pendingRefs, setPendingRefs] = useState<StagedRef[]>([]);
  // Prompt draft delivered via /?usePrompt=<id> (from the prompt library) or
  // a turn's reuse action; held here until Composer consumes it into its draft.
  const [promptSeed, setPromptSeed] = useState<PromptSeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  // All known tags, as suggestions for the thread's inline tag editor.
  const [allTags, setAllTags] = useState<string[]>([]);
  const selectedIdRef = useRef<string | null>(null);
  // Sidebar list is server-bounded; "Load more" raises the limit.
  const [convLimit, setConvLimit] = useState(CONV_PAGE);
  const [convTotal, setConvTotal] = useState(0);
  const convLimitRef = useRef(CONV_PAGE);
  // Active job counts per conversation, refreshed by the poll. Cheap and
  // bounded, so the 2s loop never re-reads the whole conversation list.
  const [activeCounts, setActiveCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    convLimitRef.current = convLimit;
  }, [convLimit]);

  const refreshTags = useCallback(async () => {
    try {
      const res = await fetch("/api/tags");
      if (res.ok) setAllTags((await res.json()).tags);
    } catch {
      /* transient */
    }
  }, []);

  useEffect(() => {
    // Data fetch on mount; refreshTags() awaits the network before any setState.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshTags();
  }, [refreshTags]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await fetch(`/api/conversations?limit=${convLimitRef.current}`);
      if (res.ok) {
        const data = await res.json();
        setConversations(data.items);
        setConvTotal(data.total);
      }
    } catch {
      /* transient */
    }
  }, []);

  /**
   * Active jobs only — bounded by the pending-job cap, so this is what the
   * poll hits instead of re-reading every conversation twice a second.
   * Returns the counts (or null on a transient failure) for the caller.
   */
  const refreshActiveCounts = useCallback(async (): Promise<Record<string, number> | null> => {
    try {
      const res = await fetch("/api/jobs?active=1");
      if (!res.ok) return null;
      const jobs: { conversationId: string }[] = await res.json();
      const counts: Record<string, number> = {};
      for (const job of jobs) {
        counts[job.conversationId] = (counts[job.conversationId] ?? 0) + 1;
      }
      setActiveCounts(counts);
      return counts;
    } catch {
      return null;
    }
  }, []);

  const refreshDetail = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/conversations/${id}`);
      if (res.ok && selectedIdRef.current === id) {
        setDetail(await res.json());
      }
    } catch {
      /* transient */
    }
  }, []);

  /** Select a conversation: reset thread, restore its saved settings, fetch. */
  const selectConversation = useCallback(
    (summary: ConversationSummaryDto) => {
      setSelectedId(summary.id);
      selectedIdRef.current = summary.id;
      setDetail(null);
      setParams(mergeSettings(summary.settings));
      refreshDetail(summary.id);
    },
    [refreshDetail]
  );

  /** "Use as reference": fetch a stored image and stage it as an upload. */
  const stageImageAsReference = useCallback(
    async (fileUrl: string, name: string) => {
      try {
        const blob = await (await fetch(fileUrl)).blob();
        const form = new FormData();
        form.append("file", new File([blob], name || "reference.jpg", { type: blob.type }));
        const res = await fetch("/api/uploads", { method: "POST", body: form });
        if (!res.ok) throw new Error();
        const { uploads } = await res.json();
        const staged = (uploads as StagedRef["upload"][]).map((upload) => ({
          upload,
          role: "object" as ReferenceRole,
          label: "",
        }));
        setPendingRefs((prev) => clampRefs([...prev, ...staged], params.model).refs);
      } catch {
        setError("Could not stage the image as a reference");
      }
    },
    [params.model]
  );

  // Image currently open in the markup editor. `replaceUploadId` is set when
  // annotating an already-staged reference, so the annotated copy replaces it.
  const [markupTarget, setMarkupTarget] = useState<{
    src: string;
    name: string;
    replaceUploadId?: string;
  } | null>(null);

  /** Upload the annotated copy and stage it as the (single) markup reference. */
  const stageMarkupBlob = useCallback(
    async (blob: Blob, note: string): Promise<boolean> => {
      if (!markupTarget) return false;
      try {
        const ext = blob.type === "image/png" ? "png" : "jpg";
        const base = markupTarget.name.replace(/\.[a-z0-9]+$/i, "") || "image";
        const form = new FormData();
        form.append("file", new File([blob], `${base}-markup.${ext}`, { type: blob.type }));
        const res = await fetch("/api/uploads", { method: "POST", body: form });
        if (!res.ok) return false;
        const { uploads } = (await res.json()) as { uploads: UploadDto[] };
        if (uploads.length === 0) return false;
        const staged: StagedRef = { upload: uploads[0], role: "markup", label: note };
        setPendingRefs((prev) => {
          const rest = prev.filter(
            (r) => r.role !== "markup" && r.upload.id !== markupTarget.replaceUploadId
          );
          return clampRefs(sortByRole([staged, ...rest]), params.model).refs;
        });
        return true;
      } catch {
        return false;
      }
    },
    [markupTarget, params.model]
  );

  const createConversation = useCallback(
    async (settings?: GenerationParams) => {
      const effective = settings ?? params;
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: effective.model, settings: effective }),
      });
      if (!res.ok) return null;
      const conv = await res.json();
      await refreshConversations();
      setSelectedId(conv.id);
      selectedIdRef.current = conv.id;
      setDetail(null);
      refreshDetail(conv.id);
      setPendingRefs([]);
      return conv.id as string;
    },
    [params, refreshConversations, refreshDetail]
  );

  // Guards the boot effect against React StrictMode's double-invoke in dev —
  // otherwise ?fresh=1 would create two conversations (and ?stageImage= would
  // stage the reference twice).
  const bootedRef = useRef(false);

  // Initial load; auto-select most recent conversation (or ?conversation=),
  // staging ?stageImage= as a composer reference (Gallery's "use as reference").
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    (async () => {
      try {
        const res = await fetch(`/api/conversations?limit=${CONV_PAGE}`);
        if (!res.ok) return;
        const data: { items: ConversationSummaryDto[]; total: number } = await res.json();
        const list = data.items;
        setConversations(list);
        setConvTotal(data.total);
        const qs = new URLSearchParams(window.location.search);
        const requested = qs.get("conversation");
        const stageImage = qs.get("stageImage");
        const usePromptId = qs.get("usePrompt");
        // ?fresh=1 (with ?usePrompt=) = "Start new conversation" from the library.
        const fresh = qs.get("fresh") === "1";
        const first =
          (requested && list.find((c) => c.id === requested)) ||
          list.find((c) => c.status !== "abandoned") ||
          list[0];
        if (usePromptId && fresh) {
          await createConversation();
        } else if (first) {
          selectConversation(first);
        }
        if (stageImage && first) {
          stageImageAsReference(
            `/api/images/${stageImage}/file`,
            `from-${stageImage.slice(0, 8)}.jpg`
          );
        }
        if (usePromptId) {
          try {
            const pres = await fetch(`/api/prompts/${usePromptId}`);
            if (pres.ok) {
              const p = await pres.json();
              setPromptSeed({ text: p.text, templateId: p.id, templateName: p.name });
            }
          } catch {
            /* transient */
          }
        }
        // One-shot prompt handoff from the gallery's "Re-create as prompt".
        const pending = sessionStorage.getItem("nb:pendingPrompt");
        if (pending) {
          sessionStorage.removeItem("nb:pendingPrompt");
          if (!usePromptId) setPromptSeed({ text: pending });
        }
        if (stageImage || usePromptId) {
          // Strip the params so a refresh doesn't re-apply them.
          qs.delete("stageImage");
          qs.delete("usePrompt");
          qs.delete("fresh");
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${qs.size > 0 ? `?${qs}` : ""}`
          );
        }
      } catch {
        /* transient */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll while anything is active anywhere (sidebar badges + open thread).
  const anyActive =
    Object.keys(activeCounts).length > 0 ||
    conversations.some((c) => c.activeJobCount > 0) ||
    (detail?.turns.some((t) => t.status === "pending" || t.status === "running") ?? false);

  useEffect(() => {
    if (!anyActive) return;
    let alive = true;
    const id = setInterval(async () => {
      const counts = await refreshActiveCounts();
      if (!alive) return;
      if (selectedIdRef.current) refreshDetail(selectedIdRef.current);
      // Work just finished: pull the list once so thumbnails and badges settle.
      // That also clears the stale activeJobCount that keeps `anyActive` true,
      // which is what lets this interval stop.
      if (counts && Object.keys(counts).length === 0) refreshConversations();
    }, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [anyActive, refreshActiveCounts, refreshConversations, refreshDetail]);


  const generate = useCallback(
    async (opts: {
      prompt: string;
      continueConversation: boolean;
      conversationId?: string;
      promptTemplateId?: string;
      variants?: number;
      variantPrompts?: string[];
      endPrompt?: string;
      references?: { uploadId: string; role: ReferenceRole; label?: string }[];
      overrideParams?: GenerationParams;
    }) => {
      setError(null);
      let conversationId = opts.conversationId ?? selectedId;
      if (!conversationId) {
        conversationId = await createConversation();
        if (!conversationId) {
          setError("Could not create a conversation");
          return false;
        }
      }
      const body = {
        conversationId,
        prompt: opts.prompt,
        promptTemplateId: opts.promptTemplateId,
        variants: opts.variants ?? 1,
        variantPrompts: opts.variantPrompts,
        endPrompt: opts.endPrompt,
        params: opts.overrideParams ?? params,
        references:
          opts.references ??
          sortByRole(pendingRefs).map((r) => ({
            uploadId: r.upload.id,
            role: r.role,
            label: r.label.trim() || undefined,
          })),
        continueConversation: opts.continueConversation,
      };
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? `Generation request failed (${res.status})`);
        return false;
      }
      setPendingRefs([]);
      refreshConversations();
      if (conversationId === selectedIdRef.current) refreshDetail(conversationId);
      return true;
    },
    [selectedId, params, pendingRefs, createConversation, refreshConversations, refreshDetail]
  );

  /** Seed the composer with a past turn's prompt, keeping its library link. */
  const seedFromTurn = useCallback((turn: TurnDto) => {
    setPromptSeed({
      text: turn.prompt,
      templateId: turn.promptTemplateId ?? undefined,
      templateName: turn.promptTemplateName ?? undefined,
    });
  }, []);

  const selectedSummary = conversations.find((c) => c.id === selectedId) ?? null;

  // The poll refreshes counts, not the whole list, so overlay them on the rows.
  const sidebarConversations = useMemo(
    () =>
      conversations.map((c) =>
        activeCounts[c.id] === undefined ? c : { ...c, activeJobCount: activeCounts[c.id] }
      ),
    [conversations, activeCounts]
  );

  return (
    <div className="flex h-full min-h-0">
      <ConversationSidebar
        conversations={sidebarConversations}
        total={convTotal}
        onLoadMore={() => {
          const next = convLimit + CONV_PAGE;
          convLimitRef.current = next;
          setConvLimit(next);
          refreshConversations();
        }}
        selectedId={selectedId}
        onSelect={(id) => {
          const summary = conversations.find((c) => c.id === id);
          if (summary && id !== selectedId) selectConversation(summary);
        }}
        onNew={() => createConversation()}
        onPatch={async (id, patch) => {
          await fetch(`/api/conversations/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });
          refreshConversations();
          if (id === selectedIdRef.current) refreshDetail(id);
        }}
        onDelete={async (id) => {
          const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            setError(data.error ?? "Could not delete the conversation");
          } else if (id === selectedIdRef.current) {
            setSelectedId(null);
            selectedIdRef.current = null;
            setDetail(null);
          }
          refreshConversations();
        }}
      />

      <div className="flex-1 min-w-0 flex flex-col border-x border-neutral-800">
        <ChatThread
          detail={detail}
          hasConversation={selectedId !== null}
          onRetry={(turn) =>
            generate({
              prompt: turn.prompt,
              continueConversation: Boolean(turn.previousInteractionId),
              conversationId: turn.conversationId,
              promptTemplateId: turn.promptTemplateId ?? undefined,
              references: turn.referenceImages.map((r) => ({
                uploadId: r.id,
                role: r.role,
                label: r.label ?? undefined,
              })),
              overrideParams: turn.params,
            })
          }
          onStartFreshFromImage={async (img) => {
            const newId = await createConversation();
            if (newId) await stageImageAsReference(img.fileUrl, `from-${img.id.slice(0, 8)}.jpg`);
          }}
          onContinueFrom={async (turn) => {
            const res = await fetch(`/api/conversations/${turn.conversationId}/continue-from`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId: turn.id }),
            });
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              setError(data.error ?? "Could not switch the conversation chain");
            }
            refreshConversations();
            if (selectedIdRef.current) refreshDetail(selectedIdRef.current);
          }}
          onReusePrompt={seedFromTurn}
          onReuseInNew={async (turn) => {
            const newId = await createConversation();
            if (newId) seedFromTurn(turn);
          }}
          onUseAsReference={(img) => stageImageAsReference(img.fileUrl, `from-${img.id.slice(0, 8)}.jpg`)}
          onMarkupImage={(img) =>
            setMarkupTarget({ src: img.fileUrl, name: `from-${img.id.slice(0, 8)}.jpg` })
          }
          onToggleStar={async (img) => {
            await fetch(`/api/images/${img.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ starred: !img.starred }),
            });
            if (selectedIdRef.current) refreshDetail(selectedIdRef.current);
          }}
          onUpdateImageTags={async (img, tags) => {
            await fetch(`/api/images/${img.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tags }),
            });
            if (selectedIdRef.current) refreshDetail(selectedIdRef.current);
            refreshTags();
          }}
          allTags={allTags}
          onCancelJob={async (jobId) => {
            await fetch(`/api/jobs/${jobId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "canceled" }),
            });
            if (selectedIdRef.current) refreshDetail(selectedIdRef.current);
          }}
        />
        <Composer
          key={selectedId ?? "none"}
          params={params}
          conversation={selectedSummary}
          detail={detail}
          pendingRefs={pendingRefs}
          setPendingRefs={setPendingRefs}
          promptSeed={promptSeed}
          onPromptSeedConsumed={() => setPromptSeed(null)}
          error={error}
          setError={setError}
          onGenerate={(opts) => generate(opts)}
          onYoutubeUrl={(url) =>
            setParams((p) => ({ ...p, youtubeUrl: url || undefined }))
          }
          onMarkupUpload={(upload) =>
            setMarkupTarget({
              src: upload.url,
              name: upload.originalName,
              replaceUploadId: upload.id,
            })
          }
        />
      </div>

      {markupTarget && (
        <MarkupEditor
          src={markupTarget.src}
          title={markupTarget.name}
          onDone={stageMarkupBlob}
          onClose={() => setMarkupTarget(null)}
        />
      )}

      <SettingsPanel
        params={params}
        onChange={(next) => {
          if (next.model !== params.model) {
            const clamped = clampRefs(pendingRefs, next.model);
            if (clamped.notice) {
              setPendingRefs(clamped.refs);
              setError(clamped.notice);
            }
          }
          setParams(next);
        }}
      />
    </div>
  );
}
