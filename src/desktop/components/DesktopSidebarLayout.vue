<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconPin from '@iconify/icons-tabler/pin';
import iconChevronUp from '@iconify/icons-tabler/chevron-up';
import iconChevronDown from '@iconify/icons-tabler/chevron-down';
import { useSettingsStore } from '@/stores/settings';
import { useI18n } from '@/i18n';
import { useDesktopText } from '../desktopText';
import { navGroups, swapNavItems } from '../sidebarLayout';

const props = defineProps<{ items: { id: string; label: string; locked: boolean }[] }>();
const { t } = useI18n();
const tr = useDesktopText();
const settings = useSettingsStore();
const sections = computed(() => {
  const groups = navGroups(settings.desktopSidebarOrder, settings.desktopPinnedNavIds);
  const items = (ids: string[]) => ids.flatMap(id => props.items.filter(item => item.id === id));
  return [
    { label: tr('置顶','置頂','Pinned'), items: items(groups.pinned) },
    { label: t('desktop.nav.discover'), items: items(groups.discover) },
    { label: t('desktop.nav.librarySection'), items: items(groups.library) },
    { label: t('desktop.nav.playlists'), items: items(['playlists']) },
  ].filter(section => section.items.length);
});
function move(id: string, other: string) {
  settings.desktopSidebarOrder = swapNavItems(settings.desktopSidebarOrder, id, other);
}
function pin(id: string) {
  if (!settings.isDesktopSidebarItemVisible(id)) settings.toggleDesktopSidebarItem(id);
  const pinned = settings.desktopPinnedNavIds;
  settings.desktopPinnedNavIds = pinned.includes(id) ? pinned.filter(key => key !== id) : [...pinned, id];
}
</script>

<template>
  <div class="sidebar-layout">
    <section v-for="section in sections" :key="section.label">
      <h3>{{ section.label }}</h3>
      <div v-for="(item,i) in section.items" :key="item.id" class="nav-pref">
        <label>
          <input type="checkbox" :checked="settings.isDesktopSidebarItemVisible(item.id)" :disabled="item.locked"
            :data-sidebar-toggle-item="item.id" @change="settings.toggleDesktopSidebarItem(item.id)" />
          <span class="min-w-0">
            <span class="block truncate">{{ item.label }}</span>
            <span v-if="item.id === 'playlists'" class="block text-[11.5px] text-[var(--text-secondary)]">
              {{ tr('登录并展开侧边栏后显示', '登入並展開側邊欄後顯示', 'Sign in and expand the sidebar to see playlists.') }}
            </span>
          </span>
        </label>
        <template v-if="item.id !== 'playlists'">
          <button type="button" :disabled="!i" :title="tr('上移','上移','Move up')+' · '+item.label"
            @click="move(item.id, section.items[i-1].id)"><Icon :icon="iconChevronUp" /></button>
          <button type="button" :disabled="i===section.items.length-1" :title="tr('下移','下移','Move down')+' · '+item.label"
            @click="move(item.id, section.items[i+1].id)"><Icon :icon="iconChevronDown" /></button>
          <button type="button" :aria-pressed="settings.desktopPinnedNavIds.includes(item.id)"
            :title="(settings.desktopPinnedNavIds.includes(item.id) ? tr('取消置顶','取消置頂','Unpin') : tr('置顶','置頂','Pin'))+' · '+item.label"
            @click="pin(item.id)"><Icon :icon="iconPin" /></button>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.sidebar-layout { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(215px,100%),1fr)); gap:16px 24px; }
h3 { font-size:12px; color:var(--text-secondary); margin:0 0 6px; }
.nav-pref,.nav-pref label { display:flex; align-items:center; font-size:13px; min-height:32px; }
.nav-pref label { min-width:0; flex:1; gap:8px; }
input { accent-color:var(--accent); }
button { display:grid; place-items:center; width:26px; height:26px; cursor:pointer; border-radius:7px; color:var(--text-secondary); font-size:15px; }
button:disabled { opacity:.22; cursor:default; }
button:enabled:hover { background:var(--dt-hover-row); }
button[aria-pressed=true] { color:var(--accent); background:var(--dt-selected-row); }
</style>
