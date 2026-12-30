<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { usePlayerStore } from '@/stores/player';
import { KTV_COLORS, useSettingsStore } from '@/stores/settings';
import { ktvFrame, prepareKtvLyrics } from '@/utils/ktvLyrics';
import { flowColors } from '@/utils/ktvFlow';
import { resolveLyricFontStack } from '@/utils/lyricCanvasEngine';
import KtvBackdrop from './KtvBackdrop.vue';
import KtvLine from './KtvLine.vue';
import KtvNeonSign from './KtvNeonSign.vue';

const props = defineProps<{ positionMs: number; motion: boolean; lightColor?: string }>();
const player = usePlayerStore();
let leaveKtvStage: (() => void) | undefined;
onMounted(() => { leaveKtvStage = player.enterKtvStage(); });
onBeforeUnmount(() => leaveKtvStage?.());
const settings = useSettingsStore();
const font = computed(() => resolveLyricFontStack(settings.lyricFontFamily));
const size = computed(() => ({ standard: 0.8, large: 0.9, xlarge: 1 })[settings.lyricFontSize]);
// Use the same weight and tracking for phrase breaks and the displayed lyrics.
const weight = 600;
const trackingEm = 0.06;
const measure = computed(() => {
  if (typeof document === 'undefined') return;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return;
  ctx.font = `${weight} 100px ${font.value}`;
  return (text: string) => ctx.measureText(text).width / 100 + Array.from(text).length * trackingEm;
});
// At 4.65cqw per em, 10.5em spans just under half the stage. Leave room for the stagger.
const cues = computed(() => prepareKtvLyrics(
  (player.ktvLyrics ?? player.lyrics).lines, player.currentSong?.title, player.currentSong?.artist, measure.value, 10.5 / size.value,
));
const frame = computed(() => ktvFrame(cues.value, props.positionMs));
const colors = computed(() => flowColors(props.lightColor ? {
  ...player.palette, hasCoverColor: true, artworkColors: [props.lightColor, ...(player.palette.artworkColors || [])],
} : player.palette));
const type = computed(() => ({
  fontFamily: font.value,
  '--lyric-weight': weight,
  '--lyric-tracking': `${trackingEm}em`,
  '--sung': KTV_COLORS[settings.ktvHighlight],
  '--sung-outline': settings.ktvHighlight === 'blue' ? '#fff' : undefined,
  '--cue': settings.ktvHighlight === 'blue' ? '#20b6ff' : undefined,
  '--size': size.value,
}));
</script>

<template>
  <div class="ktv" :style="type" data-stage-ktv-view>
    <div class="scene">
      <Transition name="ktv-lighting" :css="motion">
        <KtvBackdrop
          :key="colors.join('')"
          :colors="colors"
          :position-ms="motion ? positionMs : undefined"
        />
      </Transition>
    </div>
    <Transition name="ktv-sign" :css="motion">
      <KtvNeonSign :key="settings.ktvSignStyle" :variant="settings.ktvSignStyle" :motion="motion" />
    </Transition>
    <div v-if="frame.showTitle && player.currentSong" class="intro">
      <strong>{{ player.currentSong.title }}</strong>
      <span>{{ player.currentSong.artist }}</span>
    </div>
    <template v-for="(line, row) in frame.rows" :key="row">
      <KtvLine
        v-if="line"
        :line="line"
        :position-ms="positionMs"
        :dots="row === 0 ? frame.dots : 0"
        :style="{ opacity: frame.opacity * (line.startMs < frame.active.startMs ? .4 : 1) }"
      />
    </template>
  </div>
</template>

<style scoped>
.ktv {
  position: absolute;
  inset: -64px 0 0;
  overflow: hidden;
  container-type: size;
  pointer-events: none;
  background: #050611;
}
.scene { position: absolute; inset: 0; isolation: isolate; }
/* Reveal the new opaque canvas underneath, keeping brightness constant. */
.ktv-lighting-leave-active { z-index: 1; transition: opacity 1.7s ease; }
.ktv-lighting-leave-to { opacity: 0; }
.ktv-sign-enter-active, .ktv-sign-leave-active { transition: opacity .24s ease; }
.ktv-sign-enter-from, .ktv-sign-leave-to { opacity: 0; }
.intro {
  position: absolute;
  top: 67%;
  transform: translateY(-50%);
  width: 100%;
  display: grid;
  justify-items: center;
  gap: 1.6cqh;
  filter: drop-shadow(0 3px 12px #000a);
}
.intro > * { max-width: 82%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.intro strong { font-size: min(4.3cqw, 6.8cqh); line-height: 1.2; }
.intro span { font-size: min(2.1cqw, 3cqh); opacity: .8; }
</style>
