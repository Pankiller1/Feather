import { listeningKey, type ListenedTrack } from '@/utils/listeningHistory';
import { isMonthKey, normalizeMonthlyBucket, type MonthlyListeningBucket } from '@/utils/monthlyReport';
import { collectPeriodTracks, periodSummary, compareReplayYears } from '@/utils/replayPeriod';
import type { SongPlayStat } from '@/stores/stats';

export interface EchoMonth extends MonthlyListeningBucket {
  first?: { key: string; at: number };
  repeat?: { key: string; count: number };
  albums?: Record<string,string>;
  returns?: { key: string; first: number; last: number }[];
  reunion?: { key: string; gap: number; returned: number };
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
  const length = daysIn(key);
  for (const { key: track } of ranking) {
    const entry = refs[track];
    const album = entry?.song.album?.trim();
    if (album) (month.albums ??= {})[track] = album;
    const visit = entry?.highlights?.[key];
    if (!visit) continue;
    if (visit.first <= 7 && visit.last > length-7) {
      (month.returns ??= []).push({ key:track, first:visit.first, last:visit.last });
    }
    if (visit.gap && visit.returned && visit.gap > (month.reunion?.gap || 0)) {
      month.reunion = { key:track, gap:visit.gap, returned:visit.returned };
    }
  }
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
    if (value.albums) m.albums = Object.fromEntries(Object.entries(value.albums).filter(([k,a]) =>
      m.songs[k] && typeof a === 'string' && a.trim()));
    if (Array.isArray(value.returns)) m.returns = value.returns.filter(r => r && m.songs[r.key]
      && r.first >= 1 && r.first <= 7 && r.last > daysIn(key)-7 && r.last <= daysIn(key));
    const r = value.reunion;
    if (r && m.songs[r.key] && r.gap >= 7 && r.returned >= 1 && r.returned <= daysIn(key)) m.reunion = r;
    months[key] = m;
  }
  return months;
}

function daysIn(key: string) {
  return new Date(+key.slice(0, 4), +key.slice(-2), 0).getDate();
}

export function calendarFor(key: string, month: EchoMonth) {
  const offset = (new Date(+key.slice(0,4), +key.slice(-2)-1, 1).getDay()+6)%7;
  let longest = 0, run = 0, end = 0;
  const days = Array.from({ length: daysIn(key) }, (_, i) => {
    const date = key + '-' + String(i + 1).padStart(2, '0');
    const { seconds, plays } = month.days[date] ?? { seconds:0, plays:0 };
    const heard = seconds > 0 || plays > 0;
    run = heard ? run + 1 : 0;
    if (run > longest) { longest = run; end = i+1; }
    return { date, day:i+1, seconds, plays, heard };
  });
  const peak = days.reduce((best,d) => d.seconds > best.seconds ? d : best);
  return { offset, days, count:days.filter(d=>d.heard).length, peak:peak.seconds ? peak : undefined,
    streak:{ count:longest, start:end-longest+1, end } };
}

export function monthActivity(key: string, month: EchoMonth) {
  return calendarFor(key,month).days.map(d=>d.seconds || d.plays);
}

export function shelfGroups(data: EchoMonths, current: string) {
  const keys = Object.keys(data).filter(key => isMonthKey(key) && key <= current).sort().reverse();
  return [...new Set(keys.map(k => k.slice(0, 4)))].map(year => {
    const months = keys.filter(k => k.startsWith(year));
    return { year, ids: [year, ...months] };
  });
}

export type EchoPage = 'cover' | 'time' | 'clock' | 'song' | 'artist' | 'repeat' | 'first' |
  'calendar' | 'streak' | 'album' | 'returns' | 'reunion' | 'companion' | 'months' | 'compare' | 'ranking' | 'back';

export function buildEdition(id: string, data: EchoMonths, current: string, refs: Record<string,ListenedTrack> = {}) {
  const annual = id.length === 4;
  const calendar = annual ? undefined : calendarFor(id,data[id]);
  const period = collectPeriodTracks(annual ? id + '-01' : id, annual ? 'year' : 'month', data, {});
  const { ranking, months, artist } = period;
  const summary = periodSummary(months, data);
  const included = months.filter(k => data[k] && k <= current);
  const byKey = new Map(ranking.map(t => [t.key, t]));
  const favorites: { month: string; track?: SongPlayStat }[] = [];
  const frequency = new Map<string, number>();
  const hours = Array<number>(24).fill(0);
  const albums = new Map<string,{ title:string; plays:number; tracks:SongPlayStat[] }>();
  let reunion: { track: SongPlayStat; gap:number; month:string; day:number } | undefined;
  let first: EchoMonth['first'], repeat: EchoMonth['repeat'];
  for (const month of included) {
    const record = data[month];
    record.hours.forEach((v,i)=>{ hours[i]+=v.seconds; });
    const event = record.reunion;
    if (event && event.gap > (reunion?.gap || 0) && byKey.has(event.key)) {
      reunion = { track:byKey.get(event.key)!, gap:event.gap, month, day:event.returned };
    }
    if (record.first && (!first || record.first.at < first.at)) first = record.first;
    if (record.repeat && record.repeat.count > (repeat?.count || 1)) repeat = record.repeat;
    let track: SongPlayStat | undefined;
    for (const song of Object.values(record.songs)) {
      if (!track || song.count > track.count || (song.count === track.count && song.lastPlayedAt > track.lastPlayedAt)) track = song;
      frequency.set(song.key, (frequency.get(song.key) || 0) + 1);
      const title = record.albums?.[song.key] || refs[song.key]?.song.album?.trim();
      if (title && !/^(未知专辑|unknown album)$/i.test(title)) {
        const key = JSON.stringify([title, song.artist]);
        const item = albums.get(key) || {title, plays:0, tracks:[]};
        item.plays += song.count;
        if (!item.tracks.some(t=>t.key===song.key)) item.tracks.push(byKey.get(song.key)!);
        albums.set(key,item);
      }
    }
    favorites.push({ month, track });
  }
  const companion = ranking.reduce((best, track) => {
    const count = frequency.get(track.key) || 0;
    return count > best.count ? { track, count } : best;
  }, { count: 1, track: undefined as SongPlayStat | undefined });
  const companionMonths = months.map(key => Boolean(companion.track && data[key]?.songs[companion.track.key]));
  const comparison = annual ? compareReplayYears(months, data, current) : null;
  const album = [...albums.values()].filter(a=>a.tracks.length>1).sort((a,b)=>b.plays-a.plays)[0];
  const returns = annual ? [] : (data[id].returns || []).filter(r=>byKey.has(r.key))
    .map(r=>({ ...r, track:byKey.get(r.key)! }));
  const artistSongs = artist ? ranking.filter(t => t.artist.split(/[/、&,，]/)[0]?.trim() === artist[0]).slice(0, 4) : [];
  const activity = annual ? summary.trend.map(t => t.seconds || data[t.month]?.plays || 0) : monthActivity(id, data[id]);
  const pages: EchoPage[] = ['cover', 'time'];
  if (calendar) pages.push('calendar');
  if (ranking.length) pages.push('song');
  if (summary.peakHour && summary.days > 1) pages.push('clock');
  if (first && byKey.has(first.key) && ranking.length > 1) pages.push('first');
  if (calendar && calendar.streak.count >= 3) pages.push('streak');
  if (artist && artistSongs.length && ranking.length > 1) pages.push('artist');
  if (repeat && repeat.key!==ranking[0]?.key && byKey.has(repeat.key)) pages.push('repeat');
  if (returns.length) pages.push('returns');
  if (album) pages.push('album');
  if (reunion) pages.push('reunion');
  if (annual && companion.track) pages.push('companion');
  if (annual && included.length > 1) pages.push('months');
  if (comparison) pages.push('compare');
  if (ranking.length > 1) pages.push('ranking');
  pages.push('back');
  return { id, annual, summary, calendar, hours, album, returns, reunion, activity, favorites, comparison, ranking, artist, artistSongs, companion, companionMonths,
    first: first && { track: byKey.get(first.key)!, at: first.at },
    repeat: repeat && { track: byKey.get(repeat.key)!, count: repeat.count }, pages };
}
export type EchoEdition = ReturnType<typeof buildEdition>;
