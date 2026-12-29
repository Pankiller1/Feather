import { createPinia, setActivePinia } from 'pinia';
import { createSSRApp, effectScope } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NeteaseTracks from '@/desktop/netease/NeteaseTracks.vue';
import NeteasePlaylistActions from '@/desktop/netease/NeteasePlaylistActions.vue';
import { browseRequest } from '@/desktop/netease/browse';
import { useNeteaseBrowsePage } from '@/desktop/netease/useNeteaseBrowsePage';
import { requestNetease } from '@/services/netease/bridge';
import * as catalog from '@/services/netease/catalog';
import { activateMusicScope } from '@/services/providers/context';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary, Song } from '@/types/music';

vi.mock('@/services/netease/bridge', () => ({ requestNetease: vi.fn() }));

const song: Song = {
  platform: 'netease', id: '14', title: '<Song>', artist: 'Artist', album: '',
  hash: '', duration: 120, coverUrl: '',
};
const mine: PlaylistSummary = {
  id: '30', globalCollectionId: '30', name: 'Mine', trackCount: 51, coverUrl: '', isOwner: true, createUserId: '8',
};
const saved = { ...mine, id: '31', globalCollectionId: '31', isOwner: false, createUserId: '9' };
const liked = { ...mine, id: '32', globalCollectionId: '32', isFavorite: true };
const { neteaseCatalog } = catalog;

let pinia: ReturnType<typeof createPinia>;
let scope: ReturnType<typeof effectScope>;
let library: ReturnType<typeof useNeteaseLibraryStore>;
let router: ReturnType<typeof createRouter>;

function open(name = 'playlist', id = mine.id, page = '1') {
  const request = browseRequest({ name, query: { page }, params: { id } });
  return scope.run(() => useNeteaseBrowsePage(request, router))!;
}
function actions(playlist: PlaylistSummary, subscriptions: 'loading' | 'ready' | 'failed' = 'ready') {
  return renderToString(createSSRApp(NeteasePlaylistActions, { playlist, subscriptions }).use(pinia));
}
function tracks(playlist: PlaylistSummary, row = song) {
  return renderToString(createSSRApp(NeteaseTracks, {
    playlist, songs: [row], offset: 0, activeIndex: -1,
  }).use(pinia));
}

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  scope = effectScope();
  activateMusicScope('netease', '8');
  useNeteaseStore().profile = { userId: '8', nickname: 'Owner', avatar: '' };
  useSettingsStore().locale = 'en';
  library = useNeteaseLibraryStore();
  router = createRouter({ history: createMemoryHistory(), routes: [] });
  vi.spyOn(router, 'replace').mockResolvedValue();
  vi.spyOn(useUiStore(), 'showToast').mockImplementation(() => {});
  vi.spyOn(neteaseCatalog, 'getUserPlaylists').mockResolvedValue([mine, liked, saved]);
  vi.spyOn(catalog, 'getPlaylistDetail').mockResolvedValue(mine);
  vi.spyOn(catalog, 'getPlaylistPage').mockResolvedValue({ songs: [song], total: 51, hasMore: true });
  vi.mocked(requestNetease).mockImplementation(async op => op === 'likedIds' ? { ids: ['14'] } : { ok: true });
});

afterEach(() => {
  scope.stop();
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('NetEase library and playlist controls', () => {
  it('shows track management only for editable playlists and keeps unavailable songs removable', async () => {
    await library.refreshLikes();
    const html = await tracks(mine, { ...song, isGray: true });
    expect(html).toContain('data-netease-like');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Remove Favorite · &lt;Song&gt;"');
    expect(html).toContain('data-netease-add-to-playlist');
    expect(html).toContain('data-netease-remove-track');
    expect(html).not.toContain('data-netease-play-next');
    expect(await tracks(liked)).not.toContain('data-netease-remove-track');
    expect(await tracks(saved)).not.toContain('data-netease-remove-track');
    expect(await actions(mine)).toContain('data-netease-rename-playlist');
    expect(await actions(mine)).toContain('data-netease-delete-playlist');
    expect(await actions(liked)).not.toContain('data-netease-');
    expect(await actions({ ...mine, isSystem: true })).not.toContain('data-netease-');
    expect(await actions(saved)).not.toContain('data-netease-delete-playlist');
    expect(requestNetease).toHaveBeenCalledOnce();
  });

  it('lets guests discover saving and keeps subscription errors separate from the public playlist', async () => {
    vi.mocked(neteaseCatalog.getUserPlaylists).mockRejectedValueOnce(new Error('offline'));
    const view = open('playlist', saved.id);
    vi.mocked(catalog.getPlaylistDetail).mockResolvedValue(saved);
    expect(await actions(saved, 'loading')).not.toContain('data-netease-subscribe');
    await view.load();
    expect(view.result.value.songs).toEqual([song]);
    expect(view.failed.value).toBe(false);
    await vi.waitFor(() => expect(view.subscriptions.value).toBe('failed'), { interval: 1 });
    expect(await actions(saved, view.subscriptions.value)).toContain('data-netease-retry-subscription');
    await view.loadSubscriptions(true);
    expect(await actions(saved, view.subscriptions.value)).toContain('aria-pressed="true"');
    useNeteaseStore().expired = true;
    expect(await actions(saved, 'loading')).toContain('data-netease-subscribe');
    expect(await actions(mine)).not.toContain('data-netease-delete-playlist');
    expect(requestNetease).not.toHaveBeenCalled();
  });

  it('binds cards to the same playlist state and performs a remote refresh only when requested', async () => {
    const view = open('library');
    await view.load();
    library.openRename(mine);
    await library.submit({ name: 'Changed' });
    expect(view.result.value.playlists?.[0].name).toBe('Changed');
    await view.load();
    expect(neteaseCatalog.getUserPlaylists).toHaveBeenCalledOnce();
    await view.load(true);
    expect(neteaseCatalog.getUserPlaylists).toHaveBeenCalledTimes(2);
    expect(requestNetease).toHaveBeenCalledWith('likedIds');
  });

  it('ignores unrelated likes, cancels stale queue loads and navigates back from a deleted final page', async () => {
    const view = open('playlist', mine.id, '2');
    let finish!: () => void;
    const full = vi.spyOn(neteaseCatalog, 'fetchAllPlaylistTracks').mockImplementation(() =>
      new Promise(resolve => { finish = () => resolve({ songs: [], total: 0 }); }));
    await view.load();
    await library.toggleLike(song);
    expect(catalog.getPlaylistPage).toHaveBeenCalledOnce();
    const pending = view.play();
    vi.mocked(catalog.getPlaylistPage).mockResolvedValue({ songs: [], total: 50, hasMore: false });
    library.openRemove(mine, song);
    await library.submit();
    expect(full.mock.calls[0][0].signal?.aborted).toBe(true);
    finish();
    await pending;
    expect(router.replace).toHaveBeenCalledWith({ name: 'playlist', params: { id: '30' }, query: { page: '1' } });
    library.openDelete(mine);
    await library.submit();
    expect(router.replace).toHaveBeenLastCalledWith({ name: 'library' });
  });

  it('keeps an unrelated card loading while a like changes the favorites playlist', async () => {
    const view = open('library');
    await view.load();
    let finish!: () => void;
    const full = vi.spyOn(neteaseCatalog, 'fetchAllPlaylistTracks').mockImplementation(() =>
      new Promise(resolve => { finish = () => resolve({ songs: [], total: 0 }); }));
    const pending = view.play(undefined, false, mine);
    await library.toggleLike(song);
    expect(full.mock.calls[0][0].signal?.aborted).toBe(false);
    view.cancel();
    finish();
    await pending;
  });

  it('refreshes the liked playlist after a heart toggle and ignores late results after a platform switch', async () => {
    vi.mocked(catalog.getPlaylistDetail).mockResolvedValue(liked);
    const view = open('playlist', liked.id);
    await view.load();
    vi.mocked(catalog.getPlaylistPage).mockResolvedValue({ songs: [], total: 0, hasMore: false });
    await library.toggleLike(song);
    expect(catalog.getPlaylistPage).toHaveBeenCalledTimes(2);
    expect(view.result.value.songs).toHaveLength(0);
    vi.mocked(catalog.getPlaylistPage).mockResolvedValue({ songs: [song], total: 1, hasMore: false });
    const pending = view.load();
    activateMusicScope('kugou', '8');
    await pending;
    expect(view.result.value.songs).toHaveLength(0);
  });
});
