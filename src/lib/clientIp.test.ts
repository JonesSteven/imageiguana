import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIpFromXff } from "./clientIp";

test("clientIpFromXff reads the hop appended by the trusted proxy", () => {
  assert.equal(clientIpFromXff(null, 1), "unknown");
  assert.equal(clientIpFromXff("", 1), "unknown");
  assert.equal(clientIpFromXff("1.2.3.4", 1), "1.2.3.4");
  // The proxy appends the real client IP after any attacker-sent values.
  assert.equal(clientIpFromXff("spoofed, 9.9.9.9", 1), "9.9.9.9");
  assert.equal(clientIpFromXff("spoofA, spoofB, 9.9.9.9", 1), "9.9.9.9");
  assert.equal(clientIpFromXff(" a ,  b , c ", 2), "b");
  // Fewer hops than trusted proxies: something upstream is misbehaving.
  assert.equal(clientIpFromXff("1.2.3.4", 2), "unknown");
  // Zero trusted proxies: the header is meaningless, everyone shares a bucket.
  assert.equal(clientIpFromXff("1.2.3.4, 5.6.7.8", 0), "unknown");
  // Empty segments don't shift the count.
  assert.equal(clientIpFromXff("1.2.3.4,,", 1), "1.2.3.4");
});

