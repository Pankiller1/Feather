<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconHeartFilled from '@iconify/icons-tabler/heart-filled';
import iconPlus from '@iconify/icons-tabler/plus';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconLock from '@iconify/icons-tabler/lock';
import { useI18n } from '@/i18n';
import { getScopeRevision } from '@/services/providers/context';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import type { PlaylistSummary } from '@/types/music';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';
import { useDesktopText } from '../desktopText';

const library = useNeteaseLibraryStore();
const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const tr = useDesktopText();
const scope = getScopeRevision();
const loading = ref(false);
const failed = ref(false);
const tabs = ['created', 'collected'] as const;
const tab = ref<typeof tabs[number]>('created');
const activeId = computed(() => route.name === 'playlist' ? route.params.id : '');
const rows = computed(() => {
  if (tab.value === 'collected') return library.playlists.filter(p => !p.isOwner);
  const created = library.playlists.filter(p => p.isOwner);
  return [...created.filter(p => p.isFavorite), ...created.filter(p => !p.isFavorite)];
});

watch([activeId, () => library.playlists.find(p => p.id === activeId.value)?.isOwner], ([, owner]) => {
  if (owner !== undefined) tab.value = owner ? 'created' : 'collected';
}, { immediate: true });
watch(() => library.revision, () => {
  if (library.lastChange?.kind === 'create') tab.value = 'created';
});

function title(list: PlaylistSummary) {
  return list.isFavorite ? tr('我喜欢的音乐', '我喜歡的音樂', 'Liked Songs') : list.name;
}

async function load(force = false) {
  if (loading.value || scope !== getScopeRevision()) return;
  loading.value = true;
  failed.value = false;
  try {
    // The same in-flight request and cached list serve the library and the rail.
    await Promise.all([library.loadPlaylists(force), force && library.refreshLikes()]);
    failed.value = !library.playlistsReady;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(() => load());
</script>

<template>
  <section data-netease-sidebar-playlists :aria-label="t('desktop.nav.playlists')" @keydown.space.stop>
    <div class="px-2 pb-1.5 flex items-center gap-0.5">
      <span class="mr-auto text-[11.5px] font-semibold text-[var(--text-secondary)]">{{ t('desktop.nav.playlists') }}</span>
      <button type="button" class="tool" data-netease-sidebar-refresh
              :title="t('desktop.sidebar.refreshPlaylists')" :aria-label="t('desktop.sidebar.refreshPlaylists')"
              :disabled="loading || library.busy" @click="load(true)">
        <Icon :icon="iconRefresh" class="size-3.5" :class="{ 'animate-spin': loading }" />
      </button>
      <button type="button" class="tool" data-netease-sidebar-create
              :title="t('desktop.sidebar.newPlaylist')" :aria-label="t('desktop.sidebar.newPlaylist')"
              :disabled="library.busy" @click="library.openCreate()">
        <Icon :icon="iconPlus" class="size-3.5" />
      </button>
    </div>
    <div class="mx-1.5 mb-2 grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--dt-hover-row)]">
      <button v-for="key in tabs" :key="key" type="button" :data-netease-sidebar-tab="key"
              class="h-6.5 px-1.5 rounded-[6px] border-0 text-[11.5px] font-semibold cursor-pointer transition-all whitespace-nowrap"
              :class="tab === key ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                : 'bg-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'"
              :aria-pressed="tab === key" @click="tab = key">
        {{ key === 'created' ? t('desktop.sidebar.createdTab') : t('desktop.sidebar.collectedTab') }}
      </button>
    </div>
    <button v-if="failed" type="button" data-netease-sidebar-retry
            class="px-2.5 py-1 text-[12px] am-accent-text border-0 bg-transparent cursor-pointer"
            @click="load(true)">{{ tr('刷新失败，点击重试', '重新整理失敗，點選重試', 'Refresh failed. Retry') }}</button>
    <div v-if="!rows.length && !failed" role="status" class="px-2.5 py-2 text-[12px] text-[var(--text-tertiary)]">
      {{ loading ? t('common.loading') : t('desktop.sidebar.emptyPlaylists') }}
    </div>
    <div class="space-y-0.5">
      <button v-for="list in rows" :key="list.id" type="button" :data-netease-sidebar-playlist="list.id"
              class="w-full h-10 px-2 rounded-[11px] border-0 flex items-center gap-2.5 text-left text-[12.5px] transition-colors cursor-pointer"
              :class="list.id === activeId ? 'dt-nav-active' : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--dt-hover-row)] hover:text-[var(--text-primary)]'"
              :aria-current="list.id === activeId ? 'page' : undefined" :title="title(list)"
              @click="router.push({ name: 'playlist', params: { id: list.id } })">
        <span v-if="list.isFavorite" class="size-7 rounded-[7px] shrink-0 grid place-items-center bg-gradient-to-br from-[#ff3b5c] to-[#ff6b81] text-white shadow-xs">
          <Icon :icon="iconHeartFilled" class="size-3.5" />
        </span>
        <span v-else class="size-7 rounded-[7px] shrink-0 overflow-hidden border border-[var(--hairline)] shadow-xs">
          <DesktopSmartImage :src="list.coverUrl" :size="80" />
        </span>
        <span class="truncate flex-1">{{ title(list) }}</span>
        <Icon v-if="list.isPrivate" :icon="iconLock" class="size-3 shrink-0" :aria-label="t('playlist.privateBadge')" />
        <span class="text-[10.5px] text-[var(--text-tertiary)] tabular-nums shrink-0">{{ list.trackCount }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.tool {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  border: 0;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
}
.tool:hover:enabled { background: var(--dt-hover-row); color: var(--text-primary); }
.tool:disabled { cursor: default; opacity: .55; }
</style>
