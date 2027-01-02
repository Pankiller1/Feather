<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconPause from '@iconify/icons-tabler/player-pause-filled';
import iconPrevious from '@iconify/icons-tabler/player-track-prev-filled';
import iconNext from '@iconify/icons-tabler/player-track-next-filled';
import { MINI_SIZE } from './miniSize';
import MiniResizeGrip from './components/MiniResizeGrip.vue';
import FeatherCloseButton from './components/FeatherCloseButton.vue';
import DesktopPlayModeButton from './components/DesktopPlayModeButton.vue';
import iconMusic from '@iconify/icons-tabler/music';
import iconPin from '@iconify/icons-tabler/pin';
import iconPinFilled from '@iconify/icons-tabler/pin-filled';
import iconVolume from '@iconify/icons-tabler/volume';
import iconVolumeOff from '@iconify/icons-tabler/volume-off';
import iconRestore from '@iconify/icons-tabler/picture-in-picture-off';
import { useI18n } from '@/i18n';
import { isDesktopRuntime } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import { usePlayerStore } from '@/stores/player';
import { computeWordSweepPosPercent, findActiveLyricIndex } from '@/utils/lyricClock';
import { useDesktopStore } from './desktopState';

const player = usePlayerStore();
const desktop = useDesktopStore();
const { t } = useI18n();
const scale = computed(() => desktop.miniWidths.compact / MINI_SIZE.compact.initial);
const song = computed(() => player.currentSong);
const duration = computed(() => player.durationMs || (song.value?.duration || 0) * 1000);
const time = ref(player.currentTimeMs);
const pinned = ref(true);
const pinBusy = ref(false);
const volumePercent = computed(() => Math.round(desktop.volume * 100) + '%');
const showVolume = ref(false);
let volumeTimer: ReturnType<typeof setTimeout> | undefined;
watch(volumePercent, () => {
  showVolume.value = true;
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => { showVolume.value = false; }, 1000);
});
const coverFailed = ref(false);
watch(() => song.value?.coverUrl, () => { coverFailed.value = false; });

let frame = 0;
function syncTime() {
  time.value = Math.max(0, player.getInterpolatedTimeMs());
  frame = player.isPlaying && !player.isBuffering ? requestAnimationFrame(syncTime) : 0;
}
onMounted(() => {
  document.documentElement.classList.add('is-transparent-window', 'is-lyric-card');
  watch(() => [player.isPlaying, player.isBuffering, player.currentTimeMs], () => {
    if (frame) cancelAnimationFrame(frame);
    syncTime();
  }, { immediate: true });
});
onUnmounted(() => {
  clearTimeout(volumeTimer);
  document.documentElement.classList.remove('is-transparent-window', 'is-lyric-card');
  if (frame) cancelAnimationFrame(frame);
});

const lines = computed(() => player.lyrics.lines.filter(line => line.text.trim()));
const index = computed(() => Math.max(0, findActiveLyricIndex(lines.value, time.value)));
const active = computed(() => lines.value[index.value]);
const rows = computed(() => {
  const start = Math.max(0, index.value - 1);
  return lines.value.slice(start, index.value + 3).map((line, i) => ({
    line, key: start + i, offset: start + i - index.value,
  }));
});
const words = computed(() => {
  const line = active.value;
  if (!line?.words?.length || line.words.map(w => w.text).join('').trim() !== line.text.trim()) return [];
  return line.words;
});

// Measure only when the active text changes. Keep the first and last beats stationary.
const overflow = ref(0);
const currentRows = ref<HTMLElement[]>([]);
function measureLine() {
  const el = currentRows.value[0];
  overflow.value = el ? Math.max(0, el.scrollWidth - el.clientWidth) : 0;
}
watch(active, measureLine, { flush: 'post' });
onMounted(measureLine);
const shift = computed(() => {
  const line = active.value;
  if (!line || !overflow.value) return 0;
  const end = lines.value[index.value + 1]?.startMs ?? (line.endMs || duration.value);
  const fraction = (time.value - line.startMs) / Math.max(1, end - line.startMs);
  return -overflow.value * Math.min(1, Math.max(0, (fraction - 0.1) / 0.8));
});
function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
async function togglePin() {
  if (pinBusy.value) return;
  pinBusy.value = true;
  try {
    pinned.value = isDesktopRuntime()
      ? await tauriSystemBridge.setMiniAlwaysOnTop(!pinned.value).catch(() => pinned.value)
      : !pinned.value;
  } finally {
    pinBusy.value = false;
  }
}
let wheelRemainder = 0;
let lastWheel = -Infinity;
function onWheelVolume(event: WheelEvent) {
  if (drag || event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  if (event.timeStamp - lastWheel > 200 || wheelRemainder * event.deltaY < 0) wheelRemainder = 0;
  lastWheel = event.timeStamp;
  // Accumulate small trackpad deltas; one 100px mouse wheel tick changes volume by 5%.
  const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 100 : 1;
  wheelRemainder += event.deltaY * unit;
  const steps = Math.trunc(wheelRemainder / 20);
  wheelRemainder %= 20;
  if (steps) desktop.adjustVolume(-Math.sign(steps) * Math.min(5, Math.abs(steps)) / 100);
}

const dragging = ref(false);
let drag: { id: number; y: number; volume: number } | undefined;
let suppressClick = false;
function startVolumeDrag(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || drag) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, y: event.screenY, volume: desktop.volume };
  suppressClick = false;
}
function moveVolumeDrag(event: PointerEvent) {
  if (drag?.id !== event.pointerId) return;
  const dy = drag.y - event.screenY;
  if (!dragging.value && Math.abs(dy) < 4) return;
  dragging.value = true;
  suppressClick = true;
  const percent = Math.max(0, Math.min(100, Math.round(drag.volume * 100 + dy / 2)));
  if (percent !== Math.round(desktop.volume * 100)) desktop.setVolume(percent / 100);
}
function endVolumeDrag(event: PointerEvent) {
  if (drag?.id !== event.pointerId) return;
  drag = undefined;
  dragging.value = false;
}
function clickVolume(event: MouseEvent) {
  if (!suppressClick || event.detail === 0) desktop.toggleMute();
  suppressClick = false;
}
</script>

<template>
  <section
    class="card" data-desktop-mini-player data-tauri-drag-region
    :style="{ transform: 'scale(' + scale + ')', '--hue': player.palette.fluidColors[0], '--glow': player.palette.fluidColors[2], '--ink': player.palette.accentDark }"
  >
    <div class="sleeve">
      <img v-if="song?.coverUrl && !coverFailed" :src="song.coverUrl" alt="" @error="coverFailed = true" />
      <Icon v-else :icon="iconMusic" class="note" />
      <div v-if="active" class="credit">
        <strong>{{ song?.title || t('app.fullName') }}</strong>
        <span>{{ song?.artist || t('app.slogan') }}</span>
      </div>
    </div>
    <div class="window-actions">
      <button :title="t('desktop.mini.pin')" :aria-label="t('desktop.mini.pin')" :aria-pressed="pinned" @click="togglePin">
        <Icon :icon="pinned ? iconPinFilled : iconPin" />
      </button>
      <button :title="t('desktop.mini.restore')" :aria-label="t('desktop.mini.restore')" @click="desktop.setMiniMode(null)">
        <Icon :icon="iconRestore" />
      </button>
      <FeatherCloseButton class="close-window" />
    </div>
    <div class="panel">
      <div v-if="active" class="lyrics">
        <div
          v-for="{ line, key, offset } in rows" :key="key" class="row" :data-offset="offset"
        >
          <div v-if="offset === 0" ref="currentRows" data-mini-live-lyric class="current">
            <div :style="{ transform: 'translateX(' + shift + 'px)' }">
              <template v-if="words.length">
                <span v-for="(word, i) in words" :key="i" class="word"
                  :style="{ backgroundPositionX: computeWordSweepPosPercent(word, time) + '%' }"
                >{{ word.text }}</span>
              </template>
              <template v-else>{{ line.text }}</template>
            </div>
          </div>
          <template v-else>{{ line.text }}</template>
        </div>
      </div>
      <div v-else class="fallback">
        <strong>{{ song?.title || t('app.fullName') }}</strong>
        <span>{{ song?.artist || t('app.slogan') }}</span>
      </div>
      <div class="controls">
        <button type="button" :disabled="!player.queue.length" :title="t('desktop.dock.prev')"
          :aria-label="t('desktop.dock.prev')" @click="player.previous()">
          <Icon :icon="iconPrevious" />
        </button>
        <button type="button" class="play" :disabled="!song" :title="t('desktop.dock.playPause')"
          :aria-label="t('desktop.dock.playPause')" @click="player.togglePlay()">
          <Icon :icon="player.isPlaying ? iconPause : iconPlay" />
        </button>
        <button type="button" :disabled="!player.queue.length" :title="t('desktop.dock.next')"
          :aria-label="t('desktop.dock.next')" @click="player.next()">
          <Icon :icon="iconNext" />
        </button>
        <span class="time">{{ clock(time) }} <i>/ {{ clock(duration) }}</i></span>
        <DesktopPlayModeButton class="play-mode" />
        <button type="button" class="volume" data-mini-volume-hud
          :aria-label="t('desktop.dock.volume') + ' ' + volumePercent" :title="t('desktop.mini.volumeHint')"
          :aria-pressed="desktop.muted" @click="clickVolume"
          @wheel.prevent="onWheelVolume"
          @pointerdown="startVolumeDrag" @pointermove="moveVolumeDrag"
          @pointerup="endVolumeDrag" @pointercancel="endVolumeDrag" @lostpointercapture="endVolumeDrag"
          @keydown.up.stop.prevent="desktop.adjustVolume(0.05)"
          @keydown.down.stop.prevent="desktop.adjustVolume(-0.05)">
          <span aria-hidden="true" :class="{ visible: showVolume || dragging }">{{ volumePercent }}</span>
          <Icon :icon="desktop.muted ? iconVolumeOff : iconVolume" />
        </button>
      </div>
    </div>
    <MiniResizeGrip mode="compact" :label="t('desktop.mini.resize')" />
    <div class="progress" aria-hidden="true">
      <div :style="{ transform: 'scaleX(' + (duration > 0 ? Math.min(1, time / duration) : 0) + ')' }" />
    </div>
  </section>
</template>

<style scoped>
:global(html.is-lyric-card) { zoom: 1 !important; overflow: hidden; }
.card {
  --highlight: color-mix(in srgb, var(--ink) 28%, white);
  position: relative;
  display: flex;
  width: 510px;
  height: 180px;
  transform-origin: top left;
  overflow: hidden;
  border-radius: 17px;
  color: #fff;
  background:
    linear-gradient(165deg, #14141980, #15151ad9),
    radial-gradient(ellipse at 92% 22%, var(--hue), transparent 58%),
    radial-gradient(ellipse at 32% 75%, var(--glow), transparent 66%), #38383d;
  user-select: none;
}
.card::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  border: 1px solid #ffffff26;
  pointer-events: none;
}
.sleeve, .panel, .progress { pointer-events: none; }
.sleeve { position: relative; height: 100%; aspect-ratio: 1; flex: none; display: grid; place-items: center; overflow: hidden; }
.sleeve img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.note { font-size: 42px; opacity: .35; }
.credit {
  position: absolute;
  inset: auto 0 0;
  padding: 42px 14px 14px;
  background: linear-gradient(transparent, #09090be0);
  text-shadow: 0 1px 4px #0006;
  font-size: 14px;
}
strong, .credit span, .fallback span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.credit span, .fallback span { margin-top: 2px; font-size: 12px; opacity: .78; }
.panel { flex: 1; min-width: 0; padding: 0 17px 0 20px; display: flex; flex-direction: column; }
.lyrics, .fallback { position: relative; flex: 1; }
.lyrics { overflow: hidden; mask-image: linear-gradient(transparent 2%, black 18%, black 76%, transparent 98%); }
.row {
  position: absolute;
  width: 100%;
  top: 50%;
  margin-top: -12px;
  font-size: 18px;
  line-height: 24px;
  font-weight: 600;
  white-space: pre;
  overflow: hidden;
  text-overflow: ellipsis;
  transform-origin: left center;
  transition: transform .32s cubic-bezier(.2,.75,.2,1), opacity .3s;
}
.row[data-offset="-1"], .row[data-offset="1"], .row[data-offset="2"] {
  width: 135%;
  opacity: .56;
  transform: translateY(var(--y)) scale(.74,.7);
}
.row[data-offset="-1"] { --y: -27px; width: calc(135% - 120px); }
.row[data-offset="1"] { --y: 27px; }
.row[data-offset="2"] { --y: 48px; opacity: .28; }
.current { color: var(--highlight); overflow: hidden; }
.word {
  display: inline-block;
  background: linear-gradient(90deg, var(--highlight) 45%, #ffffffa8 55%) 0 0 / 220% 100%;
  background-clip: text;
  color: transparent;
}
.fallback { display: flex; flex-direction: column; justify-content: center; font-size: 19px; }
.controls { display: flex; align-items: center; gap: 10px; height: 48px; border-top: 1px solid #ffffff20; }
.time { margin-left: 6px; font-size: 11px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.time i { font-style: normal; opacity: .58; }
.play-mode { margin-left: auto; }
.volume { position: relative; margin-right: 3px; touch-action: none; }
.volume:active { cursor: ns-resize; }
.volume span {
  position: absolute;
  bottom: 100%;
  padding: 2px 5px;
  border-radius: 6px;
  background: #17171dec;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0;
  pointer-events: none;
}
.volume span.visible { opacity: 1; }
button {
  pointer-events: auto;
  cursor: pointer;
  display: grid;
  place-items: center;
  width: 26px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #ffffffcf;
  font-size: 16px;
}
.window-actions {
  position: absolute;
  top: 6px;
  right: 9px;
  display: flex;
  align-items: center;
  gap: 2px;
  pointer-events: none;
}
.close-window {
  width: 30px;
  height: 30px;
  border-radius: 0;
  color: white;
}
.card .resize-grip {
  width: 18px;
  height: 20px;
  right: 0;
  bottom: 1px;
}
.card .resize-grip :deep(svg) { width: 11px; height: 11px; }
.play { width: 32px; height: 32px; background: #ffffff21; color: white; }
.play:enabled:hover { background: #ffffff36; }
button:disabled { opacity: .38; cursor: default; }
button:enabled:not(.close-window, .play):hover, button:not(.close-window):focus-visible { background: #ffffff20; color: white; }
button svg { pointer-events: none; }
.progress { position: absolute; inset: auto 0 0; height: 2px; background: #ffffff24; }
.progress div { height: 100%; transform-origin: left; background: var(--highlight); }
@media (prefers-reduced-motion: reduce) { .row { transition: none; } }
</style>
