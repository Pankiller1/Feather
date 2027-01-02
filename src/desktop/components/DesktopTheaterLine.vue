<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import type { CoverPalette } from '@/types/music';
import { SOLO_LYRIC_LEAD_MS, type SoloLyricState } from '@/utils/soloLyrics';
import { resolveLyricFontStack, resolveLyricHighlightRgb } from '@/utils/lyricCanvasEngine';
import { getTheaterPigment, getTheaterPlacement } from '@/utils/theaterStage';
import { paintTheaterGraffiti } from '@/utils/theaterInk';

const props = defineProps<{
  line: SoloLyricState;
  songKey: string;
  palette: CoverPalette;
  positionMs: number;
  motion: boolean;
}>();
const settings = useSettingsStore();
const graffiti = ref<HTMLCanvasElement | null>(null);
const placement = computed(() => getTheaterPlacement(props.songKey, props.line.lineIndex, props.line.text));
const pigment = computed(() => getTheaterPigment(props.palette, props.line.lineIndex));

watch([graffiti, () => placement.value.seed, pigment], ([canvas, seed, color]) => {
  const ctx = canvas?.getContext('2d');
  if (ctx) paintTheaterGraffiti(ctx, seed, color);
});

// Only the paint sweeps towards the open side of the stage. Its soft edge
// follows the playback clock, so pausing or seeking never restarts the spray.
const sprayStyle = computed(() => {
  if (!props.motion) return;
  // Let the text appear first, then shorten both the delay and sweep for quick lines.
  const delay = Math.min(270, props.line.durationMs * 0.2);
  const elapsed = Math.max(0, props.positionMs + SOLO_LYRIC_LEAD_MS - props.line.startMs - delay);
  const duration = Math.min(780, props.line.durationMs * 0.6);
  if (elapsed >= duration) return;
  const angle = placement.value.xPct < 50 ? 104 : 256;
  const edge = 124 * (1 - (1 - elapsed / duration) ** 1.25);
  const mask = `linear-gradient(${angle}deg, #000 ${edge - 24}%, transparent ${edge}%)`;
  return { maskImage: mask, WebkitMaskImage: mask };
});

const font = computed(() => settings.lyricFontFamily === 'system'
  ? '"Feather Caveat", "Feather Ma Shan Zheng", "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", "Source Han Serif SC", serif'
  : resolveLyricFontStack(settings.lyricFontFamily));

const widthEm = ref(0);
watchEffect((onCleanup) => {
  const ctx = graffiti.value?.getContext('2d');
  if (!ctx) return;
  const spec = `500 100px ${font.value}`;
  const text = props.line.text;
  const measure = () => {
    ctx.font = spec;
    widthEm.value = ctx.measureText(text).width / 100;
  };
  measure();
  // Recalculate wrapping after the bundled fonts replace the initial fallback.
  if (document.fonts && !document.fonts.check(spec, text)) {
    let active = true;
    onCleanup(() => { active = false; });
    void document.fonts.load(spec, text).then(() => { if (active) measure(); }, () => {});
  }
});

const typeStyle = computed(() => {
  const em = widthEm.value;
  const scale = { standard: 1, large: 1.12, xlarge: 1.24 }[settings.lyricFontSize];
  const tracking = em <= 8 ? 0.095 : em <= 16 ? 0.045 : 0.018;
  const span = em + tracking * Array.from(props.line.text).length;
  // Reserve space for word breaks. Balance longer phrases over two or more lines.
  const rows = span <= 14 ? 1 : span <= 42 ? 2 : 3;
  const vw = Math.min(em <= 7 ? 6.6 : 5.45, (rows === 1 ? 66 : rows * 59) / Math.max(span, 1));
  const vh = rows === 1 ? 11 : rows === 2 ? 6.6 : 5;
  const rgb = resolveLyricHighlightRgb(settings.lyricHighlightColor, 'dark', props.palette.accentDark);
  return {
    '--theater-size': `clamp(20px, min(${vw * scale}vw, ${vh * scale}vh), 120px)`,
    lineHeight: { compact: 1.17, normal: 1.3, relaxed: 1.46 }[settings.lyricLineSpacing],
    letterSpacing: `${tracking}em`,
    color: settings.lyricHighlightColor === 'white' ? '#fff8e9' : `color-mix(in srgb, rgb(${rgb}) 65%, white)`,
  };
});

const style = computed(() => ({
  left: `${placement.value.xPct}%`,
  top: `${placement.value.yPct}%`,
  '--tilt': `${placement.value.rotationDeg}deg`,
  textAlign: settings.lyricAlign === 'left' ? 'left' : 'center',
} as const));
</script>

<template>
  <div
    class="dt-theater-lyric"
    :class="{ 'is-still': !motion }"
    :style="style"
    data-stage-theater-lyric
  >
    <div class="dt-theater-fade" :class="`is-${line.phase}`" :style="{ opacity: line.opacity }">
      <canvas
        ref="graffiti"
        class="dt-theater-graffiti"
        data-stage-theater-graffiti
        width="1152"
        height="480"
        :style="sprayStyle"
        aria-hidden="true"
      />
      <div class="copy" :style="[typeStyle, { fontFamily: font }]">
        <div class="dt-theater-text" dir="auto">{{ line.text }}</div>
        <div
          v-if="settings.showTranslation && line.translation"
          class="dt-theater-translation"
          :class="{ 'is-brush': settings.lyricFontFamily === 'system' && line.translation.length <= 24 }"
          data-stage-theater-translation
          dir="auto"
        >
          {{ line.translation }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@font-face {
  font-family: "Feather Caveat";
  src: url('/fonts/theater/Caveat.ttf') format('truetype');
  font-weight: 600;
  font-display: swap;
}

@font-face {
  font-family: "Feather Ma Shan Zheng";
  src: url('/fonts/theater/Ma.ttf') format('truetype');
  font-weight: 400;
  font-display: swap;
}

.dt-theater-line-enter-from .copy { opacity: 0; }
.dt-theater-line-enter-active .copy {
  transition: opacity var(--theater-enter) ease-out var(--theater-delay);
}

.dt-theater-line-leave-active .copy {
  transition: opacity var(--theater-text-out) ease-out, filter var(--theater-text-out) ease-out;
}
.dt-theater-line-leave-to .copy {
  opacity: 0;
  filter: blur(2px) drop-shadow(0 1px 2px #010613bd) drop-shadow(0 3px 8px #010613d9);
}
.dt-theater-line-leave-active .dt-theater-graffiti {
  transition: opacity var(--theater-paint-out) cubic-bezier(.3,.45,.65,.9), filter var(--theater-paint-out) ease-in;
}
.dt-theater-line-leave-to .dt-theater-graffiti {
  opacity: 0;
  filter: blur(5px);
}

.dt-theater-lyric {
  position: absolute;
  width: max-content;
  max-width: 67vw;
  transform: translate(-50%, -50%) rotate(var(--tilt));
  pointer-events: none;
}

.dt-theater-fade {
  position: relative;
  transition: opacity 900ms ease;
}

.is-active { transition-duration: 180ms; }
.is-fade, .is-hidden { transition-duration: 1800ms; }
.is-still .dt-theater-fade { transition: none; }

.dt-theater-graffiti {
  position: absolute;
  left: 50%;
  top: 50%;
  /* Size around the actual copy, including translations and wrapped rows. */
  width: clamp(55vw, calc(123% + 10vw), 92vw);
  max-width: none;
  height: auto;
  min-height: min(58vh, calc(148% + 7vh));
  max-height: 58vh;
  transform: translate(-50%, -50%) rotate(var(--tilt));
}

.copy {
  position: relative;
  font-size: var(--theater-size);
  font-synthesis: none;
  overflow-wrap: anywhere;
  text-wrap: balance;
  filter: drop-shadow(0 1px 2px #010613bd) drop-shadow(0 3px 8px #010613d9);
}

.dt-theater-text {
  font-weight: 500;
}

.dt-theater-translation {
  margin-top: 0.58em;
  font-size: clamp(15px, min(1.45vw, 2.5vh), 26px);
  line-height: 1.5;
  letter-spacing: 0.045em;
  color: rgba(255, 248, 232, 0.91);
}

.dt-theater-translation.is-brush {
  margin-top: 0.1em;
  font-size: clamp(18px, 0.72em, 6vh);
  line-height: 1.25;
  letter-spacing: 0.015em;
}
</style>
