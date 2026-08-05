import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Shared-secret auth: APP_PASSWORD, plus an optional APP_USERNAME. APP_PASSWORD
 * is required in production; only development runs without it. A successful
 * login sets a signed, expiring session cookie; the
 * signing key is derived from both parts, so changing either invalidates every
 * existing session.
 *
 * The username is a second secret, not an identity: it is never displayed,
 * never enumerated, and a wrong username is reported exactly like a wrong
 * password. Its real job is to key the login lockout, so an attacker who does
 * not know it cannot lock the legitimate user out.
 */

export const SESSION_COOKIE = "nb_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface AuthCredentials {
  /** "" when APP_USERNAME is unset (password-only mode). */
  username: string;
  password: string;
}

export function isAuthEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.APP_PASSWORD?.trim());
}

/** Configured credentials, or null when auth is disabled. */
export function getCredentials(
  env: Record<string, string | undefined> = process.env
): AuthCredentials | null {
  const password = env.APP_PASSWORD?.trim();
  if (!password) return null;
  return { username: env.APP_USERNAME?.trim() ?? "", password };
}

/** Is a username required to log in on this deployment? */
export function requiresUsername(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(env.APP_USERNAME?.trim());
}

/**
 * Bucket key for login lockout. Normalized so an attacker cannot dodge the cap
 * by varying case or padding, and prefixed so a username can never collide
 * with an IP-keyed bucket.
 */
export function lockoutKey(submittedUsername: string): string {
  return `u:${submittedUsername.trim().toLowerCase()}`;
}

/**
 * Compare a login attempt against the configured credentials.
 *
 * Both halves are always compared — never short-circuited on a username
 * mismatch — so response timing does not reveal which half was wrong.
 */
export function verifyCredentials(
  attempt: { username: string; password: string },
  expected: AuthCredentials
): boolean {
  const usernameOk = safeEqual(attempt.username, expected.username);
  const passwordOk = safeEqual(attempt.password, expected.password);
  return usernameOk && passwordOk;
}

export type AuthStartupStatus = "enabled" | "disabled-dev" | "disabled-fatal";

/**
 * Production must never serve unauthenticated: without APP_PASSWORD the whole
 * app (including the billable generate endpoints) is public. There is no
 * opt-out — this app is designed to be deployed on the internet.
 */
export function authStartupStatus(
  env: Record<string, string | undefined> = process.env
): AuthStartupStatus {
  if (isAuthEnabled(env)) return "enabled";
  return env.NODE_ENV === "production" ? "disabled-fatal" : "disabled-dev";
}

function sign(creds: AuthCredentials, message: string): string {
  // JSON-encode the pair rather than concatenating: with a plain separator,
  // username "a:b" + password "c" would derive the same key as username "a" +
  // password "b:c".
  const key = `nano-banana-session-v2:${JSON.stringify([creds.username, creds.password])}`;
  return createHmac("sha256", key).update(message).digest("hex");
}

/** Constant-time string comparison (length leak is acceptable). */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Token format: "<expiresAtMs>.<hmac>". */
export function createSessionToken(creds: AuthCredentials, now: number = Date.now()): string {
  const expiresAt = String(now + SESSION_TTL_MS);
  return `${expiresAt}.${sign(creds, expiresAt)}`;
}

export function verifySessionToken(
  token: string | undefined,
  creds: AuthCredentials,
  now: number = Date.now()
): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expiresAt = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) <= now) return false;
  return safeEqual(mac, sign(creds, expiresAt));
}
