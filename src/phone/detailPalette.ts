import { computed, shallowRef, watch } from 'vue';
import { Hct, QuantizerCelebi, Score, argbFromRgb, hexFromArgb } from '@material/material-color-utilities';
import { readCoverPixels } from '@/services/playback/coverPalette';
import { useSettingsStore } from '@/stores/settings';

interface Seed { hue: number; chroma: number; tone: number }

// Bright accents determine the hue, but the entire image determines lightness.
export function detailSeed(rgba: Uint8ClampedArray): Seed | null {
  const pixels: number[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] >= 128) pixels.push(argbFromRgb(rgba[i], rgba[i + 1], rgba[i + 2]));
  }
  if (!pixels.length) return null;
  const colors = QuantizerCelebi.quantize(pixels, 24);
  let weightedTone = 0;
  for (const [color, count] of colors) weightedTone += Hct.fromInt(color).tone * count;
  const [best] = Score.score(colors, { desired: 1, fallbackColorARGB: 0 });
  const { hue, chroma } = Hct.fromInt(best || 0);
  return { hue, chroma: best ? Math.min(36, chroma) : 0, tone: weightedTone / pixels.length };
}

export function detailColors(seed: Seed, night: boolean) {
  const darkCover = seed.tone < 42;
  const dark = night || darkCover;
  const neutral = seed.chroma < 5;
  const color = (tone: number, cap: number) =>
    hexFromArgb(Hct.from(seed.hue, neutral ? 0 : Math.min(cap, seed.chroma), tone).toInt());
  const background = dark ? (neutral ? 12 : darkCover ? 22 : 28) : neutral ? 96 : 89;
  return {
    dark,
    style: {
      '--bg-canvas': color(background, 26),
      '--bg-subtle': color(background + (dark ? 12 : -9), 23),
      '--text-primary': color(dark ? 99 : 12, 5),
      '--text-secondary': color(dark ? 82 : 36, 16),
      '--ink': color(dark ? 88 : 29, 36),
      '--accent': color(dark ? 97 : 22, 26),
      '--accent-fg': color(dark ? 16 : 99, 10),
    },
  };
}

const cache = new Map<string, Promise<Seed | null>>();
function loadSeed(url: string) {
  const cached = cache.get(url);
  if (cached) return cached;
  // Keep sampling small on WebView. Cache only the seed, never the bitmap.
  const request = readCoverPixels(url, 40).then(data => data && detailSeed(data)).catch(() => null);
  cache.set(url, request);
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  void request.then(value => { if (!value && cache.get(url) === request) cache.delete(url); });
  return request;
}

const heart = Hct.fromInt(argbFromRgb(247, 71, 101));
export function useDetailPalette(image: () => string | undefined, favorite = false) {
  const settings = useSettingsStore();
  const seed = shallowRef<Seed | null>(favorite ? heart : null);
  if (!favorite) watch(image, async (url, _, cleanup) => {
    if (!url) { seed.value = null; return; }
    let stale = false;
    cleanup(() => { stale = true; });
    const next = await loadSeed(url);
    if (!stale) seed.value = next;
  }, { immediate: true });
  return computed(() => seed.value ? detailColors(seed.value, settings.isDark) : undefined);
}
