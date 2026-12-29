<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useRoute, useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconSearch from '@iconify/icons-tabler/search';
import iconX from '@iconify/icons-tabler/x';
import iconFlame from '@iconify/icons-tabler/flame';
import iconClock from '@iconify/icons-tabler/clock';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconUser from '@iconify/icons-tabler/user';
import iconDisc from '@iconify/icons-tabler/disc';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import { useIntelligence } from './ai/service';
import { usePlayerStore } from '@/stores/player';
import { useSearchSuggestions } from './useSearchSuggestions';
import { artistRoute, albumRoute } from './searchRoutes';
import iconPlaylist from '@iconify/icons-tabler/playlist';
import type { HotSearchItem, PlaylistSummary } from '@/types/music';
import { getCatalog } from '@/services/providers/registry';
import { getMusicScope, getScopeRevision, scopedKey } from '@/services/providers/context';
import { readScopedValue } from '@/services/providers/storage';
import { echoSystem } from '@/native/echoSystem';
import { usePlaylistsStore } from '@/stores/playlists';
import { useSettingsStore } from '@/stores/settings';
import { useDesktopShortcutLabels } from '@/desktop/useDesktopShortcutLabels';
import { useI18n } from '@/i18n';
import { useDesktopStore } from './desktopState';
import { useDesktopText } from './desktopText';

const scope = getMusicScope();
const revision = getScopeRevision();
const SEARCH_HISTORY_KEY = 'search.history.v1';

const route = useRoute();
const router = useRouter();
const player = usePlayerStore();
const playlistsStore = usePlaylistsStore();
const settings = useSettingsStore();
const desktop = useDesktopStore();
const { t } = useI18n();
const { shortcut } = useDesktopShortcutLabels();
const tr = useDesktopText();
const ai = useIntelligence();
const canAsk = computed(() => ai.settings.enabled && ai.settings.listen);
function listen() {
  if (!canAsk.value || getScopeRevision() !== revision) return;
  closePopover();
  ai.openAssistant('listen', query.value.trim());
}
const searchHint = computed(() => scope.platform === 'netease'
  ? tr('搜索歌曲或歌单…', '搜尋歌曲或歌單…', 'Search songs or playlists…')
  : t('desktop.search.placeholder'));

const inputRef = ref<HTMLInputElement | null>(null);
const containerRef = ref<HTMLElement | null>(null);
const resultsRef = ref<HTMLElement | null>(null);
const query = ref('');
const { searchOpen: open } = storeToRefs(desktop);
const { results, loading } = useSearchSuggestions(query, open);
const groups = computed(() => [
  {
    label: t('search.songsTab'), icon: iconPlay,
    rows: results.value.songs.map(song => ({
      id: song.id, name: song.title, detail: song.artist, select: () => player.playSong(song),
    })),
  },
  {
    label: t('search.artistsTab'), icon: iconUser,
    rows: results.value.artists.map(artist => ({
      id: artist.id, name: artist.name, detail: '', select: () => router.push(artistRoute(artist)),
    })),
  },
  {
    label: t('search.albumsTab'), icon: iconDisc,
    rows: results.value.albums.map(album => ({
      id: album.id, name: album.name, detail: album.artist, select: () => router.push(albumRoute(album)),
    })),
  },
  {
    label: t('search.playlistsTab'), icon: iconPlaylist,
    rows: results.value.playlists.map(pl => ({
      id: pl.id, name: pl.name, detail: '', select: () => router.push({ name: 'playlist', params: { id: pl.id } }),
    })),
  },
].filter(group => group.rows.length));

function selectSuggestion(select: () => unknown) {
  if (getScopeRevision() !== revision) return;
  saveHistoryKeyword(query.value);
  closePopover();
  void select();
}

const history = ref<string[]>([]);
const hotItems = ref<HotSearchItem[]>([]);
const loadedHot = ref(false);

const matchingPlaylists = computed<PlaylistSummary[]>(() => {
  const q = query.value.trim().toLowerCase();
  if (!q || scope.platform !== 'kugou') return [];
  return playlistsStore.playlists
    .filter((pl) => pl.name.toLowerCase().includes(q))
    .slice(0, 4);
});

const filteredHistory = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return history.value.slice(0, 6);
  return history.value.filter((h) => h.toLowerCase().includes(q)).slice(0, 5);
});

const showHot = computed(() => settings.desktopShowSearchHotwords && hotItems.value.length > 0);
const hasSuggestions = computed(() => Boolean(canAsk.value || query.value.trim() || filteredHistory.value.length || showHot.value));

async function loadDropdownData() {
  const saved = await readScopedValue<string[]>(SEARCH_HISTORY_KEY, [], scope);
  if (revision !== getScopeRevision()) return;
  history.value = Array.isArray(saved) ? saved.slice(0, 12) : [];
  if (settings.desktopShowSearchHotwords && !loadedHot.value) {
    loadedHot.value = true;
    const tabs = await getCatalog()?.getHotSearchTabs().catch(() => []) ?? [];
    if (revision !== getScopeRevision()) return;
    hotItems.value = (tabs[0]?.items || []).slice(0, 8);
  }
}

function saveHistoryKeyword(kw: string) {
  const clean = kw.trim();
  if (!clean) return;
  const next = [clean, ...history.value.filter((h) => h !== clean)].slice(0, 12);
  history.value = next;
  void echoSystem.kvSetJson(scopedKey(SEARCH_HISTORY_KEY, scope), next);
}

function submitSearch(raw?: string) {
  const kw = String(raw ?? query.value).trim();
  closePopover();
  if (!kw) {
    void router.push({ path: '/search' });
    return;
  }
  query.value = kw;
  saveHistoryKeyword(kw);
  void router.push({ path: '/search', query: { q: kw } });
}

function jumpPlaylist(pl: PlaylistSummary) {
  closePopover();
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

function onEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  if ((event.metaKey || event.ctrlKey) && canAsk.value) return listen();
  submitSearch();
}

function onFocus() {
  if (open.value) return;
  open.value = true;
  void loadDropdownData();
}

function onDocumentClick(e: MouseEvent) {
  if (!open.value || !containerRef.value || e.composedPath().includes(containerRef.value)) return;
  // Let the clicked control handle the event before the macOS sidebar changes size.
  if (desktop.isMac) requestAnimationFrame(closePopover);
  else closePopover();
}

function clearInput() {
  query.value = '';
  inputRef.value?.focus();
  if (route.name === 'search' && route.query.q) {
    void router.replace({ path: '/search' });
  }
}

function removeHistoryKeyword(kw: string) {
  const next = history.value.filter((h) => h !== kw);
  history.value = next;
  void echoSystem.kvSetJson(scopedKey(SEARCH_HISTORY_KEY, scope), next);
}

function clearAllHistory() {
  history.value = [];
  void echoSystem.kvSetJson(scopedKey(SEARCH_HISTORY_KEY, scope), []);
}

function closePopover() {
  open.value = false;
  inputRef.value?.blur();
}

watch(
  () => [route.name, String(route.query.q || '')] as const,
  ([name, q]) => {
    if (name === 'search') {
      query.value = q;
    }
  },
  { immediate: true },
);

watch(
  () => desktop.searchInputFocusedSeq,
  () => {
    inputRef.value?.focus();
    inputRef.value?.select();
  },
);

watch(query, () => {
  if (resultsRef.value) resultsRef.value.scrollTop = 0;
});

const dismissEvent = desktop.isMac ? 'click' : 'mousedown';
onMounted(() => document.addEventListener(dismissEvent, onDocumentClick, true));

onUnmounted(() => {
  document.removeEventListener(dismissEvent, onDocumentClick, true);
  open.value = false;
});
</script>

<template>
  <div
    ref="containerRef"
    class="relative"
    :class="{ 'dt-search-open': open }"
    :style="desktop.isMac ? undefined : { width: 'min(100%, clamp(240px, 30vw, 400px))' }"
    data-desktop-search
    data-desktop-inline-search
    @keydown.esc.stop="closePopover"
  >
    <div
      class="dt-search-field h-8 px-3 rounded-full flex items-center gap-2 transition-colors"
      :class="
        open
          ? 'ring-2 ring-[var(--accent)]/30 bg-[var(--bg-card)]/95'
          : 'bg-[var(--dt-glass-pill-bg)] hover:bg-[var(--dt-hover-row)]'
      "
      @click="inputRef?.focus()"
    >
      <Icon
        :icon="iconSearch"
        class="w-4 h-4 shrink-0 transition-colors"
        :class="open ? 'am-accent-text' : 'text-[var(--text-secondary)]'"
      />
      <input
        ref="inputRef"
        v-model="query"
        type="text"
        :placeholder="desktop.isMac ? t('search.title') : searchHint"
        :aria-label="searchHint"
        class="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
        @focus="onFocus"
        @keydown.enter="onEnter"
      />
      <button
        v-if="query"
        type="button"
        class="w-4 h-4 rounded-full bg-[var(--bg-subtle)] border-0 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
        :aria-label="t('desktop.search.clear')"
        @click.stop="clearInput"
      >
        <Icon :icon="iconX" class="w-3 h-3" />
      </button>
      <button
        v-if="desktop.isMac && open"
        type="button"
        class="shrink-0 border-0 bg-transparent p-0 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        @click.stop="closePopover"
      >{{ t('common.cancel') }}</button>
      <kbd
        v-else-if="!query && settings.desktopGlobalShortcuts"
        class="text-[11px] font-sans font-medium text-[var(--text-secondary)] leading-none select-none shrink-0 whitespace-nowrap"
      >
        {{ shortcut('focusSearch') }}
      </kbd>
    </div>

    <Transition :name="desktop.isMac ? 'dt-rail-suggest' : 'dt-popover'">
      <div
        v-if="open && hasSuggestions"
        class="dt-search-results"
        :data-quick-results="groups.length > 0 || undefined"
        :class="desktop.isMac ? 'dt-rail-suggestions' : 'dt-popover dt-popover-origin-top absolute left-0 right-0 top-[38px] rounded-[18px] z-[90]'"
      >
        <div
          ref="resultsRef"
          class="dt-scroll"
          :class="desktop.isMac ? 'dt-rail-suggestions-scroll' : 'max-h-[420px]'"
          @mousedown.prevent
        >
          <div :class="desktop.isMac ? 'py-4' : 'p-3'">
            <button v-if="canAsk" type="button" data-ai-listen
              class="w-full px-2 py-2 mb-1.5 rounded-xl flex items-center gap-2 bg-[var(--bg-subtle)] hover:bg-[var(--dt-hover-row)] am-accent-text text-left text-[13px] font-semibold cursor-pointer"
              @click="listen">
              <Icon :icon="iconSparkles" class="size-4 shrink-0" />
              <span class="truncate">{{ tr('一句话听歌', '一句話聽歌', 'Ask for a mix') }}</span>
              <kbd class="ml-auto shrink-0 text-[11px] font-sans font-normal text-[var(--text-secondary)]">{{ desktop.isMac ? '⌘ ↵' : 'Ctrl ↵' }}</kbd>
            </button>
            <button
              v-if="query.trim()"
              type="button"
              class="w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 border-0 bg-transparent hover:bg-[var(--dt-hover-row)] text-left text-[13px] font-medium text-[var(--text-primary)] cursor-pointer mb-1.5"
              @click="submitSearch()"
            >
              <Icon :icon="iconSearch" class="w-4 h-4 am-accent-text shrink-0" />
              <span class="truncate">{{ t(desktop.isMac ? 'desktop.cmdk.searchFor' : 'desktop.search.searchAll', { query: query.trim() }) }}</span>
            </button>

            <div v-for="group in groups" :key="group.label" class="mb-2" data-search-suggestions>
              <div class="px-2 pb-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">{{ group.label }}</div>
              <button
                v-for="row in group.rows" :key="row.id" type="button"
                class="w-full px-2 h-8 flex items-center gap-2 rounded-lg bg-transparent border-0 hover:bg-[var(--dt-hover-row)] text-left text-[12.5px] text-[var(--text-primary)] cursor-pointer"
                :title="[row.name, row.detail].filter(Boolean).join(' · ')" @click="selectSuggestion(row.select)"
              >
                <Icon :icon="group.icon" class="w-3.5 h-3.5 am-accent-text shrink-0" />
                <span class="truncate font-medium">{{ row.name }}</span>
                <span v-if="row.detail" class="truncate max-w-[42%] ml-auto text-[11px] text-[var(--text-secondary)]">{{ row.detail }}</span>
              </button>
            </div>
            <div v-if="loading" role="status" class="px-2 py-1 text-[11px] text-[var(--text-secondary)]">{{ t('common.loading') }}</div>

            <!-- Instant local playlist jump -->
            <div v-if="matchingPlaylists.length > 0" class="mb-2.5">
              <div class="px-2 pb-1 text-[11px] font-semibold text-[var(--text-tertiary)]">{{ t('desktop.search.playlistJump') }}</div>
              <button
                v-for="pl in matchingPlaylists"
                :key="pl.id"
                :title="pl.name"
                type="button"
                class="w-full px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 border-0 bg-transparent hover:bg-[var(--dt-hover-row)] text-left cursor-pointer"
                @click="jumpPlaylist(pl)"
              >
                <Icon :icon="iconPlaylist" class="w-4 h-4 am-accent-text shrink-0" />
                <span class="text-[12.5px] font-medium text-[var(--text-primary)] truncate flex-1">{{ pl.name }}</span>
                <span class="text-[11px] text-[var(--text-tertiary)] shrink-0">{{ t('common.totalSongs', { count: pl.trackCount }) }}</span>
              </button>
            </div>

            <!-- Recent search history -->
            <div v-if="filteredHistory.length > 0" class="mb-2.5">
              <div class="px-2 pb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-tertiary)]">
                <span class="inline-flex items-center gap-1.5">
                  <Icon :icon="iconClock" class="w-3.5 h-3.5" />
                  <span>{{ t('desktop.search.recent') }}</span>
                </span>
                <button
                  type="button"
                  class="border-0 bg-transparent text-[11px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer px-1"
                  @click="clearAllHistory"
                >
                  {{ t('common.clear') }}
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5 px-1">
                <span
                  v-for="item in filteredHistory"
                  :key="item"
                  class="inline-flex min-w-0 max-w-full items-center rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--dt-selected-row)] transition-colors group"
                >
                  <button
                    type="button"
                    class="truncate pl-2.5 pr-1.5 py-1 border-0 bg-transparent text-[12px] font-medium text-[var(--text-primary)] cursor-pointer"
                    :title="item"
                    @click="submitSearch(item)"
                  >
                    {{ item }}
                  </button>
                  <button
                    type="button"
                    class="pr-1.5 py-1 border-0 bg-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer flex items-center opacity-70 group-hover:opacity-100"
                    :aria-label="`移除 ${item}`"
                    @click.stop="removeHistoryKeyword(item)"
                  >
                    <Icon :icon="iconX" class="w-3 h-3" />
                  </button>
                </span>
              </div>
            </div>

            <!-- Trending / hot search (respects desktopShowSearchHotwords preference) -->
            <div v-if="showHot">
              <div class="px-2 pb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-tertiary)]">
                <Icon :icon="iconFlame" class="w-3.5 h-3.5 text-[#ff5e3a]" />
                <span>{{ t('desktop.search.trending') }}</span>
              </div>
              <div class="grid" :class="desktop.isMac ? 'grid-cols-1' : 'grid-cols-2 gap-1'">
                <button
                  v-for="(hot, idx) in hotItems"
                  :key="hot.keyword"
                  type="button"
                  class="px-2.5 py-1.5 rounded-xl flex items-center gap-2 border-0 bg-transparent hover:bg-[var(--dt-hover-row)] text-left cursor-pointer min-w-0"
                  @click="submitSearch(hot.keyword)"
                >
                  <span
                    class="w-4 text-[11px] font-bold shrink-0 text-center"
                    :class="idx < 3 ? 'am-accent-text' : 'text-[var(--text-tertiary)]'"
                  >
                    {{ idx + 1 }}
                  </span>
                  <span class="text-[12.5px] font-medium text-[var(--text-primary)] truncate">{{ hot.keyword }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>
