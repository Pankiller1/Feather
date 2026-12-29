import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateMusicScope } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import { kugouApi } from '@/services/kugou/kugouEngine';
import {
  getPlaylistDetail, getPlaylistPage, getRecommendedPlaylists, neteaseCatalog, searchPlaylistPage,
} from '@/services/netease/catalog';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/netease/bridge', () => ({ requestNetease: request }));

const song = {
  id: 7, name: 'Demo', dt: 172500, ar: [{ id: 2, name: 'A' }, { id: 3, name: 'B' }],
  al: { id: 6, name: 'Record', picUrl: 'http://p1.music.126.net/album.jpg' },
  fee: 1, privilege: { st: -1 }, url: 'unused', lyrics: 'discard', hash: 'discard',
};
const playlist = {
  id: 42, name: 'Collection', trackCount: 12, creator: { userId: 8, nickname: 'C' },
  coverImgUrl: 'http://p2.music.126.net/cover.jpg', specialType: 5, privacy: 10,
};

beforeEach(() => {
  request.mockReset();
  activateMusicScope('netease', '8');
});
afterEach(() => activateMusicScope('kugou', ''));

describe('NetEase read-only catalog', () => {
  it('routes the current provider only and keeps KuGou unchanged', async () => {
    expect(getCatalog()).toBe(neteaseCatalog);
    activateMusicScope('kugou', '8');
    expect(getCatalog()).toBe(kugouApi);
    await expect(neteaseCatalog.getUserPlaylists()).rejects.toThrow('session changed');
    expect(request).not.toHaveBeenCalled();
  });

  it('normalizes both song formats without stream fields, raw lyrics or KuGou identifiers', async () => {
    request.mockResolvedValue({ result: { songs: [
      song, { id: '8', name: 'Other', duration: 2000, artists: song.ar, album: song.al }, null, {},
    ], songCount: 43 } });
    const { songs, total } = await neteaseCatalog.searchSongs('  demo ', 2, 30);
    expect(request).toHaveBeenCalledWith('search', { type: 1, keywords: 'demo', limit: 30, offset: 30 });
    expect(total).toBe(43);
    expect(songs).toHaveLength(2);
    expect(songs[0]).toEqual({
      id: '7', platform: 'netease', title: 'Demo', hash: '', artist: 'A / B',
      artists: [{ id: '2', name: 'A' }, { id: '3', name: 'B' }], album: 'Record', albumId: '6',
      duration: 173, coverUrl: 'https://p1.music.126.net/album.jpg', isVip: true, isGray: true,
    });
    expect(songs[1]).toMatchObject({ duration: 2, artist: 'A / B', album: 'Record' });
    const matched = await neteaseCatalog.searchByLyrics('demo');
    expect(request).toHaveBeenLastCalledWith('search', expect.objectContaining({ type: 1006 }));
    expect(matched.songs[0]).toEqual(songs[0]);
  });

  it('requests the right artist and album search types and ignores invalid artwork', async () => {
    request.mockResolvedValueOnce({ result: { artists: [
      { id: 2, name: 'A', picUrl: 'https://music.126.net.evil.example/cover.jpg', musicSize: 8 },
    ] } }).mockResolvedValueOnce({ result: { albums: [
      { id: 6, name: 'Record', artists: song.ar, picUrl: '//p1.music.126.net/album.jpg' },
    ] } });
    expect((await neteaseCatalog.searchArtists('A'))[0]).toMatchObject({ id: '2', name: 'A', avatar: '', songCount: 8 });
    expect((await neteaseCatalog.searchAlbums('Record'))[0]).toMatchObject({
      id: '6', artistId: '2', artist: 'A / B', coverUrl: 'https://p1.music.126.net/album.jpg',
    });
    expect(request.mock.calls.map(([, params]) => params.type)).toEqual([100, 10]);
    expect(await neteaseCatalog.searchSongs('  ')).toEqual({ songs: [], total: 0 });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('uses server playlist counts and ownership for paginated search and details', async () => {
    request.mockResolvedValueOnce({ result: { playlistCount: 61, playlists: [playlist] } })
      .mockResolvedValueOnce({ playlist });
    const page = await searchPlaylistPage('Collection', 2, 30);
    expect(request).toHaveBeenCalledWith('search', { type: 1000, keywords: 'Collection', offset: 30, limit: 30 });
    expect(page).toMatchObject({ total: 61, hasMore: true });
    expect(page.playlists[0]).toMatchObject({
      id: '42', globalCollectionId: '42', trackCount: 12, isOwner: true, isFavorite: true,
      isPrivate: true, creator: 'C', coverUrl: 'https://p2.music.126.net/cover.jpg',
    });
    expect(await getPlaylistDetail('42')).toEqual(page.playlists[0]);
    await expect(getPlaylistDetail('a42')).rejects.toThrow('ID');
    await expect(getPlaylistPage('0', 1, 20)).rejects.toThrow('ID');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('lets guests use discovery while keeping personal endpoints dormant', async () => {
    activateMusicScope('netease', '');
    expect(await neteaseCatalog.getUserPlaylists()).toEqual([]);
    expect(await neteaseCatalog.getEverydayRecommend()).toEqual([]);
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ result: [{ ...playlist, coverImgUrl: undefined, picUrl: playlist.coverImgUrl }] })
      .mockResolvedValueOnce({ data: [{ searchWord: 'Demo', content: 'New' }] });
    expect((await getRecommendedPlaylists())[0]).toMatchObject({
      coverUrl: 'https://p2.music.126.net/cover.jpg', isOwner: false, isFavorite: false,
    });
    expect((await neteaseCatalog.getHotSearchTabs())[0].items).toEqual([{ keyword: 'Demo', reason: 'New', rank: 1 }]);
    expect(request.mock.calls.map(([operation]) => operation)).toEqual(['recommend', 'hot']);
  });

  it('paginates owned and saved playlists in server order and loads daily metadata', async () => {
    const saved = { ...playlist, id: 43, userId: 9 };
    request.mockResolvedValueOnce({ playlist: [playlist], more: true })
      .mockResolvedValueOnce({ playlist: [playlist, saved], more: false })
      .mockResolvedValueOnce({ data: { dailySongs: [song] } });
    expect((await neteaseCatalog.getUserPlaylists()).map(p => [p.id, p.isOwner])).toEqual([['42', true], ['43', false]]);
    expect(request).toHaveBeenNthCalledWith(2, 'userPlaylists', { limit: 50, offset: 1 });
    expect((await neteaseCatalog.getEverydayRecommend())[0]).toMatchObject({ platform: 'netease', id: '7' });
  });

  it('distinguishes a valid empty collection from missing or mismatched response data', async () => {
    request.mockResolvedValueOnce({ result: [] })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ playlist })
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ songs: [], total: 0, hasMore: false });
    expect(await getRecommendedPlaylists()).toEqual([]);
    await expect(getRecommendedPlaylists()).rejects.toThrow('unavailable');
    await expect(getPlaylistDetail('43')).rejects.toThrow('unavailable');
    await expect(neteaseCatalog.getEverydayRecommend()).rejects.toThrow('unavailable');
    expect(await neteaseCatalog.getPlaylistTracksPaged({ globalCollectionId: '42' }))
      .toEqual({ songs: [], total: 0, hasMore: false, pageSizeReturned: 0 });
  });

  it('uses one-based track pages and accumulates full lists without skipping the last short page', async () => {
    const first = Array.from({ length: 250 }, (_, i) => ({ ...song, id: i + 1 }));
    request.mockResolvedValueOnce({ songs: first, total: 251, hasMore: true })
      .mockResolvedValueOnce({ songs: [{ ...song, id: 251 }], total: 251, hasMore: false });
    const onProgress = vi.fn();
    const result = await neteaseCatalog.fetchAllPlaylistTracks({ listId: '42', onProgress });
    expect(request).toHaveBeenNthCalledWith(2, 'playlistPage', { id: '42', limit: 250, offset: 250 });
    expect(result.songs.map(s => s.id)).toEqual(Array.from({ length: 251 }, (_, i) => String(i + 1)));
    expect(onProgress.mock.calls.map(([songs, total, done]) => [songs.length, total, done]))
      .toEqual([[250, 251, false], [251, 251, true]]);
  });

  it('stops a cancelled fetch and rejects replies after switching platforms even on a round trip', async () => {
    const signal = { aborted: false };
    request.mockResolvedValueOnce({ songs: [song], total: 400, hasMore: true });
    const result = await neteaseCatalog.fetchAllPlaylistTracks({
      globalCollectionId: '42', signal, onProgress: () => { signal.aborted = true; },
    });
    expect(result.songs).toHaveLength(1);
    request.mockImplementationOnce(async () => {
      activateMusicScope('kugou', '8');
      activateMusicScope('netease', '8');
      return { playlist: [playlist], more: true };
    });
    await expect(neteaseCatalog.getUserPlaylists()).rejects.toThrow('session changed');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
