import type { LyricLine, LyricWord } from '@/types/music';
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

// Credits at the beginning of a KRC often have timestamps of their own.
const credit = /^(?:作[词詞曲]|[词詞曲]|[编編]曲|制作人|製作人|混音|和声|和聲|录音|錄音|演唱|原唱|出品|监制|監製|lyrics by|composed by|arranged by)\s*[:：]/i;

function timedWords(line: LyricLine, text: string) {
  const words = line.words?.filter(w => w.text.trim()) ?? [];
  if (!words.length) return [];
  // Keep spaces from the displayed line, even when the source times only the syllables.
  let cursor = 0;
  const result: LyricWord[] = [];
  for (const word of words) {
    const token = word.text.trim();
    const at = text.indexOf(token, cursor);
    if (at < 0 || text.slice(cursor, at).trim() || !Number.isFinite(word.startMs) ||
        !Number.isFinite(word.durationMs) || word.durationMs <= 0) return [];
    const prev = result[result.length - 1];
    if (prev) {
      if (prev.startMs >= word.startMs) return [];
      prev.durationMs = Math.min(prev.durationMs, word.startMs - prev.startMs);
      prev.text += text.slice(cursor, at);
    }
    result.push({ ...word, text: token });
    cursor = at + token.length;
  }
  return cursor === text.length ? result : [];
}

/** Precompute the alternating row assignment so seeking never depends on playback history. */
export function prepareKtvLyrics(
  lines: readonly LyricLine[], title = '', artist = '', measure: MeasureEm = estimateEm, limit = 13,
): KtvLine[] {
  const headers = new Set([artist + ' - ' + title, title + ' - ' + artist]);
  const cues: Cue[] = [];
  let lastBlank: number | undefined;
  for (const line of [...lines].sort((a, b) => a.startMs - b.startMs)) {
    if (!Number.isFinite(line.startMs)) continue;
    const text = line.text.trim();
    if (!text || text === '//') {
      lastBlank ??= line.startMs;
      continue;
    }
    if (credit.test(text) || (!cues.length && title && artist && headers.has(text))) continue;
    const words = timedWords(line, text);
    const startMs = Math.max(0, words[0]?.startMs ?? line.startMs);
    const last = words[words.length - 1];
    const endMs = last ? last.startMs + last.durationMs : line.endMs;
    const prev = cues[cues.length - 1];
    if (prev && startMs <= prev.startMs) continue;
    if (prev) {
      if (lastBlank !== undefined && lastBlank > prev.startMs) prev.endMs = Math.min(prev.endMs, lastBlank);
      prev.endMs = Math.min(prev.endMs, startMs);
      // LRC typically borrows the next start as the end. Only infer a break
      // in unusually long spans, leaving room for slower phrases and held notes.
      if (!prev.words.length && prev.endMs === startMs && startMs - prev.startMs >= 12000) {
        const estimate = Math.max(6000, Array.from(prev.text).length * 500);
        prev.endMs = Math.min(startMs, prev.startMs + estimate);
      }
    }
    lastBlank = undefined;
    const startsVerse = !prev || startMs - prev.endMs >= INTERLUDE_MS;
    cues.push({
      startMs, endMs: Number.isFinite(endMs) && endMs > startMs ? endMs : Infinity,
      text, words, startsVerse,
    });
  }
  const rows: KtvLine[] = [];
  for (const cue of cues) {
    if (!Number.isFinite(cue.endMs)) cue.endMs = cue.startMs + 4000;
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
