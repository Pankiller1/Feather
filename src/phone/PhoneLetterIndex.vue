<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { echoSystem } from '@/native/echoSystem';
import type { LetterGroup } from './playlistSort';

const props = defineProps<{ groups:LetterGroup[] }>();
const emit = defineEmits<{ jump:[index:number] }>();
const rail = ref<HTMLElement>();
const height = ref(0);
const shown = computed(() => {
  const count = props.groups.length;
  const slots = Math.min(count,Math.max(2,Math.floor(height.value / 12)));
  return new Set(Array.from({length:slots},(_,i) => Math.round(i * (count-1) / (slots-1))));
});
const current = ref(-1);
const y = ref(0);
const label = computed(() => props.groups[current.value]?.label);
let start:PointerEvent | undefined;
let latest:PointerEvent | undefined;
let hold:ReturnType<typeof setTimeout> | undefined;

function clear() {
  clearTimeout(hold);
  current.value = -1;
  latest = start = undefined;
}
function selectAt(clientY:number) {
  const rect = rail.value?.getBoundingClientRect();
  if (!rect?.height) return;
  y.value = Math.min(rect.height,Math.max(0,clientY-rect.top));
  const count = props.groups.length;
  const index = Math.min(count-1, Math.floor(y.value / rect.height * count));
  if (current.value === index) return;
  current.value = index;
  echoSystem.haptic('selection');
  emit('jump',props.groups[index].index);
}
function horizontal(e:PointerEvent, threshold:number) {
  const dx = Math.abs(e.clientX - start!.clientX);
  return dx > threshold && dx > Math.abs(e.clientY - start!.clientY);
}
function begin(e:PointerEvent) {
  if (start || !e.isPrimary || e.button !== 0) return;
  start = latest = e;
  rail.value!.setPointerCapture(e.pointerId);
  hold = setTimeout(() => {
    if (latest && !horizontal(latest,2)) selectAt(latest.clientY);
  },110);
}
function move(e:PointerEvent) {
  if (start?.pointerId !== e.pointerId) return;
  latest = e;
  if (current.value < 0) {
    if (horizontal(e,8)) { clear(); return; }
    if (Math.abs(e.clientY-start.clientY) <= 8) return;
  }
  selectAt(e.clientY);
}
function finish(e:PointerEvent) {
  if (start?.pointerId !== e.pointerId) return;
  if (current.value >= 0 || !horizontal(e,3)) selectAt(e.clientY);
  clear();
}
const observer = new ResizeObserver(([entry]) => { height.value = entry.contentRect.height; });
onMounted(() => observer.observe(rail.value!));
watch(() => props.groups, clear);
onBeforeUnmount(() => { clear(); observer.disconnect(); });
</script>

<template>
  <div class="index-position">
    <div ref="rail" class="index" role="navigation" aria-label="字母索引" :style="{ height:groups.length * 17 + 'px' }"
      @pointerdown="begin" @pointermove="move" @pointerup="finish" @pointercancel="clear" @lostpointercapture="clear" @contextmenu.prevent>
      <button v-for="(group,i) in groups" :key="group.label" type="button" :class="{ selected:current === i, skipped:!shown.has(i) }"
        :aria-label="'跳至 ' + group.label" @click="e => { if (!e.detail) emit('jump',group.index); }">{{ group.label }}</button>
      <Transition name="pop">
        <span v-if="label" class="bubble" aria-hidden="true" :style="{ top:y+'px' }"><b :key="label">{{ label }}</b></span>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.index-position { position:absolute; right:max(0px, (100% - 680px)/2); top:calc(var(--safe-top) + 59px);
  bottom:calc(var(--safe-bottom) + var(--dock-height) - 8px); display:flex; align-items:center; pointer-events:none; }
.index { width:28px; position:relative; max-height:100%; display:flex; flex-direction:column;
  touch-action:pan-x; user-select:none; pointer-events:auto; -webkit-touch-callout:none; }
.index button { display:flex; align-items:center; justify-content:center; flex:1; min-height:0; padding:0; color:var(--ink); font-size:11px; line-height:1; font-weight:650; }
.index .skipped { opacity:0; }
.phone-keyboard .index .skipped:focus { opacity:1; }
.index .selected { color:var(--accent); transform:scale(1.24); }
.bubble { position:absolute; right:38px; width:54px; height:54px; border-radius:50%; color:var(--ink); background:var(--bg-subtle);
  display:grid; place-items:center; transform:translateY(-50%); box-shadow:0 5px 18px #10102226,inset 0 1px 1px #fff5;
  pointer-events:none; font-size:27px; transform-origin:right center; }
.pop-enter-active,.pop-leave-active { transition:transform .18s cubic-bezier(.18,.8,.3,1.4),opacity .13s; }
.pop-enter-from,.pop-leave-to { opacity:0; transform:translateY(-50%) scale(.5); }
.bubble b { animation:resolve .12s; }
@keyframes resolve { from { filter:blur(3px); opacity:.5; } }
@media (max-height:450px) { .index-position { bottom:calc(var(--safe-bottom) + 88px); } }
@media (prefers-reduced-motion:reduce) { .bubble,.bubble b { transition:none; animation:none; } }
</style>
