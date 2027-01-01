import { onScopeDispose, ref, watch } from 'vue';

const IDLE_MS = 5000;

export function useLyricIdle(enabled: () => boolean, track: () => string | undefined) {
  const hidden = ref(false);
  const pointers = new Set<number>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function arm() {
    clearTimeout(timer);
    if (enabled() && !hidden.value && !pointers.size) {
      timer = setTimeout(() => { hidden.value = true; }, IDLE_MS);
    }
  }

  function reveal() {
    hidden.value = false;
    arm();
  }

  function press(id: number, inLyrics: boolean) {
    pointers.add(id);
    clearTimeout(timer);
    // The canvas distinguishes a tap to reveal from a drag to browse.
    if (!inLyrics) hidden.value = false;
  }

  function release(id: number) {
    pointers.delete(id);
    arm();
  }

  function reset() {
    pointers.clear();
    reveal();
  }

  watch([enabled, track], reset, { immediate: true });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', reset);
  onScopeDispose(() => {
    clearTimeout(timer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', reset);
  });
  return { hidden, reveal, press, release };
}
