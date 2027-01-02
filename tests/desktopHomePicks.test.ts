import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { useDailyDislike } from '@/composables/useDailyDislike';
import DesktopHomeMemory from '@/desktop/components/DesktopHomeMemory.vue';
import { useHomeRecommendations } from '@/composables/useHomeRecommendations';
import { warmHomeFavorites } from '@/services/playback/homeFavorites';
import { echoSystem } from '@/native/echoSystem';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { readPlaylistSnapshot, writePlaylistSnapshot } from '@/services/playback/playlistSnapshotCache';
import { useAccountsStore, type AccountProfile } from '@/stores/accounts';
import { useNetworkStore } from '@/stores/network';
import { usePlayerStore } from '@/stores/player';
import { usePlaylistsStore } from '@/stores/playlists';
import { useSettingsStore } from '@/stores/settings';
import { useStatsStore } from '@/stores/stats';
import type { Song } from '@/types/music';
import { addListenedTrack } from '@/utils/listeningHistory';

const renderer = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
});
let unmount: () => void;
const now = new Date(2026, 6, 31, 23, 59, 50);
const old = new Date(2026, 3, 21);
const song = (id: number): Song => ({
  hash: 'h' + id, id: String(id), title: 'Track ' + id, mixSongId: id, artist: 'Band ' + id,
  duration: 210, coverUrl: '', album: '', addedAt: old.getTime(),
});

async function settle() {
  await vi.advanceTimersByTimeAsync(0);
  await nextTick();
}

function setup(includeMemory = true) {
  const accounts = useAccountsStore();
  accounts.accounts = ['a', 'b'].map(userid => ({ userid, token: 'mock' } as AccountProfile));
  accounts.activeUserId = 'a';
  const player = usePlayerStore();
  const stats = useStatsStore();
  const api = vi.spyOn(kugouApi, 'getSongRecommendations').mockImplementation(async id => [song(id + 20)]);
  let picks!: ReturnType<typeof useHomeRecommendations>;
  const app = renderer.createApp({
    setup() {
      picks = useHomeRecommendations(includeMemory);
      return () => null;
    },
  });
  app.mount({});
  unmount = () => app.unmount();
  return { accounts, player, stats, picks, api };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  setActivePinia(createPinia());
  useDailyDislike().resetForTest();
  const saved = new Map<string, unknown>();
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) => saved.get(key) ?? fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { saved.set(key, value); });
});
afterEach(() => {
  unmount?.();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Shared home recommendations', () => {
  it('loads phone picks before the library opens and rotates to the Android listening archive', async () => {
    const { stats, player, picks } = setup(false);
    await stats.hydrate('a','kugou',true);
    const list = { id:'fav', listId:'1', globalCollectionId:'fav', name:'喜欢', isFavorite:true, trackCount:1, coverUrl:'' };
    vi.spyOn(kugouApi,'getPlaylistTracksPaged').mockResolvedValue({
      songs:[song(2)], total:1, hasMore:false, pageSizeReturned:1,
    });
    await warmHomeFavorites([list], kugouApi, player, player.cloudFavoriteSongs, () => true);
    await settle();
    expect(picks.memory.value).toBeNull();
    expect(picks.seed.value?.song).toEqual(song(2));
    stats.recordSongPlay(song(4));
    stats.recordSongPlay(song(4));
    await settle();
    await picks.loadGroup(true);
    expect(picks.seed.value).toEqual({ song:expect.objectContaining({ mixSongId:4 }), weekly:2 });
    expect(picks.recommendations.value).toEqual([song(24)]);
  });

  it('does not let a late home request undo a favorite edit or populate another account', async () => {
    const { player } = setup(false);
    const list = { id:'fav', listId:'1', globalCollectionId:'', name:'喜欢', isFavorite:true, trackCount:1, coverUrl:'' };
    let done!: () => void;
    vi.spyOn(kugouApi,'getPlaylistTracksPaged').mockImplementation(() => new Promise(resolve => {
      done = () => resolve({ songs:[song(2)], total:1, hasMore:false, pageSizeReturned:1 });
    }));
    let current = true;
    await warmHomeFavorites([list], kugouApi, player, player.cloudFavoriteSongs, () => current);
    player.cloudFavoriteSongs = [song(3)];
    done();
    await settle();
    expect(player.cloudFavoriteSongs).toEqual([song(3)]);
    await warmHomeFavorites([list], kugouApi, player, player.cloudFavoriteSongs, () => current);
    current = false;
    done();
    await settle();
    expect(player.cloudFavoriteSongs).toEqual([song(3)]);
  });

  it('waits for the matching archive, rotates without starting playback and honors hidden tracks', async () => {
    const { stats, player, api, picks } = setup();
    const play = vi.spyOn(player, 'playQueue').mockResolvedValue();
    player.cloudFavoriteSongs = [song(1), song(2)];
    await settle();
    expect(api).not.toHaveBeenCalled();
    expect(picks.memory.value).toBeNull();
    await stats.hydrate('a');
    await settle();
    expect(picks.seed.value?.song.mixSongId).toBe(1);
    expect(picks.memory.value).toMatchObject({ daysSinceAdded: 101 });
    expect(picks.recommendations.value).toEqual([song(21)]);
    await picks.loadGroup(true);
    expect(picks.seed.value?.song.mixSongId).toBe(2);
    expect(picks.recommendations.value).toEqual([song(22)]);
    expect(play).not.toHaveBeenCalled();
    useDailyDislike().dislikedKeySet.value = new Set(['h:H22', 'h:H2']);
    await settle();
    expect(picks.recommendations.value).toEqual([song(21)]);
    expect(picks.memory.value?.song).toEqual(song(1));
    player.cloudFavoriteSongs = [];
    await settle();
    expect(picks.seed.value).toBeUndefined();
    expect(picks.memory.value).toBeNull();
  });

  it('reuses the in-flight request and tries newly loaded favorites if it returns no songs', async () => {
    const { stats, player, api, picks } = setup();
    let finish!: (list: Song[]) => void;
    api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await stats.hydrate('a');
    stats.recordSongPlay(song(1));
    stats.recordSongPlay(song(1));
    await settle();
    player.cloudFavoriteSongs = [song(2)];
    await settle();
    expect(api).toHaveBeenCalledExactlyOnceWith(1);
    finish([]);
    await settle();
    expect(api).toHaveBeenCalledTimes(2);
    expect(picks.seed.value?.song.mixSongId).toBe(2);
    expect(picks.recommendations.value).toEqual([song(22)]);
  });

  it('drops late network results when switching accounts, expiring and logging in again', async () => {
    const { accounts, stats, player, api, picks } = setup();
    let finish!: (list: Song[]) => void;
    api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await stats.hydrate('a');
    player.cloudFavoriteSongs = [song(1)];
    await settle();
    expect(picks.loading.value).toBe(true);
    accounts.activeUserId = 'b';
    await settle();
    expect(picks.memory.value).toBeNull();
    expect(picks.loading.value).toBe(false);
    await stats.hydrate('b');
    player.cloudFavoriteSongs = [song(2)];
    await settle();
    finish([song(88)]);
    await settle();
    expect(picks.recommendations.value).toEqual([song(22)]);
    accounts.markSessionExpired();
    expect(picks.memory.value).toBeNull();
    expect(picks.recommendations.value).toEqual([]);
    accounts.clearSessionExpired();
    await settle();
    expect(picks.recommendations.value).toEqual([song(22)]);
  });

  it('updates the reason without refetching, and only counts actual plays in the memory caption', async () => {
    const { stats, player, api, picks } = setup();
    await stats.hydrate('a');
    const earlier = addListenedTrack(undefined, song(7), 1, old);
    stats.listenedTracks.h7 = addListenedTrack(earlier, song(7), 2, old);
    player.cloudFavoriteSongs = [song(1), song(7)];
    await settle();
    const memory = picks.memory.value!;
    expect(memory).toMatchObject({ daysAway: 101, count: 2 });
    stats.recordSongPlay(song(1));
    stats.recordSongPlay(song(1));
    await settle();
    expect(picks.seed.value?.weekly).toBe(2);
    expect(api).toHaveBeenCalledTimes(1);
    stats.recordSongPlay(song(7));
    await settle();
    expect(picks.memory.value).toEqual(memory);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(picks.memory.value).toBeNull();
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'zh-CN';
    const render = (value: typeof memory) => renderToString(createSSRApp(DesktopHomeMemory, { memory: value }).use(pinia));
    expect(await render(memory)).toContain('在 Feather 听过 2 次，上次是 101 天前');
    const fallback = await render({ song: song(1), daysSinceAdded: 101 });
    expect(fallback).toContain('101 天前收藏');
    expect(fallback).not.toContain('上次');
  });

  it('uses the new favorite date even when the source playlist is old, including after cache reload', async () => {
    const { stats, player, picks } = setup();
    const playlists = usePlaylistsStore();
    const list = { id: 'fav', listId: '1', globalCollectionId: 'fav', name: '喜欢', isFavorite: true, trackCount: 1, coverUrl: '' };
    const original = { ...song(1), fileId: 10 };
    const source = { ...song(2), fileId: 20 };
    const ok = { status: 200, body: { status: 1 } };
    vi.spyOn(kugouApi, 'addTracksToPlaylist').mockResolvedValue(ok);
    vi.spyOn(kugouApi, 'removeTracksFromPlaylist').mockResolvedValue(ok);
    vi.spyOn(kugouApi, 'getUserPlaylists').mockResolvedValue([list]);
    vi.spyOn(kugouApi, 'getPlaylistTracksPaged').mockResolvedValue({ songs: [], total: 0, hasMore: false, pageSizeReturned: 0 });
    await stats.hydrate('a');
    await writePlaylistSnapshot('fav', [original]);
    await player.syncFavoritesFromPlaylist('1', [original], 'fav');
    await player.toggleFavorite(source);
    await playlists.addSongsToPlaylist(list, [song(3), song(3)]);
    await settle();
    expect(player.cloudFavoriteSongs).toHaveLength(3);
    expect(picks.memory.value?.song).toEqual(original);
    await playlists.removeSongsFromPlaylist(list, [original]);
    await settle();
    expect(picks.memory.value).toBeNull();
    const cached = await readPlaylistSnapshot('fav');
    expect(cached?.songs).toHaveLength(2);
    expect(cached?.songs.every(s => !s.fileId && s.addedAt === now.getTime() / 1000)).toBe(true);
    await player.syncFavoritesFromPlaylist('1', cached!.songs, 'fav');
    await settle();
    expect(picks.memory.value).toBeNull();
    expect(source.fileId).toBe(20);
  });

  it('recovers after an offline start and limits the same-artist fallback on service failure', async () => {
    const { stats, player, api, picks } = setup();
    const network = useNetworkStore();
    network.setOnline(false);
    await stats.hydrate('a');
    player.cloudFavoriteSongs = Array.from({ length: 80 }, (_, index) => ({ ...song(index + 1), artist: 'Band' }));
    await settle();
    expect(api).not.toHaveBeenCalled();
    api.mockRejectedValue(new Error('unavailable'));
    network.setOnline(true);
    await settle();
    expect(picks.recommendations.value).toHaveLength(20);
    expect(picks.recommendations.value[0].mixSongId).toBe(2);
    expect(picks.loading.value).toBe(false);
  });
});
