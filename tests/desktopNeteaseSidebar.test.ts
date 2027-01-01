import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, createSSRApp, ssrContextKey } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DesktopSidebar from '@/desktop/DesktopSidebar.vue';
import DesktopSettingsView from '@/desktop/views/DesktopSettingsView.vue';
import NeteaseSidebarPlaylists from '@/desktop/netease/NeteaseSidebarPlaylists.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { useNeteaseStore } from '@/stores/netease';
import { useSettingsStore } from '@/stores/settings';
import { usePlatformsStore } from '@/stores/platforms';
import { activateMusicScope } from '@/services/providers/context';
import { neteaseCatalog } from '@/services/netease/catalog';
import type { PlaylistSummary } from '@/types/music';

const list: PlaylistSummary = {
  id: '10', globalCollectionId: '10', name: 'Test list', trackCount: 12, coverUrl: '', isOwner: true, createUserId: '8',
};
const favorite = { ...list, id: '11', globalCollectionId: '11', isFavorite: true };
const collected = { ...list, id: '12', globalCollectionId: '12', name: 'Saved', isOwner: false, createUserId: '7' };
const lists = [list, favorite, collected];
let pinia: ReturnType<typeof createPinia>;
let router: ReturnType<typeof createRouter>;
const render = () => renderToString(createSSRApp(DesktopSidebar).use(pinia).use(router));

beforeEach(async () => {
  pinia = createPinia();
  setActivePinia(pinia);
  activateMusicScope('netease', '8');
  useNeteaseStore().profile = { userId: '8', nickname: 'Owner', avatar: '' };
  useDesktopStore().windowState.platform = 'macos';
  useSettingsStore().locale = 'zh-CN';
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { name: 'home', path: '/home', component: DesktopSidebar },
      { name: 'playlist', path: '/playlist/:id', component: DesktopSidebar },
    ],
  });
  await router.push('/home');
  vi.spyOn(neteaseCatalog, 'getUserPlaylists').mockResolvedValue(lists);
});

afterEach(() => {
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
});

it('offers only supported sidebar destinations in each platform’s appearance settings', async () => {
  const renderSettings = () => renderToString(createSSRApp(DesktopSettingsView).use(pinia).use(router));
  const netease = await renderSettings();
  expect(netease).toContain('侧边栏布局与置顶 · 网易云音乐');
  expect(netease).toContain('每日推荐');
  expect(netease).toContain('私人漫游');
  const sidebar = await render();
  for (const label of ['私人漫游', '排行榜', '新歌速递', '听歌档案', '回响卡片']) {
    expect(sidebar).toContain(label);
    expect(netease).toContain(label);
  }
  expect(sidebar).toContain('发现栏目设置');
  expect(sidebar).not.toContain('最近播放');
  expect(netease).not.toContain('每日精选');
  expect(Array.from(netease.matchAll(/data-sidebar-toggle-item="([^"]+)"/g), m => m[1]))
    .toEqual(['home', 'daily', 'roam', 'rankings', 'new-songs', 'library', 'mixes', 'local', 'record', 'echo-cards', 'playlists']);

  activateMusicScope('kugou', '');
  const kugou = await renderSettings();
  expect(kugou).toContain('侧边栏布局与置顶 · 酷狗音乐');
  expect(kugou).toContain('每日精选');
  expect(kugou).toContain('data-sidebar-toggle-item="fm"');
  expect(kugou).toContain('data-sidebar-toggle-item="echo-cards"');
  expect(kugou).toContain('私人 FM');
  expect(kugou).not.toContain('data-sidebar-toggle-item="roam"');
});

describe('NetEase sidebar playlists', () => {
  it('shows personal playlists only in the expanded, enabled rail of the signed-in platform', async () => {
    const marker = 'data-netease-sidebar-playlists';
    expect(await render()).toContain(marker);
    useDesktopStore().sidebarCollapsed = true;
    expect(await render()).not.toContain(marker);
    useDesktopStore().sidebarCollapsed = false;
    useSettingsStore().desktopHiddenSidebarItems = ['playlists'];
    expect(await render()).not.toContain(marker);
    useSettingsStore().desktopHiddenSidebarItems = [];
    usePlatformsStore().switching = true;
    expect(await render()).not.toContain(marker);
    usePlatformsStore().switching = false;
    useNeteaseStore().expired = true;
    expect(await render()).not.toContain(marker);
    useNeteaseStore().expired = false;
    activateMusicScope('kugou', '8');
    expect(await render()).not.toContain(marker);
  });

  it.each([['zh-CN', '我喜欢的音乐'], ['zh-TW', '我喜歡的音樂'], ['en', 'Liked Songs']] as const)(
    'pins favorites, isolates controls and follows the current saved playlist in %s', async (locale, title) => {
      useSettingsStore().locale = locale;
      await useNeteaseLibraryStore().loadPlaylists();
      const html = await render();
      expect(html).toContain(title);
      expect(html.indexOf(title)).toBeLessThan(html.indexOf('Test list'));
      expect(html).toContain('data-netease-sidebar-create');
      expect(html).toContain('data-netease-sidebar-refresh');
      expect(html).not.toContain('data-netease-create-playlist');
      expect(html).not.toContain('data-netease-sidebar-playlist="12"');
      await router.push('/playlist/12');
      const detail = await render();
      expect(detail).toMatch(/data-netease-sidebar-playlist="12"[^>]*aria-current="page"/);
      expect(detail).not.toContain('data-netease-sidebar-playlist="11"');
      expect(detail).not.toContain('data-sidebar-playlists-section');
    },
  );

  it('coalesces a simultaneous page request, uses the cache and forces a fresh read on refresh', async () => {
    const renderer = createRenderer({
      createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
      insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
      parentNode: () => null, nextSibling: () => null,
    });
    const library = useNeteaseLibraryStore();
    const likes = vi.spyOn(library, 'refreshLikes').mockResolvedValue();
    const pending = library.loadPlaylists();
    const app = renderer.createApp({ ...NeteaseSidebarPlaylists, render: () => null })
      .use(pinia).use(router).provide(ssrContextKey, {});
    const vm = app.mount({});
    const state = (vm.$ as unknown as { setupState: {
      load(force?: boolean): Promise<void>; loading: boolean; failed: boolean;
    } }).setupState;
    try {
      await pending;
      await vi.waitFor(() => expect(state.loading).toBe(false), { interval: 1 });
      await state.load();
      expect(neteaseCatalog.getUserPlaylists).toHaveBeenCalledOnce();
      expect(likes).not.toHaveBeenCalled();
      vi.mocked(neteaseCatalog.getUserPlaylists).mockRejectedValueOnce(new Error('offline'));
      await state.load(true);
      expect(state.failed).toBe(true);
      expect(library.playlists).toEqual(lists);
      await state.load(true);
      expect(state.failed).toBe(false);
      expect(neteaseCatalog.getUserPlaylists).toHaveBeenCalledTimes(3);
      expect(likes).toHaveBeenCalledTimes(2);
      activateMusicScope('kugou', '8');
      await state.load(true);
      expect(neteaseCatalog.getUserPlaylists).toHaveBeenCalledTimes(3);
      expect(likes).toHaveBeenCalledTimes(2);
      expect(library.playlists).toEqual([]);
    } finally {
      app.unmount();
    }
  });
});
