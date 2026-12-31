import { paintScatterLettering, type RainText } from './lettering';
import type { RainField } from './water';

/** A small cached drop sprite keeps the rain moving without WebGL. */
export function simpleGlass(ctx: CanvasRenderingContext2D) {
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
  let current: RainText | null = null;
  let scatter: ReturnType<typeof paintScatterLettering> | undefined;
  return (field: RainField, text: RainText | null, ms: number, opacity: number) => {
    const scale = ctx.canvas.width / field.width;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, field.width, field.height);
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
    const { width, height } = ctx.canvas;
    if (!scatter || current !== text || mask.canvas.width !== width || mask.canvas.height !== height) {
      current = text;
      scatter = paintScatterLettering(mask, width, height, { ...text, previous: undefined });
    }
    // Without the shader, tint the transparent glyph mask directly.
    if (scatter(ms).changed) {
      mask.save();
      mask.globalCompositeOperation = 'source-in';
      mask.fillStyle = '#eff7ff';
      mask.fillRect(0, 0, width, height);
      mask.restore();
    }
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha = opacity;
    ctx.shadowColor = '#031322';
    ctx.shadowBlur = 6 * scale;
    ctx.drawImage(mask.canvas, 0, 0);
    ctx.restore();
  };
}
