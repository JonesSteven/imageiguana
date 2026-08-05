import { PROMPT_QUESTIONS, type PromptAnswers } from "./promptQuestions";

/** questionId -> optionValue -> detail sentence, for options that carry one. */
const OPTION_DETAILS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(
  PROMPT_QUESTIONS.map((q) => [
    q.id,
    new Map(q.options.flatMap((op) => (op.detail ? [[op.value, op.detail] as const] : []))),
  ])
);

/**
 * Turns prompt-builder answers into a narrative plaintext prompt following
 * Google's Gemini image-prompting guidance: flowing descriptive sentences
 * (scene, then camera, light, mood, palette, composition), not keyword lists.
 * Options that name a format (character sheet, logo, sticker, …) also carry a
 * `detail` guidance sentence, appended right after the sentence naming them.
 * Pure and deterministic; ignored questions contribute nothing.
 *
 * Distinct from promptEngine.ts, which handles reference-image role tagging.
 */
export function generatePrompt(answers: PromptAnswers): string {
  const vals = (id: string): string[] => {
    const a = answers[id];
    if (!a) return [];
    return [...a.selected, a.custom ?? ""].map((s) => s.trim()).filter(Boolean);
  };
  const one = (id: string): string | null => vals(id)[0] ?? null;
  // Detail sentences for the selected catalog options (custom text has none).
  const details = (...ids: string[]): string[] =>
    ids.flatMap((id) =>
      (answers[id]?.selected ?? []).flatMap((v) => OPTION_DETAILS.get(id)?.get(v) ?? [])
    );

  const sentences: string[] = [];

  // Description generated from an uploaded image ("create prompt from image")
  // leads the prompt verbatim; answered questions supplement it below.
  const imageDescription = one("imageDescription");
  if (imageDescription) {
    sentences.push(/[.!?]$/.test(imageDescription) ? imageDescription : `${imageDescription}.`);
  }

  const style = vals("style");
  const subject = one("subject");
  const cameraAngle = one("cameraAngle");
  const setting = vals("setting");
  const era = one("era");
  // Opening sentence — emitted whenever any of its parts exist.
  if (style.length > 0 || subject || cameraAngle || setting.length > 0 || era) {
    const head = [joinNatural(style), cameraAngle ?? "image"].filter(Boolean).join(" ");
    let s = `${withArticle(head)} of ${subject ?? "a scene"}`;
    if (setting.length > 0) s += `, set in ${joinNatural(setting)}`;
    if (era) s += ` in ${era}`;
    sentences.push(`${s}.`);
  }
  sentences.push(...details("style", "cameraAngle", "setting", "era"));

  const purpose = vals("purpose");
  if (purpose.length > 0) sentences.push(`It is designed as ${withArticle(joinNatural(purpose))}.`);
  sentences.push(...details("purpose"));

  const medium = vals("medium");
  const lens = vals("lens");
  if (medium.length > 0) {
    let s = `Captured on ${joinNatural(medium)}`;
    if (lens.length > 0) s += ` with ${joinNatural(lens)}`;
    sentences.push(`${s}.`);
  } else if (lens.length > 0) {
    sentences.push(`Shot with ${joinNatural(lens)}.`);
  }
  sentences.push(...details("medium", "lens"));

  const focus = vals("focus");
  if (focus.length > 0) sentences.push(`The image uses ${joinNatural(focus)}.`);
  sentences.push(...details("focus"));

  const timeOfDay = one("timeOfDay");
  const weather = vals("weather");
  if (timeOfDay) {
    let s = `The scene takes place at ${timeOfDay}`;
    if (weather.length > 0) s += `, with ${joinNatural(weather)}`;
    sentences.push(`${s}.`);
  } else if (weather.length > 0) {
    sentences.push(`The weather features ${joinNatural(weather)}.`);
  }
  sentences.push(...details("timeOfDay", "weather"));

  const lighting = vals("lighting");
  const mood = vals("mood");
  if (lighting.length > 0) {
    let s = `The lighting is ${joinNatural(lighting)}`;
    if (mood.length > 0) s += `, creating ${withArticle(`${joinNatural(mood)} atmosphere`)}`;
    sentences.push(`${s}.`);
  } else if (mood.length > 0) {
    sentences.push(`The atmosphere is ${joinNatural(mood)}.`);
  }
  sentences.push(...details("lighting", "mood"));

  const palette = vals("palette");
  if (palette.length > 0) sentences.push(`The color palette features ${joinNatural(palette)}.`);
  sentences.push(...details("palette"));

  const composition = vals("composition");
  if (composition.length > 0) sentences.push(`The composition uses ${joinNatural(composition)}.`);
  sentences.push(...details("composition"));

  const influence = vals("influence");
  if (influence.length > 0) sentences.push(`The style draws influence from ${joinNatural(influence)}.`);
  sentences.push(...details("influence"));

  const detail = vals("detail");
  if (detail.length > 0) sentences.push(`It is rendered ${joinNatural(detail)}.`);
  sentences.push(...details("detail"));

  const background = one("background");
  if (background) sentences.push(`The background is ${background}.`);
  sentences.push(...details("background"));

  const textInImage = one("textInImage");
  if (textInImage) {
    const quoted = /["'“”]/.test(textInImage) ? textInImage : `"${textInImage}"`;
    sentences.push(`The image prominently features the text ${quoted}.`);
  }

  const other = one("other");
  if (other) sentences.push(/[.!?]$/.test(other) ? other : `${other}.`);

  return sentences
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
}

/** "a, b, and c" — natural-language list join. */
export function joinNatural(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * Prefix a phrase with "a"/"an" (naive vowel test), unless it already starts
 * with an article or a possessive-like word. Lowercase — sentence-initial
 * capitalization happens when sentences are joined.
 */
export function withArticle(phrase: string): string {
  if (/^(a|an|the)\s/i.test(phrase)) return phrase;
  const article = /^[aeiou]/i.test(phrase) ? "an" : "a";
  return `${article} ${phrase}`;
}
