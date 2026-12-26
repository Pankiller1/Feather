import type { InjectionKey, Ref } from 'vue';
import type { SongPlayStat } from '@/stores/stats';
import type { Song } from '@/types/music';
import type { ListenedTrack } from './listeningHistory';
import { formatLocalMonth } from './date';
import { shiftMonthKey, type MonthlyListeningBucket } from './monthlyReport';

export type ReplaySpan = 'month' | 'quarter' | 'year';

export const replaySelection: InjectionKey<{
  month: Ref<string>;
  play: (track: SongPlayStat) => void;
}> = Symbol('replay-selection');

export function periodStart(month: string, span: ReplaySpan): string {
  if (span === 'month') return month;
  if (span === 'year') return month.slice(0, 4) + '-01';
  return shiftMonthKey(month, -((Number(month.slice(-2)) - 1) % 3));
}

/** Combine archived rankings with the device's full track references. Never add a
 * device's counts to the same month's already-merged (local + peer) count. */
export function collectPeriodTracks(
  start: string,
  span: ReplaySpan,
  monthly: Record<string, MonthlyListeningBucket>,
  references: Record<string, ListenedTrack>,
) {
  const months = Array.from({ length: span === 'year' ? 12 : span === 'quarter' ? 3 : 1 },
    (_, i) => shiftMonthKey(start, i));
  const tracks = new Map<string, SongPlayStat>();
  const artists = new Map<string, number>();
  function add(track: SongPlayStat) {
    const previous = tracks.get(track.key);
    tracks.set(track.key, {
      ...track,
      count: track.count + (previous?.count || 0),
      lastPlayedAt: Math.max(track.lastPlayedAt, previous?.lastPlayedAt || 0),
    });
  }

  for (const month of months) {
    const bucket = monthly[month];
    if (!bucket) continue;
    for (const track of Object.values(bucket.songs)) add(track);
    for (const [name, count] of Object.entries(bucket.artists)) artists.set(name, (artists.get(name) || 0) + count);
  }

  let first: ListenedTrack | null = null;
  let repeat: { song: Song; count: number } | null = null;
  for (const [key, entry] of Object.entries(references)) {
    const { song } = entry;
    if (!entry.months?.some(month => months.includes(month) && monthly[month])) continue;
    for (const month of months) {
      if (!monthly[month]) continue;
      const count = entry.monthlyCounts?.[month] || 0;
      if (count && !monthly[month].songs[key]) {
        add({ key, title: song.title, artist: song.artist, count, coverUrl: song.coverUrl, lastPlayedAt: entry.lastPlayedAt });
      }
      const repetitions = entry.monthlyRepeats?.[month] || 0;
      if (repetitions > (repeat?.count || 1)) repeat = { song, count: repetitions };
    }
    if ((!first || entry.firstPlayedAt < first.firstPlayedAt) &&
      months.includes(formatLocalMonth(new Date(entry.firstPlayedAt)))) first = entry;
  }
  const ranking = [...tracks.values()].sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt);
  const artist = [...artists].sort((a, b) => b[1] - a[1])[0];
  return { months, ranking, first, repeat, artist };
}

export function periodSummary(months: string[], monthly: Record<string, MonthlyListeningBucket>) {
  let seconds = 0;
  let plays = 0;
  let days = 0;
  const hours = Array<number>(24).fill(0);
  const trend = months.map(month => {
    const bucket = monthly[month];
    if (bucket) {
      seconds += bucket.seconds;
      plays += bucket.plays;
      days += Object.values(bucket.days).filter(day => day.seconds > 0 || day.plays > 0).length;
      bucket.hours.forEach((hour, index) => { hours[index] += hour.seconds; });
    }
    return { month, seconds: bucket?.seconds || 0 };
  });
  const peak = Math.max(...hours);
  return { seconds, plays, days, trend, peakHour: peak > 0 ? { hour: hours.indexOf(peak), seconds: peak } : null };
}

/** Compare matching archived months only. A missing month is not evidence of zero listening. */
export function compareReplayYears(
  months: string[],
  monthly: Record<string, MonthlyListeningBucket>,
  currentMonth: string,
) {
  const matching = months.filter(month => month < currentMonth && monthly[month]?.seconds > 0 &&
    monthly[shiftMonthKey(month, -12)]?.seconds > 0);
  if (!matching.length) return null;
  function summarize(keys: string[]) {
    const artists = new Map<string, number>();
    let seconds = 0;
    for (const key of keys) {
      seconds += monthly[key].seconds;
      for (const [name, count] of Object.entries(monthly[key].artists)) {
        artists.set(name, (artists.get(name) || 0) + count);
      }
    }
    const topArtist = [...artists].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { year: keys[0].slice(0, 4), seconds, topArtist };
  }
  return {
    months: matching.map(m => m.slice(-2)),
    previous: summarize(matching.map(m => shiftMonthKey(m, -12))),
    selected: summarize(matching),
  };
}

export function resolveReplaySong(
  stat: SongPlayStat,
  references: Record<string, ListenedTrack>,
  catalog: Map<string, Song>,
): Song | undefined {
  // Do not silently substitute a different recording with the same title and artist.
  const existing = catalog.get(stat.key) || references[stat.key]?.song;
  if (existing && (existing.hash || existing.resolvedUrl || existing.isCloudTrack || existing.sourcePluginId)) return existing;
  // Older online archives only kept the content hash.
  if (/^[0-9a-f]{32}$/i.test(stat.key)) {
    return { id: stat.key, hash: stat.key, title: stat.title, artist: stat.artist,
      album: '', duration: 0, coverUrl: stat.coverUrl || '' };
  }
}
