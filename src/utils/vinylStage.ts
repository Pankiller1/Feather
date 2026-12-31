import type { LyricLine } from '@/types/music';
import { findActiveLyricIndex } from './lyricClock';

// The deck is drawn in a 1000 × 1000 viewBox. The cartridge follows a
// fixed-length arc from the pivot (1060, 160) to the playing grooves.
const pivotDistance = Math.hypot(560, 340);
const centerAngle = Math.atan2(560, 340);
const armLength = 640;
const rad = Math.PI / 180;
// Standard LP speed, 33 1/3 rpm. Pitch follows the *hand*, independently
// of the deliberately slower idle rotation of the artwork.
export const vinylTurnMs = 1800;

export function vinylArmAngle(progress: number, playing: boolean): number {
  if (!playing) return -4;
  const ratio = Number.isFinite(progress) ? Math.max(0, Math.min(progress, 1)) : 0;
  const radius = 460 - 258 * ratio;
  const cos = (pivotDistance ** 2 + armLength ** 2 - radius ** 2) / (2 * pivotDistance * armLength);
  return (centerAngle - Math.acos(cos)) * 180 / Math.PI;
}

export function vinylNeedleTarget(angle: number) {
  const outer = vinylArmAngle(0, true);
  const inner = vinylArmAngle(1, true);
  const a = Math.max(-4, Math.min(inner, angle));
  const radius = Math.hypot(560 - Math.sin(a * rad) * armLength, -340 + Math.cos(a * rad) * armLength);
  return {
    angle: a,
    parked: a < outer - 7,
    progress: Math.max(0, Math.min(1, (460 - radius) / 258)),
  };
}

export function vinylPointerAngle(x: number, y: number) {
  return Math.atan2(1060 - x, y - 160) / rad;
}

export function vinylSwipe(dx: number, dy: number, width: number) {
  if (Math.abs(dx) < Math.max(28, width * .14) || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export function createVinylTurn(ms: number, duration: number, x: number, y: number, at: number) {
  const angle = (x: number, y: number) => {
    const r = Math.hypot(x - 500, y - 500);
    return r < 125 || r > 740 ? null : Math.atan2(y - 500, x - 500);
  };
  let last = angle(x, y);
  let velocity = 0;
  let time = ms;
  let degrees = 0;
  function advance(delta: number) {
    const next = Math.max(0, Math.min(duration, time + delta * vinylTurnMs / 360));
    degrees += (next - time) * 360 / vinylTurnMs;
    time = next;
    return { ms: next, degrees, velocity };
  }
  return {
    move(x: number, y: number, now: number) {
      const next = angle(x, y);
      const diff = next === null || last === null ? 0 : next - last;
      last = next;
      const delta = Math.atan2(Math.sin(diff), Math.cos(diff)) / rad;
      // Re-anchor after a trip through the spindle or outside the record.
      if (!delta || Math.abs(delta) > 120) {
        if (next === null || Math.abs(delta) > 120) velocity = 0;
        return advance(0);
      }
      const dt = Math.max(4, now - at);
      const speed = Math.max(-1.6, Math.min(1.6, delta / dt));
      velocity = dt > 75 || speed * velocity <= 0 ? speed : .6 * speed + .4 * velocity;
      at = now;
      return advance(delta);
    },
    coast(now: number) {
      if (now - at > 65 || Math.abs(velocity) < .32) return null;
      const initialSpeed = velocity;
      let elapsed = 0;
      return (stamp: number) => {
        const t = Math.min(280, Math.max(elapsed, stamp - now));
        velocity = initialSpeed * (1 - t / 280) ** 2;
        const delta = initialSpeed * 280 / 3 * ((1 - elapsed / 280) ** 3 - (1 - t / 280) ** 3);
        elapsed = t;
        const state = advance(delta);
        return { ...state, done: t === 280 || time <= 0 || time >= duration };
      };
    },
  };
}

export function currentVinylLyric(lines: readonly LyricLine[], timeMs: number): LyricLine | null {
  const line = lines[findActiveLyricIndex(lines, timeMs)];
  if (!line?.text.trim()) return null;
  // Keep untimed LRC lines until the next cue, but let the deck breathe in instrumental gaps.
  if (line.endMs > line.startMs && timeMs > line.endMs + 1200) return null;
  return line;
}
