import { NextRequest, NextResponse } from "next/server";

/**
 * Small in-memory throttle for endpoints that call the model inline (prompt
 * variations, image-to-prompt). Bounds both burst rate (sliding window) and
 * simultaneous work (concurrency), so a script can't turn button-clicks into a
 * cost/CPU spike. Single-process, resets on restart — same assumption as the
 * login limiter and job runner.
 */

export interface ThrottleOptions {
  maxPerWindow: number;
  windowMs: number;
  maxConcurrent: number;
}

export const DEFAULT_TEXT_THROTTLE: ThrottleOptions = {
  maxPerWindow: 20,
  windowMs: 60_000,
  maxConcurrent: 2,
};

/** Retry hint when concurrency (not the window) is the blocker. */
const CONCURRENCY_RETRY_MS = 2_000;

export type AcquireResult =
  | { ok: true; release: () => void }
  | { ok: false; retryAfterMs: number };

export class InlineCallThrottle {
  /** Start times of accepted calls in the current window. */
  private starts: number[] = [];
  private active = 0;

  constructor(private readonly opts: ThrottleOptions = DEFAULT_TEXT_THROTTLE) {}

  tryAcquire(now: number = Date.now()): AcquireResult {
    if (this.active >= this.opts.maxConcurrent) {
      return { ok: false, retryAfterMs: CONCURRENCY_RETRY_MS };
    }
    this.starts = this.starts.filter((t) => t > now - this.opts.windowMs);
    if (this.starts.length >= this.opts.maxPerWindow) {
      const oldest = this.starts[0];
      return { ok: false, retryAfterMs: oldest + this.opts.windowMs - now };
    }
    this.starts.push(now);
    this.active++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.active--;
    };
    return { ok: true, release };
  }
}

const g = globalThis as unknown as { textCallThrottle?: InlineCallThrottle };

export function getTextCallThrottle(): InlineCallThrottle {
  g.textCallThrottle ??= new InlineCallThrottle();
  return g.textCallThrottle;
}

/** Wrap a route handler so it 429s when the shared text throttle is saturated. */
export function withTextThrottle(
  handler: (req: NextRequest) => Promise<Response>
): (req: NextRequest) => Promise<Response> {
  return async (req: NextRequest) => {
    const gate = getTextCallThrottle().tryAcquire();
    if (!gate.ok) {
      return NextResponse.json(
        { error: "Too many prompt-tool requests — try again shortly" },
        {
          status: 429,
          headers: { "Retry-After": String(Math.max(1, Math.ceil(gate.retryAfterMs / 1000))) },
        }
      );
    }
    try {
      return await handler(req);
    } finally {
      gate.release();
    }
  };
}
