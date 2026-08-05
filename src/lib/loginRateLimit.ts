/**
 * Per-IP login throttle: MAX_FAILURES wrong passwords within WINDOW_MS locks
 * that IP out of the login endpoint for LOCKOUT_MS — correct password
 * included. A second, global counter locks the endpoint for everyone at
 * GLOBAL_MAX_FAILURES per window, so rotating spoofed X-Forwarded-For values
 * cannot buy unlimited guesses. In-memory (single long-lived server, same
 * assumption as the job runner); restarts reset it, which is fine for this
 * threat model.
 */

export interface RateLimitOptions {
  maxFailures: number;
  windowMs: number;
  lockoutMs: number;
  globalMaxFailures: number;
}

export const DEFAULT_LIMITS: RateLimitOptions = {
  maxFailures: 10,
  windowMs: 10 * 60 * 1000,
  lockoutMs: 10 * 60 * 1000,
  globalMaxFailures: 50,
};

/**
 * Used when APP_USERNAME is configured. Buckets are keyed on the submitted
 * username instead of a spoofable IP, so a blind attacker fills buckets that
 * are not the real user's and cannot lock them out. The global cap only has to
 * bound username-space enumeration, so it sits far above anything an
 * opportunistic scanner would reach.
 */
export const USERNAME_MODE_LIMITS: RateLimitOptions = {
  maxFailures: 10,
  windowMs: 10 * 60 * 1000,
  lockoutMs: 10 * 60 * 1000,
  globalMaxFailures: 500,
};

interface IpState {
  /** Timestamps of recent failures, pruned to the window. */
  failures: number[];
  lockedUntil: number;
}

export class LoginRateLimiter {
  private readonly byIp = new Map<string, IpState>();
  /** Timestamps of recent failures across ALL IPs, pruned to the window. */
  private globalFailures: number[] = [];
  private globalLockedUntil = 0;

  constructor(private readonly opts: RateLimitOptions = DEFAULT_LIMITS) {}

  /** Is this IP (or the whole endpoint) currently locked out? */
  check(ip: string, now: number = Date.now()): { locked: boolean; retryAfterMs: number } {
    if (this.globalLockedUntil > now) {
      return { locked: true, retryAfterMs: this.globalLockedUntil - now };
    }
    const state = this.byIp.get(ip);
    if (state && state.lockedUntil > now) {
      return { locked: true, retryAfterMs: state.lockedUntil - now };
    }
    return { locked: false, retryAfterMs: 0 };
  }

  /** Record a wrong password; returns the new lock state. */
  recordFailure(ip: string, now: number = Date.now()): { locked: boolean; retryAfterMs: number } {
    this.sweep(now);
    const state = this.byIp.get(ip) ?? { failures: [], lockedUntil: 0 };
    state.failures = state.failures.filter((t) => t > now - this.opts.windowMs);
    state.failures.push(now);
    if (state.failures.length >= this.opts.maxFailures) {
      state.lockedUntil = now + this.opts.lockoutMs;
      state.failures = [];
    }
    this.byIp.set(ip, state);

    this.globalFailures = this.globalFailures.filter((t) => t > now - this.opts.windowMs);
    this.globalFailures.push(now);
    if (this.globalFailures.length >= this.opts.globalMaxFailures) {
      this.globalLockedUntil = now + this.opts.lockoutMs;
      this.globalFailures = [];
    }

    return this.check(ip, now);
  }

  /**
   * A successful login clears the IP's failure history. Global state is
   * deliberately kept: the legitimate user logging in must not reset an
   * attacker's guess budget.
   */
  recordSuccess(ip: string): void {
    this.byIp.delete(ip);
  }

  /** Drop stale entries so the map can't grow unbounded. */
  private sweep(now: number): void {
    if (this.byIp.size < 200) return;
    for (const [ip, state] of this.byIp) {
      const active =
        state.lockedUntil > now || state.failures.some((t) => t > now - this.opts.windowMs);
      if (!active) this.byIp.delete(ip);
    }
  }
}

// Survives dev hot-reloads, same pattern as the job runner's globalThis state.
const g = globalThis as unknown as { loginRateLimiter?: LoginRateLimiter };

export function getLoginRateLimiter(opts?: RateLimitOptions): LoginRateLimiter {
  g.loginRateLimiter ??= new LoginRateLimiter(opts);
  return g.loginRateLimiter;
}
