/**
 * Group a conversation's ordered turns for display: consecutive turns sharing
 * a non-null batchId (a variant fan-out) collapse into one group rendered as
 * a single prompt with multiple results.
 */
export interface TurnGroup<T> {
  /** Never empty; single-element for ordinary turns. */
  turns: T[];
  batchId: string | null;
}

export function groupTurns<T extends { batchId: string | null }>(turns: T[]): TurnGroup<T>[] {
  const groups: TurnGroup<T>[] = [];
  for (const turn of turns) {
    const last = groups[groups.length - 1];
    if (turn.batchId !== null && last && last.batchId === turn.batchId) {
      last.turns.push(turn);
    } else {
      groups.push({ turns: [turn], batchId: turn.batchId });
    }
  }
  return groups;
}
