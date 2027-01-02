<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from '@/i18n';
import { isDesktopRuntime } from '@/platform/runtime';
import { useDesktopStore } from './desktopState';
import IpodPlayer from '@/components/IpodPlayer.vue';
import { clampIpodWidth, IPOD_WIDTH, ipodDragWidth } from './ipodSize';

const desktop = useDesktopStore();
const { t } = useI18n();
const face = ref<InstanceType<typeof IpodPlayer>>();
const scale = computed(() => desktop.ipodWidth / IPOD_WIDTH.initial);
function syncSize() {
  if (isDesktopRuntime()) desktop.ipodWidth = clampIpodWidth(window.innerWidth);
}

let resize: { id: number; x: number; y: number; width: number; next: number } | null = null;
let resizeFrame = 0;
function startResize(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || resize || face.value?.turning()) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  const width = desktop.ipodWidth;
  resize = { id: e.pointerId, x: e.screenX, y: e.screenY, width, next: width };
}

function dragResize(e: PointerEvent) {
  if (!resize || resize.id !== e.pointerId) return;
  const next = ipodDragWidth(resize.width, e.screenX - resize.x, e.screenY - resize.y);
  if (next === resize.next) return;
  resize.next = next;
  if (!resizeFrame) {
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (resize) desktop.resizeIpod(resize.next, false);
    });
  }
}

function finishResize(e?: PointerEvent) {
  if (!resize || (e && resize.id !== e.pointerId)) return;
  if (e?.type === 'pointerup') dragResize(e);
  cancelAnimationFrame(resizeFrame);
  resizeFrame = 0;
  desktop.resizeIpod(resize.next);
  resize = null;
}

function onBlur() {
  face.value?.cancel();
  finishResize();
}
onMounted(() => {
  document.documentElement.classList.add('is-transparent-window', 'is-ipod');
  syncSize();
  window.addEventListener('resize', syncSize);
  window.addEventListener('blur', onBlur);
});
onUnmounted(() => {
  document.documentElement.classList.remove('is-transparent-window', 'is-ipod');
  window.removeEventListener('resize', syncSize);
  window.removeEventListener('blur', onBlur);
  cancelAnimationFrame(resizeFrame);
});
</script>

<template>
  <div class="ipod-stage">
    <IpodPlayer ref="face" :style="{ transform: 'scale(' + scale + ')' }"
      data-desktop-ipod-player data-tauri-drag-region
      :volume="desktop.volume" @volume="desktop.setVolume" @restore="desktop.setMiniMode(null)">
      <button
        type="button" class="minimize"
        :title="t('desktop.titlebar.minimize')" :aria-label="t('desktop.titlebar.minimize')"
        @keydown.space.stop @keydown.enter.stop
        @click="desktop.runWindowAction('minimize')"
      />

      <div
        class="resize-grip" role="slider" tabindex="0" data-tauri-drag-region="false"
        :title="t('desktop.ipod.resize')" :aria-label="t('desktop.ipod.resize')"
        :aria-valuemin="IPOD_WIDTH.min" :aria-valuemax="IPOD_WIDTH.max"
        :aria-valuenow="desktop.ipodWidth" :aria-valuetext="Math.round(scale * 100) + '%'"
        @pointerdown.prevent="startResize" @pointermove="dragResize" @pointerup="finishResize"
        @pointercancel="finishResize" @lostpointercapture="finishResize"
        @dblclick="desktop.zoomIpod(0)"
        @keydown.left.stop.prevent="desktop.zoomIpod(-1)" @keydown.down.stop.prevent="desktop.zoomIpod(-1)"
        @keydown.right.stop.prevent="desktop.zoomIpod(1)" @keydown.up.stop.prevent="desktop.zoomIpod(1)"
        @keydown.home.stop.prevent="desktop.resizeIpod(IPOD_WIDTH.min)"
        @keydown.end.stop.prevent="desktop.resizeIpod(IPOD_WIDTH.max)"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <path d="M2 11 11 2M7 11 11 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </div>
    </IpodPlayer>
  </div>
</template>

<style scoped>
/* Scale the complete case independently of the main workspace's font zoom. */
:global(html.is-ipod) { zoom: 1 !important; }
.ipod-stage {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
}
.ipod button {
  appearance: none;
  margin: 0;
  border: none;
  padding: 0;
  cursor: pointer;
}
.ipod button:focus-visible, .resize-grip:focus-visible {
  outline: 2px solid #4198ff;
  outline-offset: -3px;
}
.minimize, .resize-grip {
  position: absolute;
  bottom: 2px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
}
.ipod .minimize {
  left: 2px;
  border-radius: 9px;
  background: transparent;
  color: #303238;
}
.graphite .minimize { color: var(--ink); }
.minimize::before {
  content: '';
  /* Match the grip's visible edge insets without moving the hit area. */
  position: relative;
  left: 2px;
  bottom: 1px;
  width: 18px;
  height: 18px;
  background: currentColor;
  -webkit-mask: url('../../design/feather-air/line/Feather-tray.png') center / contain no-repeat;
  mask: url('../../design/feather-air/line/Feather-tray.png') center / contain no-repeat;
  pointer-events: none;
  opacity: .72;
  transition: opacity .14s, transform .14s;
}
.minimize:is(:hover, :focus-visible)::before { opacity: 1; transform: scale(1.1); }
.minimize:active::before { transform: scale(.95); }
.resize-grip {
  right: 2px;
  border-radius: 50%;
  cursor: nwse-resize;
  touch-action: none;
  color: var(--ink);
  opacity: .55;
}
.resize-grip svg { pointer-events: none; filter: drop-shadow(0 1px var(--light)); }
.resize-grip:is(:hover, :focus-visible, :active) { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .minimize::before { transition: none; }
}
</style>
