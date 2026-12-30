<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconRadio from '@iconify/icons-tabler/radio';
import iconHeartbeat from '@iconify/icons-tabler/heartbeat';
import iconRepeat from '@iconify/icons-tabler/repeat';
import iconRepeatOnce from '@iconify/icons-tabler/repeat-once';
import iconArrowsShuffle from '@iconify/icons-tabler/arrows-shuffle';
import { useDesktopText } from '../desktopText';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';

defineProps<{ direction?: 'forward' | 'reverse' }>();
const player = usePlayerStore();
const { t } = useI18n();
const tr = useDesktopText();
const mode = computed(() => {
  if (player.neteaseRadio) {
    const roam = player.neteaseRadio.kind === 'roam';
    const name = t(roam ? 'desktop.nav.roam' : 'desktop.netease.heartbeat');
    return { icon: roam ? iconRadio : iconHeartbeat, label: name + tr(' · 点击退出', ' · 點選退出', ' · Click to exit') };
  }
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
