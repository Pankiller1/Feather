import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import { activateMusicScope } from '@/services/providers/context';
import { useSettingsStore } from '@/stores/settings';

describe('Desktop sidebar visibility persistence', () => {
  afterEach(() => {
    activateMusicScope('kugou', '');
    vi.restoreAllMocks();
  });

  it('keeps chart visibility independent for each platform across restarts', async () => {
    activateMusicScope('netease', '');
    setActivePinia(createPinia());
    const writes = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    const settings = useSettingsStore();
    expect(settings.isDesktopSidebarItemVisible('rankings')).toBe(true);
    settings.toggleDesktopSidebarItem('rankings');
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValueOnce(writes.mock.calls.at(-1)![1]);
    setActivePinia(createPinia());
    const reopened = useSettingsStore();
    await reopened.hydrate();
    expect(reopened.isDesktopSidebarItemVisible('rankings')).toBe(false);
    activateMusicScope('kugou', '');
    expect(reopened.isDesktopSidebarItemVisible('rankings')).toBe(true);
    activateMusicScope('netease', '');
    reopened.toggleDesktopSidebarItem('rankings');
    expect(reopened.isDesktopSidebarItemVisible('rankings')).toBe(true);
  });

  it('migrates shared choices and keeps layout edits and resets local to the active platform', async () => {
    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValueOnce({
      desktopSidebarOrder: ['fm', 'daily', 'home'],
      desktopPinnedNavIds: ['fm', 'daily'],
      desktopHiddenSidebarItems: ['rankings', 'local', 'playlists', 'library'],
      desktopPinnedPluginIds: ['demo'],
    });
    const writes = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    const settings = useSettingsStore();
    await settings.hydrate();
    activateMusicScope('netease', '8');
    expect(settings.desktopSidebarOrder).toEqual(['daily', 'home', 'roam', 'rankings', 'new-songs', 'library', 'mixes', 'local', 'record', 'echo-cards']);
    expect(settings.desktopPinnedNavIds).toEqual(['daily']);
    expect(settings.desktopHiddenSidebarItems).toEqual(['rankings', 'local', 'playlists']);
    expect(settings.isDesktopSidebarItemVisible('fm')).toBe(false);

    settings.desktopSidebarOrder = ['local', 'mixes'];
    settings.desktopPinnedNavIds = ['mixes', 'fm'];
    settings.toggleDesktopSidebarItem('playlists');
    const snapshot = writes.mock.calls.at(-1)![1];
    setActivePinia(createPinia());
    vi.mocked(echoSystem.kvGetJson).mockResolvedValueOnce(snapshot);
    const reopened = useSettingsStore();
    await reopened.hydrate();
    expect(reopened.desktopSidebarOrder.slice(0, 2)).toEqual(['local', 'mixes']);
    expect(reopened.desktopPinnedNavIds).toEqual(['mixes']);
    expect(reopened.desktopHiddenSidebarItems).toEqual(['rankings', 'local']);
    reopened.resetDesktopSidebarItems();
    expect(reopened.desktopPinnedNavIds).toEqual([]);
    expect(reopened.desktopHiddenSidebarItems).toEqual([]);

    activateMusicScope('kugou', '8');
    expect(reopened.desktopSidebarOrder.slice(0, 3)).toEqual(['fm', 'daily', 'home']);
    expect(reopened.desktopPinnedNavIds).toEqual(['fm', 'daily']);
    expect(reopened.desktopHiddenSidebarItems).toEqual(['rankings', 'local', 'playlists']);
    expect(reopened.desktopPinnedPluginIds).toEqual(['demo']);
  });

  it('restores hidden built-in items and plugin pin state from settings.v1 on hydrate', async () => {
    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValueOnce({
      desktopHiddenSidebarItems: ['rankings', 'new-songs', 'home'],
      desktopPinnedPluginIds: ['ext-pinned'],
      desktopUnpinnedPluginIds: ['ext-unpinned'],
    } as any);
    const setSpy = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();

    const settings = useSettingsStore();
    await settings.hydrate();

    expect(settings.isDesktopSidebarItemVisible('home')).toBe(true);
    expect(settings.isDesktopSidebarItemVisible('rankings')).toBe(false);
    expect(settings.isDesktopSidebarItemVisible('new-songs')).toBe(false);
    expect(settings.desktopHiddenSidebarItems).toEqual(['rankings', 'new-songs']);
    expect(settings.desktopPinnedPluginIds).toEqual(['ext-pinned']);
    expect(settings.desktopUnpinnedPluginIds).toEqual(['ext-unpinned']);
    expect(settings.isDesktopPluginPinnedToSidebar({ id: 'ext-pinned', presentation: 'sheet' })).toBe(true);

    // Hydrate must not wipe the saved sidebar state back to defaults.
    const snapshot = setSpy.mock.calls.at(-1)?.[1] as any;
    expect(snapshot.desktopHiddenSidebarItems).toEqual(['rankings', 'new-songs']);
    expect(snapshot.desktopPinnedPluginIds).toEqual(['ext-pinned']);
    expect(snapshot.desktopUnpinnedPluginIds).toEqual(['ext-unpinned']);
  });

  it('persists toggled sidebar items and keeps them hidden after a fresh store hydrate', async () => {
    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValueOnce({} as any);
    const setSpy = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();

    const settings = useSettingsStore();
    await settings.hydrate();
    settings.toggleDesktopSidebarItem('rankings');
    settings.toggleDesktopSidebarItem('new-songs');

    const lastSnapshot = setSpy.mock.calls.at(-1)?.[1] as any;
    expect(lastSnapshot.desktopHiddenSidebarItems).toEqual(['rankings', 'new-songs']);

    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValueOnce(lastSnapshot);
    const reopened = useSettingsStore();
    await reopened.hydrate();
    expect(reopened.isDesktopSidebarItemVisible('rankings')).toBe(false);
    expect(reopened.isDesktopSidebarItemVisible('new-songs')).toBe(false);
  });
});
