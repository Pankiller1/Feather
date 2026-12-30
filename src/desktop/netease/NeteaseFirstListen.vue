<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import { Icon } from '@iconify/vue';
import iconHistory from '@iconify/icons-tabler/history';
import { useI18n } from '@/i18n';
import { useNeteaseStore } from '@/stores/netease';
import { firstListen } from '@/services/netease/discovery';
import { useDesktopText } from '../desktopText';

// The inspector keys this panel by track and session. A late response can
// only update the already discarded panel for the old track.
const props = defineProps<{ id: string }>();
const account = useNeteaseStore();
const { t } = useI18n();
const tr = useDesktopText();
const open = ref(false);
const pending = ref(false);
const value = shallowRef<Awaited<ReturnType<typeof firstListen>>>();
async function toggle() {
  if (!account.loggedIn) return account.openLogin();
  open.value = !open.value;
  if (!open.value || pending.value || value.value) return;
  pending.value = true;
  try {
    value.value = await firstListen(props.id);
  } catch {
    value.value = undefined;
  } finally {
    pending.value = false;
  }
}
</script>
<template>
  <div class="px-4 py-2 border-b border-[var(--hairline)] text-[12px] text-[var(--text-secondary)]" @keydown.space.stop>
    <button type="button" data-netease-memory :aria-expanded="open" class="inline-flex gap-1.5 items-center am-accent-text cursor-pointer bg-transparent border-0" @click="toggle">
      <Icon :icon="iconHistory" class="size-4" />{{ tr('回忆坐标', '回憶座標', 'Listening memories') }}
    </button>
    <div v-if="open && account.loggedIn" role="status" class="mt-1.5 space-y-1 tabular-nums">
      <div v-if="pending">{{ t('common.loading') }}</div>
      <div v-else-if="!value">{{ tr('加载失败，重新展开可重试', '載入失敗，重新展開可重試', 'Couldn’t load. Reopen to retry.') }}</div>
      <template v-else>
        <div v-if="value.date">{{ tr('第一次听', '第一次聽', 'First listened') }} · {{ value.date }}</div>
        <div v-if="value.plays">{{ tr('累计播放', '累計播放', 'Total plays') }} · {{ value.plays }}</div>
        <div v-if="value.likedOn">{{ tr('标记喜欢', '標記喜歡', 'Liked on') }} · {{ value.likedOn }}</div>
        <div v-if="!value.date && !value.plays && !value.likedOn">{{ tr('这首歌还没有听歌记录', '這首歌還沒有聽歌紀錄', 'No history for this track yet.') }}</div>
      </template>
    </div>
  </div>
</template>
