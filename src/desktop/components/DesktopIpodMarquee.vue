<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';

const props = withDefaults(defineProps<{ text: string; active?: boolean }>(), { active: true });
const viewport = ref<HTMLElement>();
const label = ref<HTMLElement>();
const distance = ref(0);
const gap = 24;
const pixelsPerSecond = 24;
const holdMs = 1000;
let observer: ResizeObserver | undefined;

function measure() {
  if (!viewport.value || !label.value) return;
  // Both widths are in the unscaled iPod layout, even while dragging the resize grip.
  const available = viewport.value.clientWidth;
  const width = label.value.offsetWidth;
  distance.value = available > 0 && width > available ? width + gap : 0;
}

onMounted(() => {
  measure();
  // The text can change width when the bundled pixel font finishes loading.
  observer = new ResizeObserver(measure);
  observer.observe(viewport.value!);
  observer.observe(label.value!);
});
onUnmounted(() => observer?.disconnect());

watch([distance, () => props.active, () => props.text], ([travel, active], _, onCleanup) => {
  if (!active || !travel || !label.value || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const duration = holdMs + 1000 * travel / pixelsPerSecond;
  // Hold on every loop, then move in whole pixels until the copy reaches the start.
  const animation = label.value.animate([
    { transform: 'translateX(0)' },
    { transform: 'translateX(0)', offset: holdMs / duration, easing: `steps(${travel}, end)` },
    { transform: `translateX(-${travel}px)` },
  ], { duration, iterations: Infinity });
  onCleanup(() => animation.cancel());
}, { flush: 'post' });
</script>

<template>
  <span ref="viewport" class="ipod-marquee">
    <span ref="label" class="label">{{ text }}<span
      v-if="active && distance" class="copy" aria-hidden="true" :style="{ left: distance + 'px' }"
    >{{ text }}</span></span>
  </span>
</template>

<style scoped>
.ipod-marquee {
  display: block;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.label {
  position: relative;
  display: block;
  width: max-content;
  min-width: 100%;
}
.copy {
  position: absolute;
  top: 0;
}
</style>
