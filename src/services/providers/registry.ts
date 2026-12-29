import type { AlbumSummary, ArtistSummary, HotSearchTab, PlaylistSummary, Song } from '@/types/music';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { neteaseCatalog } from '@/services/netease/catalog';
import { getMusicScope, type MusicPlatform } from './context';

type Search<T> = (keywords: string, page?: number, pageSize?: number) => Promise<T>;
type SongResults = { songs: Song[]; total: number };

interface PlaylistRequest {
  globalCollectionId?: string;
  listId?: string;
  createGid?: string;
  isOwner?: boolean;
}

// Keep provider-specific authentication, wire formats and transport out of views.
export interface MusicCatalog {
  getHotSearchTabs(): Promise<HotSearchTab[]>;
  searchSongs: Search<SongResults>;
  searchByLyrics: Search<SongResults>;
  searchArtists: Search<ArtistSummary[]>;
  searchAlbums: Search<AlbumSummary[]>;
  searchPlaylists: Search<PlaylistSummary[]>;
  getEverydayRecommend(): Promise<Song[]>;
  getFollowArtistsNewSongs?(limit?: number): Promise<Song[]>;
  getUserPlaylists(): Promise<PlaylistSummary[]>;
  getPlaylistTracksPaged(query: PlaylistRequest & { page?: number; pagesize?: number }):
    Promise<SongResults & { hasMore: boolean; pageSizeReturned: number }>;
  fetchAllPlaylistTracks(query: PlaylistRequest & {
    expectedCount?: number;
    signal?: { aborted: boolean };
    onProgress?: (songs: Song[], total: number, done: boolean) => void;
  }): Promise<SongResults>;
}

interface MusicProvider {
  id: MusicPlatform;
  nameKey: `platforms.${MusicPlatform}`;
  catalog: MusicCatalog | null;
}

const providers = [
  { id: 'kugou', nameKey: 'platforms.kugou', catalog: kugouApi },
  { id: 'netease', nameKey: 'platforms.netease', catalog: neteaseCatalog },
] as const satisfies readonly MusicProvider[];

export const platforms = providers.map(({ id, nameKey, catalog }) => ({
  id, nameKey, available: catalog !== null,
}));

export function getCatalog(): MusicCatalog | null {
  return providers.find(p => p.id === getMusicScope().platform)?.catalog ?? null;
}
