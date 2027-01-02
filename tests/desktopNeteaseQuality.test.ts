import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, createSSRApp, ssrContextKey, type Component } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { usePlayerStore } from '@/stores/player';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { useUiStore } from '@/stores/ui';
import { useSettingsStore } from '@/stores/settings';
import { activateMusicScope } from '@/services/providers/context';
import DesktopPlaybackOptionsPopover from '@/desktop/components/DesktopPlaybackOptionsPopover.vue';
import DesktopAudioFxPopover from '@/desktop/components/DesktopAudioFxPopover.vue';
import DesktopSettingsView from '@/desktop/views/DesktopSettingsView.vue';
import DesktopRightInspector from '@/desktop/DesktopRightInspector.vue';
import DesktopPlayerDock from '@/desktop/DesktopPlayerDock.vue';
import DesktopMiniPlayer from '@/desktop/DesktopMiniPlayer.vue';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import DesktopContextMenu from '@/desktop/DesktopContextMenu.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import type { AudioQuality, Song } from '@/types/music';

vi.mock('vue-router', async original => ({
  ...await original<typeof import('vue-router')>(),
  useRouter: () => ({}),
  useRoute: () => ({ path: '/desktop/settings', query: {} }),
}));

const song: Song = {
  id: '123', hash: '', platform: 'netease', title: 'Demo', artist: 'Fixture', album: '', duration: 123, coverUrl: '',
};
let pinia: ReturnType<typeof createPinia>;
let player: ReturnType<typeof usePlayerStore>;
let dispose: (() => void) | undefined;
const render = (view: Component, props = {}) => renderToString(createSSRApp(view, props).use(pinia));
const renderer = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
});

function setup<T>(view: Component, props = {}) {
  const app = renderer.createApp({ ...view, render: () => null }, props).use(pinia).provide(ssrContextKey, {});
  dispose = () => app.unmount();
  return (app.mount({}).$ as unknown as { setupState: T }).setupState;
}

beforeEach(() => {
  activateMusicScope('netease', '7');
  pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = 'zh-CN';
  player = usePlayerStore();
  player.queue = [song];
  player.currentIndex = 0;
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  activateMusicScope('kugou', '');
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Desktop mini lyric card', () => {
  it('offers playback, volume, pin, restore and close with a song fallback', async () => {
    const html = await render(DesktopMiniPlayer);
    for (const label of ['上一曲', '播放 / 暂停', '下一曲', '关闭窗口']) {
      expect(html).toContain('aria-label="' + label + '"');
    }
    expect(html).not.toContain('type="range"');
    expect(html).toContain('data-mini-volume-hud');
    expect(html).toContain('aria-label="顺序循环"');
    expect(html.indexOf('顺序循环')).toBeLessThan(html.indexOf('data-mini-volume-hud'));
    expect(html).toContain('双指滑动、上下拖动');
    expect(html).toContain('窗口置顶');
    expect(html).toContain('恢复完整窗口');
    expect(html).toContain('Demo');
    expect(html).not.toContain('data-mini-favorite');
  });

  it('keeps the active line and nearby lyrics visible while paused', async () => {
    player.lyrics.lines = ['before', 'now', 'after', 'later', 'outside'].map((text, i) => ({
      text, startMs: i * 1000, endMs: (i + 1) * 1000,
    }));
    player.currentTimeMs = 1300;
    const html = await render(DesktopMiniPlayer);
    expect(html).toMatch(/data-mini-live-lyric[^]*?>now</);
    expect(html).toContain('before');
    expect(html).toContain('later');
    expect(html).not.toContain('outside');
  });
});

describe('Desktop NetEase library controls', () => {
  it('shows the same heart in the dock, inspector, immersive views and context menu', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.spyOn(useNeteaseLibraryStore(), 'isLiked').mockImplementation(s => s?.id === song.id);
    player.queue = [{ ...song }];
    const desktop = useDesktopStore();
    desktop.openInspector('lyrics');
    desktop.openContextMenu({ x: 4, y: 8, song });
    expect(await render(DesktopPlayerDock)).toMatch(/data-dock-favorite[^>]*aria-pressed="true"/);
    expect(await render(DesktopRightInspector)).toMatch(/data-inspector-favorite[^>]*aria-pressed="true"/);
    desktop.immersiveOpen = true;
    for (const mode of ['studio', 'vinyl'] as const) {
      desktop.immersiveMode = mode;
      expect(await render(DesktopImmersiveStage)).toMatch(/data-stage-favorite[^>]*aria-pressed="true"/);
    }
    const menu = await render(DesktopContextMenu);
    expect(menu).toMatch(/data-desktop-ctx-favorite[^>]*aria-pressed="true"/);
    expect(menu).toContain('data-desktop-ctx-add');
    expect(menu).not.toContain('data-desktop-ctx-download');
    expect(menu).not.toContain('DSP 诊断');
  });

  it('directs playlist actions to NetEase only for NetEase recordings', async () => {
    const ncm = vi.spyOn(useNeteaseLibraryStore(), 'openAdd').mockImplementation(() => {});
    const kg = vi.spyOn(useUiStore(), 'openAddToPlaylist').mockImplementation(() => {});
    const play = vi.spyOn(player, 'playSong').mockResolvedValue();
    const next = vi.spyOn(player, 'addToQueueNext').mockImplementation(() => {});
    vi.stubGlobal('window', new EventTarget());
    const menu = setup<{ addToPlaylist(): void; playNow(): void; playNext(): void }>(DesktopContextMenu);
    const desktop = useDesktopStore();
    const gray = { ...song, isGray: true };
    desktop.openContextMenu({ x: 4, y: 8, song: gray });
    menu.playNow();
    menu.playNext();
    expect(play).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    menu.addToPlaylist();
    expect(ncm).toHaveBeenCalledWith(gray);
    expect(desktop.contextMenu.open).toBe(false);
    desktop.openContextMenu({ x: 4, y: 8, song: { ...song, platform: undefined, resolvedUrl: 'file:///test.wav' } });
    menu.addToPlaylist();
    expect(ncm).toHaveBeenCalledTimes(1);
    expect(kg).not.toHaveBeenCalled();
    activateMusicScope('kugou', '7');
    const ku = { ...song, platform: 'kugou' as const, hash: 'testing' };
    desktop.openContextMenu({ x: 4, y: 8, song: ku });
    menu.addToPlaylist();
    expect(kg).toHaveBeenCalledWith([ku]);
    expect(ncm).toHaveBeenCalledTimes(1);
  });
});

describe('Desktop provider-specific quality controls', () => {
  it('separates the requested level from the stream that was actually returned', async () => {
    player.activeStreamQuality = '128';
    player.sourceTag = '网易云 · 较高 192k';
    player.qualityCapReason = '测试音质限制';
    for (const view of [DesktopPlaybackOptionsPopover, DesktopAudioFxPopover]) {
      const html = await render(view, { open: true });
      expect(html).toContain('网易云优先音质');
      expect(html).toContain('网易云 · 较高 192k');
      expect(html).toContain('测试音质限制');
      expect(html.match(/data-quality-option=/g)).toHaveLength(4);
      expect(html).toContain('data-quality-option="320" aria-pressed="true"');
      expect(html).not.toContain('手动切源');
      expect(html).not.toContain('诊断');
      expect(html).not.toContain('data-audiofx-song-grid');
    }
    const dock = await render(DesktopPlayerDock);
    expect(dock).toMatch(/data-dock-quality-btn[^>]*>\s*192k/);
    expect(dock).not.toContain('>本地<');
    useDesktopStore().openInspector('lyrics');
    const inspector = await render(DesktopRightInspector);
    expect(inspector).toContain('192k');
    expect(inspector).toContain('Fixture');
  });

  it('keeps local file controls and the equalizer without streaming choices', async () => {
    player.queue = [{ ...song, id: 'local:1', platform: undefined, resolvedUrl: 'file:///demo.wav' }];
    const options = await render(DesktopPlaybackOptionsPopover, { open: true });
    expect(options).not.toContain('data-quality-option=');
    expect(options).toContain('data-desktop-transition-controls');
    expect(await render(DesktopAudioFxPopover, { open: true })).toContain('data-audiofx-tab="eq"');
    expect(await render(DesktopPlayerDock)).toMatch(/data-dock-quality-btn[^>]*>\s*本地/);
  });

  it('shows the decoded stream in the dock and inspector while retaining the preferred level', async () => {
    player.sourceTag = '网易云 · 极高 320k';
    player.activeStreamQuality = '320';
    player.activeAudioSpec = {
      codec: 'MP3', sampleRate: 44100, bitDepth: 16, bitrateKbps: 192, channels: 2, outputSampleRate: 48000, trackSeq: 1,
    };
    useDesktopStore().openInspector('lyrics');
    expect(await render(DesktopPlayerDock)).toMatch(/data-dock-quality-btn[^>]*>\s*192k/);
    expect(await render(DesktopRightInspector)).toContain('192k');
    const html = await render(DesktopPlaybackOptionsPopover, { open: true });
    expect(html).toContain('192 kbps');
    expect(html).toContain('data-quality-option="320" aria-pressed="true"');
  });

  it('restores KuGou diagnostics, source controls and the active level when switching back', async () => {
    activateMusicScope('kugou', '7');
    player.queue = [{ ...song, platform: 'kugou', hash: 'test' }];
    player.activeStreamQuality = 'flac';
    player.sourceTag = 'FLAC';
    const options = await render(DesktopPlaybackOptionsPopover, { open: true });
    expect(options).toContain('手动切源');
    expect(options).toContain('诊断');
    expect(options).toContain('data-quality-option="flac" aria-pressed="true"');
    expect(options).not.toContain('网易云');
  });

  it('routes settings through the player and hides unsupported controls from search', () => {
    const apply = vi.spyOn(player, 'selectQualityForCurrentTrack').mockReturnValue(true);
    const view = setup<{
      searchQuery: string; searchResults: { id: string; label: string }[];
      setPreferredQuality: (q: AudioQuality) => void;
    }>(DesktopSettingsView);
    const kg = useSettingsStore().quality;
    view.setPreferredQuality('flac');
    expect(apply).toHaveBeenCalledWith('flac');
    expect(useSettingsStore().quality).toBe(kg);
    view.searchQuery = '网易云优先音质';
    expect(view.searchResults[0]?.label).toBe('网易云优先音质');
    view.searchQuery = '音源排序';
    expect(view.searchResults.some(item => item.id === 'sources')).toBe(false);
    view.searchQuery = '伴奏';
    expect(view.searchResults.some(item => item.id === 'songEffectsQuick')).toBe(false);
  });
});
