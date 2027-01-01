<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { usePlayerStore } from '@/stores/player';

const player = usePlayerStore();
const drag = ref<number>();
const time = computed(() => drag.value ?? player.currentTimeMs);
const percent = computed(() => Math.min(100, 100 * time.value / Math.max(1, player.durationMs)));
watch(() => player.currentSong, () => { drag.value = undefined; });
function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function seek() {
  if (drag.value !== undefined) void player.seek(drag.value);
  drag.value = undefined;
}
</script>

<template>
  <div class="timeline" :class="{ dragging: drag !== undefined }">
    <input aria-label="播放进度" type="range" min="0" :max="player.durationMs || 1" :value="time" step="100"
      :disabled="!player.durationMs" :aria-valuetext="clock(time)" :style="{ '--played': percent + '%' }"
      @input="drag = ($event.target as HTMLInputElement).valueAsNumber"
      @pointercancel="drag = undefined" @change="seek" />
    <div class="times"><span>{{ clock(time) }}</span><slot /><span>−{{ clock(player.durationMs - time) }}</span></div>
  </div>
</template>

<style scoped>
.timeline { color:#ffffffbd; font-size:12px; font-variant-numeric:tabular-nums; }
.times { display:flex; align-items:center; justify-content:space-between; margin-top:-3px; transition:color .18s; }
.dragging .times { color:white; font-weight:650; }
input { display:block; width:100%; appearance:none; height:35px; background:none; }
input::-webkit-slider-runnable-track { height:6px; background:linear-gradient(to right,#fff var(--played),#ffffff4a var(--played)); border-radius:9px; transition:height .16s; }
input::-webkit-slider-thumb { appearance:none; width:7px; height:6px; background:#fff; border-radius:6px; transition:height .16s; }
input:active::-webkit-slider-runnable-track,input:active::-webkit-slider-thumb { height:12px; }
</style>
