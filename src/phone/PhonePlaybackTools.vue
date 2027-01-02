<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { offsetLabel } from '@/utils/phraseLoop';
import type { SleepTimerMode } from '@/types/music';

defineProps<{ tool:'timer' | 'offset' }>();
const emit = defineEmits<{ close:[] }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const custom = ref(false);
const minutes = ref(20);
function choose(mode: SleepTimerMode) {
  player.setSleepTimer(mode);
  emit('close');
}
function submit() {
  if (Number.isInteger(minutes.value) && minutes.value > 0 && minutes.value <= 720) choose(`${minutes.value}`);
}

let timer: ReturnType<typeof setTimeout> | undefined;
let repeated = false;
function stop() { clearTimeout(timer); }
function hold(event: PointerEvent, delta: number) {
  if (!event.isPrimary || event.button !== 0) return;
  stop();
  repeated = false;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  function repeat() {
    repeated = true;
    settings.adjustLyricOffset(player.songOffsetKey, delta);
    timer = setTimeout(repeat, 115);
  }
  timer = setTimeout(repeat, 400);
}
watch(() => player.songOffsetKey, stop);
onBeforeUnmount(stop);
</script>

<template>
  <div v-if="tool === 'timer'" class="tools">
    <strong v-if="player.sleepTimerBadge">{{ player.sleepTimerBadge }}</strong>
    <div class="durations">
      <button :aria-pressed="player.sleepTimerMode === 'track'" @click="choose('track')">本曲结束</button>
      <button v-for="n in ['15','30','45','60'] as const" :key="n" :aria-pressed="player.sleepTimerMode === n"
        @click="choose(n)">{{ n }} 分钟</button>
      <button :aria-expanded="custom" @click="custom = !custom">自定义</button>
    </div>
    <form v-if="custom" @submit.prevent="submit">
      <input aria-label="自定义分钟数" v-model.number="minutes" type="number" inputmode="numeric" min="1" max="720" required /> 分钟
      <button type="submit">开始定时</button>
    </form>
    <button v-if="player.sleepTimerBadge" class="reset" @click="choose('off')">关闭定时</button>
  </div>
  <div v-else class="tools">
    <strong aria-live="polite">{{ offsetLabel(player.songOffset) }}</strong>
    <div class="adjust">
      <button v-for="delta in [100,-100]" :key="delta" @contextmenu.prevent
        @pointerdown="hold($event, delta)" @lostpointercapture="stop" @pointerup="stop" @pointercancel="stop"
        @click="(!repeated || !$event.detail) && settings.adjustLyricOffset(player.songOffsetKey, delta)">
        {{ delta > 0 ? '提前' : '延后' }} 0.1 秒
      </button>
    </div>
    <button class="reset" :disabled="!player.songOffset" @click="settings.resetLyricOffset(player.songOffsetKey)">恢复默认</button>
  </div>
</template>

<style scoped>
.tools { text-align:center; padding:4px 0 12px; font-variant-numeric:tabular-nums; }
strong { display:block; margin-bottom:18px; font-size:26px; }
.durations,.adjust { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
.adjust { grid-template-columns:1fr 1fr; }
button,input { background:var(--bg-subtle); border-radius:16px; min-height:48px; font-size:15px; font-weight:550; touch-action:manipulation; }
button { user-select:none; }
button:active,button[aria-pressed=true] { color:var(--ink); background:rgba(var(--accent-rgb),.14); }
.reset { margin-top:8px; background:none; color:var(--ink); width:100%; }
.reset:disabled { opacity:.5; }
form { display:flex; align-items:center; gap:10px; justify-content:center; margin-top:12px; }
input { text-align:center; width:80px; }
form button { padding:0 16px; }
</style>
