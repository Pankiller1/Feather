import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import * as runtime from '@/platform/runtime';
import { useSettingsStore } from '@/stores/settings';
import { computeBevelDisplacementVector, getOpticalProfile } from '@/utils/liquidGlassLens';

afterEach(() => vi.restoreAllMocks());

describe('desktop glass preferences', () => {
  it('moves existing Crystal selections to Liquid on load and in legacy backups', async () => {
    vi.spyOn(runtime, 'isDesktopUiMode').mockReturnValue(true);
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValue({
      liquidGlassPreset: 'crystal', liquidGlassIntensity: 100, liquidGlassCrystalMigratedV1: true,
    });
    const write = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    const settings = useSettingsStore(createPinia());
    expect(settings.liquidGlassPreset).toBe('liquid');
    await settings.hydrate();
    expect(write).toHaveBeenCalledWith('settings.v1', expect.objectContaining({
      liquidGlassPreset: 'liquid', liquidGlassIntensity: 65,
    }));
    for (const preset of ['off', 'frosted', 'liquid'] as const) {
      await settings.importSnapshot({ liquidGlassPreset: preset });
      expect(settings.exportSnapshot().liquidGlassPreset).toBe(preset);
    }
    await settings.importSnapshot({ liquidGlassPreset: 'crystal' });
    expect(settings.liquidGlassPreset).toBe('liquid');
    await settings.importSnapshot({ liquidGlassIntensity: 35 });
    expect(settings.liquidGlassPreset).toBe('frosted');
    await settings.importSnapshot({ liquidGlassIntensity: 100 });
    expect(settings.liquidGlassPreset).toBe('liquid');
  });

  it.each([[780, 70], [480, 90]])('bends only the inside rim at %i × %i', (width, height) => {
    const profile = getOpticalProfile('liquid', 'dock')!;
    const bevel = Math.min(profile.maxBevelPx, height * profile.bevelRatio);
    const sample = (u: number, v: number) => computeBevelDisplacementVector(u, v, width, height, 22, bevel);
    expect(sample(0.5, 0.5).curve).toBe(0);
    expect(sample(0, 0).curve).toBe(0);
    expect(sample(0.5, 0.02).dy).toBeGreaterThan(0);
    expect(sample(0.5, 0.98).dy).toBeLessThan(0);
    expect(sample(0.5, 0.02).curve).toBeGreaterThan(sample(0.5, 0.12).curve);
  });

  it('keeps Crystal available outside the desktop shell', () => {
    vi.spyOn(runtime, 'isDesktopUiMode').mockReturnValue(false);
    expect(useSettingsStore(createPinia()).exportSnapshot().liquidGlassPreset).toBe('crystal');
  });
});
