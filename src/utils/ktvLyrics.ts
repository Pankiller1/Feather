import type { LyricLine, LyricWord } from '@/types/music';
import { prepareStageCues } from './stageCues';
import { findActiveLyricIndex } from './lyricClock';

export const KTV_COUNTDOWN_SECONDS = 3;
const COUNTDOWN_MS = KTV_COUNTDOWN_SECONDS * 1000;
const INTERLUDE_MS = 5000;
const FADE_MS = 350;

export interface KtvLine {
  startMs: number;
  endMs: number;
  text: string;
  words: LyricWord[];
  row: 0 | 1;
  startsVerse: boolean;
}

type Cue = Omit<KtvLine, 'row'>;
type MeasureEm = (text: string) => number;

// Match the stage's approximate glyph widths when there is no canvas (e.g. SSR).
function estimateEm(text: string) {
  let width = 0;
  for (const char of text) width += char === ' ' ? 0.3 : char.charCodeAt(0) < 128 ? 0.55 : 1;
  return width;
}

// Minimize uneven line lengths instead of leaving the final word on its own.
// Offsets point just past a run of whitespace, never inside a word.
function phraseBreaks(text: string, measure: MeasureEm, limit: number): number[] {
  if (!/\s/u.test(text) || measure(text) <= limit) return [];
  const runs = Array.from(text.matchAll(/\S+\s*/gu), match => {
    const part = match[0].trimEnd();
    return { start: match.index, width: measure(part), gap: measure(match[0].slice(part.length)) };
  });
  const costs = Array<number>(runs.length + 1).fill(Infinity);
  const next: number[] = [];
  costs[runs.length] = 0;
  for (let i = runs.length - 1; i >= 0; i--) {
    let width = 0;
    for (let j = i; j < runs.length; j++) {
      width += runs[j].width;
      if (j > i && width > limit) break;
      const cost = (limit - width) ** 2 + costs[j + 1];
      if (cost < costs[i]) {
        costs[i] = cost;
        next[i] = j + 1;
      }
      width += runs[j].gap;
    }
  }
  const breaks: number[] = [];
  for (let i = next[0]; i < runs.length; i = next[i]) breaks.push(runs[i].start);
  return breaks;
}

function visibleLength(text: string) {
  return Array.from(text.replace(/\s/gu, '')).length;
}

function splitCue(cue: Cue, measure: MeasureEm, limit: number): Cue[] {
  const breaks = phraseBreaks(cue.text, measure, limit);
  if (!breaks.length) return [cue];

  // timedWords preserves all spaces between words. Keep the original timing
  // unless a break falls inside a single timed token (including line-only LRC).
  const groups: LyricWord[][] = [];
  let words: LyricWord[] = [];
  let offset = 0;
  for (const source of cue.words) {
    const start = offset;
    offset += source.text.length;
    if ((breaks[groups.length] ?? Infinity) > offset) {
      words.push(source);
      continue;
    }
    const length = visibleLength(source.text);
    let startMs = source.startMs;
    let from = 0;
    let consumed = 0;
    while (from < source.text.length) {
      const boundary = breaks[groups.length] ?? Infinity;
      const cut = Math.min(boundary, offset) - start;
      const part = source.text.slice(from, cut);
      const text = boundary <= offset ? part.trimEnd() : part;
      consumed += visibleLength(text);
      const until = source.startMs + source.durationMs * (consumed / length);
      words.push({ text, startMs, durationMs: until - startMs });
      if (boundary <= offset) {
        groups.push(words);
        words = [];
      }
      from = cut;
      startMs = until;
    }
  }
  groups.push(words);

  // An overlapping source line can be cut off before its last word starts.
  // Never insert a new onset beyond the next original line.
  if (words[0].startMs >= cue.endMs) return [cue];
  return groups.map((words, i) => {
    const last = words[words.length - 1];
    return {
      text: words.map(w => w.text).join(''), words,
      startMs: i === 0 ? cue.startMs : words[0].startMs,
      endMs: i === groups.length - 1 ? cue.endMs : last.startMs + last.durationMs,
      startsVerse: i === 0 && cue.startsVerse,
    };
  });
}

/** Precompute the alternating row assignment so seeking never depends on playback history. */
export function prepareKtvLyrics(
  lines: readonly LyricLine[], title = '', artist = '', measure: MeasureEm = estimateEm, limit = 13,
): KtvLine[] {
  const cues = prepareStageCues(lines, title, artist);
  const rows: KtvLine[] = [];
  for (const [i, { text, words, startMs, endMs }] of cues.entries()) {
    const startsVerse = !i || startMs - cues[i - 1].endMs >= INTERLUDE_MS;
    const cue = { text, words, startMs, endMs, startsVerse };
    if (!cue.words.length) {
      cue.words.push({ text: cue.text, startMs: cue.startMs, durationMs: cue.endMs - cue.startMs });
    }
    for (const part of splitCue(cue, measure, limit)) {
      const row = part.startsVerse || rows[rows.length - 1].row === 1 ? 0 : 1;
      rows.push({ ...part, row });
    }
  }
  return rows;
}

export function ktvFrame(cues: readonly KtvLine[], timeMs: number) {
  const index = findActiveLyricIndex(cues, timeMs, 0);
  const current = cues[index];
  const next = cues[index + 1];
  const inBreak = !current || ((!next || next.startsVerse) && timeMs >= current.endMs);
  const remaining = next ? next.startMs - timeMs : Infinity;
  const preview = inBreak && remaining <= COUNTDOWN_MS + FADE_MS;
  const elapsed = current ? timeMs - current.endMs : Infinity;
  const show = preview || !inBreak || elapsed < FADE_MS;
  const active = preview ? next : current;
  const following = cues[index + (preview ? 2 : 1)];
  // Never leak the next verse into the previous one. At the end, retain
  // the previous line in its own slot until the last note fades out.
  const other = following && !following.startsVerse ? following
    : active && !active.startsVerse ? cues[index - 1] : undefined;
  const rows = show && active ? (active.row === 0 ? [active, other] : [other, active]) : [];
  return {
    rows,
    active,
    dots: preview && remaining <= COUNTDOWN_MS ? Math.ceil(remaining / 1000) : 0,
    opacity: preview ? Math.min(1, (COUNTDOWN_MS + FADE_MS - remaining) / FADE_MS)
      : inBreak ? Math.max(0, 1 - elapsed / FADE_MS) : 1,
    showTitle: !current && !preview,
  };
}
