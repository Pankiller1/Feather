import type { LyricLine } from '@/types/music';
import { findActiveLyricIndex } from './lyricClock';

export function phraseSelection(anchor: number, target: number) {
  const edge = Math.max(anchor - 3, Math.min(anchor + 3, target));
  return { first: Math.min(anchor, edge), last: Math.max(anchor, edge) };
}

function lineEnd(lines: readonly LyricLine[], index: number) {
  const line = lines[index];
  const word = line.words?.at(-1);
  const wordEnd = word ? word.startMs + word.durationMs : 0;
  const next = lines[index + 1]?.startMs ?? Infinity;
  const end = Math.max(line.endMs, wordEnd);
  return Math.min(next, end > line.startMs ? end : line.startMs + 5000);
}

export function phraseRange(lines: readonly LyricLine[], first: number, last: number, offset: number, duration: number) {
  if (!lines[first] || !lines[last] || last < first || last - first > 3) return null;
  const startMs = Math.max(0, Math.round(lines[first].startMs - offset - 200));
  const endMs = Math.round(Math.min(duration || Infinity, lineEnd(lines, last) - offset));
  return endMs - startMs >= 300 ? { first, last, startMs, endMs } : null;
}

export function previewLyric(lines: readonly LyricLine[], time: number, offset: number) {
  const t = time + offset;
  const index = findActiveLyricIndex(lines, t, 0);
  return index >= 0 && t < lineEnd(lines, index) ? lines[index].text.trim() : '';
}

export function offsetLabel(ms: number) {
  return ms ? (ms > 0 ? '提前 ' : '延后 ') + (Math.abs(ms) / 1000).toFixed(1) + ' 秒' : '未偏移';
}
