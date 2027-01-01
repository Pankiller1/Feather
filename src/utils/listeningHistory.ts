import type { Song } from '@/types/music';
import { formatLocalDate } from './date';
import { shiftMonthKey } from './monthlyReport';

/** Device-only references. Never put file URLs, request headers or audio URLs in a sync payload. */
export interface ListenedTrack {
  song: Song;
  firstPlayedAt: number;
  lastPlayedAt: number;
  count: number;
  days?: Record<string, number>;
  nightCount?: number;
  months?: string[];
  monthlyCounts?: Record<string, number>;
  monthlyRepeats?: Record<string, number>;
  /** Local calendar endpoints and the longest observed gap ending this month. */
  highlights?: Record<string, { first: number; last: number; gap?: number; returned?: number }>;
}

export function listeningKey(song: Pick<Song, 'hash' | 'id'>): string {
  return song.hash?.trim().toLowerCase() || song.id;
}

export function prependRecent(previous: Song[], song: Song): Song[] {
  const key = listeningKey(song);
  return [song, ...previous.filter(item => listeningKey(item) !== key)].slice(0, 120);
}

export function durableReference(song: Song): Song {
  // Online links expire, and may contain credentials. Local files need their direct URI.
  const { resolvedUrl, localFilePath, coverUrl } = song;
  const local = [resolvedUrl, localFilePath].find(path => path && /^(file|content):\/\//i.test(path));
  return {
    ...(song.platform && { platform: song.platform }),
    id: song.id, hash: song.hash, title: song.title, artist: song.artist, album: song.album,
    duration: song.duration, artists: song.artists, albumId: song.albumId, addedAt: song.addedAt,
    hash320: song.hash320, hashFlac: song.hashFlac, hashHigh: song.hashHigh,
    mixSongId: song.mixSongId, fileId: song.fileId, isVip: song.isVip, isGray: song.isGray,
    privilege: song.privilege, sourcePluginId: song.sourcePluginId,
    isCloudTrack: song.isCloudTrack, cloudKvId: song.cloudKvId, cloudFileId: song.cloudFileId, cloudHash: song.cloudHash,
    coverUrl: /^(data|blob):/i.test(coverUrl) ? '' : coverUrl,
    ...(local && {
      resolvedUrl: local, localFilePath: localFilePath || local, localFileName: song.localFileName,
      resolvedQuality: song.resolvedQuality, sourceTag: song.sourceTag,
    }),
  };
}

export function addListenedTrack(
  previous: ListenedTrack | undefined,
  song: Song,
  consecutive: number,
  now = new Date(),
): ListenedTrack {
  const today = formatLocalDate(now);
  const month = today.slice(0, 7);
  const cutoff = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
  const days = Object.fromEntries(Object.entries(previous?.days ?? {}).filter(([date]) => date >= cutoff));
  days[today] = (days[today] ?? 0) + 1;
  const firstMonth = shiftMonthKey(month, -23);
  const months = [...new Set([...(previous?.months ?? []), month])].filter(m => m >= firstMonth);
  const monthlyCounts = Object.fromEntries(months.map(m => [m, previous?.monthlyCounts?.[m] || 0]));
  monthlyCounts[month]++;
  const monthlyRepeats = Object.fromEntries(Object.entries(previous?.monthlyRepeats ?? {}).filter(([m]) => m >= firstMonth));
  if (consecutive > 1) monthlyRepeats[month] = Math.max(monthlyRepeats[month] || 0, consecutive);
  const highlights = Object.fromEntries(Object.entries(previous?.highlights ?? {}).filter(([m]) => m >= firstMonth));
  const day = now.getDate();
  const visit = { ...highlights[month], first: highlights[month]?.first ?? day, last: day };
  if (previous?.lastPlayedAt && previous.lastPlayedAt < now.getTime()) {
    const before = formatLocalDate(new Date(previous.lastPlayedAt));
    // Date-only ISO strings use UTC, so a daylight-saving change cannot add or lose a day.
    const gap = (Date.parse(today) - Date.parse(before)) / 86400000;
    if (gap >= 7 && gap > (visit.gap || 0)) {
      visit.gap = gap;
      visit.returned = day;
    }
  }
  highlights[month] = visit;
  return {
    song: durableReference(song),
    firstPlayedAt: previous?.firstPlayedAt ?? now.getTime(),
    lastPlayedAt: now.getTime(),
    count: (previous?.count || 0) + 1,
    days, months, monthlyCounts, monthlyRepeats, highlights,
    nightCount: (previous?.nightCount || 0) + Number(now.getHours() >= 22 || now.getHours() < 5),
  };
}

/** Count only moving audio. Pausing, seeking or retrying an expired stream interrupts the
 * sample interval but keeps the listening progress for this play. */
export function createListeningClock() {
  let last: { at: number; positionMs: number } | undefined;
  let heardMs = 0;
  let counted = false;
  function interrupt() {
    last = undefined;
  }
  function reset() {
    interrupt();
    heardMs = 0;
    counted = false;
  }
  function sample(at: number, positionMs: number, durationMs: number, speed = 1, repeating = false) {
    const prev = last;
    // The desktop decoder loops without changing its track sequence. Explicit seeks
    // interrupt the clock first, so they cannot be mistaken for a new play.
    if (repeating && prev && positionMs < 1500 && prev.positionMs - positionMs > 1500) reset();
    last = { at, positionMs };
    if (!prev) return;
    const elapsed = at - prev.at;
    const progress = positionMs - prev.positionMs;
    if (elapsed <= 0 || elapsed > 5000 || progress <= 0 || progress > elapsed * speed + 1000) return;
    const started = heardMs === 0;
    heardMs += progress;
    const threshold = durationMs > 0 ? Math.min(30_000, durationMs / 2) : 30_000;
    const qualified = !counted && heardMs >= threshold;
    if (qualified) counted = true;
    return { started, qualified, seconds: elapsed / 1000 };
  }
  return { interrupt, reset, sample };
}
