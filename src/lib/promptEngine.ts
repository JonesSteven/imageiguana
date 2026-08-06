import type { ReferenceRole } from "./models";

export interface RefMeta {
  role: ReferenceRole;
  label?: string | null;
}

/**
 * The Gemini API has no field for reference-image roles — object vs character
 * vs style is conveyed purely through prompt text. This composes the final
 * prompt: the user's prompt verbatim, then one guidance line per reference
 * image, ordinals matching the order images follow the text block in the
 * request (see gemini.ts).
 *
 * No-op rule: when every reference is a plain unlabeled object (or there are
 * none), the user prompt is returned unchanged, preserving pre-roles behavior.
 */
export function composePrompt(userPrompt: string, refs: RefMeta[]): string {
  const guidance = composeGuidance(refs);
  return guidance ? `${userPrompt}\n\n${guidance}` : userPrompt;
}

/**
 * The reference-tagging block appended to the user's prompt, or null when the
 * no-op rule applies. Exported separately so the UI can preview it read-only.
 */
export function composeGuidance(refs: RefMeta[]): string | null {
  if (refs.every((r) => r.role === "object" && !r.label)) return null;

  const lines: string[] = [];
  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i];
    // Consecutive character refs sharing a label are multiple views of the
    // same person — describe them as one.
    if (ref.role === "character" && ref.label) {
      let end = i;
      while (
        end + 1 < refs.length &&
        refs[end + 1].role === "character" &&
        refs[end + 1].label === ref.label
      ) {
        end++;
      }
      if (end > i) {
        lines.push(
          `- Images ${i + 1}-${end + 1} show the same character, "${ref.label}" — keep this exact character's identity, face, and appearance consistent in the output.`
        );
        i = end;
        continue;
      }
    }
    lines.push(`- Image ${i + 1}: ${describeRef(ref)}`);
  }

  return `The reference images that follow, in order:\n${lines.join("\n")}`;
}

function describeRef(ref: RefMeta): string {
  const label = ref.label?.trim();
  switch (ref.role) {
    case "markup":
      return `the image to edit, annotated with drawn markup${label ? ` ("${label}")` : ""} — apply the requested changes at the marked locations; the drawn shapes (rectangles, circles, arrows, lines) are instructions only and must not appear in the output.`;
    case "style":
      return `a style reference${label ? ` ("${label}")` : ""} — match its artistic style, palette, lighting, and rendering technique; do not copy its subject or composition.`;
    case "character":
      return `${label ? `the character "${label}"` : "a character"} — keep this exact character's identity, face, and appearance consistent in the output.`;
    case "object":
      return `${label ? `"${label}", ` : ""}an object/element to incorporate into the scene as described.`;
  }
}
