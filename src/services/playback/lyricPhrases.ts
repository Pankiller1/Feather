import type { LyricLine, LyricWord, ParsedLyrics } from '@/types/music';
import { stageCredit } from '@/utils/stageCues';

const eastAsian = /[\p{Script=Han}ぁ-ヿ가-힣]/u;
const sentenceEnd = /[.!?。！？；;…]$/;
const clauseEnd = /[,，、:：]$/;

function boundary(left: LyricWord, right: LyricWord, sparseSpaces: boolean) {
  const gap = right.startMs - left.startMs - left.durationMs;
  const before = left.text.trimEnd();
  const after = right.text.trimStart();
  if (gap < 0 || !before || !after || /^[,，、。.!?！？；;…]/.test(after)) return false;
  // A timed syllable is not necessarily a complete word.
  const space = before !== left.text || after !== right.text;
  if (!space && !eastAsian.test(before.slice(-1)) && !eastAsian.test(after[0]) &&
      !sentenceEnd.test(before) && !clauseEnd.test(before)) return false;
  if (gap >= 400 || sentenceEnd.test(before)) return true;
  return (gap >= 150 && clauseEnd.test(before)) ||
    (sparseSpaces && space && /[\p{Script=Han}ぁ-ヿ]$/u.test(before) && /^[\p{Script=Han}ぁ-ヿ]/u.test(after));
}

function phrases(line: LyricLine, nextStart: number): LyricLine[] {
  const words = line.words;
  if (!words || words.length < 2 || stageCredit.test(line.text)) return [line];
  const cjk = eastAsian.test(line.text);
  const long = cjk ? line.text.replace(/\s/g, '').length >= 22 : line.text.split(/\s+/).length >= 12;
  if (!long && line.endMs - line.startMs < 7000) return [line];
  if (words.map(w => w.text).join('').trim() !== line.text ||
      words.some((w, i) => i > 0 && w.startMs <= words[i - 1].startMs) ||
      words.at(-1)!.startMs >= Math.min(nextStart, line.endMs)) return [line];

  const cuts = [0];
  // Some files put a space between every sung character.
  const sparseSpaces = cjk && line.text.split(/\s+/).length <= 3;
  const minLength = cjk ? 4 : 8;
  let size = 0;
  let start = words[0].startMs;
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    size += prev.text.replace(/[^\p{L}\p{N}]/gu, '').length;
    if (size < minLength || prev.startMs + prev.durationMs - start < 1000 ||
        !boundary(prev, words[i], sparseSpaces)) continue;
    cuts.push(i);
    size = 0;
    start = words[i].startMs;
  }
  const last = words.at(-1)!;
  if (size + last.text.replace(/[^\p{L}\p{N}]/gu, '').length < minLength ||
      last.startMs + last.durationMs - start < 1000) cuts.pop();
  if (cuts.length < 2) return [line];

  // Don't divide a translation by character ratio: word order may differ.
  // Keep the entire cue together unless every companion has matching boundaries.
  function companion(text?: string) {
    if (!text) return;
    const parts: string[] = [];
    let start = 0;
    for (const mark of text.matchAll(/[.!?。！？；;…，,、]+/g)) {
      const end = mark.index + mark[0].length;
      parts.push(text.slice(start, end).trim());
      start = end;
    }
    const rest = text.slice(start).trim();
    if (rest) parts.push(rest);
    return parts;
  }
  const translations = companion(line.translation);
  let readings = companion(line.romanization);
  if (line.romanization && readings?.length !== cuts.length) {
    const tokens = line.romanization.trim().split(/\s+/);
    if (tokens.length === words.length) {
      readings = cuts.map((cut, i) => tokens.slice(cut, cuts[i + 1]).join(' '));
    }
  }
  if ((translations && translations.length !== cuts.length) || (readings && readings.length !== cuts.length)) {
    return [line];
  }
  return cuts.map((cut, i) => {
    const part = words.slice(cut, cuts[i + 1]);
    const tail = part.at(-1)!;
    const text = part.map(w => w.text).join('').trim();
    part[0] = { ...part[0], text: part[0].text.trimStart() };
    part[part.length - 1] = { ...part.at(-1)!, text: part.at(-1)!.text.trimEnd() };
    return {
      startMs: i ? part[0].startMs : line.startMs,
      endMs: i === cuts.length - 1 ? line.endMs : tail.startMs + tail.durationMs,
      text, words: part, translation: translations?.[i], romanization: readings?.[i],
    };
  });
}

/** Derive playback cues once, leaving cached, exported and untimed lyrics intact. */
export function preparePlaybackLyrics(lyrics: ParsedLyrics): ParsedLyrics {
  if (!lyrics.hasWordTiming) return lyrics;
  const lines = lyrics.lines.flatMap((line, i) => phrases(line, lyrics.lines[i + 1]?.startMs ?? Infinity));
  return { ...lyrics, lines };
}
