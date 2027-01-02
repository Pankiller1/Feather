import type { Song } from '@/types/music';
import { formatLocalDate } from '@/utils/date';
import { listeningKey, type ListenedTrack } from '@/utils/listeningHistory';

type History = Record<string, ListenedTrack>;
type Seed = { song: Song; weekly: number };
type Rediscovery = { song: Song; count: number; daysAway: number };
type OldFavorite = { song: Song; daysSinceAdded: number };
export type HomeMemory = Rediscovery | OldFavorite;
const earliestTimestamp = Date.UTC(2000, 0, 1);
const rediscoveryDays = 90;

function isCatalogSong(song?: Song): song is Song {
  return Boolean(song?.hash?.trim() && song.title?.trim() && song.title.trim() !== '未知歌曲'
    && !song.isGray && song.privilege !== 5 && !song.isCloudTrack && !song.sourcePluginId
    && !song.localFilePath && !song.localFileName && !/^(file|content|blob):/i.test(song.resolvedUrl ?? '')
    && !/^local[_:]/i.test(song.hash) && !/^local[_:]/i.test(song.id));
}

// Recordings can be listed under different albums or encodings.
function addRecording(seen: Set<string>, song: Song): boolean {
  const hash = listeningKey(song);
  const mix = song.mixSongId ? `mix:${song.mixSongId}` : '';
  if (seen.has(hash) || (mix && seen.has(mix))) return false;
  seen.add(hash);
  if (mix) seen.add(mix);
  return true;
}

function playsThisWeek(now: Date) {
  const start = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const today = formatLocalDate(now);
  return (track: ListenedTrack) => {
    let plays = 0;
    for (const [date, count] of Object.entries(track.days ?? {})) {
      if (date >= start && date <= today && Number.isSafeInteger(count) && count > 0) plays += count;
    }
    return plays;
  };
}

function selectSeeds<T extends { song: Song }>(ranked: T[]): T[] {
  const artists = new Set<string>();
  const seen = new Set<string>();
  const picks: T[] = [];
  const repeats: T[] = [];
  for (const item of ranked) {
    const { song } = item;
    if (!isCatalogSong(song) || !Number.isSafeInteger(song.mixSongId) || (song.mixSongId ?? 0) < 1) continue;
    if (!addRecording(seen, song)) continue;
    const artist = (song.artist ?? '').split(/[/、&,，]/)[0].trim().toLowerCase();
    if (artists.has(artist)) repeats.push(item);
    else {
      artists.add(artist);
      picks.push(item);
      if (picks.length === 3) break;
    }
  }
  return [...picks, ...repeats.slice(0, 3 - picks.length)];
}

export function pickHomeSeeds(listened: History, now: Date, include: (song: Song) => boolean = () => true): Seed[] {
  const weekly = playsThisWeek(now);
  const ranked = Object.values(listened)
    .map(track => ({ song: track.song, weekly: weekly(track), last: track.lastPlayedAt }))
    .filter(item => item.weekly >= 2 && include(item.song))
    .sort((a, b) => b.weekly - a.weekly || b.last - a.last);
  return selectSeeds(ranked).map(({ song, weekly }) => ({ song, weekly }));
}

// Snapshots can use Unix seconds or milliseconds. Discard placeholders and invalid units.
function addedMillis(song: Song): number {
  const value = song.addedAt || 0;
  const ms = value < 1e11 ? value * 1000 : value;
  return ms >= earliestTimestamp && ms < Date.UTC(2100, 0, 1) ? ms : 0;
}

export function pickHomeFavoriteSeeds(favorites: Song[]): Song[] {
  const ranked = favorites.map(song => ({ song, added: addedMillis(song) })).sort((a, b) => b.added - a.added);
  return selectSeeds(ranked).map(item => item.song);
}

// Compare local calendar days without counting a daylight-saving transition as a partial day.
function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

function dailyPick<T extends { song: Song }>(choices: T[], today: number): T | null {
  if (!choices.length) return null;
  choices.sort((a, b) => listeningKey(a.song).localeCompare(listeningKey(b.song)));
  return choices[today % choices.length];
}

export function pickHomeRediscovery(listened: History, favorites: Song[], now: Date): Rediscovery | null {
  const today = calendarDay(now);
  const seen = new Set<string>();
  const repeated: Rediscovery[] = [];
  const singles: Rediscovery[] = [];
  for (const song of favorites) {
    if (!isCatalogSong(song)) continue;
    const track = listened[listeningKey(song)];
    if (!track || !Number.isSafeInteger(track.count) || track.count < 1 || track.lastPlayedAt < earliestTimestamp) continue;
    const daysAway = today - calendarDay(new Date(track.lastPlayedAt));
    if (daysAway >= rediscoveryDays && addRecording(seen, song)) {
      (track.count > 1 ? repeated : singles).push({ song, count: track.count, daysAway });
    }
  }
  return dailyPick(repeated.length ? repeated : singles, today);
}

export function pickHomeOldFavorite(listened: History, favorites: Song[], now: Date): OldFavorite | null {
  const today = calendarDay(now);
  const seen = new Set<string>();
  const choices: OldFavorite[] = [];
  for (const song of favorites) {
    if (!isCatalogSong(song) || listened[listeningKey(song)]) continue;
    const added = addedMillis(song);
    if (!added) continue;
    const daysSinceAdded = today - calendarDay(new Date(added));
    if (daysSinceAdded >= rediscoveryDays && addRecording(seen, song)) choices.push({ song, daysSinceAdded });
  }
  return dailyPick(choices, today);
}

export function filterHomeRelated(candidates: Song[], seed: Song, listened: History, now: Date): Song[] {
  const weekly = playsThisWeek(now);
  const seen = new Set<string>();
  addRecording(seen, seed);
  const fresh: Song[] = [];
  const familiar: Song[] = [];
  for (const song of candidates) {
    if (!isCatalogSong(song) || !addRecording(seen, song)) continue;
    const track = listened[listeningKey(song)];
    if (!track) fresh.push(song);
    else if (weekly(track) < 2) familiar.push(song);
  }
  return [...fresh, ...familiar];
}
