import assert from "node:assert/strict";
import { test } from "node:test";
import { composeGuidance, composePrompt, type RefMeta } from "./promptEngine";

const PROMPT = "A cozy cafe scene at golden hour";

test("no refs returns the prompt verbatim", () => {
  assert.equal(composePrompt(PROMPT, []), PROMPT);
});

test("all unlabeled objects is a no-op (pre-roles behavior)", () => {
  const refs: RefMeta[] = [
    { role: "object" },
    { role: "object", label: null },
    { role: "object", label: "" },
  ];
  assert.equal(composePrompt(PROMPT, refs), PROMPT);
});

test("labeled object triggers injection with correct ordinal", () => {
  const out = composePrompt(PROMPT, [{ role: "object", label: "red mug" }]);
  assert.ok(out.startsWith(PROMPT + "\n\n"));
  assert.match(out, /- Image 1: "red mug", an object\/element/);
});

test("mixed roles get one line each in order", () => {
  const refs: RefMeta[] = [
    { role: "object" },
    { role: "character", label: "Sarah" },
    { role: "style" },
  ];
  const out = composePrompt(PROMPT, refs);
  assert.match(out, /- Image 1: an object\/element/);
  assert.match(out, /- Image 2: the character "Sarah"/);
  assert.match(out, /- Image 3: a style reference — match its artistic style/);
});

test("consecutive same-label character refs collapse into a range", () => {
  const refs: RefMeta[] = [
    { role: "object", label: "red mug" },
    { role: "character", label: "Sarah" },
    { role: "character", label: "Sarah" },
    { role: "character", label: "Tom" },
  ];
  const out = composePrompt(PROMPT, refs);
  assert.match(out, /- Images 2-3 show the same character, "Sarah"/);
  assert.match(out, /- Image 4: the character "Tom"/);
  assert.doesNotMatch(out, /- Image 2: the character "Sarah"/);
});

test("unlabeled character refs do not collapse", () => {
  const refs: RefMeta[] = [{ role: "character" }, { role: "character" }];
  const out = composePrompt(PROMPT, refs);
  assert.match(out, /- Image 1: a character —/);
  assert.match(out, /- Image 2: a character —/);
});

test("prepending a seed shifts every ordinal by one", () => {
  const refs: RefMeta[] = [
    { role: "character", label: "Sarah" },
    { role: "style", label: "watercolor" },
  ];
  const seed: RefMeta = { role: "object", label: "the previous result in this conversation" };
  const out = composePrompt(PROMPT, [seed, ...refs]);
  assert.match(out, /- Image 1: "the previous result in this conversation", an object\/element/);
  assert.match(out, /- Image 2: the character "Sarah"/);
  assert.match(out, /- Image 3: a style reference \("watercolor"\)/);
});

test("composeGuidance returns null on no-op and the exact appended block otherwise", () => {
  assert.equal(composeGuidance([{ role: "object" }]), null);
  const refs: RefMeta[] = [{ role: "character", label: "Sarah" }];
  const guidance = composeGuidance(refs);
  assert.ok(guidance?.startsWith("The reference images that follow, in order:"));
  assert.equal(composePrompt(PROMPT, refs), `${PROMPT}\n\n${guidance}`);
});

test("a markup ref always triggers injection, even unlabeled", () => {
  const out = composePrompt(PROMPT, [{ role: "markup" }]);
  assert.ok(out.startsWith(PROMPT + "\n\n"));
  assert.match(out, /- Image 1: the image to edit, annotated with drawn markup —/);
  assert.match(out, /must not appear in the output/);
});

test("a labeled markup ref quotes the note and precedes other refs", () => {
  const refs: RefMeta[] = [
    { role: "markup", label: "cake goes in the red rectangle" },
    { role: "object", label: "red mug" },
  ];
  const out = composePrompt(PROMPT, refs);
  assert.match(out, /- Image 1: the image to edit, annotated with drawn markup \("cake goes in the red rectangle"\)/);
  assert.match(out, /- Image 2: "red mug", an object\/element/);
});

test("user prompt is preserved verbatim at the start", () => {
  const tricky = 'Line one\n"quoted"\n- Image 99: not a ref';
  const out = composePrompt(tricky, [{ role: "style" }]);
  assert.ok(out.startsWith(tricky + "\n\nThe reference images that follow, in order:\n"));
});
