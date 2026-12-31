import type { ParsedLyrics, Song } from '@/types/music';
import { createKtvGuest } from '@/services/kugou/kugouEngine';
import { prepareStageCues } from '@/utils/stageCues';
import { decodeKrcBase64, parseKrcText } from './krcParser';

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const titleKey = (s: string) => fold(s.replace(/live版/gi, 'live'));
const artists = (s: string) => s.split(/\s*(?:、|\/|&|\bfeat\.?\s|\bft\.?\s)\s*/i)
  .map(fold).filter(Boolean);
const artistKey = (s: string) => artists(s).sort().join('|');
const MIN_ANCHORS = 8;

export function isNeteaseKtvSong(song: Song): boolean {
  return song.platform === 'netease' && /^[1-9]\d*$/.test(song.id) && !song.hash &&
    !song.localFilePath && !song.resolvedUrl && !song.isCloudTrack && !song.sourcePluginId &&
    song.sourceTag !== '音乐云盘' && Number.isFinite(song.duration) && song.duration > 0 &&
    !!fold(song.title) && !!artistKey(song.artist);
}

export function canSupplementKtvLyrics(lyrics: ParsedLyrics): boolean {
  return lyrics.source === 'netease' && !lyrics.hasWordTiming && lyrics.lines.length >= MIN_ANCHORS;
}

// Keep version labels. A title with a translated subtitle can match only on
// the same album, never by dropping an arbitrary parenthetical suffix.
export function matchKtvSong(song: Song, candidates: Song[]): Song | null {
  const name = titleKey(song.title);
  const artist = artistKey(song.artist);
  const album = fold(song.album);
  let best: Song | null = null;
  let bestScore = -Infinity;
  for (const item of candidates) {
    if (!/^[a-f0-9]{32}$/i.test(item.hash) || !item.duration || artistKey(item.artist) !== artist) continue;
    const difference = Math.abs(item.duration - song.duration);
    if (difference > 2) continue;
    const sameAlbum = !!album && fold(item.album) === album;
    const exact = titleKey(item.title) === name;
    if (!exact) {
      const suffix = item.title.slice(song.title.length);
      if (!sameAlbum || !/\p{Script=Han}/u.test(song.title) || !item.title.startsWith(song.title) ||
          !/^\s+[a-z][a-z ']+$/i.test(suffix) ||
          /\b(live|dj|mix|remix|instrumental|version|edit|cover|acoustic|remaster\w*)\b/i.test(suffix)) continue;
    }
    const score = (sameAlbum ? 4 : 0) + (exact ? 1 : 0) - difference;
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

// Estimate only a constant lyric offset. Repeated choruses must not vote
// multiple times for the same line. Compare actual displayed word onsets.
export function alignKtvLyrics(original: ParsedLyrics, krc: ParsedLyrics, song: Song): ParsedLyrics | null {
  if (!canSupplementKtvLyrics(original) || !krc.hasWordTiming) return null;
  const source = prepareStageCues(original.lines, song.title, song.artist);
  const target = prepareStageCues(krc.lines, song.title, song.artist);
  const left = source.map(c => fold(c.text));
  const right = target.map(c => c.words.length ? fold(c.text) : '');
  const offsets: number[] = [];
  const distinct = new Set<string>();
  let first = 0;
  let last = 0;
  let matchedSource = 0;
  let matchedTarget = 0;
  // A single sung phrase is sometimes two lines on one platform. Allow
  // adjacent pairs only when the entire phrase agrees. Count the onset once.
  let cursor = 0;
  for (let i = 0; i < source.length; i++) {
    const time = source[i].startMs;
    while (cursor < target.length && target[cursor].startMs < time - 3000) cursor++;
    let nearest = -1;
    let takeLeft = 1;
    let takeRight = 1;
    for (let j = cursor; j < target.length && target[j].startMs <= time + 3000; j++) {
      if (!left[i] || !right[j]) continue;
      const joinLeft = left[i + 1] && source[i + 1].startMs - time < 6000 && left[i] + left[i + 1] === right[j];
      const joinRight = right[j + 1] && target[j + 1].startMs - target[j].startMs < 6000 &&
        right[j] + right[j + 1] === left[i];
      if (left[i] !== right[j] && !joinLeft && !joinRight) continue;
      if (Math.max(left[i].length, right[j].length) < 3) continue;
      if (nearest >= 0 && Math.abs(time - target[nearest].startMs) <= Math.abs(time - target[j].startMs)) continue;
      nearest = j;
      takeLeft = joinLeft ? 2 : 1;
      takeRight = joinRight ? 2 : 1;
    }
    if (nearest < 0) continue;
    last = target[nearest].startMs;
    if (!offsets.length) first = last;
    offsets.push(time - last);
    distinct.add(takeLeft === 2 ? right[nearest] : left[i]);
    matchedSource += takeLeft;
    matchedTarget += takeRight;
    cursor = nearest + takeRight;
    i += takeLeft - 1;
  }
  // Reject short excerpts, sparse matches, tempo drift and inconsistent edits.
  if (offsets.length < MIN_ANCHORS || distinct.size < 4 || last - first < song.duration * 1000 / 2 ||
      matchedSource < source.length * 0.45 || matchedTarget < target.length * 0.35) return null;
  const shift = median(offsets);
  const errors = offsets.map(d => Math.abs(d - shift)).sort((a, b) => a - b);
  const third = Math.floor(offsets.length / 3);
  if (Math.abs(shift) > 1500 || median(errors) > 180 || errors[Math.ceil(errors.length * .9) - 1] > 350 ||
      Math.abs(median(offsets.slice(0, third)) - median(offsets.slice(-third))) > 250) return null;

  // Never alter the KRC used with KuGou audio, the NetEase cache or the user's offset.
  const move = (ms: number) => Math.max(0, ms + shift);
  return {
    ...krc,
    lines: krc.lines.map(line => ({
      ...line, startMs: move(line.startMs), endMs: move(line.endMs),
      words: line.words?.map(word => ({ ...word, startMs: move(word.startMs) })),
    })),
  };
}

interface Recording {
  song: Song;
  lyrics: ParsedLyrics;
}

const RETRY_DELAYS_MS = [300, 800];

export function createNeteaseKtv(song: Song, current: () => boolean) {
  // A background lyric lookup may already be in flight when singing starts.
  // Only an explicit activation can spend retries, shared across all its requests.
  let activation: { active: () => boolean; retries: number } | undefined;
  async function retry() {
    const attempt = activation;
    if (!attempt?.active() || attempt.retries >= RETRY_DELAYS_MS.length) return false;
    const delay = RETRY_DELAYS_MS[attempt.retries++];
    await new Promise(resolve => setTimeout(resolve, delay));
    // The shared recording may have gained a new listener after a quick
    // exit/re-entry. Stream requests also check their own original session.
    return !!activation?.active();
  }
  const guest = createKtvGuest(current, retry);
  let pending: Promise<Recording | null> | undefined;
  async function find(): Promise<Recording | null> {
    const artist = song.artist.replace(/\s+\/\s+/g, ' ');
    const candidates = await guest.search(song.title + ' ' + artist);
    const match = matchKtvSong(song, candidates);
    if (!match) return null;
    // Lyric credits can omit the recording's Live suffix or use an older
    // artist name. The audio search above still requires the full artist set.
    const credits = artists(match.artist);
    const titles = [match.title, match.title.replace(/\s*[(（]live版?[)）]$/i, '')].map(titleKey);
    const content = await guest.lyrics(match, (title, singer) =>
      (!title || titles.includes(titleKey(title))) &&
      (!singer || artists(singer).some(name => credits.includes(name))));
    if (!content) return null;
    let lyrics: ParsedLyrics;
    try {
      lyrics = parseKrcText(decodeKrcBase64(content));
    } catch {
      return null;
    }
    const cues = prepareStageCues(lyrics.lines, match.title, match.artist);
    const timed = cues.filter(c => c.words.length);
    if (!timed.some(c => c.words.length > 1) || timed.length < cues.length / 2 ||
        timed.some(c => !Number.isFinite(c.endMs) || c.endMs > (match.duration + 2) * 1000)) return null;
    return { song: match, lyrics };
  }

  // Share only the selected recording and KRC for this stage/track. Retry
  // misses and always resolve a fresh, authorized source on explicit activation.
  function recording() {
    if (!pending) {
      pending = find().then(result => {
        if (!result) pending = undefined;
        return result;
      }, error => {
        pending = undefined;
        throw error;
      });
    }
    return pending;
  }
  return {
    song,
    async supplement(original: ParsedLyrics) {
      const match = await recording();
      return match && current() ? alignKtvLyrics(original, match.lyrics, song) : null;
    },
    async prepare(active: () => boolean) {
      const attempt = { active, retries: 0 };
      activation = attempt;
      try {
        const match = await recording();
        if (!match || !current() || !active()) return null;
        const source = await createKtvGuest(() => current() && active(), retry).source(match.song);
        return source ? { source, lyrics: match.lyrics } : null;
      } finally {
        if (activation === attempt) activation = undefined;
      }
    },
  };
}
