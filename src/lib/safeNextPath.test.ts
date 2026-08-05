import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNextPath } from "./safeNextPath";

test("safeNextPath rejects cross-origin and malformed values", () => {
  // The open-redirect gadget: browsers normalize "\" to "/", so this resolves
  // to https://evil.com/ despite passing a naive startsWith("//") check.
  assert.equal(safeNextPath("/\\evil.com/login"), "/");
  assert.equal(safeNextPath("//evil.com"), "/");
  assert.equal(safeNextPath("https://evil.com"), "/");
  assert.equal(safeNextPath("javascript:alert(1)"), "/");
  assert.equal(safeNextPath("evil.com"), "/");
  assert.equal(safeNextPath(null), "/");
  assert.equal(safeNextPath(undefined), "/");
  assert.equal(safeNextPath(""), "/");
});

test("safeNextPath passes same-origin paths through unchanged", () => {
  assert.equal(safeNextPath("/"), "/");
  assert.equal(safeNextPath("/gallery?page=2"), "/gallery?page=2");
  assert.equal(safeNextPath("/conversations/abc#x"), "/conversations/abc#x");
});
