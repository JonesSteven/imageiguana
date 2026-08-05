"use client";

import { useState } from "react";
import type { ConversationSummaryDto } from "@/lib/types";
import { MODEL_CAPS, type ModelId } from "@/lib/models";
import { TagIcon } from "@/components/TagIcon";
import { TagInput } from "@/components/TagInput";

export function ConversationSidebar({
  conversations,
  total,
  onLoadMore,
  selectedId,
  onSelect,
  onNew,
  onPatch,
  onDelete,
}: {
  conversations: ConversationSummaryDto[];
  /** Total on the server; `conversations` holds only the loaded page. */
  total: number;
  onLoadMore: () => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onPatch: (
    id: string,
    patch: { title?: string; status?: "active" | "abandoned"; tags?: string[] }
  ) => void;
  /** Permanently delete the conversation and all its images. */
  onDelete: (id: string) => void;
}) {
  const [showAbandoned, setShowAbandoned] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  // Row whose tag editor is open. Tag edits propagate to every image in the
  // conversation (copy & sync).
  const [editingTagsId, setEditingTagsId] = useState<string | null>(null);
  // Row whose delete button is in its "Really?" confirm state.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const visible = conversations.filter((c) => showAbandoned || c.status !== "abandoned");
  const abandonedCount = conversations.length - conversations.filter((c) => c.status !== "abandoned").length;

  return (
    <aside className="w-64 shrink-0 flex flex-col bg-neutral-950">
      <div className="p-3">
        <button
          onClick={onNew}
          className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-sm transition-colors"
        >
          + New conversation
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        {visible.length === 0 && (
          <p className="text-sm text-neutral-600 text-center pt-8 px-4">
            No conversations yet. Start one to generate images.
          </p>
        )}
        {visible.map((c) => (
          <div
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={`group relative flex gap-2.5 items-center p-2 rounded-lg cursor-pointer transition-colors ${
              c.id === selectedId ? "bg-neutral-800" : "hover:bg-neutral-900"
            } ${c.status === "abandoned" ? "opacity-50" : ""}`}
          >
            <div className="w-10 h-10 rounded-md bg-neutral-800 overflow-hidden shrink-0 flex items-center justify-center">
              {c.latestThumbUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.latestThumbUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-neutral-600 text-lg">🖼</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              {editingId === c.id ? (
                <input
                  autoFocus
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && editTitle.trim()) {
                      onPatch(c.id, { title: editTitle.trim() });
                      setEditingId(null);
                    }
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  onBlur={() => setEditingId(null)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded px-1 py-0.5 text-sm"
                />
              ) : (
                <div
                  className="text-sm text-neutral-200 truncate"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingId(c.id);
                    setEditTitle(c.title);
                  }}
                  title="Double-click to rename"
                >
                  {c.title}
                </div>
              )}
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                <span className="truncate">
                  {MODEL_CAPS[c.model as ModelId]?.label ?? c.model}
                </span>
                {c.status === "stale" && (
                  <span className="px-1 rounded bg-orange-500/20 text-orange-300 shrink-0">stale</span>
                )}
                {c.activeJobCount > 0 && (
                  <span className="relative flex h-1.5 w-1.5 shrink-0">
                    <span className="animate-ping absolute h-full w-full rounded-full bg-emerald-400 opacity-60" />
                    <span className="relative rounded-full h-1.5 w-1.5 bg-emerald-400" />
                  </span>
                )}
                {c.tags.length > 0 && editingTagsId !== c.id && (
                  <span
                    className="shrink-0 text-neutral-500"
                    title={`Tags (applied to every image in this conversation): ${c.tags.join(", ")}`}
                  >
                    <TagIcon /> {c.tags.length}
                  </span>
                )}
              </div>
              {editingTagsId === c.id && (
                <div className="mt-1.5" onClick={(e) => e.stopPropagation()}>
                  <TagInput
                    tags={c.tags}
                    onChange={(tags) => onPatch(c.id, { tags })}
                    placeholder="Tag conversation…"
                  />
                </div>
              )}
            </div>
            <div className="flex flex-col gap-0.5 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingTagsId((prev) => (prev === c.id ? null : c.id));
                }}
                title="Edit tags — applied to every image in this conversation"
                className={`text-xs px-1 transition-opacity ${
                  editingTagsId === c.id
                    ? "text-emerald-300"
                    : "opacity-0 group-hover:opacity-100 text-neutral-500 hover:text-neutral-200"
                }`}
              >
                <TagIcon />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onPatch(c.id, { status: c.status === "abandoned" ? "active" : "abandoned" });
                }}
                title={c.status === "abandoned" ? "Restore" : "Abandon (images are kept)"}
                className="opacity-0 group-hover:opacity-100 text-neutral-500 hover:text-neutral-200 text-xs px-1 transition-opacity"
              >
                {c.status === "abandoned" ? "↩" : "✕"}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmDeleteId === c.id) {
                    setConfirmDeleteId(null);
                    onDelete(c.id);
                  } else {
                    setConfirmDeleteId(c.id);
                  }
                }}
                onBlur={() => setConfirmDeleteId(null)}
                title={
                  confirmDeleteId === c.id
                    ? "Click again to permanently delete this conversation AND all its images"
                    : "Delete permanently (conversation and all its images)"
                }
                className={`text-xs px-1 transition-opacity ${
                  confirmDeleteId === c.id
                    ? "text-red-400 hover:text-red-300"
                    : "opacity-0 group-hover:opacity-100 text-neutral-600 hover:text-red-400"
                }`}
              >
                {confirmDeleteId === c.id ? "❗" : "🗑"}
              </button>
            </div>
          </div>
        ))}
        {conversations.length < total && (
          <button
            onClick={onLoadMore}
            className="w-full py-2 text-xs text-neutral-500 hover:text-neutral-300 transition-colors"
          >
            Load older conversations ({total - conversations.length} more)
          </button>
        )}
      </div>
      {abandonedCount > 0 && (
        <button
          onClick={() => setShowAbandoned((s) => !s)}
          className="text-xs text-neutral-600 hover:text-neutral-400 py-2 border-t border-neutral-900"
        >
          {showAbandoned ? "Hide" : "Show"} {abandonedCount} abandoned
        </button>
      )}
    </aside>
  );
}
