<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { isDesktopRuntime } from '@/platform/runtime';
import type { DesktopMiniMode } from '@/platform/tauriBridges';
import { useDesktopStore } from '../desktopState';
import { clampMiniWidth, miniDragWidth, MINI_SIZE } from '../miniSize';

const props = defineProps<{ mode: DesktopMiniMode; label: string; blocked?: () => boolean }>();
const desktop = useDesktopStore();
const size = computed(() => MINI_SIZE[props.mode]);

function syncSize() {
  if (isDesktopRuntime()) desktop.miniWidths[props.mode] = clampMiniWidth(props.mode, window.innerWidth);
}

let resize: { id: number; x: number; y: number; width: number; next: number } | null = null;
let resizeFrame = 0;
function startResize(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || resize || props.blocked?.()) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  const width = desktop.miniWidths[props.mode];
  resize = { id: e.pointerId, x: e.screenX, y: e.screenY, width, next: width };
}

function dragResize(e: PointerEvent) {
  if (!resize || resize.id !== e.pointerId) return;
  const next = miniDragWidth(props.mode, resize.width, e.screenX - resize.x, e.screenY - resize.y);
  if (next === resize.next) return;
  resize.next = next;
  if (!resizeFrame) {
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (resize) desktop.resizeMini(props.mode, resize.next, false);
    });
  }
}

function finishResize(e?: PointerEvent) {
  if (!resize || (e && resize.id !== e.pointerId)) return;
  if (e?.type === 'pointerup') dragResize(e);
  cancelAnimationFrame(resizeFrame);
  resizeFrame = 0;
  desktop.resizeMini(props.mode, resize.next);
  resize = null;
}

function onBlur() {
  finishResize();
}
onMounted(() => {
  syncSize();
  window.addEventListener('resize', syncSize);
  window.addEventListener('blur', onBlur);
});
onUnmounted(() => {
  window.removeEventListener('resize', syncSize);
  window.removeEventListener('blur', onBlur);
  cancelAnimationFrame(resizeFrame);
});
</script>

<template>
  <div
    class="resize-grip" role="slider" tabindex="0" data-tauri-drag-region="false"
    :title="label" :aria-label="label"
    :aria-valuemin="size.min" :aria-valuemax="size.max"
    :aria-valuenow="desktop.miniWidths[mode]" :aria-valuetext="Math.round(desktop.miniWidths[mode] / size.initial * 100) + '%'"
    @pointerdown.prevent="startResize" @pointermove="dragResize" @pointerup="finishResize"
    @pointercancel="finishResize" @lostpointercapture="finishResize"
    @dblclick="desktop.zoomMini(0)"
    @keydown.left.stop.prevent="desktop.zoomMini(-1)" @keydown.down.stop.prevent="desktop.zoomMini(-1)"
    @keydown.right.stop.prevent="desktop.zoomMini(1)" @keydown.up.stop.prevent="desktop.zoomMini(1)"
    @keydown.home.stop.prevent="desktop.resizeMini(mode, size.min)"
    @keydown.end.stop.prevent="desktop.resizeMini(mode, size.max)"
  >
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2 11 11 2M7 11 11 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
    </svg>
  </div>
</template>

<style scoped>
.resize-grip {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  cursor: nwse-resize;
  touch-action: none;
  opacity: .55;
}
.resize-grip svg { pointer-events: none; }
.resize-grip:focus-visible { outline: 2px solid #4198ff; outline-offset: -3px; }
.resize-grip:is(:hover, :focus-visible, :active) { opacity: 1; }
</style>
