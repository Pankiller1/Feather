import { toRaw } from 'vue';
import { coverImage } from '@/desktop/echo/art';
import { buildEdition, captureMonth, monthActivity, shelfGroups, type EchoMonths } from '@/desktop/echo/report';
import type { useStatsStore } from '@/stores/stats';
import { isMonthKey } from '@/utils/monthlyReport';
import { periodSummary } from '@/utils/replayPeriod';

type PhoneHistory = Pick<ReturnType<typeof useStatsStore>, 'ownMonthly' | 'ownSongs' | 'listenedTracks'>;

// Don't use monthly or replayTracks here. Both can contain other devices' plays.
export function phoneEchoShelf(history: PhoneHistory, current: string, sealed: EchoMonths, sample?: EchoMonths) {
  const months: EchoMonths = sample ? {} : { ...sealed };
  for (const [id, bucket] of Object.entries(sample ?? toRaw(history.ownMonthly))) {
    if (!months[id] && isMonthKey(id) && id <= current && (bucket.plays || bucket.seconds)) months[id] = bucket;
  }
  const groups = shelfGroups(months, current);
  const cards = groups.flatMap(({ year, ids }) => {
    // Lead with the latest month, followed by its annual edition.
    const keys = ids.slice(1);
    return [keys[0], year, ...keys.slice(1)].map(id => {
      const annual = id === year;
      const summary = periodSummary(annual ? keys : [id], months);
      const activity = annual ? Array.from({ length:12 }, (_, i) => {
        const month = months[year + '-' + String(i + 1).padStart(2, '0')];
        return month?.seconds || month?.plays || 0;
      }) : monthActivity(id, months[id]);
      return { id, summary, cover:coverImage(id, activity), preview:!sample && current.startsWith(id) };
    });
  });

  function open(id: string) {
    // Only inspect the full track history on opening. Keep this reading stable
    // while Android continues to collect listening time in the background.
    const data = { ...months };
    if (!sample) {
      const refs = toRaw(history.listenedTracks);
      for (const key of Object.keys(data)) {
        if (!sealed[key] && key.startsWith(id)) data[key] = captureMonth(key, data[key], refs, toRaw(history.ownSongs));
      }
    }
    return buildEdition(id, data, current);
  }
  return { groups, cards, open };
}
