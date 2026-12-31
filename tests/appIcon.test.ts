import { readFileSync } from 'node:fs';
import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import { useSettingsStore } from '@/stores/settings';

afterEach(() => vi.restoreAllMocks());

describe('Feather app icon', () => {
  it.each(['Feather', 'Feather-small'])('only replaces colors in %s', name => {
    const svg = (suffix: string) => readFileSync(
      new URL(`../design/feather-air/line/${name}${suffix}.svg`, import.meta.url), 'utf8',
    );
    const withoutColors = (text: string) => text.replace(/#[0-9A-F]{6}/g, '');
    expect(svg('-white-red')).toContain('#FFFFFF');
    expect(svg('-white-red')).toContain('#E82231');
    expect(withoutColors(svg('-white-red'))).toBe(withoutColors(svg('')));
  });

  it('keeps the original by default, remembers both choices and preserves unrelated preferences', async () => {
    const saved = new Map<string, unknown>([['settings.v1', { appearance: 'dark' }]]);
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) => saved.get(key) ?? fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { saved.set(key, value); });
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    expect(settings.appIcon).toBe('black-yellow');
    settings.appIcon = 'white-red';
    await nextTick();
    const restored = useSettingsStore(createPinia());
    await restored.hydrate();
    expect(restored.appIcon).toBe('white-red');
    await restored.importSnapshot({ appearance: 'light' });
    expect(restored.appIcon).toBe('white-red');
    restored.appIcon = 'black-yellow';
    await nextTick();
    expect(saved.get('settings.v1')).toMatchObject({ appIcon: 'black-yellow', appearance: 'light' });
    saved.set('settings.v1', { appIcon: 'unknown' });
    await settings.hydrate();
    expect(settings.appIcon).toBe('black-yellow');
  });
});
