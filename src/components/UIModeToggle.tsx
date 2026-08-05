"use client";

import { useEffect, useState } from "react";

/**
 * Toggle between the compact UI (default) and high-visibility mode (larger
 * text and icons, higher contrast, always-visible actions). The mode is a
 * "hivis" class on <html>, applied before paint by the boot script in
 * layout.tsx and persisted in localStorage.
 */
export function UIModeToggle() {
  // null until mounted: the server can't know the mode, so render a stable
  // placeholder first to avoid a hydration mismatch.
  const [hivis, setHivis] = useState<boolean | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHivis(document.documentElement.classList.contains("hivis"));
  }, []);

  const toggle = () => {
    const next = !document.documentElement.classList.contains("hivis");
    document.documentElement.classList.toggle("hivis", next);
    try {
      localStorage.setItem("nb:uiMode", next ? "hivis" : "compact");
    } catch {
      /* private mode etc. — the toggle still works for this page */
    }
    setHivis(next);
  };

  return (
    <button
      onClick={toggle}
      title={
        hivis
          ? "Switch back to the compact interface"
          : "Switch to high-visibility mode: larger text and icons, higher contrast"
      }
      className="px-2.5 py-1 rounded-full border border-neutral-700 text-sm text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100 transition-colors"
    >
      {hivis === null ? "👁 Aa" : hivis ? "👁 Compact UI" : "👁 High visibility"}
    </button>
  );
}
