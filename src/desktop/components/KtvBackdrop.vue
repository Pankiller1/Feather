<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { createFlowScene } from '@/utils/ktvFlow';

const props = defineProps<{
  colors: readonly string[];
  positionMs?: number;
}>();
const canvas = ref<HTMLCanvasElement>();
let observer: ResizeObserver | undefined;
let paint: ((seconds: number) => void) | undefined;
let lastPaint = -Infinity;
let elapsed = 0;

function draw() {
  const now = props.positionMs ?? 0;
  // Follow playback, but keep Flow continuous across seeks and lyric offset changes.
  if (now > lastPaint && now - lastPaint < 500) elapsed += now - lastPaint;
  lastPaint = now;
  paint?.(elapsed / 1000);
}

function rebuild() {
  const el = canvas.value;
  if (!el || !el.clientWidth || !el.clientHeight) return;
  const density = Math.min(208 / el.clientWidth, 120 / el.clientHeight);
  el.width = Math.max(1, Math.round(el.clientWidth * density));
  el.height = Math.max(1, Math.round(el.clientHeight * density));
  const ctx = el.getContext('2d', { alpha: false });
  if (!ctx) return;
  paint = createFlowScene(ctx, props.colors);
  draw();
}

onMounted(() => {
  observer = new ResizeObserver(rebuild);
  observer.observe(canvas.value!);
});
watch(() => props.positionMs, time => {
  if (time === undefined || Math.abs(time - lastPaint) >= 60 || time === 0) draw();
});
onUnmounted(() => { observer?.disconnect(); paint = undefined; });
</script>

<template>
  <div class="backdrop" data-ktv-background="flow" aria-hidden="true">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.backdrop { position: absolute; inset: 0; overflow: hidden; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.backdrop::before, .backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
}
.backdrop::before {
  z-index: 1;
  background: linear-gradient(180deg, #06061652, transparent 19%, transparent 32%, #05061330 44%, #0405149e 60%, #040411db 80%, #03040ff2);
}
/* A stationary, monochrome grain tile breaks up banding without flicker. */
.backdrop::after {
  z-index: 2;
  opacity: .045;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.86' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Cpath filter='url(%23g)' d='M0 0h160v160H0z'/%3E%3C/svg%3E");
}
</style>
