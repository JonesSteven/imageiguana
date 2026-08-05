import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authStartupStatus,
  createSessionToken,
  getCredentials,
  isAuthEnabled,
  lockoutKey,
  requiresUsername,
  safeEqual,
  verifyCredentials,
  verifySessionToken,
} from "./auth";
import { DEFAULT_LIMITS, LoginRateLimiter, USERNAME_MODE_LIMITS } from "./loginRateLimit";

const NOW = 1_800_000_000_000;
const PW = { username: "", password: "pw" };

test("auth is disabled without APP_PASSWORD", () => {
  assert.equal(isAuthEnabled({}), false);
  assert.equal(isAuthEnabled({ APP_PASSWORD: "  " }), false);
  assert.equal(isAuthEnabled({ APP_PASSWORD: "hunter2" }), true);
});

test("startup status fails closed in production without APP_PASSWORD", () => {
  assert.equal(authStartupStatus({ APP_PASSWORD: "pw", NODE_ENV: "production" }), "enabled");
  assert.equal(authStartupStatus({ NODE_ENV: "production" }), "disabled-fatal");
  assert.equal(authStartupStatus({ APP_PASSWORD: "  ", NODE_ENV: "production" }), "disabled-fatal");
  assert.equal(authStartupStatus({}), "disabled-dev");
  assert.equal(authStartupStatus({ NODE_ENV: "development" }), "disabled-dev");
});

test("session token round-trips and expires", () => {
  const token = createSessionToken(PW, NOW);
  assert.equal(verifySessionToken(token, PW, NOW), true);
  assert.equal(verifySessionToken(token, PW, NOW + 29 * 24 * 3600 * 1000), true);
  assert.equal(verifySessionToken(token, PW, NOW + 31 * 24 * 3600 * 1000), false);
});

test("session token rejects tampering and wrong password", () => {
  const token = createSessionToken(PW, NOW);
  assert.equal(verifySessionToken(token, { username: "", password: "other-pw" }, NOW), false);
  assert.equal(verifySessionToken(`9${token}`, PW, NOW), false);
  assert.equal(verifySessionToken(token.slice(0, -1) + "0", PW, NOW), false);
  assert.equal(verifySessionToken(undefined, PW, NOW), false);
  assert.equal(verifySessionToken("garbage", PW, NOW), false);
});

test("session token is bound to the username as well as the password", () => {
  const token = createSessionToken({ username: "alice", password: "pw" }, NOW);
  assert.equal(verifySessionToken(token, { username: "alice", password: "pw" }, NOW), true);
  // Changing either half invalidates every existing session.
  assert.equal(verifySessionToken(token, { username: "bob", password: "pw" }, NOW), false);
  assert.equal(verifySessionToken(token, { username: "alice", password: "other" }, NOW), false);
  assert.equal(verifySessionToken(token, PW, NOW), false);
});

test("session key derivation is unambiguous across the username/password split", () => {
  // A naive "user:pass" concatenation would make these two identical.
  const a = createSessionToken({ username: "a:b", password: "c" }, NOW);
  const b = createSessionToken({ username: "a", password: "b:c" }, NOW);
  assert.notEqual(a, b);
  assert.equal(verifySessionToken(a, { username: "a", password: "b:c" }, NOW), false);
});

test("getCredentials reads both halves; username defaults to empty", () => {
  assert.equal(getCredentials({}), null);
  assert.equal(getCredentials({ APP_PASSWORD: "   " }), null);
  assert.deepEqual(getCredentials({ APP_PASSWORD: "pw" }), { username: "", password: "pw" });
  assert.deepEqual(getCredentials({ APP_PASSWORD: " pw ", APP_USERNAME: " alice " }), {
    username: "alice",
    password: "pw",
  });
});

test("requiresUsername reflects APP_USERNAME", () => {
  assert.equal(requiresUsername({}), false);
  assert.equal(requiresUsername({ APP_USERNAME: "  " }), false);
  assert.equal(requiresUsername({ APP_USERNAME: "alice" }), true);
});

test("verifyCredentials requires both halves to match", () => {
  const expected = { username: "alice", password: "pw" };
  assert.equal(verifyCredentials({ username: "alice", password: "pw" }, expected), true);
  assert.equal(verifyCredentials({ username: "alice", password: "no" }, expected), false);
  assert.equal(verifyCredentials({ username: "bob", password: "pw" }, expected), false);
  assert.equal(verifyCredentials({ username: "", password: "pw" }, expected), false);
  // Password-only mode: an empty submitted username matches an unset one.
  assert.equal(verifyCredentials({ username: "", password: "pw" }, PW), true);
  assert.equal(verifyCredentials({ username: "anything", password: "pw" }, PW), false);
});

test("lockoutKey normalizes so buckets cannot be split by case or padding", () => {
  assert.equal(lockoutKey("Alice"), lockoutKey("alice"));
  assert.equal(lockoutKey("  alice  "), lockoutKey("alice"));
  assert.equal(lockoutKey("ALICE"), "u:alice");
  // Namespaced so a username can never collide with an IP-keyed bucket.
  assert.notEqual(lockoutKey("1.2.3.4"), "ip:1.2.3.4");
});

test("a blind attacker cannot lock out the real username", () => {
  // The whole point of username-keyed lockout: guessing wrong usernames fills
  // other buckets, leaving the legitimate user able to log in.
  const limiter = new LoginRateLimiter(USERNAME_MODE_LIMITS);
  for (let i = 0; i < 200; i++) {
    limiter.recordFailure(lockoutKey(`guess-${i}`), NOW + i);
  }
  assert.equal(limiter.check(lockoutKey("the-real-user"), NOW + 200).locked, false);
});

test("username mode still bounds total guessing via the global cap", () => {
  const limiter = new LoginRateLimiter(USERNAME_MODE_LIMITS);
  for (let i = 0; i < USERNAME_MODE_LIMITS.globalMaxFailures; i++) {
    limiter.recordFailure(lockoutKey(`guess-${i}`), NOW + i);
  }
  assert.equal(limiter.check(lockoutKey("anyone"), NOW + 600).locked, true);
});

test("repeated attempts against one username still lock that username", () => {
  const limiter = new LoginRateLimiter(USERNAME_MODE_LIMITS);
  for (let i = 0; i < USERNAME_MODE_LIMITS.maxFailures; i++) {
    limiter.recordFailure(lockoutKey("alice"), NOW + i);
  }
  assert.equal(limiter.check(lockoutKey("alice"), NOW + 100).locked, true);
  assert.equal(limiter.check(lockoutKey("bob"), NOW + 100).locked, false);
});

test("safeEqual compares correctly", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), true);
});

test("rate limiter locks after max failures within the window", () => {
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < DEFAULT_LIMITS.maxFailures - 1; i++) {
    const r = limiter.recordFailure("1.2.3.4", NOW + i * 1000);
    assert.equal(r.locked, false, `not locked after ${i + 1} failures`);
  }
  const final = limiter.recordFailure("1.2.3.4", NOW + 9000);
  assert.equal(final.locked, true);
  assert.equal(limiter.check("1.2.3.4", NOW + 9000).locked, true);
  // Other IPs are unaffected.
  assert.equal(limiter.check("5.6.7.8", NOW + 9000).locked, false);
});

test("lockout expires after lockoutMs", () => {
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < DEFAULT_LIMITS.maxFailures; i++) limiter.recordFailure("ip", NOW);
  assert.equal(limiter.check("ip", NOW + DEFAULT_LIMITS.lockoutMs - 1).locked, true);
  assert.equal(limiter.check("ip", NOW + DEFAULT_LIMITS.lockoutMs + 1).locked, false);
});

test("failures outside the window do not accumulate", () => {
  const limiter = new LoginRateLimiter();
  // 9 failures, then a long pause: the window forgets them.
  for (let i = 0; i < 9; i++) limiter.recordFailure("ip", NOW);
  const later = NOW + DEFAULT_LIMITS.windowMs + 1000;
  const r = limiter.recordFailure("ip", later);
  assert.equal(r.locked, false);
});

test("successful login clears failure history", () => {
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < 9; i++) limiter.recordFailure("ip", NOW);
  limiter.recordSuccess("ip");
  assert.equal(limiter.recordFailure("ip", NOW + 1000).locked, false);
});

test("rotating IPs cannot bypass the global failure limit", () => {
  // The H1 exploit: one failure per spoofed IP never trips any per-IP bucket.
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < DEFAULT_LIMITS.globalMaxFailures - 1; i++) {
    const r = limiter.recordFailure(`10.0.${Math.floor(i / 250)}.${i % 250}`, NOW + i);
    assert.equal(r.locked, false, `not locked after ${i + 1} rotating failures`);
  }
  const final = limiter.recordFailure("10.99.99.99", NOW + 1000);
  assert.equal(final.locked, true);
  // Every IP is now locked out, including one never seen before.
  assert.equal(limiter.check("203.0.113.7", NOW + 1000).locked, true);
});

test("global lockout expires after lockoutMs", () => {
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < DEFAULT_LIMITS.globalMaxFailures; i++) {
    limiter.recordFailure(`ip-${i}`, NOW);
  }
  assert.equal(limiter.check("fresh-ip", NOW + DEFAULT_LIMITS.lockoutMs - 1).locked, true);
  assert.equal(limiter.check("fresh-ip", NOW + DEFAULT_LIMITS.lockoutMs + 1).locked, false);
});

test("per-IP lockout still fires before the global limit", () => {
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < DEFAULT_LIMITS.maxFailures; i++) limiter.recordFailure("ip", NOW);
  assert.equal(limiter.check("ip", NOW).locked, true);
  assert.equal(limiter.check("other-ip", NOW).locked, false);
});

test("successful login does not reset the global counter", () => {
  const limiter = new LoginRateLimiter();
  for (let i = 0; i < DEFAULT_LIMITS.globalMaxFailures - 1; i++) {
    limiter.recordFailure(`ip-${i}`, NOW);
  }
  limiter.recordSuccess("ip-0");
  assert.equal(limiter.recordFailure("ip-fresh", NOW + 1000).locked, true);
});
