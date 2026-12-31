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
  const delay = Math.min(SOLO_LYRIC_LEAD_MS, props.line.durationMs * 0.1);
  const elapsed = Math.max(0, props.positionMs + SOLO_LYRIC_LEAD_MS - props.line.startMs - delay);
  const duration = Math.min(900, props.line.durationMs * 0.7);
  if (elapsed >= duration) return;
  const angle = placement.value.xPct < 50 ? 104 : 256;
  const edge = 124 * (1 - (1 - elapsed / duration) ** 1.25);
  const mask = `linear-gradient(${angle}deg, #000 ${edge - 24}%, transparent ${edge}%)`;
  return { maskImage: mask, WebkitMaskImage: mask };
});

const font = computed(() => settings.lyricFontFamily === 'system'
  ? '"Baskerville", "Palatino Linotype", "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", "Source Han Serif SC", serif'
  : resolveLyricFontStack(settings.lyricFontFamily));

const widthEm = ref(0);
watchEffect(() => {
  const ctx = graffiti.value?.getContext('2d');
  if (!ctx) return;
  ctx.font = `500 100px ${font.value}`;
  widthEm.value = ctx.measureText(props.line.text).width / 100;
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
    fontFamily: font.value,
    fontSize: `clamp(20px, min(${vw * scale}vw, ${vh * scale}vh), 120px)`,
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
      <div class="copy">
        <div class="dt-theater-text" :style="typeStyle" dir="auto">{{ line.text }}</div>
        <div
          v-if="settings.showTranslation && line.translation"
          class="dt-theater-translation"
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
  overflow-wrap: anywhere;
  text-wrap: balance;
  filter: drop-shadow(0 1px 2px #010613bd) drop-shadow(0 3px 8px #010613d9);
}

.dt-theater-text {
  font-weight: 500;
}

.dt-theater-translation {
  margin-top: 0.58em;
  font-family: var(--dt-font-sans, sans-serif);
  font-size: clamp(15px, min(1.45vw, 2.5vh), 26px);
  line-height: 1.5;
  letter-spacing: 0.045em;
  color: rgba(255, 248, 232, 0.91);
}
</style>
