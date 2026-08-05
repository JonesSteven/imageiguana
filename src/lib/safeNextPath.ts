/**
 * Validate a post-login ?next= value. Only same-origin path navigations
 * survive; anything else falls back to "/". Backslashes are rejected outright
 * because browsers normalize "\" to "/" for special schemes, which turns
 * "/\evil.com" into the cross-origin "//evil.com".
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.includes("\\")) return "/";
  try {
    // Resolve against a fixed dummy origin the same way the browser will
    // resolve against the real one: any origin change means a redirect away.
    const url = new URL(next, "http://n");
    if (url.origin !== "http://n") return "/";
  } catch {
    return "/";
  }
  return next;
}
