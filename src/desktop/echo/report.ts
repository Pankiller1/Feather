import { listeningKey, type ListenedTrack } from '@/utils/listeningHistory';
import { isMonthKey, normalizeMonthlyBucket, type MonthlyListeningBucket } from '@/utils/monthlyReport';
import { collectPeriodTracks, periodSummary, compareReplayYears } from '@/utils/replayPeriod';
import type { SongPlayStat } from '@/stores/stats';

export interface EchoMonth extends MonthlyListeningBucket {
  first?: { key: string; at: number };
  repeat?: { key: string; count: number };
}
export type EchoMonths = Record<string, EchoMonth>;

// Keep the full ranking, but never freeze an audio URL, local path or session in a card.
export function captureMonth(key: string, source: MonthlyListeningBucket, refs: Record<string, ListenedTrack>,
  library: Record<string, SongPlayStat> = {}): EchoMonth {
  const { ranking, first, repeat } = collectPeriodTracks(key, 'month', { [key]: source }, refs);
  const songs = Object.fromEntries(ranking.map(track => {
    const cover = track.coverUrl || refs[track.key]?.song.coverUrl || library[track.key]?.coverUrl || '';
    return [track.key, { ...track, coverUrl: /^https?:\/\//i.test(cover) ? cover : '' }];
  }));
  const month: EchoMonth = normalizeMonthlyBucket({ ...source, songs }, key, { maxSongs: Infinity });
  if (first) month.first = { key: listeningKey(first.song), at: first.firstPlayedAt };
  if (repeat) month.repeat = { key: listeningKey(repeat.song), count: repeat.count };
  return month;
}

export function readMonths(raw: EchoMonths | null): EchoMonths {
  const months: EchoMonths = {};
  for (const [key, value] of Object.entries(raw || {})) {
    if (!isMonthKey(key) || !value) continue;
    const m: EchoMonth = normalizeMonthlyBucket(value, key, { maxSongs: Infinity });
    if (!m.seconds && !m.plays) continue;
    if (value.first && value.first.at > 0 && m.songs[value.first.key]) m.first = value.first;
    if (value.repeat && value.repeat.count > 1 && m.songs[value.repeat.key]) m.repeat = value.repeat;
    months[key] = m;
  }
  return months;
}

export function monthActivity(key: string, month: EchoMonth) {
  return Array.from({ length: new Date(+key.slice(0, 4), +key.slice(-2), 0).getDate() }, (_, i) => {
    const day = month.days[key + '-' + String(i + 1).padStart(2, '0')];
    return day?.seconds || day?.plays || 0;
  });
}

export function shelfGroups(data: EchoMonths, current: string) {
  const keys = Object.keys(data).filter(key => isMonthKey(key) && key <= current).sort().reverse();
  return [...new Set(keys.map(k => k.slice(0, 4)))].map(year => {
    const months = keys.filter(k => k.startsWith(year));
    return { year, ids: [year, ...months] };
  });
}

export type EchoPage = 'cover' | 'time' | 'clock' | 'song' | 'artist' | 'repeat' | 'first' |
  'companion' | 'months' | 'compare' | 'ranking' | 'back';

export function buildEdition(id: string, data: EchoMonths, current: string) {
  const annual = id.length === 4;
  const period = collectPeriodTracks(annual ? id + '-01' : id, annual ? 'year' : 'month', data, {});
  const { ranking, months, artist } = period;
  const summary = periodSummary(months, data);
  const included = months.filter(k => data[k] && k <= current);
  const byKey = new Map(ranking.map(t => [t.key, t]));
  const favorites: { month: string; track?: SongPlayStat }[] = [];
  const frequency = new Map<string, number>();
  let first: EchoMonth['first'], repeat: EchoMonth['repeat'];
  for (const month of included) {
    const record = data[month];
    if (record.first && (!first || record.first.at < first.at)) first = record.first;
    if (record.repeat && record.repeat.count > (repeat?.count || 1)) repeat = record.repeat;
    let track: SongPlayStat | undefined;
    for (const song of Object.values(record.songs)) {
      if (!track || song.count > track.count || (song.count === track.count && song.lastPlayedAt > track.lastPlayedAt)) track = song;
      frequency.set(song.key, (frequency.get(song.key) || 0) + 1);
    }
    favorites.push({ month, track });
  }
  const companion = ranking.reduce((best, track) => {
    const count = frequency.get(track.key) || 0;
    return count > best.count ? { track, count } : best;
  }, { count: 1, track: undefined as SongPlayStat | undefined });
  const companionMonths = months.map(key => Boolean(companion.track && data[key]?.songs[companion.track.key]));
  const comparison = annual ? compareReplayYears(months, data, current) : null;
  const artistSongs = artist ? ranking.filter(t => t.artist.split(/[/、&,，]/)[0]?.trim() === artist[0]).slice(0, 4) : [];
  const activity = annual ? summary.trend.map(t => t.seconds || data[t.month]?.plays || 0) : monthActivity(id, data[id]);
  const pages: EchoPage[] = ['cover', 'time'];
  if (summary.peakHour && summary.days > 1) pages.push('clock');
  if (ranking.length) pages.push('song');
  if (artist && artistSongs.length && ranking.length > 1) pages.push('artist');
  if (repeat && byKey.has(repeat.key)) pages.push('repeat');
  if (first && byKey.has(first.key) && ranking.length > 1) pages.push('first');
  if (annual && companion.track) pages.push('companion');
  if (annual && included.length > 1) pages.push('months');
  if (comparison) pages.push('compare');
  if (ranking.length > 1) pages.push('ranking');
  pages.push('back');
  return { id, annual, summary, activity, favorites, comparison, ranking, artist, artistSongs, companion, companionMonths,
    first: first && { track: byKey.get(first.key)!, at: first.at },
    repeat: repeat && { track: byKey.get(repeat.key)!, count: repeat.count }, pages };
}
export type EchoEdition = ReturnType<typeof buildEdition>;
