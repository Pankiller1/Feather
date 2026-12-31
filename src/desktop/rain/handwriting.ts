import { shallowReactive, watch, type Ref } from 'vue';
import { isDesktopRuntime, isMacDesktopRuntime, tauriInvoke } from '@/platform/runtime';
import type { StageCue } from '@/utils/stageCues';

// The native mask uses 128px characters in 160px squares, with room for flourishes.
const TILE = 160;
const EM = 128;
export interface RainInk {
  canvas: HTMLCanvasElement;
  columns: Map<string, number>;
}

async function loadInk(chars: string): Promise<RainInk | undefined> {
  const buffer = await tauriInvoke<ArrayBuffer>('rain_handwriting', { text: chars });
  const alpha = new Uint8Array(buffer);
  const width = chars.length * TILE;
  if (alpha.length !== width * TILE) return;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = TILE * 2;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(width, TILE);
  const columns = new Map<string, number>();
  // Rows correspond to the red (current) and blue (previous) mask channels.
  for (let i = 0; i < alpha.length; i++) {
    if (!alpha[i]) continue;
    const column = Math.floor((i % width) / TILE);
    if (!columns.has(chars[column])) columns.set(chars[column], column);
    pixels.data[i * 4] = 255;
    pixels.data[i * 4 + 3] = alpha[i];
  }
  ctx.putImageData(pixels, 0, 0);
  for (let i = 0; i < alpha.length; i++) {
    pixels.data[i * 4] = 0;
    pixels.data[i * 4 + 2] = 255;
  }
  ctx.putImageData(pixels, 0, TILE);
  return { canvas, columns };
}

// Warm the next line before its onset. Discard stale replies on seeks or track changes.
export function useRainInk(cues: Ref<StageCue[]>, line: Ref<StageCue | undefined>) {
  const ink = shallowReactive(new Map<StageCue, RainInk>());
  if (!isDesktopRuntime() || !isMacDesktopRuntime()) return ink;
  const requests = new Map<StageCue, Promise<RainInk | undefined>>();
  watch([cues, line], ([all, current], [lastCues]) => {
    // During instrumental breaks keep the upcoming cue warm.
    if (!current && all === lastCues) return;
    const i = current ? all.indexOf(current) : 0;
    const nearby = all.slice(Math.max(0, i - 1), i + 2);
    for (const cue of requests.keys()) {
      if (nearby.includes(cue)) continue;
      requests.delete(cue);
      ink.delete(cue);
    }
    for (const cue of nearby) {
      if (requests.has(cue) || /[\u3040-\u30ff]/u.test(cue.text)) continue;
      const chars = [...new Set(cue.text.match(/[\u3400-\u9fff]/gu))].slice(0, 64).join('');
      if (!chars) continue;
      const request = loadInk(chars).catch(() => undefined);
      requests.set(cue, request);
      request.then(result => {
        if (result && requests.get(cue) === request) ink.set(cue, result);
      });
    }
  }, { immediate: true });
  return ink;
}

/** Use the same measured advances as the lyric sweep. Keep Latin runs intact for kerning. */
export function drawRainRun(ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  size: number, ink?: RainInk, ghost = false) {
  if (!ink || !/[\u3400-\u9fff]/u.test(text)) {
    ctx.fillText(text, x, y);
    return;
  }
  const side = size * TILE / EM;
  for (const part of text.split(/([\u3400-\u9fff])/u)) {
    if (!part) continue;
    const width = ctx.measureText(part).width;
    const col = ink.columns.get(part);
    if (col === undefined) ctx.fillText(part, x, y);
    else ctx.drawImage(ink.canvas, col * TILE, ghost ? TILE : 0, TILE, TILE,
      x + (width - side) / 2, y - side / 2, side, side);
    x += width;
  }
}
