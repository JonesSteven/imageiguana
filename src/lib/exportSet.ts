import { extensionForMime } from "./storage";

/**
 * Naming and manifest helpers for shot-set export (ordered zip of images to
 * feed video tools). Pure; the streaming zip lives in the route.
 */

export interface ShotEntry {
  filename: string;
  model: string;
  width: number | null;
  height: number | null;
  prompt: string;
}

/** "shot-01-a-red-fox-in-the-snow.jpg" — ordered, filesystem-safe. */
export function shotFilename(index: number, prompt: string, mime: string): string {
  const slug = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  const nn = String(index + 1).padStart(2, "0");
  return `shot-${nn}${slug ? `-${slug}` : ""}.${extensionForMime(mime)}`;
}

/**
 * Dedupe request ids while preserving first-seen order. A caller repeating one
 * id 200× otherwise makes the export read and buffer that file 200 times.
 */
export function orderedUniqueIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

/** prompts.txt content: one block per shot, in order. */
export function buildManifest(entries: ShotEntry[]): string {
  const blocks = entries.map((e) => {
    const dims = e.width && e.height ? `${e.width}x${e.height}` : "unknown size";
    return `${e.filename}\n  model: ${e.model} (${dims})\n  prompt: ${e.prompt}`;
  });
  return `Shot set exported from Image Iguana\n\n${blocks.join("\n\n")}\n`;
}
