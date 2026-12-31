import { inject, provide, ref, watch, type InjectionKey, type Ref } from 'vue';

// Each player owns its pointer capture and commits its own seek. Share only
// the position under the pointer, and clear it even if the player unmounts.
const scrubKey: InjectionKey<Ref<number | null>> = Symbol('scrubPreview');

export function provideScrubPreview() {
  const preview = ref<number | null>(null);
  provide(scrubKey, preview);
  return preview;
}

export function useScrubPreview(position: () => number | null) {
  const preview = inject(scrubKey, null);
  if (!preview) return;
  watch(() => {
    const ratio = position();
    return ratio === null ? null : Math.round(ratio * 40) / 40;
  }, (ratio, _, cleanup) => {
    if (ratio === null) return;
    preview.value = ratio;
    cleanup(() => { if (preview.value === ratio) preview.value = null; });
  });
}
