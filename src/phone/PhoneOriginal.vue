<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';
import { echoSystem } from '@/native/echoSystem';
import { usePlayerStore } from '@/stores/player';

const player = usePlayerStore();
let held: number | 'key' | undefined;
function press(id: number | 'key') {
  if (held !== undefined || document.hidden || !player.isPlaying || player.karaoke.status !== 'active') return;
  held = id;
  void player.holdKaraokeOriginal(true);
  echoSystem.haptic('selection');
}
function start(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  press(event.pointerId);
}
function release() {
  if (held === undefined) return;
  held = undefined;
  void player.holdKaraokeOriginal(false);
}
function end(event: PointerEvent) {
  if (held === event.pointerId) release();
}
watch([() => player.isPlaying, () => player.currentSong, () => player.karaoke.status], release, { flush:'sync' });
window.addEventListener('blur', release);
window.addEventListener('pagehide', release);
document.addEventListener('visibilitychange', release);
onBeforeUnmount(() => {
  release();
  window.removeEventListener('blur', release);
  window.removeEventListener('pagehide', release);
  document.removeEventListener('visibilitychange', release);
});
</script>

<template>
  <button class="original" :aria-pressed="player.karaoke.holding" :disabled="!player.isPlaying"
    @pointerdown="start" @pointerup="end" @pointercancel="end" @lostpointercapture="end"
    @keydown.space.enter.prevent="!$event.repeat && press('key')" @keyup.space.enter.prevent="release"
    @contextmenu.prevent @blur="release"><slot>{{ player.karaoke.holding ? '松开还原' : '按住原唱' }}</slot></button>
</template>

<style scoped>
button.original { touch-action:none; user-select:none; -webkit-touch-callout:none; }
button.original:disabled { opacity:.5; }
</style>
