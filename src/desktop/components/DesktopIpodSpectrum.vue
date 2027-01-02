<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isAndroidRuntime } from '@/platform/runtime';
import { echoPlayer } from '@/native/echoPlayer';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import DesktopIpodMarquee from './DesktopIpodMarquee.vue';

const player = usePlayerStore();
const { t } = useI18n();
const song = computed(() => player.currentSong);
const active = computed(() => !!song.value && player.isPlaying && !player.isBuffering);

const androidBands = ref<number[]>();
if (isAndroidRuntime()) {
  watch(active, (playing, _, cleanup) => {
    if (!playing) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function sample() {
      if (!document.hidden) {
        const bands = await echoPlayer.readIpodSpectrum().catch(() => null);
        if (stopped || !bands) return;
        if (bands.length === 16) androidBands.value = bands;
      }
      timer = setTimeout(sample, document.hidden ? 500 : 80);
    }
    cleanup(() => {
      stopped = true;
      clearTimeout(timer);
    });
    void sample();
  }, { immediate: true });
}

const columns = 12;
const rows = 7;
const bars = computed(() => {
  if (!active.value) return Array<number>(columns).fill(1);

  // Keep the peak in each range so all 16 mixer bands reach the 12 columns.
  const spectrum = androidBands.value ?? player.audioSpectrum;
  const step = spectrum.length / columns;
  return Array.from({ length: columns }, (_, i) => {
    const start = Math.round(i * step);
    const end = Math.round((i + 1) * step);
    const peak = Math.max(...spectrum.slice(start, end));
    return Math.max(1, Math.round(peak * rows));
  });
});
</script>

<template>
  <span class="spectrum">
    <span :key="song?.id" class="metadata">
      <strong><DesktopIpodMarquee :text="song?.title || t('desktop.table.empty')" /></strong>
      <DesktopIpodMarquee v-if="song" :text="song.artist || t('desktop.local.unknownArtist')" />
    </span>
    <span class="bands" :class="{ idle: !active }" aria-hidden="true">
      <i v-for="(height, index) in bars" :key="index" :style="{ '--level': height }" />
    </span>
  </span>
</template>

<style scoped>
.spectrum {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 4px;
  /* Leave room for six full-width title glyphs at 2× the 12px pixel grid. */
  padding: 0 12px 13px;
  background: #000;
  color: #fff;
  text-align: center;
}
.metadata {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  gap: 6px;
  padding-bottom: 4px;
}
.metadata strong {
  font-size: 24px;
  font-weight: 400;
  line-height: 28px;
}
.metadata > span {
  color: #b3b3bc;
  font-size: 12px;
  line-height: 14px;
}
.bands {
  --pixel: 9px;
  --gap: 3px;
  --pitch: calc(var(--pixel) + var(--gap));
  --full-height: calc(v-bind(rows) * var(--pitch) - var(--gap));
  height: var(--full-height);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: var(--gap);
  transition: opacity .2s;
}
.bands.idle { opacity: .35; }
.bands i {
  width: var(--pixel);
  height: calc(var(--level) * var(--pitch) - var(--gap));
  /* The gaps and the colour scale stay anchored at the bottom as levels change. */
  background:
    repeating-linear-gradient(to top, transparent 0 var(--pixel), #000 var(--pixel) var(--pitch)),
    linear-gradient(to top, #43edac, #a4fb76 55%, #ffe45d 78%, #ff8b54) bottom / 100% var(--full-height) no-repeat;
}
</style>
