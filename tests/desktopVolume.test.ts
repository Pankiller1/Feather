import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesktopStore } from '@/desktop/desktopState';
import { echoPlayer } from '@/native/echoPlayer';

describe('desktop playback volume', () => {
  const reopen = () => useDesktopStore(createPinia());

  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    vi.spyOn(echoPlayer, 'setVolume').mockResolvedValue();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses the default only until the first adjustment and retains the latest level', () => {
    const desktop = reopen();
    expect(desktop.volume).toBe(0.85);
    desktop.setVolume(0.24);
    desktop.adjustVolume(0.05);
    expect(reopen().volume).toBeCloseTo(0.29);
  });

  it('restores silence and the exact pre-mute level even below 15%', () => {
    const desktop = reopen();
    desktop.setVolume(0.06);
    desktop.toggleMute();
    const restored = reopen();
    expect(restored.volume).toBe(0);
    expect(restored.muted).toBe(true);
    restored.toggleMute();
    expect(echoPlayer.setVolume).toHaveBeenLastCalledWith(0.06);
    expect(reopen().volume).toBe(0.06);
    restored.setVolume(0);
    expect(reopen().muted).toBe(true);
  });

  it('keeps playback usable when local storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    const desktop = reopen();
    desktop.setVolume(0.4);
    expect(echoPlayer.setVolume).toHaveBeenCalledWith(0.4);
  });
});
