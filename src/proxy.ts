import { NextResponse, type NextRequest } from "next/server";
import {
  authStartupStatus,
  getCredentials,
  SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/auth";

/**
 * Password gate for the whole app. Stateless by design (the proxy should not
 * rely on shared globals): it only verifies the signed session cookie. Login
 * attempts and rate limiting live in /api/login.
 */
export function proxy(request: NextRequest) {
  // Fail closed: instrumentation.ts already refuses to boot in this state, but
  // if a request somehow arrives anyway, serve nothing rather than everything.
  const status = authStartupStatus(process.env);
  if (status === "disabled-fatal") {
    return NextResponse.json(
      { error: "Server misconfigured: APP_PASSWORD is required in production" },
      { status: 503 }
    );
  }
  if (status !== "enabled") return NextResponse.next();
  const creds = getCredentials(process.env)!;

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (verifySessionToken(token, creds)) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const login = new URL("/login", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything is protected except the login page + endpoint and static assets.
  // _next/image is intentionally NOT excluded: the image optimizer is disabled
  // (next.config images.unoptimized) and the app never uses next/image, so the
  // route stays gated rather than reachable pre-auth.
  matcher: ["/((?!login|api/login|api/version|_next/static|favicon.ico).*)"],
};
