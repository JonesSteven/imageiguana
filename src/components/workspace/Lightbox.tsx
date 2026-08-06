"use client";

import { useEffect, useState } from "react";

/** Minimal shape so outputs (ImageDto) and reference uploads can both open here. */
export interface LightboxImage {
  src: string;
  caption?: string;
  width?: number | null;
  height?: number | null;
  sizeBytes?: number;
  downloadUrl?: string;
  /** Full prompt that produced this image; shown expandable with actions. */
  prompt?: string;
  /** Put this image's prompt back in the composer (lightbox closes itself). */
  onReusePrompt?: () => void;
  /** Start a new conversation with this image's prompt (lightbox closes itself). */
  onReuseInNew?: () => void;
  /** Open the markup editor on this image (lightbox closes itself). */
  onMarkup?: () => void;
}

export function Lightbox({ image, onClose }: { image: LightboxImage; onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-6"
      onClick={onClose}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.src}
        alt={image.prompt ?? image.caption ?? ""}
        className="max-w-full max-h-[80vh] object-contain rounded-lg"
        onClick={(e) => e.stopPropagation()}
      />
      {image.prompt && (
        <div
          className="mt-3 max-w-2xl w-full text-sm text-neutral-300"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? "Collapse the prompt" : "Show the full prompt"}
            className={`w-full text-left whitespace-pre-wrap cursor-pointer hover:text-neutral-100 transition-colors ${
              expanded ? "" : "line-clamp-2"
            }`}
          >
            {image.prompt}
          </button>
        </div>
      )}
      <div
        className="mt-3 flex flex-wrap items-center justify-center gap-4 text-sm text-neutral-400"
        onClick={(e) => e.stopPropagation()}
      >
        {!image.prompt && image.caption && (
          <span className="max-w-md truncate" title={image.caption}>
            {image.caption}
          </span>
        )}
        {image.width && image.height && (
          <span>
            {image.width}×{image.height}
          </span>
        )}
        {image.sizeBytes !== undefined && <span>{(image.sizeBytes / 1024).toFixed(0)} KB</span>}
        {image.prompt && (
          <button
            onClick={() => {
              navigator.clipboard.writeText(image.prompt!).then(() => setCopied(true));
            }}
            className="underline hover:text-white"
          >
            {copied ? "Copied ✓" : "Copy prompt"}
          </button>
        )}
        {image.onReusePrompt && (
          <button
            onClick={() => {
              image.onReusePrompt!();
              onClose();
            }}
            title="Put this image's prompt back in the composer"
            className="underline hover:text-white"
          >
            ↺ Reuse prompt
          </button>
        )}
        {image.onReuseInNew && (
          <button
            onClick={() => {
              image.onReuseInNew!();
              onClose();
            }}
            title="Start a new conversation with this image's prompt"
            className="underline hover:text-white"
          >
            ✨ Reuse in new
          </button>
        )}
        {image.onMarkup && (
          <button
            onClick={() => {
              image.onMarkup!();
              onClose();
            }}
            title="Draw on this image to show where an edit should go"
            className="underline hover:text-white"
          >
            ✏️ Mark up
          </button>
        )}
        {image.downloadUrl && (
          <a href={image.downloadUrl} className="underline hover:text-white">
            Download
          </a>
        )}
        <button onClick={onClose} className="underline hover:text-white">
          Close
        </button>
      </div>
    </div>
  );
}
