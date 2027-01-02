<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { emitTo, listen } from '@tauri-apps/api/event';
import { featherReadyEvent, flightEvent, flightTimingEvent, type Flight } from './companion';
import { featherSize, flightEnd, flightFrame, lineOffset } from './flight';

const feather = ref<HTMLElement>();
const copy = ref<HTMLElement>();
const song = ref<Flight>();
const dimensions = computed(() => {
  if (!song.value) return;
  const { width, height } = featherSize(song.value.size);
  return { width: width + 'px', height: height + 'px', fontSize: Math.round(height / 5) + 'px' };
});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0;
let lines: { el: HTMLElement; width: number; content: number; direction: number }[] | undefined;
let off: (() => void) | undefined;
let disposed = false;

function draw() {
  const f = song.value;
  const now = Date.now();
  if (!f || now >= f.end) {
    lines = undefined;
    song.value = undefined;
    return;
  }
  // Measure once after Vue has rendered this track, independent of flight scale.
  if (!lines) {
    lines = Array.from(copy.value!.children, child => {
      const el = child as HTMLElement;
      return { el, width: el.clientWidth, content: el.scrollWidth,
        direction: getComputedStyle(el).direction === 'rtl' ? -1 : 1 };
    });
    const end = flightEnd(f.trackStart, lines);
    if (end !== f.end) {
      f.end = end;
      void emitTo('xiaoyu', flightTimingEvent, { id: f.id, end }).catch(() => {});
    }
  }
  for (const { el, width, content, direction } of lines) {
    if (content > width) el.scrollLeft = direction * lineOffset(f, now, width, content, reduced.matches);
  }
  const { x, y, angle, scale, alpha, text, wind } = flightFrame(f, now, reduced.matches);
  const el = feather.value!;
  el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${angle}deg) scale(${scale})`;
  el.style.opacity = String(alpha);
  el.style.setProperty('--wind', String(wind));
  copy.value!.style.opacity = String(text);
  frame = requestAnimationFrame(draw);
}
function display(next: Flight | null) {
  cancelAnimationFrame(frame);
  lines = undefined;
  song.value = next ?? undefined;
  if (next) frame = requestAnimationFrame(draw);
}
onMounted(async () => {
  off = await listen<Flight | null>(flightEvent, e => display(e.payload), { target: 'xiaoyu-feather' });
  if (disposed) off();
  else await emitTo('xiaoyu', featherReadyEvent);
});
onBeforeUnmount(() => {
  disposed = true;
  off?.();
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div v-if="song" ref="feather" class="feather" :style="dimensions">
    <svg viewBox="0 0 260 84" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="down" x2=".12" y2="1">
          <stop stop-color="#fffef8"/><stop offset=".48" stop-color="#fffaf0"/>
          <stop offset=".53" stop-color="#f4eadf"/><stop offset="1" stop-color="#e3d8da"/>
        </linearGradient>
        <pattern id="barbs" width="5" height="84" patternUnits="userSpaceOnUse">
          <path d="M-30 0Q-21 29 5 44Q-16 52 -37 84" fill="none" stroke="#998894" stroke-opacity=".12"/>
        </pattern>
        <path id="vane" d="M25 54Q24 40 34 29L33 40Q42 17 73 10L64 17C111 -2 183 15 218 16L209 20Q232 17 254 7Q240 31 217 43L226 42Q204 69 167 72L174 64Q120 86 74 73L84 72Q54 73 37 61L49 62Q35 55 25 58Z"/>
      </defs>
      <use href="#vane" fill="url(#down)" stroke="#b8a8ae" stroke-width=".8"/>
      <use href="#vane" fill="url(#barbs)"/>
      <path d="M6 66C42 38 72 45 144 43Q212 44 250 10Q213 47 144 45C72 47 43 41 9 69Q5 70 6 66" fill="#baa7a4"/>
      <path d="M8 66Q33 46 69 45M37 51Q40 38 54 28M46 49Q52 58 69 62M185 39Q210 33 236 22" stroke="white" fill="none" stroke-linecap="round"/>
    </svg>
    <div ref="copy" class="copy">
      <strong dir="auto"><em>{{ song.title }}</em></strong>
      <span dir="auto"><em>{{ song.artist }}</em></span>
    </div>
    <i v-for="n in 4" :key="n" :style="{ '--n': n }" />
  </div>
</template>

<style scoped>
.feather {
  position: fixed; top: 0; left: 0; opacity: 0;
  pointer-events: none; filter: drop-shadow(0 2px 4px #231c353d);
}
svg { display: block; width: 100%; height: 100%; }
.copy { position: absolute; inset: 20% 23% 0 19%; text-align: center; color: #312d3b; }
strong, span { display: block; white-space: nowrap; overflow: hidden; text-align: start; }
em { font-style: normal; display: block; width: max-content; min-width: 100%; text-align: center; }
strong { font-size: 1em; line-height: 1.35; font-weight: 650; }
span { margin-top: .52em; margin-inline: 5%; font-size: .86em; line-height: 1.25; color: #605563; }
i {
  position: absolute; left: calc(7% + 11.5% * var(--n)); top: 63%;
  width: 13px; height: 5px; border-radius: 100% 0; background: #fffaf0;
  opacity: calc(3 * var(--wind));
  transform: translate(calc(-13px * var(--n) * var(--wind)), calc((18px - 11px * var(--n)) * var(--wind)))
    rotate(calc(62deg * var(--n) * var(--wind)));
}
</style>
