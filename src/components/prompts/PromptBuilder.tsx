"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { analyzeImageFile } from "@/lib/analyzeImage";
import { generatePrompt } from "@/lib/promptGenerator";
import {
  PROMPT_QUESTIONS,
  type PromptAnswers,
  type PromptQuestion,
} from "@/lib/promptQuestions";
import type { PromptDto } from "@/lib/types";
import { TagInput } from "@/components/TagInput";

export interface BuilderSeed {
  name: string;
  tags: string[];
  answers: PromptAnswers;
  text: string;
  customized: boolean;
}

/** An answer change stashed while awaiting the regenerate-vs-cancel decision. */
type PendingChange = { questionId: string; next: { selected: string[]; custom?: string } };

export function PromptBuilder({
  prompt,
  seed,
  onDone,
}: {
  /** Present when editing an existing saved prompt. */
  prompt?: PromptDto;
  /** Present when creating from a template (Duplicate). */
  seed?: BuilderSeed;
  onDone: () => void;
}) {
  const initial = prompt ?? seed;
  const [name, setName] = useState(initial?.name ?? "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [answers, setAnswers] = useState<PromptAnswers>(initial?.answers ?? {});
  const [text, setText] = useState(initial?.text ?? "");
  const [customized, setCustomized] = useState(initial?.customized ?? false);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Id of the row being edited; set after first save so later saves PATCH.
  const [savedId, setSavedId] = useState<string | null>(prompt?.id ?? null);
  // "Start from an image": session-only thumbnail; the description text is
  // what persists (in answers.imageDescription).
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const applyAnswer = useCallback(
    (questionId: string, next: { selected: string[]; custom?: string }) => {
      const merged = { ...answers };
      if (next.selected.length === 0 && !next.custom?.trim()) {
        delete merged[questionId]; // fully cleared = ignored
      } else {
        merged[questionId] = next;
      }
      setAnswers(merged);
      setText(generatePrompt(merged));
      setCustomized(false);
    },
    [answers]
  );

  /** Route every form change through the customized-text guard. */
  const changeAnswer = useCallback(
    (questionId: string, next: { selected: string[]; custom?: string }) => {
      if (customized) {
        setPending({ questionId, next });
      } else {
        applyAnswer(questionId, next);
      }
    },
    [customized, applyAnswer]
  );

  /** "Start from an image": upload, describe, seed answers.imageDescription. */
  const analyzeImage = useCallback(
    async (file: File) => {
      if (analyzing) return;
      setAnalyzing(true);
      setError(null);
      try {
        const { prompt: described, url } = await analyzeImageFile(file);
        setImageUrl(url);
        changeAnswer("imageDescription", { selected: [], custom: described });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not analyze the image");
      } finally {
        setAnalyzing(false);
      }
    },
    [analyzing, changeAnswer]
  );

  const save = useCallback(
    async (asNew: boolean): Promise<PromptDto | null> => {
      setSaving(true);
      setError(null);
      try {
        const body = JSON.stringify({
          name: name.trim() || "Untitled prompt",
          tags,
          answers,
          text,
          customized,
        });
        const res =
          savedId && !asNew
            ? await fetch(`/api/prompts/${savedId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body,
              })
            : await fetch("/api/prompts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body,
              });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Save failed");
          return null;
        }
        setSavedId(data.id);
        if (!name.trim()) setName(data.name);
        return data as PromptDto;
      } catch {
        setError("Save failed");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [name, tags, answers, text, customized, savedId]
  );

  const generated = useMemo(() => generatePrompt(answers), [answers]);

  return (
    <div className="flex h-full min-h-0">
      {/* Question form (overflow-x hidden so edge tooltips clip instead of adding a scrollbar) */}
      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-8 py-6 space-y-8">
        <div>
          <h2 className="text-lg font-semibold">Prompt builder</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Answer as many or as few questions as you like — skipped questions are simply left
            out. Each answer updates the prompt text on the right.
          </p>
        </div>
        <section className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Start from an image
          </h3>
          <p className="text-xs text-neutral-600 mt-0.5">
            Upload an image and the AI writes a description that re-creates it. It leads the
            prompt; answers below supplement it.
          </p>
          {answers.imageDescription?.custom ? (
            <div className="mt-2.5 flex items-start gap-3">
              {imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt="Analyzed"
                  className="w-20 h-20 rounded-lg object-cover border border-neutral-700 shrink-0"
                />
              )}
              <div className="flex-1 min-w-0 space-y-1.5">
                <textarea
                  value={answers.imageDescription.custom}
                  onChange={(e) =>
                    changeAnswer("imageDescription", {
                      selected: [],
                      custom: e.target.value || undefined,
                    })
                  }
                  rows={4}
                  className="w-full resize-none bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
                />
                <div className="flex gap-3 text-[11px]">
                  <button
                    onClick={() => imageInputRef.current?.click()}
                    disabled={analyzing}
                    className="text-neutral-400 hover:text-neutral-200 disabled:opacity-40"
                  >
                    {analyzing ? "Analyzing…" : "↻ Replace image"}
                  </button>
                  <button
                    onClick={() => {
                      changeAnswer("imageDescription", { selected: [] });
                      setImageUrl(null);
                    }}
                    className="text-neutral-500 hover:text-red-400"
                  >
                    ✕ Remove
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={() => imageInputRef.current?.click()}
              disabled={analyzing}
              className="mt-2.5 px-3 py-1.5 rounded-lg border border-dashed border-neutral-700 text-sm text-neutral-400 hover:border-neutral-500 hover:text-neutral-200 disabled:opacity-40 transition-colors"
            >
              {analyzing ? "🖼 Analyzing image…" : "🖼 Upload an image"}
            </button>
          )}
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) analyzeImage(file);
              e.target.value = "";
            }}
          />
        </section>
        {PROMPT_QUESTIONS.map((question) => (
          <QuestionSection
            key={question.id}
            question={question}
            answer={answers[question.id]}
            onChange={(next) => changeAnswer(question.id, next)}
          />
        ))}
        <div className="h-8" />
      </div>

      {/* Side panel: name, tags, live text, actions */}
      <aside className="w-96 shrink-0 border-l border-neutral-800 bg-neutral-950 flex flex-col p-4 gap-3">
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        )}
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Prompt name"
          className="bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
        />
        <TagInput tags={tags} onChange={setTags} />

        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Prompt text
          </h3>
          {customized && (
            <button
              onClick={() => {
                setText(generated);
                setCustomized(false);
              }}
              title="Discard manual edits and regenerate from the answers"
              className="text-[11px] text-emerald-400/90 hover:text-emerald-300 underline"
            >
              Reset to generated
            </button>
          )}
        </div>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCustomized(e.target.value !== generated);
          }}
          placeholder="Answer questions on the left, or type a prompt directly…"
          className="flex-1 min-h-0 resize-none bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2.5 text-sm leading-relaxed placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
        />
        {customized && (
          <p className="text-[11px] text-emerald-300/80">
            ✎ Text edited by hand — changing an answer will ask before regenerating.
          </p>
        )}

        <div className="flex flex-col gap-2">
          <button
            onClick={async () => {
              if (await save(false)) onDone();
            }}
            disabled={saving}
            className="py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-neutral-950 font-semibold text-sm transition-colors"
          >
            {saving ? "Saving…" : savedId ? "Save changes" : "Save prompt"}
          </button>
          {savedId && (
            <button
              onClick={() => save(true)}
              disabled={saving}
              title="Save a separate copy with the current content"
              className="py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 disabled:opacity-40 text-sm transition-colors"
            >
              Save as new
            </button>
          )}
          <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 pt-1">
            Use in Studio
          </div>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                const saved = await save(false);
                if (saved) router.push(`/?usePrompt=${saved.id}`);
              }}
              disabled={saving}
              title="Save, then put this prompt in the composer of your current conversation"
              className="flex-1 py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 disabled:opacity-40 text-sm transition-colors"
            >
              Add to current conversation
            </button>
            <button
              onClick={async () => {
                const saved = await save(false);
                if (saved) router.push(`/?usePrompt=${saved.id}&fresh=1`);
              }}
              disabled={saving}
              title="Save, then start a new conversation with this prompt in the composer"
              className="flex-1 py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 disabled:opacity-40 text-sm transition-colors"
            >
              Start new conversation
            </button>
          </div>
          <button onClick={onDone} className="py-1 text-sm text-neutral-500 hover:text-neutral-200">
            Back to library
          </button>
        </div>
      </aside>

      {/* Customized-text guard */}
      {pending && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-neutral-700 bg-neutral-950 p-5 space-y-4">
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-200">
              This prompt&apos;s text was edited by hand. Changing an answer will regenerate the
              text from the form and discard your manual edits.
            </div>
            <div className="flex gap-2 justify-end text-sm">
              <button
                onClick={() => setPending(null)}
                className="px-4 py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  applyAnswer(pending.questionId, pending.next);
                  setPending(null);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold transition-colors"
              >
                Regenerate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function QuestionSection({
  question,
  answer,
  onChange,
}: {
  question: PromptQuestion;
  answer?: { selected: string[]; custom?: string };
  onChange: (next: { selected: string[]; custom?: string }) => void;
}) {
  const selected = answer?.selected ?? [];
  const custom = answer?.custom ?? "";

  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
        {question.title}
      </h3>
      {question.hint && <p className="text-xs text-neutral-600 mt-0.5">{question.hint}</p>}
      {question.options.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2.5">
          {question.options.map((option) => {
            const isSelected = selected.includes(option.value);
            return (
              <div key={option.value} className="relative group">
                <button
                  onClick={() =>
                    onChange({
                      selected: isSelected
                        ? selected.filter((o) => o !== option.value)
                        : question.multi
                          ? [...selected, option.value]
                          : [option.value],
                      custom: custom || undefined,
                    })
                  }
                  className={`px-3 py-1.5 rounded-full border text-sm transition-colors ${
                    isSelected
                      ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-100"
                      : "border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-600"
                  }`}
                >
                  {option.value}
                </button>
                {/* Hover tooltip: what this option means / when to use it */}
                <div className="pointer-events-none hidden group-hover:block absolute left-0 bottom-full mb-1.5 w-64 z-20 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs leading-relaxed text-neutral-300 shadow-xl shadow-black/50">
                  {option.info}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {question.freeText &&
        (question.options.length === 0 ? (
          <textarea
            value={custom}
            onChange={(e) => onChange({ selected, custom: e.target.value || undefined })}
            rows={2}
            placeholder="Type your answer… (optional)"
            className="mt-2.5 w-full max-w-2xl resize-none bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
          />
        ) : (
          <input
            type="text"
            value={custom}
            onChange={(e) => onChange({ selected, custom: e.target.value || undefined })}
            placeholder="Other…"
            className="mt-2.5 w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
          />
        ))}
    </section>
  );
}
