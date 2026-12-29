import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useDailyDislike } from '@/composables/useDailyDislike';
import { echoSystem } from '@/native/echoSystem';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { activateMusicScope, scopedKey } from '@/services/providers/context';
import {
  backfillMissingPlaylistCovers, getResolvedPlaylistCovers, hydratePlaylistCoverCache,
  recordPlaylistCoversFromSongs,
} from '@/services/playback/playlistCoverResolver';
import {
  readDailyRecommendSnapshot, readPlaylistSnapshot, readPlaylistSortPref,
  writeDailyRecommendSnapshot, writePlaylistSnapshot, writePlaylistSortPref,
} from '@/services/playback/playlistSnapshotCache';
import { useAccountsStore, type AccountProfile } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import type { PlaylistSummary, Song } from '@/types/music';

const song: Song = {
  id: 'track', hash: 'hash', title: 'Song', artist: 'Artist',
  album: 'Album', duration: 210, coverUrl: 'https://example.org/art.jpg',
};
const list: PlaylistSummary = {
  id: 'g', listId: '1', globalCollectionId: 'g', coverUrl: '', name: 'List', trackCount: 1,
};
let saved: Map<string, unknown>;

beforeEach(() => {
  setActivePinia(createPinia());
  __setMeluneRuntimeForTest('tauri');
  saved = new Map();
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (k, fallback) => saved.get(k) ?? fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (k, v) => { saved.set(k, JSON.parse(JSON.stringify(v))); });
  activateMusicScope('kugou', 'a');
  useDailyDislike().resetForTest();
});

afterEach(() => {
  activateMusicScope('kugou', '');
  getResolvedPlaylistCovers('g');
  useDailyDislike().resetForTest();
  vi.useRealTimers();
  vi.restoreAllMocks();
  __setMeluneRuntimeForTest(null);
});

describe('Desktop playlist and recommendation scopes', () => {
  it('keeps snapshots, covers, sort preferences and daily songs apart even with matching IDs', async () => {
    await writePlaylistSnapshot('g', [song]);
    await writePlaylistSortPref('g', 'artist');
    await writeDailyRecommendSnapshot('a', [song]);
    recordPlaylistCoversFromSongs('g', [song]);
    expect(saved.has(scopedKey('playlist.snap.v1:g'))).toBe(true);
    activateMusicScope('netease', 'a');
    expect(await readDailyRecommendSnapshot('a')).toBeNull();
    expect(await readPlaylistSnapshot('g')).toBeNull();
    expect(await readPlaylistSortPref('g')).toBe('default');
    expect(getResolvedPlaylistCovers('g')).toEqual([]);
    await writePlaylistSnapshot('g', [{ ...song, title: 'Other' }]);
    activateMusicScope('kugou', 'b');
    expect(await readPlaylistSnapshot('g')).toBeNull();
    expect(await readDailyRecommendSnapshot('a')).toBeNull();
    await writeDailyRecommendSnapshot('a', [{ ...song, title: 'Other' }]);
    expect(getResolvedPlaylistCovers('g')).toEqual([]);
    activateMusicScope('kugou', 'a');
    await hydratePlaylistCoverCache();
    expect((await readPlaylistSnapshot('g'))?.songs).toEqual([song]);
    expect(await readPlaylistSortPref('g')).toBe('artist');
    expect(await readDailyRecommendSnapshot('a')).toEqual([song]);
    expect(getResolvedPlaylistCovers('g')).toEqual([song.coverUrl]);
  });

  it('only restores legacy global collections listed for the current KuGou account', async () => {
    const legacy = { songs: [song], totalCount: 1, updatedAt: Date.now() };
    saved.set('playlists.list.v1:a', [list]);
    saved.set('playlist.covers.v1', { g: [song.coverUrl], '1': [song.coverUrl] });
    saved.set('playlist.snap.v1:g', legacy);
    saved.set('playlist.snap.v1:1', legacy);
    await hydratePlaylistCoverCache();
    expect(getResolvedPlaylistCovers('g')).toEqual([song.coverUrl]);
    expect(getResolvedPlaylistCovers('1')).toEqual([]);
    expect(await readPlaylistSnapshot('g')).toEqual(legacy);
    expect(await readPlaylistSnapshot('1')).toBeNull();
    activateMusicScope('kugou', 'b');
    expect(await readPlaylistSnapshot('g')).toBeNull();
    activateMusicScope('netease', 'a');
    expect(await readPlaylistSnapshot('g')).toBeNull();
  });

  it('drops late cloud mutations and blocks requests on an inactive service', async () => {
    const accounts = useAccountsStore();
    accounts.accounts = [{ userid: 'a', token: 'test' } as AccountProfile];
    accounts.activeUserId = 'a';
    const playlists = usePlaylistsStore();
    let finish!: () => void;
    const create = vi.spyOn(kugouApi, 'createPlaylist').mockImplementation(() =>
      new Promise(resolve => { finish = () => resolve({ ok: true, listId: '1' }); }));
    const pending = playlists.createPlaylist({ name: 'List' });
    activateMusicScope('netease', '');
    expect(await playlists.createPlaylist({ name: 'Other' })).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
    activateMusicScope('kugou', 'a');
    finish();
    expect(await pending).toBeNull();
    expect(playlists.playlists).toEqual([]);
    expect(saved.has('playlists.list.v1:a')).toBe(false);
  });

  it('does not write a late cover response to the active session or request further pages', async () => {
    let finish!: () => void;
    const fetch = vi.spyOn(kugouApi, 'getPlaylistTracksPaged').mockImplementation(() =>
      new Promise(resolve => { finish = () => resolve({ songs: [song], total: 1, hasMore: false, pageSizeReturned: 1 }); }));
    const pending = backfillMissingPlaylistCovers([list, { ...list, globalCollectionId: 'g2' }], 1);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    activateMusicScope('netease', 'a');
    finish();
    await pending;
    expect(getResolvedPlaylistCovers('g')).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never sends pending dislike feedback on another account or after switching away and back', async () => {
    vi.useFakeTimers();
    const api = vi.spyOn(kugouApi, 'dislikeDailyRecommendSong');
    const daily = useDailyDislike();
    await daily.markNotInterested(song);
    expect(daily.filterDailySongs([song])).toEqual([]);
    activateMusicScope('kugou', 'b');
    expect(daily.filterDailySongs([song])).toEqual([song]);
    activateMusicScope('kugou', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    expect(api).not.toHaveBeenCalled();
  });

  it('preserves mobile snapshot keys', async () => {
    __setMeluneRuntimeForTest('android');
    await writePlaylistSnapshot('g', [song]);
    expect(saved.has('playlist.snap.v1:g')).toBe(true);
    expect((await readPlaylistSnapshot('g'))?.songs).toEqual([song]);
  });
});
