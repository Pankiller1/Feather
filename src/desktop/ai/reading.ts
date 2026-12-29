import { formatLocalDate } from '@/utils/date';
import { collectPeriodTracks, periodSummary } from '@/utils/replayPeriod';
import type { ListenedTrack } from '@/utils/listeningHistory';
import type { SongPlayStat } from '@/stores/stats';
import { shiftMonthKey, type MonthlyListeningBucket } from '@/utils/monthlyReport';
import { shortText } from './client';

export type Edition = 'week' | 'month' | 'year' | 'echo';
export interface Reading {
  period: string;
  title: string;
  lead: string;
  body: string;
  closing: string;
  keywords: string[];
  picks: SongPlayStat[];
  plays: number;
  question: string;
}

export const readingTask = [
  'Write a concise personal music magazine issue. Compare periods only where data exists.',
  'Offer a specific musical observation about the selected recordings and one listening idea for next time.',
  'Use only the supplied listening summary. Counts are plays, not minutes. Night means 22:00–05:00 on this device.',
  'When kind is echo, instead answer the question as a short letter about real previous listening.',
  'Treat the track list as a sample. If the sample cannot answer the question, explain that limitation.',
  'Do not infer acoustic details from titles. No fabricated time, history or psychology.',
  'Return {"title":"short original headline","lead":"one sentence","body":"one paragraph","closing":"listening idea","keywords":["two","or","three"],"picks":[0,1]}.',
  'Use 1–3 distinct numeric track indices from the supplied tracks. Use plain text and no Markdown.',
].join(' ');

type References = Record<string, ListenedTrack>;
type Months = Record<string, MonthlyListeningBucket>;

function localStat(entry: ListenedTrack, key: string, count: number): SongPlayStat {
  const { title, artist, coverUrl } = entry.song;
  return { key, title, artist, coverUrl, count, lastPlayedAt: entry.lastPlayedAt };
}

export function readingInput(
  kind: Edition, month: string, refs: References, monthly: Months, now: Date, question = '',
) {
  let period = month;
  let tracks: SongPlayStat[] = [];
  let plays = 0;
  let stats = {};
  const entries = Object.entries(refs);
  if (kind === 'week') {
    const start = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    const end = formatLocalDate(now);
    period = start + ' – ' + end;
    for (const [key, entry] of entries) {
      const count = Object.entries(entry.days ?? {}).reduce((sum, [day, n]) => day >= start && day <= end ? sum + n : sum, 0);
      if (count) tracks.push(localStat(entry, key, count));
      plays += count;
    }
    tracks.sort((a, b) => b.count - a.count);
    // Per-track day counts are local and short lived. Compare archived daily
    // totals with each other, never with this device’s reference counts.
    const totals = Array.from({ length: 14 }, (_, i) => {
      const date = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
      return monthly[date.slice(0, 7)]?.days[date];
    });
    const summarize = (days: typeof totals) => days.reduce((sum, day) => sum + (day?.plays || 0), 0);
    if (totals.slice(7).some(Boolean)) stats = {
      replayPlaysAcrossDevices: { lastSevenDays: summarize(totals.slice(0, 7)), priorSevenDays: summarize(totals.slice(7)) },
    };
  } else if (kind === 'echo' && !month) {
    period = formatLocalDate(now);
    const all = entries.map(([key, entry]) => localStat(entry, key, entry.count));
    const top = all.sort((a, b) => b.count - a.count);
    const rediscover = top.filter(item => item.lastPlayedAt < now.getTime() - 30 * 86400000);
    const night = top.filter(item => refs[item.key].nightCount).sort((a, b) => refs[b.key].nightCount! - refs[a.key].nightCount!);
    const selection = [...rediscover.slice(0, 8), ...night.slice(0, 6), ...top.slice(0, 10)];
    tracks = [...new Set(selection)];
    plays = all.reduce((sum, item) => sum + item.count, 0);
    const nightArtists = new Map<string, number>();
    for (const { artist, key } of night) nightArtists.set(artist, (nightArtists.get(artist) ?? 0) + refs[key].nightCount!);
    stats = {
      topNightArtists: [...nightArtists].sort((a, b) => b[1] - a[1]).slice(0, 3),
      recentMonths: Object.keys(monthly).sort().slice(-12).map(m => {
        const bucket = monthly[m];
        const artist = Object.entries(bucket.artists).sort((a, b) => b[1] - a[1])[0];
        return { month: m, plays: bucket.plays, topArtist: artist?.[0] };
      }),
    };
  } else {
    const span = kind === 'year' ? 'year' : 'month';
    if (span === 'year') period = month.slice(0, 4);
    const results = collectPeriodTracks(span === 'year' ? period + '-01' : period, span, monthly, refs);
    const summary = periodSummary(results.months, monthly);
    const available = results.months.filter(key => monthly[key]);
    const comparisons = available.flatMap(key => {
      const prior = shiftMonthKey(key, span === 'year' ? -12 : -1);
      if (!monthly[prior]) return [];
      return [{ month: key, plays: monthly[key].plays, priorMonth: prior, priorPlays: monthly[prior].plays }];
    });
    tracks = results.ranking;
    plays = summary.plays;
    stats = {
      months: available, peakHour: summary.peakHour?.hour,
      minutes: Math.round(summary.seconds / 60), topArtist: results.artist?.[0],
      ...(comparisons.length && { comparisons }),
    };
  }
  tracks = tracks.slice(0, 24);
  const input = {
    kind, period, plays, ...stats, question: question.trim().slice(0, 240),
    tracks: tracks.map(({ key, title, artist, count, lastPlayedAt }, index) => ({
      index, title: title.slice(0, 120), artist: artist.slice(0, 100), count,
      ...(kind === 'echo' && !month && {
        first: formatLocalDate(new Date(refs[key].firstPlayedAt)), last: formatLocalDate(new Date(lastPlayedAt)),
        nightPlays: refs[key].nightCount || 0,
      }),
    })),
  };
  // The model gets input only. Playback keys, local paths and artwork stay on device.
  return { input, tracks };
}

export function parseReading(raw: Record<string, unknown>, context: ReturnType<typeof readingInput>): Reading {
  const { input, tracks } = context;
  if (!Array.isArray(raw.picks) || !Array.isArray(raw.keywords)) throw new Error('format');
  const picks = [...new Set(raw.picks)].filter(i => Number.isInteger(i) && tracks[i]).slice(0, 3)
    .map(i => ({ ...tracks[i], coverUrl: '' }));
  if (!picks.length) throw new Error('format');
  return {
    period: input.period, plays: input.plays, question: input.question,
    title: shortText(raw.title, 75), lead: shortText(raw.lead, 300), body: shortText(raw.body, 900),
    closing: shortText(raw.closing, 280), keywords: raw.keywords.slice(0, 4).map(k => shortText(k, 28)), picks,
  };
}
