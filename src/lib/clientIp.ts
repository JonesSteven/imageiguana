/**
 * Client IP derivation for rate limiting. X-Forwarded-For is client-supplied
 * text: each proxy in the chain APPENDS the address it saw, so only the
 * rightmost N entries (N = number of trusted proxies in front of the app) can
 * be believed — everything left of those is attacker-authored.
 */

/**
 * Number of reverse proxies in front of the app that append to
 * X-Forwarded-For. Fixed at 1: the app always sits behind exactly one edge —
 * the hosting platform's ingress / TLS terminator.
 */
export const TRUSTED_PROXY_COUNT = 1;

/** The hop appended by the outermost trusted proxy; "unknown" when absent. */
export function clientIpFromXff(xff: string | null, proxies: number): string {
  if (proxies < 1 || !xff) return "unknown";
  const parts = xff
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length >= proxies ? parts[parts.length - proxies] : "unknown";
}
