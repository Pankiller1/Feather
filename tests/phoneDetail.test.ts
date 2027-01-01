import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { usePlaylistsStore } from '@/stores/playlists';
import type { PlaylistSummary, Song } from '@/types/music';
import { loadFullPlaylistWithSnapshot } from '@/services/playback/fullTrackLoader';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { detailColors, detailSeed } from '@/phone/detailPalette';
import { computeRelativeLuminance, hexToRgb } from '@/services/playback/coverPalette';
import { coverFrame } from '@/phone/playerMotion';

const favorite: PlaylistSummary = {
  id:'1', listId:'1', globalCollectionId:'fav', name:'我喜欢', coverUrl:'',
  trackCount:443, totalVer:2, isOwner:true, isFavorite:true,
};
const tracks: Song[] = Array.from({ length:445 }, (_, i) => ({
  id:String(i), fileId:i + 1, title:'Song', artist:'Artist', album:'', hash:String(i), duration:12, coverUrl:'',
}));
const current = tracks.slice(0, 443);
const deps = (songs = tracks, totalVer = 1) => ({
  readSnapshot: vi.fn().mockResolvedValue({ key:'fav', songs, totalCount:445, totalVer, updatedAt:0 }),
  readSortPref: vi.fn().mockResolvedValue('default'),
  writeSnapshot: vi.fn().mockResolvedValue(undefined),
  recordCovers: vi.fn(),
});

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('favorite list sync', () => {
  it('repairs inflated cached total without refetching 443 matching rows', async () => {
    const cache = deps(current, 2);
    const fetchAllTracks = vi.fn();
    const result = await loadFullPlaylistWithSnapshot(favorite, { deps:{ ...cache, fetchAllTracks } });
    expect(result.total).toBe(443);
    expect(fetchAllTracks).not.toHaveBeenCalled();
    expect(cache.writeSnapshot).toHaveBeenCalledWith('fav', current, 443, 2);
  });

  it('allows a 445-row snapshot to shrink across multiple pages without a count flash', async () => {
    const cache = deps();
    const page = vi.spyOn(kugouApi, 'getPlaylistTracksPaged').mockImplementation(async ({ page = 1 }) => {
      const songs = current.slice((page - 1) * 200, page * 200);
      return { songs, total:443, hasMore:page < 3, pageSizeReturned:songs.length };
    });
    const totals: number[] = [];
    const result = await loadFullPlaylistWithSnapshot(favorite, {
      deps:cache, onUpdate:u => totals.push(u.total),
    });
    expect(page).toHaveBeenCalledTimes(3);
    expect(new Set(totals)).toEqual(new Set([443]));
    expect(result.songs).toHaveLength(443);
    expect(cache.writeSnapshot).toHaveBeenCalledWith('fav', current, 443, 2);
    expect((await kugouApi.fetchAllPlaylistTracks({ expectedCount:445 })).total).toBe(443);
  });

  it('trusts matching rows and manifest over a larger raw API count', async () => {
    const cache = deps();
    const fetchAllTracks = vi.fn().mockResolvedValue({ songs:current, total:445 });
    expect((await loadFullPlaylistWithSnapshot(favorite, { deps:{ ...cache, fetchAllTracks } })).total).toBe(443);
    expect(cache.writeSnapshot).toHaveBeenCalledWith('fav', current, 443, 2);
  });

  it('keeps the snapshot and hearts on a partial page failure', async () => {
    const cache = deps(current);
    const fetchAllTracks = vi.fn().mockResolvedValue({ songs:current.slice(0, 200), total:443 });
    const onFavoritesSynced = vi.fn();
    const result = await loadFullPlaylistWithSnapshot(favorite, { deps:{ ...cache, fetchAllTracks }, onFavoritesSynced });
    expect(result.songs).toHaveLength(443);
    expect(cache.writeSnapshot).not.toHaveBeenCalled();
    expect(onFavoritesSynced).not.toHaveBeenCalled();
  });

  it('retains the manifest count offline without discarding older cached rows', async () => {
    const cache = deps();
    const fetchAllTracks = vi.fn().mockRejectedValue(new Error('offline'));
    const result = await loadFullPlaylistWithSnapshot(favorite, { deps:{ ...cache, fetchAllTracks } });
    expect(result.total).toBe(443);
    expect(result.fromCache).toBe(true);
    expect(cache.writeSnapshot).not.toHaveBeenCalled();
  });

  it('updates the library count and invalidates the open playlist on heart changes', () => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    const lists = usePlaylistsStore();
    lists.playlists = [{ ...favorite }];
    lists.recordFavoriteChange('1', -1);
    expect(lists.favoritePlaylist?.trackCount).toBe(442);
    lists.recordFavoriteChange('1', 1);
    expect(lists.favoritePlaylist?.trackCount).toBe(443);
    expect(lists.playlistMutationSeq).toBe(2);
    lists.reset();
  });
});

describe('detail page tonality', () => {
  const solid = (r: number, g: number, b: number) => detailSeed(new Uint8ClampedArray([r, g, b, 255]))!;
  it('keeps monochrome art neutral and ignores transparency', () => {
    expect(detailSeed(new Uint8ClampedArray([255, 0, 0, 0]))).toBeNull();
    const grey = detailColors(solid(45, 45, 45), false);
    expect(grey.dark).toBe(true);
    const { r, g, b } = hexToRgb(grey.style['--bg-canvas']);
    expect(Math.max(r,g,b) - Math.min(r,g,b)).toBeLessThan(3);
  });

  it('adapts to bright covers in dark mode and preserves text contrast', () => {
    for (const night of [true, false]) {
      const { dark, style } = detailColors(solid(255, 185, 130), night);
      expect(dark).toBe(night);
      for (const key of ['--text-primary','--text-secondary','--ink'] as const) {
        const a = computeRelativeLuminance(style['--bg-canvas']);
        const b = computeRelativeLuminance(style[key]);
        expect((Math.max(a,b) + .05) / (Math.min(a,b) + .05)).toBeGreaterThan(4.5);
      }
    }
  });
});

it('keeps the cover continuous to either dock layout, including the paused size', () => {
  const full = { left:45, top:95, width:312 };
  for (const mini of [{ left:24, top:687, width:44 }, { left:86, top:759, width:44 }]) {
    expect(coverFrame(full, mini, 0)).toEqual(full);
    expect(coverFrame(full, mini, .5).width).toBe(178);
    expect(coverFrame(full, mini, 1)).toEqual(mini);
  }
});
