<script setup lang="ts">
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import featherSvg from '../../../design/feather-air/line/Feather-small.svg?raw';
import plumageUrl from '../../../design/xiaoyu/plumage.webp';
import { blendPose, previewFrame, type Preview, type XiaoyuAction, type XiaoyuPose } from './motion';
import { paintXiaoyu, type XiaoyuArt } from './paint';

const props = defineProps<{
  mode: Preview; running: boolean; replay: number;
  liveFrame?: (seed: number) => { action: XiaoyuAction; pose: XiaoyuPose };
}>();
const emit = defineEmits<{ action: [action: XiaoyuAction] }>();
const canvas = ref<HTMLCanvasElement>();
const failed = ref(false);
const seed = Math.random();
let context: CanvasRenderingContext2D | null = null;
let art: XiaoyuArt | undefined;
let observer: IntersectionObserver | undefined;
let visible = false;
let active = true;
let frame = 0;
let lastTime = 0;
let seconds = 0;
let previous: XiaoyuPose | undefined;
let pose: XiaoyuPose | undefined;
let current: XiaoyuAction | undefined;

function draw() {
  if (!context || !art) return;
  const next = props.liveFrame?.(seed) ?? previewFrame(props.mode, seconds, seed);
  pose = previous ? blendPose(previous, next.pose, seconds / .48) : next.pose;
  paintXiaoyu(context, art, pose);
  if (current !== next.action) {
    current = next.action;
    emit('action', current);
  }
}

function tick(now: number) {
  frame = requestAnimationFrame(tick);
  // Keep idle playback inexpensive even on high refresh rate displays.
  const interval = 1000 / (current === 'sleep' ? 15 : 30);
  if (lastTime && now - lastTime < interval - 1) return;
  if (lastTime) seconds += Math.min(now - lastTime, 100) / 1000;
  lastTime = now;
  draw();
}

function sync() {
  const animate = active && visible && art && props.running && !document.hidden;
  if (animate && !frame) frame = requestAnimationFrame(tick);
  if (!animate && frame) {
    cancelAnimationFrame(frame);
    frame = lastTime = 0;
  }
}

watch(() => props.running, sync);
watch(() => [props.mode, props.replay], () => {
  previous = props.running ? pose : undefined;
  seconds = lastTime = 0;
  draw();
});
onActivated(() => { active = true; sync(); });
onDeactivated(() => { active = false; sync(); });
onMounted(async () => {
  const target = canvas.value!;
  context = target.getContext('2d');
  if (!context) { failed.value = true; return; }
  context.scale(2, 2);
  document.addEventListener('visibilitychange', sync);
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    observer.observe(target);
  } else visible = true;
  try {
    const plumage = new Image();
    plumage.src = plumageUrl;
    await plumage.decode();
    if (!canvas.value) return;
    art = { plumage, feather: new Path2D(featherSvg.match(/<path[^>]*\sd="([^"]+)"/)?.[1]) };
    draw();
    sync();
  } catch {
    failed.value = true;
  }
});
onBeforeUnmount(() => {
  active = false;
  sync();
  observer?.disconnect();
  document.removeEventListener('visibilitychange', sync);
});
</script>

<template>
  <canvas v-if="!failed" ref="canvas" width="720" height="600" aria-hidden="true" data-xiaoyu-character />
  <slot v-else name="fallback" />
</template>

<style scoped>
canvas { display: block; width: 100%; height: auto; pointer-events: none; }
</style>
