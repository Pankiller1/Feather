import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { echoSystem, type LocalAudioTrackInfo } from '@/native/echoSystem';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { useDesktopLocalLibraryStore } from '@/desktop/desktopLocalLibraryStore';
import { hydrateLocalTrackCovers, localAlbumKey, propagateSharedAlbumCovers } from '@/desktop/desktopCoverHydrator';
import { compareLocalAlbumTracks } from '@/desktop/localAudioHelper';
import { kugouApi } from '@/services/kugou/kugouEngine';

vi.mock('@/services/sync/meluneConnectService', () => ({
  useConnectStore: () => ({ syncPcLocalLibraryToNas: vi.fn() }),
}));

function track(id: string, extra: Partial<LocalAudioTrackInfo> = {}): LocalAudioTrackInfo {
  return {
    id, contentUri: `file:///music/${id}.flac`, fileName: `${id}.flac`, title: id,
    artist: 'Artist', album: 'Greatest Hits', duration: 180, sizeBytes: 123,
    format: 'FLAC', folder: 'music', mimeType: 'audio/flac', dateAdded: 1,
    ...extra,
  };
}

afterEach(() => {
  __setMeluneRuntimeForTest(null, null);
  vi.restoreAllMocks();
});

describe('Desktop local library', () => {
  it('upgrades a capped snapshot once and restores the complete scan with no inline artwork on restart', async () => {
    const key = 'desktop.localLibraryCache.v1';
    const saved = new Map<string, string>();
    saved.set('desktop.localFolders.v1', JSON.stringify(['/music']));
    saved.set(key, JSON.stringify({
      folders: ['/music'],
      tracks: [track('outside'), ...Array.from({ length: 3999 }, (_, i) => track(String(i)))],
    }));
    const scanned = Array.from({ length: 10_001 }, (_, i) => track(String(i), {
      trackNumber: i + 1, albumArtist: 'Band', coverFilePath: '/cache/cover.png',
    }));
    scanned[0].coverDataUrl = 'data:image/png;base64,abc';
    const scan = vi.fn((_args?: Record<string, unknown>) => ({ granted: true, tracks: scanned, total: scanned.length, folders: [] }));
    const invoke = async (cmd: string, args?: Record<string, unknown>): Promise<any> => {
      if (cmd === 'echo_sys_kv_get') return { value: saved.get(String(args?.key)) };
      if (cmd === 'echo_sys_kv_set') saved.set(String(args?.key), String(args?.value));
      if (cmd === 'echo_sys_scan_local_audio') return scan(args);
    };
    __setMeluneRuntimeForTest('tauri', {
      invoke, listen: async () => () => {}, convertFileSrc: (path) => `asset://localhost${path}`,
    });
    setActivePinia(createPinia());
    const first = useDesktopLocalLibraryStore();
    await Promise.all([first.hydrateOnce(), first.ensureLoaded()]);
    expect(scan).toHaveBeenCalledWith({
      options: { minDurationSec: 5, excludeRecordings: true, safTreeUris: ['/music'] }, fullLibrary: true,
    });
    expect(first.tracks).toHaveLength(10_002);
    expect(first.tracks[0].id).toBe('outside');
    expect(saved.get(key)).not.toContain('base64');
    setActivePinia(createPinia());
    const restored = useDesktopLocalLibraryStore();
    await restored.ensureLoaded();
    expect(scan).toHaveBeenCalledTimes(1);
    expect(restored.tracks).toHaveLength(10_002);
    expect(restored.tracks.at(-1)).toMatchObject({
      id: '10000', albumArtist: 'Band', trackNumber: 10_001, coverUrl: 'asset://localhost/cache/cover.png',
    });
    await echoSystem.scanLocalAudio({ limit: 100 });
    expect(scan).toHaveBeenLastCalledWith({ options: { limit: 100 }, fullLibrary: false });
  });

  it('keeps namesakes and their covers apart, even with the same featured artist', () => {
    const a = track('a', { albumArtist: 'Band A', coverUrl: 'coverA' });
    const b = track('b', { albumArtist: 'Band B' });
    const a2 = track('a2', { albumArtist: ' band a ', artist: 'Guest' });
    expect(localAlbumKey(a)).not.toEqual(localAlbumKey(b));
    expect(localAlbumKey(a)).toEqual(localAlbumKey(a2));
    expect(propagateSharedAlbumCovers([a, b, a2])).toEqual({ a2: 'coverA' });
    const noAlbumArtist = [track('c', { coverUrl: 'coverC' }), track('d', { artist: 'Other' })];
    expect(propagateSharedAlbumCovers(noAlbumArtist)).toEqual({});
  });

  it('preserves compilation discs while isolating unknown albums and artists by folder', () => {
    const a = track('a', { isCompilation: true, relativePath: '/hits/CD1/a.flac', coverUrl: 'cover' });
    const b = track('b', { isCompilation: true, relativePath: '/hits/CD2/b.flac', artist: 'Guest' });
    const c = { ...b, id: 'c', relativePath: '/elsewhere/CD2/c.flac' };
    expect(propagateSharedAlbumCovers([a, b, c])).toEqual({ b: 'cover' });
    expect(localAlbumKey({ ...a, album: '', artist: '' })).not.toBe(localAlbumKey({ ...c, album: '', artist: '' }));
    expect(propagateSharedAlbumCovers([{ ...a, album: '' }, { ...b, album: '' }])).toEqual({});
  });

  it('does not seed missing covers from a different artist or a different release', async () => {
    const local = track('first');
    vi.spyOn(kugouApi, 'searchSongs').mockResolvedValue({
      total: 2,
      songs: [
        { ...local, hash: '1', artist: 'Other', coverUrl: 'wrong-artist' },
        { ...local, hash: '2', album: 'Live', coverUrl: 'wrong-release' },
      ],
    });
    const patch = vi.fn();
    await hydrateLocalTrackCovers([local, track('second')], patch, { allowOnline: true, maxOnlineLookups: 1 });
    expect(patch).not.toHaveBeenCalled();
  });

  it('sorts by tagged disc and track, then falls back to natural filename order', () => {
    const tagged = [track('a', { discNumber: 2, trackNumber: 1 }), track('b', { trackNumber: 10 }),
      track('z', { discNumber: 1, trackNumber: 2 })];
    expect(tagged.sort(compareLocalAlbumTracks).map((t) => t.id)).toEqual(['z', 'b', 'a']);
    const files = ['track10', 'track2', 'track1'].map((id) => track(id));
    expect(files.sort(compareLocalAlbumTracks).map((t) => t.id)).toEqual(['track1', 'track2', 'track10']);
  });
});
