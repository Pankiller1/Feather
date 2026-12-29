<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconPlayerPauseFilled from '@iconify/icons-tabler/player-pause-filled';
import iconPlayerPlayFilled from '@iconify/icons-tabler/player-play-filled';
import iconChevronRight from '@iconify/icons-tabler/chevron-right';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconUser from '@iconify/icons-tabler/user';
import type { PlaylistSummary, Song } from '@/types/music';
import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import {
  backfillMissingPlaylistCovers,
  getPlaylistCacheKey,
} from '@/services/playback/playlistCoverResolver';
import {
  readDailyRecommendSnapshot,
  readPlaylistSnapshot,
  readPlaylistSortPref,
  resolveFavoriteQuickPlaySongs,
  shouldSyncPlaylistSnapshot,
  sortPlaylistSongs,
  writeDailyRecommendSnapshot,
} from '@/services/playback/playlistSnapshotCache';
import { useAccountsStore } from '@/stores/accounts';
import { usePlayerStore } from '@/stores/player';
import { usePlaylistsStore } from '@/stores/playlists';
import { useUiStore } from '@/stores/ui';
import { useNetworkStore } from '@/stores/network';
import { useI18n } from '@/i18n';
import { useDesktopStore } from '../desktopState';
import { useDesktopText } from '../desktopText';
import { useHomeRecommendations } from '../useHomeRecommendations';
import DesktopCoverCard from '../components/DesktopCoverCard.vue';
import DesktopHomeMemory from '../components/DesktopHomeMemory.vue';
import { useIntelligence } from '../ai/service';
import iconSparklesAI from '@iconify/icons-tabler/sparkles';
import DesktopHorizontalShelf from '../components/DesktopHorizontalShelf.vue';
import DesktopStationArt from '../components/DesktopStationArt.vue';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';

defineOptions({ name: 'DesktopHomeView' });

const router = useRouter();
const ai = useIntelligence();
const accounts = useAccountsStore();
const player = usePlayerStore();
const playlistsStore = usePlaylistsStore();
const ui = useUiStore();
const network = useNetworkStore();
const desktop = useDesktopStore();
const { t, effectiveLocale } = useI18n();
const tr = useDesktopText();
const { today, memory, seed, recommendations, loading: findingSongs, canRotate, loadGroup } = useHomeRecommendations();
const homeUid = computed(() => canUseKugou() && accounts.isLoggedIn ? accounts.activeAccount?.userid || '' : '');
const nextGroupLabel = computed(() => tr('换一组', '換一組', 'New picks'));
const seedTitle = computed(() => {
  const title = seed.value?.song.title;
  return tr(`因为你喜欢《${title}》`, `因為你喜歡《${title}》`, `Because you like “${title}”`);
});
const seedContext = computed(() => {
  if (!seed.value) return '';
  const n = seed.value.weekly;
  const reason = n
    ? tr(`近 7 天听了 ${n} 次`, `近 7 天聽了 ${n} 次`, `${n} plays in the last 7 days`)
    : tr('来自我喜欢', '來自我喜歡', 'From your favorites');
  return [seed.value.song.artist, reason].filter(Boolean).join(' · ');
});

const dailySongs = ref<Song[]>([]);
const followNewSongs = ref<Song[]>([]);
const playlists = computed(() => playlistsStore.playlists);
const refreshing = ref(false);

const EN_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const todayLabel = computed(() => {
  const now = today.value;
  if (effectiveLocale.value === 'en') {
    return `${EN_MONTHS[now.getMonth()]} ${now.getDate()}`;
  }
  return `${now.getMonth() + 1}月${now.getDate()}日`;
});

const greetingText = computed(() => {
  const h = new Date().getHours();
  const base =
    h >= 5 && h < 12
      ? t('home.greetingMorning')
      : h >= 12 && h < 18
        ? t('home.greetingAfternoon')
        : t('home.greetingEvening');
  const nick = accounts.activeAccount?.nickname?.trim();
  return nick ? `${base}${effectiveLocale.value === 'en' ? ', ' : '，'}${nick}` : base;
});

const dailyHeroCover = computed(() => dailySongs.value[0]?.coverUrl || '');
const isFmLivePlaying = computed(() => player.playMode === 'fm' && player.isPlaying);
const fmHeroCover = computed(() => {
  // 1. Live FM track cover updates in real time on every track change
  if (player.playMode === 'fm' && player.currentSong?.coverUrl) {
    return player.currentSong.coverUrl;
  }
  // 2. Selected style radio station cover when in radio mode
  if (player.fmMode === 'radio' && player.fmStation?.coverUrl) {
    return player.fmStation.coverUrl;
  }
  // 3. Remembered last played FM song cover
  if (player.lastFmSong?.coverUrl) {
    return player.lastFmSong.coverUrl;
  }
  // 4. Deterministic pool/mode-seeded fallback so changing FM style updates cover immediately
  const candidates = dailySongs.value.slice(1)
    .filter((song) => song.coverUrl && song.coverUrl !== dailyHeroCover.value);
  if (!candidates.length) return '';
  const seed = `${player.fmMode}:${player.fmPoolId}:${player.fmStation?.fmid || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return candidates[hash % candidates.length]?.coverUrl || '';
});
const fmHeroCaption = computed(() => {
  const song = player.playMode === 'fm' ? player.currentSong : player.lastFmSong;
  if (song?.title) return [song.title, song.artist].filter(Boolean).join(' · ');
  if (player.fmMode === 'radio') return player.fmStation?.name || t('home.fmSubtitle');
  const mode = player.fmMode === 'small' ? t('desktop.fm.modeSmall')
    : player.fmMode === 'peak' ? t('desktop.fm.modePeak') : t('desktop.fm.modeNormal');
  const pool = player.fmPoolId === 1 ? t('desktop.fm.poolStyle')
    : player.fmPoolId === 2 ? t('desktop.fm.poolExplore') : t('desktop.fm.poolTaste');
  return `${mode} · ${pool}`;
});

function playDaily() {
  if (dailySongs.value.length) void player.playQueue(dailySongs.value, 0);
  else void router.push('/daily');
}

function handleFmHeroPlayClick() {
  if (player.playMode === 'fm' && player.currentSong) {
    void player.togglePlay();
    return;
  }
  void player.playPersonalFm();
}

const stations = computed(() => [
  {
    id: 'daily' as const,
    poster: 'dt-apple-poster-daily',
    title: t('home.dailyCurated'),
    caption: dailySongs.value.length
      ? [
          t('desktop.home.dailyReady', { count: dailySongs.value.length }),
          dailySongs.value[0]?.title,
          dailySongs.value[0]?.artist,
        ].filter(Boolean).join(' · ')
      : t('home.dailySubtitle'),
    cover: dailyHeroCover.value,
    playing: false,
    action: dailySongs.value.length ? t('desktop.hero.playAll') : '',
    play: playDaily,
  },
  {
    id: 'fm' as const,
    poster: 'dt-apple-poster-fm',
    title: t('home.fmTitle'),
    caption: fmHeroCaption.value,
    cover: fmHeroCover.value,
    playing: isFmLivePlaying.value,
    action: isFmLivePlaying.value ? t('desktop.fm.pauseRoam') : t('desktop.fm.startRoam'),
    play: handleFmHeroPlayClick,
  },
]);

function formatDuration(sec?: number): string {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  if (s <= 0) return '--:--';
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function openPlaylist(pl: PlaylistSummary) {
  void router.push({
    path: `/playlist/${encodeURIComponent(pl.globalCollectionId || pl.id)}`,
    query: {
      name: pl.name,
      cover: pl.coverUrl,
      count: String(pl.trackCount),
      listId: pl.listId || '',
      favorite: pl.isFavorite ? '1' : '0',
      owner: pl.isOwner === false ? '0' : '1',
      intro: pl.description || '',
      createUserId: pl.createUserId || '',
      createListId: pl.createListId || '',
    },
  });
}

async function quickPlayPlaylist(pl: PlaylistSummary) {
  const revision = getScopeRevision();
  const current = () => canUseKugou() && revision === getScopeRevision();
  const key = getPlaylistCacheKey(pl);
  const snap = await readPlaylistSnapshot(key).catch(() => null);
  if (!current()) return;
  const orderSongs = async (raw: Song[]): Promise<Song[]> => {
    if (pl.isFavorite) return resolveFavoriteQuickPlaySongs(raw);
    const mode = await readPlaylistSortPref(key, false);
    return sortPlaylistSongs(raw, mode);
  };
  if (snap?.songs.length) {
    const ordered = await orderSongs(snap.songs);
    if (current()) void player.playQueue(ordered, 0);
    return;
  }
  try {
    const catalog = getCatalog();
    if (!catalog) return;
    const res = await catalog.getPlaylistTracksPaged({
      globalCollectionId: pl.globalCollectionId || pl.id,
      listId: pl.listId,
      page: 1,
      pagesize: 100,
    });
    if (!current()) return;
    if (res.songs.length) {
      const ordered = await orderSongs(res.songs);
      if (current()) void player.playQueue(ordered, 0);
    } else {
      openPlaylist(pl);
    }
  } catch {
    if (current()) openPlaylist(pl);
  }
}

function onSongContextMenu(song: Song, e: MouseEvent) {
  desktop.openContextMenu({
    x: e.clientX,
    y: e.clientY,
    song,
    songs: [song],
    playlistContext: null,
  });
}

let homeRequest = 0;
async function loadHomeData(force = false) {
  const seq = ++homeRequest;
  const revision = getScopeRevision();
  const uid = homeUid.value;
  const favoritesAtStart = player.cloudFavoriteSongs;
  const current = () => revision === getScopeRevision() && seq === homeRequest && uid === homeUid.value;
  refreshing.value = force;
  if (force) void loadGroup();
  try {
    const catalog = getCatalog();
    if (!uid || !catalog) {
      playlistsStore.reset();
      return;
    }

    if (!force) {
      const cachedDaily = await readDailyRecommendSnapshot(uid);
      if (!current()) return;
      if (cachedDaily?.length) {
        dailySongs.value = cachedDaily;
      }
    }

    const [daily, pls, followFresh] = await Promise.all([
      catalog.getEverydayRecommend().catch(() => []),
      playlistsStore.fetchPlaylists(true).catch(() => playlistsStore.playlists),
      catalog.getFollowArtistsNewSongs?.(16).catch(() => []) ?? [],
    ]);
    if (!current()) return;
    if (daily.length > 0) {
      dailySongs.value = daily;
      if (uid) void writeDailyRecommendSnapshot(uid, daily);
    }
    if (followFresh.length > 0) {
      followNewSongs.value = followFresh;
    }

    void backfillMissingPlaylistCovers(pls);

    const fav = pls.find((p) => p.isFavorite);
    if (fav && fav.listId) {
      // Bare list IDs can repeat across accounts.
      const snap = fav.globalCollectionId ? await readPlaylistSnapshot(fav.globalCollectionId) : null;
      if (!current() || player.cloudFavoriteSongs !== favoritesAtStart) return;
      if (snap?.songs.length) {
        void player.syncFavoritesFromPlaylist(fav.listId, snap.songs, fav.globalCollectionId);
      }
      // Don't replace a complete large list with only its first page.
      if (!snap?.songs.length || (Math.max(snap.songs.length, fav.trackCount) <= 300 && shouldSyncPlaylistSnapshot(snap, fav))) {
        const previous = player.cloudFavoriteSongs;
        catalog
          .getPlaylistTracksPaged({
            globalCollectionId: fav.globalCollectionId,
            listId: fav.listId,
            page: 1,
            pagesize: 300,
          })
          .then((res) => {
            if (!current() || player.cloudFavoriteSongs !== previous || !res.songs.length) return;
            void player.syncFavoritesFromPlaylist(fav.listId!, res.songs, fav.globalCollectionId);
          })
          .catch(() => {});
      }
    }
  } finally {
    if (current()) refreshing.value = false;
  }
}

watch(homeUid, () => {
  dailySongs.value = [];
  followNewSongs.value = [];
  void loadHomeData();
}, { immediate: true });
onUnmounted(() => { homeRequest++; });
watch(
  () => network.lastRecoveredAt,
  (ts) => {
    if (!ts) return;
    if (accounts.isLoggedIn && !dailySongs.value.length) {
      void loadHomeData();
    }
  },
);
</script>

<template>
  <div class="h-full dt-scroll px-8 pt-4 pb-28 select-none dt-stage-pad" data-desktop-home-view>
    <div class="dt-stage-container">
      <header class="flex items-center gap-3 pb-4 border-b border-[var(--hairline)]">
        <h1 class="dt-apple-title flex-1 truncate">{{ greetingText }}</h1>
        <span class="text-[13px] text-[var(--text-secondary)]">{{ todayLabel }}</span>
        <button
          v-if="accounts.isLoggedIn"
          type="button"
          class="w-7 h-7 rounded-full border-0 bg-[var(--bg-subtle)] hover:bg-[var(--dt-selected-row)] am-accent-text flex items-center justify-center cursor-pointer"
          :title="t('desktop.home.refresh')"
          :aria-label="t('desktop.home.refresh')"
          :disabled="refreshing"
          @click="loadHomeData(true)"
        >
          <Icon :icon="iconRefresh" class="w-4 h-4" :class="{ 'animate-spin': refreshing }" />
        </button>
      </header>

      <section class="dt-editorial-duo-grid mt-5" data-desktop-home-editorial-picks>
        <article v-for="station in stations" :key="station.id" class="dt-station">
          <div class="dt-apple-poster" :class="station.poster">
            <DesktopStationArt :station="station.id" class="absolute inset-0 w-full h-full" />
            <span class="dt-station-wordmark" aria-hidden="true">
              <template v-if="station.id === 'daily'">Daily<br />Mix</template>
              <template v-else>FM<br />Radio</template>
            </span>
            <Transition name="fm-cover-fade">
              <span v-if="station.cover" :key="station.cover" class="dt-station-album">
                <DesktopSmartImage :src="station.cover" eager />
              </span>
            </Transition>
          </div>
          <button
            type="button"
            class="dt-station-link block w-full min-w-0 p-0 text-left cursor-pointer"
            @click="router.push('/' + station.id)"
          >
            <span class="mt-2.5 flex items-center gap-1 text-[16px] font-semibold leading-tight">
              {{ station.title }}
              <Icon :icon="iconChevronRight" class="w-4 h-4 text-[var(--text-tertiary)]" />
            </span>
            <span class="block text-[13px] text-[var(--text-secondary)] truncate mt-0.5">
              {{ station.caption }}
            </span>
          </button>
          <button
            type="button"
            class="dt-station-play"
            :title="station.action || station.title"
            :aria-label="station.action ? station.title + ' · ' + station.action : station.title"
            @click="station.play"
          >
            <Icon
              :icon="station.playing ? iconPlayerPauseFilled : iconPlayerPlayFilled"
              class="w-1/2 h-1/2"
              :class="{ 'translate-x-[1px]': !station.playing }"
            />
          </button>
        </article>
      </section>

      <div v-if="!accounts.isLoggedIn" class="dt-home-section flex items-center gap-3">
        <Icon :icon="iconUser" class="w-5 h-5 shrink-0 am-accent-text" />
        <span class="flex-1 text-[14px] text-[var(--text-secondary)]">{{ t('home.loginCardDesc') }}</span>
        <button
          type="button"
          class="dt-spring-press h-8 shrink-0 px-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 text-[13px] font-semibold cursor-pointer"
          @click="ui.loginModalOpen = true"
        >
          {{ t('home.loginNow') }}
        </button>
      </div>

      <div v-if="seed && recommendations.length" class="dt-home-section" data-desktop-home-because>
        <DesktopHorizontalShelf
          :key="seed.song.mixSongId"
          :title="seedTitle"
        >
          <template #heading>
            <div class="min-w-0 flex items-center gap-3">
              <button
                type="button"
                class="group relative shrink-0 w-11 h-11 overflow-hidden rounded-[9px] border-0 p-0 cursor-pointer"
                :aria-label="t('common.play') + ' · ' + seed.song.title"
                @click="player.playSong(seed.song)"
                @contextmenu.prevent="onSongContextMenu(seed.song, $event)"
              >
                <DesktopSmartImage :src="seed.song.coverUrl" :alt="seed.song.title" />
                <span class="absolute inset-0 grid place-items-center bg-black/40 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                  <Icon :icon="iconPlayerPlayFilled" class="w-5 h-5" />
                </span>
              </button>
              <div class="min-w-0">
                <h2 class="dt-apple-section-title truncate" :title="seed.song.title">
                  {{ seedTitle }}
                </h2>
                <div class="mt-0.5 truncate text-[12.5px] text-[var(--text-secondary)]">{{ seedContext }}</div>
              </div>
            </div>
          </template>
          <template #header-extra>
            <button
              v-if="canRotate" type="button" class="dt-picks-action" data-home-next-group
              :disabled="findingSongs" :aria-label="nextGroupLabel" :title="nextGroupLabel"
              @click="loadGroup(true)"
            >
              <Icon :icon="iconRefresh" class="w-3.5 h-3.5" :class="{ 'animate-spin': findingSongs }" />
              <span>{{ nextGroupLabel }}</span>
            </button>
            <button
              type="button" class="dt-picks-action" data-home-play-group
              :aria-label="t('desktop.hero.playAll')" :title="t('desktop.hero.playAll')"
              @click="player.playQueue(recommendations, 0)"
            >
              <Icon :icon="iconPlayerPlayFilled" class="w-3.5 h-3.5 am-accent-text" />
              <span>{{ t('desktop.hero.playAll') }}</span>
            </button>
          </template>
          <div v-for="(song, idx) in recommendations" :key="song.hash" class="dt-home-cover shrink-0"
            @contextmenu.prevent="onSongContextMenu(song, $event)">
            <DesktopCoverCard
              :title="song.title" :subtitle="song.artist" :cover-url="song.coverUrl"
              @open="player.playQueue(recommendations, idx)"
              @play="player.playQueue(recommendations, idx)"
            />
          </div>
        </DesktopHorizontalShelf>
      </div>

      <button v-if="ai.settings.enabled && ai.settings.echo" type="button" @click="router.push('/desktop/replay')"
        class="flex w-full items-center gap-3 rounded-2xl p-4 mt-6 bg-[var(--bg-subtle)] hover:bg-[var(--dt-selected-row)] cursor-pointer text-left">
        <Icon :icon="iconSparklesAI" class="w-5 h-5 shrink-0 text-[var(--accent)]" />
        <strong class="text-sm shrink-0">{{ tr('昨日回响','昨日回響','Echoes') }}</strong>
        <span class="flex-1 truncate text-[13px] text-[var(--text-secondary)]">
          {{ ai.archive.echo?.lead || tr('从听歌记录中找回一首旧歌', '從聆聽記錄中找回一首舊歌', 'Rediscover a track from your listening history') }}
        </span>
        <span class="text-xs shrink-0 text-[var(--accent)]">Replay →</span>
      </button>
      <DesktopHomeMemory
        v-if="memory" :memory="memory" class="mt-6"
        @play="player.playSong(memory.song)"
        @contextmenu.prevent="onSongContextMenu(memory.song, $event)"
      />

      <!-- Playlists -->
      <div v-if="playlists.length" class="dt-home-section" data-desktop-home-playlists>
        <DesktopHorizontalShelf
          :title="t('home.yourPlaylists')"
          :action-label="`${t('desktop.home.viewAll')} (${playlists.length})`"
          :clickable-title="true"
          @title-click="router.push('/library')"
          @action-click="router.push('/library')"
        >
          <div v-for="pl in playlists.slice(0, 14)" :key="pl.id" class="dt-home-cover shrink-0">
            <DesktopCoverCard
              :title="pl.name"
              :subtitle="t('common.totalSongs', { count: pl.trackCount })"
              :playlist-key="getPlaylistCacheKey(pl)"
              :cover-url="pl.coverUrl"
              @open="openPlaylist(pl)"
              @play="quickPlayPlaylist(pl)"
            />
          </div>
        </DesktopHorizontalShelf>
      </div>

      <!-- Followed artists -->
      <section v-if="accounts.isLoggedIn && followNewSongs.length" class="dt-home-section" data-desktop-home-follow-new>
        <div class="flex items-center justify-between mb-3.5">
          <h2 class="dt-apple-section-title">
            {{ t('desktop.home.followNewTitle') }}
          </h2>
          <button
            type="button"
            class="h-7 px-3 rounded-full border border-[var(--hairline)] bg-[var(--bg-card)] hover:bg-[var(--dt-hover-row)] text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors duration-120"
            @click="player.playQueue(followNewSongs, 0)"
          >
            <Icon :icon="iconPlayerPlayFilled" class="w-3 h-3 am-accent-text" />
            <span>{{ t('desktop.hero.playAll') }}</span>
          </button>
        </div>
        <div class="dt-editorial-duo-grid">
          <button
            v-for="(song, idx) in followNewSongs.slice(0, 8)"
            type="button"
            :key="`fnew-${song.hash || song.id}-${idx}`"
            class="group min-w-0 text-left h-[58px] px-2.5 rounded-[11px] hover:bg-[var(--dt-hover-row)] flex items-center gap-3 cursor-pointer transition-colors duration-120"
            @click="player.playQueue(followNewSongs, idx)"
            @contextmenu.prevent="onSongContextMenu(song, $event)"
          >
            <div class="relative w-11 h-11 rounded-[9px] overflow-hidden bg-[var(--bg-subtle)] shrink-0">
              <DesktopSmartImage :src="song.coverUrl" :alt="song.title" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">{{ song.title }}</div>
              <div class="text-[11.5px] text-[var(--text-secondary)] truncate mt-0.5">{{ song.artist }}</div>
            </div>
            <span class="text-[11.5px] tabular-nums text-[var(--text-tertiary)] shrink-0 pr-1">
              {{ formatDuration(song.duration) }}
            </span>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.dt-editorial-duo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 20px;
  row-gap: 4px;
}

.dt-station {
  position: relative;
  display: grid;
  container-type: inline-size;
  min-width: 0;
}

.dt-apple-poster {
  grid-area: 1 / 1;
  position: relative;
  aspect-ratio: 600 / 320;
  overflow: hidden;
  border-radius: var(--dt-radius-card);
  isolation: isolate;
}

.dt-apple-poster-daily { background: #d92049; }
.dt-apple-poster-fm { background: #392abe; }

/* Extend the title's hit area over the artwork, below the independent play button. */
.dt-station-link::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--dt-radius-card);
}

.dt-station-link:focus-visible::after {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.dt-station-wordmark {
  position: absolute;
  top: 12%;
  left: 6%;
  color: #fff;
  font: 800 12.5cqi/0.94 -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
  letter-spacing: -0.038em;
}

.dt-station-album {
  position: absolute;
  top: 13%;
  right: 8.5%;
  width: 39.5%;
  aspect-ratio: 1;
  border-radius: 6%;
  overflow: hidden;
  box-shadow: 0 6px 18px #18002a40, 0 1px 4px #18002a26;
}

.dt-station-album:has([data-smart-image-fallback]) {
  display: none;
}

.dt-station-play {
  grid-area: 1 / 1;
  place-self: end start;
  margin: 0 0 6% 6%;
  z-index: 1;
  display: grid;
  place-items: center;
  width: clamp(32px, 8.5cqi, 46px);
  aspect-ratio: 1;
  border-radius: 50%;
  color: white;
  background: #ffffff38;
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  cursor: pointer;
  transition: background-color 150ms, color 150ms;
}

.dt-station-play:hover,
.dt-station-play:focus-visible {
  background: white;
  color: #17171a;
}

.dt-station-link:hover {
  color: var(--accent);
}

.dt-home-section {
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid var(--dt-hairline);
}

.dt-home-cover {
  width: calc((100% - (var(--columns) - 1) * 16px) / var(--columns));
  scroll-snap-align: start;
  --columns: 5;
}

.dt-picks-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 600;
  background: var(--bg-card);
  border: 1px solid var(--hairline);
  border-radius: 99px;
  cursor: pointer;
}
.dt-picks-action:hover { background: var(--dt-hover-row); }
.dt-picks-action:disabled { opacity: .55; cursor: default; }
@container dtstage (max-width: 610px) {
  .dt-picks-action { width: 28px; padding: 0; }
  .dt-picks-action span { display: none; }
}

@container dtstage (min-width: 1100px) {
  .dt-home-cover { --columns: 6; }
}

@container dtstage (max-width: 860px) {
  .dt-home-cover { --columns: 4; }
}

@container dtstage (max-width: 660px) {
  .dt-home-cover { --columns: 3; }
}

@container dtstage (max-width: 520px) {
  .dt-home-cover { --columns: 2; }
  .dt-editorial-duo-grid {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 16px;
  }
}
</style>
