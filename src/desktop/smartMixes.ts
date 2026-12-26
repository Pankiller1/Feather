import { formatLocalDate, formatLocalMonth } from '@/utils/date';
import { compareSongTitles } from '@/utils/songTitleSort';
import { listeningKey, type ListenedTrack } from '@/utils/listeningHistory';
import { resolveReplaySong } from '@/utils/replayPeriod';
import type { Song } from '@/types/music';
import type { SongPlayStat } from '@/stores/stats';

export const mixFields = ['liked', 'lossless', 'unheard', 'night', 'anniversary', 'weekly', 'plays', 'idle', 'artist', 'album', 'title'] as const;
export const mixOrders = ['recent', 'plays', 'weekly', 'night', 'oldest', 'title'] as const;
export type MixField = typeof mixFields[number];
export type MixOrder = typeof mixOrders[number];
export type MixRule = { field: MixField; value?: string | number };
export interface MixRecipe {
  rules: MixRule[];
  match: 'all' | 'any';
  order: MixOrder;
  limit: number; // 0 includes every match
}

export const mixPresets = {
  repeat: { rules: [{ field: 'weekly', value: 1 }], match: 'all', order: 'weekly', limit: 30 },
  rediscover: { rules: [{ field: 'liked' }, { field: 'idle', value: 90 }], match: 'all', order: 'oldest', limit: 0 },
  unheard: { rules: [{ field: 'unheard' }], match: 'all', order: 'title', limit: 0 },
  midnight: { rules: [{ field: 'night' }], match: 'all', order: 'night', limit: 50 },
  lossless: { rules: [{ field: 'liked' }, { field: 'lossless' }], match: 'all', order: 'plays', limit: 0 },
  anniversary: { rules: [{ field: 'anniversary' }], match: 'all', order: 'plays', limit: 0 },
} satisfies Record<string, MixRecipe>;
export type MixPreset = keyof typeof mixPresets;

export function validRecipe(recipe: MixRecipe): boolean {
  return Boolean(recipe && mixOrders.includes(recipe.order) && ['all', 'any'].includes(recipe.match)
    && Number.isSafeInteger(recipe.limit) && recipe.limit >= 0
    && Array.isArray(recipe.rules) && recipe.rules.length && recipe.rules.every(rule => {
      if (!rule || !mixFields.includes(rule.field)) return false;
      if (['artist', 'album', 'title'].includes(rule.field)) return typeof rule.value === 'string' && rule.value.trim() !== '';
      if (['plays', 'weekly', 'idle'].includes(rule.field)) return Number.isSafeInteger(rule.value) && Number(rule.value) >= 1;
      return true;
    }));
}

export interface MixCandidate {
  song: Song;
  liked: boolean;
  lossless: boolean;
  plays: number;
  last: number;
  weekly: number;
  night: number;
  anniversary: boolean;
}

export function collectMixCandidates(options: {
  library: Song[];
  favorites: Song[];
  recent: Song[];
  listened: Record<string, ListenedTrack>;
  stats: Record<string, SongPlayStat>;
  anniversaryStats?: Record<string, SongPlayStat>;
  isLiked: (song: Song) => boolean;
  now: Date;
}): MixCandidate[] {
  const { now, listened, stats } = options;
  const start = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const today = formatLocalDate(now);
  const lastYear = formatLocalMonth(new Date(now.getFullYear() - 1, now.getMonth(), 1));
  const tracks = new Map<string, Song>();
  // Before full device references existed, some monthly rankings retained a
  // playable cloud hash. Resolve those without guessing a version by title.
  for (const stat of Object.values(options.anniversaryStats ?? {})) {
    const song = resolveReplaySong(stat, listened, tracks);
    if (song) tracks.set(listeningKey(song), song);
  }
  // Prefer freshly indexed metadata over older copies of the same recording.
  for (const item of Object.values(listened)) tracks.set(listeningKey(item.song), item.song);
  for (const group of [options.recent, options.favorites, options.library]) {
    for (const song of group) {
      const key = listeningKey(song);
      const addedAt = song.addedAt || tracks.get(key)?.addedAt;
      tracks.set(key, addedAt && !song.addedAt ? { ...song, addedAt } : song);
    }
  }
  const result: MixCandidate[] = [];
  for (const [key, song] of tracks) {
    if (!key) continue;
    const entry = listened[key];
    const stat = stats[key] || options.anniversaryStats?.[key];
    let weekly = 0;
    for (const [date, count] of Object.entries(entry?.days ?? {})) {
      if (date >= start && date <= today) weekly += count;
    }
    const local = Boolean(song.localFilePath || /^(file|content):/i.test(song.resolvedUrl || ''));
    result.push({
      song, liked: options.isLiked(song),
      lossless: local && (song.resolvedQuality === 'flac' || song.resolvedQuality === 'high'
        || /\.(flac|alac|wav|dsf|dff|dsd|ape)$/i.test(song.localFileName || '')),
      plays: Math.max(entry?.count || 0, stat?.count || 0),
      last: Math.max(entry?.lastPlayedAt || 0, stat?.lastPlayedAt || 0),
      weekly, night: entry?.nightCount || 0,
      anniversary: Boolean(options.anniversaryStats?.[key] || entry?.months?.includes(lastYear)),
    });
  }
  return result;
}

// Cloud playlists carry Unix seconds, while device favorites use milliseconds.
function lastKnownTime(c: MixCandidate) {
  const added = c.song.addedAt || 0;
  return c.last || (added < 1e11 ? added * 1000 : added);
}

export function resolveMix(pool: MixCandidate[], recipe: MixRecipe, now: Date): Song[] {
  if (!validRecipe(recipe)) return [];
  const predicates = recipe.rules.map(({ field, value }): ((c: MixCandidate) => boolean) => {
    switch (field) {
      case 'liked': case 'lossless': case 'anniversary': return c => c[field];
      case 'unheard': return c => c.plays === 0;
      case 'night': return c => c.night > 0;
      case 'weekly': case 'plays': return c => c[field] >= Number(value);
      case 'idle': {
        const cutoff = new Date(now);
        cutoff.setDate(now.getDate() - Number(value));
        return c => (lastKnownTime(c) || Infinity) <= cutoff.getTime();
      }
      case 'artist': case 'album': case 'title': {
        const q = String(value).trim().toLowerCase();
        return c => c.song[field]?.toLowerCase().includes(q);
      }
    }
  });
  const filtered = pool.filter(c => recipe.match === 'all' ? predicates.every(test => test(c)) : predicates.some(test => test(c)));
  const order = recipe.order;
  filtered.sort((a, b) => {
    if (order === 'title') return compareSongTitles(a.song.title, b.song.title);
    if (order === 'oldest') return lastKnownTime(a) - lastKnownTime(b);
    if (order === 'recent') return b.last - a.last;
    return b[order] - a[order] || b.last - a.last;
  });
  return filtered.slice(0, recipe.limit || filtered.length).map(item => item.song);
}
