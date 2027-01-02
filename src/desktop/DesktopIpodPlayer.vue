<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from '@/i18n';
import MiniResizeGrip from './components/MiniResizeGrip.vue';
import { useDesktopStore } from './desktopState';
import FeatherCloseButton from './components/FeatherCloseButton.vue';
import IpodPlayer from '@/components/IpodPlayer.vue';
import { MINI_SIZE } from './miniSize';

const desktop = useDesktopStore();
const { t } = useI18n();
const face = ref<InstanceType<typeof IpodPlayer>>();
const scale = computed(() => desktop.miniWidths.ipod / MINI_SIZE.ipod.initial);
function onBlur() {
  face.value?.cancel();
}
onMounted(() => {
  document.documentElement.classList.add('is-transparent-window', 'is-ipod');
  window.addEventListener('blur', onBlur);
});
onUnmounted(() => {
  document.documentElement.classList.remove('is-transparent-window', 'is-ipod');
  window.removeEventListener('blur', onBlur);
});
</script>

<template>
  <div class="ipod-stage">
    <IpodPlayer ref="face" :style="{ transform: 'scale(' + scale + ')' }"
      data-desktop-ipod-player data-tauri-drag-region
      :volume="desktop.volume" @volume="desktop.setVolume" @restore="desktop.setMiniMode(null)">
      <FeatherCloseButton class="close-window" />

      <MiniResizeGrip mode="ipod" :label="t('desktop.ipod.resize')" :blocked="() => !!face?.turning()" />
    </IpodPlayer>
  </div>
</template>

<style scoped>
/* Scale the complete case independently of the main workspace's font zoom. */
:global(html.is-ipod) { zoom: 1 !important; }
.ipod-stage {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
}
.ipod button {
  appearance: none;
  margin: 0;
  border: none;
  padding: 0;
  cursor: pointer;
}
.ipod button:focus-visible {
  outline: 2px solid #4198ff;
  outline-offset: -3px;
}
.close-window {
  position: absolute;
  bottom: 2px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
}
.ipod .close-window {
  left: 2px;
  border-radius: 9px;
  background: transparent;
  color: #303238;
}
.graphite .close-window { color: var(--ink); }
.close-window::before { position: relative; left: 2px; bottom: 1px; }
.resize-grip { border-radius: 50%; color: var(--ink); }
.resize-grip :deep(svg) { filter: drop-shadow(0 1px var(--light)); }
</style>
