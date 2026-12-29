import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import * as runtime from '@/platform/runtime';
import { tauriPlayerBridge as bridge } from '@/platform/tauriBridges';
import { KaraokeSourceError, kugouApi } from '@/services/kugou/kugouEngine';
import { createDesktopKaraoke } from '@/services/playback/desktopKaraoke';
import type { Song } from '@/types/music';

const song: Song = {
  id: 'test', hash: 'A'.repeat(32), title: 'Fixture', artist: '', album: '', duration: 240, coverUrl: '',
};
const source = { url: 'https://media.example.invalid/dual.mkv', bytes: 12_000_000 };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

function setup() {
  const loaded = ref(false);
  const track = ref<Song | null>(song);
  const seq = ref(7);
  const controller = createDesktopKaraoke(() => track.value, () => seq.value, () => loaded.value);
  loaded.value = true;
  return { ...controller, loaded, track, seq };
}

describe('desktop karaoke session', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(runtime, 'isDesktopRuntime').mockReturnValue(true);
    vi.spyOn(kugouApi, 'resolveKaraokeSource').mockResolvedValue(source);
    vi.spyOn(bridge, 'startKaraoke').mockResolvedValue(undefined);
    vi.spyOn(bridge, 'exitKaraoke').mockResolvedValue(undefined);
    vi.spyOn(bridge, 'setKaraokeMix').mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('only offers karaoke with a loaded desktop KuGou recording', () => {
    const c = setup();
    c.loaded.value = false;
    expect(c.karaoke.value.available).toBe(false);
    c.setKaraokeMix(0, 100);
    c.loaded.value = true;
    expect(c.karaoke.value.available).toBe(true);
    c.track.value = { ...song, isCloudTrack: true };
    expect(c.karaoke.value.available).toBe(false);
    vi.mocked(runtime.isDesktopRuntime).mockReturnValue(false);
    c.track.value = song;
    c.setKaraokeMix(0, 100);
    expect(kugouApi.resolveKaraokeSource).not.toHaveBeenCalled();
  });

  it('uses the latest settings after one lookup and restores the exact mix on V release', async () => {
    const c = setup();
    const start = c.setKaraokeMix(30, 100);
    expect(c.karaoke.value.status).toBe('loading');
    c.setKaraokeMix(-1, 74.9);
    await start;
    expect(kugouApi.resolveKaraokeSource).toHaveBeenCalledTimes(1);
    expect(bridge.startKaraoke).toHaveBeenCalledWith(7, 1, source, 0, 0.75);
    await c.holdKaraokeOriginal(true);
    expect(bridge.setKaraokeMix).toHaveBeenLastCalledWith(7, 1, 1, 1);
    c.setKaraokeMix(100, 100);
    await c.holdKaraokeOriginal(false);
    expect(bridge.setKaraokeMix).toHaveBeenLastCalledWith(7, 1, 0, 0.75);
    await c.exitKaraoke();
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(7, 1);
    expect(c.karaoke.value).toMatchObject({ status: 'off', vocal: 100, accompaniment: 100, holding: false });
  });

  it('keeps only the latest slider pair during an in-flight gain change', async () => {
    const c = setup();
    await c.setKaraokeMix(30, 100);
    const pending = deferred<boolean>();
    vi.mocked(bridge.setKaraokeMix).mockReturnValueOnce(pending.promise);
    const first = c.setKaraokeMix(20, 70);
    for (let i = 0; i <= 50; i++) c.setKaraokeMix(i, 62);
    expect(bridge.setKaraokeMix).toHaveBeenCalledTimes(1);
    pending.resolve(true);
    await first;
    expect(bridge.setKaraokeMix).toHaveBeenCalledTimes(2);
    expect(bridge.setKaraokeMix).toHaveBeenLastCalledWith(7, 1, 0.5, 0.62);
  });

  it('discards a late lookup after changing tracks and exiting', async () => {
    const c = setup();
    const lookup = deferred<typeof source>();
    vi.mocked(kugouApi.resolveKaraokeSource).mockReturnValueOnce(lookup.promise);
    const first = c.setKaraokeMix(0, 100);
    c.seq.value++;
    await c.exitKaraoke();
    await c.setKaraokeMix(30, 100);
    lookup.resolve(source);
    await first;
    expect(bridge.startKaraoke).toHaveBeenCalledTimes(1);
    expect(bridge.startKaraoke).toHaveBeenCalledWith(8, 2, source, 0.3, 1);
    expect(c.karaoke.value.status).toBe('active');
  });

  it('isolates late preparation and decoder errors from a new session on the same track', async () => {
    const c = setup();
    const ready = deferred<void>();
    vi.mocked(bridge.startKaraoke).mockReturnValueOnce(ready.promise);
    const first = c.setKaraokeMix(0, 100);
    await vi.advanceTimersByTimeAsync(0);
    await c.exitKaraoke();
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(7, 1);
    await c.setKaraokeMix(30, 100);
    ready.resolve();
    await first;
    await c.karaokeFailed(1);
    expect(c.karaoke.value.status).toBe('active');
    await c.karaokeFailed(2);
    expect(bridge.exitKaraoke).toHaveBeenLastCalledWith(7, 2);
    expect(c.karaoke.value.status).toBe('unavailable');
  });

  it('distinguishes a denied effect, native download failure, and success on retry', async () => {
    const c = setup();
    vi.mocked(kugouApi.resolveKaraokeSource).mockRejectedValueOnce(new KaraokeSourceError('access'));
    await c.setKaraokeMix(0, 100);
    expect(c.karaoke.value.failure).toBe('access');
    vi.mocked(bridge.startKaraoke).mockRejectedValueOnce('K 歌音源不完整');
    await c.setKaraokeMix(0, 100);
    expect(c.karaoke.value.failure).toBe('incomplete');
    await c.setKaraokeMix(0, 100);
    expect(c.karaoke.value).toMatchObject({ status: 'active', failure: '' });
  });

  it('times out without touching playback, allows retry and releases a rejected decoder', async () => {
    const c = setup();
    vi.mocked(kugouApi.resolveKaraokeSource).mockReturnValueOnce(new Promise(() => {}));
    const start = c.setKaraokeMix(0, 100);
    await vi.advanceTimersByTimeAsync(12_000);
    await start;
    expect(c.karaoke.value.status).toBe('unavailable');
    expect(c.karaoke.value.failure).toBe('timeout');
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    expect(bridge.exitKaraoke).not.toHaveBeenCalled();
    vi.mocked(bridge.startKaraoke).mockRejectedValueOnce(new Error('invalid MKV'));
    await c.setKaraokeMix(0, 100);
    expect(c.karaoke.value.status).toBe('unavailable');
    expect(c.karaoke.value.failure).toBe('decode');
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(7, 2);
    await c.setKaraokeMix(0, 100);
    expect(c.karaoke.value.status).toBe('active');
  });
});

// Exercise the real player store and IPC adapter with an in-memory Tauri end point.
it('keeps the current decoder during a seek, restores the source on error and exits on track change', async () => {
  const { createPinia, setActivePinia } = await import('pinia');
  const { usePlayerStore } = await import('@/stores/player');
  const { useSettingsStore } = await import('@/stores/settings');
  const lyrics = await import('@/services/playback/krcParser');
  const resolver = await import('@/services/playback/urlResolver');
  const { echoSystem } = await import('@/native/echoSystem');
  const commands = vi.fn();
  const listeners = new Map<string, (payload: any) => void>();
  vi.useFakeTimers();
  setActivePinia(createPinia());
  runtime.__setMeluneRuntimeForTest('tauri', {
    invoke: async (cmd, args) => commands(cmd, args),
    listen: async (event, cb) => {
      listeners.set(event, cb);
      return () => listeners.delete(event);
    },
    convertFileSrc: path => path,
  });
  try {
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(_key: string, fallback: T) => fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    vi.spyOn(lyrics, 'fetchLyricsForSong').mockResolvedValue({
      source: 'none', lines: [], hasWordTiming: false, hasTranslation: false,
    });
    vi.spyOn(resolver, 'resolvePlayableStream').mockResolvedValue({
      url: 'https://example.invalid/source.flac', sourceTag: '酷狗', isUnblocked: false, quality: 'flac',
    });
    vi.spyOn(kugouApi, 'getSongPrivilegeLite').mockResolvedValue({ status: 200, body: {} });
    vi.spyOn(kugouApi, 'resolveKaraokeSource').mockResolvedValue(source);
    const player = usePlayerStore();
    await player.hydrate();
    const effect = useSettingsStore().songEffectId;
    await player.playSong(song);
    const loads = () => commands.mock.calls.filter(([cmd]) => cmd === 'echo_player_load');
    const seq = loads()[0][1].options.trackSeq;
    listeners.get('echo-player://state-change')!({ trackSeq: seq, isPlaying: true, isBuffering: false, ended: false });
    expect(player.karaoke.available).toBe(true);
    await player.setKaraokeMix(0, 100);
    expect(commands).toHaveBeenCalledWith('echo_player_start_karaoke', {
      trackSeq: seq, sessionId: 1, source, vocal: 0, accompaniment: 1,
    });
    await player.seek(24_000);
    expect(player.karaoke.status).toBe('active');
    expect(commands).not.toHaveBeenCalledWith('echo_player_exit_karaoke', expect.anything());
    listeners.get('echo-player://error')!({ trackSeq: seq, sessionId: 1, code: 'KARAOKE_DECODE_ERROR' });
    expect(commands).toHaveBeenCalledWith('echo_player_exit_karaoke', { trackSeq: seq, sessionId: 1 });
    expect(player.isPlaying).toBe(true);
    expect(player.karaoke.status).toBe('unavailable');
    await player.setKaraokeMix(30, 100);
    expect(loads()).toHaveLength(1);
    expect(useSettingsStore().songEffectId).toBe(effect);
    await player.playSong({ ...song, hash: 'B'.repeat(32), id: 'next' });
    expect(commands).toHaveBeenCalledWith('echo_player_exit_karaoke', { trackSeq: seq, sessionId: 2 });
    expect(player.karaoke.status).toBe('off');
    expect(kugouApi.resolveKaraokeSource).toHaveBeenCalledTimes(2);
  } finally {
    runtime.__setMeluneRuntimeForTest(null);
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});
