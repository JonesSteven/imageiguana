import assert from "node:assert/strict";
import { test } from "node:test";
import { InlineCallThrottle } from "./throttle";

const NOW = 1_800_000_000_000;
const OPTS = { maxPerWindow: 3, windowMs: 60_000, maxConcurrent: 2 };

test("throttle allows up to maxPerWindow then rejects with retry hint", () => {
  const t = new InlineCallThrottle(OPTS);
  // Release immediately so only the window (not concurrency) is exercised.
  for (let i = 0; i < OPTS.maxPerWindow; i++) {
    const r = t.tryAcquire(NOW + i);
    assert.equal(r.ok, true);
    if (r.ok) r.release();
  }
  const blocked = t.tryAcquire(NOW + 3);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    // Oldest start was at NOW; window frees it at NOW + windowMs.
    assert.equal(blocked.retryAfterMs, OPTS.windowMs - 3);
  }
});

test("throttle window slides so old calls stop counting", () => {
  const t = new InlineCallThrottle(OPTS);
  for (let i = 0; i < OPTS.maxPerWindow; i++) {
    const r = t.tryAcquire(NOW + i);
    if (r.ok) r.release();
  }
  // Well past the window: all prior starts have aged out.
  const later = t.tryAcquire(NOW + OPTS.windowMs + 1);
  assert.equal(later.ok, true);
});

test("throttle caps concurrent in-flight calls", () => {
  const t = new InlineCallThrottle(OPTS);
  const a = t.tryAcquire(NOW);
  const b = t.tryAcquire(NOW);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  const c = t.tryAcquire(NOW);
  assert.equal(c.ok, false); // 2 active, third blocked on concurrency
  if (a.ok) a.release();
  const d = t.tryAcquire(NOW);
  assert.equal(d.ok, true); // slot freed
});

test("release is idempotent", () => {
  const t = new InlineCallThrottle(OPTS);
  const a = t.tryAcquire(NOW);
  assert.equal(a.ok, true);
  if (a.ok) {
    a.release();
    a.release(); // must not double-decrement active
  }
  const b = t.tryAcquire(NOW);
  const c = t.tryAcquire(NOW);
  assert.equal(b.ok, true);
  assert.equal(c.ok, true); // both slots genuinely free
});
