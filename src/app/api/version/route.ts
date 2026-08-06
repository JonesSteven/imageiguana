import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Public (excluded from the auth proxy): reports when the running build was
 * produced, so stale deployments can be spotted without logging in. Exposes
 * only a timestamp — no code, config, or dependency information.
 */
export function GET() {
  return NextResponse.json({
    builtAt: process.env.NEXT_PUBLIC_BUILD_STAMP ?? "unknown",
  });
}
