<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, type UnwrapNestedRefs } from 'vue';
import { Icon } from '@iconify/vue';
import mic from '@iconify/icons-tabler/microphone-2';
import { usePlayerStore } from '@/stores/player';
import type { useContinuousKaraoke } from './useContinuousKaraoke';

const props = defineProps<{ mix: UnwrapNestedRefs<ReturnType<typeof useContinuousKaraoke>> }>();
const player = usePlayerStore();
const status = computed(() => {
  if (!props.mix.enabled) return '开启后，下一首会沿用这组音量';
  const k = player.karaoke;
  if (k.status === 'active') return k.holding ? '松开恢复混音' : '按住听原唱';
  if (k.status === 'loading' || player.isResolving || player.isBuffering) return '正在准备伴奏…';
  if (k.failure === 'access') return '暂无伴奏权限，保留原曲';
  if (k.failure === 'version') return '伴奏版本不符，保留原曲';
  if (k.status === 'unavailable' || !k.available) return '本曲暂用原声，下一首继续 K 歌';
  return '等待播放';
});
function hold(e: PointerEvent) {
  if (!e.isPrimary) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  void player.holdKaraokeOriginal(true);
}
function release() {
  if (player.karaoke.holding) void player.holdKaraokeOriginal(false);
}
onMounted(() => {
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);
});
onBeforeUnmount(() => {
  window.removeEventListener('blur', release);
  document.removeEventListener('visibilitychange', release);
  release();
});
</script>

<template>
  <div class="mix">
    <label>人声<input type="range" :value="mix.vocal" :style="{ '--level': mix.vocal + '%' }"
      @input="mix.apply(($event.target as HTMLInputElement).valueAsNumber)" /><span>{{ mix.vocal }}%</span></label>
    <label>伴奏<input type="range" :value="mix.backing" :style="{ '--level': mix.backing + '%' }"
      @input="mix.apply(mix.vocal, ($event.target as HTMLInputElement).valueAsNumber)" /><span>{{ mix.backing }}%</span></label>
    <div class="choices">
      <button v-for="(label, level) in { 0: '纯伴奏', 30: '伴唱', 100: '原唱' }" :key="level"
        :aria-pressed="mix.vocal === Number(level) && mix.backing === 100"
        @click="mix.apply(Number(level), 100)">{{ label }}</button>
    </div>
    <div class="hint" aria-live="polite">
      <button v-if="mix.enabled && player.karaoke.status === 'active'" class="hold" @contextmenu.prevent
        @pointerdown="hold" @pointerup="release" @pointercancel="release" @lostpointercapture="release">{{ status }}</button>
      <template v-else>{{ status }}
        <button v-if="mix.enabled && player.karaoke.status === 'unavailable' && player.karaoke.available" @click="mix.retry">重试</button>
      </template>
    </div>
    <button class="enable" :aria-pressed="mix.enabled" @click="mix.setEnabled(!mix.enabled)">
      <Icon :icon="mic" />{{ mix.enabled ? '关闭 K 歌' : '开启 K 歌' }}
    </button>
  </div>
</template>

<style scoped>
.mix { padding:2px 3px 5px; }
label { display:flex; align-items:center; gap:16px; height:53px; font-weight:550; }
label span { width:44px; text-align:right; font-size:15px; font-variant-numeric:tabular-nums; }
input { flex:1; min-width:0; height:40px; appearance:none; background:none; }
input::-webkit-slider-runnable-track { height:6px; border-radius:8px; background:linear-gradient(to right,var(--accent) var(--level),var(--bg-subtle) var(--level)); }
input::-webkit-slider-thumb { appearance:none; width:19px; height:19px; margin-top:-6.5px; border-radius:50%; background:white; box-shadow:0 1px 7px #18142c4d; }
.choices { display:flex; gap:10px; margin-top:12px; }
.choices button { flex:1; height:41px; border-radius:14px; background:var(--bg-subtle); font-size:14px; }
.choices button[aria-pressed=true] { color:var(--accent-fg); background:var(--accent); }
.hint { min-height:56px; display:flex; align-items:center; justify-content:center; gap:8px; font-size:13px; color:var(--text-secondary); }
.hint button { color:var(--text-primary); font-weight:600; min-height:44px; }
.hold { touch-action:none; user-select:none; width:100%; }
.enable { display:flex; width:100%; height:50px; align-items:center; justify-content:center; gap:7px; border-radius:17px; font-size:16px; font-weight:650; background:var(--accent); color:var(--accent-fg); }
.enable[aria-pressed=true] { background:var(--bg-subtle); color:var(--text-primary); }
</style>
