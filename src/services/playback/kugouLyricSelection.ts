import type { LyricLine, ParsedLyrics, Song } from '@/types/music';

export interface LyricCandidate {
  id: string | number;
  accesskey: string;
  song?: string;
  singer?: string;
  duration?: number;
  hash?: string;
  album_audio_id?: number;
  content_format?: number | string;
}

const fold = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const chinese = (text?: string) => !!text && /\p{Script=Han}/u.test(text) && !/[가-힣ぁ-ヿ]/.test(text);
const foreign = (text: string) => /[가-힣ぁ-ヿ]/.test(text) ||
  (!/\p{Script=Han}/u.test(text) && /\p{L}/u.test(text));

export function needsTranslation(lyrics: ParsedLyrics) {
  if (lyrics.lines.some(line => chinese(line.translation))) return false;
  const sung = lyrics.lines.filter(line => /\p{L}/u.test(line.text));
  return sung.length > 0 && sung.filter(line => foreign(line.text)).length >= sung.length / 2;
}

// Format is a search hint, never proof that the downloaded KRC contains Chinese.
function priority(row: LyricCandidate) {
  return Number(row.content_format) === 4 ? 2 : Number(row.content_format) === 2 ? 1 : 0;
}

export function rankLyrics(input: unknown, song: Song, manual: boolean): LyricCandidate[] {
  if (!Array.isArray(input)) return [];
  const title = fold(song.title);
  const artist = fold(song.artist);
  return input.filter((row: LyricCandidate) => {
    if (!row?.id || !row.accesskey) return false;
    if (row.hash && song.hash && String(row.hash).toLowerCase() !== song.hash.toLowerCase()) return false;
    if (song.mixSongId && Number(row.album_audio_id) > 0 && Number(row.album_audio_id) !== Number(song.mixSongId)) return false;
    const ms = Number(row.duration);
    const seconds = ms > 1000 ? ms / 1000 : ms;
    if (seconds > 0 && song.duration && Math.abs(seconds - song.duration) > 2) return false;
    // Only the automatic search is scoped by recording hash.
    if (manual && !(title && artist && song.duration && seconds > 0 && row.song && row.singer)) return false;
    return (!row.song || fold(String(row.song)) === title) && (!row.singer || fold(String(row.singer)) === artist);
  }).sort((a, b) => priority(b) - priority(a));
}

// Keep the original recording's word clock. Intro credits and repeated choruses
// make positional matching unsafe, even for two versions of the same song.
export function supplementLyrics(base: ParsedLyrics, extra: ParsedLyrics): ParsedLyrics {
  const rows = new Map<string, LyricLine[]>();
  for (const line of extra.lines) {
    if (!chinese(line.translation)) continue;
    const key = fold(line.text);
    if (!key) continue;
    const bucket = rows.get(key) ?? [];
    bucket.push(line);
    rows.set(key, bucket);
  }
  let matched = 0;
  let total = 0;
  const lines = base.lines.map(line => {
    if (!foreign(line.text) || line.translation) return line;
    total++;
    const bucket = rows.get(fold(line.text));
    const near = bucket?.filter(row => Math.abs(row.startMs - line.startMs) <= 1000);
    if (!bucket || near?.length !== 1) return line;
    const [row] = near;
    bucket.splice(bucket.indexOf(row), 1);
    matched++;
    return { ...line, translation: row.translation, romanization: line.romanization || row.romanization };
  });
  if (!matched || matched < total / 2) return base;
  return { ...base, lines, hasTranslation: true, hasRomanization: lines.some(l => !!l.romanization) };
}
