<script setup lang="ts">
import { computed } from 'vue';
import { usePlayerStore } from '@/stores/player';
import { KTV_COLORS, useSettingsStore } from '@/stores/settings';
import { ktvFrame, prepareKtvLyrics } from '@/utils/ktvLyrics';
import { flowColors } from '@/utils/ktvFlow';
import { resolveLyricFontStack } from '@/utils/lyricCanvasEngine';
import KtvBackdrop from './KtvBackdrop.vue';
import KtvLine from './KtvLine.vue';
import KtvNeonSign from './KtvNeonSign.vue';

const props = defineProps<{ positionMs: number; motion: boolean }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const cues = computed(() => prepareKtvLyrics(
  player.lyrics.lines, player.currentSong?.title, player.currentSong?.artist,
));
const frame = computed(() => ktvFrame(cues.value, props.positionMs));
const colors = computed(() => flowColors(player.palette));
const type = computed(() => ({
  fontFamily: resolveLyricFontStack(settings.lyricFontFamily),
  '--sung': KTV_COLORS[settings.ktvHighlight],
  '--size': { standard: 1, large: 1.12, xlarge: 1.24 }[settings.lyricFontSize],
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
