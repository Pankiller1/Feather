import type { LyricLine, LyricWord } from '@/types/music';

export interface StageCue extends LyricLine {
  words: LyricWord[];
}

// Credits at the beginning of a KRC often have timestamps of their own.
export const stageCredit = /^(?:作[词詞曲]|[词詞曲]|[编編]曲|制作人|製作人|混音|和声|和聲|录音|錄音|演唱|原唱|出品|监制|監製|lyrics by|composed by|arranged by)\s*[:：]/i;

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

/** Keep real word timings, explicit blank lines and untimed interludes distinct. */
export function prepareStageCues(lines: readonly LyricLine[], title = '', artist = '') {
  const headers = new Set([artist + ' - ' + title, title + ' - ' + artist]);
  const cues: StageCue[] = [];
  let lastBlank: number | undefined;
  for (const line of [...lines].sort((a, b) => a.startMs - b.startMs)) {
    if (!Number.isFinite(line.startMs)) continue;
    const text = line.text.trim();
    if (!text || text === '//') {
      lastBlank ??= line.startMs;
      continue;
    }
    if (stageCredit.test(text) || (!cues.length && title && artist && headers.has(text))) continue;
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
    cues.push({
      startMs, endMs: Number.isFinite(endMs) && endMs > startMs ? endMs : Infinity,
      text, words, translation: line.translation, romanization: line.romanization,
    });
  }
  for (const cue of cues) {
    if (!Number.isFinite(cue.endMs)) cue.endMs = cue.startMs + 4000;
  }
  return cues;
}
