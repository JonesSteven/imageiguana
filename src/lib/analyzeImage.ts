/**
 * Client helper for the "create prompt from image" flow: upload a picked
 * file, then have the vision model describe it as a re-creation prompt.
 * Throws Error with a user-facing message on any failure.
 */
export async function analyzeImageFile(
  file: File
): Promise<{ prompt: string; uploadId: string; url: string }> {
  const form = new FormData();
  form.append("file", file);
  const up = await fetch("/api/uploads", { method: "POST", body: form });
  const upData = await up.json().catch(() => ({}));
  if (!up.ok) throw new Error(upData.error ?? "Upload failed");
  const upload = upData.uploads?.[0];
  if (!upload) throw new Error("Upload failed");

  const res = await fetch("/api/image-to-prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uploadId: upload.id }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Could not analyze the image");
  return { prompt: data.prompt, uploadId: upload.id, url: upload.url };
}
