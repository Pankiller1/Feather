import { computed, onScopeDispose, ref, watch } from 'vue';

/** Keep the old bitmap opaque under the incoming one. Decode the actual
 * displayed image, since a URL cache hit doesn't guarantee a resident bitmap. */
export function useIpodArtwork(
  source: () => string,
  resolving: () => boolean,
  paletteUrl: () => string,
  metal: () => string | undefined,
) {
  const visible = ref('');
  const previous = ref<string>();
  const pending = ref('');
  const color = ref<string>();
  let request = 0;
  let retirement: ReturnType<typeof setTimeout>;

  function display(url: string) {
    pending.value = '';
    if (url === visible.value) return;
    previous.value = visible.value;
    visible.value = url;
    clearTimeout(retirement);
    retirement = setTimeout(() => { previous.value = undefined; }, 350);
  }

  // null means metadata is still pending, whereas '' confirms no artwork.
  watch(() => source() || (resolving() ? null : ''), url => {
    ++request;
    if (!url) {
      pending.value = '';
      if (url === '') display('');
    } else if (url === visible.value || url === previous.value) {
      // A quick reversal can reuse either of the already decoded layers.
      display(url);
    } else {
      pending.value = url;
    }
  }, { immediate: true });

  async function loaded(image: HTMLImageElement) {
    const url = image.getAttribute('src');
    if (!url || url !== pending.value) return;
    const token = request;
    try {
      await image.decode?.();
    } catch {
      if (token !== request) return;
      if (!image.naturalWidth) return failed(image);
    }
    if (token === request && pending.value === url && source() === url) display(url);
  }

  function failed(image: HTMLImageElement) {
    const url = image.getAttribute('src');
    if (url && url === pending.value && source() === url) display('');
  }

  watch([visible, pending, source, resolving, paletteUrl, metal], ([shown, next, url, loading, palette, tint]) => {
    if (next || (!url && loading)) return;
    if (!shown) color.value = undefined;
    else if (shown === url && palette === url) color.value = tint;
  }, { immediate: true });

  const layers = computed(() => {
    const urls = previous.value === undefined ? [visible.value] : [previous.value, visible.value];
    if (pending.value) urls.push(pending.value);
    return urls;
  });
  onScopeDispose(() => {
    ++request;
    clearTimeout(retirement);
  });
  return { layers, visible, pending, color, loaded, failed };
}
