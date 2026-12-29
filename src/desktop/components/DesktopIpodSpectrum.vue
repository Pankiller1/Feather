<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';

const player = usePlayerStore();
const { t } = useI18n();
const song = computed(() => player.currentSong);
const active = computed(() => !!song.value && player.isPlaying && !player.isBuffering);

const columns = 12;
const rows = 7;
const bars = computed(() => {
  if (!active.value) return Array<number>(columns).fill(1);

  // Keep the peak in each range so all 16 mixer bands reach the 12 columns.
  const spectrum = player.audioSpectrum;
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
    <span class="metadata">
      <strong>{{ song?.title || t('desktop.table.empty') }}</strong>
      <span v-if="song">{{ song.artist || t('desktop.local.unknownArtist') }}</span>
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
  /* Let the gaps collapse when two title lines and the artist fill all 70px. */
  grid-template-rows: max-content minmax(0, 6px) max-content minmax(0, 4px);
  align-content: center;
}
.metadata strong {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
  overflow: hidden;
  font-size: 24px;
  font-weight: 400;
  line-height: 28px;
}
.metadata > span {
  grid-row: 3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
