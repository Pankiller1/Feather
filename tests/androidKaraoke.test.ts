import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive, ref } from 'vue';
import { androidKaraokeBridge as bridge } from '@/native/echoPlayer';
import * as runtime from '@/platform/runtime';
import { useContinuousKaraoke } from '@/phone/useContinuousKaraoke';
import { createDesktopKaraoke } from '@/services/playback/desktopKaraoke';
import { kugouApi } from '@/services/kugou/kugouEngine';
import type { Song } from '@/types/music';

const source = { url: 'https://example.invalid/dual.mkv', bytes: 1000 };
const fixture = (id: string): Song => ({ id, hash: id.repeat(32), title: id, artist: '', album: '', coverUrl: '', duration: 210 });

function setup(start = true) {
  vi.spyOn(runtime, 'isAndroidRuntime').mockReturnValue(true);
  vi.spyOn(kugouApi, 'resolveKaraokeSource').mockResolvedValue(source);
  vi.spyOn(bridge, 'startKaraoke').mockResolvedValue(undefined);
  vi.spyOn(bridge, 'exitKaraoke').mockResolvedValue(undefined);
  vi.spyOn(bridge, 'setKaraokeMix').mockResolvedValue(true);
  const song = ref(fixture('a'));
  const ready = ref(false);
  const seq = ref(1);
  const controller = createDesktopKaraoke(() => song.value, () => seq.value, () => ready.value);
  const scope = effectScope();
  const player = reactive({
    ...controller, currentSong: song, isPlaying: false, durationMs: 210000, currentTimeMs: 0,
    upcomingNextSong: null as Song | null,
  });
  const levels = scope.run(() => useContinuousKaraoke(player))!;
  if (start) levels.setEnabled(true);
  return { ...controller, ready, song, seq, scope, levels, player };
}
afterEach(() => vi.restoreAllMocks());

describe('Android continuous K 歌', () => {
  it('edits levels silently until enabled and stops mixing and lookahead when disabled', async () => {
    const c = setup(false);
    c.ready.value = true;
    c.player.isPlaying = true;
    c.player.currentTimeMs = 200000;
    c.player.upcomingNextSong = fixture('b');
    c.levels.apply(42, 81);
    await nextTick();
    expect(kugouApi.resolveKaraokeSource).not.toHaveBeenCalled();
    c.levels.setEnabled(true);
    await vi.waitFor(() => expect(bridge.startKaraoke).toHaveBeenCalledWith(1, 1, source, .42, .81));
    c.levels.setEnabled(false);
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(1, 1);
    vi.mocked(kugouApi.resolveKaraokeSource).mockClear();
    c.song.value = fixture('b');
    c.player.upcomingNextSong = fixture('c');
    c.levels.apply(0, 60);
    await nextTick();
    expect(kugouApi.resolveKaraokeSource).not.toHaveBeenCalled();
    expect(c.karaoke.value.status).toBe('off');
    c.scope.stop();
  });

  it('ignores a late stem response after the switch is turned off', async () => {
    const c = setup();
    let finish!: (value: typeof source) => void;
    const pending = new Promise<typeof source>(resolve => { finish = resolve; });
    vi.mocked(kugouApi.resolveKaraokeSource).mockReturnValueOnce(pending);
    c.ready.value = true;
    await nextTick();
    expect(c.karaoke.value.status).toBe('loading');
    c.levels.setEnabled(false);
    finish(source);
    await pending;
    await nextTick();
    expect(c.karaoke.value.status).toBe('off');
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    c.scope.stop();
  });

  it('looks up only the upcoming song near the end, reuses it once and retries with a fresh URL', async () => {
    const c = setup();
    const second = { ...source, url: 'https://example.invalid/second.mkv' };
    vi.mocked(kugouApi.resolveKaraokeSource).mockResolvedValueOnce(source).mockResolvedValueOnce(second);
    c.ready.value = true;
    c.player.isPlaying = true;
    c.player.upcomingNextSong = fixture('b');
    await vi.waitFor(() => expect(c.karaoke.value.status).toBe('active'));
    expect(kugouApi.resolveKaraokeSource).toHaveBeenCalledTimes(1);
    c.player.currentTimeMs = 190000;
    await nextTick();
    c.player.currentTimeMs = 191000;
    await nextTick();
    expect(kugouApi.resolveKaraokeSource).toHaveBeenCalledTimes(2);
    expect(bridge.startKaraoke).toHaveBeenCalledTimes(1);
    c.seq.value++;
    c.player.currentTimeMs = 0;
    c.song.value = c.player.upcomingNextSong;
    await c.exitKaraoke();
    await vi.waitFor(() => expect(bridge.startKaraoke).toHaveBeenLastCalledWith(2, 2, second, 0.3, 1));
    expect(kugouApi.resolveKaraokeSource).toHaveBeenCalledTimes(2);
    await c.karaokeFailed(2);
    c.levels.retry();
    await vi.waitFor(() => expect(bridge.startKaraoke).toHaveBeenLastCalledWith(2, 3, source, 0.3, 1));
    c.scope.stop();
    await c.exitKaraoke();
  });

  it('waits for the original, preserves both levels, releases holds, and ignores old native errors', async () => {
    const c = setup();
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    c.ready.value = true;
    await vi.waitFor(() => expect(c.karaoke.value.status).toBe('active'));
    expect(bridge.startKaraoke).toHaveBeenCalledWith(1, 1, source, 0.3, 1);
    c.levels.apply(0, 72);
    await nextTick();
    await c.holdKaraokeOriginal(true);
    expect(bridge.setKaraokeMix).toHaveBeenLastCalledWith(1, 1, 1, 1);
    c.ready.value = false;
    c.seq.value++;
    c.song.value = fixture('b');
    await c.exitKaraoke();
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(1, 1);
    c.ready.value = true;
    await vi.waitFor(() => expect(bridge.startKaraoke).toHaveBeenLastCalledWith(2, 2, source, 0, 0.72));
    await c.karaokeFailed(1);
    expect(c.karaoke.value).toMatchObject({ status: 'active', holding: false });
    c.scope.stop();
    await c.exitKaraoke();
    await nextTick();
    expect(bridge.startKaraoke).toHaveBeenCalledTimes(2);
  });

  it('keeps the original when stems are missing, never loops on failures and resumes on the next song', async () => {
    const c = setup();
    vi.mocked(kugouApi.resolveKaraokeSource).mockResolvedValueOnce(null);
    c.ready.value = true;
    await vi.waitFor(() => expect(c.karaoke.value.status).toBe('unavailable'));
    expect(kugouApi.resolveKaraokeSource).toHaveBeenCalledTimes(1);
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    c.seq.value++;
    c.song.value = fixture('c');
    await c.exitKaraoke();
    await vi.waitFor(() => expect(c.karaoke.value.status).toBe('active'));
    expect(bridge.startKaraoke).toHaveBeenCalledWith(2, 2, source, 0.3, 1);
    c.scope.stop();
    await c.exitKaraoke();
  });
});
