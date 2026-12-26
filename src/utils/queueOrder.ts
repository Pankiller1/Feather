/** Queue entry indices are stable even if two rows carry the same Song object. */
export function movedQueueIndex(index: number, from: number, to: number): number {
  if (index === from) return to;
  if (from < index && index <= to) return index - 1;
  if (to <= index && index < from) return index + 1;
  return index;
}

/** Keep already played items to the left of the cursor, in actual playback order. */
export function buildShuffleOrder(
  count: number,
  current: number,
  history: readonly number[],
  upcoming: readonly number[],
): number[] {
  if (current < 0 || current >= count) return [];
  const seen = new Set([current, ...upcoming]);
  const played: number[] = [];
  for (let i = history.length - 1; i >= 0; --i) {
    const index = history[i];
    if (seen.has(index) || index < 0 || index >= count) continue;
    seen.add(index);
    played.push(index);
  }
  // History is bounded, but all entries must remain searchable and draggable.
  for (let index = count - 1; index >= 0; --index) {
    if (!seen.has(index)) played.push(index);
  }
  return [...played.reverse(), current, ...upcoming];
}
