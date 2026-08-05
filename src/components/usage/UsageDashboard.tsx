"use client";

import { useEffect, useState } from "react";
import { MODEL_CAPS, type ModelId } from "@/lib/models";

interface Bucket {
  images: number;
  jobs: number;
  estUsd: number;
  unpriced: number;
}

interface UsageDto {
  today: Bucket;
  last7d: Bucket;
  last30d: Bucket;
  allTime: Bucket;
  perModel: { model: string; images: number; estUsd: number; unpriced: number }[];
  perDay: { date: string; images: number; estUsd: number }[];
  storageBytes: number;
  pricingLastVerified: string;
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function StatTile({ label, bucket }: { label: string; bucket: Bucket }) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold text-neutral-100">{usd(bucket.estUsd)}</div>
      <div className="mt-0.5 text-xs text-neutral-500">
        {bucket.images} image{bucket.images === 1 ? "" : "s"} · {bucket.jobs} job
        {bucket.jobs === 1 ? "" : "s"}
        {bucket.unpriced > 0 && ` · ${bucket.unpriced} unpriced`}
      </div>
    </div>
  );
}

export function UsageDashboard() {
  const [usage, setUsage] = useState<UsageDto | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    // Data fetch on mount; the fetch resolves before any setState.
     
    fetch("/api/usage")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setUsage)
      .catch(() => setError(true));
  }, []);

  if (error) {
    return <div className="p-8 text-sm text-red-300">Could not load usage data.</div>;
  }
  if (!usage) {
    return <div className="p-8 text-sm text-neutral-600">Loading…</div>;
  }

  const maxDay = Math.max(...usage.perDay.map((d) => d.estUsd), 0.0001);
  const monthLabel = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return (
    <div className="h-full overflow-y-auto p-6 max-w-4xl mx-auto space-y-6">
      <h1 className="text-lg font-semibold">Usage &amp; estimated cost</h1>

      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
        <span className="font-semibold">⚠ Estimates only.</span> Every dollar figure on this
        page is calculated from public per-image rates (last verified {usage.pricingLastVerified})
        and may be wrong — prices change, and some features (grounding, thinking levels) can be
        billed differently. Always confirm your actual spend in your{" "}
        <a
          href="https://console.cloud.google.com/billing"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-emerald-100"
        >
          Google billing console
        </a>{" "}
        and check{" "}
        <a
          href="https://ai.google.dev/pricing"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-emerald-100"
        >
          Google&apos;s official pricing
        </a>
        .
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Today" bucket={usage.today} />
        <StatTile label="Last 7 days" bucket={usage.last7d} />
        <StatTile label="Last 30 days" bucket={usage.last30d} />
        <StatTile label="All time" bucket={usage.allTime} />
      </div>

      <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-medium text-neutral-300">
            Estimated cost per day — last 30 days
          </h2>
          <span className="text-[11px] text-neutral-600">max {usd(maxDay)}</span>
        </div>
        <div className="mt-3 flex items-end gap-0.5 h-32 border-b border-neutral-800">
          {usage.perDay.map((d) => (
            <div key={d.date} className="group relative flex-1 h-full flex items-end">
              <div
                className={`w-full rounded-t-[3px] ${
                  d.estUsd > 0 ? "bg-emerald-600 group-hover:bg-emerald-500" : "bg-neutral-800/60"
                } transition-colors`}
                style={{ height: d.estUsd > 0 ? `${Math.max(4, (d.estUsd / maxDay) * 100)}%` : "2px" }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block whitespace-nowrap rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-neutral-200 z-10">
                {monthLabel(d.date)}: {d.images} image{d.images === 1 ? "" : "s"} · {usd(d.estUsd)}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-neutral-600">
          <span>{monthLabel(usage.perDay[0].date)}</span>
          <span>{monthLabel(usage.perDay[usage.perDay.length - 1].date)}</span>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
        <h2 className="text-sm font-medium text-neutral-300 mb-3">By model (all time)</h2>
        {usage.perModel.length === 0 ? (
          <p className="text-sm text-neutral-600">No images generated yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-neutral-500">
                <th className="pb-2 font-semibold">Model</th>
                <th className="pb-2 font-semibold text-right">Images</th>
                <th className="pb-2 font-semibold text-right">Est. cost</th>
              </tr>
            </thead>
            <tbody className="text-neutral-300">
              {usage.perModel.map((m) => (
                <tr key={m.model} className="border-t border-neutral-800/60">
                  <td className="py-1.5">{MODEL_CAPS[m.model as ModelId]?.label ?? m.model}</td>
                  <td className="py-1.5 text-right">{m.images}</td>
                  <td className="py-1.5 text-right">
                    {usd(m.estUsd)}
                    {m.unpriced > 0 && (
                      <span className="text-neutral-600"> (+{m.unpriced} unpriced)</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="text-xs text-neutral-600">
        Storage used: {mb(usage.storageBytes)} (originals + uploads; thumbnails not counted).
      </p>
    </div>
  );
}
