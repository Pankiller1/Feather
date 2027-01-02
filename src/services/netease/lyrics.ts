import type { ParsedLyrics, Song } from '@/types/music';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { parseLrcText, parseNeteaseYrcText } from '@/services/playback/krcParser';
import { isDirectAudioUri } from '@/services/playback/urlResolver';
import { requestNetease } from './bridge';

function emptyLyrics(): ParsedLyrics {
  return { source: 'none', lines: [], hasWordTiming: false, hasTranslation: false };
}

function track(value: unknown): string {
  const raw = value && typeof value === 'object' && 'lyric' in value ? value.lyric : value;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function parseNeteaseLyrics(payload: Record<string, unknown>): ParsedLyrics {
  if (payload.nolyric === true || payload.uncollected === true) return emptyLyrics();
  const translation = track(payload.tlyric);
  const romanization = track(payload.romalrc);
  const wordTranslation = track(payload.ytlrc);
  const wordRomanization = track(payload.yromalrc);
  const yrc = track(payload.yrc);
  const original = track(payload.lrc);
  const timed = yrc
    ? parseNeteaseYrcText(yrc, [wordTranslation, translation], [wordRomanization, romanization])
    : undefined;
  if (timed?.hasWordTiming) {
    if (original) timed.dialogueLrc = original;
    // The ordinary LRC can also contain bilingual pairs, or have a different
    // clock. Use identical original text as an anchor, skipping repeated lines.
    if (original && timed.lines.some(line => !line.translation || (!line.romanization && romanization))) {
      const plain = parseLrcText(original, translation, 'netease', romanization);
      const unique = new Map<string, typeof plain.lines[number] | null>();
      for (const row of plain.lines) unique.set(row.text, unique.has(row.text) ? null : row);
      for (const line of timed.lines) {
        const row = unique.get(line.text);
        if (!row || Math.abs(row.startMs - line.startMs) > 2000) continue;
        line.translation ??= row.translation;
        line.romanization ??= row.romanization;
      }
      timed.hasTranslation = timed.lines.some(line => !!line.translation);
      timed.hasRomanization = timed.lines.some(line => !!line.romanization);
    }
    return timed;
  }

  // Some responses have a YRC header or credit rows only. Prefer a usable
  // original LRC and its own companion timestamps in that case.
  if (original) {
    const parsed = parseLrcText(original, [translation, wordTranslation], 'netease', [romanization, wordRomanization]);
    if (parsed.lines.length) return parsed;
  }
  return timed?.lines.length ? timed : emptyLyrics();
}

export async function fetchNeteaseLyrics(song: Song): Promise<ParsedLyrics> {
  if (song.platform !== 'netease' || getMusicScope().platform !== 'netease' ||
      !/^[1-9]\d*$/.test(song.id) || song.localFilePath || isDirectAudioUri(song.resolvedUrl)) {
    return emptyLyrics();
  }

  const revision = getScopeRevision();
  try {
    const payload = await requestNetease('lyrics', { id: song.id });
    if (revision !== getScopeRevision()) return emptyLyrics();
    return parseNeteaseLyrics(payload);
  } catch {
    // A missing, restricted or timed-out lyric must not interrupt playback.
    return emptyLyrics();
  }
}
