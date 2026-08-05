/**
 * Cost/resource ceilings for the paid endpoints. Kept as pure env parsing so
 * they can be unit-tested; the DB count that enforces the pending cap lives in
 * the generate route.
 */

export const DEFAULT_MAX_PENDING_JOBS = 50;

/** Max jobs allowed in pending+running state across the whole app. */
export function maxPendingJobs(
  env: Record<string, string | undefined> = process.env
): number {
  const n = Number(env.MAX_PENDING_JOBS ?? DEFAULT_MAX_PENDING_JOBS);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MAX_PENDING_JOBS;
}
