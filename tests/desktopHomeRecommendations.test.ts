import { describe, expect, it } from 'vitest';
import {
  filterHomeRelated, pickHomeFavoriteSeeds, pickHomeOldFavorite, pickHomeRediscovery, pickHomeSeeds,
} from '@/desktop/homeRecommendations';
import type { Song } from '@/types/music';
import { addListenedTrack, listeningKey, type ListenedTrack } from '@/utils/listeningHistory';

const now = new Date(2026, 0, 4, 8);
const ago = (days: number) => new Date(2026, 0, 4 - days, 23);
const song = (id: number, data: Partial<Song> = {}): Song => ({
  id: String(id), hash: 'HASH' + id, mixSongId: id, title: 'Song ' + id,
  artist: 'Artist ' + id, album: '', duration: 180, coverUrl: '', ...data,
});
function history(...items: [Song, ...Date[]][]) {
  const tracks: Record<string, ListenedTrack> = {};
  for (const [s, ...plays] of items) {
    const key = listeningKey(s);
    for (const date of plays) tracks[key] = addListenedTrack(tracks[key], s, 1, date);
  }
  return tracks;
}

describe('Because you like', () => {
  it('counts seven local dates across New Year, ignoring earlier and future plays', () => {
    const a = song(1), b = song(2), c = song(3);
    const tracks = history([a, ago(7), ago(6), now], [b, ago(7), now], [c, now, ago(-1)]);
    expect(pickHomeSeeds(tracks, now)).toMatchObject([{ song: { id: '1' }, weekly: 2 }]);
    expect(pickHomeSeeds(tracks, ago(-8))).toEqual([]);
  });

  it('ranks frequent songs first, rotates artists and fills remaining slots with repeats', () => {
    const a = song(1), b = song(2, { artist: 'ARTIST 1 / guest' }), c = song(3), d = song(4);
    const tracks = history([a, now, now, now, now], [b, now, now, now], [c, now, now]);
    expect(pickHomeSeeds(tracks, now).map(item => item.song.id)).toEqual(['1', '3', '2']);
    Object.assign(tracks, history([d, ago(1), ago(1)]));
    expect(pickHomeSeeds(tracks, now).map(item => item.song.id)).toEqual(['1', '3', '4']);
  });

  it('falls back to the newest distinct favorite recordings without sorting the source in place', () => {
    const a = song(1, { addedAt: ago(1).getTime() / 1000 });
    const b = song(2, { addedAt: ago(2).getTime() });
    const c = song(3), d = song(4);
    const favorites = [c, b, a, { ...a, hash: 'different' }, { ...b, mixSongId: 6 }, d];
    expect(pickHomeFavoriteSeeds(favorites)).toEqual([a, b, c]);
    expect(favorites[0]).toBe(c);
  });

  it('never suggests a local, cloud drive, plugin, unavailable or unidentified seed', () => {
    const invalid = [
      song(1, { localFilePath: 'file:///song' }), song(2, { resolvedUrl: 'content://song' }), song(3, { hash: 'LOCAL_3' }),
      song(4, { sourcePluginId: 'external' }), song(5, { isCloudTrack: true }), song(6, { isGray: true }),
      song(7, { hash: ' ' }), song(8, { title: '未知歌曲' }), song(9, { mixSongId: undefined }),
      song(10, { mixSongId: -1 }), song(11, { mixSongId: Infinity }), song(12, { mixSongId: 0 }),
    ];
    expect(pickHomeFavoriteSeeds(invalid)).toEqual([]);
    expect(pickHomeSeeds(history(...invalid.map((s): [Song, Date, Date] => [s, now, now])), now)).toEqual([]);
  });

  it('keeps service order within fresh and familiar groups, hiding the seed, repeats and unavailable tracks', () => {
    const seed = song(1), a = song(2), b = song(3), c = song(4), d = song(5), e = song(6);
    const tracks = history([a, ago(12)], [d, now], [e, ago(6), now]);
    const candidates = [
      a, { ...seed, hash: 'other' }, { ...seed, hash: 'hash1', mixSongId: 80 }, b,
      { ...b, hash: 'HASH31' }, d, e, song(7, { isGray: true }), song(8, { hash: '' }), c,
    ];
    expect(filterHomeRelated(candidates, seed, tracks, now)).toEqual([b, c, a, d]);
  });
});

describe('Long time no see', () => {
  it('uses the exact favorite recording and actual last play, counting local days', () => {
    const old = song(1), recent = song(2), otherVersion = { ...old, hash: 'live' };
    const updated = { ...old, hash: 'hash1', coverUrl: 'fresh', addedAt: ago(200).getTime() };
    const tracks = history([old, ago(91), ago(90)], [recent, ago(99), ago(89)]);
    expect(pickHomeRediscovery(tracks, [otherVersion, recent], now)).toBeNull();
    expect(pickHomeRediscovery(tracks, [otherVersion, updated, recent], now)).toEqual({ song: updated, daysAway: 90, count: 2 });
    expect(pickHomeRediscovery({}, [updated], now)).toBeNull();
    expect(pickHomeOldFavorite(tracks, [updated], now)).toBeNull();
    tracks.hash1.lastPlayedAt = 1;
    expect(pickHomeRediscovery(tracks, [updated], now)).toBeNull();
  });

  it('prefers repeated favorites, remains stable within a day and rotates at midnight', () => {
    const a = song(1), b = song(2), c = song(3);
    const tracks = history([a, ago(93), ago(92)], [b, ago(92), ago(91)], [c, ago(99)]);
    const pick = pickHomeRediscovery(tracks, [a, b, c], now);
    expect([a, b]).toContain(pick?.song);
    expect(pickHomeRediscovery(tracks, [c, b, a], ago(0))).toEqual(pick);
    const tomorrow = pickHomeRediscovery(tracks, [a, b, c], ago(-1));
    expect(tomorrow?.song).toBe(pick?.song === a ? b : a);
    expect(pickHomeRediscovery(tracks, [c], now)?.song).toBe(c);
  });

  it('only reports time since favoriting when history is absent and the timestamp is credible', () => {
    const a = song(1, { addedAt: ago(90).getTime() });
    const b = song(2, { addedAt: ago(95).getTime() / 1000 });
    expect(pickHomeOldFavorite({}, [a], now)).toEqual({ song: a, daysSinceAdded: 90 });
    expect(pickHomeOldFavorite({}, [b], now)).toEqual({ song: b, daysSinceAdded: 95 });
    const invalid = [undefined, 0, 123, -1, Infinity, ago(89).getTime(), ago(-1).getTime()];
    expect(pickHomeOldFavorite({}, invalid.map((addedAt, id) => song(id, { addedAt })), now)).toBeNull();
    expect(pickHomeOldFavorite(history([a, now]), [a, { ...b, isGray: true }], now)).toBeNull();
  });
});
