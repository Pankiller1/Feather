import { hexToRgb } from '@/services/playback/coverPalette';

function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Work in a 768 × 320 space. Accumulate only coverage, so the mist, wet paint
// and runs all use exactly the same pigment, even where strokes cross.
export function paintTheaterGraffiti(
  ctx: CanvasRenderingContext2D,
  seed: number,
  pigment: string,
) {
  const { width, height } = ctx.canvas;
  const image = ctx.createImageData(width, height);
  const pixels = image.data;
  const random = randomStream(seed);
  const between = (a: number, b: number) => a + (b - a) * random();
  const mirror = random() < .5;
  const sx = width / 768, sy = height / 320;

  // A fast pass leaves a soft cone of paint. A bead or a run has a hard edge.
  function dab(x: number, y: number, radius: number, opacity: number, wet = false) {
    const cx = (mirror ? 768 - x : x) * sx, cy = y * sy;
    const rx = Math.max(.65, radius * sx), ry = Math.max(.65, radius * sy);
    const invX = 1 / (rx * rx), invY = 1 / (ry * ry);
    const left = Math.max(0, Math.floor(cx - rx)), right = Math.min(width, Math.ceil(cx + rx));
    const top = Math.max(0, Math.floor(cy - ry)), bottom = Math.min(height, Math.ceil(cy + ry));
    for (let j = top; j < bottom; j++) {
      const row = 1 - (j + .5 - cy) ** 2 * invY;
      for (let i = left; i < right; i++) {
        const falloff = row - (i + .5 - cx) ** 2 * invX;
        if (falloff <= 0) continue;
        const k = 4 * (j * width + i) + 3;
        const density = wet ? Math.min(1, 3 * falloff) : falloff * falloff;
        pixels[k] += (255 - pixels[k]) * opacity * density;
      }
    }
  }

  // The can moves fastest mid-sweep. Ease off the nozzle there so wet
  // turns stay bold and the stroke breaks into fine spray between them.
  function pass(x0: number, y0: number, x1: number, y1: number, bend: number, radius: number) {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (radius * .27));
    const phase = random() * Math.PI * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t + bend * 4 * t * (1 - t) + 2 * Math.sin(14 * t + phase);
      const speed = 4 * t * (1 - t);
      const r = radius * (1.12 - .28 * speed + .16 * Math.sin(9 * t + phase) + between(-.06, .06));
      dab(x, y, r, .51 - .18 * speed);
      for (let n = 0; n < r * .62; n++) {
        const angle = random() * Math.PI * 2;
        const distance = r * between(.52, 1.8);
        dab(x + distance * Math.cos(angle), y + distance * Math.sin(angle),
          .35 + 2.3 * random() ** 9, between(.3, 1), true);
      }
    }
  }

  const left = between(89, 128), right = between(637, 669);
  const crown = between(58, 82), foot = between(232, 249);
  // Bow the return passes away from the main stroke, leaving narrow
  // openings between the strokes instead of filling in the zigzag.
  pass(left - 40, between(86, 132), right - 44, crown - 18, between(-32, 6), between(6, 12));
  pass(left + 20, 119, right - 50, crown, between(-21, 4), 32);
  pass(right - 50, crown, left, 196, between(-27, -11), 32);
  pass(left, 196, right, 129, between(-6, 5), 47);
  pass(right, 129, left + 66, foot, between(14, 26), 32);
  pass(left + 66, foot, right + 38, between(166, 207), between(7, 24), 19);
  // A flick of the wrist either doubles back in an arc or trails off the edge.
  if (random() < .5) {
    pass(left + 130, foot + 31, right + 69, between(136, 223), between(-38, 18), between(4, 10));
  } else {
    pass(left + 52, foot + 14, right + 24, 101, -69, 6);
    pass(right + 24, 101, left + 144, foot + 12, 59, 5);
  }

  // Thin gravity runs with a heavier drop at the end, grouped at wet turns.
  for (const [anchor, y] of [[left, 193], [left + 82, foot], [right - 38, 155]]) {
    const count = 1 + Math.floor(random() * 2);
    for (let n = 0; n < count; n++) {
      const x = anchor + between(-24, 26);
      const end = y + between(23, Math.min(306 - y, n ? 70 : 126));
      const r = between(.64, 1.85);
      const drift = between(-2.5, 2.5);
      for (let j = y; j < end; j += .6) {
        dab(x + drift * (j - y) / (end - y), j, r * between(.85, 1.15), .85, true);
      }
      dab(x + drift, end, r * 1.7, 1, true);
    }
  }

  const { r, g, b } = hexToRgb(pigment);
  for (let y = 0; y < height; y++) {
    const vertical = Math.min(1, y / (14 * sy), (height - 1 - y) / (14 * sy));
    for (let x = 0; x < width; x++) {
      const k = 4 * (y * width + x);
      const a = pixels[k + 3] / 255;
      if (!a) continue;
      const edge = Math.min(vertical, x / (18 * sx), (width - 1 - x) / (18 * sx));
      const dust = random() < a ? 1 : 0;
      pixels[k] = r;
      pixels[k + 1] = g;
      pixels[k + 2] = b;
      pixels[k + 3] = edge * (a * 73 + 161 * dust) * between(.85, 1.03);
    }
  }
  ctx.putImageData(image, 0, 0);
}
