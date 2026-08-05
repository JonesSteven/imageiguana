"use client";

import { useEffect, useRef, useState } from "react";
import type { JobDto } from "@/lib/types";

function elapsed(from: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(from).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function ActiveJobsIndicator() {
  const [jobs, setJobs] = useState<JobDto[]>([]);
  const [open, setOpen] = useState(false);
  const [, forceTick] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/jobs?active=1");
        if (res.ok && alive) setJobs(await res.json());
      } catch {
        /* server briefly unreachable; keep last state */
      }
    };
    poll();
    const id = setInterval(poll, 2500);
    const tick = setInterval(() => forceTick((n) => n + 1), 1000);
    return () => {
      alive = false;
      clearInterval(id);
      clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  if (jobs.length === 0) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 text-sm px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20 transition-colors"
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
        </span>
        {jobs.length} generating
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-50 w-80 rounded-lg border border-neutral-800 bg-neutral-900 shadow-xl p-2 space-y-1">
          {jobs.map((j) => (
            <div key={j.id} className="px-2 py-1.5 rounded text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-neutral-200">{j.conversationTitle ?? "Conversation"}</span>
                <span className="text-xs text-neutral-500 shrink-0">
                  {j.status === "running" && j.startedAt ? elapsed(j.startedAt) : "queued"}
                </span>
              </div>
              <div className="truncate text-xs text-neutral-500">{j.prompt}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
