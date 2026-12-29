<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconArrowBackUp from '@iconify/icons-tabler/arrow-back-up';
import iconVolume from '@iconify/icons-tabler/volume';
import iconVolumeOff from '@iconify/icons-tabler/volume-off';
import { useI18n } from '@/i18n';
import { isDesktopRuntime } from '@/platform/runtime';
import { hexToRgb, hslToHex, rgbToHsl } from '@/services/playback/coverPalette';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { useDesktopStore } from './desktopState';
import DesktopIpodMarquee from './components/DesktopIpodMarquee.vue';
import DesktopIpodSpectrum from './components/DesktopIpodSpectrum.vue';
import DesktopPlayModeButton from './components/DesktopPlayModeButton.vue';
import { clampIpodWidth, IPOD_WIDTH, ipodDragWidth } from './ipodSize';
import { startWheelGesture, type WheelKey } from './ipodWheel';

const player = usePlayerStore();
const desktop = useDesktopStore();
const settings = useSettingsStore();
const { t } = useI18n();
const song = computed(() => player.currentSong);
const progress = computed(() => {
  const duration = player.durationMs || (song.value?.duration || 0) * 1000;
  return duration > 0 ? Math.min(1, Math.max(0, player.currentTimeMs / duration)) : 0;
});
const volume = computed(() => Math.round(desktop.volume * 100));
const failedCover = ref('');
const caseColor = computed(() => {
  const url = song.value?.coverUrl;
  if (settings.isDark || !url || url === failedCover.value || url !== player.paletteCoverUrl) return;
  const { artworkColors, accentLight, hasCoverColor } = player.palette;
  const sample = artworkColors?.[0] ?? accentLight;
  if (hasCoverColor === false || !/^#[0-9a-f]{6}$/i.test(sample)) return;

  // Keep the dominant hue, but limit the metal's brightness range for dark icons.
  const { h, s, l } = rgbToHsl(hexToRgb(sample));
  return hslToHex({ h, s: Math.min(.78, s * 1.15), l: .6 + l * .18 });
});
const showingSpectrum = ref(false);
const screenHint = computed(() => showingSpectrum.value ? t('desktop.ipod.showCover') : t('desktop.ipod.showSpectrum'));
const showingTrack = ref(false);
const showingVolume = ref(false);
const screenHovered = ref(false);
const screenFocused = ref(false);
const trackVisible = computed(() => !showingVolume.value && (screenHovered.value || screenFocused.value || showingTrack.value));
let trackTimer: ReturnType<typeof setTimeout>;
let volumeTimer: ReturnType<typeof setTimeout>;

function toggleScreen() {
  showingSpectrum.value = !showingSpectrum.value;
}

watch(() => song.value?.id, () => {
  failedCover.value = '';
  showingTrack.value = true;
  clearTimeout(trackTimer);
  trackTimer = setTimeout(() => { showingTrack.value = false; }, 1800);
});

function revealVolume() {
  showingVolume.value = true;
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => { showingVolume.value = false; }, 1100);
}
watch(volume, revealVolume);

function changeVolume(steps: number) {
  const next = Math.max(0, Math.min(100, volume.value + steps));
  if (next === volume.value) revealVolume();
  else desktop.setVolume(next / 100);
}

let scrollRemainder = 0;
function onScroll(event: WheelEvent) {
  if (!event.deltaY || event.ctrlKey) return;
  // A mouse notch is five steps. Accumulate fine trackpad motion instead
  // of treating every pixel event as a whole notch.
  const delta = event.deltaMode === 0 ? event.deltaY / 20 : Math.sign(event.deltaY) * 5;
  scrollRemainder -= Math.max(-5, Math.min(5, delta));
  const steps = Math.trunc(scrollRemainder);
  scrollRemainder -= steps;
  if (steps) changeVolume(steps);
}

const keys = [
  { key: 'up', label: 'desktop.ipod.up' },
  { key: 'previous', label: 'desktop.dock.prev' },
  { key: 'next', label: 'desktop.dock.next' },
  { key: 'down', label: 'desktop.ipod.down' },
] as const;
const wheel = ref<HTMLElement>();
const pressed = ref<WheelKey | null>(null);
const turnAngle = ref<number | null>(null);
let gesture: ReturnType<typeof startWheelGesture> | null = null;

function press(key: WheelKey) {
  if (key === 'previous') void player.previous();
  else if (key === 'next') void player.next();
  else changeVolume(key === 'up' ? 5 : -5);
}

function begin(e: PointerEvent, key: WheelKey) {
  if (!e.isPrimary || e.button !== 0 || gesture || !wheel.value) return;
  wheel.value.setPointerCapture(e.pointerId);
  pressed.value = key;
  gesture = startWheelGesture(key, e, wheel.value.getBoundingClientRect(), press, (steps, angle) => {
    pressed.value = null;
    turnAngle.value = angle;
    if (steps) changeVolume(steps);
  });
}

function move(e: PointerEvent) {
  if (gesture?.pointerId === e.pointerId) gesture.move(e);
}

function cancel(e?: PointerEvent) {
  if (e && gesture?.pointerId !== e.pointerId) return;
  gesture?.cancel();
  gesture = null;
  pressed.value = null;
  turnAngle.value = null;
}

function release(e: PointerEvent) {
  if (gesture?.pointerId !== e.pointerId) return;
  gesture.release(e);
  cancel();
}

const scale = computed(() => desktop.ipodWidth / IPOD_WIDTH.initial);
function syncSize() {
  if (isDesktopRuntime()) desktop.ipodWidth = clampIpodWidth(window.innerWidth);
}

let resize: { id: number; x: number; y: number; width: number; next: number } | null = null;
let resizeFrame = 0;
function startResize(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || resize || gesture) return;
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
  cancel();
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
  cancel();
  clearTimeout(trackTimer);
  clearTimeout(volumeTimer);
});
</script>

<template>
  <div class="ipod-stage" @wheel.prevent="onScroll">
    <section
      class="ipod" :class="{ graphite: settings.isDark, tinted: caseColor }"
      :style="{ transform: 'scale(' + scale + ')', '--ipod-metal': caseColor }"
      data-desktop-ipod-player data-tauri-drag-region
      :aria-label="t('desktop.titlebar.ipod')"
    >
      <button
        type="button" class="screen" :class="{ 'showing-spectrum': showingSpectrum }"
        :aria-label="[song?.title, song?.artist, screenHint].filter(Boolean).join(' · ')" :title="screenHint"
        @mouseenter="screenHovered = true" @mouseleave="screenHovered = false"
        @focus="screenFocused = ($event.target as HTMLElement).matches(':focus-visible')" @blur="screenFocused = false"
        @dblclick="toggleScreen"
        @click="$event.detail === 0 && toggleScreen()"
      >
        <span class="display" :class="{ paused: !showingSpectrum && song && !player.isPlaying }">
          <Transition name="cover">
            <DesktopIpodSpectrum v-if="showingSpectrum" />
            <img
              v-else-if="song?.coverUrl && failedCover !== song.coverUrl"
              :key="song.coverUrl" :src="song.coverUrl" :alt="song.title" draggable="false"
              @error="failedCover = ($event.target as HTMLImageElement).getAttribute('src') || ''"
            />
            <span v-else class="sleeve" aria-hidden="true" />
          </Transition>
        </span>
        <span v-if="song && !showingSpectrum" :key="song.id" class="track glass" :class="{ shown: trackVisible }">
          <strong><DesktopIpodMarquee :text="song.title" :active="trackVisible" /></strong>
          <DesktopIpodMarquee v-if="song.artist" :text="song.artist" :active="trackVisible" />
          <span class="meter"><i :style="{ transform: 'scaleX(' + progress + ')' }" /></span>
        </span>
        <Transition name="volume">
          <span v-if="showingVolume" class="volume glass" role="status">
            <Icon :icon="volume ? iconVolume : iconVolumeOff" width="15" />
            <span class="meter"><i :style="{ transform: 'scaleX(' + volume / 100 + ')' }" /></span>
            <span>{{ volume }}%</span>
          </span>
        </Transition>
      </button>

      <div class="ipod-actions">
        <button
          type="button" :title="t('desktop.mini.restore')" :aria-label="t('desktop.mini.restore')"
          @click="desktop.setMiniMode(null)"
        >
          <Icon :icon="iconArrowBackUp" width="18" height="18" />
        </button>
        <!-- Shuffle → sequence → repeat one, opposite to the main dock. -->
        <DesktopPlayModeButton direction="reverse" />
      </div>

      <div
        ref="wheel" class="wheel" role="group" :aria-label="t('desktop.ipod.wheel')"
        :data-pressed="pressed" :class="{ turning: turnAngle !== null }"
        @pointermove="move" @pointerup="release" @pointercancel="cancel" @lostpointercapture="cancel"
      >
        <button
          v-for="{ key, label } in keys" :key="key" :class="['sector', key]"
          type="button" :aria-label="t(label)"
          @pointerdown="begin($event, key)" @click="$event.detail === 0 && press(key)"
        >
          <svg v-if="key === 'up' || key === 'down'" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M3 9h12" />
            <path v-if="key === 'up'" d="M9 3v12" />
          </svg>
          <svg v-else viewBox="0 0 24 18" aria-hidden="true">
            <path d="M2 3 10.5 9 2 15zM11 3 19.5 9 11 15zM20 3h2v12h-2z" />
          </svg>
        </button>
        <span v-if="turnAngle !== null" class="glint" :style="{ transform: 'rotate(' + turnAngle + 'rad)' }" />
        <button type="button" class="center" :aria-label="t('desktop.dock.playPause')" @click="player.togglePlay()">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path v-if="player.isPlaying" d="M4.5 3.5h4v13h-4zm7 0h4v13h-4z" />
            <path v-else d="M5.5 3.2Q5.5 2 6.7 2.7L17 9.2q1.2.8 0 1.6L6.7 17.3q-1.2.7-1.2-.5z" />
          </svg>
        </button>
      </div>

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
    </section>
  </div>
</template>

<style scoped>
@font-face {
  font-family: 'Fusion Pixel';
  src: url('/fonts/fusion-pixel/fusion-pixel-12px-proportional-latin.ttf.woff') format('woff');
  font-display: swap;
}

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
.ipod {
  --case: linear-gradient(116deg, #fffd, #ffffff5c 25%, transparent 63%, #fff5 94%, #fffb);
  --dial: linear-gradient(160deg, #fff 2%, #f6f6f6 45%, #e8e8e8);
  --ink: #75777a;
  --rim: #78797c;
  --light: #fffd;
  --key: linear-gradient(145deg, #ffffffa3, transparent 86%);
  --press: #0002;
  flex: none;
  width: 200px;
  height: 400px;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 42px;
  padding-top: 16px;
  border-radius: 18px;
  background: var(--case) var(--ipod-metal, #bfc1c3);
  transition: background-color .32s;
  box-shadow: inset 0 0 0 1px var(--rim), inset 0 2px 1px var(--light),
    inset 0 -2px 1px #0004, inset 0 0 6px 1px #0003, inset 0 0 0 3px #fff4;
}
@supports (color: color-mix(in srgb, red, blue)) {
  .tinted { --rim: color-mix(in srgb, var(--ipod-metal) 44%, #181a1e); }
}
.tinted .ipod-actions button, .tinted .center { color: #303238; }
.graphite {
  --case: linear-gradient(116deg, #606266, #414347 26%, #232528 68%, #313235 94%, #4e5053);
  --dial: linear-gradient(155deg, #2d2e30, #191a1c 68%, #111214);
  --ink: #d0d0d1;
  --rim: #101113;
  --light: #ffffff52;
  --key: linear-gradient(145deg, #494b4e, #292b2e 85%);
  --press: #0008;
}
.ipod::before {
  content: '';
  position: absolute;
  inset: 2px;
  border-radius: 16px;
  background: repeating-linear-gradient(0deg, #fff1, transparent 1px, #0001 2px, transparent 3px);
  opacity: .24;
  pointer-events: none;
}
.ipod button {
  appearance: none;
  margin: 0;
  border: none;
  padding: 0;
  cursor: pointer;
  color: var(--ink);
}
.ipod button:focus-visible, .resize-grip:focus-visible {
  outline: 2px solid #4198ff;
  outline-offset: -3px;
}
.ipod .screen {
  position: relative;
  width: 174px;
  height: 174px;
  border-radius: 8px;
  background: #0c0c0e;
  box-shadow: 0 1px 1px var(--light), 0 -1px 1px #0009, inset 0 0 0 1px #000;
  overflow: hidden;
  color: white;
  text-align: left;
}
.display, .track {
  font-family: 'Fusion Pixel', system-ui, sans-serif;
  font-weight: 400;
  letter-spacing: normal;
}
.display {
  position: absolute;
  inset: 3px;
  overflow: hidden;
  border-radius: 5px;
  transition: filter .24s;
}
.display.paused { filter: brightness(.76); }
.display > *, .screen::after {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}
.screen:not(.showing-spectrum)::after {
  content: '';
  background: linear-gradient(130deg, #ffffff21, transparent 37%);
  box-shadow: inset 0 1px 4px #0007;
}
.cover-enter-active, .cover-leave-active { transition: opacity .28s; }
.cover-enter-from, .cover-leave-to { opacity: 0; }

/* A small record sleeve for local tracks with missing or unavailable art. */
.sleeve {
  display: grid;
  place-items: center;
  background: linear-gradient(145deg, #fff6de, #d8bda0);
}
.sleeve::after {
  content: '';
  width: 84%;
  height: 84%;
  border-radius: 50%;
  background:
    radial-gradient(circle, #ebd9bc 2%, #ac372a 2.5%, #ff754e 3%, #e75234 20%, #121114 21% 23%, transparent 24%),
    repeating-radial-gradient(circle, #0002, #fff1 1px, #0002 2px),
    repeating-conic-gradient(from 35deg, #101012, #47454a 19deg, #161519 54deg, #0c0c0f 90deg);
  box-shadow: 0 2px 4px #30190766, inset 0 0 0 2px #19191c;
}

.glass {
  position: absolute;
  background: #15151899;
  border: 1px solid #fff3;
  -webkit-backdrop-filter: blur(16px) saturate(155%);
  backdrop-filter: blur(16px) saturate(155%);
  box-shadow: 0 2px 12px #0002;
  pointer-events: none;
  transition: opacity .18s, transform .18s;
}
.track {
  inset: auto 9px 9px;
  padding: 7px 9px 8px;
  border-radius: 9px;
  font-size: 12px;
  line-height: 16px;
  opacity: 0;
  transform: translateY(4px);
}
.track strong { display: block; font-weight: 400; }
.track > span { color: #fffd; }
.track.shown {
  opacity: 1;
  transform: none;
}
.meter {
  display: block;
  border-radius: 3px;
  height: 3px;
  overflow: hidden;
  margin-top: 6px;
  background: #fff4;
}
.meter i {
  display: block;
  height: 100%;
  background: currentColor;
  transform-origin: left;
}
.volume {
  inset: auto 16px 14px;
  display: flex;
  align-items: center;
  gap: 7px;
  border-radius: 16px;
  padding: 7px 10px;
  font-size: 11px;
  font-weight: 600;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
}
.volume .meter { flex: 1; height: 4px; margin: 0; }
.volume-enter-from, .volume-leave-to { opacity: 0; transform: scale(.95); }

/* Leave the metal between the buttons available for dragging the window. */
.ipod-actions {
  position: absolute;
  inset: 199px 18px auto;
  display: flex;
  justify-content: space-between;
  pointer-events: none;
}
.ipod-actions button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 24px;
  border-radius: 12px;
  pointer-events: auto;
  color: #505357;
  background: var(--key) var(--ipod-metal, #bfc1c4);
  box-shadow: 0 0 0 1px var(--rim), 0 1px 2px #0004, inset 0 1px 1px var(--light);
  transition: filter .12s, transform .1s, box-shadow .1s, background-color .32s;
}
.graphite .ipod-actions button { color: var(--ink); }
.ipod-actions button:hover { filter: brightness(1.08); }
.ipod-actions button:active {
  transform: translateY(1px);
  box-shadow: 0 0 0 1px var(--rim), inset 0 1px 3px #0004;
}

.wheel {
  position: relative;
  width: 146px;
  height: 146px;
  border-radius: 50%;
  background: var(--dial);
  touch-action: none;
  overflow: hidden;
  box-shadow: 0 0 0 1px var(--rim), 0 1px 1px var(--light),
    inset 0 1px 2px #0003, inset 0 -1px 2px #0001;
}
.sector {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background: transparent;
  border-radius: 50%;
}
.up { clip-path: polygon(0 0, 100% 0, 50% 50%); }
.down { clip-path: polygon(0 100%, 100% 100%, 50% 50%); }
.previous { clip-path: polygon(0 0, 0 100%, 50% 50%); }
.next { clip-path: polygon(100% 0, 100% 100%, 50% 50%); }
.wheel svg {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 22px;
  height: 18px;
  fill: currentColor;
  pointer-events: none;
  transition: scale .12s;
}
.up svg, .down svg { stroke: currentColor; stroke-width: 2.3; stroke-linecap: round; }
.up svg { bottom: 103px; }
.down svg { top: 103px; }
.previous svg { right: 103px; transform: rotate(180deg); }
.next svg { left: 103px; }
.wheel[data-pressed="up"] { --touch: 50% 0; }
.wheel[data-pressed="down"] { --touch: 50% 100%; }
.wheel[data-pressed="previous"] { --touch: 0 50%; }
.wheel[data-pressed="next"] { --touch: 100% 50%; }
.wheel[data-pressed]::after, .glint {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(circle 58px at var(--touch, 100% 50%), var(--press), transparent);
}
.glint::after {
  content: '';
  position: absolute;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  top: calc(50% - 2.5px);
  right: 4px;
  background: var(--ink);
}
.turning button { cursor: grabbing; }
.sector:active svg { scale: .92; }
.ipod .center {
  position: absolute;
  inset: 44px;
  border-radius: 50%;
  background: var(--key) var(--ipod-metal, #bfc1c4);
  box-shadow: 0 0 0 1px var(--rim), 0 1.5px 2px #0005, inset 0 1px 1px var(--light);
  transition: transform .1s, box-shadow .1s, background-color .32s;
}
.center svg { width: 20px; height: 20px; }
.ipod .center:active {
  transform: translateY(1px) scale(.975);
  box-shadow: 0 0 0 1px var(--rim), inset 0 2px 4px #0003;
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
  .ipod, .ipod *, .ipod .center, .minimize::before { transition: none; }
}
</style>
