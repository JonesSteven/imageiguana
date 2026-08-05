"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PromptDto } from "@/lib/types";

export function PromptLibrary({
  prompts,
  highlightId,
  onNew,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  prompts: PromptDto[];
  /** Prompt to scroll to and highlight (a conversation turn linked here). */
  highlightId?: string | null;
  onNew: () => void;
  onEdit: (prompt: PromptDto) => void;
  onDuplicate: (prompt: PromptDto) => void;
  onDelete: (prompt: PromptDto) => void;
}) {
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const router = useRouter();
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const highlightMissing = Boolean(highlightId) && !prompts.some((p) => p.id === highlightId);

  useEffect(() => {
    if (highlightId) highlightRef.current?.scrollIntoView({ block: "center" });
  }, [highlightId, prompts]);

  const allTags = useMemo(
    () => [...new Set(prompts.flatMap((p) => p.tags))].sort(),
    [prompts]
  );
  const filtered = prompts.filter((p) => {
    if (tag && !p.tags.includes(tag)) return false;
    const needle = q.trim().toLowerCase();
    if (
      needle &&
      !p.name.toLowerCase().includes(needle) &&
      !p.text.toLowerCase().includes(needle)
    )
      return false;
    return true;
  });

  return (
    <div className="h-full overflow-y-auto">
      <div className="sticky top-0 z-10 bg-neutral-950/95 backdrop-blur border-b border-neutral-800 px-6 py-3 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-neutral-400">
          {filtered.length} prompt{filtered.length === 1 ? "" : "s"}
        </span>
        <select
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1.5"
        >
          <option value="">All tags</option>
          {allTags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search prompts…"
          className="bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1.5 placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600 w-56"
        />
        {(tag || q) && (
          <button
            onClick={() => {
              setTag("");
              setQ("");
            }}
            className="text-neutral-500 hover:text-neutral-200 underline"
          >
            Clear filters
          </button>
        )}
        <button
          onClick={onNew}
          className="ml-auto px-5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold transition-colors"
        >
          ✨ New prompt
        </button>
      </div>

      {highlightMissing && (
        <div className="mx-6 mt-4 rounded-lg border border-orange-500/30 bg-orange-500/10 px-4 py-3 text-sm text-orange-200">
          The prompt that conversation turn linked to no longer exists — it may have been deleted.
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="flex items-center justify-center h-64 text-neutral-600 text-sm">
          {prompts.length === 0
            ? "No saved prompts yet — build one with the question form."
            : "No prompts match the current filters."}
        </div>
      ) : (
        <div className="p-6 grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              ref={p.id === highlightId ? highlightRef : undefined}
              className={`rounded-xl border bg-neutral-900 p-4 flex flex-col gap-2 transition-colors ${
                p.id === highlightId
                  ? "border-emerald-500/70 ring-2 ring-emerald-500/30"
                  : "border-neutral-800 hover:border-neutral-700"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-medium leading-snug">{p.name}</h3>
                {p.customized && (
                  <span
                    className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full border border-emerald-500/40 text-emerald-300"
                    title="Text was edited by hand and no longer matches the form answers"
                  >
                    customized
                  </span>
                )}
              </div>
              {p.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {p.tags.map((t) => (
                    <button
                      key={t}
                      onClick={() => setTag(t)}
                      className="text-xs px-2 py-0.5 rounded-full border border-neutral-700 bg-neutral-950 text-neutral-400 hover:border-neutral-500 hover:text-neutral-200 transition-colors"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-sm text-neutral-400 line-clamp-2 flex-1" title={p.text}>
                {p.text || <em className="text-neutral-600">(empty prompt)</em>}
              </p>
              <div className="flex items-center justify-between text-xs text-neutral-600">
                <span>{new Date(p.updatedAt).toLocaleDateString()}</span>
                <div className="flex flex-wrap gap-2.5 justify-end">
                  <button
                    onClick={() => router.push(`/?usePrompt=${p.id}`)}
                    title="Put this prompt in the composer of your current conversation"
                    className="text-emerald-400/90 hover:text-emerald-300"
                  >
                    Add to conversation
                  </button>
                  <button
                    onClick={() => router.push(`/?usePrompt=${p.id}&fresh=1`)}
                    title="Start a new conversation with this prompt in the composer"
                    className="text-emerald-400/90 hover:text-emerald-300"
                  >
                    Start new
                  </button>
                  <button onClick={() => onEdit(p)} className="text-neutral-400 hover:text-neutral-200">
                    Edit
                  </button>
                  <button
                    onClick={() => onDuplicate(p)}
                    title="Start a new prompt using this one as a template"
                    className="text-neutral-400 hover:text-neutral-200"
                  >
                    Duplicate
                  </button>
                  {confirmDelete === p.id ? (
                    <button
                      onClick={() => {
                        setConfirmDelete(null);
                        onDelete(p);
                      }}
                      className="text-red-400 hover:text-red-300"
                    >
                      Confirm?
                    </button>
                  ) : (
                    <button
                      onClick={() => setConfirmDelete(p.id)}
                      onBlur={() => setConfirmDelete(null)}
                      className="text-neutral-500 hover:text-red-400"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
