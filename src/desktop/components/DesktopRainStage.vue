<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { prepareStageCues } from '@/utils/stageCues';
import { computeWordLuminanceAlpha } from '@/utils/lyricClock';
import { createRainField, type RainField } from '../rain/water';
import { RAIN_FONT, rainLineAt, type RainText } from '../rain/lettering';
import { createGlass } from '../rain/glass';
import { simpleGlass } from '../rain/simpleGlass';
import cityUrl from '../rain/city.jpg';

const props = defineProps<{ positionMs: number; motion: boolean }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const cues = computed(() => prepareStageCues(
  player.lyrics.lines, player.currentSong?.title, player.currentSong?.artist,
));
const frame = computed(() => rainLineAt(cues.value, props.positionMs, props.motion,
  ready.value && settings.rainLyricStyle === 'scatter'));
const line = computed(() => frame.value?.line);
const previous = computed(() => frame.value?.previous);
const text = computed<RainText | null>(() => line.value ? {
  line: line.value,
  previous: previous.value,
  fontSize: settings.lyricFontSize,
  translation: settings.showTranslation,
  romanization: settings.showRomanization,
  karaoke: props.motion && settings.lyricRenderMode === 'karaoke',
} : null);
const intensity = computed(() => settings.rainIntensity);
const tint = computed(() => player.palette.hasCoverColor === false || !/^#[0-9a-f]{6}$/i.test(player.palette.accentDark)
  ? '#6098ae' : player.palette.accentDark);

const image = ref<HTMLImageElement>();
const canvas = ref<HTMLCanvasElement>();
const ready = ref(false);
const simple = ref(false);
let fontsReady = false;
const canvasLyrics = computed(() => ready.value || (simple.value && settings.rainLyricStyle === 'scatter'));
let glass: ReturnType<typeof createGlass> | undefined;
let drawSimple: ReturnType<typeof simpleGlass> | undefined;
let field: RainField | undefined;
let observer: ResizeObserver | undefined;
let lastTime = -Infinity;

function paint() {
  if (!field) return;
  const dt = props.positionMs - lastTime;
  // Pauses freeze the pane. Scrubbing and lyric offsets must not fast-forward the water.
  if (props.motion && player.isPlaying && !player.isBuffering && dt > 0 && dt < 250) {
    field.step(Math.min(.06, dt / 1000));
  }
  lastTime = props.positionMs;
  // Don't cache a mask measured with fallback fonts while the local faces load.
  const lettering = fontsReady ? text.value : null;
  if (glass) {
    glass.draw(lettering, lastTime, lettering ? frame.value : null, tint.value, settings.rainLyricStyle);
    ready.value = true;
  } else if (drawSimple) {
    const scatter = settings.rainLyricStyle === 'scatter';
    drawSimple(field, scatter ? lettering : null, lastTime, frame.value?.opacity ?? 0, scatter);
    simple.value = true;
  }
}

function resize() {
  const el = canvas.value;
  if (!el || (!glass && !drawSimple) || !el.clientWidth || !el.clientHeight) return;
  const { clientWidth: w, clientHeight: h } = el;
  const scale = Math.min(window.devicePixelRatio || 1, Math.sqrt(2_600_000 / (w * h)), 4096 / Math.max(w, h));
  if (field) field.resize(w / h);
  else field = createRainField(w / h, intensity.value);
  if (glass) glass.resize(Math.round(w * scale), Math.round(h * scale), field);
  else {
    el.width = Math.round(w * scale);
    el.height = Math.round(h * scale);
  }
  paint();
}

function release() {
  ready.value = false;
  simple.value = false;
  glass?.dispose();
  glass = undefined;
  drawSimple = undefined;
  field = undefined;
}

function start() {
  if (glass || drawSimple || !canvas.value || !image.value?.naturalWidth) return;
  try {
    const gl = canvas.value.getContext('webgl2', { antialias: false, alpha: false, depth: false });
    if (!gl) {
      const ctx = canvas.value.getContext('2d');
      if (ctx) drawSimple = simpleGlass(ctx, image.value);
    } else if (!gl.isContextLost()) glass = createGlass(gl, image.value);
    resize();
  } catch (error) {
    release();
    console.warn('Rain glass unavailable', error);
  }
}

onMounted(() => {
  void Promise.allSettled([
    document.fonts.load('400 48px "Jason Handwriting 1"', '雨'),
    document.fonts.load('400 48px "Nothing You Could Do"', 'Rain'),
  ]).then(() => {
    fontsReady = true;
    paint();
  });
  observer = new ResizeObserver(resize);
  observer.observe(canvas.value!);
  start();
});
onUnmounted(() => {
  observer?.disconnect();
  release();
});
watch(() => settings.rainLyricStyle, paint);
watch(intensity, intensity => {
  field?.setIntensity(intensity);
  paint();
});
watch([text, tint, () => props.motion, () => props.positionMs], ([cue, color, motion, ms], [prev, prevColor, moving]) => {
  if (prev !== cue || color !== prevColor || motion !== moving ||
      (motion && (ms < lastTime || ms - lastTime >= 30 || !player.isPlaying))) paint();
});
</script>

<template>
  <div class="rain" data-stage-rain-view :style="{ '--tint': tint }">
    <img ref="image" :src="cityUrl" alt="" draggable="false" @load="start" />
    <canvas
      ref="canvas"
      aria-hidden="true"
      :class="{ ready: ready || simple }"
      @webglcontextlost.prevent="release"
      @webglcontextrestored="start"
    />
    <!-- Accessible lyrics also serve as a readable fallback in WebViews without WebGL. -->
    <div
      v-if="text"
      data-stage-rain-lyric
      :class="canvasLyrics ? 'sr-only' : 'fallback'"
      :style="canvasLyrics ? undefined : {
        opacity: frame?.opacity,
        '--scale': frame?.scale,
        '--size': { standard: 1, large: 1.1, xlarge: 1.2 }[text.fontSize],
      }"
    >
      <div>
        <template v-if="!canvasLyrics && text.karaoke && text.line.words.length">
          <span
            v-for="(word, i) in text.line.words"
            :key="i"
            :style="{ opacity: computeWordLuminanceAlpha(word, positionMs) }"
          >{{ word.text }}</span>
        </template>
        <template v-else>{{ text.line.text }}</template>
      </div>
      <div v-if="text.romanization && text.line.romanization" class="caption">{{ text.line.romanization }}</div>
      <div v-if="text.translation && text.line.translation" class="caption">{{ text.line.translation }}</div>
    </div>
  </div>
</template>

<style scoped>
@font-face {
  font-family: "Jason Handwriting 1";
  src: url('/fonts/rain/JasonHandwriting1.ttf') format('truetype');
  font-display: swap;
}
@font-face {
  font-family: "Nothing You Could Do";
  src: url('/fonts/rain/NothingYouCouldDo.ttf') format('truetype');
  font-display: swap;
}
.rain {
  position: absolute;
  inset: -64px 0 0;
  overflow: hidden;
  pointer-events: none;
  background: linear-gradient(#071221ba, #041324e6), var(--tint);
}
img, canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
img { object-fit: cover; opacity: .68; filter: blur(5px); }
canvas { opacity: 0; }
canvas.ready { opacity: 1; }
.fallback {
  font-family: v-bind(RAIN_FONT);
  font-weight: 400;
  position: absolute;
  top: 47.5%;
  left: 10%;
  width: 80%;
  transform: translateY(-50%) scale(var(--scale));
  filter: blur(calc((1 - var(--scale)) * 3px));
  text-align: center;
  font-size: calc(min(4.4vw, 7.4vh) * var(--size));
  text-wrap: balance;
  overflow-wrap: anywhere;
  text-shadow: 0 2px 12px #071421;
}
.caption { font-size: .46em; font-weight: 300; margin-top: .45em; opacity: .84; }
</style>
