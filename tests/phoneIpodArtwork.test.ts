import { effectScope, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useIpodArtwork } from '@/phone/useIpodArtwork';

function image(url: string, decode = async () => {}) {
  return { getAttribute: () => url, decode } as unknown as HTMLImageElement;
}
let scope: ReturnType<typeof effectScope>;
beforeEach(() => {
  vi.useFakeTimers();
  scope = effectScope();
});
afterEach(() => {
  scope.stop();
  vi.useRealTimers();
});

async function setup() {
  const url = ref('a');
  const palette = ref('a');
  const loading = ref(false);
  const art = scope.run(() => useIpodArtwork(
    () => url.value, () => loading.value, () => palette.value,
    () => palette.value === 'gray' ? undefined : 'tint-' + palette.value,
  ))!;
  await art.loaded(image('a'));
  await nextTick();
  vi.advanceTimersByTime(400);
  expect(art.color.value).toBe('tint-a');
  return { art, url, palette, loading };
}

it('retains old metal until the palette arrives and removes the old image only after fading', async () => {
  const { art, url, palette } = await setup();
  url.value = 'b';
  await nextTick();
  vi.advanceTimersByTime(5000);
  expect(art.layers.value).toEqual(['a', 'b']);
  expect(art.visible.value).toBe('a');
  expect(art.color.value).toBe('tint-a');
  await art.loaded(image('b'));
  await nextTick();
  expect(art.visible.value).toBe('b');
  expect(art.layers.value).toEqual(['a', 'b']);
  expect(art.color.value).toBe('tint-a');
  palette.value = 'b';
  await nextTick();
  expect(art.color.value).toBe('tint-b');
  vi.advanceTimersByTime(400);
  expect(art.layers.value).toEqual(['b']);
});

it('ignores stale decodes, errors and palettes when skipping rapidly in either direction', async () => {
  const { art, url, palette } = await setup();
  url.value = palette.value = 'b';
  await nextTick();
  let finish!: () => void;
  const slow = art.loaded(image('b', () => new Promise<void>(resolve => { finish = resolve; })));
  expect(art.color.value).toBe('tint-a');
  url.value = palette.value = 'c';
  await nextTick();
  await art.loaded(image('c'));
  await nextTick();
  palette.value = 'b';
  finish();
  await slow;
  art.failed(image('b'));
  await nextTick();
  expect(art.color.value).toBe('tint-c');
  expect(art.layers.value).toEqual(['a', 'c']);
  url.value = palette.value = 'a';
  await nextTick();
  expect(art.layers.value).toEqual(['c', 'a']);
  expect(art.color.value).toBe('tint-a');
});

it('distinguishes unresolved metadata from a track without artwork', async () => {
  const { art, url, loading } = await setup();
  loading.value = true;
  url.value = '';
  await nextTick();
  expect(art.visible.value).toBe('a');
  expect(art.color.value).toBe('tint-a');
  loading.value = false;
  await nextTick();
  expect(art.visible.value).toBe('');
  expect(art.color.value).toBeUndefined();
});

it('falls back to silver for a failed image or a decoded monochrome cover', async () => {
  const { art, url, palette } = await setup();
  url.value = palette.value = 'gray';
  await nextTick();
  expect(art.color.value).toBe('tint-a');
  await art.loaded(image('gray'));
  await nextTick();
  expect(art.visible.value).toBe('gray');
  expect(art.color.value).toBeUndefined();
  url.value = palette.value = 'a';
  await nextTick();
  expect(art.color.value).toBe('tint-a');
  url.value = 'missing';
  await nextTick();
  art.failed(image('missing'));
  await nextTick();
  expect(art.visible.value).toBe('');
  expect(art.color.value).toBeUndefined();
});
