import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import { createRenderer, nextTick, ssrContextKey, type Component } from 'vue';
import DesktopAlbumView from '@/desktop/views/DesktopAlbumView.vue';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import DesktopSettingsView from '@/desktop/views/DesktopSettingsView.vue';
import type { SettingTarget } from '@/desktop/desktopSettingSearch';
import { useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { kugouApi } from '@/services/kugou/kugouEngine';
import type { Song } from '@/types/music';

vi.mock('vue-router', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-router')>(),
  useRoute: () => ({ params: { id: 'album' }, query: {} }),
  useRouter: () => ({}),
}));

// Run real component setup, lifecycle and watchers without requiring a DOM or drawing the canvas.
const renderer = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
});
let unmount: (() => void) | undefined;
function mountSetup<T>(component: Component, pinia: ReturnType<typeof createPinia>) {
  const app = renderer.createApp({ ...component, render: () => null }).use(pinia).provide(ssrContextKey, {});
  const vm = app.mount({});
  unmount = () => app.unmount();
  return (vm.$ as unknown as { setupState: T }).setupState;
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Desktop preference, album and stage interactions', () => {
  it('opens the engine drawer and focuses the matching setting without activating it', async () => {
    const pinia = createPinia();
    const settings = useSettingsStore(pinia);
    settings.volumeLeveling = false;
    const view = mountSetup<{
      searchQuery: string; searchResults: SettingTarget[]; activeCategory: string; engineExpanded: boolean;
      settingsRoot: unknown; revealSetting: (result: SettingTarget) => Promise<void>;
    }>(DesktopSettingsView, pinia);
    vi.stubGlobal('window', Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) }));
    const row = { scrollIntoView: vi.fn(), classList: { add: vi.fn() }, focus: vi.fn(), matches: () => false };
    const querySelector = vi.fn(() => row);
    view.settingsRoot = { querySelector };
    view.searchQuery = '输出设备';
    expect(view.engineExpanded).toBe(false);
    await view.revealSetting(view.searchResults[0]);
    expect(view.searchQuery).toBe('');
    expect(view.activeCategory).toBe('playback');
    expect(view.engineExpanded).toBe(true);
    expect(querySelector).toHaveBeenCalledWith('[data-setting="outputDevice"]');
    expect(row.classList.add).toHaveBeenCalledWith('dt-setting-found');
    expect(row.focus).toHaveBeenCalledWith({ preventScroll: true });
    view.searchQuery = 'LUFS';
    await view.revealSetting(view.searchResults[0]);
    expect(settings.volumeLeveling).toBe(false);
    expect(querySelector).toHaveBeenLastCalledWith('[data-setting="loudnessTitle"]');
  });

  it('keeps release date, duration and album order independent of the track filter', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'en';
    const play = vi.spyOn(usePlayerStore(pinia), 'playQueue').mockResolvedValue(undefined);
    const songs = ['One', 'Two', 'Three'].map((title, i): Song => ({
      id: title, title, hash: '', album: 'Record', artist: 'Band', coverUrl: '', duration: [3600, 120, 3][i],
    }));
    vi.spyOn(kugouApi, 'getAlbumDetail').mockResolvedValue({
      id: 'album', name: 'Record', artist: 'Band', coverUrl: '', language: 'English', publishDate: '2024-01-02', songs,
    });
    const view = mountSetup<{
      filterQuery: string; filteredSongs: Song[]; subtitleMeta: string; releaseBadge: string;
      playAlbum: (song?: Song) => void;
    }>(DesktopAlbumView, pinia);
    await nextTick();
    view.filterQuery = 'two';
    expect(view.filteredSongs).toHaveLength(1);
    expect(view.releaseBadge).toContain('January 2, 2024');
    expect(view.subtitleMeta).toBe('English · 1h 2m 3s');
    view.playAlbum(view.filteredSongs[0]);
    expect(play).toHaveBeenCalledWith(songs, 1, 'sequence');
    view.playAlbum();
    expect(play).toHaveBeenLastCalledWith(songs, 0, 'sequence');
  });

  it('lists only checked stages in order without interrupting a hidden active stage', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    const pinia = createPinia();
    const settings = useSettingsStore(pinia);
    settings.locale = 'zh-CN';
    const desktop = useDesktopStore(pinia);
    desktop.openImmersive('ktv');
    const stage = mountSetup<{
      stageModes: { id: string }[]; activeStageModeLabel: string; stageModeMenuOpen: boolean;
      toggleStageModeMenu(): void; selectStageMode(mode: string): void;
    }>(DesktopImmersiveStage, pinia);
    const ids = () => stage.stageModes.map(mode => mode.id);
    const escape = () => window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    settings.desktopStageLayout.reverse();
    for (const mode of settings.desktopStageLayout) mode.quick = ['studio', 'theater'].includes(mode.id);
    stage.toggleStageModeMenu();
    expect(stage.stageModeMenuOpen).toBe(true);
    expect(ids()).toEqual(['theater', 'studio']);
    expect(desktop.immersiveMode).toBe('ktv');
    expect(stage.activeStageModeLabel).toBe('音你而在');
    escape();
    expect(stage.stageModeMenuOpen).toBe(false);
    expect(desktop.immersiveOpen).toBe(true);
    stage.toggleStageModeMenu();
    for (const mode of settings.desktopStageLayout) mode.quick = false;
    await nextTick();
    expect(ids()).toEqual([]);
    expect(stage.stageModeMenuOpen).toBe(false);
    stage.toggleStageModeMenu();
    expect(stage.stageModeMenuOpen).toBe(false);
    expect(desktop.immersiveMode).toBe('ktv');
    for (const mode of settings.desktopStageLayout) mode.quick = ['covers', 'vinyl'].includes(mode.id);
    stage.toggleStageModeMenu();
    expect(stage.stageModeMenuOpen).toBe(true);
    expect(ids()).toEqual(['covers', 'vinyl']);
    stage.selectStageMode('covers');
    await nextTick();
    expect(stage.stageModeMenuOpen).toBe(false);
    expect(desktop.immersiveMode).toBe('covers');
    expect(stage.activeStageModeLabel).toBe('一眼万年');
    stage.toggleStageModeMenu();
    stage.selectStageMode('vinyl');
    expect(stage.activeStageModeLabel).toBe('独家记忆');
  });

  it('keeps controls visible for keyboard focus, open popovers and drags, then restarts the idle timer', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    const pinia = createPinia();
    useDesktopStore(pinia).immersiveOpen = true;
    const stage = mountSetup<{
      stageRootRef: { contains: () => boolean }; hudVisible: boolean; wakeHud: () => void;
      stageAudioFxOpen: boolean; stageLyricAppearanceOpen: boolean; stageModeMenuOpen: boolean;
      scrubbing: boolean; beginStagePointer: () => void;
    }>(DesktopImmersiveStage, pinia);
    vi.stubGlobal('document', { activeElement: {} });
    let focused = true;
    stage.stageRootRef = { contains: () => focused };
    vi.advanceTimersByTime(3500);
    expect(stage.hudVisible).toBe(true);
    focused = false;
    stage.wakeHud();
    vi.advanceTimersByTime(3000);
    expect(stage.hudVisible).toBe(false);

    for (const hold of ['stageAudioFxOpen', 'stageLyricAppearanceOpen', 'stageModeMenuOpen', 'scrubbing'] as const) {
      stage[hold] = true;
      await nextTick();
      vi.advanceTimersByTime(4000);
      expect(stage.hudVisible).toBe(true);
      stage[hold] = false;
      await nextTick();
      vi.advanceTimersByTime(2999);
      expect(stage.hudVisible).toBe(true);
      vi.advanceTimersByTime(1);
      expect(stage.hudVisible).toBe(false);
    }

    stage.beginStagePointer();
    await nextTick();
    vi.advanceTimersByTime(4000);
    expect(stage.hudVisible).toBe(true);
    window.dispatchEvent(new Event('pointerup'));
    await nextTick();
    vi.advanceTimersByTime(3000);
    expect(stage.hudVisible).toBe(false);
  });
});
