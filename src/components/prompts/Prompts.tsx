"use client";

import { useCallback, useEffect, useState } from "react";
import type { PromptDto } from "@/lib/types";
import { PromptBuilder, type BuilderSeed } from "./PromptBuilder";
import { PromptLibrary } from "./PromptLibrary";

type View = { mode: "list" } | { mode: "builder"; prompt?: PromptDto; seed?: BuilderSeed };

export function Prompts() {
  const [prompts, setPrompts] = useState<PromptDto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>({ mode: "list" });
  // Prompt id to highlight, from /prompts?prompt=<id> (a conversation turn's
  // "From prompt" link).
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/prompts");
      if (res.ok) {
        setPrompts(await res.json());
        setLoaded(true);
      }
    } catch {
      /* transient */
    }
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const id = qs.get("prompt");
    if (id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHighlightId(id);
      // Strip the param so a refresh doesn't re-highlight.
      qs.delete("prompt");
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${qs.size > 0 ? `?${qs}` : ""}`
      );
    }
    // Data fetch on mount; refresh() awaits the network before any setState.
    refresh();
  }, [refresh]);

  if (view.mode === "builder") {
    return (
      <PromptBuilder
        prompt={view.prompt}
        seed={view.seed}
        onDone={() => {
          setView({ mode: "list" });
          refresh();
        }}
      />
    );
  }

  return (
    <PromptLibrary
      prompts={prompts}
      highlightId={loaded ? highlightId : null}
      onNew={() => setView({ mode: "builder" })}
      onEdit={(prompt) => setView({ mode: "builder", prompt })}
      onDuplicate={(prompt) =>
        setView({
          mode: "builder",
          seed: {
            name: `${prompt.name} (copy)`,
            tags: prompt.tags,
            answers: prompt.answers,
            text: prompt.text,
            customized: prompt.customized,
          },
        })
      }
      onDelete={async (prompt) => {
        await fetch(`/api/prompts/${prompt.id}`, { method: "DELETE" });
        refresh();
      }}
    />
  );
}
