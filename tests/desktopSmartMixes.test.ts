import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useDesktopMixesStore } from '@/desktop/desktopMixesStore';
import { collectMixCandidates, mixPresets, resolveMix, validRecipe, type MixRecipe } from '@/desktop/smartMixes';
import { defaultNavOrder, navGroups, orderedNav, swapNavItems } from '@/desktop/sidebarLayout';
import { useAccountsStore, type AccountProfile } from '@/stores/accounts';
import { echoSystem } from '@/native/echoSystem';
import { addListenedTrack, type ListenedTrack } from '@/utils/listeningHistory';
import type { Song } from '@/types/music';

const now = new Date(2026, 0, 4, 12);
const local = (id: string): Song => ({
  id, title: id, artist: 'Blue', album: 'Sun', hash: '', duration: 128,
  coverUrl: '', localFileName: id + '.flac', resolvedUrl: 'file:///music/' + id + '.flac',
});
const a = local('a');
const b = local('b');
const cloud: Song = { ...local('c'), localFileName: undefined, hash: 'ABC', artist: 'Green',
  resolvedUrl: 'https://example.org/audio?token=temporary', resolvedHeaders: { secret: 'key' } };
function pool(listened: Record<string, ListenedTrack> = {}, favorites: Song[] = []) {
  return collectMixCandidates({
    library: [a, b], recent: [cloud], now, listened, stats: {}, favorites,
    isLiked: s => favorites.some(f => f.id === s.id),
  });
}
describe('Smart playlist conditions', () => {
  it('applies the same mixed title order before limiting a smart playlist', () => {
    const tracks = collectMixCandidates({
      library: ['水星记', 'Yellow', 'ABCD'].map(local), favorites: [], recent: [],
      listened: {}, stats: {}, now, isLiked: () => false,
    });
    const result = resolveMix(tracks, { ...mixPresets.unheard, limit: 2 }, now);
    expect(result.map(song => song.title)).toEqual(['ABCD', '水星记']);
  });

  it('includes seven calendar days across a year boundary and separates night plays and anniversaries', () => {
    let track = addListenedTrack(undefined, a, 1, new Date(2025, 0, 13, 8));
    track = addListenedTrack(track, a, 1, new Date(2025, 11, 28, 22));
    track = addListenedTrack(track, a, 1, new Date(2025, 11, 29, 5));
    const tracks = pool({ a: track, b: addListenedTrack(undefined, b, 1, new Date(2026, 0, 4, 4, 59)) });
    expect(tracks.find(c => c.song.id === 'a')).toMatchObject({ weekly: 1, night: 1, plays: 3 });
    expect(resolveMix(tracks, mixPresets.repeat, now)).toEqual([b, a]);
    expect(resolveMix(tracks, mixPresets.anniversary, now)).toEqual([a]);
    expect(resolveMix(tracks, mixPresets.midnight, now)).toEqual([b, a]);
    expect(resolveMix(tracks, mixPresets.unheard, now)).toEqual([cloud]);
  });

  it('keeps favorite timestamps when refreshing metadata and distinguishes cloud seconds from local milliseconds', () => {
    const tracks = pool({}, [{ ...a, addedAt: new Date(2025, 5, 1).getTime() },
      { ...cloud, addedAt: Math.floor(now.getTime() / 1000) }, b]);
    expect(resolveMix(tracks, mixPresets.rediscover, now).map(t => t.id)).toEqual(['a']);
    expect(resolveMix(tracks, mixPresets.lossless, now).map(t => t.id)).toEqual(['a', 'b']);
  });

  it('combines criteria, sorts before limiting, and recalculates on new plays', () => {
    const recipe: MixRecipe = { match: 'all', order: 'plays', limit: 1,
      rules: [{ field: 'artist', value: ' bLuE ' }, { field: 'plays', value: 1 }] };
    expect(resolveMix(pool(), recipe, now)).toEqual([]);
    const track = addListenedTrack(undefined, b, 1, now);
    const tracks = pool({ a: addListenedTrack(undefined, a, 1, now), b: addListenedTrack(track, b, 2, now) });
    expect(resolveMix(tracks, recipe, now)).toEqual([b]);
    expect(resolveMix(tracks, { ...recipe, rules: [{ field: 'artist', value: 'GREEN' }, { field: 'plays', value: 2 }],
      match: 'any', order: 'title', limit: 0 }, now)).toEqual([b, cloud]);
  });

  it('reuses last year’s archived hashes while excluding unresolvable local tracks', () => {
    const key = 'a'.repeat(32);
    const stat = { key, title: 'From the old archive', artist: 'Artist', count: 3, lastPlayedAt: 1, coverUrl: '' };
    const tracks = collectMixCandidates({ library: [], recent: [], favorites: [], stats: {}, listened: {}, now,
      isLiked: () => false, anniversaryStats: { [key]: stat, missing: { ...stat, key: 'missing' } } });
    expect(resolveMix(tracks, mixPresets.anniversary, now).map(song => song.hash)).toEqual([key]);
    expect(resolveMix(tracks, mixPresets.unheard, now)).toEqual([]);
  });

  it('rejects empty and malformed inputs', () => {
    for (const invalid of [{ rules: [] }, { rules: [{ field: 'artist', value: ' ' }] },
      { rules: [{ field: 'weekly', value: 0 }] }, { rules: [{ field: 'bogus' }] }, { limit: -1 }, { order: 'bad' }]) {
      expect(validRecipe({ ...mixPresets.repeat, ...invalid } as MixRecipe)).toBe(false);
    }
  });
});

describe('Playlist storage', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const storage = new Map<string, string>();
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) =>
      storage.has(key) ? JSON.parse(storage.get(key)!) : fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { storage.set(key, JSON.stringify(value)); });
  });
  afterEach(() => vi.restoreAllMocks());

  it('serializes overlapping saves during initial load, preserving duplicates without keeping stream credentials', async () => {
    const mixes = useDesktopMixesStore();
    const [id, smart] = await Promise.all([
      mixes.savePlaylist('  Queue  ', [a, cloud, a]), mixes.saveRecipe('Smart', mixPresets.repeat),
    ]);
    expect(mixes.items.map(m => m.id)).toEqual([smart, id]);
    expect(mixes.items[1]).toMatchObject({ name: 'Queue', songs: [
      { resolvedUrl: a.resolvedUrl }, { id: cloud.id }, { resolvedUrl: a.resolvedUrl }] });
    expect(JSON.stringify(mixes.items)).not.toMatch(/temporary|secret/);
    await mixes.saveRecipe('Updated', mixPresets.midnight, smart);
    await mixes.rename(id, 'Saved');
    setActivePinia(createPinia());
    const reopened = useDesktopMixesStore();
    await vi.waitFor(() => expect(reopened.loaded).toBe(true));
    expect(reopened.items).toMatchObject([{ id: smart, name: 'Updated', recipe: mixPresets.midnight }, { id, name: 'Saved' }]);
    await reopened.remove(smart);
    expect(reopened.items.map(m => m.id)).toEqual([id]);
  });

  it('isolates accounts and recovers from write failures', async () => {
    const mixes = useDesktopMixesStore();
    const accounts = useAccountsStore();
    const guest = await mixes.savePlaylist('Guest', [a]);
    accounts.accounts = [{ userid: 'alice' } as AccountProfile];
    expect(mixes.items).toEqual([]);
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('disk full'));
    await expect(mixes.savePlaylist('Failed', [b])).rejects.toThrow('disk full');
    await mixes.savePlaylist('Alice', [b]);
    expect(mixes.items.map(m => m.name)).toEqual(['Alice']);
    accounts.accounts = [];
    await vi.waitFor(() => expect(mixes.loaded).toBe(true));
    expect(mixes.items.map(m => m.id)).toEqual([guest]);
  });
});

it('repairs stale sidebar settings and moves pinned entries without duplicating destinations', () => {
  const order = orderedNav(['replay', 'replay', 'missing', 'home']);
  expect(order).toHaveLength(defaultNavOrder.length);
  const groups = navGroups(swapNavItems(order, 'home', 'replay'), ['replay', 'home']);
  expect(groups.pinned).toEqual(['home', 'replay']);
  expect(groups.library).toContain('mixes');
  expect(groups.library).not.toContain('replay');
  expect(groups.discover).not.toContain('home');
});
