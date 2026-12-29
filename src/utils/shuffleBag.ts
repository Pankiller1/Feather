import type { Song } from '@/types/music';
import { listeningKey, type ListenedTrack } from './listeningHistory';

/** Uniform Fisher-Yates shuffle for equally weighted entries. */
export function shuffleArray<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const raw = Math.floor(random() * (i + 1));
    const j = Math.max(0, Math.min(i, raw));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Creates a shuffled bag of queue indices, excluding the currently playing index. */
export function createShuffleBag(
  length: number,
  excludeIndex: number,
  random: () => number = Math.random,
): number[] {
  const count = Math.max(0, Math.floor(length));
  const indices: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (i !== excludeIndex) indices.push(i);
  }
  return shuffleArray(indices, random);
}

type PlayStat = Pick<ListenedTrack, 'lastPlayedAt' | 'count'>;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ARTIST_GAP = 4;
const ALBUM_GAP = 6;
// Bound work even on a large single-artist or single-album queue.
const LOOKAHEAD = 96;

export function shuffleWeight(stat: PlayStat | undefined, now: number): number {
  if (!stat?.count || !stat.lastPlayedAt) return 1.6;
  const age = now - stat.lastPlayedAt;
  const recency = recencyWeight(age);
  const rarity = stat.count <= 3 ? 1.15 : stat.count <= 10 ? 1.05 : 1;
  return Math.min(1.6, recency * rarity);
}

function recencyWeight(age: number) {
  if (age < HOUR) return 0.2;
  if (age < 6 * HOUR) return 0.4;
  if (age < DAY) return 0.6;
  if (age < 3 * DAY) return 0.8;
  if (age < 7 * DAY) return 0.9;
  if (age < 14 * DAY) return 1.1;
  if (age < 30 * DAY) return 1.2;
  if (age < 90 * DAY) return 1.35;
  return 1.5;
}

export const shuffleBoundarySize = (length: number) => Math.ceil(length / 5);

function artistNames(song: Song) {
  const names = song.artists?.length
    ? song.artists.map(artist => artist.name || '')
    : (song.artist || '').split(/[/、&,，;；]|\s+feat\.?\s+/i);
  return names.map(name => name.trim().toLowerCase())
    .filter(name => name && !/^(未知歌手|未知艺术家|本地艺术家|我的云盘|unknown artist|unknown)$/.test(name));
}

function albumKey(song: Song) {
  const id = String(song.albumId || '').trim();
  if (id && id !== '0') return 'id:' + id;
  const name = song.album?.trim().toLowerCase();
  return name && !/^(未知专辑|本地音乐|本地音频|我的云盘|拖入播放|local|unknown album|unknown)$/.test(name) ? 'name:' + name : '';
}

function weightedRanks(weights: number[], currentIndex: number, random: () => number) {
  if (weights.every(weight => weight === weights[0])) {
    return createShuffleBag(weights.length, currentIndex, random);
  }
  // Independent exponential arrival times give a weighted draw without replacement.
  // Keep the best rank at the end for cheap removal during spacing.
  const ranks = weights.map(weight => -Math.log1p(-random()) / weight);
  return ranks.map((_, i) => i).filter(i => i !== currentIndex).sort((a, b) => ranks[b] - ranks[a]);
}

interface ShuffleOptions {
  currentIndex?: number;
  history?: readonly number[];
  pinned?: readonly number[];
  stats?: Readonly<Record<string, PlayStat>>;
  now?: number;
  random?: () => number;
}

/** With no current track the first pick is weighted too. Never reorder the source queue. */
export function createShuffleBagForQueue(songs: readonly Song[], {
  currentIndex = -1, history = [], pinned = [], stats = {}, now = Date.now(), random = Math.random,
}: ShuffleOptions = {}): number[] {
  const keys = songs.map(listeningKey);
  const ranked = weightedRanks(keys.map(key => shuffleWeight(stats[key], now)), currentIndex, random);
  const artists = songs.map(artistNames);
  const albums = songs.map(albumKey);
  const lastArtist = new Map<string, number>();
  const lastAlbum = new Map<string, number>();
  function remember(index: number, position: number) {
    for (const name of artists[index]) lastArtist.set(name, position);
    if (albums[index]) lastAlbum.set(albums[index], position);
  }
  const boundary = shuffleBoundarySize(songs.length);
  const played = history.slice(-Math.max(boundary, ALBUM_GAP));
  if (currentIndex >= 0) played.push(currentIndex);
  const recent = played.slice(-ALBUM_GAP);
  recent.forEach((index, i) => remember(index, i - recent.length));
  const order = [...new Set(pinned.filter(i => i !== currentIndex))];
  order.forEach(remember);

  function spacingPenalty(index: number) {
    // Relax album spacing first, then favor the least recently heard artist.
    let artistPenalty = 0;
    for (const name of artists[index]) {
      const distance = order.length - (lastArtist.get(name) ?? -Infinity);
      artistPenalty = Math.max(artistPenalty, ARTIST_GAP + 1 - distance);
    }
    const albumDistance = order.length - (lastAlbum.get(albums[index]) ?? -Infinity);
    return artistPenalty * (ALBUM_GAP + 1) + Math.max(0, ALBUM_GAP + 1 - albumDistance);
  }

  function fill(pool: number[], until: number) {
    while (pool.length && order.length < until) {
      let best = pool.length - 1;
      let lowest = Infinity;
      for (let j = best; j >= Math.max(0, pool.length - LOOKAHEAD); --j) {
        const penalty = spacingPenalty(pool[j]);
        if (penalty < lowest) {
          best = j;
          lowest = penalty;
          if (!penalty) break;
        }
      }
      const [index] = pool.splice(best, 1);
      remember(index, order.length);
      order.push(index);
    }
  }

  // Compare recording keys across the boundary, but preserve every queue row.
  const used = new Set(order);
  if (played.length && order.length < boundary) {
    const tail = new Set(played.slice(-boundary).map(i => keys[i]));
    fill(ranked.filter(i => !tail.has(keys[i]) && !used.has(i)), boundary);
    for (const index of order) used.add(index);
  }
  fill(used.size ? ranked.filter(i => !used.has(i)) : ranked, songs.length);
  return order;
}

/** Removes a queue index from a bag and shifts later indices down after a splice-remove. */
export function removeIndexFromShuffleBag(bag: readonly number[], removedIndex: number): number[] {
  const out: number[] = [];
  for (const idx of bag) {
    if (idx === removedIndex) continue;
    out.push(idx > removedIndex ? idx - 1 : idx);
  }
  return out;
}

/** Shifts bag indices at/after insertIndex up to account for a splice-insert. */
export function shiftShuffleBagForInsert(bag: readonly number[], insertIndex: number, count = 1): number[] {
  if (count <= 0) return bag.slice();
  return bag.map((idx) => (idx >= insertIndex ? idx + count : idx));
}
