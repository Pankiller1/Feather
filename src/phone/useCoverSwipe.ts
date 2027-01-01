import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { preloadAndDecodeImage } from '@/composables/useDecodedCover';
import { usePlayerStore } from '@/stores/player';

export function useCoverSwipe(enabled: () => boolean, current: () => string, fallback: () => string) {
  const player = usePlayerStore();
  const rail = ref<HTMLElement>();
  const neighbors = computed(() => player.manualNeighbors);
  const slides = shallowRef<{ left: string; center: string; right: string }>();
  let pitch = 0;
  let offset = 0;
  let settling: Animation | undefined;
  const reduced = () => !enabled() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  watch([neighbors, enabled], ([pair, on]) => {
    if (!on || reduced() || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    for (const song of [pair.previous, pair.next]) {
      if (song?.coverUrl) void preloadAndDecodeImage(song.coverUrl);
    }
  }, { immediate:true });

  function clear() {
    if (settling) {
      settling.onfinish = settling.oncancel = null;
      settling.cancel();
      settling = undefined;
    }
    slides.value = undefined;
    rail.value?.style.removeProperty('transform');
    offset = 0;
  }
  function move(dx: number) {
    const el = rail.value;
    if (!el || reduced()) return;
    if (settling) clear();
    if (!slides.value) {
      const { previous, next } = neighbors.value;
      slides.value = {
        left: previous ? previous.coverUrl || fallback() : '',
        center: current() || fallback(),
        right: next ? next.coverUrl || fallback() : '',
      };
      pitch = Math.max(el.offsetWidth + 22, (el.offsetWidth + (el.closest('.content')?.clientWidth || 0)) / 2 + 22);
      el.style.setProperty('--pitch', pitch + 'px');
    }
    const hasNeighbor = dx < 0 ? slides.value.right : slides.value.left;
    offset = hasNeighbor ? Math.max(-pitch, Math.min(pitch, dx * .94)) : Math.tanh(dx / 120) * 32;
    el.style.transform = 'translate3d(' + offset + 'px,0,0)';
  }
  function finish(direction = 0, velocity = 0) {
    const el = rail.value;
    if (!el || !slides.value || reduced() || !el.animate) return clear();
    const available = direction < 0 ? slides.value.right : slides.value.left;
    const end = available ? direction * pitch : 0;
    const duration = Math.max(140, Math.min(320, 160 + Math.abs(end - offset) * .58 - Math.abs(velocity) * 45));
    settling = el.animate([
      { transform:el.style.transform },
      { transform:'translate3d(' + end + 'px,0,0)' },
    ], { duration, easing:'cubic-bezier(.2,.82,.25,1)', fill:'both' });
    settling.onfinish = settling.oncancel = clear;
  }
  watch(enabled, on => { if (!on) clear(); });
  onBeforeUnmount(clear);
  return { rail, slides, move, finish, clear };
}
