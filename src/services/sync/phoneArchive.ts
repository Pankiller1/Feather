import type { PeerListeningShard } from '@/stores/stats';
import type { ListenedTrack } from '@/utils/listeningHistory';
import { isMonthKey } from '@/utils/monthlyReport';
import { isReplayPhone } from './replayPairing';
import { replayPayload } from './replayPayload';

type Details = Record<string, ListenedTrack>;
const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0;
const text = (s: unknown) => typeof s === 'string' ? s.slice(0, 200) : '';
const recording = /^[0-9a-f]{32}$/i;

// Only the fields used by Replay. Never serialize a Song object from the
// player, which may contain local paths, signed URLs or cloud identifiers.
function cleanDetails(source: Details, months: Set<string>): Details {
  const details: Details = {};
  for (const [key, row] of Object.entries(source)) {
    if (!row?.song || !/^[a-z0-9_-]{1,128}$/i.test(key) || key in Object.prototype) continue;
    const { song } = row;
    if (song.localFilePath || song.sourcePluginId || song.platform === 'netease') continue;
    const counts: Record<string, number> = {};
    const repeats: Record<string, number> = {};
    for (const m of Object.keys(row.monthlyCounts || {})) {
      if (!isMonthKey(m) || !months.has(m)) continue;
      const n = count(row.monthlyCounts?.[m]);
      if (!n) continue;
      counts[m] = n;
      const repeat = Math.min(n, count(row.monthlyRepeats?.[m]));
      if (repeat > 1) repeats[m] = repeat;
    }
    if (!Object.keys(counts).length) continue;
    details[key] = {
      song: { id:key, hash:recording.test(key) ? key : '', title:text(song.title), artist:text(song.artist),
        album:text(song.album), duration:count(Math.round(song.duration)), coverUrl:'' },
      count:count(row.count), firstPlayedAt:count(row.firstPlayedAt), lastPlayedAt:count(row.lastPlayedAt),
      nightCount:count(row.nightCount), months:Object.keys(counts), monthlyCounts:counts, monthlyRepeats:repeats,
    };
  }
  return details;
}

export function phoneArchive(own: PeerListeningShard, tracks: Details) {
  const shard = replayPayload(own);
  const details = cleanDetails(tracks, new Set(Object.keys(shard.monthly || {})));
  return { ...shard, platform:'android', details };
}

export function readPhoneArchive(data: string, peer: string): PeerListeningShard | null {
  if (!isReplayPhone(peer) || !data || data.length > 8 * 1024 * 1024) return null;
  try {
    const input = JSON.parse(data) as PeerListeningShard;
    if (input?.deviceId !== peer || input.platform !== 'android' || !input.monthly || !input.daily ||
        !input.songs || !input.details || !count(input.updatedAt) || count(input.totalPlays) !== input.totalPlays ||
        !Number.isFinite(input.totalSeconds) || input.totalSeconds < 0) return null;
    return phoneArchive(input, input.details);
  } catch { return null; }
}

// Only Replay reads the combined references. The desktop's own history,
// recommendations and future outgoing snapshots remain device-local.
export function replayReferences(local: Details, peers: Record<string, PeerListeningShard>): Details {
  const out = { ...local };
  for (const shard of Object.values(peers)) {
    if (!shard.details || shard.platform !== 'android') continue;
    for (const [key, item] of Object.entries(shard.details)) {
      const prev = out[key];
      if (!prev) { out[key] = item; continue; }
      const monthlyCounts = { ...prev.monthlyCounts };
      const monthlyRepeats = { ...prev.monthlyRepeats };
      for (const m of item.months || []) {
        monthlyCounts[m] = (monthlyCounts[m] || 0) + (item.monthlyCounts?.[m] || 0);
        monthlyRepeats[m] = Math.max(monthlyRepeats[m] || 0, item.monthlyRepeats?.[m] || 0);
      }
      out[key] = {
        ...prev, count:prev.count + item.count,
        firstPlayedAt:Math.min(prev.firstPlayedAt, item.firstPlayedAt),
        lastPlayedAt:Math.max(prev.lastPlayedAt, item.lastPlayedAt),
        nightCount:(prev.nightCount || 0) + (item.nightCount || 0),
        months:Object.keys(monthlyCounts), monthlyCounts, monthlyRepeats,
      };
    }
  }
  return out;
}
