<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconSearch from '@iconify/icons-tabler/search';
import iconX from '@iconify/icons-tabler/x';
import type { Song } from '@/types/music';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { newSongs } from '@/services/netease/discovery';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { useNetworkStore } from '@/stores/network';
import { usePlayerStore } from '@/stores/player';
import { useI18n } from '@/i18n';
import { useDesktopStore } from '../desktopState';
import { useDesktopText } from '../desktopText';
import { browseRequest } from '../netease/browse';
import { useNeteasePlayback } from '../netease/useNeteasePlayback';
import NeteaseTracks from '../netease/NeteaseTracks.vue';
import DesktopPlaylistHero from '../DesktopPlaylistHero.vue';
import DesktopSongTable from '../DesktopSongTable.vue';

defineOptions({ name: 'DesktopNewSongsView' });

const network = useNetworkStore();
const player = usePlayerStore();
const desktop = useDesktopStore();
const { t } = useI18n();

const scrollRef = ref<HTMLElement | null>(null);
const filterInputRef = ref<HTMLInputElement | null>(null);

const tr = useDesktopText();
// DesktopShell remounts the shared page on every account or platform change.
const { platform } = getMusicScope();
const revision = getScopeRevision();
const regions = computed(() => {
  const common = [
    { area: 7, kugou: 21608, label: tr('华语精选', '華語精選', 'Mandarin') },
    { area: 96, kugou: 21609, label: tr('欧美新歌', '歐美新歌', 'Western') },
    { area: 16, kugou: 21610, label: tr('韩国新歌', '韓國新歌', 'Korean') },
    { area: 8, kugou: 21611, label: tr('日本新歌', '日本新歌', 'Japanese') },
  ] as const;
  return platform === 'netease'
    ? [{ area: 0, kugou: null, label: tr('全部', '全部', 'All') } as const, ...common]
    : common;
});
type Region = typeof regions.value[number];
const activeArea = ref<Region['area']>(regions.value[0].area);
const activeRegion = computed(() => regions.value.find(r => r.area === activeArea.value) ?? regions.value[0]);
const songs = ref<Song[]>([]);
const loading = ref(true);
const loadError = ref(false);
const searchOpen = ref(false);
const filterQuery = ref('');

const heroCovers = computed(() =>
  songs.value
    .map((s) => s.coverUrl)
    .filter((u): u is string => Boolean(u))
    .slice(0, 4),
);

const filteredSongs = computed(() => {
  const kw = filterQuery.value.trim().toLowerCase();
  if (!kw) return songs.value;
  return songs.value.filter(
    (s) =>
      s.title.toLowerCase().includes(kw) ||
      s.artist.toLowerCase().includes(kw) ||
      s.album.toLowerCase().includes(kw),
  );
});

const netease = platform === 'netease'
  ? useNeteasePlayback(browseRequest(useRoute()), () => ({ songs: filteredSongs.value }))
  : undefined;

let loadId = 0;
async function loadNewSongs() {
  const id = ++loadId;
  const region = activeRegion.value;
  loading.value = true;
  loadError.value = false;
  try {
    const res = platform === 'netease'
      ? await newSongs(region.area)
      : await kugouApi.getNewSongs(1, 50, region.kugou ?? 21608);
    if (id !== loadId || revision !== getScopeRevision()) return;
    songs.value = res;
    loadError.value = !res.length;
  } catch {
    if (id !== loadId || revision !== getScopeRevision()) return;
    songs.value = [];
    loadError.value = true;
  } finally {
    if (id === loadId) loading.value = false;
  }
}

function switchRegion(area: Region['area']) {
  if (activeArea.value === area) return;
  activeArea.value = area;
  filterQuery.value = '';
  songs.value = [];
  void loadNewSongs();
}

function playAll(shuffle = false) {
  const list = filteredSongs.value;
  if (!list.length) return;
  if (netease) void netease.play(undefined, shuffle);
  else if (shuffle) void player.playQueue(list, undefined, 'shuffle');
  else void player.playQueue(list, 0);
}

async function openFilter() {
  searchOpen.value = true;
  await nextTick();
  filterInputRef.value?.focus();
}

function toggleFilter() {
  if (!searchOpen.value) return openFilter();
  searchOpen.value = false;
  filterQuery.value = '';
}

onMounted(() => void loadNewSongs());
watch(() => desktop.pageFilterFocusSeq, () => void openFilter());
watch(
  () => network.lastRecoveredAt,
  (ts) => {
    if (ts && !loading.value && (loadError.value || !songs.value.length)) {
      void loadNewSongs();
    }
  },
);
</script>

<template>
  <div ref="scrollRef" class="h-full overflow-y-auto dt-scroll pb-28 select-none" data-desktop-newsongs-view>
    <div class="dt-stage-container">
      <DesktopPlaylistHero
        :playlist-key="`desktop-newsongs-${platform}-${activeArea}`"
        :title="t('desktop.newsongs.title')"
        :subtitle="t('desktop.newsongs.subtitle', { region: activeRegion.label })"
        :description="t('desktop.newsongs.desc')"
        :cover-url="heroCovers[0] || ''"
        :fallback-covers="heroCovers"
        badge-text="NEW RELEASES"
        :track-count="filteredSongs.length"
        :syncing="loading"
        :show-search="true"
        :show-sync="true"
        @play-all="playAll()"
        @shuffle-all="playAll(true)"
        @toggle-search="toggleFilter"
        @manual-sync="loadNewSongs()"
      />

      <!-- Region Category Pills + Optional Filter Input -->
      <div class="px-8 pb-3 flex flex-wrap items-center justify-between gap-3 dt-stage-pad">
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="reg in regions"
            :key="reg.area"
            :aria-pressed="activeArea === reg.area"
            type="button"
            class="h-8 px-3.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer"
            :class="
              activeArea === reg.area
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent shadow-xs'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--hairline)]'
            "
            @click="switchRegion(reg.area)"
          >
            {{ reg.label }}
          </button>
        </div>

        <div
          v-if="searchOpen"
          class="dt-liquid-pill h-8.5 w-[240px] px-3 rounded-full flex items-center gap-2 focus-within:border-[var(--accent)]"
        >
          <Icon :icon="iconSearch" class="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
          <input
            ref="filterInputRef"
            v-model="filterQuery"
            type="text"
            :placeholder="t('desktop.newsongs.filterPlaceholder')"
            class="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
          />
          <button
            v-if="filterQuery"
            type="button"
            class="bg-transparent border-0 p-0 text-[var(--text-tertiary)] cursor-pointer"
            @click="filterQuery = ''"
          >
            <Icon :icon="iconX" class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div v-if="loading && !songs.length" class="px-8 space-y-2 dt-stage-pad">
        <div v-for="i in 8" :key="i" class="h-12 rounded-[12px] dt-skeleton-shimmer" />
      </div>

      <div v-else-if="loadError && !songs.length" class="py-16 text-center space-y-3">
        <p class="text-[13.5px] text-[var(--text-secondary)] m-0">{{ t('desktop.home.discoveryRetry') }}</p>
        <button
          type="button"
          class="h-8.5 px-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[12.5px] font-semibold border-0 inline-flex items-center gap-1.5 cursor-pointer"
          @click="loadNewSongs()"
        >
          <Icon :icon="iconRefresh" class="w-4 h-4" />
          <span>{{ t('common.retry') }}</span>
        </button>
      </div>

      <div v-else-if="netease" class="px-8 dt-stage-pad">
        <NeteaseTracks
          v-if="filteredSongs.length"
          :songs="filteredSongs"
          :offset="0"
          :active-index="netease.activeIndex.value"
          @play="netease.play"
          @enqueue="netease.enqueue"
        />
        <p v-else class="py-16 text-center text-[13px] text-[var(--text-secondary)]">{{ t('desktop.table.empty') }}</p>
      </div>
      <DesktopSongTable
        v-else
        :songs="filteredSongs"
        :scroll-container="scrollRef"
        :empty-text="t('desktop.table.empty')"
        @play="(_, idx) => player.playQueue(filteredSongs, idx)"
      />
    </div>
  </div>
</template>
