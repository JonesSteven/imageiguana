import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePrompt, joinNatural, withArticle } from "./promptGenerator";
import type { PromptAnswers } from "./promptQuestions";

test("empty answers produce an empty string", () => {
  assert.equal(generatePrompt({}), "");
  assert.equal(generatePrompt({ style: { selected: [] } }), "");
  assert.equal(generatePrompt({ subject: { selected: [], custom: "   " } }), "");
});

test("subject-only produces a single clean sentence", () => {
  const out = generatePrompt({ subject: { selected: [], custom: "a red fox in the snow" } });
  assert.equal(out, "An image of a red fox in the snow.");
});

test("full answers read as narrative sentences", () => {
  const answers: PromptAnswers = {
    subject: { selected: [], custom: "an old fisherman mending nets" },
    style: { selected: ["photorealistic", "cinematic"] },
    cameraAngle: { selected: ["close-up"] },
    setting: { selected: [], custom: "a busy harbor" },
    era: { selected: ["the 1960s"] },
    medium: { selected: ["35mm film"] },
    lens: { selected: ["an 85mm portrait lens", "shallow depth of field"] },
    lighting: { selected: ["warm golden-hour glow"] },
    mood: { selected: ["nostalgic"] },
    palette: { selected: ["muted desaturated colors"] },
  };
  const out = generatePrompt(answers);
  assert.equal(
    out,
    "A photorealistic and cinematic close-up of an old fisherman mending nets, set in a busy harbor in the 1960s. " +
      "Captured on 35mm film with an 85mm portrait lens and shallow depth of field. " +
      "The lighting is warm golden-hour glow, creating a nostalgic atmosphere. " +
      "The color palette features muted desaturated colors."
  );
});

test("skipped questions leave no dangling connectors or double spaces", () => {
  const out = generatePrompt({
    mood: { selected: ["eerie"] },
    weather: { selected: ["thick fog"] },
  });
  assert.equal(out, "The weather features thick fog. The atmosphere is eerie.");
  assert.doesNotMatch(out, /\s{2,}|, \./);
});

test("custom 'other' text merges into an option question's list", () => {
  const out = generatePrompt({
    style: { selected: ["watercolor"], custom: "children's book illustration" },
    subject: { selected: [], custom: "a sleeping cat" },
  });
  assert.match(out, /^A watercolor and children's book illustration image of a sleeping cat\./);
});

test("a/an chooses correctly and respects existing articles", () => {
  assert.equal(withArticle("epic scene"), "an epic scene");
  assert.equal(withArticle("serene atmosphere"), "a serene atmosphere");
  assert.equal(withArticle("an 85mm portrait lens"), "an 85mm portrait lens");
  const out = generatePrompt({ style: { selected: ["isometric"] } });
  assert.match(out, /^An isometric image/);
});

test("focus answers get their own sentence after optics", () => {
  const out = generatePrompt({
    subject: { selected: [], custom: "a violinist" },
    lens: { selected: ["an 85mm portrait lens"] },
    focus: {
      selected: ["portrait-style focus with a blurred background", "creamy bokeh in the out-of-focus areas"],
    },
  });
  assert.equal(
    out,
    "An image of a violinist. Shot with an 85mm portrait lens. " +
      "The image uses portrait-style focus with a blurred background and creamy bokeh in the out-of-focus areas."
  );
});

test("format purposes append their detail guidance after the purpose sentence", () => {
  const out = generatePrompt({
    subject: { selected: [], custom: "a grizzled sea captain" },
    purpose: { selected: ["character sheet for a film"] },
  });
  assert.equal(
    out,
    "An image of a grizzled sea captain. It is designed as a character sheet for a film. " +
      "Lay it out as a clean character reference sheet: the same character repeated in a single evenly spaced row or grid " +
      "on a plain neutral background, shown full-body from the front, three-quarter, side, and back angles, all at identical " +
      "scale in the same outfit, neutral standing pose, and flat even lighting, plus one or two head-and-shoulders insets " +
      "showing different facial expressions. Do not add names, titles, logos, annotations, color swatches, or any other text."
  );
});

test("purposes without a detail add no extra guidance", () => {
  const out = generatePrompt({
    subject: { selected: [], custom: "a red fox" },
    purpose: { selected: ["personal art piece"] },
  });
  assert.equal(out, "An image of a red fox. It is designed as a personal art piece.");
});

test("multiple format purposes each contribute their guidance, in selection order", () => {
  const out = generatePrompt({
    purpose: { selected: ["sticker", "a tattoo design"] },
  });
  assert.match(out, /designed as a sticker and a tattoo design\. Present it as one single die-cut sticker/);
  assert.match(out, /no cast shadows\. Draw it as flat tattoo line art/);
});

test("custom purpose text never triggers detail guidance", () => {
  const out = generatePrompt({
    purpose: { selected: [], custom: "character sheet for a film" },
  });
  assert.equal(out, "It is designed as a character sheet for a film.");
});

test("an image description leads the prompt and composes with answers", () => {
  const alone = generatePrompt({
    imageDescription: { selected: [], custom: "A red kite soars over green hills" },
  });
  assert.equal(alone, "A red kite soars over green hills.");
  const combined = generatePrompt({
    imageDescription: { selected: [], custom: "A red kite soars over green hills." },
    lighting: { selected: ["warm golden-hour glow"] },
  });
  assert.equal(
    combined,
    "A red kite soars over green hills. The lighting is warm golden-hour glow."
  );
});

test("joinNatural handles 1, 2, and 3+ items", () => {
  assert.equal(joinNatural(["a"]), "a");
  assert.equal(joinNatural(["a", "b"]), "a and b");
  assert.equal(joinNatural(["a", "b", "c"]), "a, b, and c");
});

test("text-in-image is quoted unless already quoted", () => {
  const quoted = generatePrompt({ textInImage: { selected: [], custom: "GRAND OPENING" } });
  assert.match(quoted, /features the text "GRAND OPENING"\./);
  const already = generatePrompt({
    textInImage: { selected: [], custom: '"SALE" in bold red letters' },
  });
  assert.match(already, /features the text "SALE" in bold red letters\./);
});

test("catch-all 'other' is appended verbatim with terminal punctuation", () => {
  const out = generatePrompt({
    subject: { selected: [], custom: "a lighthouse" },
    other: { selected: [], custom: "Avoid any people in the frame" },
  });
  assert.equal(out, "An image of a lighthouse. Avoid any people in the frame.");
  const punctuated = generatePrompt({ other: { selected: [], custom: "No text anywhere!" } });
  assert.equal(punctuated, "No text anywhere!");
});
