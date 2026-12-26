import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useDesktopText } from './desktopText';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore, type SongPlayStat } from '@/stores/stats';
import { useUiStore } from '@/stores/ui';
import type { Song } from '@/types/music';
import { listeningKey } from '@/utils/listeningHistory';
import { resolveReplaySong } from '@/utils/replayPeriod';
import { useDesktopLocalLibraryStore } from './desktopLocalLibraryStore';
import { localTrackToSong } from './localAudioHelper';

export function useReplayCatalog() {
  const stats = useStatsStore();
  const player = usePlayerStore();
  const local = useDesktopLocalLibraryStore();
  const ui = useUiStore();
  const router = useRouter();
  const tr = useDesktopText();
  onMounted(() => { void local.hydrateOnce().catch(() => {}); });
  const library = computed(() => new Map(local.tracks.map(item => [item.id, item])));
  const recent = computed(() => {
    const entries = new Map<string, Song>();
    for (const song of player.recentPlays) entries.set(listeningKey(song), song);
    return entries;
  });
  function resolve(stat: SongPlayStat) {
    const track = library.value.get(stat.key);
    if (track) return localTrackToSong(track);
    return resolveReplaySong(stat, stats.listenedTracks, recent.value);
  }
  function play(stat: SongPlayStat) {
    const song = resolve(stat);
    if (song) {
      void player.playSong(song);
      return;
    }
    ui.showToast(tr('这台 Mac 上找不到此版本', '這台 Mac 上找不到此版本', 'This recording is unavailable on this Mac.'), 5000, {
      actionLabel: tr('搜索', '搜尋', 'Search'),
      onAction: () => void router.push({ path: '/search', query: { q: [stat.title, stat.artist].join(' ') } }),
    });
  }
  return { resolve, play };
}
