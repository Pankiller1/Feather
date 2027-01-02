import type { Flight, PetSize } from './companion';
import { blendPose, ease, pulse, type XiaoyuPose } from './motion';

export function pluck(pose: XiaoyuPose, t: number, below: boolean) {
  if (t < 0 || t >= 1.1) return pose;
  const reach = pulse(t, 0, .46);
  const pull = ease((t - .21) / .19) * (1 - ease((t - .42) / .39));
  const follow = pulse(t, .32, .78);
  return blendPose(pose, {
    ...pose, lean: .22 * reach - .09 * pull, yaw: .74 * reach + .3 * pull,
    nod: 7 * reach + (below ? 7 : -10) * follow, squash: .07 * reach - .05 * pull,
    rightWing: -.58 * reach + 1.56 * pull, leftWing: .19 * pull,
    eyes: 1 - .85 * pulse(t, .19, .16),
  }, Math.min(t / .15, (1.1 - t) / .36));
}

// The idle silhouette including the tail occupies about 71% of the canvas.
// Keep enough height for two readable lines even at the smallest pet size.
export function featherSize(size: PetSize) {
  return { width: Math.round(size * .84), height: Math.round(44 + size * .1) };
}

// Both lines scroll simultaneously. Allow an extra second per 40 CSS
// pixels on the longer line, in addition to the normal reading time.
export function flightEnd(trackStart: number, lines: readonly { width: number; content: number }[]) {
  const distance = Math.max(0, ...lines.map(line => line.content - line.width));
  return trackStart + 3000 + distance * 25;
}

// A rapid skip keeps the original wing animation but gives the new text
// its own reading interval. Hold both ends before the feather drifts away.
export function lineOffset(f: Flight, now: number, width: number, content: number, reduced: boolean) {
  const overflow = content - width;
  if (width <= 0 || overflow <= 0) return 0;
  const visible = Math.max(f.start + 800, f.trackStart);
  const start = visible + 240;
  const finish = f.end - 660;
  const progress = Math.max(0, Math.min(1, (now - start) / (finish - start)));
  if (reduced) {
    // Advance by overlapping pages instead of continuously panning.
    const pages = Math.ceil(overflow / (width * .8));
    return overflow * Math.round(progress * pages) / pages;
  }
  return overflow * progress;
}

export function flightFrame(f: Flight, now: number, reduced: boolean) {
  const t = now - f.start;
  const rise = reduced ? 1 : ease((t - 400) / 400);
  const pull = reduced ? 1 : ease((t - 210) / 190);
  const drift = reduced ? 0 : Math.sin(Math.max(0, t - 800) / 495);
  const fade = ease((now - f.end + 400) / 400);
  const wind = reduced ? 0 : fade;
  const target = f.below ? 270 : 87;
  return {
    x: 152 + (f.x - 152 - 24 * (1 - pull)) * (1 - rise) + 18 * wind,
    y: target + (f.y - target + 24 * (1 - pull)) * (1 - rise) - 2 * drift - 21 * wind,
    angle: (1 - rise) * (-62 + 30 * pull) + 12 * wind,
    scale: .075 + .085 * pull + .84 * rise,
    alpha: (reduced ? 1 : pull) * (1 - fade),
    text: reduced ? 1 : ease((t - 565) / 235),
    wind,
  };
}
