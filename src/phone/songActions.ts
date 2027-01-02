import type { InjectionKey } from 'vue';
import type { PlaylistSummary, Song } from '@/types/music';

export type SongPage = 'artist' | 'album';
export const openSongPage: InjectionKey<(song:Song, kind:SongPage) => void> = Symbol('openSongPage');

export function sameRecording(a:Song, b?:Song | null) {
  if (!b || (a.platform || 'kugou') !== (b.platform || 'kugou')) return false;
  if (a.hash && b.hash) return a.hash.toLowerCase() === b.hash.toLowerCase();
  return !!a.id && a.id === b.id;
}

export function canRemoveSong(list:PlaylistSummary | null | undefined, song:Song) {
  return !!list?.listId && list.isOwner !== false && (list.isFavorite || (list.isOwner && !list.isSystem))
    && !list.collectedAlbumId && (!song.platform || song.platform === 'kugou') && (Number(song.fileId) > 0 || !!song.hash);
}
