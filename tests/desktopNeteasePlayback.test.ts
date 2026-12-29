import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, reactive } from 'vue';
import { browseRequest } from '@/desktop/netease/browse';
import { useNeteasePlayback } from '@/desktop/netease/useNeteasePlayback';
import { activateMusicScope } from '@/services/providers/context';
import { neteaseCatalog } from '@/services/netease/catalog';
import type { Song } from '@/types/music';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

vi.mock('@/stores/player', () => ({ usePlayerStore: () => player }));
const player = reactive({
  queue: [] as Song[], currentSong: null as Song | null, currentIndex: -1,
  playSong: vi.fn(), playQueue: vi.fn(), togglePlay: vi.fn(), addToQueueNext: vi.fn(), appendToQueue: vi.fn(),
});
const songs: Song[] = Array.from({ length: 526 }, (_, i) => ({
  platform: 'netease', id: String(i + 1), title: 'Track ' + (i + 1),
  artist: 'Test', album: 'Fixture', duration: 123, hash: '', coverUrl: '',
}));
const visible = songs.slice(500);
let scope: ReturnType<typeof effectScope>;

function open(name = 'playlist', page = 11, tracks = visible) {
  const request = browseRequest({ name, params: { id: '23' }, query: { page: String(page), q: 'test' } });
  return scope.run(() => useNeteasePlayback(request, () => ({ songs: tracks, total: songs.length })))!;
}

beforeEach(() => {
  setActivePinia(createPinia());
  activateMusicScope('netease', 'user');
  player.currentSong = null;
  player.currentIndex = -1;
  scope = effectScope();
  vi.spyOn(neteaseCatalog, 'fetchAllPlaylistTracks').mockResolvedValue({ songs, total: songs.length });
  vi.spyOn(useUiStore(), 'showToast').mockImplementation(() => {});
});

afterEach(() => {
  scope.stop();
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('NetEase desktop playback actions', () => {
  it('uses absolute playlist positions, preserves duplicates and reuses the full queue on subsequent plays', async () => {
    const duplicate = songs.slice();
    duplicate[1] = visible[3];
    vi.mocked(neteaseCatalog.fetchAllPlaylistTracks).mockResolvedValue({ songs: duplicate, total: songs.length });
    const actions = open();
    await actions.play(3);
    expect(player.playQueue).toHaveBeenCalledWith(duplicate, 503, undefined);
    await actions.play();
    expect(player.playQueue).toHaveBeenLastCalledWith(duplicate, 0, 'sequence');
    await actions.play(undefined, true);
    // The player weights the first track using the full, playable queue.
    expect(player.playQueue).toHaveBeenLastCalledWith(duplicate, undefined, 'shuffle');
    expect(neteaseCatalog.fetchAllPlaylistTracks).toHaveBeenCalledTimes(1);
  });

  it('keeps daily and search queues scoped to the displayed songs', async () => {
    await open('search', 2).play(4);
    expect(player.playQueue).toHaveBeenCalledWith(visible, 4, undefined);
    await open('daily', 1).play();
    expect(player.playQueue).toHaveBeenLastCalledWith(visible, 0, 'sequence');
    expect(neteaseCatalog.fetchAllPlaylistTracks).not.toHaveBeenCalled();
  });

  it('starts a playlist from its card, omitting known unavailable rows without shifting a selected song', async () => {
    const blocked = { ...visible[0], isGray: true };
    const playable = visible.slice(1);
    const list = [blocked, ...playable];
    vi.mocked(neteaseCatalog.fetchAllPlaylistTracks).mockResolvedValue({ songs: list, total: list.length });
    await open('home', 1, []).play(undefined, false, {
      id: '31', globalCollectionId: '31', name: 'New playlist', coverUrl: '', trackCount: list.length,
    });
    expect(neteaseCatalog.fetchAllPlaylistTracks).toHaveBeenCalledWith(expect.objectContaining({ globalCollectionId: '31' }));
    expect(player.playQueue).toHaveBeenCalledWith(playable, 0, 'sequence');
    const daily = open('daily', 1, list);
    await daily.play(4);
    expect(player.playQueue).toHaveBeenLastCalledWith(playable, 3, undefined);
    await daily.play(0);
    daily.enqueue(0, true);
    expect(player.playQueue).toHaveBeenCalledTimes(2);
    expect(player.addToQueueNext).not.toHaveBeenCalled();
  });

  it('respects insert-single, toggles active playback and delegates next and append without catalog calls', async () => {
    useSettingsStore().desktopDoubleClickMode = 'insert-single';
    const actions = open();
    await actions.play(4);
    expect(player.playSong).toHaveBeenCalledWith(visible[4]);
    player.currentSong = visible[4];
    expect(actions.activeIndex.value).toBe(4);
    await actions.play(4);
    expect(player.togglePlay).toHaveBeenCalledOnce();
    actions.enqueue(0, true);
    actions.enqueue(1, false);
    expect(player.addToQueueNext).toHaveBeenCalledWith(visible[0]);
    expect(player.appendToQueue).toHaveBeenCalledWith(visible[1]);
    expect(player.playQueue).not.toHaveBeenCalled();
    expect(neteaseCatalog.fetchAllPlaylistTracks).not.toHaveBeenCalled();
  });

  it.each(['switch', 'cancel', 'unmount', 'skip'])('ignores late queue responses after %s', async reason => {
    let finish!: () => void;
    vi.mocked(neteaseCatalog.fetchAllPlaylistTracks).mockImplementation(({ onProgress }) => new Promise(resolve => {
      onProgress?.(songs.slice(0, 250), 526, false);
      finish = () => resolve({ songs, total: songs.length });
    }));
    const actions = open();
    const pending = actions.play(0);
    expect(actions.progress.value).toEqual({ loaded: 250, total: 526 });
    if (reason === 'switch') {
      activateMusicScope('kugou', 'user');
      activateMusicScope('netease', 'user');
    } else if (reason === 'cancel') actions.cancel();
    else if (reason === 'unmount') scope.stop();
    else player.currentIndex = 4;
    expect(vi.mocked(neteaseCatalog.fetchAllPlaylistTracks).mock.calls[0][0].signal?.aborted).toBe(true);
    finish();
    await pending;
    expect(player.playQueue).not.toHaveBeenCalled();
    expect(actions.progress.value).toBeUndefined();
  });

  it('follows a shifted track by ID and never plays a different track if it disappeared', async () => {
    vi.mocked(neteaseCatalog.fetchAllPlaylistTracks).mockResolvedValue({ songs: songs.slice(1), total: 525 });
    const actions = open();
    await actions.play(1);
    expect(player.playQueue).toHaveBeenLastCalledWith(songs.slice(1), 500, undefined);
    actions.reset();
    vi.mocked(neteaseCatalog.fetchAllPlaylistTracks).mockResolvedValue({ songs: songs.slice(0, 500), total: 500 });
    await actions.play(1);
    expect(player.playQueue).toHaveBeenCalledTimes(1);
    expect(useUiStore().showToast).toHaveBeenCalledOnce();
  });
});
