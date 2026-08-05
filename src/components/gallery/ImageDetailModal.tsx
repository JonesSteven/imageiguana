"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MODEL_CAPS, type ModelId } from "@/lib/models";
import type { ImageDto } from "@/lib/types";
import { TagInput } from "@/components/TagInput";

export function ImageDetailModal({
  image,
  allTags,
  onImageUpdated,
  onDelete,
  onUsePrompt,
  onClose,
  onOpenConversation,
  onUseAsReference,
}: {
  image: ImageDto;
  /** Tag suggestions for the editor (all known tags). */
  allTags?: string[];
  /** Called with the server's updated image after a tag/star edit. */
  onImageUpdated: (image: ImageDto) => void;
  /** Permanently delete this image (caller removes it and closes the modal). */
  onDelete: (image: ImageDto) => void;
  /** Take a re-created prompt into the Studio composer. */
  onUsePrompt: (prompt: string) => void;
  onClose: () => void;
  onOpenConversation: (conversationId: string) => void;
  onUseAsReference: (image: ImageDto) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [recreating, setRecreating] = useState(false);
  const [recreated, setRecreated] = useState<string | null>(null);
  const [recreateError, setRecreateError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [promptCopied, setPromptCopied] = useState(false);
  const [promptSavedId, setPromptSavedId] = useState<string | null>(null);

  const recreatePrompt = useCallback(async () => {
    if (recreating) return;
    setRecreating(true);
    setRecreateError(null);
    setSavedId(null);
    setCopied(false);
    try {
      const res = await fetch("/api/image-to-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId: image.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRecreateError(data.error ?? "Could not analyze the image");
        return;
      }
      setRecreated(data.prompt);
    } catch {
      setRecreateError("Could not analyze the image");
    } finally {
      setRecreating(false);
    }
  }, [image.id, recreating]);

  const saveToLibrary = useCallback(async () => {
    if (!recreated || savedId) return;
    try {
      const res = await fetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Re-created: ${recreated.slice(0, 40)}${recreated.length > 40 ? "…" : ""}`,
          text: recreated,
          customized: true,
          tags: ["re-created"],
        }),
      });
      if (res.ok) setSavedId((await res.json()).id);
    } catch {
      /* leave button usable */
    }
  }, [recreated, savedId]);

  const savePromptToLibrary = useCallback(async () => {
    if (promptSavedId) return;
    try {
      const res = await fetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${image.prompt.slice(0, 40)}${image.prompt.length > 40 ? "…" : ""}`,
          text: image.prompt,
          customized: true,
          tags: [],
        }),
      });
      if (res.ok) setPromptSavedId((await res.json()).id);
    } catch {
      /* leave button usable */
    }
  }, [image.prompt, promptSavedId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const patchImage = useCallback(
    async (patch: { tags?: string[]; starred?: boolean }) => {
      try {
        const res = await fetch(`/api/images/${image.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) onImageUpdated(await res.json());
      } catch {
        /* transient */
      }
    },
    [image.id, onImageUpdated]
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-6" onClick={onClose}>
      <div
        className="flex flex-col lg:flex-row gap-5 max-w-6xl max-h-[90vh] w-full"
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.fileUrl}
          alt={image.prompt}
          className="flex-1 min-w-0 object-contain rounded-lg max-h-[85vh]"
        />
        <div className="w-full lg:w-72 shrink-0 space-y-4 text-sm overflow-y-auto">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-1">Prompt</h3>
            <p className="text-neutral-200 whitespace-pre-wrap">{image.prompt}</p>
            <div className="flex flex-wrap items-center gap-3 text-xs mt-1.5">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(image.prompt).then(() => setPromptCopied(true));
                }}
                className="text-neutral-400 hover:text-neutral-200"
              >
                {promptCopied ? "Copied ✓" : "Copy"}
              </button>
              <button
                onClick={() => onUsePrompt(image.prompt)}
                title="Open the Studio with this prompt in the composer"
                className="text-emerald-400/90 hover:text-emerald-300"
              >
                Use in Studio
              </button>
              {promptSavedId ? (
                <Link
                  href={`/prompts?prompt=${promptSavedId}`}
                  className="text-neutral-400 hover:text-neutral-200 underline"
                >
                  Saved ✓ — view in library
                </Link>
              ) : (
                <button
                  onClick={savePromptToLibrary}
                  className="text-neutral-400 hover:text-neutral-200"
                >
                  Save to library
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-neutral-400">
            <span className="text-neutral-600">Model</span>
            <span>{MODEL_CAPS[image.model as ModelId]?.label ?? image.model}</span>
            <span className="text-neutral-600">Dimensions</span>
            <span>{image.width && image.height ? `${image.width}×${image.height}` : "—"}</span>
            <span className="text-neutral-600">File size</span>
            <span>{(image.sizeBytes / 1024).toFixed(0)} KB</span>
            <span className="text-neutral-600">Format</span>
            <span>{image.mimeType.replace("image/", "").toUpperCase()}</span>
            <span className="text-neutral-600">Created</span>
            <span>{new Date(image.createdAt).toLocaleString()}</span>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-1.5">
              Tags
            </h3>
            <TagInput
              tags={image.tags}
              suggestions={allTags}
              onChange={(tags) => patchImage({ tags })}
            />
          </div>
          <div className="flex flex-col gap-2 pt-2">
            <button
              onClick={() => patchImage({ starred: !image.starred })}
              className={`py-2 rounded-lg border transition-colors ${
                image.starred
                  ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                  : "border-neutral-700 hover:bg-neutral-800"
              }`}
            >
              {image.starred ? "★ Starred" : "☆ Star"}
            </button>
            <a
              href={image.downloadUrl}
              className="text-center py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold transition-colors"
            >
              Download original
            </a>
            <button
              onClick={() => onOpenConversation(image.conversationId)}
              className="py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 transition-colors"
            >
              Open conversation
            </button>
            <button
              onClick={() => onUseAsReference(image)}
              title="Open the conversation with this image staged as a reference in the composer"
              className="py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 transition-colors"
            >
              📎 Use as reference in Studio
            </button>
            <button
              onClick={recreatePrompt}
              disabled={recreating}
              title="Analyze this image and write a prompt that would re-create it"
              className="py-2 rounded-lg border border-neutral-700 hover:bg-neutral-800 disabled:opacity-40 transition-colors"
            >
              {recreating ? "Analyzing…" : "📝 Re-create as prompt"}
            </button>
            {recreateError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {recreateError}
              </div>
            )}
            {recreated && (
              <div className="space-y-2">
                <textarea
                  readOnly
                  value={recreated}
                  rows={7}
                  className="w-full resize-none bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-neutral-300 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(recreated).then(() => setCopied(true));
                    }}
                    className="text-neutral-400 hover:text-neutral-200"
                  >
                    {copied ? "Copied ✓" : "Copy"}
                  </button>
                  <button
                    onClick={() => onUsePrompt(recreated)}
                    title="Open the Studio with this prompt in the composer"
                    className="text-emerald-400/90 hover:text-emerald-300"
                  >
                    Use in Studio
                  </button>
                  {savedId ? (
                    <Link
                      href={`/prompts?prompt=${savedId}`}
                      className="text-neutral-400 hover:text-neutral-200 underline"
                    >
                      Saved ✓ — view in library
                    </Link>
                  ) : (
                    <button
                      onClick={saveToLibrary}
                      className="text-neutral-400 hover:text-neutral-200"
                    >
                      Save to library
                    </button>
                  )}
                </div>
              </div>
            )}
            {confirmDelete ? (
              <button
                onClick={() => onDelete(image)}
                onBlur={() => setConfirmDelete(false)}
                className="py-2 rounded-lg border border-red-500/50 bg-red-500/10 text-red-300 hover:bg-red-500/20 transition-colors"
              >
                Really delete forever?
              </button>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="py-2 rounded-lg border border-neutral-800 text-neutral-500 hover:text-red-400 hover:border-red-500/40 transition-colors"
              >
                Delete image
              </button>
            )}
            <button onClick={onClose} className="py-2 text-neutral-500 hover:text-neutral-200">
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
