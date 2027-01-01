import type { LyricLine, LyricWord } from '@/types/music';

export const SOLO_LYRIC_LEAD_MS = 80;
export const SOLO_LYRIC_GAP_HOLD_MS = 2500;
export const SOLO_LYRIC_GAP_FADE_MS = 1800;
export const SOLO_LYRIC_DIM_OPACITY = 0.36;

export type SoloLyricSizeClass = '' | 'is-long' | 'is-very-long';
export type SoloLyricPhase = 'active' | 'hold' | 'fade' | 'hidden';

export interface SoloLyricState {
  text: string;
  translation: string;
  key: string;
  lineIndex: number;
  startMs: number;
  words?: readonly LyricWord[];
  durationMs: number;
  opacity: number;
  phase: SoloLyricPhase;
  sizeClass: SoloLyricSizeClass;
}

function getSoloSizeClass(text: string): SoloLyricSizeClass {
  const length = Array.from(text).length;
  if (length > 46) return 'is-very-long';
  if (length > 24) return 'is-long';
  return '';
}

// Prepare once per lyric source, outside the animation-frame clock.
export function prepareSoloLyrics(lines: readonly LyricLine[]) {
  const ordered = (lines || [])
    .map((line) => ({
      startMs: Number(line?.startMs) || 0,
      endMs: Number(line?.endMs) || 0,
      words: line?.words,
      text: String(line?.text || '').trim(),
      translation: String(line?.translation || '').trim(),
    }))
    .filter((line) => Boolean(line.text))
    .sort((a, b) => a.startMs - b.startMs);
  const timeline = ordered.map((line, lineIndex) => {
    const nextStart = ordered[lineIndex + 1]?.startMs ?? Number.POSITIVE_INFINITY;
    const endMs = line.endMs > line.startMs ? Math.min(line.endMs, nextStart) : nextStart;
    const base = {
      text: line.text,
      translation: line.translation,
      key: `${lineIndex}:${line.startMs}:${line.text}`,
      lineIndex,
      startMs: line.startMs,
      words: line.words,
      durationMs: endMs - line.startMs,
      sizeClass: getSoloSizeClass(line.text),
    };
    const state = (phase: SoloLyricPhase, opacity: number): SoloLyricState => ({ ...base, phase, opacity });
    return {
      startMs: line.startMs,
      endMs,
      active: state('active', 1),
      hold: state('hold', SOLO_LYRIC_DIM_OPACITY),
      fade: state('fade', 0),
      hidden: state('hidden', 0),
    };
  });
  return { timeline };
}

const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;
const hasContent = /[^\s\p{P}]/u;
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Split only within real word timings, keeping the original line's typography and pauses. */
export function prepareSoloWords(line: Pick<SoloLyricState, 'words' | 'text' | 'startMs' | 'durationMs'>): LyricWord[] {
  if (!line.words?.length || !segmenter) return [];
  const words = line.words.filter(w => hasContent.test(w.text));
  const glyphs = Array.from(segmenter.segment(line.text)).filter(g => hasContent.test(g.segment));
  const lineEnd = line.startMs + line.durationMs;
  const result: LyricWord[] = [];
  let cursor = 0;
  for (const [i, word] of words.entries()) {
    const start = Math.max(line.startMs, word.startMs);
    const end = Math.min(lineEnd, word.startMs + word.durationMs, words[i + 1]?.startMs ?? Infinity);
    if (word.startMs < 0 || !Number.isFinite(word.durationMs) || !Number.isFinite(end - start) || end <= start) return [];

    // Some sources omit spaces and punctuation from the timed text. Slice the
    // displayed line at grapheme boundaries so these never take a beat.
    const parts: string[] = [];
    let remaining = word.text.replace(/[\s\p{P}]/gu, '');
    let joinNext = false;
    while (remaining) {
      const glyph = glyphs[cursor];
      if (!glyph || !remaining.startsWith(glyph.segment)) return [];
      const next = glyphs[cursor + 1]?.index;
      const text = line.text.slice(cursor ? glyph.index : 0, next);
      const single = cjk.test(glyph.segment);
      if (joinNext && !single) parts[parts.length - 1] += text;
      else parts.push(text);
      joinNext = !single && !/\s/u.test(line.text.slice(glyph.index, next));
      remaining = remaining.slice(glyph.segment.length);
      cursor++;
    }
    const durationMs = (end - start) / parts.length;
    parts.forEach((text, j) => result.push({ text, startMs: start + j * durationMs, durationMs }));
  }
  return cursor === glyphs.length ? result : [];
}

export function getSoloLyricState(
  source: readonly LyricLine[] | ReturnType<typeof prepareSoloLyrics>,
  positionMs: number,
  leadMs = SOLO_LYRIC_LEAD_MS,
): SoloLyricState | null {
  const { timeline } = 'timeline' in source ? source : prepareSoloLyrics(source);
  const pos = (Number.isFinite(positionMs) ? positionMs : 0) + leadMs;
  let lo = 0;
  let hi = timeline.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].startMs <= pos) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // Before the first lyric line there is no "previous line" to retain.
  if (ans < 0) return null;

  const line = timeline[ans];
  const gapMs = pos - line.endMs;
  if (gapMs <= 0) return line.active;
  if (gapMs <= SOLO_LYRIC_GAP_HOLD_MS) return line.hold;
  // CSS drives the long fade with a soft ease-in-out transition (SOLO_LYRIC_GAP_FADE_MS).
  const hidden = gapMs > SOLO_LYRIC_GAP_HOLD_MS + SOLO_LYRIC_GAP_FADE_MS;
  return hidden ? line.hidden : line.fade;
}
