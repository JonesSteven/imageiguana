import { NextRequest, NextResponse } from "next/server";
import {
  authStartupStatus,
  createSessionToken,
  getCredentials,
  lockoutKey,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  verifyCredentials,
} from "@/lib/auth";
import { clientIpFromXff, TRUSTED_PROXY_COUNT } from "@/lib/clientIp";
import {
  DEFAULT_LIMITS,
  getLoginRateLimiter,
  USERNAME_MODE_LIMITS,
} from "@/lib/loginRateLimit";

export const dynamic = "force-dynamic";

/** Fixed pause on every failed attempt; caps raw guessing throughput. */
const FAILURE_DELAY_MS = 250;

/**
 * Identical for every rejection — wrong username, wrong password, or both.
 * Never reveal which half failed, or the username stops being a secret.
 */
const REJECTION = "Username or password incorrect";

function clientIp(req: NextRequest): string {
  return clientIpFromXff(req.headers.get("x-forwarded-for"), TRUSTED_PROXY_COUNT);
}

export async function POST(req: NextRequest) {
  const status = authStartupStatus();
  if (status === "disabled-fatal") {
    // This route bypasses the proxy matcher, so it must fail closed on its own.
    return NextResponse.json(
      { error: "Server misconfigured: APP_PASSWORD is required in production" },
      { status: 503 }
    );
  }
  if (status !== "enabled") {
    return NextResponse.json({ ok: true, authDisabled: true });
  }
  const creds = getCredentials()!;
  const usernameMode = creds.username !== "";
  const limiter = getLoginRateLimiter(usernameMode ? USERNAME_MODE_LIMITS : DEFAULT_LIMITS);

  // The body must be read before the lockout check, because in username mode
  // the submitted username *is* the bucket key.
  const body = await req.json().catch(() => null);
  const attempt = {
    username: typeof body?.username === "string" ? body.username : "",
    password: typeof body?.password === "string" ? body.password : "",
  };

  // Keying on the username confines a blind attacker to buckets that aren't
  // the real user's, so they can't lock the real user out. Without a configured
  // username there is nothing to key on, so fall back to the client IP.
  const key = usernameMode ? lockoutKey(attempt.username) : `ip:${clientIp(req)}`;

  const pre = limiter.check(key);
  if (pre.locked) {
    const minutes = Math.ceil(pre.retryAfterMs / 60_000);
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
      { status: 429, headers: { "Retry-After": String(Math.ceil(pre.retryAfterMs / 1000)) } }
    );
  }

  if (!verifyCredentials(attempt, creds)) {
    const after = limiter.recordFailure(key);
    await new Promise((resolve) => setTimeout(resolve, FAILURE_DELAY_MS));
    if (after.locked) {
      const minutes = Math.ceil(after.retryAfterMs / 60_000);
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
        { status: 429, headers: { "Retry-After": String(Math.ceil(after.retryAfterMs / 1000)) } }
      );
    }
    return NextResponse.json({ error: REJECTION }, { status: 401 });
  }

  limiter.recordSuccess(key);
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: SESSION_COOKIE,
    value: createSessionToken(creds),
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    // Only mark Secure when actually served over https (localhost is http).
    secure: req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:",
  });
  return res;
}
