import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { executeJob } from "./execute";

interface JobRunner {
  running: Set<string>;
  ticking: boolean;
}

const globalForRunner = globalThis as unknown as { jobRunner?: JobRunner };

function getRunner(): JobRunner {
  globalForRunner.jobRunner ??= { running: new Set(), ticking: false };
  return globalForRunner.jobRunner;
}

function maxConcurrent(): number {
  const n = Number(process.env.MAX_CONCURRENT_JOBS ?? 4);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 4;
}

// A job is runnable when it has no dependency or its parent succeeded.
// Dependent jobs whose parent succeeded also have previousInteractionId
// stamped by the parent's success transaction before this can match.
const RUNNABLE: Prisma.JobWhereInput = {
  status: "pending",
  OR: [{ dependsOnJobId: null }, { dependsOn: { status: "succeeded" } }],
};

/**
 * Claim-and-run loop. Claims are atomic: updateMany re-asserts the full
 * runnable predicate, so a job can never be claimed twice (or run with a
 * failed parent) even if tick() races with other writers.
 */
export async function tick(): Promise<void> {
  const runner = getRunner();
  if (runner.ticking) return;
  runner.ticking = true;
  try {
    // Children of dead parents can never run — fail them so they don't sit
    // "queued" forever. tick() re-runs on every job completion, so this
    // fires right when a parent fails or is canceled.
    await prisma.job.updateMany({
      where: { status: "pending", dependsOn: { status: { in: ["failed", "canceled"] } } },
      data: {
        status: "failed",
        errorCode: "PARENT_FAILED",
        error: "The start frame's generation did not complete, so this end frame was skipped.",
        finishedAt: new Date(),
      },
    });

    while (runner.running.size < maxConcurrent()) {
      const candidate = await prisma.job.findFirst({
        where: RUNNABLE,
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!candidate) break;

      const claimed = await prisma.job.updateMany({
        where: { ...RUNNABLE, id: candidate.id },
        data: { status: "running", startedAt: new Date() },
      });
      if (claimed.count === 0) continue; // canceled or claimed in a race; look again

      runner.running.add(candidate.id);
      void executeJob(candidate.id)
        .catch((err) => {
          console.error(`Unhandled error executing job ${candidate.id}:`, err);
        })
        .finally(() => {
          runner.running.delete(candidate.id);
          void tick();
        });
    }
  } finally {
    runner.ticking = false;
  }
}

export function enqueue(): void {
  void tick();
}

/**
 * Called once at server boot: jobs left "running" by a crash/restart can never
 * finish (their promise died with the old process), so fail them; then resume
 * any queued work.
 */
export async function reconcileOnBoot(): Promise<void> {
  const orphaned = await prisma.job.updateMany({
    where: { status: "running" },
    data: {
      status: "failed",
      errorCode: "INTERRUPTED",
      error: "Interrupted by a server restart",
      finishedAt: new Date(),
    },
  });
  if (orphaned.count > 0) {
    console.log(`Marked ${orphaned.count} orphaned running job(s) as failed`);
  }
  await tick();
}
