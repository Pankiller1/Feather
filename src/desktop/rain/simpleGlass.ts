import { paintScatterLettering, type RainText } from './lettering';
import type { RainField } from './water';

/** A small cached drop sprite keeps the rain moving without WebGL. */
export function simpleGlass(ctx: CanvasRenderingContext2D, city: HTMLImageElement) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const brush = sprite.getContext('2d')!;
  const bead = brush.createRadialGradient(12, 25, 0, 16, 16, 16);
  bead.addColorStop(0, '#f6ffffea');
  bead.addColorStop(.23, '#b0daf173');
  bead.addColorStop(.73, '#02132054');
  bead.addColorStop(.9, '#000915aa');
  bead.addColorStop(1, '#b6ecff00');
  brush.fillStyle = bead;
  brush.fillRect(0, 0, 32, 32);

  const mask = document.createElement('canvas').getContext('2d')!;
  const mist = document.createElement('canvas').getContext('2d')!;
  let cityRect: [number, number, number, number] = [0, 0, 0, 0];
  let paneWidth = 0, paneHeight = 0;
  function prepareMist(width: number, height: number) {
    if (width === paneWidth && height === paneHeight) return;
    paneWidth = width;
    paneHeight = height;
    const cover = Math.max(width / city.naturalWidth, height / city.naturalHeight);
    const w = city.naturalWidth * cover, h = city.naturalHeight * cover;
    cityRect = [(width - w) / 2, (height - h) / 2, w, h];
    // Downsample once on resize; scaling back up diffuses the lights even
    // in WebViews that don't implement CanvasRenderingContext2D.filter.
    mist.canvas.width = Math.max(1, Math.round(width / 12));
    mist.canvas.height = Math.max(1, Math.round(height / 12));
    mist.scale(mist.canvas.width / width, mist.canvas.height / height);
    mist.imageSmoothingQuality = 'high';
    mist.drawImage(city, ...cityRect);
    const fog = mist.createLinearGradient(0, 0, 0, height);
    fog.addColorStop(0, '#8bb2ca30');
    fog.addColorStop(.47, '#a1c2d9ad');
    fog.addColorStop(1, '#8bb2ca38');
    mist.fillStyle = fog;
    mist.fillRect(0, 0, width, height);
  }
  let current: RainText | null = null;
  let scatter: ReturnType<typeof paintScatterLettering> | undefined;
  return (field: RainField, text: RainText | null, ms: number, opacity: number, scattered: boolean) => {
    const { width, height } = ctx.canvas;
    const scale = ctx.canvas.width / field.width;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, field.width, field.height);
    if (scattered) {
      prepareMist(width, height);
      ctx.globalAlpha = 1;
      ctx.drawImage(mist.canvas, 0, 0, field.width, field.height);
    }
    ctx.fillStyle = '#081322';
    for (const t of field.trails) {
      ctx.globalAlpha = .035 * t.life;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = .82;
    for (const d of field.drops) {
      const h = d.radius * (1 + d.speed * .003);
      ctx.drawImage(sprite, d.x - d.radius, d.y - h, d.radius * 2, h * 2);
    }
    if (!text) return;
    if (!scatter || current !== text || mask.canvas.width !== width || mask.canvas.height !== height) {
      current = text;
      scatter = paintScatterLettering(mask, width, height, { ...text, previous: undefined });
    }
    // Clip the sharp street to the same strokes as the WebGL renderer.
    if (scatter(ms).changed) {
      mask.save();
      mask.globalCompositeOperation = 'source-in';
      mask.drawImage(city, ...cityRect);
      mask.globalCompositeOperation = 'source-atop';
      mask.fillStyle = '#02132235';
      mask.fillRect(0, 0, width, height);
      mask.restore();
    }
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha = opacity;
    ctx.shadowColor = '#e6faffaa';
    ctx.shadowOffsetY = scale;
    ctx.shadowBlur = scale;
    ctx.drawImage(mask.canvas, 0, 0);
    ctx.restore();
  };
}
