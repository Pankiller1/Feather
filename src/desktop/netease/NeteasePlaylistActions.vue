<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconBookmark from '@iconify/icons-tabler/bookmark';
import iconBookmarkFilled from '@iconify/icons-tabler/bookmark-filled';
import iconPencil from '@iconify/icons-tabler/pencil';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconTrash from '@iconify/icons-tabler/trash';
import { useI18n } from '@/i18n';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import type { PlaylistSummary } from '@/types/music';
import { useDesktopText } from '../desktopText';

const props = defineProps<{ playlist: PlaylistSummary; subscriptions: 'loading' | 'failed' | 'ready' }>();
const emit = defineEmits<{ retry: [] }>();
const account = useNeteaseStore();
const library = useNeteaseLibraryStore();
const { t } = useI18n();
const tr = useDesktopText();
const subscribed = computed(() => account.loggedIn && library.isSubscribed(props.playlist.id));
const actionTitle = computed(() => subscribed.value ? t('playlist.uncollectBtn') : t('playlist.collectBtn'));
</script>

<template>
  <template v-if="library.canManage(playlist)">
    <button type="button" data-netease-rename-playlist class="action am-accent-text" :disabled="library.busy"
            @click="library.openRename(playlist)">
      <Icon :icon="iconPencil" class="size-4" />
      {{ tr('重命名', '重新命名', 'Rename') }}
    </button>
    <button type="button" data-netease-delete-playlist class="action delete" :disabled="library.busy"
            :aria-label="t('playlist.deleteBtn')" :title="t('playlist.deleteBtn')" @click="library.openDelete(playlist)">
      <Icon :icon="iconTrash" class="size-4" />
    </button>
  </template>
  <template v-else-if="!playlist.isOwner">
    <button v-if="!account.loggedIn || (subscriptions === 'ready' && library.playlistsReady)"
            type="button" data-netease-subscribe class="action am-accent-text" :disabled="library.busy"
            :title="actionTitle" :aria-label="actionTitle" :aria-pressed="subscribed"
            @click="account.loggedIn ? library.toggleSubscription(playlist) : account.openLogin()">
      <Icon :icon="subscribed ? iconBookmarkFilled : iconBookmark" class="size-4" />
      {{ subscribed ? t('playlist.collectedBtn') : t('playlist.collectBtn') }}
    </button>
    <button v-else-if="subscriptions === 'failed'" type="button" data-netease-retry-subscription
            class="action am-accent-text" @click="emit('retry')">
      <Icon :icon="iconRefresh" class="size-4" />
      {{ tr('重试获取收藏状态', '重試取得收藏狀態', 'Retry saved status') }}
    </button>
  </template>
</template>

<style scoped>
.action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 14px;
  height: 36px;
  border: 0;
  border-radius: 10px;
  background: var(--bg-subtle);
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
}
.action:enabled:hover { background: var(--dt-selected-row); }
.action:disabled { opacity: .5; cursor: default; }
.action.delete { padding: 0 10px; color: var(--text-secondary); }
.action.delete:enabled:hover { color: #ff2d55; background: #ff2d551a; }
</style>
