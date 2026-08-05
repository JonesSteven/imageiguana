"use client";

import {
  ASPECT_RATIOS,
  IMAGE_SIZES,
  MODEL_CAPS,
  MODEL_IDS,
  SEARCH_TYPES,
  THINKING_LEVELS,
  type GenerationParams,
  type ModelId,
  type SearchType,
} from "@/lib/models";
import { clampParams } from "./Workspace";

function ratioBox(ratio: string): { w: number; h: number } {
  const [a, b] = ratio.split(":").map(Number);
  const max = 22;
  return a >= b ? { w: max, h: Math.round((max * b) / a) } : { w: Math.round((max * a) / b), h: max };
}

export function SettingsPanel({
  params,
  onChange,
}: {
  params: GenerationParams;
  onChange: (p: GenerationParams) => void;
}) {
  const caps = MODEL_CAPS[params.model as ModelId];

  return (
    <aside className="w-72 shrink-0 overflow-y-auto bg-neutral-950 p-4 space-y-5 text-sm">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">Model</h3>
        <div className="space-y-1.5">
          {MODEL_IDS.map((id) => {
            const m: import("@/lib/models").ModelCaps = MODEL_CAPS[id];
            return (
              <button
                key={id}
                onClick={() => onChange(clampParams(params, id))}
                className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${
                  params.model === id
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : "border-neutral-800 hover:border-neutral-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{m.label}</span>
                  {m.legacy && <span className="text-[10px] text-neutral-500">legacy</span>}
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5">{m.description}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
          Aspect ratio
        </h3>
        <div className="grid grid-cols-5 gap-1.5">
          {ASPECT_RATIOS.map((r) => {
            const { w, h } = ratioBox(r);
            return (
              <button
                key={r}
                onClick={() => onChange({ ...params, aspectRatio: r })}
                className={`flex flex-col items-center gap-1 rounded-md border py-1.5 transition-colors ${
                  params.aspectRatio === r
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : "border-neutral-800 hover:border-neutral-700"
                }`}
                title={r}
              >
                <span
                  className="block border border-current text-neutral-400 rounded-[2px]"
                  style={{ width: w, height: h }}
                />
                <span className="text-[10px] text-neutral-400">{r}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
          Resolution
        </h3>
        <div className="grid grid-cols-4 gap-1.5">
          {IMAGE_SIZES.map((s) => {
            const supported = (caps.sizes as readonly string[]).includes(s);
            return (
              <button
                key={s}
                disabled={!supported}
                onClick={() => onChange({ ...params, imageSize: s })}
                title={supported ? s : `${caps.label} does not support ${s}`}
                className={`rounded-md border py-1.5 text-xs transition-colors ${
                  params.imageSize === s && supported
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : supported
                      ? "border-neutral-800 hover:border-neutral-700"
                      : "border-neutral-900 text-neutral-700 cursor-not-allowed"
                }`}
              >
                {s === "512" ? "512px" : s}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-neutral-600 mt-1.5">Output format: JPEG (API-fixed)</p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
          Thinking
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          {THINKING_LEVELS.map((t) => {
            const supported = (caps.thinking as readonly string[]).includes(t);
            return (
              <button
                key={t}
                disabled={!supported}
                onClick={() => onChange({ ...params, thinkingLevel: t })}
                title={supported ? t : `${caps.label} does not support "${t}"`}
                className={`rounded-md border py-1.5 text-xs transition-colors ${
                  params.thinkingLevel === t && supported
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : supported
                      ? "border-neutral-800 hover:border-neutral-700"
                      : "border-neutral-900 text-neutral-700 cursor-not-allowed"
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-neutral-600 mt-1.5">
          Higher thinking improves complex compositions but is slower and billed.
        </p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
          Google Search grounding
        </h3>
        {caps.searchTypes.length === 0 ? (
          <p className="text-[11px] text-neutral-600">
            Not supported by {caps.label}.
          </p>
        ) : (
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={params.grounding.enabled}
                onChange={(e) =>
                  onChange({
                    ...params,
                    grounding: { ...params.grounding, enabled: e.target.checked },
                  })
                }
                className="accent-emerald-500"
              />
              <span>Ground with Google Search</span>
            </label>
            {params.grounding.enabled &&
              SEARCH_TYPES.map((t) => {
                const supported = (caps.searchTypes as readonly SearchType[]).includes(t);
                const checked = params.grounding.searchTypes.includes(t);
                return (
                  <label
                    key={t}
                    className={`flex items-center gap-2 ml-5 ${supported ? "cursor-pointer" : "opacity-40"}`}
                    title={supported ? undefined : `${caps.label} does not support ${t}`}
                  >
                    <input
                      type="checkbox"
                      disabled={!supported}
                      checked={checked && supported}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...params.grounding.searchTypes, t]
                          : params.grounding.searchTypes.filter((x) => x !== t);
                        if (next.length === 0) return; // must keep at least one
                        onChange({ ...params, grounding: { ...params.grounding, searchTypes: next } });
                      }}
                      className="accent-emerald-500"
                    />
                    <span className="text-xs">{t === "web_search" ? "Web search" : "Image search"}</span>
                  </label>
                );
              })}
          </div>
        )}
      </div>

      {caps.videoInput && (
        <p className="text-[11px] text-neutral-600 border-t border-neutral-900 pt-3">
          ▶ This model accepts a YouTube URL for video-to-image — open the composer&apos;s 📎 Refs panel to set it.
        </p>
      )}
      {caps.interleaved && (
        <p className="text-[11px] text-neutral-600 border-t border-neutral-900 pt-3">
          ✦ This model may return text and multiple images interleaved in one turn.
        </p>
      )}
    </aside>
  );
}
