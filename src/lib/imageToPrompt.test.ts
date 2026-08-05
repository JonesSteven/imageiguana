import assert from "node:assert/strict";
import { test } from "node:test";
import {
  IMAGE_TO_PROMPT_INSTRUCTION,
  IMAGE_TO_PROMPT_SYSTEM,
  parseImageToPrompt,
} from "./imageToPrompt";

test("system prompt covers the key facets and the JSON contract", () => {
  for (const facet of [/subject/i, /setting/i, /lighting/i, /palette/i, /camera/i, /composition/i, /realism/i]) {
    assert.match(IMAGE_TO_PROMPT_SYSTEM, facet);
  }
  assert.match(IMAGE_TO_PROMPT_SYSTEM, /\{"prompt": "\.\.\."\}/);
  assert.match(IMAGE_TO_PROMPT_SYSTEM, /do not invent/i);
  assert.match(IMAGE_TO_PROMPT_INSTRUCTION, /re-creates this image/);
});

test("parseImageToPrompt accepts a valid response and trims", () => {
  assert.equal(parseImageToPrompt('{"prompt": "  a red fox  "}'), "a red fox");
});

test("parseImageToPrompt rejects bad responses", () => {
  assert.throws(() => parseImageToPrompt("not json"), /valid JSON/);
  assert.throws(() => parseImageToPrompt('["a"]'), /did not return a prompt/);
  assert.throws(() => parseImageToPrompt('{"prompt": ""}'), /did not return a prompt/);
  assert.throws(() => parseImageToPrompt('{"prompt": 42}'), /did not return a prompt/);
  assert.throws(() => parseImageToPrompt("null"), /did not return a prompt/);
});
