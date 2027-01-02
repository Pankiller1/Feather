import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import { getDailyDislikeKey, useDailyDislike } from '@/composables/useDailyDislike';
import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { useAccountsStore } from '@/stores/accounts';
import { useNetworkStore } from '@/stores/network';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore } from '@/stores/stats';
import { useUiStore } from '@/stores/ui';
import type { Song } from '@/types/music';
import { formatLocalDate } from '@/utils/date';
import { listeningKey } from '@/utils/listeningHistory';
import {
  filterHomeRelated, pickHomeFavoriteSeeds, pickHomeOldFavorite, pickHomeRediscovery, pickHomeSeeds, type HomeMemory,
} from '@/utils/homeRecommendations';
import { useI18n } from '@/i18n';

export function useHomeRecommendations(includeMemory = true) {
  const accounts = useAccountsStore();
  const player = usePlayerStore();
  const stats = useStatsStore();
  const network = useNetworkStore();
  const ui = useUiStore();
  const { effectiveLocale } = useI18n();
  const dislikes = useDailyDislike();
  const active = ref(true);
  const ready = ref(false);
  const today = shallowRef(new Date());
  const memory = shallowRef<HomeMemory | null>(null);
  const batch = shallowRef<{ id: number; songs: Song[] } | null>(null);
  const pendingId = ref(0);
  const loading = computed(() => pendingId.value !== 0);
  let request = 0;

  const user = computed(() => {
    const uid = accounts.activeAccount?.userid;
    return canUseKugou() && accounts.isLoggedIn && uid && stats.tracksAccountId === uid && ready.value ? uid : '';
  });
  watch(getScopeRevision, async revision => {
    ready.value = false;
    if (!canUseKugou()) return;
    await dislikes.ensureDislikedLoaded();
    if (revision === getScopeRevision()) ready.value = true;
  }, { immediate: true, flush: 'sync' });

  const favorites = computed(() => user.value ? dislikes.filterDailySongs(player.cloudFavoriteSongs) : []);
  const favoriteSeeds = computed(() => pickHomeFavoriteSeeds(favorites.value));
  const seeds = computed(() => {
    if (!user.value) return [];
    const frequent = pickHomeSeeds(stats.listenedTracks, today.value,
      song => !dislikes.dislikedKeySet.value.has(getDailyDislikeKey(song)));
    if (frequent.length === 3) return frequent;
    const liked = favoriteSeeds.value
      .filter(song => !frequent.some(s => s.song.mixSongId === song.mixSongId || listeningKey(s.song) === listeningKey(song)))
      .map(song => ({ song, weekly: 0 }));
    return [...frequent, ...liked].slice(0, 3);
  });
  const seed = computed(() => seeds.value.find(s => s.song.mixSongId === batch.value?.id));
  const recommendations = computed(() => seed.value && batch.value ? dislikes.filterDailySongs(batch.value.songs) : []);

  // Keep the day's choice in place when listening to it updates the play count.
  function chooseMemory() {
    memory.value = pickHomeRediscovery(stats.listenedTracks, favorites.value, today.value)
      ?? pickHomeOldFavorite(stats.listenedTracks, favorites.value, today.value);
  }

  async function loadGroup(rotate = false) {
    const options = seeds.value;
    if (!options.length || !network.isOnline || !active.value) return;
    // The archive and favorites may arrive separately during startup.
    if (!rotate && options[0].song.mixSongId === pendingId.value) return;
    const previous = batch.value?.id;
    const start = rotate ? options.findIndex(s => s.song.mixSongId === previous) + 1 : 0;
    const uid = user.value;
    const revision = getScopeRevision();
    const seq = ++request;
    const tried = new Set<number>();
    try {
      while (tried.size < 3) {
        const order = rotate ? [...options.slice(start), ...options.slice(0, start)] : seeds.value;
        const song = order.find(s => s.song.mixSongId && !tried.has(s.song.mixSongId)
          && (!rotate || s.song.mixSongId !== previous))?.song;
        if (!song?.mixSongId) break;
        const id = song.mixSongId;
        tried.add(id);
        pendingId.value = id;
        const raw = await kugouApi.getSongRecommendations(id).catch(() => []);
        if (revision !== getScopeRevision() || seq !== request || user.value !== uid || !active.value) return;
        if (!seeds.value.some(item => item.song.mixSongId === id)) continue;
        const filter = (songs: Song[]) =>
          filterHomeRelated(dislikes.filterDailySongs(songs), song, stats.listenedTracks, today.value);
        let songs = filter(raw);
        // Only fall back to music with a real connection to the selected song.
        if (!songs.length) {
          songs = filter(favorites.value.filter(s =>
            (song.albumId && song.albumId === s.albumId)
            || (song.artist && song.artist !== '未知歌手' && song.artist === s.artist)));
        }
        if (songs.length) {
          batch.value = { id, songs: songs.slice(0, 20) };
          return;
        }
      }
      if (rotate) ui.showToast(effectiveLocale.value === 'en' ? 'No more recommendations for now'
        : effectiveLocale.value === 'zh-TW' ? '暫時沒有更多推薦' : '暂时没有更多推荐');
    } finally {
      if (seq === request) pendingId.value = 0;
    }
  }

  watch([user, today], () => {
    request++;
    batch.value = null;
    pendingId.value = 0;
    memory.value = null;
  }, { flush: 'sync' });
  if (includeMemory) watch([user, today, favorites], chooseMemory, { immediate: true });
  const seedIds = computed(() => seeds.value.map(s => s.song.mixSongId).join(','));
  watch([active, seedIds, user, today, () => network.lastRecoveredAt, () => recommendations.value.length === 0], () => {
    if (!active.value || (seed.value && recommendations.value.length)) return;
    if (seedIds.value) void loadGroup();
  }, { immediate: true });

  function checkDay() {
    const now = new Date();
    if (formatLocalDate(now) !== formatLocalDate(today.value)) today.value = now;
  }
  const timer = setInterval(checkDay, 60_000);
  onActivated(() => { checkDay(); active.value = true; });
  onDeactivated(() => {
    active.value = false;
    request++;
    pendingId.value = 0;
  });
  onUnmounted(() => { clearInterval(timer); request++; });

  return {
    today, memory, seed, recommendations, loading, loadGroup,
    canRotate: computed(() => seeds.value.length > 1 && network.isOnline),
  };
}
