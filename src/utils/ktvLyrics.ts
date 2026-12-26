import type { LyricLine, LyricWord } from '@/types/music';
import { findActiveLyricIndex } from './lyricClock';

const COUNTDOWN_MS = 4000;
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
export function prepareKtvLyrics(lines: readonly LyricLine[], title = '', artist = ''): KtvLine[] {
  const headers = new Set([artist + ' - ' + title, title + ' - ' + artist]);
  const cues: KtvLine[] = [];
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
      text, words, startsVerse, row: startsVerse || prev.row === 1 ? 0 : 1,
    });
  }
  for (const cue of cues) {
    if (!Number.isFinite(cue.endMs)) cue.endMs = cue.startMs + 4000;
    if (!cue.words.length) {
      cue.words.push({ text: cue.text, startMs: cue.startMs, durationMs: cue.endMs - cue.startMs });
    }
  }
  return cues;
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
