"use client";

import { useCallback, useId, useState } from "react";

/**
 * Tag pill editor: pills with per-pill remove, plus an input that commits on
 * Enter, a typed comma, or blur. Double quotes are stripped (the API rejects
 * them — they'd break exact tag filtering). Optional datalist suggestions.
 */
export function TagInput({
  tags,
  onChange,
  suggestions,
  placeholder,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
}) {
  const [input, setInput] = useState("");
  const listId = useId();

  const commit = useCallback(
    (raw: string) => {
      const t = raw.trim().replace(/,$/, "").replace(/"/g, "").trim();
      if (t && !tags.includes(t)) onChange([...tags, t]);
      setInput("");
    },
    [tags, onChange]
  );

  const available = (suggestions ?? []).filter((s) => !tags.includes(s));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <span
          key={t}
          className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border border-neutral-700 bg-neutral-900 text-neutral-300"
        >
          {t}
          <button
            onClick={() => onChange(tags.filter((x) => x !== t))}
            className="text-neutral-500 hover:text-red-400"
            title="Remove tag"
          >
            ✕
          </button>
        </span>
      ))}
      <input
        type="text"
        value={input}
        list={available.length > 0 ? listId : undefined}
        onChange={(e) => {
          if (e.target.value.endsWith(",")) {
            commit(e.target.value);
          } else {
            setInput(e.target.value);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(input);
          }
        }}
        onBlur={() => commit(input)}
        placeholder={placeholder ?? (tags.length === 0 ? "Add tags (Enter or comma)" : "Add tag…")}
        className="flex-1 min-w-28 bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1 text-xs placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
      />
      {available.length > 0 && (
        <datalist id={listId}>
          {available.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </div>
  );
}
