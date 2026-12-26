<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconSearch from '@iconify/icons-tabler/search';
import iconX from '@iconify/icons-tabler/x';
import type { AlbumDetail, Song } from '@/types/music';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { navigateToArtistRef } from '@/services/playback/artistNavigation';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { useI18n } from '@/i18n';
import DesktopPlaylistHero from '../DesktopPlaylistHero.vue';
import DesktopSongTable from '../DesktopSongTable.vue';
import { useDesktopStore } from '../desktopState';

defineOptions({ name: 'DesktopAlbumView' });

const route = useRoute();
const router = useRouter();
const player = usePlayerStore();
const ui = useUiStore();
const desktop = useDesktopStore();
const { t, effectiveLocale } = useI18n();

const scrollRef = ref<HTMLElement | null>(null);
const filterInputRef = ref<HTMLInputElement | null>(null);
const albumId = computed(() => decodeURIComponent(String(route.params.id || '')));
const fallbackName = computed(() => String(route.query.name || ''));
const fallbackCover = computed(() => String(route.query.cover || ''));
const fallbackArtist = computed(() => String(route.query.artist || ''));
const fallbackArtistId = computed(() => String(route.query.artistId || ''));

const album = ref<AlbumDetail | null>(null);
const dynamicCoverVideoUrl = ref('');
const loading = ref(true);
const filterQuery = ref('');

const displayTitle = computed(() => album.value?.name || fallbackName.value || 'Album');
const displayCover = computed(() => album.value?.coverUrl || fallbackCover.value || '');
const displayArtist = computed(() => album.value?.artist || fallbackArtist.value || '');
const displayArtistId = computed(() => album.value?.artistId || fallbackArtistId.value || '');
const songs = computed<Song[]>(() => album.value?.songs || []);

const filteredSongs = computed(() => {
  const kw = filterQuery.value.trim().toLowerCase();
  if (!kw) return songs.value;
  return songs.value.filter(
    (s) => s.title.toLowerCase().includes(kw) || s.artist.toLowerCase().includes(kw),
  );
});

const releaseBadge = computed(() => {
  const date = album.value?.publishDate?.trim();
  if (!date || date === '0000-00-00') return t('album.badge');
  const release = new Date(`${date}T00:00:00Z`);
  const label = Number.isFinite(release.getTime())
    ? new Intl.DateTimeFormat(effectiveLocale.value, { dateStyle: 'long', timeZone: 'UTC' }).format(release)
    : date;
  return `${t('album.badge')} · ${label}`;
});

const albumDuration = computed(() => {
  const list = songs.value;
  if (!list.length || list.some((s) => !Number.isFinite(s.duration) || s.duration <= 0)) return '';
  const seconds = Math.round(list.reduce((total, song) => total + song.duration, 0));
  const unit = (value: number, name: string) => value
    ? new Intl.NumberFormat(effectiveLocale.value, { style: 'unit', unit: name, unitDisplay: 'narrow' }).format(value)
    : '';
  return [
    unit(Math.floor(seconds / 3600), 'hour'),
    unit(Math.floor(seconds / 60) % 60, 'minute'),
    unit(seconds % 60, 'second'),
  ].filter(Boolean).join(effectiveLocale.value === 'en' ? ' ' : '');
});
const subtitleMeta = computed(() => [album.value?.language, albumDuration.value].filter(Boolean).join(' · '));

let loadSeq = 0;
async function loadAlbum() {
  const seq = ++loadSeq;
  album.value = null;
  loading.value = true;
  filterQuery.value = '';
  dynamicCoverVideoUrl.value = '';
  try {
    const detail = await kugouApi.getAlbumDetail(albumId.value);
    if (seq !== loadSeq) return;
    album.value = detail;
    const firstTrack = album.value?.songs?.[0];
    if (firstTrack?.mixSongId) {
      void kugouApi
        .getAlbumDynamicCover(firstTrack.mixSongId, albumId.value)
        .then((dc) => {
          if (seq === loadSeq && dc?.videoUrl) dynamicCoverVideoUrl.value = dc.videoUrl;
        })
        .catch(() => {});
    }
  } catch {
    if (seq === loadSeq) album.value = null;
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

// An in-album search locates a track without changing the record's playing order.
function playAlbum(from?: Song) {
  const list = songs.value;
  const index = from ? list.indexOf(from) : 0;
  if (list.length && index >= 0) void player.playQueue(list, index, 'sequence');
}

function shufflePlay() {
  const list = songs.value;
  if (!list.length) return;
  const idx = Math.floor(Math.random() * list.length);
  void player.playQueue(list, idx, 'shuffle');
}

async function openArtist() {
  if (!displayArtist.value) return;
  await navigateToArtistRef(
    { id: displayArtistId.value, name: displayArtist.value },
    router,
    ui,
    { resolving: t('artist.resolving'), notFound: t('artist.notFound') },
  );
}

watch(albumId, () => void loadAlbum());
watch(
  () => desktop.pageFilterFocusSeq,
  (seq) => {
    if (seq > 0) filterInputRef.value?.focus();
  },
);
onMounted(() => void loadAlbum());
</script>

<template>
  <div ref="scrollRef" class="h-full overflow-y-auto dt-scroll select-none relative" data-desktop-album-view>
    <div v-if="displayCover" class="absolute inset-x-0 top-0 h-[280px] overflow-hidden pointer-events-none z-0">
      <img :src="displayCover" alt="" class="w-full h-full object-cover scale-125 blur-3xl opacity-[0.14]" />
      <div
        class="absolute inset-0"
        style="background: linear-gradient(180deg, transparent 0%, var(--dt-canvas-solid) 95%);"
      />
    </div>

    <div class="dt-stage-container relative z-10">
      <DesktopPlaylistHero
        :playlist-key="`album-${albumId}`"
        :title="displayTitle"
        :subtitle="subtitleMeta"
        :description="album?.intro || ''"
        :cover-url="displayCover"
        :dynamic-cover-video-url="dynamicCoverVideoUrl"
        :badge-text="releaseBadge"
        :track-count="songs.length"
        @play-all="playAlbum()"
        @shuffle-all="shufflePlay"
      />

      <div class="px-8 pb-3 flex flex-wrap items-center justify-between gap-3">
        <button
          v-if="displayArtist"
          type="button"
          class="dt-liquid-pill h-8.5 px-3.5 rounded-full text-[12.5px] font-semibold am-accent-text hover:underline cursor-pointer truncate max-w-full"
          :title="displayArtist"
          @click="openArtist"
        >
          {{ displayArtist }} →
        </button>

        <div
          class="dt-liquid-pill h-8.5 w-[260px] px-3 rounded-full flex items-center gap-2 focus-within:border-[var(--accent)]"
        >
          <Icon :icon="iconSearch" class="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
          <input
            ref="filterInputRef"
            v-model="filterQuery"
            type="text"
            :placeholder="t('playlist.searchPlaceholder')"
            class="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
          />
          <button
            v-if="filterQuery"
            type="button"
            class="w-4 h-4 rounded-full border-0 bg-transparent text-[var(--text-tertiary)] cursor-pointer"
            @click="filterQuery = ''"
          >
            <Icon :icon="iconX" class="w-3 h-3" />
          </button>
        </div>
      </div>

      <div v-if="loading && !songs.length" class="px-8 space-y-2 pb-28 dt-stage-pad">
        <div v-for="i in 8" :key="i" class="h-[52px] rounded-[12px] dt-skeleton-shimmer" />
      </div>

      <DesktopSongTable
        v-else
        :songs="filteredSongs"
        :scroll-container="scrollRef"
        :empty-text="t('desktop.table.empty')"
        @play="playAlbum"
      />
    </div>
  </div>
</template>
