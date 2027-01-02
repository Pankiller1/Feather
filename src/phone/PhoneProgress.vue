<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { previewLyric } from '@/utils/phraseLoop';
import { usePlayerStore } from '@/stores/player';

const player = usePlayerStore();
const drag = ref<number>();
const time = computed(() => drag.value ?? player.currentTimeMs);
const percent = computed(() => Math.min(100, 100 * time.value / Math.max(1, player.durationMs)));
const preview = computed(() => drag.value === undefined ? '' :
  previewLyric(player.lyrics.lines, drag.value, player.songOffset));
const marker = computed(() => {
  const range = player.phraseLoop ?? (player.climaxRange?.durationOnly ? null : player.climaxRange);
  const duration = player.durationMs;
  if (!range || !duration) return;
  const start = Math.max(0, range.startMs);
  const end = Math.min(duration, range.endMs);
  if (end > start) return { left: start / duration * 100 + '%', width: (end - start) / duration * 100 + '%' };
});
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
    <div v-if="drag !== undefined" class="preview" :style="{ left: percent + '%', transform: 'translateX(-' + percent + '%)' }">
      <b v-if="preview">{{ preview }}</b>{{ clock(time) }}
    </div>
    <div v-if="marker" class="track" aria-hidden="true"><i :class="{ loop:player.phraseLoop }" :style="marker" /></div>
    <input aria-label="播放进度" type="range" min="0" :max="player.durationMs || 1" :value="time" step="100"
      :disabled="!player.durationMs" :aria-valuetext="clock(time)" :style="{ '--played': percent + '%' }"
      @input="drag = ($event.target as HTMLInputElement).valueAsNumber"
      @pointercancel="drag = undefined" @change="seek" />
    <div class="times"><span>{{ clock(time) }}</span><slot /><span>−{{ clock(player.durationMs - time) }}</span></div>
  </div>
</template>

<style scoped>
.preview { position:absolute; z-index:4; pointer-events:none; bottom:calc(100% + 12px); width:max-content; max-width:80%; background:#15151de6; color:#fffc; padding:9px 15px; border-radius:16px; text-align:center; box-shadow:0 4px 18px #0002; }
.preview b { display:block; color:white; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; font-weight:550; font-size:15px; margin-bottom:3px; }
.track { pointer-events:none; position:absolute; top:17.5px; left:3.5px; right:3.5px; z-index:1; }
.track i { position:absolute; top:-3px; height:6px; min-width:2px; border-radius:8px; background:#ffffff55; box-shadow:0 0 5px #ffffff85; }
.track i.loop { background:#fffd; box-shadow:0 0 0 2px #fff6,0 0 8px #fff8; }
.timeline { position:relative; color:#ffffffbd; font-size:12px; font-variant-numeric:tabular-nums; }
.times { display:flex; align-items:center; justify-content:space-between; margin-top:-3px; transition:color .18s; }
.dragging .times { color:white; font-weight:650; }
input { display:block; width:100%; appearance:none; height:35px; margin:0; background:none; }
input::-webkit-slider-runnable-track { height:6px; background:linear-gradient(to right,#fff var(--played),#ffffff4a var(--played)); border-radius:9px; transition:height .16s; }
input::-webkit-slider-thumb { appearance:none; width:7px; height:6px; background:#fff; border-radius:6px; transition:height .16s; }
input:active::-webkit-slider-runnable-track,input:active::-webkit-slider-thumb { height:12px; }
</style>
