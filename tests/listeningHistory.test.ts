import { createPinia, setActivePinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import DesktopReplayView from '@/desktop/views/DesktopReplayView.vue';
import DesktopEchoCardsView from '@/desktop/views/DesktopEchoCardsView.vue';
import { useEchoArchive } from '@/desktop/echo/archive';
import { echoPlayer, type PlayerTimeEvent } from '@/native/echoPlayer';
import { usePlayerStore } from '@/stores/player';
import * as lyrics from '@/services/playback/krcParser';
import { useStatsStore, type SongPlayStat } from '@/stores/stats';
import type { Song } from '@/types/music';
import {
  addListenedTrack, createListeningClock, durableReference, listeningKey, prependRecent,
} from '@/utils/listeningHistory';
import { createEmptyMonthlyBucket } from '@/utils/monthlyReport';
import { collectPeriodTracks, compareReplayYears, periodStart, periodSummary, resolveReplaySong } from '@/utils/replayPeriod';

function local(id: string): Song {
  return { id, hash: '', album: 'A', artist: 'Artist', coverUrl: '', duration: 150, title: id,
    resolvedUrl: 'file:///private/' + id + '.flac', resolvedQuality: 'flac' };
}

describe('Listening history and Replay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30, 22, 0));
    setActivePinia(createPinia());
    const kv = new Map<string, unknown>();
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(key: string, fallback: T) =>
      kv.has(key) ? kv.get(key) as T : fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => {
      kv.set(key, JSON.parse(JSON.stringify(value)));
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps separate empty-hash local recordings and deduplicates real hashes regardless of case', () => {
    const recent = ['A', 'B', 'C', 'A'].reduce((items, id) => prependRecent(items, local(id)), [] as Song[]);
    expect(recent.map(s => s.id)).toEqual(['A', 'C', 'B']);
    const a = { ...local('A'), hash: 'AbC' };
    const b = { ...local('B'), hash: 'abc' };
    expect(prependRecent([a], b)).toEqual([b]);
    expect(listeningKey(local('1'))).toBe('1');
  });

  it('waits for progressing audio, excludes stalls, clock gaps and seeks, then counts one play', () => {
    const clock = createListeningClock();
    expect(clock.sample(0, 0, 180000)).toBeUndefined();
    expect(clock.sample(1000, 0, 180000)).toBeUndefined();
    expect(clock.sample(2000, 90000, 180000)).toBeUndefined();
    expect(clock.sample(3000, 91000, 180000)).toEqual({ started: true, qualified: false, seconds: 1 });
    clock.interrupt();
    expect(clock.sample(4000, 0, 180000)).toBeUndefined();
    expect(clock.sample(12000, 8000, 180000)).toBeUndefined();
    for (let i = 1; i <= 32; i++) {
      const sample = clock.sample(12000 + 1000 * i, 8000 + 1000 * i, 180000);
      expect(sample?.started).toBe(false);
      expect(sample?.qualified).toBe(i === 29);
    }
    clock.reset();
    expect(clock.sample(46000, 0, 60000)).toBeUndefined();
    expect(clock.sample(47000, 1000, 60000)?.started).toBe(true);
  });

  it('handles short tracks, variable speed and native repeats without a track sequence change', () => {
    const clock = createListeningClock();
    for (let loop = 0; loop < 3; loop++) {
      const at = loop * 5000;
      expect(clock.sample(at, 0, 10000, 2, true)).toBeUndefined();
      expect(clock.sample(at + 2500, 5000, 10000, 2, true)).toEqual({ started: true, qualified: true, seconds: 2.5 });
      expect(clock.sample(at + 4900, 9800, 10000, 2, true)?.qualified).toBe(false);
    }
  });

  it('records neither failed loads nor stale samples, and separates brief plays from ranked listens', async () => {
    let tick!: (event: PlayerTimeEvent) => void;
    vi.spyOn(echoPlayer, 'onTimeUpdate').mockImplementation(async cb => {
      tick = cb;
      return () => {};
    });
    vi.spyOn(lyrics, 'fetchLyricsForSong').mockResolvedValue({
      source: 'none', lines: [], hasTranslation: false, hasWordTiming: false,
    });
    vi.spyOn(echoPlayer, 'load').mockRejectedValueOnce(new Error('Missing file')).mockResolvedValue(undefined);
    vi.spyOn(echoPlayer, 'crossfadeToTrack').mockResolvedValue(undefined);
    vi.spyOn(echoPlayer, 'setRepeatOne').mockResolvedValue(undefined);
    const player = usePlayerStore();
    const stats = useStatsStore();
    await player.hydrate();
    await player.playQueue([local('A')]);
    expect(player.recentPlays).toEqual([]);
    expect(stats.totalPlays).toBe(0);
    const update = (trackSeq: number, sec: number) => tick({
      currentTimeMs: sec * 1000, sampledAt: Date.now() + sec * 1000, isPlaying: true,
      trackSeq, durationMs: 150000,
    });
    await player.playQueue([local('B')]);
    update(1, 2);
    update(2, 0);
    update(2, 1);
    expect(player.recentPlays.map(song => song.id)).toEqual(['B']);
    expect(stats.totalPlays).toBe(0);
    await player.playQueue([local('C')]);
    for (let sec = 0; sec <= 40; sec++) update(3, sec);
    expect(player.recentPlays.map(song => song.id)).toEqual(['C', 'B']);
    expect(stats.totalPlays).toBe(1);
    expect(stats.totalSeconds).toBe(41);
    expect(stats.topSongs.map(s => s.key)).toEqual(['C']);
  });

  it('stores playable references separately from exports, isolates accounts and recovers them after restart', async () => {
    const stats = useStatsStore();
    await stats.hydrate('one');
    stats.recordSongPlay(local('A'));
    stats.recordSongPlay(local('A'));
    stats.addListeningDeltaSec(11);
    const online = { ...local('B'), hash: 'AbC', resolvedUrl: 'https://audio.invalid/?token=secret',
      sourcePluginId: 'origin', resolvedHeaders: { Authorization: 'secret' }, coverUrl: 'data:image/png,huge' };
    stats.recordSongPlay(online);
    expect(stats.listenedTracks.abc.song).toEqual({ ...durableReference(online), coverUrl: '' });
    expect(JSON.stringify(stats.listenedTracks)).not.toMatch(/secret|huge/);
    expect(JSON.stringify(stats.exportSnapshot())).not.toContain('file:///private/');
    expect(JSON.stringify(stats.exportOwnShard('pc-test', 'macos'))).not.toContain('file:///private/');
    await stats.hydrate('two');
    expect(stats.listenedTracks).toEqual({});
    setActivePinia(createPinia());
    const restored = useStatsStore();
    await restored.hydrate('one');
    expect(restored.listenedTracks.A.song.resolvedUrl).toBe('file:///private/A.flac');
    expect(restored.listenedTracks.A.monthlyRepeats).toEqual({ '2026-12': 2 });
    expect(restored.listenedTracks.abc.song.sourcePluginId).toBe('origin');
    expect(restored.totalSeconds).toBe(11);
    expect(restored.todaySeconds).toBe(11);
  });

  it('tracks local calendar days, months and night listening across year boundaries', () => {
    const a = local('A');
    let entry = addListenedTrack(undefined, a, 1, new Date(2025, 11, 30, 22));
    entry = addListenedTrack(entry, a, 1, new Date(2026, 11, 31, 4, 59));
    entry = addListenedTrack(entry, a, 1, new Date(2027, 0, 1, 5));
    expect(entry.count).toBe(3);
    expect(entry.nightCount).toBe(2);
    expect(entry.days).toEqual({ '2026-12-31': 1, '2027-01-01': 1 });
    expect(entry.months).toEqual(['2025-12', '2026-12', '2027-01']);
    expect(entry.firstPlayedAt).toBe(new Date(2025, 11, 30, 22).getTime());
  });

  it('keeps the preceding calendar year locally without enlarging LAN or compact sync snapshots', async () => {
    const stats = useStatsStore();
    await stats.hydrate('one');
    for (let month = 0; month < 24; month++) {
      vi.setSystemTime(new Date(2025, month, 28));
      stats.recordSongPlay(local('A'));
    }
    await stats.hydrate('two');
    await stats.hydrate('one');
    expect(Object.keys(stats.monthly)).toHaveLength(24);
    expect(Object.keys(stats.exportOwnShard('pc-test', 'macos', 'replay').monthly!)).toHaveLength(12);
    expect(Object.keys(stats.exportOwnShard('pc-test', 'macos').monthly!)).toHaveLength(3);
    const year = collectPeriodTracks('2025-01', 'year', stats.monthly, stats.listenedTracks);
    expect(year.ranking[0].count).toBe(12);
  });

  it('joins archived, synced and less-frequent plays exactly once within the selected calendar period', () => {
    const a = local('A');
    const b = local('B');
    const oct = createEmptyMonthlyBucket();
    const nov = createEmptyMonthlyBucket();
    oct.songs.A = { ...a, key: 'A', count: 5, lastPlayedAt: 123 };
    oct.plays = 6;
    oct.seconds = 180;
    oct.days['2026-10-01'] = { seconds: 180, plays: 6 };
    nov.songs.A = { ...a, key: 'A', count: 2, lastPlayedAt: 456 };
    nov.plays = 2;
    nov.seconds = 90;
    nov.days['2026-11-05'] = { seconds: 90, plays: 2 };
    const monthly = { '2026-10': oct, '2026-11': nov };
    const refs = {
      A: addListenedTrack(undefined, a, 1, new Date(2026, 9, 1)),
      B: addListenedTrack(undefined, b, 1, new Date(2026, 9, 2)),
    };
    expect(periodStart('2026-11', 'month')).toBe('2026-11');
    expect(periodStart('2026-02', 'year')).toBe('2026-01');
    const period = collectPeriodTracks('2026-01', 'year', monthly, refs);
    expect(period.ranking.map(s => [s.key, s.count])).toEqual([['A', 7], ['B', 1]]);
    expect(periodSummary(period.months, monthly)).toMatchObject({ days: 2, plays: 8, seconds: 270 });
    expect(period.first?.song.id).toBe('A');
    expect(period.repeat).toBeNull();
    expect(collectPeriodTracks('2026-01', 'year', monthly, refs).ranking).toEqual(period.ranking);
    expect(collectPeriodTracks('2026-11', 'month', monthly, refs).first).toBeNull();
  });

  it('aggregates listening hours across months before picking the busiest time', () => {
    const first = createEmptyMonthlyBucket(), second = createEmptyMonthlyBucket();
    first.hours[4].seconds = 80;
    first.hours[23].seconds = 70;
    second.hours[23].seconds = 60;
    expect(periodSummary(['2026-10', '2026-11'], { '2026-10': first, '2026-11': second }).peakHour)
      .toEqual({ hour: 23, seconds: 130 });
    expect(periodSummary(['2026-10'], {}).peakHour).toBeNull();
  });

  it('recovers an archived original outside recent plays and never swaps in a same-title recording', () => {
    const a = local('A');
    const stat: SongPlayStat = { ...a, key: 'A', count: 1, lastPlayedAt: 10 };
    const refs = { A: addListenedTrack(undefined, a, 1) };
    const catalog = new Map([['B', { ...a, id: 'B' }]]);
    expect(resolveReplaySong(stat, refs, catalog)?.resolvedUrl).toBe(a.resolvedUrl);
    expect(resolveReplaySong(stat, {}, catalog)).toBeUndefined();
    const hash = 'a'.repeat(32);
    expect(resolveReplaySong({ ...stat, key: hash }, {}, catalog)?.hash).toBe(hash);
  });

  it('compares only archived months in both years, excluding the current partial month', () => {
    const bucket = (seconds: number, artist: string) =>
      ({ ...createEmptyMonthlyBucket(), seconds, artists: { [artist]: 10 } });
    const monthly = {
      '2025-01': bucket(90, 'A'), '2025-02': bucket(900, 'B'), '2025-04': bucket(60, 'C'),
      '2026-01': bucket(180, 'D'), '2026-03': bucket(2000, 'E'), '2026-04': bucket(500, 'F'),
    };
    const months = ['2026-01', '2026-02', '2026-03', '2026-04'];
    expect(compareReplayYears(months, monthly, '2026-01')).toBeNull();
    expect(compareReplayYears(months, monthly, '2026-04')).toEqual({
      months: ['01'],
      previous: { year: '2025', seconds: 90, topArtist: 'A' },
      selected: { year: '2026', seconds: 180, topArtist: 'D' },
    });
  });

  it('keeps account statistics in Replay and moves both previews into the independent shelf', async () => {
    const pinia = createPinia();
    const app = createSSRApp(DesktopReplayView).use(pinia).use(createRouter({
      history: createMemoryHistory(), routes: [{ path: '/', component: DesktopReplayView }],
    }));
    const stats = useStatsStore(pinia);
    stats.recordSongPlay(local('Track A'));
    stats.recordSongPlay(local('Track A'));
    const html = await renderToString(app);
    expect(html).not.toContain('data-desktop-replay-period');
    expect(html).not.toContain('data-replay-cover');
    expect(html).toContain('Track A');
    await useEchoArchive(pinia).hydrate();
    const shelf = await renderToString(createSSRApp(DesktopEchoCardsView).use(pinia).use(createRouter({
      history: createMemoryHistory(), routes: [{ path: '/', component: DesktopEchoCardsView }],
    })));
    expect(shelf).toContain('data-echo-cards');
    expect(shelf.match(/class="issue"/g)).toHaveLength(2);
    expect(shelf).not.toContain('quarter');
  });
});
