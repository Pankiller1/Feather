<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import type { LyricWord } from '@/types/music';
import { KTV_COUNTDOWN_SECONDS, type KtvLine } from '@/utils/ktvLyrics';
import { computeWordSweepPosPercent } from '@/utils/lyricClock';

const props = defineProps<{ line: KtvLine; positionMs: number; dots: number }>();
const slot = ref<HTMLElement>();
const text = ref<HTMLElement>();
const scale = ref(1);
let observer: ResizeObserver | undefined;

// Only clip the moving edge. A completed word's outline can extend past either side.
function sungClip(word: LyricWord) {
  const remaining = computeWordSweepPosPercent(word, props.positionMs);
  return remaining === 0 ? 'none' : `inset(-10% ${remaining}% -10% -.06em)`;
}

// Measure the actual font once per layout change. Transforms don't change
// the measured width, so long lines shrink in place without reflowing a neighbour.
onMounted(() => {
  observer = new ResizeObserver(() => {
    if (slot.value && text.value) scale.value = Math.min(1, slot.value.clientWidth / Math.max(1, text.value.offsetWidth));
  });
  observer.observe(slot.value!);
  observer.observe(text.value!);
});
onUnmounted(() => observer?.disconnect());
</script>

<template>
  <div ref="slot" class="line" :class="{ lower: line.row }" :data-ktv-row="line.row">
    <div ref="text" class="text" :style="{ transform: 'scale(' + scale + ')' }">
      <div v-if="dots" class="countdown" :data-ktv-countdown="dots" aria-hidden="true">
        <i v-for="i in KTV_COUNTDOWN_SECONDS" :key="i" :class="{ spent: i > dots }" />
      </div>
      <span v-for="(word, i) in line.words" :key="i" class="word">{{ word.text }}<span
        v-if="positionMs > word.startMs"
        class="sung"
        aria-hidden="true"
        :style="{ clipPath: sungClip(word) }"
      >{{ word.text }}</span></span>
    </div>
  </div>
</template>

<style scoped>
.line {
  --ink: #05050c;
  position: absolute;
  top: min(62%, 100% - 92px - 19cqh);
  left: 15%;
  right: 15%;
  transform: translateY(-50%);
  display: flex;
  color: white;
  font-size: calc(min(4.65cqw, 8.1cqh) * var(--size));
  line-height: 1.26;
  letter-spacing: var(--lyric-tracking);
  font-weight: var(--lyric-weight);
}
.lower { top: min(76%, 100% - 92px - 5cqh); justify-content: flex-end; }
.text {
  position: relative;
  flex: none;
  white-space: pre;
  transform-origin: left center;
  filter: drop-shadow(0 .035em .035em #020312d9);
}
.lower .text { transform-origin: right center; }
.word {
  position: relative;
  display: inline-block;
  transform: scaleY(1.1);
  -webkit-text-stroke: .095em var(--ink);
  paint-order: stroke fill;
}
.sung {
  position: absolute;
  inset: 0;
  color: var(--sung);
  -webkit-text-stroke: .08em var(--sung-outline, var(--ink));
  paint-order: stroke fill;
}
.countdown { position: absolute; left: .055em; bottom: calc(100% + .16em); display: flex; gap: .17em; }
.countdown i {
  width: .26em; height: .26em; border-radius: 50%;
  background: var(--cue, var(--sung)); box-shadow: 0 0 .28em var(--cue, var(--sung));
}
.countdown i.spent { background: #ffffff30; box-shadow: inset 0 0 0 1px #ffffff65; }
</style>
