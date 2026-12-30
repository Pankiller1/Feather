import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, createSSRApp, ssrContextKey, type Component } from 'vue';
import { renderToString } from 'vue/server-renderer';
import DesktopRightInspector from '@/desktop/DesktopRightInspector.vue';
import DesktopContextMenu from '@/desktop/DesktopContextMenu.vue';
import DesktopSongTable from '@/desktop/DesktopSongTable.vue';
import DesktopAudioFxPopover from '@/desktop/components/DesktopAudioFxPopover.vue';
import DesktopPlaybackOptionsPopover from '@/desktop/components/DesktopPlaybackOptionsPopover.vue';
import { usePlatformsStore } from '@/stores/platforms';
import { kugouApi } from '@/services/kugou/kugouEngine';
import DesktopSidebar from '@/desktop/DesktopSidebar.vue';
import DesktopSettingsView from '@/desktop/views/DesktopSettingsView.vue';
import DesktopPlatformSwitcher from '@/desktop/components/DesktopPlatformSwitcher.vue';
import DesktopLocalMusicView from '@/desktop/views/DesktopLocalMusicView.vue';
import { useDesktopLocalLibraryStore } from '@/desktop/desktopLocalLibraryStore';
import * as cover from '@/desktop/desktopCoverHydrator';
import { useDesktopStore } from '@/desktop/desktopState';
import { useSettingsStore } from '@/stores/settings';
import { useAccountsStore, type AccountProfile } from '@/stores/accounts';
import { usePlayerStore } from '@/stores/player';
import * as cache from '@/services/playback/playlistSnapshotCache';
import { activateMusicScope, type MusicPlatform } from '@/services/providers/context';
import { MESSAGES } from '@/i18n/messages';

vi.mock('vue-router', async (original) => ({
  ...await original<typeof import('vue-router')>(),
  useRoute: () => ({ path: '/home', query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

let pinia: ReturnType<typeof createPinia>;
const renderer = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
});
let unmount: (() => void) | undefined;

function mountSetup<T>(component: Component, props = {}) {
  vi.stubGlobal('window', new EventTarget());
  const app = renderer.createApp({ ...component, render: () => null }, props).use(pinia).provide(ssrContextKey, {});
  const vm = app.mount({});
  unmount = () => app.unmount();
  return (vm.$ as unknown as { setupState: T }).setupState;
}

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = 'zh-CN';
  useDesktopStore().windowState.platform = 'macos';
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  activateMusicScope('kugou', '');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Desktop platform navigation', () => {
  it('updates sidebar search terms when switching platforms with settings open', () => {
    const view = mountSetup<{ searchQuery: string; searchResults: { id: string }[] }>(DesktopSettingsView);
    const findsSidebar = (query: string) => {
      view.searchQuery = query;
      return view.searchResults.some(item => item.id === 'sidebar');
    };
    expect(findsSidebar('私人 FM')).toBe(true);
    activateMusicScope('netease', '');
    expect(findsSidebar('私人 FM')).toBe(false);
    expect(findsSidebar('每日精选')).toBe(false);
    expect(findsSidebar('每日推荐')).toBe(true);
    activateMusicScope('kugou', '');
    expect(findsSidebar('每日精选')).toBe(true);
  });

  it('preserves KuGou navigation, keeping only supported routes visible in NetEase', async () => {
    const accounts = useAccountsStore();
    accounts.accounts = [{ userid: '1', nickname: 'Local test', token: 'dummy' } as AccountProfile];
    accounts.activeUserId = '1';
    const render = () => renderToString(createSSRApp(DesktopSidebar).use(pinia));
    const kugou = await render();
    expect(kugou).toContain('data-platform-switcher');
    expect(kugou).toContain('酷狗音乐');
    expect(kugou).toContain('data-desktop-search');
    expect(kugou).toContain('data-sidebar-playlists-section');
    expect(kugou).toContain('每日精选');

    activateMusicScope('netease', '');
    const pending = await render();
    for (const label of ['网易云音乐', '主页', '本地音乐', '偏好设置', 'data-desktop-search', '每日推荐', '资料库']) expect(pending).toContain(label);
    for (const label of ['私人 FM', 'data-sidebar-playlists-section', '排行榜', '酷狗音乐', '扩展插件']) {
      expect(pending).not.toContain(label);
    }
    activateMusicScope('kugou', '1');
    expect(await render()).toContain('data-sidebar-playlists-section');
  });

  it.each(['zh-CN', 'zh-TW', 'en'] as const)('keeps the compact switcher accessible in %s', async locale => {
    activateMusicScope('netease', '');
    const labels = MESSAGES[locale];
    useSettingsStore().locale = locale;
    const compact = await renderToString(createSSRApp(DesktopPlatformSwitcher, { compact: true }).use(pinia));
    expect(compact).toContain('aria-haspopup="menu"');
    expect(compact).toContain(`aria-label="${labels['platforms.switch']} · ${labels['platforms.netease']}"`);
  });

  it('wraps keyboard focus, dismisses on Escape and only switches once to a different platform', async () => {
    const platform = usePlatformsStore();
    vi.spyOn(platform, 'switchPlatform').mockResolvedValue(true);
    const state = mountSetup<{
      trigger: unknown; menu: unknown; open: boolean;
      showMenu(): Promise<void>; onMenuKey(event: unknown): void; select(id: MusicPlatform): Promise<void>;
    }>(DesktopPlatformSwitcher, { compact: false });
    const choices = [{ focus: vi.fn() }, { focus: vi.fn() }];
    const trigger = { focus: vi.fn(), getBoundingClientRect: () => ({ left: 10, bottom: 32, height: 24 }), offsetHeight: 24 };
    state.trigger = trigger;
    state.menu = { querySelector: () => choices[0], querySelectorAll: () => choices };
    await state.showMenu();
    expect(state.open).toBe(true);
    expect(choices[0].focus).toHaveBeenCalledOnce();
    const key = (key: string) => state.onMenuKey({ key, target: choices[0], preventDefault: vi.fn() });
    key('ArrowUp');
    expect(choices[1].focus).toHaveBeenCalledOnce();
    key('Escape');
    expect(state.open).toBe(false);
    expect(trigger.focus).toHaveBeenCalledOnce();
    await state.select('kugou');
    platform.switching = true;
    await state.select('netease');
    expect(platform.switchPlatform).not.toHaveBeenCalled();
    platform.switching = false;
    await state.select('netease');
    expect(platform.switchPlatform).toHaveBeenCalledExactlyOnceWith('netease');
  });

  it('ignores a pending quick-play request even after switching back to KuGou', async () => {
    const state = mountSetup<{ quickPlayPlaylist(pl: object): Promise<void> }>(DesktopSidebar);
    const play = vi.spyOn(usePlayerStore(), 'playQueue').mockResolvedValue();
    vi.spyOn(cache, 'readPlaylistSnapshot').mockResolvedValue({
      key: 'original', songs: [{ id: 'song' }], totalCount: 1, updatedAt: 0,
    } as cache.PlaylistSnapshot);
    const pending = state.quickPlayPlaylist({ id: 'original', isFavorite: true });
    activateMusicScope('netease', '');
    activateMusicScope('kugou', '');
    await pending;
    expect(play).not.toHaveBeenCalled();
  });

  it('retains local playback and favorites while hiding online track operations', async () => {
    const local = { id: 'local_1', hash: 'local_1', title: 'Track', artist: 'Local artist', album: 'Album', duration: 110, coverUrl: '' };
    const desktop = useDesktopStore();
    desktop.openContextMenu({ x: 50, y: 50, song: local, songs: [local], playlistContext: null });
    const menu = () => renderToString(createSSRApp(DesktopContextMenu).use(pinia));
    const table = () => renderToString(createSSRApp(DesktopSongTable, { songs: [local] }).use(pinia));
    expect(await menu()).toContain(MESSAGES['zh-CN']['desktop.ctx.comments']);
    expect(await table()).toContain('data-row-quick-comments');
    activateMusicScope('netease', '');
    const localMenu = await menu();
    const localTable = await table();
    for (const key of ['desktop.ctx.addToPlaylist', 'desktop.ctx.openArtist', 'desktop.ctx.comments', 'desktop.ctx.unblock'] as const) {
      expect(localMenu).not.toContain(MESSAGES['zh-CN'][key]);
    }
    expect(localMenu).toContain(MESSAGES['zh-CN']['desktop.ctx.playNext']);
    for (const text of ['data-row-quick-fav', 'data-row-quick-play-next', 'Local artist']) expect(localTable).toContain(text);
    for (const text of ['data-row-quick-comments', 'data-row-quick-add-playlist', 'data-row-quick-download']) {
      expect(localTable).not.toContain(text);
    }
  });

  it('keeps the equalizer, local effects, output and playback controls in local mode', async () => {
    const render = () => renderToString(createSSRApp(DesktopAudioFxPopover, { open: true }).use(pinia));
    expect(await render()).toContain('data-audiofx-tab="market"');
    activateMusicScope('netease', '');
    const fx = await render();
    expect(fx).not.toContain('data-audiofx-tab="market"');
    expect(fx).not.toContain('data-audiofx-song-grid');
    expect(fx).toContain('data-desktop-import-ir-btn');
    expect(fx).toContain('data-audiofx-tab="eq"');
    expect(fx).toContain('data-audiofx-output-pane');
    const options = await renderToString(createSSRApp(DesktopPlaybackOptionsPopover, { open: true }).use(pinia));
    expect(options).not.toContain(MESSAGES['zh-CN']['desktop.playback.qualityTitle']);
    expect(options).toContain('data-desktop-transition-controls');
  });

  it('allows cached and embedded cover art without sending local metadata to KuGou', async () => {
    activateMusicScope('netease', '');
    const local = useDesktopLocalLibraryStore();
    local.tracks = [{
      id: 'a', title: 'Song', album: 'Album', artist: 'Artist', duration: 80, sizeBytes: 1024,
      fileName: 'a.flac', contentUri: 'file:///a.flac', folder: '/', dateAdded: 0, format: 'flac', mimeType: 'audio/flac',
    }];
    vi.spyOn(local, 'ensureLoaded').mockResolvedValue();
    const hydrate = vi.spyOn(cover, 'hydrateLocalTrackCovers').mockResolvedValue({ matched: 0 });
    const html = await renderToString(createSSRApp(DesktopLocalMusicView).use(pinia));
    expect(html).not.toContain('data-local-match-covers-btn');
    mountSetup(DesktopLocalMusicView);
    await vi.waitFor(() => expect(hydrate).toHaveBeenCalledOnce());
    expect(hydrate.mock.calls[0][2]).toMatchObject({ allowOnline: false, maxOnlineLookups: 0 });
  });

  it('does not resolve comments for a local song with an old inspector selection', () => {
    activateMusicScope('netease', '');
    const desktop = useDesktopStore();
    desktop.openCommentsForSong({ id: 'local_1', hash: '', title: 'Track', artist: 'Local', album: '', duration: 90, coverUrl: '' });
    const search = vi.spyOn(kugouApi, 'searchSongs').mockResolvedValue({ songs: [], total: 0 });
    const state = mountSetup<{ tabs: { id: string }[] }>(DesktopRightInspector);
    expect(state.tabs.map(tab => tab.id)).toEqual(['lyrics', 'queue']);
    expect(desktop.inspectorTab).toBe('lyrics');
    expect(search).not.toHaveBeenCalled();
  });
});
