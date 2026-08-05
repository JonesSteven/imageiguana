import assert from "node:assert/strict";
import { test } from "node:test";
import { buildManifest, orderedUniqueIds, shotFilename } from "./exportSet";

test("orderedUniqueIds dedupes while preserving first-seen order", () => {
  assert.deepEqual(orderedUniqueIds(["a", "b", "a", "c", "b"]), ["a", "b", "c"]);
  assert.deepEqual(orderedUniqueIds(["x"]), ["x"]);
  assert.deepEqual(orderedUniqueIds([]), []);
  // The amplification case: 200 copies collapse to one.
  assert.deepEqual(orderedUniqueIds(Array(200).fill("dup")), ["dup"]);
});

test("shotFilename numbers, slugs, and picks the right extension", () => {
  assert.equal(shotFilename(0, "A red fox in the snow!", "image/jpeg"), "shot-01-a-red-fox-in-the-snow.jpg");
  assert.equal(shotFilename(9, "Späce: the final frontier", "image/png"), "shot-10-sp-ce-the-final-frontier.png");
  assert.equal(shotFilename(1, "", "image/webp"), "shot-02.webp");
});

test("shotFilename truncates long prompts without trailing dashes", () => {
  const name = shotFilename(0, "a ".repeat(100), "image/jpeg");
  assert.ok(name.length <= "shot-01-".length + 40 + ".jpg".length);
  assert.doesNotMatch(name, /-\.jpg$/);
});

test("buildManifest lists shots in order with model, size, and prompt", () => {
  const out = buildManifest([
    { filename: "shot-01-a.jpg", model: "gemini-3-pro-image", width: 1024, height: 1024, prompt: "a" },
    { filename: "shot-02-b.jpg", model: "gemini-3.1-flash-image", width: null, height: null, prompt: "b" },
  ]);
  assert.ok(out.indexOf("shot-01-a.jpg") < out.indexOf("shot-02-b.jpg"));
  assert.match(out, /gemini-3-pro-image \(1024x1024\)/);
  assert.match(out, /gemini-3\.1-flash-image \(unknown size\)/);
  assert.match(out, /prompt: b/);
});
