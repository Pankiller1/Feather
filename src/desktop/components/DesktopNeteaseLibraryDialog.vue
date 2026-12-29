<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconLock from '@iconify/icons-tabler/lock';
import iconPlus from '@iconify/icons-tabler/plus';
import iconLoader from '@iconify/icons-tabler/loader-2';
import iconClose from '@iconify/icons-tabler/x';
import iconChevronLeft from '@iconify/icons-tabler/chevron-left';
import { useI18n } from '@/i18n';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { validPlaylistName } from '@/services/netease/library';
import { useDesktopText } from '../desktopText';
import DesktopSmartImage from './DesktopSmartImage.vue';

const library = useNeteaseLibraryStore();
const account = useNeteaseStore();
const { t } = useI18n();
const tr = useDesktopText();
const modal = computed(() => library.dialog);
const element = ref<HTMLDialogElement>();
const field = ref<HTMLInputElement>();
const name = ref('');
const isPrivate = ref(true);
const filter = ref('');
const loading = ref(false);
const failed = ref(false);
const editable = computed(() => library.playlists.filter(library.canManage));
const filtered = computed(() => editable.value.filter(p => p.name.toLowerCase().includes(filter.value.trim().toLowerCase())));
const naming = computed(() => modal.value?.kind === 'create' || modal.value?.kind === 'rename');
const submitting = computed(() => library.busy || (naming.value && !validPlaylistName(name.value)));
const createLabel = computed(() => tr('新建歌单', '新增歌單', 'New playlist'));
const title = computed(() => {
  switch (modal.value?.kind) {
    case 'add': return tr('添加到歌单', '加入歌單', 'Add to playlist');
    case 'create': return createLabel.value;
    case 'rename': return tr('重命名歌单', '重新命名歌單', 'Rename playlist');
    case 'delete': return tr('删除歌单', '刪除歌單', 'Delete playlist');
    case 'remove': return tr('从歌单移除', '從歌單移除', 'Remove from playlist');
    case 'unsubscribe': return tr('取消收藏歌单', '取消收藏歌單', 'Remove from library');
  }
});
const action = computed(() => {
  switch (modal.value?.kind) {
    case 'create': return tr('创建', '建立', 'Create');
    case 'rename': return tr('保存', '儲存', 'Save');
    case 'delete': return t('common.delete');
    case 'remove': return tr('移除', '移除', 'Remove');
    case 'unsubscribe': return tr('取消收藏', '取消收藏', 'Remove');
  }
});
const description = computed(() => {
  const current = modal.value;
  if (!current || !('playlist' in current)) return '';
  const list = current.playlist.name;
  switch (current.kind) {
    case 'delete':
      return tr('要从网易云账号中删除「' + list + '」吗？此操作无法撤销。',
        '要從網易雲帳號刪除「' + list + '」嗎？此操作無法復原。',
        'Delete “' + list + '” from your NetEase account? This cannot be undone.');
    case 'remove':
      return tr('要从「' + list + '」中移除「' + current.song.title + '」吗？',
        '要從「' + list + '」中移除「' + current.song.title + '」嗎？',
        'Remove “' + current.song.title + '” from “' + list + '”?');
    case 'unsubscribe':
      return tr('要从网易云资料库中移除「' + list + '」吗？',
        '要從網易雲資料庫移除「' + list + '」嗎？', 'Remove “' + list + '” from your NetEase library?');
    default: return '';
  }
});

async function loadLists() {
  const current = modal.value;
  loading.value = true;
  failed.value = false;
  try {
    await library.loadPlaylists();
  } catch {
    if (current === modal.value) failed.value = true;
  } finally {
    if (current === modal.value) loading.value = false;
  }
}

watch(modal, async current => {
  if (!current) return;
  name.value = current.kind === 'rename' ? current.playlist.name : '';
  isPrivate.value = true;
  filter.value = '';
  if (current.kind === 'add') void loadLists();
  await nextTick();
  if (current !== modal.value) return;
  if (!element.value?.open) element.value?.showModal();
  if (field.value) {
    field.value.focus();
    field.value.select();
  } else {
    element.value?.querySelector<HTMLButtonElement>('[data-library-cancel]')?.focus();
  }
}, { immediate: true, flush: 'post' });

function submit() {
  if (!submitting.value && modal.value?.kind !== 'add') {
    void library.submit({ name: name.value, private: isPrivate.value });
  }
}
</script>

<template>
  <Teleport to="body">
    <dialog v-if="modal" ref="element" class="library-dialog" :data-netease-dialog="modal.kind"
            aria-labelledby="library-dialog-title" @keydown.stop @cancel.prevent="library.close()" @click.self="library.close()">
      <form class="p-6" :aria-busy="library.busy" @submit.prevent="submit">
        <header class="flex gap-3 items-center mb-5">
          <button v-if="modal.kind === 'create' && modal.song" class="icon-btn" type="button"
                  :aria-label="tr('返回', '返回', 'Back')" :disabled="library.busy" @click="library.openAdd(modal.song)">
            <Icon :icon="iconChevronLeft" class="size-4" />
          </button>
          <div class="flex-1 min-w-0">
            <p class="text-[11.5px] truncate mb-1">{{ t('platforms.netease') }} · {{ account.profile?.nickname }}</p>
            <h2 id="library-dialog-title" class="text-[19px] font-bold text-[var(--text-primary)]">{{ title }}</h2>
          </div>
          <button type="button" class="icon-btn" :aria-label="t('common.close')" :disabled="library.busy" @click="library.close()">
            <Icon :icon="iconClose" class="size-4" />
          </button>
        </header>
        <template v-if="modal.kind === 'add'">
          <div class="flex gap-3 items-center mb-4">
            <div class="size-11 shrink-0 overflow-hidden rounded-lg"><DesktopSmartImage :src="modal.song.coverUrl" /></div>
            <div class="min-w-0">
              <p class="font-semibold truncate text-[var(--text-primary)]">{{ modal.song.title }}</p>
              <p class="truncate mt-0.5 text-[12px]">{{ modal.song.artist }}</p>
            </div>
          </div>
          <input v-if="editable.length > 6" v-model="filter" class="field mb-2" type="search"
                 :placeholder="t('desktop.library.filterPlaceholder')" :aria-label="t('desktop.library.filterPlaceholder')" />
          <button type="button" class="picker am-accent-text font-semibold" data-library-create
                  :disabled="library.busy || loading" @click="library.openCreate()">
            <span class="size-9 grid place-items-center rounded-lg bg-[var(--dt-selected-row)]"><Icon :icon="iconPlus" class="size-5" /></span>
            {{ createLabel }}
          </button>
          <div class="dt-scroll mt-1 max-h-[min(300px,38vh)] border-t border-[var(--hairline)] pt-1">
            <p v-if="loading" role="status" class="py-4 text-center">{{ tr('正在加载歌单…', '正在載入歌單…', 'Loading playlists…') }}</p>
            <button v-else-if="failed" class="picker justify-center" type="button" @click="loadLists">{{ t('common.retry') }}</button>
            <p v-else-if="!filtered.length" class="py-4 text-center">{{ filter.trim()
              ? tr('没有匹配的歌单', '沒有相符的歌單', 'No matching playlists')
              : tr('暂无可添加的自建歌单', '尚無可加入的自建歌單', 'No editable playlists yet') }}</p>
            <button v-for="list in !loading && !failed ? filtered : []" :key="list.id" type="button" class="picker"
                    :disabled="library.busy" :data-library-target="list.id" @click="library.submit({ id: list.id })">
              <span class="size-9 rounded-lg overflow-hidden shrink-0"><DesktopSmartImage :src="list.coverUrl" /></span>
              <span class="truncate font-medium">{{ list.name }}</span>
              <Icon v-if="list.isPrivate" :icon="iconLock" class="size-3.5 shrink-0" :aria-label="t('playlist.privateBadge')" />
              <span class="ml-auto shrink-0 text-xs text-[var(--text-secondary)]">{{ t('common.songsCount', { count: list.trackCount }) }}</span>
            </button>
          </div>
        </template>
        <template v-else-if="naming">
          <label class="flex justify-between items-center mb-2" for="netease-playlist-name">
            {{ tr('歌单名称', '歌單名稱', 'Playlist name') }}
            <span class="tabular-nums text-xs" :class="{ 'text-red-500': [...name.trim()].length > 40 }">{{ [...name.trim()].length }}/40</span>
          </label>
          <input id="netease-playlist-name" ref="field" v-model="name" class="field" :disabled="library.busy"
                 data-library-name autocomplete="off" required :placeholder="tr('输入名称', '輸入名稱', 'Enter a name')" />
          <label v-if="modal.kind === 'create'" class="flex items-center gap-2 cursor-pointer mt-4">
            <input v-model="isPrivate" type="checkbox" data-library-private class="size-4 accent-[var(--accent)]" :disabled="library.busy" />
            {{ tr('私密歌单，仅自己可见', '私密歌單，僅自己可見', 'Private playlist, visible only to you') }}
          </label>
        </template>
        <p v-else class="text-[14px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">{{ description }}</p>
        <p v-if="library.dialogError" role="alert" class="mt-3 text-[13px] text-red-500">{{ library.dialogError }}</p>
        <footer class="flex gap-2 justify-end mt-5">
          <button type="button" data-library-cancel class="action bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                  :disabled="library.busy" @click="library.close()">{{ t('common.cancel') }}</button>
          <button v-if="modal.kind !== 'add'" type="submit" data-library-submit class="action"
                  :disabled="submitting" :class="naming ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'destructive'">
            <Icon v-if="library.busy" :icon="iconLoader" class="size-4 animate-spin" />{{ action }}
          </button>
        </footer>
      </form>
    </dialog>
  </Teleport>
</template>

<style scoped>
.library-dialog {
  margin: auto;
  width: min(416px, calc(100% - 32px));
  max-height: calc(100% - 32px);
  overflow: auto;
  padding: 0;
  border: 1px solid var(--hairline);
  border-radius: var(--dt-radius-sheet);
  background: var(--dt-canvas-solid);
  box-shadow: var(--dt-dock-shadow);
  color: var(--text-secondary);
  font-size: 13px;
}
.library-dialog::backdrop { background: rgb(0 0 0 / 36%); }
button { border: 0; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
.icon-btn { width: 28px; height: 28px; display: grid; place-items: center; background: var(--bg-subtle); border-radius: 100%; }
.picker { background: transparent; color: var(--text-primary); display: flex; align-items: center; gap: 10px; padding: 7px; width: 100%; border-radius: 10px; }
.picker:enabled:hover, .icon-btn:enabled:hover { background: var(--dt-hover-row); }
.field { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--hairline); background: var(--bg-subtle); color: var(--text-primary); }
.field:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
.action { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 74px; border-radius: 10px; padding: 9px 16px; font-weight: 600; }
.destructive { background: #c52836; color: #fff; }
</style>
