import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeStageLayout } from '@/desktop/stageLayout';
import { echoSystem } from '@/native/echoSystem';
import { useSettingsStore, type PersistedSettings } from '@/stores/settings';

afterEach(() => vi.restoreAllMocks());

describe('Immersive stage preferences', () => {
  const defaults = ['studio', 'centered', 'vinyl', 'covers', 'solo', 'theater', 'ktv', 'rain'];

  it('keeps every mode available and appends missing modes in the original order', () => {
    expect(normalizeStageLayout()).toEqual(defaults.map(id => ({ id, quick: true })));
    expect(normalizeStageLayout([
      null, { id: 'ktv', quick: false }, { id: 'toString' }, { id: 'ktv', quick: true },
      { id: 'rain', quick: 'bad' }, { id: 'retired' },
    ])).toEqual([
      { id: 'ktv', quick: false }, { id: 'rain', quick: true },
      ...defaults.slice(0, 6).map(id => ({ id, quick: true })),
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
