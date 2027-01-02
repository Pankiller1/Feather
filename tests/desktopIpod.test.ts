import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import DesktopIpodPlayer from '@/desktop/DesktopIpodPlayer.vue';
import DesktopIpodSpectrum from '@/desktop/components/DesktopIpodSpectrum.vue';
import { startWheelGesture, type WheelKey } from '@/desktop/ipodWheel';
import { miniDragWidth } from '@/desktop/miniSize';
import { useDesktopStore } from '@/desktop/desktopState';
import { buildPaletteFromSamples, hexToRgb, rgbToHsl } from '@/services/playback/coverPalette';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { echoPlayer } from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';

const bounds = { left: 27, top: 232, width: 146, height: 146 };
function point(degrees: number, radius = 52) {
  const angle = degrees * Math.PI / 180;
  return { pointerId: 1, clientX: 100 + radius * Math.cos(angle), clientY: 305 + radius * Math.sin(angle) };
}

describe('iPod click wheel', () => {
  const press = vi.fn();
  const turn = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    press.mockClear();
    turn.mockClear();
  });
  afterEach(() => { vi.useRealTimers(); });

  it.each<[WheelKey, number]>([['previous', 180], ['next', 0], ['up', -90], ['down', 90]])(
    'performs exactly one %s on release with minor pointer jitter', (key, angle) => {
      const wheel = startWheelGesture(key, point(angle), bounds, press, turn);
      wheel.move(point(angle + 3));
      expect(press).not.toHaveBeenCalled();
      wheel.release(point(angle + 2));
      expect(press).toHaveBeenCalledExactlyOnceWith(key);
      expect(turn).not.toHaveBeenCalled();
    },
  );

  it.each([1, -1])('tracks a whole turn in direction %i across ±π without skipping', (direction) => {
    const wheel = startWheelGesture('next', point(0), bounds, press, turn);
    for (let i = 1; i <= 72; i++) wheel.move(point(direction * i * 5));
    wheel.release(point(0));
    expect(turn.mock.calls.reduce((total, [step]) => total + step, 0)).toBe(direction * 100);
    expect(press).not.toHaveBeenCalled();
  });

  it.each([0.8, 1.6])('preserves volume sensitivity at scale %s', (scale) => {
    const radius = 52 * scale;
    const width = 146 * scale;
    const box = { left: 100 - width / 2, top: 305 - width / 2, width, height: width };
    const wheel = startWheelGesture('next', point(0, radius), box, press, turn);
    wheel.move(point(45, radius));
    wheel.release(point(90, radius));
    expect(turn.mock.calls.reduce((total, [step]) => total + step, 0)).toBe(25);
    expect(press).not.toHaveBeenCalled();
  });

  it('cancels volume repeat on rotation and ignores strokes through the hub', () => {
    const wheel = startWheelGesture('up', point(-90), bounds, press, turn);
    wheel.move(point(0, 0));
    wheel.move(point(90));
    vi.advanceTimersByTime(800);
    wheel.release(point(90));
    expect(turn.mock.calls.every(([steps]) => !steps)).toBe(true);
    expect(press).not.toHaveBeenCalled();
  });

  it('does not keep repeating after release or cancellation', () => {
    const wheel = startWheelGesture('down', point(90), bounds, press, turn);
    vi.advanceTimersByTime(600);
    expect(press).toHaveBeenCalledTimes(2);
    wheel.release(point(90));
    startWheelGesture('up', point(-90), bounds, press, turn).cancel();
    vi.advanceTimersByTime(1000);
    expect(press).toHaveBeenCalledTimes(2);
    expect(press).toHaveBeenLastCalledWith('down');
  });
});

describe('iPod case finish', () => {
  function preview() {
    const pinia = createPinia();
    const settings = useSettingsStore(pinia);
    settings.appearance = 'light';
    const player = usePlayerStore(pinia);
    player.queue = [{ id: '1', hash: '', title: 'Song', artist: '', album: '', duration: 180, coverUrl: 'art.jpg' }];
    player.currentIndex = 0;
    player.paletteCoverUrl = 'art.jpg';
    // A small red patch is more vivid than the main teal area.
    player.palette = buildPaletteFromSamples(['#168e79', '#168e79', '#168e79', '#ff0000'].map(hexToRgb));
    const render = () => renderToString(createSSRApp(DesktopIpodPlayer).use(pinia));
    return { player, settings, render };
  }

  it('uses the dominant artwork hue even with a fixed accent and keeps dark mode graphite', async () => {
    const { settings, render } = preview();
    settings.accentMode = 'apple-music-red';
    const metal = (await render()).match(/--ipod-metal:(#[\da-f]{6})/i)?.[1];
    expect(metal).toBeDefined();
    const hue = (hex: string) => rgbToHsl(hexToRgb(hex)).h;
    expect(Math.abs(hue(metal!) - hue('#168e79'))).toBeLessThan(2);

    settings.appearance = 'dark';
    const dark = await render();
    expect(dark).toContain('graphite');
    expect(dark).not.toContain('--ipod-metal');
  });

  it('keeps the silver case for missing, pending or monochrome artwork', async () => {
    const { player, render } = preview();
    player.queue[0].coverUrl = '';
    player.paletteCoverUrl = '';
    expect(await render()).not.toContain('--ipod-metal');

    player.queue[0].coverUrl = 'next.jpg';
    player.paletteCoverUrl = 'art.jpg';
    expect(await render()).not.toContain('--ipod-metal');

    player.paletteCoverUrl = 'next.jpg';
    player.palette = buildPaletteFromSamples([hexToRgb('#777777')]);
    expect(await render()).not.toContain('--ipod-metal');
  });
});

describe('desktop mini window synchronization', () => {
  beforeEach(() => { setActivePinia(createPinia()); });
  afterEach(() => {
    __setMeluneRuntimeForTest(null);
    vi.restoreAllMocks();
  });

  it('resizes from the corner in either axis and keeps the iPod zoom separate', async () => {
    expect(miniDragWidth('ipod', 200, 42, 84)).toBe(242);
    expect(miniDragWidth('ipod', 200, 0, -40)).toBe(180);
    expect(miniDragWidth('ipod', 200, 25, 0)).toBe(225);
    expect(miniDragWidth('ipod', 200, -110, -100)).toBe(160);
    expect(miniDragWidth('ipod', 200, 180, 400)).toBe(320);
    const desktop = useDesktopStore();
    await desktop.setMiniMode('ipod');
    desktop.resizeMini('ipod', 240);
    desktop.zoomMini(1);
    expect(desktop.miniWidths.ipod).toBe(250);
    await desktop.setMiniMode(null);
    await desktop.setMiniMode('ipod');
    expect(desktop.miniWidths.ipod).toBe(250);
    desktop.zoomMini(0);
    expect(desktop.miniWidths.ipod).toBe(200);
  });

  it('only resizes the active mini window and distinguishes live resize from the saved size', () => {
    __setMeluneRuntimeForTest('tauri');
    const desktop = useDesktopStore();
    const resize = vi.spyOn(tauriSystemBridge, 'resizeMini').mockResolvedValue(undefined);
    desktop.resizeMini('ipod', 222);
    desktop.windowState.miniMode = 'ipod';
    desktop.resizeMini('ipod', 225, false);
    desktop.resizeMini('ipod', 329);
    desktop.windowState.miniMode = 'compact';
    desktop.resizeMini('ipod', 250);
    desktop.resizeMini('compact', 950);
    expect(resize.mock.calls).toEqual([['ipod', 225, false], ['ipod', 320, true], ['compact', 816, true]]);
  });

  it('scales the lyric card independently and resets to its original size', async () => {
    expect(miniDragWidth('compact', 510, 0, 36)).toBe(612);
    expect(miniDragWidth('compact', 510, -150, 0)).toBe(408);
    expect(miniDragWidth('compact', 510, 500, 0)).toBe(816);
    const desktop = useDesktopStore();
    await desktop.setMiniMode('compact');
    desktop.zoomMini(1);
    expect(desktop.miniWidths.compact).toBe(544);
    await desktop.setMiniMode('ipod');
    desktop.zoomMini(-1);
    await desktop.setMiniMode('compact');
    expect(desktop.miniWidths.compact).toBe(544);
    desktop.zoomMini(0);
    expect(desktop.miniWidths).toEqual({ ipod: 190, compact: 510 });
  });

  it('offers a Feather close button instead of minimizing', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'zh-CN';
    const desktop = useDesktopStore(pinia);
    await desktop.setMiniMode('ipod');
    desktop.resizeMini('ipod', 240);
    const html = await renderToString(createSSRApp(DesktopIpodPlayer).use(pinia));
    expect(html).toMatch(/<button[^>]*title="关闭窗口"[^>]*aria-label="关闭窗口"/);
    expect(html).not.toContain('aria-label="最小化"');
  });

  it('starts on artwork and keeps 12 pixel columns in every playback state', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'zh-CN';
    const player = usePlayerStore(pinia);
    const render = () => renderToString(createSSRApp(DesktopIpodSpectrum).use(pinia));
    const levels = (html: string) => Array.from(html.matchAll(/--level:(\d+)/g), match => Number(match[1]));
    const idle = Array(12).fill(1);
    const empty = await render();
    expect(empty).toContain('暂无歌曲');
    expect(levels(empty)).toEqual(idle);

    player.queue = [{ id: '1', hash: '', title: '日落之前', artist: '回声乐队', album: '', duration: 180, coverUrl: 'art.jpg' }];
    player.currentIndex = 0;
    const ipod = await renderToString(createSSRApp(DesktopIpodPlayer).use(pinia));
    expect(ipod).toContain('title="双击查看歌曲信息和频谱"');
    expect(ipod).toContain('src="art.jpg"');
    expect(levels(ipod)).toHaveLength(0);

    player.isPlaying = true;
    player.audioSpectrum = [0, 0.5, 1, 0.5, ...Array(11).fill(0), 1];
    const playing = await render();
    expect(playing).toContain('日落之前');
    expect(playing).toContain('回声乐队');
    expect(levels(playing)).toEqual([1, 7, 4, ...Array(8).fill(1), 7]);
    for (let band = 0; band < 16; band++) {
      player.audioSpectrum = Array.from({ length: 16 }, (_, i) => i === band ? 1 : 0);
      expect(levels(await render()).filter(height => height === 7)).toHaveLength(1);
    }
    player.isBuffering = true;
    expect(levels(await render())).toEqual(idle);
    player.isBuffering = false;
    player.isPlaying = false;
    expect(levels(await render())).toEqual(idle);
  });

  it('shows restore and the current mode between the cover and wheel, using the shared player', async () => {
    const pinia = createPinia();
    const player = usePlayerStore(pinia);
    useSettingsStore(pinia).locale = 'zh-CN';
    vi.spyOn(echoPlayer, 'setRepeatOne').mockResolvedValue(undefined);
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    player.cyclePlayMode();
    expect(player.playMode).toBe('shuffle');
    for (const [mode, label] of [['shuffle', '随机播放'], ['sequence', '顺序循环'], ['repeat-one', '单曲循环']]) {
      expect(player.playMode).toBe(mode);
      const html = await renderToString(createSSRApp(DesktopIpodPlayer).use(pinia));
      const actions = html.split('class="ipod-actions"')[1]?.split('class="wheel"')[0];
      expect(actions).toContain('aria-label="恢复完整窗口"');
      expect(actions).toContain(`aria-label="${label}"`);
      expect(actions.match(/<button /g)).toHaveLength(2);
      player.cyclePlayMode('reverse');
    }
    expect(player.playMode).toBe('shuffle');
    expect(echoPlayer.setRepeatOne).toHaveBeenLastCalledWith(false);
  });

  it('keeps both mini layouts independent and returns to the full player', async () => {
    const desktop = useDesktopStore();
    await desktop.setMiniMode('ipod');
    expect(desktop.windowState.miniMode).toBe('ipod');
    expect(desktop.miniPlayerMode).toBe(true);
    await desktop.setMiniMode(null);
    expect(desktop.miniPlayerMode).toBe(false);
    await desktop.toggleMiniMode();
    expect(desktop.windowState.miniMode).toBe('compact');
    await desktop.toggleMiniMode();
    expect(desktop.miniPlayerMode).toBe(false);
  });

  it('persists the iPod pin preference and leaves compact mode independent', async () => {
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValueOnce({});
    const writes = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    const settings = useSettingsStore();
    await settings.hydrate();
    expect(settings.desktopIpodAlwaysOnTop).toBe(false);
    settings.desktopIpodAlwaysOnTop = true;
    await nextTick();
    const snapshot = writes.mock.calls.at(-1)![1];
    setActivePinia(createPinia());
    vi.mocked(echoSystem.kvGetJson).mockResolvedValueOnce(snapshot);
    const restored = useSettingsStore();
    await restored.hydrate();
    __setMeluneRuntimeForTest('tauri');
    const desktop = useDesktopStore();
    const command = vi.spyOn(tauriSystemBridge, 'setMiniMode').mockImplementation(async (miniMode) => ({
      maximized: false, fullscreen: false, platform: 'macos', miniMode,
    }));
    await desktop.setMiniMode('ipod');
    await desktop.setMiniMode(null);
    restored.desktopIpodAlwaysOnTop = false;
    await desktop.toggleMiniMode();
    expect(command.mock.calls).toEqual([['ipod', true], [null, false], ['compact', true]]);
  });

  it('keeps the iPod layout after native resize events and restores via tray state', async () => {
    __setMeluneRuntimeForTest('tauri');
    const desktop = useDesktopStore();
    const state = { maximized: false, fullscreen: false, platform: 'macos', miniMode: 'ipod' as const };
    const command = vi.spyOn(tauriSystemBridge, 'setMiniMode').mockResolvedValue(state);
    await Promise.all([desktop.setMiniMode('ipod'), desktop.setMiniMode('ipod')]);
    expect(command).toHaveBeenCalledExactlyOnceWith('ipod', false);
    desktop.windowState = { ...state };
    expect(desktop.miniPlayerMode).toBe(true);
    expect(desktop.windowState.miniMode).toBe('ipod');
    desktop.windowState = { ...state, miniMode: null };
    expect(desktop.miniPlayerMode).toBe(false);
  });
});
