"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MODEL_CAPS, MODEL_IDS, type ModelId } from "@/lib/models";
import type { ConversationSummaryDto, GalleryResponseDto, ImageDto } from "@/lib/types";
import { TagIcon } from "@/components/TagIcon";
import { ImageDetailModal } from "./ImageDetailModal";

export function Gallery() {
  const [items, setItems] = useState<ImageDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [model, setModel] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tag, setTag] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [selected, setSelected] = useState<ImageDto | null>(null);
  // Multi-select mode for bulk actions.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkTag, setBulkTag] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
    setBulkTag("");
  }, []);

  useEffect(() => {
    // Filter dropdown: bounded like every other conversation read. 200 is far
    // more than is usable in a <select>, so nothing practical is lost.
    fetch("/api/conversations?limit=200")
      .then((r) => r.json())
      .then((d) => setConversations(d.items))
      .catch(() => {});
    fetch("/api/tags")
      .then((r) => r.json())
      .then((d) => setAllTags(d.tags))
      .catch(() => {});
  }, []);

  /** Reflect a PATCHed image in the grid and the open modal. */
  const applyImageUpdate = useCallback((updated: ImageDto) => {
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setSelected((prev) => (prev?.id === updated.id ? updated : prev));
  }, []);

  const bulkAction = useCallback(
    async (action: "delete" | "star" | "unstar" | "addTag" | "removeTag") => {
      const ids = [...selectedIds];
      if (ids.length === 0 || bulkBusy) return;
      const tag = bulkTag.trim();
      if ((action === "addTag" || action === "removeTag") && !tag) return;
      setBulkBusy(true);
      try {
        const res = await fetch("/api/images/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, action, ...(tag ? { tag } : {}) }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (action === "delete") {
          const gone = new Set(ids);
          setItems((prev) => prev.filter((i) => !gone.has(i.id)));
          setTotal((t) => Math.max(0, t - (data.deleted ?? ids.length)));
          setSelected((prev) => (prev && gone.has(prev.id) ? null : prev));
          exitSelectMode();
        } else {
          const byId = new Map((data.images as ImageDto[]).map((i) => [i.id, i]));
          setItems((prev) => prev.map((i) => byId.get(i.id) ?? i));
          setConfirmBulkDelete(false);
        }
      } finally {
        setBulkBusy(false);
      }
    },
    [selectedIds, bulkBusy, bulkTag, exitSelectMode]
  );

  /** Download the selection as an ordered zip (selection order = shot order). */
  const downloadSet = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/images/export-set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const name =
        res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "shot-set.zip";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBulkBusy(false);
    }
  }, [selectedIds, bulkBusy]);

  const deleteSingle = useCallback(async (img: ImageDto) => {
    const res = await fetch(`/api/images/${img.id}`, { method: "DELETE" });
    if (!res.ok) return;
    setItems((prev) => prev.filter((i) => i.id !== img.id));
    setTotal((t) => Math.max(0, t - 1));
    setSelected(null);
  }, []);

  const toggleStar = useCallback(
    async (img: ImageDto) => {
      try {
        const res = await fetch(`/api/images/${img.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ starred: !img.starred }),
        });
        if (res.ok) applyImageUpdate(await res.json());
      } catch {
        /* transient */
      }
    },
    [applyImageUpdate]
  );

  const load = useCallback(
    async (pageToLoad: number, replace: boolean) => {
      // Yield so state updates never run synchronously inside a calling effect.
      await Promise.resolve();
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        qs.set("page", String(pageToLoad));
        if (model) qs.set("model", model);
        if (conversationId) qs.set("conversationId", conversationId);
        if (from) qs.set("from", from);
        if (to) qs.set("to", to);
        if (tag) qs.set("tag", tag);
        if (starredOnly) qs.set("starred", "1");
        const res = await fetch(`/api/images?${qs}`);
        if (!res.ok) return;
        const data: GalleryResponseDto = await res.json();
        setTotal(data.total);
        setItems((prev) => (replace ? data.items : [...prev, ...data.items]));
        setPage(pageToLoad);
      } finally {
        setLoading(false);
      }
    },
    [model, conversationId, from, to, tag, starredOnly]
  );

  useEffect(() => {
    // Data fetch on mount/filter change; load() yields before any setState.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(1, true);
  }, [load]);

  // Infinite scroll.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !loading && items.length < total) {
        load(page + 1, false);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [load, loading, items.length, total, page]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="sticky top-0 z-10 bg-neutral-950/95 backdrop-blur border-b border-neutral-800 px-6 py-3 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-neutral-400">
          {total} image{total === 1 ? "" : "s"}
        </span>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1.5"
        >
          <option value="">All models</option>
          {MODEL_IDS.map((id) => (
            <option key={id} value={id}>
              {MODEL_CAPS[id as ModelId].label}
            </option>
          ))}
        </select>
        <select
          value={conversationId}
          onChange={(e) => setConversationId(e.target.value)}
          className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1.5 max-w-52"
        >
          <option value="">All conversations</option>
          {conversations.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <select
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1.5 max-w-40"
        >
          <option value="">All tags</option>
          {allTags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          onClick={() => setStarredOnly((v) => !v)}
          title={starredOnly ? "Show all images" : "Show only starred images"}
          className={`px-2.5 py-1.5 rounded-md border transition-colors ${
            starredOnly
              ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300"
              : "border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200"
          }`}
        >
          ★ Starred
        </button>
        <label className="flex items-center gap-1.5 text-neutral-400">
          from
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1"
          />
        </label>
        <label className="flex items-center gap-1.5 text-neutral-400">
          to
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1"
          />
        </label>
        {(model || conversationId || from || to || tag || starredOnly) && (
          <button
            onClick={() => {
              setModel("");
              setConversationId("");
              setFrom("");
              setTo("");
              setTag("");
              setStarredOnly(false);
            }}
            className="text-neutral-500 hover:text-neutral-200 underline"
          >
            Clear filters
          </button>
        )}
        <button
          onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
          title={selectMode ? "Exit selection mode" : "Select images for bulk actions"}
          className={`ml-auto px-2.5 py-1.5 rounded-md border transition-colors ${
            selectMode
              ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300"
              : "border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200"
          }`}
        >
          {selectMode ? "✕ Done" : "☑ Select"}
        </button>
      </div>

      {selectMode && (
        <div className="sticky top-[53px] z-10 bg-neutral-900/95 backdrop-blur border-b border-neutral-800 px-6 py-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-neutral-300">
            {selectedIds.size} selected
          </span>
          {confirmBulkDelete ? (
            <button
              onClick={() => bulkAction("delete")}
              disabled={bulkBusy || selectedIds.size === 0}
              className="text-red-400 hover:text-red-300 font-medium disabled:opacity-40"
            >
              Really delete {selectedIds.size} image{selectedIds.size === 1 ? "" : "s"}?
            </button>
          ) : (
            <button
              onClick={() => setConfirmBulkDelete(true)}
              disabled={selectedIds.size === 0}
              className="text-neutral-400 hover:text-red-400 disabled:opacity-40"
            >
              Delete
            </button>
          )}
          <button
            onClick={() => bulkAction("star")}
            disabled={bulkBusy || selectedIds.size === 0}
            className="text-neutral-400 hover:text-emerald-300 disabled:opacity-40"
          >
            ★ Star
          </button>
          <button
            onClick={() => bulkAction("unstar")}
            disabled={bulkBusy || selectedIds.size === 0}
            className="text-neutral-400 hover:text-neutral-200 disabled:opacity-40"
          >
            ☆ Unstar
          </button>
          <span className="flex items-center gap-1.5">
            <input
              type="text"
              value={bulkTag}
              onChange={(e) => setBulkTag(e.target.value.replace(/"/g, ""))}
              placeholder="tag…"
              list="gallery-bulk-tags"
              className="w-28 bg-neutral-950 border border-neutral-800 rounded-md px-2 py-1 text-xs placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
            />
            <datalist id="gallery-bulk-tags">
              {allTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <button
              onClick={() => bulkAction("addTag")}
              disabled={bulkBusy || selectedIds.size === 0 || !bulkTag.trim()}
              className="text-neutral-400 hover:text-neutral-200 disabled:opacity-40"
            >
              + Add tag
            </button>
            <button
              onClick={() => bulkAction("removeTag")}
              disabled={bulkBusy || selectedIds.size === 0 || !bulkTag.trim()}
              className="text-neutral-400 hover:text-neutral-200 disabled:opacity-40"
            >
              − Remove tag
            </button>
          </span>
          <button
            onClick={downloadSet}
            disabled={bulkBusy || selectedIds.size === 0}
            title="Download the selected images as a zip in selection order (shot-01, shot-02, …) with a prompts manifest"
            className="text-neutral-400 hover:text-neutral-200 disabled:opacity-40"
          >
            ⬇ Download set
          </button>
          <button
            onClick={() => {
              setSelectedIds(new Set(items.map((i) => i.id)));
            }}
            className="text-neutral-500 hover:text-neutral-200 underline"
          >
            Select all loaded
          </button>
        </div>
      )}

      {items.length === 0 && !loading ? (
        <div className="flex items-center justify-center h-64 text-neutral-600 text-sm">
          No images yet — generate some in the Studio.
        </div>
      ) : (
        <div className="p-6 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {items.map((img) => (
            // The card is a <button>, so the star lives as a positioned
            // sibling in this wrapper (nested buttons are invalid HTML).
            <div key={img.id} className="group relative">
              <button
                onClick={() =>
                  selectMode
                    ? setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(img.id)) next.delete(img.id);
                        else next.add(img.id);
                        return next;
                      })
                    : setSelected(img)
                }
                className={`w-full rounded-xl overflow-hidden border transition-colors bg-neutral-900 text-left ${
                  selectMode && selectedIds.has(img.id)
                    ? "border-emerald-500 ring-2 ring-emerald-500/40"
                    : "border-neutral-800 hover:border-neutral-600"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.thumbUrl}
                  alt={img.prompt}
                  loading="lazy"
                  className="w-full aspect-square object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2.5 opacity-0 group-hover:opacity-100 transition-opacity rounded-b-xl">
                  <div className="text-xs text-neutral-200 line-clamp-2">{img.prompt}</div>
                  <div className="text-[10px] text-neutral-400 mt-0.5">
                    {MODEL_CAPS[img.model as ModelId]?.label ?? img.model} ·{" "}
                    {new Date(img.createdAt).toLocaleDateString()}
                  </div>
                  {img.tags.length > 0 && (
                    <div className="text-[10px] text-neutral-400 mt-0.5 truncate">
                      <TagIcon /> {img.tags.join(", ")}
                    </div>
                  )}
                </div>
              </button>
              {selectMode ? (
                <div
                  className={`pointer-events-none absolute top-2 left-2 z-10 w-5 h-5 rounded border text-xs leading-5 text-center ${
                    selectedIds.has(img.id)
                      ? "bg-emerald-500 border-emerald-500 text-neutral-950"
                      : "bg-black/60 border-neutral-500 text-transparent"
                  }`}
                >
                  ✓
                </div>
              ) : (
                <button
                  onClick={() => toggleStar(img)}
                  title={img.starred ? "Unstar" : "Star"}
                  className={`absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/60 text-sm leading-7 text-center transition-opacity ${
                    img.starred
                      ? "text-emerald-400"
                      : "text-neutral-300 opacity-0 group-hover:opacity-100 hover:text-emerald-300"
                  }`}
                >
                  {img.starred ? "★" : "☆"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {loading && <div className="text-center text-neutral-600 text-sm pb-6">Loading…</div>}
      <div ref={sentinelRef} className="h-1" />

      {selected && (
        <ImageDetailModal
          image={selected}
          allTags={allTags}
          onImageUpdated={applyImageUpdate}
          onDelete={deleteSingle}
          onUsePrompt={(prompt) => {
            // One-shot handoff; Workspace consumes it on boot.
            sessionStorage.setItem("nb:pendingPrompt", prompt);
            router.push("/");
          }}
          onClose={() => setSelected(null)}
          onOpenConversation={(cid) => router.push(`/?conversation=${cid}`)}
          onUseAsReference={(img) =>
            router.push(`/?conversation=${img.conversationId}&stageImage=${img.id}`)
          }
        />
      )}
    </div>
  );
}
