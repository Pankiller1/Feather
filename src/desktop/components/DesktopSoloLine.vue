<script setup lang="ts">
import type { LyricWord } from '@/types/music';
import { SOLO_REFLECTION_DELAYS, soloWordOpacity } from '@/utils/soloLighting';

defineProps<{
  text: string;
  words: LyricWord[];
  positionMs: number;
  motion: boolean;
}>();
</script>

<template>
  <div class="dt-solo-text-wrap">
    <div class="dt-solo-text">
      <template v-if="words.length">
        <span
          v-for="(word, i) in words"
          :key="i"
          :style="{ opacity: soloWordOpacity(word, positionMs, motion) }"
        >{{ word.text }}</span>
      </template>
      <template v-else>{{ text }}</template>
    </div>
  </div>
  <div
    v-for="(delay, depth) in SOLO_REFLECTION_DELAYS"
    :key="delay"
    class="dt-solo-reflection"
    :class="{ 'is-far': depth === 1 }"
    aria-hidden="true"
  >
    <template v-if="words.length">
      <span
        v-for="(word, i) in words"
        :key="i"
        :style="{ opacity: soloWordOpacity(word, motion ? positionMs - delay : positionMs, motion) }"
      >{{ word.text }}</span>
    </template>
    <template v-else>{{ text }}</template>
  </div>
</template>

<style scoped>
.dt-solo-text,
.dt-solo-reflection {
  font-family: var(--dt-font-sans, -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif);
  font-size: var(--solo-font-size);
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: -0.025em;
  text-align: center;
  text-wrap: balance;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dt-solo-text-wrap {
  filter: drop-shadow(0 8px 26px rgba(0, 0, 0, 0.55));
}

.dt-solo-text {
  color: rgba(255, 255, 255, 0.97);
}

.dt-solo-reflection {
  position: absolute;
  top: calc(100% - 0.055em);
  left: 0;
  right: 0;
  color: var(--solo-light);
  /* Keep the last baseline on the floor, even when the lyric wraps. */
  transform-origin: 50% 0;
  transform: skewX(var(--solo-angle)) scaleY(calc(-1 * var(--solo-length))) translateY(-100%);
  opacity: var(--solo-brightness);
  filter: blur(0.013em);
  mask-image: linear-gradient(to top, black, #000d 0.19em, #0008 0.42em, #0003 0.75em, transparent 1.02em);
}

.dt-solo-reflection.is-far {
  opacity: calc(var(--solo-brightness) * 0.7);
  filter: blur(0.069em);
  mask-image: linear-gradient(to top, #0003, #000c 0.32em, #0008 0.59em, #0003 0.92em, transparent 1.16em);
}

@media (prefers-reduced-motion: no-preference) {
  .dt-solo-stage.has-motion .dt-solo-reflection {
    transition: opacity 440ms ease-out 85ms, color 780ms ease;
  }

  .dt-solo-stage.has-motion .dt-solo-reflection.is-far {
    transition-delay: 140ms, 0s;
  }

  .dt-solo-stage.is-adjusting .dt-solo-reflection {
    transition: none;
  }

  .dt-solo-stage.has-motion .dt-solo-line-enter-from .dt-solo-reflection {
    opacity: 0;
  }
}
</style>
