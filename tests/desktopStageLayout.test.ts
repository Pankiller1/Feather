import { createPinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeStageLayout } from '@/desktop/stageLayout';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';
import { echoSystem } from '@/native/echoSystem';
import { useSettingsStore, type PersistedSettings } from '@/stores/settings';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Immersive stage preferences', () => {
  const defaults = ['studio', 'centered', 'vinyl', 'covers', 'solo', 'theater', 'ktv', 'rain', 'dialogue'];

  it('keeps the gallery as the default and saves the chosen cover presentation independently', async () => {
    const read = vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValue({});
    const write = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    expect(settings.coverStageStyle).toBe('gallery');
    settings.coverStageStyle = 'sealed';
    await nextTick();
    const saved = write.mock.calls.at(-1)?.[1] as PersistedSettings;
    expect(saved.coverStageStyle).toBe('sealed');
    read.mockResolvedValue(saved);
    const reopened = useSettingsStore(createPinia());
    await reopened.hydrate();
    await reopened.importSnapshot({ locale: 'en' });
    expect(reopened.coverStageStyle).toBe('sealed');
    await reopened.importSnapshot({ coverStageStyle: 'retired' } as unknown as PersistedSettings);
    expect(reopened.coverStageStyle).toBe('gallery');
  });

  it('switches between gallery and sleeves on the same track with one shared lyric pair', async () => {
    vi.useFakeTimers();
    const pinia = createPinia();
    const settings = useSettingsStore(pinia);
    settings.locale = 'zh-CN';
    const desktop = useDesktopStore(pinia);
    desktop.openImmersive('covers');
    const player = usePlayerStore(pinia);
    player.queue = Array.from({ length: 11 }, (_, i) => ({
      id: String(i), hash: '', title: 'Song ' + i, artist: 'Artist', album: '', duration: 180, coverUrl: '',
    }));
    player.currentIndex = 0;
    player.currentTimeMs = 3000;
    player.lyrics.lines = [{ text: '晚霞', startMs: 0, endMs: 4000 }, { text: '落在手心', startMs: 4000, endMs: 8000 }];
    const render = () => renderToString(createSSRApp(DesktopImmersiveStage).use(pinia));
    const order = (html: string) => Array.from(html.matchAll(/data-rail-queue-index="(\d+)"/g), m => Number(m[1]));
    const gallery = await render();
    expect(gallery).toContain('长廊');
    expect(gallery).not.toContain('data-rail-sleeve');
    expect(order(gallery)).toEqual([7, 8, 9, 10, 0, 1, 2, 3, 4]);
    settings.coverStageStyle = 'sealed';
    const sealed = await render();
    expect(sealed).toContain('封存');
    expect(sealed.match(/data-rail-sleeve/g)).toHaveLength(9);
    expect(order(sealed)).toEqual([8, 9, 10, 0, 1, 2, 3, 4, 5]);
    for (const html of [gallery, sealed]) {
      expect(html.match(/data-cover-rail-lyrics/g)).toHaveLength(1);
      expect(html).toContain('晚霞');
      expect(html).toContain('落在手心');
    }
    expect(player.currentIndex).toBe(0);
    expect(player.currentTimeMs).toBe(3000);
    desktop.openImmersive('studio');
    expect(await render()).not.toContain('data-cover-style');
  });

  it('keeps every mode available and appends missing modes in the original order', () => {
    expect(normalizeStageLayout()).toEqual(defaults.map(id => ({ id, quick: true })));
    expect(normalizeStageLayout([
      null, { id: 'ktv', quick: false }, { id: 'toString' }, { id: 'ktv', quick: true },
      { id: 'rain', quick: 'bad' }, { id: 'retired' },
    ])).toEqual([
      { id: 'ktv', quick: false }, { id: 'rain', quick: true },
      ...defaults.filter(id => id !== 'ktv' && id !== 'rain').map(id => ({ id, quick: true })),
    ]);
  });

  it('persists reorder and nested checkbox changes across a fresh launch and backup restore', async () => {
    const read = vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValue({});
    const write = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    settings.desktopStageLayout = [...settings.desktopStageLayout].reverse();
    await nextTick();
    const snapshot = settings.exportSnapshot();
    for (const mode of settings.desktopStageLayout) mode.quick = false;
    await nextTick();
    const saved = write.mock.calls.at(-1)?.[1] as PersistedSettings;
    expect(saved.desktopStageLayout).toEqual([...defaults].reverse().map(id => ({ id, quick: false })));
    read.mockResolvedValue(saved);
    const reopened = useSettingsStore(createPinia());
    await reopened.hydrate();
    expect(reopened.desktopStageLayout).toEqual(saved.desktopStageLayout);
    await reopened.importSnapshot({ locale: 'en' });
    expect(reopened.desktopStageLayout).toEqual(saved.desktopStageLayout);
    await reopened.importSnapshot(snapshot);
    expect(reopened.desktopStageLayout).toEqual([...defaults].reverse().map(id => ({ id, quick: true })));
  });
});
