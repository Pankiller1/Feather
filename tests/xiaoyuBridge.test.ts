import { createPinia } from 'pinia';
import { createRenderer, h, nextTick, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { emitTo } from '@tauri-apps/api/event';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { useDesktopStore } from '@/desktop/desktopState';
import { useScrubPreview } from '@/desktop/useScrubPreview';
import { useXiaoyu } from '@/desktop/xiaoyu/useXiaoyu';
import { statusEvent, type CompanionStatus } from '@/desktop/xiaoyu/companion';

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => {}), emitTo: vi.fn(async () => {}),
}));
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRouter: () => ({}) }));

const renderer = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
});

afterEach(() => {
  __setMeluneRuntimeForTest(null);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('bridges only part changes, timer milestones and active drag positions to the pet window', async () => {
  __setMeluneRuntimeForTest('tauri', {
    invoke: async <T>() => false as T, listen: async () => () => {}, convertFileSrc: path => path,
  });
  const pinia = createPinia();
  const player = usePlayerStore(pinia);
  const desktop = useDesktopStore(pinia);
  const settings = useSettingsStore(pinia);
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    documentElement: { style: { setProperty: vi.fn() } },
  }));
  settings.xiaoyu.enabled = true;
  settings.xiaoyu.autoHide = false;
  player.queue = [{ id: 'private-id', title: 'private-title', album: '', artist: '', hash: '',
    duration: 90, coverUrl: 'private-cover' }];
  player.currentIndex = 0;
  player.currentTimeMs = 7500;
  player.isPlaying = true;
  player.lyrics.lines = [{ text: 'private-line', startMs: 10000, endMs: 14500 }];
  player.sleepTimerMode = 'track';
  const drag = ref<number | null>(null);
  const visible = ref(true);
  const control = { setup() { useScrubPreview(() => drag.value); return () => null; } };
  const app = renderer.createApp({
    setup() { useXiaoyu(); return () => visible.value ? h(control) : null; },
  }).use(pinia);
  const calls = vi.mocked(emitTo).mock.calls;
  const latest = () => calls.at(-1)?.[2] as CompanionStatus;
  app.mount({});
  try {
    await vi.waitFor(() => expect(latest()).toMatchObject({ part: 'intro', bedtime: 'armed', scrub: null }));
    const before = calls.length;
    for (const ms of [7600, 7700, 7800]) {
      player.currentTimeMs = ms;
      await nextTick();
    }
    expect(calls).toHaveLength(before);
    // The player invalidates its old climax range when the song changes.
    player.climaxRange = { startMs: 10000, endMs: 16000 };
    settings.adjustLyricOffset('private-id', 1000);
    await nextTick();
    expect(latest().part).toBe('anticipate');
    player.currentTimeMs = 9300;
    await nextTick();
    expect(latest().part).toBe('sing');
    drag.value = .831;
    await nextTick();
    expect(latest().scrub).toBe(.825);
    const midDrag = calls.length;
    drag.value = .832;
    await nextTick();
    expect(calls).toHaveLength(midDrag);
    visible.value = false;
    await nextTick();
    expect(latest().scrub).toBeNull();
    player.currentTimeMs = 84000;
    desktop.volume = 0;
    player.paletteCoverUrl = 'private-cover';
    player.palette = { ...player.palette, hasCoverColor: true, artworkColors: ['#336699'] };
    await nextTick();
    expect(latest()).toMatchObject({ volume: 0, bedtime: 'closing', part: 'outro', tint: 0x336699 });
    expect(calls.every(([target, event]) => target === 'xiaoyu' && event === statusEvent)).toBe(true);
    expect(JSON.stringify(calls)).not.toContain('private-');
  } finally {
    app.unmount();
  }
});
