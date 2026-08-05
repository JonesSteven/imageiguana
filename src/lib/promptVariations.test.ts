import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildVariationSystemPrompt,
  parseVariations,
  VARIATION_MODES,
} from "./promptVariations";

test("system prompt states the count and the mode constraint", () => {
  for (const mode of VARIATION_MODES) {
    const sys = buildVariationSystemPrompt(mode, 3);
    assert.match(sys, /exactly 3/);
    assert.match(sys, /JSON array/);
    assert.match(sys, /self-contained/);
  }
  assert.match(buildVariationSystemPrompt("camera", 2), /camera work/i);
  assert.match(buildVariationSystemPrompt("moments", 2), /moment in time/i);
  assert.match(buildVariationSystemPrompt("poses", 2), /pose/i);
});

test("parseVariations accepts a clean array", () => {
  assert.deepEqual(parseVariations('["a photo", "another photo"]', 2), [
    "a photo",
    "another photo",
  ]);
});

test("parseVariations trims, drops empties/non-strings, and slices overflow", () => {
  assert.deepEqual(parseVariations('["  a  ", "", 42, "b", "c"]', 2), ["a", "b"]);
});

test("parseVariations rejects invalid JSON, non-arrays, and too-few prompts", () => {
  assert.throws(() => parseVariations("not json", 3), /valid JSON/);
  assert.throws(() => parseVariations('{"a": 1}', 3), /list of prompts/);
  assert.throws(() => parseVariations('["only one"]', 3), /too few/);
  assert.throws(() => parseVariations("[]", 3), /too few/);
});
