<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconRepeat from '@iconify/icons-tabler/repeat';
import iconRepeatOnce from '@iconify/icons-tabler/repeat-once';
import iconArrowsShuffle from '@iconify/icons-tabler/arrows-shuffle';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';

defineProps<{ direction?: 'forward' | 'reverse' }>();
const player = usePlayerStore();
const { t } = useI18n();
const mode = computed(() => {
  if (player.playMode === 'repeat-one') return { icon: iconRepeatOnce, label: t('desktop.dock.modeRepeatOne') };
  if (player.playMode === 'shuffle') return { icon: iconArrowsShuffle, label: t('desktop.dock.modeShuffle') };
  return { icon: iconRepeat, label: t('desktop.dock.modeLoop') };
});
</script>

<template>
  <button type="button" :title="mode.label" :aria-label="mode.label" @click="player.cyclePlayMode(direction)">
    <Icon :icon="mode.icon" width="16" height="16" />
  </button>
</template>
