import type { MusicCatalog } from '@/services/providers/registry';
import type { usePlayerStore } from '@/stores/player';
import type { PlaylistSummary, Song } from '@/types/music';
import { readPlaylistSnapshot, shouldSyncPlaylistSnapshot } from './playlistSnapshotCache';

// Both home screens need favorite seeds before the library has been opened.
// A later account, manual refresh or heart edit takes precedence over this read.
export async function warmHomeFavorites(
  lists: PlaylistSummary[], catalog: Pick<MusicCatalog,'getPlaylistTracksPaged'>,
  player: Pick<ReturnType<typeof usePlayerStore>, 'cloudFavoriteSongs' | 'syncFavoritesFromPlaylist'>,
  initial: Song[], current: () => boolean,
) {
  const fav = lists.find(row => row.isFavorite);
  if (!fav?.listId || !current()) return;
  const { globalCollectionId, listId } = fav;
  // Bare list IDs can repeat across accounts.
  const snap = globalCollectionId ? await readPlaylistSnapshot(globalCollectionId).catch(() => null) : null;
  if (!current() || player.cloudFavoriteSongs !== initial) return;
  if (snap?.songs.length) {
    void player.syncFavoritesFromPlaylist(listId, snap.songs, globalCollectionId);
    // Don't replace a complete large list with only its first page.
    if (Math.max(snap.songs.length, fav.trackCount) > 300 || !shouldSyncPlaylistSnapshot(snap, fav)) return;
  }
  const previous = player.cloudFavoriteSongs;
  void catalog.getPlaylistTracksPaged({ globalCollectionId, listId, page:1, pagesize:300 })
    .then(({ songs }) => {
      if (!current() || player.cloudFavoriteSongs !== previous || !songs.length) return;
      void player.syncFavoritesFromPlaylist(listId, songs, globalCollectionId);
    }).catch(() => {});
}
