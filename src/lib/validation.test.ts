import assert from "node:assert/strict";
import { test } from "node:test";
import { generateRequestSchema } from "./validation";

const base = {
  conversationId: "c1",
  prompt: "a red fox",
  references: [],
  continueConversation: false,
};

const params = (model: string, grounding: { enabled: boolean; searchTypes: string[] }) => ({
  model,
  aspectRatio: "1:1",
  imageSize: "1K",
  thinkingLevel: "default",
  grounding,
});

test("models without grounding accept empty searchTypes (regression)", () => {
  // 3.1 Flash Lite and 2.5 Flash have no grounding support; the client clamps
  // searchTypes to [] for them, which must validate when grounding is off.
  for (const model of ["gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"]) {
    const result = generateRequestSchema.safeParse({
      ...base,
      params: params(model, { enabled: false, searchTypes: [] }),
    });
    assert.equal(result.success, true, `${model}: ${result.error?.issues[0]?.message}`);
  }
});

test("grounding enabled requires at least one search type", () => {
  const result = generateRequestSchema.safeParse({
    ...base,
    params: params("gemini-3.1-flash-image", { enabled: true, searchTypes: [] }),
  });
  assert.equal(result.success, false);
  assert.match(result.error!.issues[0].message, /at least one search type/);
});

test("grounding enabled on an unsupporting model is rejected", () => {
  const result = generateRequestSchema.safeParse({
    ...base,
    params: params("gemini-3.1-flash-lite-image", { enabled: true, searchTypes: [] }),
  });
  assert.equal(result.success, false);
  assert.match(result.error!.issues[0].message, /does not support Google Search grounding/);
});

test("a fully valid grounded request passes", () => {
  const result = generateRequestSchema.safeParse({
    ...base,
    params: params("gemini-3-pro-image", { enabled: true, searchTypes: ["web_search"] }),
  });
  assert.equal(result.success, true);
});

test("one markup reference is accepted on every model", () => {
  for (const model of [
    "gemini-3.1-flash-lite-image",
    "gemini-3.1-flash-image",
    "gemini-3-pro-image",
    "gemini-2.5-flash-image",
  ]) {
    const result = generateRequestSchema.safeParse({
      ...base,
      references: [{ uploadId: "u1", role: "markup", label: "edit the red rectangle" }],
      params: params(model, { enabled: false, searchTypes: [] }),
    });
    assert.equal(result.success, true, `${model}: ${result.error?.issues[0]?.message}`);
  }
});

test("a second markup reference is rejected", () => {
  const result = generateRequestSchema.safeParse({
    ...base,
    references: [
      { uploadId: "u1", role: "markup" },
      { uploadId: "u2", role: "markup" },
    ],
    params: params("gemini-3.1-flash-image", { enabled: false, searchTypes: [] }),
  });
  assert.equal(result.success, false);
  assert.match(result.error!.issues[0].message, /at most 1 markup reference/);
});
