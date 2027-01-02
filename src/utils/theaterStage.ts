import { computeRelativeLuminance, hexToRgb, hslToHex, rgbToHsl } from '@/services/playback/coverPalette';
import type { CoverPalette } from '@/types/music';

// Both layers of the outgoing cue must clear before the incoming cue ends.
export function theaterTiming(durationMs: number) {
  const scale = Math.min(1, Math.max(0, durationMs) / 1100);
  const ms = (base: number) => Math.round(base * scale);
  const delay = ms(170);
  const enter = ms(270);
  const leave = ms(850);
  return {
    duration: { enter: delay + enter, leave },
    style: {
      '--theater-delay': `${delay}ms`,
      '--theater-enter': `${enter}ms`,
      '--theater-text-out': `${ms(520)}ms`,
      '--theater-paint-out': `${leave}ms`,
    },
  };
}

export interface TheaterPlacement {
  xPct: number;
  yPct: number;
  rotationDeg: number;
  zone: number;
  seed: number;
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic pseudo-random placement for "黑色幽默":
 * - same song + lyric line always appears at the same safe anchor (stable on pause/seek)
 * - consecutive lineIndex advances by 4 cells in a 3x3 zone grid, so adjacent lines
 *   never land in the same zone
 * - anchors stay inside a safe area away from the HUD and bottom transport bar
 */
export function getTheaterPlacement(songKey: string, lineIndex: number, text: string): TheaterPlacement {
  const safeSong = String(songKey || 'stage');
  const safeLine = Number.isFinite(lineIndex) ? Math.max(0, Math.floor(lineIndex)) : 0;
  const lineHash = hashString(`${safeSong}|${safeLine}|${text || ''}`);
  const baseHash = hashString(safeSong);
  const zone = (baseHash % 9 + safeLine * 4) % 9;
  const col = zone % 3;
  const row = Math.floor(zone / 3);
  const xs = [37, 50, 63] as const;
  const ys = [30, 43, 56] as const;
  const jitterX = ((lineHash % 1000) / 1000 - 0.5) * 4;
  const jitterY = (((lineHash >>> 10) % 1000) / 1000 - 0.5) * 5;
  const slant = (baseHash + safeLine) % 2 ? -1 : 1;
  const rotation = slant * (0.6 + ((lineHash >>> 20) % 30) * 0.065);
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return {
    xPct: round2(xs[col] + jitterX),
    yPct: round2(ys[row] + jitterY),
    rotationDeg: round2(rotation),
    zone,
    seed: lineHash,
  };
}

// One can of paint per line. Start with the cover hue and keep the white type
// legible even when the next turn of the color wheel lands on yellow or lime.
export function getTheaterPigment(palette: CoverPalette | null | undefined, lineIndex = 0) {
  const accent = palette?.accentDark?.trim() ?? '';
  const cover = palette?.hasCoverColor !== false && /^#[0-9a-f]{6}$/i.test(accent)
    ? rgbToHsl(hexToRgb(accent)) : null;
  const base = cover && cover.s > .12 ? cover.h : 344;
  const index = Number.isFinite(lineIndex) ? Math.max(0, Math.floor(lineIndex)) : 0;
  const h = base + index * 137.5;
  const paint = hslToHex({ h, s: .98, l: .56 });
  const luminance = computeRelativeLuminance(paint);
  return luminance > .3 ? hslToHex({ h, s: .98, l: .5 * Math.sqrt(.3 / luminance) }) : paint;
}
