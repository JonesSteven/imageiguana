import assert from "node:assert/strict";
import { test } from "node:test";
import { applyTagDiff, diffTags } from "./tags";

test("diffTags reports additions and removals", () => {
  assert.deepEqual(diffTags([], ["a", "b"]), { added: ["a", "b"], removed: [] });
  assert.deepEqual(diffTags(["a", "b"], ["a"]), { added: [], removed: ["b"] });
  assert.deepEqual(diffTags(["a", "b"], ["b", "c"]), { added: ["c"], removed: ["a"] });
  assert.deepEqual(diffTags([], []), { added: [], removed: [] });
});

test("diffTags on identical lists is a no-op", () => {
  assert.deepEqual(diffTags(["a", "b"], ["a", "b"]), { added: [], removed: [] });
});

test("applyTagDiff adds missing tags and drops removed ones", () => {
  assert.deepEqual(applyTagDiff(["x"], ["a"], []), ["x", "a"]);
  assert.deepEqual(applyTagDiff(["x", "a"], [], ["a"]), ["x"]);
  assert.deepEqual(applyTagDiff(["x", "a"], ["b"], ["a"]), ["x", "b"]);
});

test("applyTagDiff preserves image-specific tags across propagation", () => {
  // Image had conversation tag "trip" plus its own "favorite"; conversation
  // swaps "trip" for "vacation" — "favorite" must survive.
  const { added, removed } = diffTags(["trip"], ["vacation"]);
  assert.deepEqual(applyTagDiff(["trip", "favorite"], added, removed), ["favorite", "vacation"]);
});

test("applyTagDiff does not duplicate tags the image already has", () => {
  assert.deepEqual(applyTagDiff(["a", "b"], ["a"], []), ["a", "b"]);
  assert.deepEqual(applyTagDiff(["a", "a"], [], []), ["a"]);
});

test("applyTagDiff handles empty inputs", () => {
  assert.deepEqual(applyTagDiff([], [], []), []);
  assert.deepEqual(applyTagDiff([], ["a"], []), ["a"]);
  assert.deepEqual(applyTagDiff(["a"], [], []), ["a"]);
});
