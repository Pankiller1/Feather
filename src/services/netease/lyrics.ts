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
  const timed = yrc
    ? parseNeteaseYrcText(yrc, wordTranslation || translation, wordRomanization || romanization)
    : undefined;
  if (timed?.hasWordTiming) return timed;

  // Some responses have a YRC header or credit rows only. Prefer a usable
  // original LRC and its own companion timestamps in that case.
  const original = track(payload.lrc);
  if (original) {
    const parsed = parseLrcText(original, translation || wordTranslation, 'netease', romanization || wordRomanization);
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
