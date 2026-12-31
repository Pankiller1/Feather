import { computed, watch } from 'vue';
import { getTrackKey } from '@/services/playback/trackUtils';
import { getMusicScope } from '@/services/providers/context';
import { isLocalTrackSong, usePlayerStore } from '@/stores/player';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { useStatsStore } from '@/stores/stats';
import { formatLocalDate } from '@/utils/date';
import { listeningKey } from '@/utils/listeningHistory';
import { daylightAt } from './companion';
import type { SongReaction } from './motion';

// Send one-shot cues, never song metadata or replayable flags in a status snapshot.
export function useSongReactions(active: () => boolean, react: (kind: SongReaction) => void) {
  const player = usePlayerStore();
  const library = useNeteaseLibraryStore();
  const stats = useStatsStore();
  const songKey = computed(() => active() && player.currentSong ? getTrackKey(player.currentSong) : '');
  // Wait out the switch gesture and rapid skips. Consult the archive once,
  // before the current play is counted, never on a seek or decoder restart.
  const opening = computed(() => {
    if (!songKey.value || !player.isPlaying || player.isBuffering) return 'paused';
    return player.currentTimeMs < 2000 ? 'start' : player.currentTimeMs < 5000 ? 'recognize' : 'past';
  });
  let pending = false;
  let greeted = '';
  watch([songKey, opening], ([key, phase], [lastKey]) => {
    if (key !== lastKey) pending = !!key && player.currentTimeMs < 2000;
    if (!pending || phase === 'paused' || phase === 'start') return;
    pending = false;
    if (phase !== 'recognize' || !player.currentSong) return;
    const scope = getMusicScope();
    const ready = stats.tracksAccountId === scope.userId &&
      stats.archiveScope.startsWith('.netease.') === (scope.platform === 'netease');
    const past = ready ? stats.listenedTracks[listeningKey(player.currentSong)] : undefined;
    const now = new Date();
    const today = formatLocalDate(now);
    const morning = daylightAt(now.getHours()) === 'morning' && greeted !== today &&
      ready && !stats.daily[today]?.plays;
    if (morning) greeted = today;
    if (past && past.lastPlayedAt > 0 && now.getTime() - past.lastPlayedAt >= 30 * 86400_000) {
      react('rediscovery');
    } else if (player.isCurrentFavorite || (past && past.count >= 5)) {
      react('familiar');
    } else if (morning) react('morning');
  }, { immediate: true });
  const loopPosition = computed(() => songKey.value && player.isPlaying && !player.isBuffering &&
    player.playMode === 'repeat-one' ? player.currentTimeMs : -1);
  let seekingUntil = 0;
  watch([songKey, loopPosition], ([key, pos], [lastKey, lastPos]) => {
    if (!key || !lastKey) return;
    if (key !== lastKey) {
      react('switch');
    } else if (pos >= 0 && pos < 1500 && lastPos > 3000 && lastPos >= player.durationMs - 6000 &&
        performance.now() >= seekingUntil) {
      // The decoder can wrap slightly early with the outro still in its ring buffer.
      react('encore');
    }
  });

  // Loading an existing collection or switching to an already liked track
  // should never count as a new favorite.
  player.$onAction(({ name, args, after }) => {
    if (name === 'seek') {
      pending = false;
      seekingUntil = performance.now() + 1800;
    }
    if (name !== 'toggleFavorite' || !songKey.value) return;
    const song = args[0];
    if (song.platform === 'netease' && !isLocalTrackSong(song)) return;
    const key = getTrackKey(song);
    if (key !== songKey.value || player.isCurrentFavorite) return;
    pending = false;
    after(() => {
      if (key === songKey.value && player.isCurrentFavorite) react('favorite');
    });
  });
  watch(() => library.lastChange, change => {
    if (songKey.value && change?.kind === 'like' && player.currentSong?.platform === 'netease' &&
        change.id === player.currentSong.id && player.isCurrentFavorite) {
      pending = false;
      react('favorite');
    }
  });
}
