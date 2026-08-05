/**
 * Pure helpers for the copy-&-sync tag model: conversation tag edits are
 * expressed as a diff and applied to each image's own tag list, so tags an
 * image gained or lost individually are preserved.
 */

/** Tags present in newTags but not oldTags, and vice versa. */
export function diffTags(
  oldTags: string[],
  newTags: string[]
): { added: string[]; removed: string[] } {
  const oldSet = new Set(oldTags);
  const newSet = new Set(newTags);
  return {
    added: newTags.filter((t) => !oldSet.has(t)),
    removed: oldTags.filter((t) => !newSet.has(t)),
  };
}

/**
 * Apply a conversation tag diff to one image's tag list: drop removed tags,
 * append added ones not already present. Preserves order and dedupes.
 */
export function applyTagDiff(current: string[], added: string[], removed: string[]): string[] {
  const removedSet = new Set(removed);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const t of [...current, ...added]) {
    if (removedSet.has(t) || seen.has(t)) continue;
    seen.add(t);
    result.push(t);
  }
  return result;
}
