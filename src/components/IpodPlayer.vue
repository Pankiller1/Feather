<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconArrowBackUp from '@iconify/icons-tabler/arrow-back-up';
import iconPhoto from '@iconify/icons-tabler/photo';
import iconVolume from '@iconify/icons-tabler/volume';
import iconVolumeOff from '@iconify/icons-tabler/volume-off';
import { useI18n } from '@/i18n';
import { echoSystem } from '@/native/echoSystem';
import { useIpodArtwork } from '@/phone/useIpodArtwork';
import { ipodLayout } from '@/phone/ipodLayout';
import { hexToRgb, hslToHex, rgbToHsl } from '@/services/playback/coverPalette';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import DesktopIpodMarquee from '@/desktop/components/DesktopIpodMarquee.vue';
import DesktopIpodSpectrum from '@/desktop/components/DesktopIpodSpectrum.vue';
import DesktopPlayModeButton from '@/desktop/components/DesktopPlayModeButton.vue';
import { startWheelGesture, type WheelKey } from '@/desktop/ipodWheel';

const player = usePlayerStore();
const props = defineProps<{ mobile?: boolean; coverSize?: number; volume: number; playLabel?: string }>();
const emit = defineEmits<{ volume: [value: number]; restore: []; play: [] }>();
const surface = ref<HTMLElement>();
const placement = ref<Record<string, string>>();
let observer: ResizeObserver | undefined;

function layout(width: number, height: number) {
  if (!width || !height) return;
  cancel();
  const { screen, wheel, actions } = ipodLayout(width, height, props.coverSize);
  const scale = actions.size / 24;
  placement.value = {
    '--screen': 'translate(' + screen.x + 'px,' + screen.y + 'px) scale(' + screen.size / 174 + ')',
    '--wheel': 'translate(' + wheel.x + 'px,' + wheel.y + 'px) scale(' + wheel.size / 146 + ')',
    '--actions': 'translate(' + actions.x + 'px,' + actions.y + 'px) scale(' + scale + ')',
    '--span': actions.span / scale + 'px',
    '--hit-pad': Math.max(0, (48 - actions.size) / (2 * scale)) + 'px',
    '--track-size': Math.min(14, 17 * 174 / screen.size) + 'px',
  };
}
watch(() => props.coverSize, () => {
  if (props.mobile && surface.value) layout(surface.value.clientWidth, surface.value.clientHeight);
});
onMounted(() => {
  if (!props.mobile || !surface.value) return;
  showTrack(true);
  layout(surface.value.clientWidth, surface.value.clientHeight);
  observer = new ResizeObserver(([entry]) => layout(entry.contentRect.width, entry.contentRect.height));
  observer.observe(surface.value);
  window.addEventListener('blur', resetTouch);
});
function resetTouch() { cancel(); }

const settings = useSettingsStore();
const { t } = useI18n();
const song = computed(() => player.currentSong);
const progress = computed(() => {
  const duration = player.durationMs || (song.value?.duration || 0) * 1000;
  return duration > 0 ? Math.min(1, Math.max(0, player.currentTimeMs / duration)) : 0;
});
const volume = computed(() => Math.round(props.volume * 100));
const failedCover = ref('');
const paletteMetal = computed(() => {
  const url = song.value?.coverUrl;
  if (!url || url === failedCover.value || url !== player.paletteCoverUrl) return;
  const { artworkColors, accentLight, hasCoverColor } = player.palette;
  const sample = artworkColors?.[0] ?? accentLight;
  if (hasCoverColor === false || !/^#[0-9a-f]{6}$/i.test(sample)) return;

  // Keep the dominant hue, but limit the metal's brightness range for dark icons.
  const { h, s, l } = rgbToHsl(hexToRgb(sample));
  return hslToHex({ h, s: Math.min(.78, s * 1.15), l: .6 + l * .18 });
});
const artwork = props.mobile ? useIpodArtwork(
  () => song.value?.coverUrl || '',
  () => player.isResolving,
  () => player.paletteCoverUrl,
  () => paletteMetal.value,
) : undefined;
const caseColor = computed(() => settings.isDark ? undefined : artwork ? artwork.color.value : paletteMetal.value);
const showingSpectrum = ref(false);
const screenHint = computed(() => {
  if (props.mobile) return showingSpectrum.value ? '频谱' : trackVisible.value ? '隐藏歌曲信息' : '显示歌曲信息';
  return t(showingSpectrum.value ? 'desktop.ipod.showCover' : 'desktop.ipod.showSpectrum');
});
const showingTrack = ref(!!props.mobile);
const showingVolume = ref(false);
const screenHovered = ref(false);
const screenFocused = ref(false);
const trackVisible = computed(() => !showingVolume.value && (showingTrack.value || (!props.mobile && (screenHovered.value || screenFocused.value))));
let trackTimer: ReturnType<typeof setTimeout>;
let volumeTimer: ReturnType<typeof setTimeout>;

function showTrack(visible: boolean) {
  clearTimeout(trackTimer);
  showingTrack.value = visible;
  if (visible) trackTimer = setTimeout(() => { showingTrack.value = false; }, props.mobile ? 3000 : 1800);
}

function tapScreen(e: MouseEvent) {
  if (!props.mobile) {
    if (!e.detail) toggleScreen();
    return;
  }
  if (showingSpectrum.value) return;
  showTrack(!trackVisible.value);
  showingVolume.value = false;
}

function toggleScreen() {
  showingSpectrum.value = !showingSpectrum.value;
  if (props.mobile) {
    echoSystem.haptic('selection');
    showTrack(!showingSpectrum.value);
  }
}

watch(() => song.value?.id, () => {
  cancel();
  failedCover.value = '';
  showTrack(!props.mobile || !showingSpectrum.value);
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
  else emit('volume', next / 100);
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

function play() {
  if (!props.mobile) return player.togglePlay();
  echoSystem.haptic('selection');
  emit('play');
}

function press(key: WheelKey) {
  if (props.mobile) echoSystem.haptic('selection');
  if (key === 'previous') void player.previous();
  else if (key === 'next') void player.next();
  else changeVolume(key === 'up' ? 5 : -5);
}

function begin(e: PointerEvent, key: WheelKey) {
  if (!e.isPrimary || e.button !== 0 || gesture || !wheel.value) return;
  wheel.value.setPointerCapture(e.pointerId);
  pressed.value = key;
  let ticks = 0;
  gesture = startWheelGesture(key, e, wheel.value.getBoundingClientRect(), press, (steps, angle) => {
    pressed.value = null;
    turnAngle.value = angle;
    if (steps) changeVolume(steps);
    ticks += steps;
    if (props.mobile && Math.abs(ticks) >= 5) {
      echoSystem.haptic('selection');
      ticks %= 5;
    }
  }, props.mobile ? () => {
    const direction = key === 'previous' ? -1 : 1;
    if (player.durationMs > 0) {
      void player.seek(Math.max(0, Math.min(player.durationMs, player.currentTimeMs + direction * 5000)));
    }
  } : undefined);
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

defineExpose({ cancel, turning: () => !!gesture });
onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener('blur', resetTouch);
  resetTouch();
  clearTimeout(trackTimer);
  clearTimeout(volumeTimer);
});
</script>

<template>
  <section class="ipod" :class="{ graphite: settings.isDark, tinted: caseColor, mobile }"
    :style="{ '--ipod-metal': caseColor }" @wheel.prevent="onScroll"
    :aria-label="t('desktop.titlebar.ipod')">
    <div ref="surface" class="surface" :style="placement">
      <button
        type="button" class="screen" :data-player-cover="mobile ? '' : undefined" :class="{ 'showing-spectrum': showingSpectrum }"
        :aria-label="[song?.title, song?.artist, screenHint].filter(Boolean).join(' · ')" :title="screenHint"
        @mouseenter="screenHovered = true" @mouseleave="screenHovered = false"
        @focus="screenFocused = !mobile && ($event.target as HTMLElement).matches(':focus-visible')" @blur="screenFocused = false"
        :disabled="mobile && showingSpectrum"
        @dblclick="!mobile && toggleScreen()"
        @click="tapScreen"
      >
        <span class="display" :class="{ paused: !showingSpectrum && song && !player.isPlaying && !(mobile && (player.isResolving || player.isBuffering)) }">
          <template v-if="artwork">
            <template v-for="url in artwork.layers.value" :key="url">
              <img v-if="url" :src="url" :class="{ pending: url === artwork.pending.value, current: url === artwork.visible.value }"
                alt="" draggable="false" @load="artwork.loaded($event.target as HTMLImageElement)"
                @error="artwork.failed($event.target as HTMLImageElement)" />
              <span v-else class="sleeve" aria-hidden="true" />
            </template>
            <Transition name="cover">
              <DesktopIpodSpectrum v-if="showingSpectrum" />
            </Transition>
          </template>
          <Transition v-else name="cover">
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
        <button v-if="!mobile"
          type="button" :title="t('desktop.mini.restore')" :aria-label="t('desktop.mini.restore')"
          @click="emit('restore')"
        >
          <Icon :icon="iconArrowBackUp" width="18" height="18" />
        </button>
        <button v-else type="button" :aria-label="showingSpectrum ? '显示封面' : '显示频谱'"
          @click="toggleScreen">
          <Icon v-if="showingSpectrum" :icon="iconPhoto" width="16" height="16" />
          <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
            <path d="M3 10v4m4.5-8v12M12 3v18m4.5-13v8M21 9v6" />
          </svg>
        </button>
        <!-- Shuffle → sequence → repeat one, opposite to the main dock. -->
        <DesktopPlayModeButton direction="reverse" />
      </div>

      <div
        ref="wheel" class="wheel" @contextmenu.prevent role="group" :aria-label="t('desktop.ipod.wheel')"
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
        <button type="button" class="center" :aria-label="playLabel || t('desktop.dock.playPause')" @click="play">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path v-if="player.isPlaying" d="M4.5 3.5h4v13h-4zm7 0h4v13h-4z" />
            <path v-else d="M5.5 3.2Q5.5 2 6.7 2.7L17 9.2q1.2.8 0 1.6L6.7 17.3q-1.2.7-1.2-.5z" />
          </svg>
        </button>
      </div>

    </div>
    <slot />
  </section>
</template>

<style scoped>
@font-face {
  font-family: 'Fusion Pixel';
  src: url('/fonts/fusion-pixel/fusion-pixel-12px-proportional-latin.ttf.woff') format('woff');
  font-display: swap;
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
.ipod:not(.mobile) button:focus-visible {
  outline: 2px solid #4198ff;
  outline-offset: -3px;
}
.ipod.mobile button {
  outline: none;
  -webkit-tap-highlight-color: transparent;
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
.ipod:not(.mobile) .ipod-actions button:hover { filter: brightness(1.08); }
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

.surface { display: contents; }
.ipod.mobile {
  /* Broad reflections across the brushed finish, with softer fill at the lower right. */
  --case: linear-gradient(116deg, #ffffffc2, #ffffff52 27%, transparent 64%, #ffffff66);
  position: absolute;
  inset: 0;
  width: auto;
  height: auto;
  padding: 0;
  border-radius: 0;
  box-shadow: none;
  touch-action: none;
  user-select: none;
}
.ipod.mobile.graphite {
  --case: linear-gradient(116deg, #606266, #414347 27%, #232528 64%, #414347);
}
.mobile::before { inset: 0; border-radius: 0; }
.mobile .surface {
  display: block;
  position: absolute;
  inset: var(--safe-top, 0px) var(--safe-right, 0px) var(--safe-bottom, 0px) var(--safe-left, 0px);
}
.mobile .screen, .mobile .wheel, .mobile .ipod-actions {
  position: absolute;
  inset: 0 auto auto 0;
  transform-origin: 0 0;
}
/* The 3px bezel follows the same curve as the song page artwork. */
.mobile .screen {
  transform: var(--screen) translate(-50%, -50%);
  border-radius: calc(6.5% + 2.61px);
}
.mobile .display { border-radius: 6.5%; }
.mobile .display > img.current { transition: opacity .28s; }
.mobile .display > img.pending { opacity: 0; }
.mobile .display > .sleeve { animation: sleeve-in .28s; }
@keyframes sleeve-in { from { opacity: 0; } }
.mobile .screen:disabled { opacity: 1; cursor: default; }
.mobile .track { font-size: var(--track-size); line-height: 1.35; transition-duration: .25s; }
.mobile .ipod-actions button { position: relative; }
.mobile .ipod-actions button::before {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--hit-pad)) 0;
}
.mobile .wheel { transform: var(--wheel) translate(-50%, -50%); }
.mobile .ipod-actions { width: var(--span); transform: var(--actions) translate(-50%, -50%); }
.mobile .ipod-actions button, .mobile .center { transition: background-color .32s, transform .1s; }
@media (prefers-reduced-motion: reduce) {
  .ipod, .ipod *, .ipod .center { transition: none; }
}
</style>
