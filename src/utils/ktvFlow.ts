import { computeRelativeLuminance, hexToRgb, hslToHex, rgbToHsl } from '@/services/playback/coverPalette';
import type { CoverPalette } from '@/types/music';

const { sin, cos, exp, PI, min, max } = Math;
const TAU = PI * 2;

// Yellow and cyan can look much brighter than blue at the same HSL lightness.
// Limit each stop once, before the canvas blends it into the moving gradient.
function flowTone(color: ReturnType<typeof rgbToHsl>, light: number, maxLuminance: number) {
  const s = min(.72, max(.53, color.s * 1.06));
  const paint = (l: number) => hslToHex({ h: color.h, s, l });
  let high = light + (color.l - .5) * .14;
  const original = paint(high);
  if (computeRelativeLuminance(original) <= maxLuminance) return original;

  let low = 0;
  while (high - low > 1 / 512) {
    const mid = (low + high) / 2;
    if (computeRelativeLuminance(paint(mid)) > maxLuminance) high = mid;
    else low = mid;
  }
  return paint(low);
}

export function flowColors(palette: CoverPalette) {
  const colors = (palette.artworkColors?.length ? palette.artworkColors : [palette.accentDark])
    .filter(hex => /^#[0-9a-f]{6}$/i.test(hex))
    .map(hex => rgbToHsl(hexToRgb(hex)))
    .filter(color => color.s >= .14);
  if (palette.hasCoverColor === false || !colors.length) {
    return ['#3957c9', '#723b84', '#40719d', '#24194b'];
  }
  const [main, side = { ...main, h: main.h + 30 }, accent = { ...main, h: main.h - 16 }, shadow = side] = colors;
  return [
    flowTone(main, .49, .12),
    flowTone(side, .44, .09),
    flowTone(accent, .68, .16),
    flowTone(shadow, .16, .025),
  ];
}

// Each color occupies an elliptical area in normalized stage coordinates.
// The orbital periods differ so the whole composition never resets at once.
const pools = [
  // color, x, y, horizontal and vertical radii, drift period, tilt period, phase
  [0, .13, .32, .35, .245, 37, 83, .7],
  [1, .84, .19, .325, .26, 32, 71, 2.8],
  [2, .48, .25, .23, .135, 29, 67, 4.5],
  [3, .50, .49, .29, .205, 40, 89, 1.8],
  [0, .88, .52, .23, .16, 26, 79, 5.1],
];

export function createFlowScene(ctx: CanvasRenderingContext2D, tones: readonly string[]) {
  const colors = tones.map(hexToRgb);
  const { width, height } = ctx.canvas;
  const frame = ctx.createImageData(width, height);
  const pixels = frame.data;
  const bend = new Float32Array(width);
  const shade = colors[3];

  return (time: number) => {
    const fields = pools.map(([index, x, y, w, h, period, spin, phase]) => {
      const orbit = time * TAU / period + phase;
      const angle = time * TAU / spin + phase;
      const scale = 1.09 + .09 * sin(orbit);
      return {
        color: colors[index],
        x: x + .115 * cos(orbit),
        y: y + .09 * sin(orbit),
        cos: cos(angle), sin: sin(angle),
        sx: 1 / (w * scale), sy: 1 / (h * scale),
      };
    });

    // Warp the mesh before blending the soft fields. A small, interpolated
    // canvas keeps this work independent of Retina / fullscreen resolution.
    const phase = time * TAU / 38;
    for (let x = 0; x < width; x++) {
      bend[x] = .115 * sin(x / width * 7 + phase) + .042 * cos(x / width * 12 - phase);
    }
    let pos = 0;
    for (let y = 0; y < height; y++) {
      const v = y / height;
      const shift = .085 * cos(v * 6 - phase) + .035 * sin(v * 11 + phase);
      for (let x = 0; x < width; x++) {
        const u = x / width + shift;
        let sum = .09;
        let r = shade.r * sum, g = shade.g * sum, b = shade.b * sum;
        for (const f of fields) {
          const dx = u - f.x, dy = v + bend[x] - f.y;
          const rx = (dx * f.cos + dy * f.sin) * f.sx;
          const ry = (dy * f.cos - dx * f.sin) * f.sy;
          const weight = exp(-1.8 * (rx * rx + ry * ry));
          r += f.color.r * weight;
          g += f.color.g * weight;
          b += f.color.b * weight;
          sum += weight;
        }
        pixels[pos++] = r / sum;
        pixels[pos++] = g / sum;
        pixels[pos++] = b / sum;
        pixels[pos++] = 255;
      }
    }
    ctx.putImageData(frame, 0, 0);
  };
}
