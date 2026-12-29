import type { AlbumSummary, ArtistSummary } from '@/types/music';

export function artistRoute(art: ArtistSummary) {
  return {
    path: `/artist/${encodeURIComponent(art.id)}`,
    query: { name: art.name, avatar: art.avatar },
  };
}

export function albumRoute(al: AlbumSummary) {
  return {
    path: `/album/${encodeURIComponent(al.id)}`,
    query: { name: al.name, cover: al.coverUrl, artist: al.artist, artistId: al.artistId || '' },
  };
}
