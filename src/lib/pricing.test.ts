import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateImageCost } from "./pricing";
import { IMAGE_SIZES, MODEL_CAPS, MODEL_IDS } from "./models";

test("every model has a price for every size it supports", () => {
  for (const model of MODEL_IDS) {
    for (const size of MODEL_CAPS[model].sizes) {
      const cost = estimateImageCost(model, size);
      assert.equal(typeof cost, "number", `${model} @ ${size}`);
      assert.ok(cost! > 0 && cost! < 1, `${model} @ ${size} sane: ${cost}`);
    }
  }
});

test("unknown model or size returns null", () => {
  assert.equal(estimateImageCost("not-a-model", "1K"), null);
  assert.equal(estimateImageCost("gemini-3-pro-image", "8K"), null);
  // Flash Lite doesn't support 4K.
  assert.equal(estimateImageCost("gemini-3.1-flash-lite-image", "4K"), null);
});

test("4K costs at least as much as 1K on every model", () => {
  for (const model of MODEL_IDS) {
    const oneK = estimateImageCost(model, "1K");
    const fourK = estimateImageCost(model, "4K");
    if (oneK != null && fourK != null) assert.ok(fourK >= oneK, model);
  }
});

test("all price entries reference real size tiers", () => {
  for (const model of MODEL_IDS) {
    for (const size of IMAGE_SIZES) {
      const cost = estimateImageCost(model, size);
      if (cost != null) {
        assert.ok((MODEL_CAPS[model].sizes as readonly string[]).includes(size), `${model} @ ${size}`);
      }
    }
  }
});
