import { createPinia, setActivePinia } from 'pinia';
import { effectScope, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import { echoPlayer } from '@/native/echoPlayer';
import { useStatsStore } from '@/stores/stats';
import { queueMatches, queueWindow, ROW_HEIGHT, timeLeft } from '@/phone/queue';
import { useLyricIdle } from '@/phone/useLyricIdle';

const song = { id: 'one', title: 'One', artist: 'Singer', hash: 'test', duration: 60, coverUrl: '', album: 'Blue' };

describe('Android player', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30, 0, 1));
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

  it('imports native deltas by date exactly once across retries, accounts and restarts', async () => {
    const stats = useStatsStore();
    await stats.hydrate('alice', 'kugou', true);
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1, at: Date.now() - (11 - i) * 10000, ms: 10000, song: i === 2 ? song : undefined,
    }));
    const read = vi.spyOn(echoPlayer, 'readListening').mockImplementation(async (user, ack) =>
      user === 'alice' ? rows.filter(row => row.id > ack) : []);
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('write failure'));
    await expect(stats.collectAndroidListening()).rejects.toThrow('write failure');
    await stats.collectAndroidListening();
    expect(read).toHaveBeenLastCalledWith('alice', 0);
    expect(stats.totalSeconds).toBe(120);
    expect(stats.totalPlays).toBe(1);
    expect(stats.todaySeconds).toBe(70);
    expect(stats.todayPlays).toBe(0);
    expect(stats.daily['2026-12-29']).toEqual({ seconds: 50, plays: 1 });
    await stats.hydrate('bob', 'kugou', true);
    await stats.collectAndroidListening();
    expect(stats.totalSeconds).toBe(0);
    expect(read).toHaveBeenLastCalledWith('bob', 0);
    setActivePinia(createPinia());
    const fresh = useStatsStore();
    await fresh.hydrate('alice', 'kugou', true);
    await fresh.collectAndroidListening();
    expect(read).toHaveBeenLastCalledWith('alice', 12);
    expect(fresh.totalPlays).toBe(1);
    expect(fresh.totalSeconds).toBe(120);
  });

  it('keeps queue indexes through search, limits rendered rows and formats remaining duration', () => {
    expect(queueMatches([2, 0, 1], [song, { ...song, artist: 'Other' }, song], 'Blue SING')).toEqual([2, 0]);
    const rows = queueWindow(10000, 9900 * ROW_HEIGHT, 600);
    expect(rows).toContain(9904);
    expect(rows.length).toBeLessThan(25);
    expect(queueWindow(0, 12000, 600)).toEqual([]);
    expect(timeLeft(3700.5)).toBe('1:01:41');
    expect(timeLeft(-1)).toBe('00:00');
  });

  it('restores lyric controls on pause and supports an adjustable or disabled timeout', async () => {
    const playing = ref(true);
    const timeout = ref(3000);
    const scope = effectScope();
    const controls = scope.run(() => useLyricIdle(() => playing.value, () => 'track', () => timeout.value))!;
    vi.advanceTimersByTime(2999);
    expect(controls.hidden.value).toBe(false);
    vi.advanceTimersByTime(1);
    expect(controls.hidden.value).toBe(true);
    playing.value = false;
    await nextTick();
    vi.advanceTimersByTime(10000);
    expect(controls.hidden.value).toBe(false);
    timeout.value = 0;
    playing.value = true;
    await nextTick();
    vi.advanceTimersByTime(60000);
    expect(controls.hidden.value).toBe(false);
    scope.stop();
  });
});
