<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { echoSystem } from '@/native/echoSystem';
import { pullIntent, pullOffset, PULL_THRESHOLD, REFRESH_HEIGHT } from './pullRefresh';

const props = defineProps<{ refresh:() => Promise<unknown>; disabled?:boolean }>();
const page = ref<HTMLElement>();
const content = ref<HTMLElement>();
defineExpose({ page, content });

let start:Touch | undefined;
let ticked = false;
const dragging = ref(false);
const refreshing = ref(false);
const distance = ref(0);
const ready = computed(() => distance.value >= PULL_THRESHOLD);
const offset = computed(() => refreshing.value ? REFRESH_HEIGHT : pullOffset(distance.value));

function cancel() {
  start = undefined;
  dragging.value = false;
  distance.value = 0;
}
watch(() => props.disabled, disabled => { if (disabled) cancel(); });

function begin(event:TouchEvent) {
  cancel();
  if (refreshing.value || props.disabled || event.touches.length !== 1 || page.value!.scrollTop > 0) return;
  if ((event.target as Element).closest('input,textarea,[contenteditable]')) return;
  start = event.touches[0];
  ticked = false;
}

function move(event:TouchEvent) {
  if (!start) return;
  const touch = event.touches[0];
  if (!event.cancelable || event.touches.length !== 1 || touch.identifier !== start.identifier || page.value!.scrollTop > 0) {
    cancel();
    return;
  }
  const dy = touch.clientY - start.clientY;
  if (!dragging.value) {
    const intent = pullIntent(touch.clientX - start.clientX,dy);
    if (intent === 'pending') return;
    if (intent === 'ignore') { cancel(); return; }
    dragging.value = true;
  }
  event.preventDefault();
  distance.value = Math.max(0,dy);
  if (ready.value && !ticked) {
    ticked = true;
    echoSystem.haptic('light');
  }
}

async function finish(event:TouchEvent) {
  if (!dragging.value) { cancel(); return; }
  // Don't synthesize a tap on a song or button after a pull.
  if (event.cancelable) event.preventDefault();
  const run = ready.value && !refreshing.value && !props.disabled && !event.touches.length;
  cancel();
  if (!run) return;
  refreshing.value = true;
  try {
    // Fast cached responses still get a short, visible settling phase.
    await Promise.all([props.refresh(), new Promise(resolve => setTimeout(resolve,320))]);
  } finally {
    refreshing.value = false;
  }
}
</script>

<template>
  <section ref="page" class="phone-page pull-page" :aria-busy="refreshing"
    @touchstart.passive="begin" @touchmove="move" @touchend="finish" @touchcancel="cancel">
    <div ref="content" class="pull-content" :class="{ dragging }" :style="{transform:'translateY(' + offset + 'px)'}">
      <div class="pull-indicator" role="status" :class="{ refreshing }"
        :aria-label="refreshing ? '正在刷新' : ready ? '松开刷新' : '下拉刷新'"
        :aria-hidden="!offset" :style="{ opacity:Math.min(1,offset / REFRESH_HEIGHT) }">
        <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor"
          stroke-width="2.8" stroke-linecap="round" :style="{ transform:'rotate(' + (offset * 4 - 90) + 'deg)' }">
          <circle cx="16" cy="16" r="11" opacity=".16"/>
          <circle cx="16" cy="16" r="11" pathLength="100" :stroke-dasharray="(refreshing ? 70 : Math.min(99,offset * 99 / REFRESH_HEIGHT)) + ' 100'" />
        </svg>
      </div>
      <slot />
    </div>
  </section>
</template>

<style scoped>
.pull-page { position:relative; overflow-anchor:none; }
.pull-content { position:relative; transition:transform .36s cubic-bezier(.22,.85,.3,1.12); }
.pull-content.dragging { transition:none; }
.pull-indicator { position:absolute; bottom:100%; width:100%; height:52px; color:var(--ink); display:grid;
  place-items:center; pointer-events:none; transition:opacity .18s; }
.dragging .pull-indicator { transition:none; }
.refreshing svg { animation:spin .72s linear infinite; }
@keyframes spin { from { transform:rotate(118deg); } to { transform:rotate(478deg); } }
@media (prefers-reduced-motion:reduce) { .pull-content,.pull-indicator { transition:none; } .refreshing svg { animation:none; } }
</style>
