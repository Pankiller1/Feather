import type { MusicPlatform } from '@/services/providers/context';
import { defineStore } from 'pinia';
import { computed, ref, toRaw } from 'vue';
import type { Song } from '@/types/music';
import { echoPlayer } from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import { replayReferences } from '@/services/sync/phoneArchive';
import { formatLocalDate } from '@/utils/date';
import { addListenedTrack, listeningKey, type ListenedTrack } from '@/utils/listeningHistory';
import {
  MONTHLY_HISTORY_MONTHS,
  MONTHLY_TOP_ARTISTS,
  MONTHLY_TOP_SONGS,
  aggregateMonthlyMaps,
  backfillMonthlyFromLegacy,
  createEmptyMonthlyBucket,
  mergeMonthlyMapMax,
  pruneMonthlyBuckets,
  trimMonthlyForSync,
  type MonthlyListeningBucket,
} from '@/utils/monthlyReport';

export type { MonthlyListeningBucket } from '@/utils/monthlyReport';

const STATS_KEY_V1 = 'stats.listening.v1';
const STATS_KEY_V2 = 'stats.listening.v2';
const TRACKS_KEY = 'stats.references.v1';
// Keep both the current and previous calendar year on this device. The sync
// protocol still exports its original, smaller window.
const LOCAL_REPLAY_MONTHS = 24;

export interface SongPlayStat {
  key: string;
  title: string;
  artist: string;
  coverUrl: string;
  count: number;
  lastPlayedAt: number;
}

export interface StatBucket {
  seconds: number;
  plays: number;
}

export interface OwnListeningStatsBucket {
  totalSeconds: number;
  totalPlays: number;
  daily: Record<string, StatBucket>;
  monthly?: Record<string, MonthlyListeningBucket>;
  songs: Record<string, SongPlayStat>;
  artists: Record<string, number>;
}

export interface PeerListeningShard {
  deviceId: string;
  details?: Record<string, ListenedTrack>;
  platform?: string;
  totalSeconds: number;
  totalPlays: number;
  daily: Record<string, StatBucket>;
  monthly?: Record<string, MonthlyListeningBucket>;
  songs: Record<string, SongPlayStat>;
  updatedAt: number;
}

export interface PersistedListeningStatsV2 {
  version: 2;
  listeningCursor?: number;
  todayDate: string;
  todaySeconds: number;
  todayPlays: number;
  totalSeconds: number;
  totalPlays: number;
  daily: Record<string, StatBucket>;
  monthly?: Record<string, MonthlyListeningBucket>;
  hourlyDate: string;
  hourly: StatBucket[];
  songs: Record<string, SongPlayStat>;
  artists: Record<string, number>;
  own?: OwnListeningStatsBucket;
  peerShards?: Record<string, PeerListeningShard>;
}

export interface DayChartPoint {
  dateKey: string;
  shortLabel: string;
  fullLabel: string;
  minutes: number;
  seconds: number;
  plays: number;
  isToday: boolean;
}

export interface Last7DaysSeries {
  days: DayChartPoint[];
  totalMinutes: number;
  totalPlays: number;
  avgMinutes: number;
  maxMinutes: number;
}

export interface HourChartPoint {
  hour: number;
  label: string;
  minutes: number;
  seconds: number;
  plays: number;
}

export interface Today24HourSeries {
  hours: HourChartPoint[];
  totalMinutes: number;
  totalPlays: number;
  maxMinutes: number;
  peakHour: number;
}

const WEEKDAY_LABELS: Record<'zh-CN' | 'zh-TW' | 'en', string[]> = {
  'zh-CN': ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
  'zh-TW': ['週日', '週一', '週二', '週三', '週四', '週五', '週六'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};

const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function createEmptyHourlyBuckets(): StatBucket[] {
  return Array.from({ length: 24 }, () => ({ seconds: 0, plays: 0 }));
}

function normalizeHourly(raw: unknown): StatBucket[] {
  const out = createEmptyHourlyBuckets();
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < 24; i += 1) {
    const item = raw[i] as Partial<StatBucket> | undefined;
    if (item && typeof item === 'object') {
      out[i] = {
        seconds: Math.max(0, Number(item.seconds) || 0),
        plays: Math.max(0, Number(item.plays) || 0),
      };
    }
  }
  return out;
}

function pruneDailyBuckets(daily: Record<string, StatBucket>, maxDays = 35): Record<string, StatBucket> {
  const keys = Object.keys(daily).sort();
  if (keys.length <= maxDays) return daily;
  const kept: Record<string, StatBucket> = {};
  for (const k of keys.slice(-maxDays)) {
    kept[k] = daily[k];
  }
  return kept;
}

/**
 * Pure builder for the iOS Screen Time style 7-day bar chart.
 * Always produces 7 consecutive calendar days ending at `referenceDate`.
 */
export function buildLast7DaysSeries(
  daily: Record<string, StatBucket>,
  referenceDate: Date = new Date(),
  locale: 'zh-CN' | 'zh-TW' | 'en' = 'zh-CN',
): Last7DaysSeries {
  const days: DayChartPoint[] = [];
  const base = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const weekdays = WEEKDAY_LABELS[locale] || WEEKDAY_LABELS['zh-CN'];
  const todayWord = locale === 'en' ? 'Today' : '今日';
  let totalSec = 0;
  let totalPlays = 0;
  let maxMin = 0;

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(base);
    d.setDate(base.getDate() - offset);
    const dateKey = formatLocalDate(d);
    const bucket = daily[dateKey] || { seconds: 0, plays: 0 };
    const seconds = Math.max(0, Number(bucket.seconds) || 0);
    const plays = Math.max(0, Number(bucket.plays) || 0);
    const minutes = Math.round(seconds / 60);
    totalSec += seconds;
    totalPlays += plays;
    if (minutes > maxMin) maxMin = minutes;

    const fullLabel =
      locale === 'en'
        ? `${MONTH_SHORT_EN[d.getMonth()]} ${d.getDate()} · ${weekdays[d.getDay()]}`
        : `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;

    days.push({
      dateKey,
      shortLabel: offset === 0 ? todayWord : weekdays[d.getDay()],
      fullLabel,
      minutes,
      seconds,
      plays,
      isToday: offset === 0,
    });
  }

  const totalMinutes = Math.round(totalSec / 60);
  const avgMinutes = Math.round(totalSec / 60 / 7);
  return {
    days,
    totalMinutes,
    totalPlays,
    avgMinutes,
    maxMinutes: Math.max(maxMin, avgMinutes, 10),
  };
}

/**
 * Pure builder for the iOS Screen Time style 24-hour activity chart.
 */
export function build24HourSeries(hourly: StatBucket[]): Today24HourSeries {
  const normalized = normalizeHourly(hourly);
  let totalSec = 0;
  let totalPlays = 0;
  let maxMin = 0;
  let peakHour = -1;
  let peakSec = 0;

  const hours: HourChartPoint[] = normalized.map((bucket, h) => {
    const minutes = Math.round(bucket.seconds / 60);
    totalSec += bucket.seconds;
    totalPlays += bucket.plays;
    if (minutes > maxMin) maxMin = minutes;
    if (bucket.seconds > peakSec) {
      peakSec = bucket.seconds;
      peakHour = h;
    }
    return {
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      minutes,
      seconds: bucket.seconds,
      plays: bucket.plays,
    };
  });

  return {
    hours,
    totalMinutes: Math.round(totalSec / 60),
    totalPlays,
    maxMinutes: Math.max(maxMin, 10),
    peakHour,
  };
}

export const useStatsStore = defineStore('stats', () => {
  const todayDate = ref(formatLocalDate());
  const todaySeconds = ref(0);
  const todayPlays = ref(0);
  const totalSeconds = ref(0);
  const totalPlays = ref(0);
  const daily = ref<Record<string, StatBucket>>({});
  const monthly = ref<Record<string, MonthlyListeningBucket>>({});
  const hourlyDate = ref(formatLocalDate());
  const hourly = ref<StatBucket[]>(createEmptyHourlyBuckets());
  const songs = ref<Record<string, SongPlayStat>>({});
  // Keep playable references out of shared shards and portable statistics exports.
  const listenedTracks = ref<Record<string, ListenedTrack>>({});
  let previousPlay = { key: '', day: '', consecutive: 0 };
  const artists = ref<Record<string, number>>({});

  // Lossless per-device CRDT state: `own*` records ONLY this device's listening,
  // while `peerShards[deviceId]` stores each remote device's shard so Phone + PC
  // ALWAYS sum losslessly with ZERO double-counting across repeated LAN/WebDAV syncs!
  const ownTotalSeconds = ref(0);
  const ownTotalPlays = ref(0);
  const ownDaily = ref<Record<string, StatBucket>>({});
  const ownMonthly = ref<Record<string, MonthlyListeningBucket>>({});
  const ownSongs = ref<Record<string, SongPlayStat>>({});
  const ownArtists = ref<Record<string, number>>({});
  const peerShards = ref<Record<string, PeerListeningShard>>({});
  const replayTracks = computed(() => replayReferences(listenedTracks.value, peerShards.value));

  let listeningCursor = 0;
  let acknowledgedCursor = 0;
  const archiveScope = ref('');
  // The first desktop account uses the legacy empty scope. Keep the actual owner
  // alongside the loaded tracks so consumers can wait through account changes.
  const tracksAccountId = ref<string | undefined>();
  const storageKey = computed(() => STATS_KEY_V2 + archiveScope.value);
  let loaded = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  function bumpMonthlyDeltaMap(
    map: Record<string, MonthlyListeningBucket>,
    monthKey: string,
    dateKey: string,
    hour: number,
    deltaSec: number,
  ): Record<string, MonthlyListeningBucket> {
    const prev = map[monthKey] || createEmptyMonthlyBucket();
    const prevDay = prev.days[dateKey] || { seconds: 0, plays: 0 };
    const nextHours = prev.hours.slice();
    const prevHour = nextHours[hour] || { seconds: 0, plays: 0 };
    nextHours[hour] = { seconds: prevHour.seconds + deltaSec, plays: prevHour.plays };
    return {
      ...map,
      [monthKey]: {
        ...prev,
        seconds: prev.seconds + deltaSec,
        days: {
          ...prev.days,
          [dateKey]: { seconds: prevDay.seconds + deltaSec, plays: prevDay.plays },
        },
        hours: nextHours,
      },
    };
  }

  function bumpMonthlyPlayMap(
    map: Record<string, MonthlyListeningBucket>,
    monthKey: string,
    dateKey: string,
    hour: number,
    song: Song,
    key: string,
  ): Record<string, MonthlyListeningBucket> {
    const prev = map[monthKey] || createEmptyMonthlyBucket();
    const prevDay = prev.days[dateKey] || { seconds: 0, plays: 0 };
    const nextHours = prev.hours.slice();
    const prevHour = nextHours[hour] || { seconds: 0, plays: 0 };
    nextHours[hour] = { seconds: prevHour.seconds, plays: prevHour.plays + 1 };
    const prevSong = prev.songs[key];
    const nextSongs = {
      ...prev.songs,
      [key]: {
        key,
        title: song.title,
        artist: song.artist,
        // Monthly archives stay compact; report UI enriches covers from the all-time map.
        coverUrl: prevSong?.coverUrl || '',
        count: (prevSong?.count || 0) + 1,
        lastPlayedAt: Date.now(),
      },
    };
    const primaryArtist = String(song.artist || '').split(/[/、&,，]/)[0]?.trim();
    const nextArtists = { ...prev.artists };
    if (primaryArtist && primaryArtist !== '未知歌手') {
      nextArtists[primaryArtist] = (nextArtists[primaryArtist] || 0) + 1;
    }
    return {
      ...map,
      [monthKey]: {
        ...prev,
        plays: prev.plays + 1,
        days: {
          ...prev.days,
          [dateKey]: { seconds: prevDay.seconds, plays: prevDay.plays + 1 },
        },
        hours: nextHours,
        songs: nextSongs,
        artists: nextArtists,
      },
    };
  }

  function sanitizePeerShards(rawPeers: unknown): Record<string, PeerListeningShard> {
    if (!rawPeers || typeof rawPeers !== 'object') return {};
    const out: Record<string, PeerListeningShard> = {};
    for (const [id, rawShard] of Object.entries(rawPeers as Record<string, unknown>)) {
      if (!rawShard || typeof rawShard !== 'object') continue;
      const shard = { ...(rawShard as PeerListeningShard) };
      if (shard.monthly && typeof shard.monthly === 'object') {
        shard.monthly = pruneMonthlyBuckets(shard.monthly, {
          maxMonths: MONTHLY_HISTORY_MONTHS,
          maxSongs: MONTHLY_TOP_SONGS,
          maxArtists: MONTHLY_TOP_ARTISTS,
          stripSongCovers: true,
        });
      }
      out[id] = shard;
    }
    return out;
  }

  function recomputeAggregatedFromShards(options: { recomputeMonthly?: boolean } = {}) {
    const today = formatLocalDate();
    let sumTotalSec = Math.max(0, Number(ownTotalSeconds.value) || 0);
    let sumTotalPlays = Math.max(0, Number(ownTotalPlays.value) || 0);
    const mergedDaily: Record<string, StatBucket> = {};
    for (const [day, b] of Object.entries(ownDaily.value || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      mergedDaily[day] = {
        seconds: Math.max(0, Number(b?.seconds) || 0),
        plays: Math.max(0, Number(b?.plays) || 0),
      };
    }
    const mergedSongs: Record<string, SongPlayStat> = {};
    for (const [k, s] of Object.entries(ownSongs.value || {})) {
      mergedSongs[k] = { ...s };
    }
    const mergedArtists: Record<string, number> = { ...(ownArtists.value || {}) };

    for (const shard of Object.values(peerShards.value || {})) {
      if (!shard || typeof shard !== 'object') continue;
      sumTotalSec += Math.max(0, Number(shard.totalSeconds) || 0);
      sumTotalPlays += Math.max(0, Number(shard.totalPlays) || 0);
      for (const [day, b] of Object.entries(shard.daily || {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !b) continue;
        const prev = mergedDaily[day] || { seconds: 0, plays: 0 };
        mergedDaily[day] = {
          seconds: prev.seconds + Math.max(0, Number(b.seconds) || 0),
          plays: prev.plays + Math.max(0, Number(b.plays) || 0),
        };
      }
      for (const [k, item] of Object.entries(shard.songs || {})) {
        if (!item) continue;
        const addCount = Math.max(0, Number(item.count) || 0);
        const prev = mergedSongs[k];
        if (prev) {
          mergedSongs[k] = {
            ...prev,
            coverUrl: prev.coverUrl || item.coverUrl || '',
            count: prev.count + addCount,
            lastPlayedAt: Math.max(prev.lastPlayedAt || 0, Number(item.lastPlayedAt) || 0),
          };
        } else {
          mergedSongs[k] = {
            key: k,
            title: item.title,
            artist: item.artist,
            coverUrl: item.coverUrl || '',
            count: addCount,
            lastPlayedAt: Number(item.lastPlayedAt) || 0,
          };
        }
        const primaryArtist = String(item.artist || '').split(/[/、&,，]/)[0]?.trim();
        if (primaryArtist && primaryArtist !== '未知歌手' && addCount > 0) {
          mergedArtists[primaryArtist] = (mergedArtists[primaryArtist] || 0) + addCount;
        }
      }
    }

    daily.value = pruneDailyBuckets(mergedDaily, 35);
    todayDate.value = today;
    todaySeconds.value = daily.value[today]?.seconds ?? 0;
    todayPlays.value = daily.value[today]?.plays ?? 0;
    totalSeconds.value = Math.max(todaySeconds.value, sumTotalSec);
    totalPlays.value = Math.max(todayPlays.value, sumTotalPlays);
    songs.value = mergedSongs;
    artists.value = mergedArtists;

    if (options.recomputeMonthly !== false) {
      const monthlyMaps: unknown[] = [ownMonthly.value];
      for (const shard of Object.values(peerShards.value || {})) {
        if (shard?.monthly && typeof shard.monthly === 'object') {
          monthlyMaps.push(shard.monthly);
        }
      }
      monthly.value = aggregateMonthlyMaps(monthlyMaps, {
        maxMonths: LOCAL_REPLAY_MONTHS,
        maxSongs: MONTHLY_TOP_SONGS,
        maxArtists: MONTHLY_TOP_ARTISTS,
      });
    }
  }

  function ensureTodayFresh() {
    const today = formatLocalDate();
    if (todayDate.value !== today) {
      todayDate.value = today;
      todaySeconds.value = daily.value[today]?.seconds ?? 0;
      todayPlays.value = daily.value[today]?.plays ?? 0;
    }
    if (hourlyDate.value !== today) {
      hourlyDate.value = today;
      hourly.value = createEmptyHourlyBuckets();
    }
  }

  function trimSongMap(map: Record<string, SongPlayStat>, max = 120): Record<string, SongPlayStat> {
    const trimmed: Record<string, SongPlayStat> = {};
    Object.values(map)
      .sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, max)
      .forEach((s) => {
        trimmed[s.key] = s;
      });
    return trimmed;
  }

  function exportOwnShard(deviceId: string, platform: string, format: 'compact' | 'replay' = 'compact'): PeerListeningShard {
    return {
      deviceId,
      platform,
      totalSeconds: Math.max(0, Number(ownTotalSeconds.value) || 0),
      totalPlays: Math.max(0, Number(ownTotalPlays.value) || 0),
      daily: pruneDailyBuckets({ ...ownDaily.value }, 35),
      monthly: format === 'replay'
        ? pruneMonthlyBuckets(ownMonthly.value, { stripSongCovers: true })
        : trimMonthlyForSync(ownMonthly.value),
      songs: trimSongMap(ownSongs.value, 120),
      updatedAt: Date.now(),
    };
  }

  async function mergePeerShards(
    incoming: Record<string, PeerListeningShard>,
    selfDeviceId: string,
  ): Promise<{ mergedDevices: number }> {
    const nextPeers: Record<string, PeerListeningShard> = { ...peerShards.value };
    let mergedDevices = 0;
    for (const [rawId, shard] of Object.entries(incoming || {})) {
      const devId = String(shard?.deviceId || rawId || '').trim();
      if (!devId || devId === selfDeviceId || !shard) continue;
      const prev = nextPeers[devId];
      const nextDaily: Record<string, StatBucket> = { ...(prev?.daily || {}) };
      for (const [day, b] of Object.entries(shard.daily || {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !b) continue;
        const p = nextDaily[day] || { seconds: 0, plays: 0 };
        nextDaily[day] = {
          seconds: Math.max(p.seconds, Math.max(0, Number(b.seconds) || 0)),
          plays: Math.max(p.plays, Math.max(0, Number(b.plays) || 0)),
        };
      }
      const nextSongs: Record<string, SongPlayStat> = { ...(prev?.songs || {}) };
      for (const [k, item] of Object.entries(shard.songs || {})) {
        if (!item) continue;
        const p = nextSongs[k];
        if (!p || item.count >= p.count) {
          nextSongs[k] = {
            key: k,
            title: item.title,
            artist: item.artist,
            coverUrl: item.coverUrl || p?.coverUrl || '',
            count: Math.max(p?.count || 0, Math.max(0, Number(item.count) || 0)),
            lastPlayedAt: Math.max(p?.lastPlayedAt || 0, Number(item.lastPlayedAt) || 0),
          };
        }
      }
      const mergedMonthly = mergeMonthlyMapMax(prev?.monthly || {}, shard.monthly || {}, {
        maxMonths: MONTHLY_HISTORY_MONTHS,
        maxSongs: MONTHLY_TOP_SONGS,
        maxArtists: MONTHLY_TOP_ARTISTS,
        stripSongCovers: true,
      });
      nextPeers[devId] = {
        deviceId: devId,
        details: shard.details && (!prev?.details || shard.updatedAt >= prev.updatedAt)
          ? shard.details : prev?.details,
        platform: shard.platform || prev?.platform || 'unknown',
        totalSeconds: Math.max(prev?.totalSeconds || 0, Math.max(0, Number(shard.totalSeconds) || 0)),
        totalPlays: Math.max(prev?.totalPlays || 0, Math.max(0, Number(shard.totalPlays) || 0)),
        daily: pruneDailyBuckets(nextDaily, 35),
        monthly: mergedMonthly,
        songs: trimSongMap(nextSongs, 120),
        updatedAt: Math.max(prev?.updatedAt || 0, Number(shard.updatedAt) || Date.now()),
      };
      mergedDevices += 1;
    }
    peerShards.value = nextPeers;
    recomputeAggregatedFromShards();
    await echoSystem.kvSetJson(storageKey.value, exportSnapshot());
    return { mergedDevices };
  }

  function exportSnapshot(): PersistedListeningStatsV2 {
    return {
      version: 2,
      ...(listeningCursor && { listeningCursor }),
      todayDate: todayDate.value,
      todaySeconds: todaySeconds.value,
      todayPlays: todayPlays.value,
      totalSeconds: totalSeconds.value,
      totalPlays: totalPlays.value,
      daily: pruneDailyBuckets({ ...daily.value }, 35),
      monthly: pruneMonthlyBuckets(monthly.value, {
        maxMonths: LOCAL_REPLAY_MONTHS,
        maxSongs: MONTHLY_TOP_SONGS,
        maxArtists: MONTHLY_TOP_ARTISTS,
      }),
      hourlyDate: hourlyDate.value,
      hourly: normalizeHourly(hourly.value),
      songs: trimSongMap(songs.value, 120),
      artists: { ...artists.value },
      own: {
        totalSeconds: ownTotalSeconds.value,
        totalPlays: ownTotalPlays.value,
        daily: pruneDailyBuckets({ ...ownDaily.value }, 35),
        monthly: pruneMonthlyBuckets(ownMonthly.value, {
          maxMonths: LOCAL_REPLAY_MONTHS,
          maxSongs: MONTHLY_TOP_SONGS,
          maxArtists: MONTHLY_TOP_ARTISTS,
        }),
        songs: trimSongMap(ownSongs.value, 120),
        artists: { ...ownArtists.value },
      },
      peerShards: { ...peerShards.value },
    };
  }

  function schedulePersist() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void echoSystem.kvSetJson(storageKey.value, exportSnapshot());
    }, 1400);
  }

  async function importSnapshot(raw: Partial<PersistedListeningStatsV2>) {
    const today = formatLocalDate();
    const rawDaily = raw.daily && typeof raw.daily === 'object' ? raw.daily : {};
    const cleanDaily: Record<string, StatBucket> = {};
    for (const [k, v] of Object.entries(rawDaily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      cleanDaily[k] = {
        seconds: Math.max(0, Number(v.seconds) || 0),
        plays: Math.max(0, Number(v.plays) || 0),
      };
    }

    if (raw.todayDate === today && !cleanDaily[today] && ((raw.todaySeconds ?? 0) > 0 || (raw.todayPlays ?? 0) > 0)) {
      cleanDaily[today] = {
        seconds: Math.max(0, Number(raw.todaySeconds) || 0),
        plays: Math.max(0, Number(raw.todayPlays) || 0),
      };
    }

    const cleanOwnSource = raw.own && typeof raw.own === 'object' ? raw.own : null;
    if (cleanOwnSource) {
      const cleanOwnDaily: Record<string, StatBucket> = {};
      for (const [k, v] of Object.entries(cleanOwnSource.daily || {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
        cleanOwnDaily[k] = {
          seconds: Math.max(0, Number(v.seconds) || 0),
          plays: Math.max(0, Number(v.plays) || 0),
        };
      }
      ownDaily.value = pruneDailyBuckets(cleanOwnDaily, 35);
      ownTotalSeconds.value = Math.max(0, Number(cleanOwnSource.totalSeconds) || 0);
      ownTotalPlays.value = Math.max(0, Number(cleanOwnSource.totalPlays) || 0);
      ownSongs.value = cleanOwnSource.songs && typeof cleanOwnSource.songs === 'object' ? { ...cleanOwnSource.songs } : {};
      ownArtists.value = cleanOwnSource.artists && typeof cleanOwnSource.artists === 'object' ? { ...cleanOwnSource.artists } : {};
      if (cleanOwnSource.monthly && typeof cleanOwnSource.monthly === 'object') {
        ownMonthly.value = pruneMonthlyBuckets(cleanOwnSource.monthly, {
          maxMonths: LOCAL_REPLAY_MONTHS,
          maxSongs: MONTHLY_TOP_SONGS,
          maxArtists: MONTHLY_TOP_ARTISTS,
        });
      } else {
        ownMonthly.value = backfillMonthlyFromLegacy(
          cleanOwnDaily,
          ownSongs.value,
          ownArtists.value,
        );
      }
      peerShards.value = sanitizePeerShards(raw.peerShards);
      hourlyDate.value = today;
      hourly.value = raw.hourlyDate === today ? normalizeHourly(raw.hourly) : createEmptyHourlyBuckets();
      recomputeAggregatedFromShards();
    } else {
      // Legacy snapshot without `own`: treat existing local archive cleanly as this device's own shard
      ownDaily.value = pruneDailyBuckets(cleanDaily, 35);
      ownTotalSeconds.value = Math.max(cleanDaily[today]?.seconds ?? 0, Number(raw.totalSeconds) || 0);
      ownTotalPlays.value = Math.max(cleanDaily[today]?.plays ?? 0, Number(raw.totalPlays) || 0);
      ownSongs.value = raw.songs && typeof raw.songs === 'object' ? { ...raw.songs } : {};
      ownArtists.value = raw.artists && typeof raw.artists === 'object' ? { ...raw.artists } : {};
      ownMonthly.value = backfillMonthlyFromLegacy(
        cleanDaily,
        ownSongs.value,
        ownArtists.value,
      );
      peerShards.value = sanitizePeerShards(raw.peerShards);
      hourlyDate.value = today;
      hourly.value = raw.hourlyDate === today ? normalizeHourly(raw.hourly) : createEmptyHourlyBuckets();
      recomputeAggregatedFromShards();
    }
    await echoSystem.kvSetJson(storageKey.value, exportSnapshot());
  }

  // v1/v2 archives predate account separation. Keep the original keys for the
  // first desktop account and never offer that history to a subsequent login.
  async function hydrate(desktopAccount?: string, platform: MusicPlatform = 'kugou', phone = false) {
    let scope = '';
    if (platform !== 'kugou') {
      scope = '.' + platform + (desktopAccount ? '.user.' + encodeURIComponent(desktopAccount) : '.guest');
    } else if (phone && !desktopAccount) {
      scope = '.guest';
    } else if (desktopAccount !== undefined) {
      const ownerKey = 'replay.archive.owner.v1';
      const owner = await echoSystem.kvGetJson(ownerKey, '');
      if (!owner && desktopAccount) await echoSystem.kvSetJson(ownerKey, desktopAccount);
      if (owner && owner !== desktopAccount) scope = desktopAccount ? '.user.' + desktopAccount : '.guest';
    }
    if (loaded && scope === archiveScope.value) {
      tracksAccountId.value = desktopAccount;
      return;
    }
    const switching = loaded;
    const [savedV2, savedTracks] = await Promise.all([
      echoSystem.kvGetJson<Partial<PersistedListeningStatsV2> | null>(STATS_KEY_V2 + scope, null),
      echoSystem.kvGetJson<Record<string, ListenedTrack>>(TRACKS_KEY + scope, {}),
    ]);
    if (loaded && saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      await echoSystem.kvSetJson(storageKey.value, exportSnapshot());
    }
    acknowledgedCursor = listeningCursor = savedV2?.listeningCursor || 0;
    archiveScope.value = scope;
    listenedTracks.value = savedTracks || {};
    tracksAccountId.value = desktopAccount;
    previousPlay = { key: '', day: '', consecutive: 0 };
    loaded = true;
    if (savedV2 && typeof savedV2 === 'object') {
      await importSnapshot(savedV2);
      return;
    }
    if (scope) {
      await importSnapshot({});
      return;
    }
    // Smoothly migrate v1 listening stats into v2 daily buckets
    const savedV1 = await echoSystem.kvGetJson<Partial<PersistedListeningStatsV2> | null>(STATS_KEY_V1, null);
    if (savedV1 && typeof savedV1 === 'object') {
      const migratedDaily: Record<string, StatBucket> = {};
      if (savedV1.todayDate && ((savedV1.todaySeconds ?? 0) > 0 || (savedV1.todayPlays ?? 0) > 0)) {
        migratedDaily[savedV1.todayDate] = {
          seconds: Number(savedV1.todaySeconds || 0),
          plays: Number(savedV1.todayPlays || 0),
        };
      }
      await importSnapshot({ ...savedV1, daily: migratedDaily });
    } else if (switching) {
      await importSnapshot({});
    }
  }

  function recordSongPlay(song: Song, at = new Date(), batch = false) {
    ensureTodayFresh();
    const today = formatLocalDate(at);
    const h = at.getHours();

    const prevOwnDay = ownDaily.value[today] || { seconds: 0, plays: 0 };
    ownTotalPlays.value += 1;
    ownDaily.value = {
      ...ownDaily.value,
      [today]: { seconds: prevOwnDay.seconds, plays: prevOwnDay.plays + 1 },
    };

    const nextHours = hourly.value.slice();
    nextHours[h] = { seconds: nextHours[h].seconds, plays: nextHours[h].plays + 1 };
    if (today === todayDate.value) hourly.value = nextHours;

    const key = listeningKey(song);
    const consecutive = previousPlay.key === key && previousPlay.day === today ? previousPlay.consecutive + 1 : 1;
    previousPlay = { key, day: today, consecutive };
    listenedTracks.value[key] = addListenedTrack(listenedTracks.value[key], song, consecutive, at);
    if (!batch) void echoSystem.kvSetJson(TRACKS_KEY + archiveScope.value, toRaw(listenedTracks.value)).catch(() => {});
    const monthKey = today.slice(0, 7);
    ownMonthly.value = bumpMonthlyPlayMap(ownMonthly.value, monthKey, today, h, song, key);
    const prevOwnSong = ownSongs.value[key];
    ownSongs.value[key] = {
      key,
      title: song.title,
      artist: song.artist,
      coverUrl: listenedTracks.value[key].song.coverUrl || prevOwnSong?.coverUrl || '',
      count: (prevOwnSong?.count || 0) + 1,
      lastPlayedAt: at.getTime(),
    };

    const primaryArtist = song.artist.split(/[/、&,，]/)[0]?.trim();
    if (primaryArtist && primaryArtist !== '未知歌手') {
      ownArtists.value[primaryArtist] = (ownArtists.value[primaryArtist] || 0) + 1;
    }
    if (batch) return;
    recomputeAggregatedFromShards();
    schedulePersist();
  }

  function addListeningDeltaSec(deltaSec: number, at = new Date(), batch = false) {
    if (!Number.isFinite(deltaSec) || deltaSec <= 0 || deltaSec > 15) return;
    ensureTodayFresh();
    const today = formatLocalDate(at);
    const h = at.getHours();

    const prevOwnDay = ownDaily.value[today] || { seconds: 0, plays: 0 };
    ownTotalSeconds.value += deltaSec;
    ownDaily.value = {
      ...ownDaily.value,
      [today]: { seconds: prevOwnDay.seconds + deltaSec, plays: prevOwnDay.plays },
    };

    const nextHours = hourly.value.slice();
    nextHours[h] = { seconds: nextHours[h].seconds + deltaSec, plays: nextHours[h].plays };
    if (today === todayDate.value) hourly.value = nextHours;

    const monthKey = today.slice(0, 7);
    ownMonthly.value = bumpMonthlyDeltaMap(ownMonthly.value, monthKey, today, h, deltaSec);
    if (batch) return;
    monthly.value = bumpMonthlyDeltaMap(monthly.value, monthKey, today, h, deltaSec);

    // These ticks arrive many times a second. Only duration counters changed,
    // so leave track rankings and peer shards untouched.
    const prevDay = daily.value[today] || { seconds: 0, plays: 0 };
    daily.value[today] = { seconds: prevDay.seconds + deltaSec, plays: prevDay.plays };
    todaySeconds.value = daily.value[today].seconds;
    totalSeconds.value += deltaSec;
    schedulePersist();
  }

  // Only acknowledge a native batch after the account snapshot with its cursor
  // was saved. Use the timestamp of playback, even after a night in the background.
  let reading = false;
  async function collectAndroidListening() {
    const account = tracksAccountId.value;
    if (reading || account === undefined || !loaded) return;
    reading = true;
    try {
      while (account === tracksAccountId.value) {
        const rows = await echoPlayer.readListening(account, acknowledgedCursor);
        if (!rows.length || account !== tracksAccountId.value) return;
        const cursor = listeningCursor;
        for (const row of rows) {
          if (row.id <= listeningCursor) continue;
          const at = new Date(row.at);
          addListeningDeltaSec(row.ms / 1000, at, true);
          if (row.song) recordSongPlay(row.song, at, true);
          listeningCursor = row.id;
        }
        if (listeningCursor !== cursor) recomputeAggregatedFromShards();
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        const key = storageKey.value;
        const snapshot = exportSnapshot();
        if (rows.some(row => row.song)) {
          await echoSystem.kvSetJson(TRACKS_KEY + archiveScope.value, toRaw(listenedTracks.value));
        }
        await echoSystem.kvSetJson(key, snapshot);
        if (key !== storageKey.value || account !== tracksAccountId.value) return;
        acknowledgedCursor = snapshot.listeningCursor || 0;
        if (rows.length < 256) return;
      }
    } finally {
      reading = false;
    }
  }

  const todayMinutes = computed(() => Math.round(todaySeconds.value / 60));

  const last7DaysSeries = computed(() => buildLast7DaysSeries(daily.value));
  const today24HourSeries = computed(() => build24HourSeries(hourly.value));

  const totalDurationLabel = computed(() => {
    const mins = Math.floor(totalSeconds.value / 60);
    if (mins < 60) return `${mins} 分钟`;
    const hours = Math.floor(mins / 60);
    const remMin = mins % 60;
    if (hours < 24) return remMin > 0 ? `${hours} 小时 ${remMin} 分` : `${hours} 小时`;
    const days = Math.floor(hours / 24);
    const remHr = hours % 24;
    return `${days} 天 ${remHr} 小时`;
  });

  const topSongs = computed<SongPlayStat[]>(() =>
    Object.values(songs.value)
      .sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 5),
  );

  const topArtist = computed<{ name: string; count: number } | null>(() => {
    let bestName = '';
    let bestCount = 0;
    for (const [name, count] of Object.entries(artists.value)) {
      if (count > bestCount) {
        bestName = name;
        bestCount = count;
      }
    }
    return bestName ? { name: bestName, count: bestCount } : null;
  });

  return {
    todaySeconds,
    todayPlays,
    todayMinutes,
    totalSeconds,
    totalPlays,
    totalDurationLabel,
    daily,
    monthly,
    ownMonthly,
    ownSongs,
    hourly,
    songs,
    listenedTracks,
    replayTracks,
    tracksAccountId,
    last7DaysSeries,
    today24HourSeries,
    topSongs,
    topArtist,
    peerShards,
    archiveScope,
    hydrate,
    collectAndroidListening,
    recordSongPlay,
    addListeningDeltaSec,
    exportOwnShard,
    mergePeerShards,
    exportSnapshot,
    importSnapshot,
  };
});
