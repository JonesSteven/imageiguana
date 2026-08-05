import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MAX_PENDING_JOBS, maxPendingJobs } from "./limits";

test("maxPendingJobs parses MAX_PENDING_JOBS defensively", () => {
  assert.equal(maxPendingJobs({}), DEFAULT_MAX_PENDING_JOBS);
  assert.equal(maxPendingJobs({ MAX_PENDING_JOBS: "10" }), 10);
  assert.equal(maxPendingJobs({ MAX_PENDING_JOBS: "0" }), DEFAULT_MAX_PENDING_JOBS);
  assert.equal(maxPendingJobs({ MAX_PENDING_JOBS: "-5" }), DEFAULT_MAX_PENDING_JOBS);
  assert.equal(maxPendingJobs({ MAX_PENDING_JOBS: "abc" }), DEFAULT_MAX_PENDING_JOBS);
  assert.equal(maxPendingJobs({ MAX_PENDING_JOBS: "2.5" }), DEFAULT_MAX_PENDING_JOBS);
});
