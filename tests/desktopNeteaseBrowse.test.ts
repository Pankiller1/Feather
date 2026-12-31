import { createPinia, setActivePinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browseRequest, loadBrowsePage } from '@/desktop/netease/browse';
import NeteaseCharts from '@/desktop/netease/NeteaseCharts.vue';
import NeteaseTracks from '@/desktop/netease/NeteaseTracks.vue';
import DesktopNeteaseView from '@/desktop/views/DesktopNeteaseView.vue';
import { useNeteaseStore } from '@/stores/netease';
import { useSettingsStore } from '@/stores/settings';
import type { Song } from '@/types/music';
import {
  getPlaylistDetail, getPlaylistPage, getRecommendedPlaylists, neteaseCatalog, searchPlaylistPage,
} from '@/services/netease/catalog';

vi.mock('@/services/netease/catalog', () => ({
  getPlaylistDetail: vi.fn(),
  getPlaylistPage: vi.fn(),
  getRecommendedPlaylists: vi.fn(),
  searchPlaylistPage: vi.fn(),
  neteaseCatalog: {
    getUserPlaylists: vi.fn(),
    getEverydayRecommend: vi.fn(),
    searchSongs: vi.fn(),
    getHotSearchTabs: vi.fn(),
  },
}));
const song: Song = {
  platform: 'netease', id: '77', title: '<Test>', artist: 'Artist', album: 'Album',
  hash: '', duration: 191, coverUrl: '',
};
const playlist = { id: '42', globalCollectionId: '42', name: 'Travel', trackCount: 1201, coverUrl: '' };

beforeEach(() => {
  vi.resetAllMocks();
  setActivePinia(createPinia());
});

describe('NetEase desktop browsing', () => {
  it('loads public recommendations as a guest and requests personal catalog data only while signed in', async () => {
    vi.mocked(getRecommendedPlaylists).mockResolvedValue([playlist]);
    const open = (name: string, loggedIn: boolean) => loadBrowsePage(browseRequest({ name, params: {}, query: {} }), loggedIn);
    expect((await open('home', false)).playlists).toEqual([playlist]);
    await open('daily', false);
    await open('library', false);
    expect(neteaseCatalog.getUserPlaylists).not.toHaveBeenCalled();
    expect(neteaseCatalog.getEverydayRecommend).not.toHaveBeenCalled();
    vi.mocked(neteaseCatalog.getEverydayRecommend).mockResolvedValue([song]);
    vi.mocked(neteaseCatalog.getUserPlaylists).mockResolvedValue([playlist]);
    expect((await open('daily', true)).songs).toEqual([song]);
    expect((await open('library', true)).playlists).toEqual([playlist]);
  });

  it('shows featured charts with previews and keeps the remaining charts playable', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'zh-CN';
    const charts = [
      { ...playlist, name: '热歌榜', update: '更新14首', preview: [{ title: '<Song>', artist: 'Artist' }] },
      { ...playlist, id: '43', name: '古典榜', update: '每周更新', preview: [] },
    ];
    const html = await renderToString(createSSRApp(NeteaseCharts, { charts }).use(pinia));
    for (const text of ['热门榜单', '更新14首', '&lt;Song&gt;', '更多榜单', '每周更新', '播放 · 热歌榜', '播放 · 古典榜']) {
      expect(html).toContain(text);
    }
    expect(html.match(/data-desktop-cover-card/g)).toHaveLength(1);
  });

  it('restores a long playlist via its route page without requesting the full song list', async () => {
    vi.mocked(getPlaylistDetail).mockResolvedValue(playlist);
    vi.mocked(getPlaylistPage).mockResolvedValue({ songs: [song], total: 1201, hasMore: false });
    const request = browseRequest({ name: 'playlist', params: { id: '42' }, query: { page: '25' } });
    const result = await loadBrowsePage(request, false);
    expect(getPlaylistDetail).toHaveBeenCalledWith('42');
    expect(getPlaylistPage).toHaveBeenCalledWith('42', 25, 50);
    expect(result).toEqual({ detail: playlist, songs: [song], total: 1201, hasMore: false });
  });

  it('searches only the requested tab and restores page one on a malformed page', async () => {
    const search = (query: Record<string, string>) =>
      loadBrowsePage(browseRequest({ name: 'search', params: {}, query }), false);
    vi.mocked(neteaseCatalog.searchSongs).mockResolvedValue({ songs: [song], total: 31 });
    expect((await search({ q: ' test ', page: '-1' })).hasMore).toBe(true);
    expect(neteaseCatalog.searchSongs).toHaveBeenCalledWith('test', 1, 30);
    expect(searchPlaylistPage).not.toHaveBeenCalled();
    vi.mocked(searchPlaylistPage).mockResolvedValue({ playlists: [playlist], total: 31, hasMore: false });
    expect((await search({ q: 'test', tab: 'playlists', page: '2' })).hasMore).toBe(false);
    expect(searchPlaylistPage).toHaveBeenCalledWith('test', 2, 30);
    vi.mocked(neteaseCatalog.getHotSearchTabs).mockResolvedValue([{ title: '', items: [{ keyword: 'hit', rank: 1 }] }]);
    expect((await search({ q: '  ' })).hot?.[0].keyword).toBe('hit');
    expect(neteaseCatalog.searchSongs).toHaveBeenCalledTimes(1);
  });

  it('displays absolute row numbers, escaped metadata and accessible playback actions', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'en';
    const html = await renderToString(createSSRApp(NeteaseTracks, { songs: [song], offset: 1200, activeIndex: -1 }).use(pinia));
    expect(html).toContain('1201');
    expect(html).toContain('&lt;Test&gt;');
    expect(html).toContain('3:11');
    expect(html).toContain('data-netease-play');
    expect(html).toContain('data-netease-enqueue');
    expect(html).toContain('data-netease-play-next');
    expect(html).toContain('aria-label="Play · &lt;Test&gt;"');
    const active = await renderToString(createSSRApp(NeteaseTracks, { songs: [song], offset: 1200, activeIndex: 0 }).use(pinia));
    expect(active).toContain('aria-current="true"');
    expect(active).toContain('dt-eq-wave');
  });

  it('prompts guests and expired accounts on private pages without showing account details', async () => {
    const pinia = createPinia();
    const account = useNeteaseStore(pinia);
    const router = createRouter({
      history: createMemoryHistory(),
      routes: ['daily', 'library'].map(name => ({ name, path: '/' + name, component: DesktopNeteaseView })),
    });
    useSettingsStore(pinia).locale = 'en';
    const render = () => renderToString(createSSRApp(DesktopNeteaseView).use(pinia).use(router));
    await router.push('/daily');
    const guest = await render();
    expect(guest).toContain('data-netease-login-cta');
    expect(guest).toContain('Sign in with QR');
    await router.push('/library');
    account.profile = { userId: '12', nickname: 'TestUser', avatar: '' };
    account.expired = true;
    const expired = await render();
    expect(expired).toContain('Your session expired');
    expect(expired).not.toContain('TestUser');
    expect(expired).not.toContain('data-netease-create-playlist');
    account.expired = false;
    const signedIn = await render();
    expect(signedIn).not.toContain('data-netease-login-cta');
    expect(signedIn).toContain('data-netease-create-playlist');
  });
});
