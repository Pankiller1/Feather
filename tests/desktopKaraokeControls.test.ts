import { createPinia } from 'pinia';
import { createRenderer, createSSRApp, reactive, ssrContextKey } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import DesktopKaraokeControls from '@/desktop/components/DesktopKaraokeControls.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { activateMusicScope } from '@/services/providers/context';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';

function fixture() {
  const pinia = createPinia();
  useSettingsStore(pinia).locale = 'zh-CN';
  const player = usePlayerStore(pinia);
  const mix = reactive({ available: true, status: 'active', holding: false, vocal: 30, accompaniment: 100 });
  const hold = vi.fn((held: boolean) => { mix.holding = held; });
  const exit = vi.fn();
  const adjust = vi.fn();
  Object.defineProperty(player, 'karaoke', { configurable: true, value: mix });
  Object.assign(player, { holdKaraokeOriginal: hold, exitKaraoke: exit, setKaraokeMix: adjust });
  return { pinia, mix, hold, exit, adjust };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  activateMusicScope('kugou', '');
});

describe('Desktop karaoke', () => {
  it('only offers the microphone for eligible KuGou tracks on the KTV stage', async () => {
    vi.useFakeTimers();
    const { pinia, mix } = fixture();
    const desktop = useDesktopStore(pinia);
    const stage = () => renderToString(createSSRApp(DesktopImmersiveStage).use(pinia));
    desktop.openImmersive('ktv');
    expect(await stage()).toContain('data-karaoke-trigger');
    mix.available = false;
    expect(await stage()).not.toContain('data-karaoke-trigger');
    mix.available = true;
    activateMusicScope('netease', '');
    expect(await stage()).not.toContain('data-karaoke-trigger');
    activateMusicScope('kugou', '');
    desktop.immersiveMode = 'rain';
    expect(await stage()).not.toContain('data-karaoke-trigger');
  });

  it('reflects both gain values, custom mixes, temporary original, loading and retry', async () => {
    const { pinia, mix, adjust } = fixture();
    const panel = () => renderToString(createSSRApp(DesktopKaraokeControls, { open: true }).use(pinia));
    const initial = await panel();
    expect(initial.match(/data-karaoke-preset="(100|30|0)"/g)).toHaveLength(3);
    expect(initial).toContain('data-karaoke-preset="30" aria-pressed="true"');
    expect(initial).toContain('data-karaoke-slider="vocal" aria-label="人声音量" aria-valuetext="30%"');
    expect(initial).toContain('data-karaoke-slider="accompaniment" aria-label="伴奏音量" aria-valuetext="100%"');
    mix.accompaniment = 70;
    expect(await panel()).not.toContain('aria-pressed="true"');
    mix.holding = true;
    expect((await panel()).match(/aria-valuetext="100%"/g)).toHaveLength(2);
    mix.holding = false;
    mix.status = 'loading';
    expect(await panel()).toContain('取消');
    mix.status = 'unavailable';
    expect(await panel()).toContain('重试');
    expect(adjust).not.toHaveBeenCalled();
  });

  it('keeps the V shortcut with the panel closed and releases it on keyup, focus loss and exit', () => {
    const { pinia, mix, hold, exit, adjust } = fixture();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: { setAttribute: vi.fn() } }));
    const renderer = createRenderer({
      createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
      insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
      parentNode: () => null, nextSibling: () => null,
    });
    const component = { ...DesktopKaraokeControls, render: () => null };
    const app = renderer.createApp(component, { open: false }).use(pinia).provide(ssrContextKey, {});
    const controls = (app.mount({}).$ as unknown as { setupState: {
      adjust(id: string, e: unknown): void; holdOriginal(e: unknown): void;
    } }).setupState;
    const key = (type: string, options = {}) => window.dispatchEvent(
      Object.assign(new Event(type, { cancelable: true }), { key: 'v', code: 'KeyV', ...options }),
    );
    controls.adjust('vocal', { currentTarget: { valueAsNumber: 58 } });
    controls.adjust('accompaniment', { currentTarget: { valueAsNumber: 76 } });
    expect(adjust.mock.calls).toEqual([[58, 100], [30, 76]]);
    controls.holdOriginal({ key: 'v', target: { tagName: 'TEXTAREA' } });
    key('keydown', { metaKey: true });
    key('keydown', { ctrlKey: true });
    key('keydown', { isComposing: true });
    expect(hold).not.toHaveBeenCalled();
    key('keydown');
    key('keydown', { repeat: true });
    expect(hold).toHaveBeenCalledTimes(1);
    expect(mix.holding).toBe(true);
    key('keyup', { shiftKey: true });
    expect(mix.holding).toBe(false);
    key('keydown');
    window.dispatchEvent(new Event('blur'));
    expect(mix.holding).toBe(false);
    key('keydown');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(mix.holding).toBe(false);
    key('keydown');
    app.unmount();
    key('keydown');
    expect(mix.holding).toBe(false);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
