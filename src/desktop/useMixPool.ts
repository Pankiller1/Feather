import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { getPlaylistCacheKey } from '@/services/playback/playlistCoverResolver';
import { readPlaylistSnapshot } from '@/services/playback/playlistSnapshotCache';
import { isLocalAudioUri } from '@/services/playback/urlResolver';
import { canUseKugou, getMusicScope, getScopeRevision } from '@/services/providers/context';
import { usePlayerStore } from '@/stores/player';
import { usePlaylistsStore } from '@/stores/playlists';
import { useStatsStore } from '@/stores/stats';
import type { Song } from '@/types/music';
import { formatLocalMonth } from '@/utils/date';
import { shiftMonthKey } from '@/utils/monthlyReport';
import { useDesktopLocalLibraryStore } from './desktopLocalLibraryStore';
import { localTrackToSong } from './localAudioHelper';
import { collectMixCandidates } from './smartMixes';

export function useMixPool() {
  const player = usePlayerStore();
  const playlists = usePlaylistsStore();
  const stats = useStatsStore();
  const local = useDesktopLocalLibraryStore();
  const now = ref(new Date());
  const favorites = shallowRef<Song[]>([]);

  let timer: ReturnType<typeof setInterval>;
  onMounted(() => {
    void local.hydrateOnce();
    timer = setInterval(() => { now.value = new Date(); }, 60_000);
  });
  onUnmounted(() => clearInterval(timer));

  watch([
    getScopeRevision,
    () => canUseKugou() && playlists.favoritePlaylist,
    () => canUseKugou() && playlists.playlistMutationSeq,
  ], async ([revision, fav], _, cleanup) => {
    favorites.value = [];
    if (!fav) return;
    let cancelled = false;
    cleanup(() => { cancelled = true; });
    const snap = await readPlaylistSnapshot(getPlaylistCacheKey(fav));
    if (!cancelled && revision === getScopeRevision() && snap) favorites.value = snap.songs;
  }, { immediate: true });

  const library = computed(() => local.tracks.map(localTrackToSong));
  const pool = computed(() => {
    const { platform, userId } = getMusicScope();
    // The account archive can still be loading after switching providers.
    const ready = stats.tracksAccountId === userId && stats.archiveScope.startsWith('.netease.') === (platform === 'netease');
    const lastYear = shiftMonthKey(formatLocalMonth(now.value), -12);
    return collectMixCandidates({
      library: library.value,
      favorites: canUseKugou()
        ? [...favorites.value, ...player.cloudFavoriteSongs, ...player.localFavorites]
        : player.localFavorites,
      recent: player.recentPlays,
      listened: ready ? stats.listenedTracks : {},
      stats: ready ? stats.songs : {},
      anniversaryStats: ready ? stats.monthly[lastYear]?.songs : undefined,
      isLiked: player.isSongFavorite,
      now: now.value,
    }).filter(({ song }) => (song.platform || 'kugou') === platform || isLocalAudioUri(song.resolvedUrl));
  });
  return { pool, library, now };
}
