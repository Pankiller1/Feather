import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useLyricIdle } from '@/phone/useLyricIdle';
import { resolveAlbumFromSong } from '@/services/playback/artistNavigation';
import { kugouApi } from '@/services/kugou/kugouEngine';

function setup() {
  const enabled = ref(true);
  const track = ref('a');
  const scope = effectScope();
  const idle = scope.run(() => useLyricIdle(() => enabled.value, () => track.value))!;
  return { ...idle, enabled, track, scope };
}

describe('phone lyric controls', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('waits five seconds and starts a fresh countdown after revealing', () => {
    const state = setup();
    vi.advanceTimersByTime(4999);
    expect(state.hidden.value).toBe(false);
    vi.advanceTimersByTime(1);
    expect(state.hidden.value).toBe(true);
    state.press(1, true);
    state.release(1);
    expect(state.hidden.value).toBe(true);
    state.reveal();
    expect(state.hidden.value).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(state.hidden.value).toBe(true);
    state.scope.stop();
  });

  it('does not hide mid-gesture and waits after the last pointer lifts', () => {
    const state = setup();
    vi.advanceTimersByTime(4800);
    state.press(1, false);
    state.press(2, true);
    state.release(1);
    vi.advanceTimersByTime(9000);
    expect(state.hidden.value).toBe(false);
    state.release(2);
    vi.advanceTimersByTime(4999);
    expect(state.hidden.value).toBe(false);
    state.scope.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resets on track changes and defers while an overlay covers the lyrics', async () => {
    const state = setup();
    vi.advanceTimersByTime(5100);
    state.track.value = 'b';
    await nextTick();
    expect(state.hidden.value).toBe(false);
    state.enabled.value = false;
    await nextTick();
    vi.advanceTimersByTime(8000);
    expect(state.hidden.value).toBe(false);
    state.enabled.value = true;
    await nextTick();
    vi.advanceTimersByTime(5000);
    expect(state.hidden.value).toBe(true);
    state.scope.stop();
  });
});

describe('song album lookup', () => {
  afterEach(() => vi.restoreAllMocks());

  const song = { id:'local', hash:'test', artist:'artist', album:'album', title:'track', coverUrl:'', duration:90 };
  it('uses an existing album id without another lookup', async () => {
    const enrich = vi.spyOn(kugouApi, 'getSongEnrichedMeta').mockResolvedValue(null);
    expect((await resolveAlbumFromSong({ ...song, albumId:'100' }))?.albumId).toBe('100');
    expect(enrich).not.toHaveBeenCalled();
  });
  it('recovers a missing album id from the matching recording', async () => {
    vi.spyOn(kugouApi, 'getSongEnrichedMeta').mockResolvedValue(null);
    vi.spyOn(kugouApi, 'searchSongs').mockResolvedValue({ songs: [
      { ...song, hash:'other', albumId:'101' }, { ...song, albumId:'102' },
    ], total:2 });
    expect((await resolveAlbumFromSong(song))?.albumId).toBe('102');
  });
});
