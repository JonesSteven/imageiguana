import path from "node:path";
import { getDriver } from "./storage/select";

/**
 * Storage facade: computes relPath keys and delegates byte movement to
 * Supabase Storage (see storage/select.ts).
 */

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export function extensionForMime(mime: string): string {
  return EXT_BY_MIME[mime] ?? "bin";
}

function datedRelPath(kind: "images" | "thumbs", id: string, ext: string): string {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return path.join(kind, yyyy, mm, dd, `${id}.${ext}`);
}

export async function writeGeneratedImage(
  id: string,
  mime: string,
  data: Buffer
): Promise<string> {
  const rel = datedRelPath("images", id, extensionForMime(mime));
  await getDriver().write(rel, data, mime);
  return rel;
}

export async function writeThumb(id: string, data: Buffer): Promise<string> {
  const rel = datedRelPath("thumbs", id, "webp");
  await getDriver().write(rel, data, "image/webp");
  return rel;
}

export async function writeUpload(id: string, mime: string, data: Buffer): Promise<string> {
  const rel = path.join("uploads", `${id}.${extensionForMime(mime)}`);
  await getDriver().write(rel, data, mime);
  return rel;
}

export async function readDataFile(relPath: string): Promise<Buffer> {
  return getDriver().read(relPath);
}

export async function dataFileExists(relPath: string): Promise<boolean> {
  try {
    return await getDriver().exists(relPath);
  } catch {
    return false;
  }
}

/**
 * Best-effort deletion: callers delete DB rows first (source of truth), then
 * clean up storage — a failure here only leaves an invisible orphaned file.
 */
export async function deleteDataFile(relPath: string): Promise<void> {
  try {
    await getDriver().delete(relPath);
  } catch (err) {
    console.error(`Storage cleanup failed for ${relPath}:`, err);
  }
}

export function fileResponse(
  data: Buffer,
  mime: string,
  opts: { downloadName?: string } = {}
): Response {
  const headers: Record<string, string> = {
    "Content-Type": mime,
    "Content-Length": String(data.byteLength),
    // Password-gated bytes: immutable for the browser, but "private" so shared
    // caches (CDNs, corporate proxies) never store and re-serve them.
    "Cache-Control": "private, max-age=31536000, immutable",
  };
  if (opts.downloadName) {
    headers["Content-Disposition"] = `attachment; filename="${opts.downloadName.replace(/"/g, "")}"`;
  }
  return new Response(new Uint8Array(data), { headers });
}
