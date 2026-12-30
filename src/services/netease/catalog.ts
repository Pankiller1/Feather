import type { AlbumSummary, ArtistSummary, PlaylistSummary, Song } from '@/types/music';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import type { MusicCatalog } from '@/services/providers/registry';
import { requestNetease } from '@/services/netease/bridge';

type Row = Record<string, unknown>;
const row = (value: unknown): Row =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(row) : [];
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const count = (value: unknown) => Number.isSafeInteger(Number(value)) ? Math.max(0, Number(value)) : 0;
const idOf = (value: unknown) => typeof value === 'string' && /^[1-9]\d*$/.test(value)
  ? value : typeof value === 'number' && count(value) ? String(value) : '';
const named = (values: unknown) => rows(values).filter(item => idOf(item.id) && text(item.name));

function cover(value: unknown): string {
  const source = text(value);
  if (!source) return '';
  try {
    const url = new URL(source.startsWith('//') ? 'https:' + source : source);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return '';
    if (!/(^|\.)music\.(126\.net|163\.com)$/.test(url.hostname)) return '';
    url.protocol = 'https:';
    return url.href;
  } catch {
    return '';
  }
}

// Daily recommendations and cloud search use ar/al/dt. Some search results
// still use artists/album/duration. Both durations are in milliseconds.
function song(item: Row): Song {
  const album = row(item.al ?? item.album);
  const artists = rows(item.ar ?? item.artists)
    .map(artist => ({ id: idOf(artist.id), name: text(artist.name) }))
    .filter(artist => artist.name);
  return {
    platform: 'netease',
    id: idOf(item.id),
    hash: '',
    title: text(item.name),
    artist: artists.map(a => a.name).join(' / '),
    artists,
    albumId: idOf(album.id) || undefined,
    album: text(album.name),
    coverUrl: cover(album.picUrl),
    duration: Math.round(count(item.dt ?? item.duration) / 1000),
    isVip: Number(item.fee) === 1,
    isGray: Number(row(item.privilege).st) < 0,
  };
}

function artist(item: Row): ArtistSummary {
  return {
    id: idOf(item.id),
    name: text(item.name),
    avatar: cover(item.picUrl || item.img1v1Url),
    songCount: count(item.musicSize),
    albumCount: count(item.albumSize),
    fansCount: count(item.fansSize),
    isFollow: item.followed === true,
  };
}

function album(item: Row): AlbumSummary {
  const artists = rows(item.artists);
  const primary = row(item.artist ?? artists[0]);
  const published = new Date(count(item.publishTime));
  return {
    id: idOf(item.id),
    name: text(item.name),
    artistId: idOf(primary.id) || undefined,
    artist: artists.map(a => text(a.name)).filter(Boolean).join(' / ') || text(primary.name),
    coverUrl: cover(item.picUrl),
    songCount: count(item.size),
    publishDate: published.getTime() ? published.toISOString().slice(0, 10) : undefined,
  };
}

function playlist(item: Row): PlaylistSummary {
  const creator = row(item.creator);
  const id = idOf(item.id);
  const createUserId = idOf(item.userId) || idOf(creator.userId);
  const isOwner = !!createUserId && createUserId === getMusicScope().userId;
  return {
    id, listId: id, globalCollectionId: id,
    name: text(item.name),
    coverUrl: cover(item.coverImgUrl || item.picUrl),
    trackCount: count(item.trackCount),
    description: text(item.description || item.copywriter),
    creator: text(creator.nickname),
    createUserId,
    isOwner,
    isFavorite: isOwner && Number(item.specialType) === 5,
    isSystem: Number(item.specialType) > 0,
    isPrivate: Number(item.privacy) === 10,
  };
}

function pagination(page: number, size: number, max: number) {
  const limit = Math.min(max, Math.max(1, count(size)));
  return { limit, offset: (Math.max(1, count(page)) - 1) * limit };
}

async function search(keywords: string, type: 1 | 10 | 100 | 1000 | 1006, page = 1, size = 30) {
  const params = pagination(page, size, 100);
  const query = keywords.trim();
  if (!query) return { result: {} as Row, ...params };
  const response = await requestNetease('search', { keywords: query, type, ...params });
  return { result: row(response.result), ...params };
}

async function searchSongs(keywords: string, type: 1 | 1006, page?: number, size?: number) {
  const { result, offset } = await search(keywords, type, page, size);
  const songs = named(result.songs).map(song);
  return { songs, total: count(result.songCount) || (songs.length ? offset + songs.length : 0) };
}

export async function searchPlaylistPage(keywords: string, page: number, pageSize: number) {
  const { result, offset, limit } = await search(keywords, 1000, page, pageSize);
  const playlists = named(result.playlists).map(playlist);
  const total = count(result.playlistCount) || (playlists.length ? offset + playlists.length : 0);
  return { playlists, total, hasMore: playlists.length > 0 && offset + limit < total };
}

export async function getRecommendedPlaylists(): Promise<PlaylistSummary[]> {
  const response = await requestNetease('recommend', { limit: 18 });
  if (!Array.isArray(response.result)) throw new Error('NetEase recommendations unavailable');
  return named(response.result).map(playlist);
}

export async function getPlaylistDetail(id: string): Promise<PlaylistSummary> {
  if (!idOf(id)) throw new Error('Invalid NetEase playlist ID');
  const response = await requestNetease('playlistDetail', { id });
  const detail = row(response.playlist);
  if (idOf(detail.id) !== id || !text(detail.name)) throw new Error('NetEase playlist unavailable');
  return playlist(detail);
}

const TRACK_PAGE_SIZE = 250;

export async function getPlaylistPage(id: string, page: number, pageSize: number) {
  if (!idOf(id)) throw new Error('Invalid NetEase playlist ID');
  const params = pagination(page, pageSize, TRACK_PAGE_SIZE);
  const response = await requestNetease('playlistPage', { id, ...params });
  if (!Array.isArray(response.songs)) throw new Error('NetEase playlist tracks unavailable');
  const songs = named(response.songs).map(song);
  const total = Math.max(count(response.total), songs.length ? params.offset + songs.length : 0);
  const hasMore = response.hasMore === true && params.offset + params.limit < total;
  return { songs, total, hasMore };
}

function checkSession(revision = getScopeRevision()) {
  if (revision !== getScopeRevision() || getMusicScope().platform !== 'netease') {
    throw new Error('NetEase session changed');
  }
}

async function getUserPlaylists() {
  const revision = getScopeRevision();
  checkSession(revision);
  if (!getMusicScope().userId) return [];
  const playlists = new Map<string, PlaylistSummary>();
  let offset = 0;
  for (;;) {
    const response = await requestNetease('userPlaylists', { limit: 50, offset });
    checkSession(revision);
    if (!Array.isArray(response.playlist)) throw new Error('NetEase playlists unavailable');
    const previous = playlists.size;
    for (const item of named(response.playlist).map(playlist)) playlists.set(item.id, item);
    if (response.more !== true || previous === playlists.size) break;
    offset += response.playlist.length;
  }
  return [...playlists.values()];
}

export const neteaseCatalog: MusicCatalog = {
  async getHotSearchTabs() {
    const response = await requestNetease('hot');
    const items = rows(response.data).map((item, i) => ({
      keyword: text(item.searchWord), reason: text(item.content), rank: i + 1,
    })).filter(item => item.keyword);
    return items.length ? [{ title: '热搜榜', items }] : [];
  },
  searchSongs: (keywords, page, size) => searchSongs(keywords, 1, page, size),
  searchByLyrics: (keywords, page, size) => searchSongs(keywords, 1006, page, size),
  async searchArtists(keywords, page, size) {
    return named((await search(keywords, 100, page, size)).result.artists).map(artist);
  },
  async searchAlbums(keywords, page, size) {
    return named((await search(keywords, 10, page, size)).result.albums).map(album);
  },
  async searchPlaylists(keywords, page = 1, size = 30) {
    return (await searchPlaylistPage(keywords, page, size)).playlists;
  },
  async getEverydayRecommend() {
    checkSession();
    if (!getMusicScope().userId) return [];
    const response = await requestNetease('daily');
    const daily = row(response.data).dailySongs;
    if (!Array.isArray(daily)) throw new Error('NetEase daily recommendations unavailable');
    return named(daily).map(song);
  },
  getUserPlaylists,
  async getPlaylistTracksPaged({ globalCollectionId, listId, page = 1, pagesize = TRACK_PAGE_SIZE }) {
    const result = await getPlaylistPage(globalCollectionId || listId || '', page, pagesize);
    return { ...result, pageSizeReturned: result.songs.length };
  },
  async fetchAllPlaylistTracks({ globalCollectionId, listId, signal, expectedCount, onProgress }) {
    const revision = getScopeRevision();
    const songs: Song[] = [];
    let total = count(expectedCount);
    for (let page = 1; !signal?.aborted; page++) {
      checkSession(revision);
      const result = await getPlaylistPage(globalCollectionId || listId || '', page, TRACK_PAGE_SIZE);
      checkSession(revision);
      if (signal?.aborted) break;
      songs.push(...result.songs);
      total = Math.max(result.total, songs.length);
      onProgress?.([...songs], total, !result.hasMore);
      checkSession(revision);
      if (!result.hasMore) break;
    }
    return { songs, total };
  },
};

export const roamModes = ['default', 'familiar', 'explore', 'focus', 'relax', 'sleep', 'rain', 'coffee', 'commute'] as const;
export type RoamMode = typeof roamModes[number];
export type NeteaseRadio = { kind: 'roam'; mode: RoamMode } | { kind: 'heartbeat'; playlist: string };

export function validRadio(value?: NeteaseRadio): value is NeteaseRadio {
  return value?.kind === 'roam' ? roamModes.includes(value.mode)
    : value?.kind === 'heartbeat' && typeof value.playlist === 'string' && !!idOf(value.playlist);
}

// Radio returns full songs. Heartbeat wraps each recommendation in songInfo.
// Use the same metadata whitelist as daily picks, never playback URLs from a feed.
export async function radioBatch(radio: NeteaseRadio, recent: readonly Song[]): Promise<Song[]> {
  const scope = getMusicScope();
  if (scope.platform !== 'netease' || !scope.userId || !validRadio(radio)) throw new Error('Invalid radio request');
  let data: unknown;
  if (radio.kind === 'roam') {
    data = (await requestNetease('roam', { mode: radio.mode })).data;
  } else {
    const id = [...recent].reverse().find(item => item.platform === 'netease' && !!idOf(item.id))?.id;
    if (!id) throw new Error('Invalid Heartbeat seed');
    data = (await requestNetease('heartbeat', { id, playlist: radio.playlist })).data;
  }
  if (!Array.isArray(data)) throw new Error('Invalid radio response');
  const seen = new Set(recent.map(item => item.id));
  const tracks: Song[] = [];
  for (const entry of rows(data)) {
    const item = song(row(entry.songInfo ?? entry));
    if (!item.id || !item.title || item.isGray || seen.has(item.id)) continue;
    seen.add(item.id);
    tracks.push(item);
  }
  return tracks;
}

// Shared response normalizers for NetEase discovery feeds.
export { row, rows, text, idOf, song, playlist, cover };
