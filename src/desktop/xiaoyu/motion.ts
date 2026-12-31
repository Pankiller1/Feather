// Seconds and local joint coordinates. The rig has no dependency on a window,
// player, or audio clock. A host can change actions without resetting the pose.
export const routine = [
  ['idle', 4.8], ['listen', 5.4], ['groove', 4.6], ['sing', 4.2],
  ['hop', 4.6], ['rest', 3.8], ['sleep', 5.6], ['wake', 3.6],
] as const;
export type XiaoyuAction = typeof routine[number][0];
export type Preview = XiaoyuAction | 'auto';
export const routineDuration = routine.reduce((sum, [, length]) => sum + length, 0);

const tau = Math.PI * 2;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
function ease(n: number) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
function pulse(t: number, start: number, duration: number) {
  return Math.sin(Math.PI * clamp((t - start) / duration)) ** 2;
}
function blink(t: number, seed: number) {
  const cycle = Math.floor(t / 3.7);
  const variation = Math.sin(34 * cycle + seed * 41);
  const at = 1.88 + .92 * variation;
  const local = t % 3.7;
  return 1 - Math.max(pulse(local, at, .19), variation > .5 ? pulse(local, at + .27, .15) : 0);
}

export function poseAt(action: XiaoyuAction, t: number, seed = 0) {
  const breath = Math.sin(tau * t / 3.4 + seed);
  const look = Math.sin(t * 1.1 + seed) * Math.cos(t * .45 + seed);
  const beat = tau * t / .57;
  const tap = (.5 - .5 * Math.cos(beat)) ** 2;
  const eyes = blink(t, seed);
  const p = {
    x: 0, lift: 0, squash: -.016 * breath, lean: .018 * look, yaw: -.48 + .15 * look,
    nod: -1.6 * breath, eyes, happy: 0, bill: 0, phones: 0,
    leftWing: .045 + .025 * breath, rightWing: .045 + .025 * breath,
    leftFoot: 0, rightFoot: 0, tail: .065 * Math.sin(3.5 * t + seed),
  };
  switch (action) {
    case 'idle': {
      const curious = pulse(t % 6.7, .5, 2.7);
      p.lean -= .17 * curious;
      p.yaw += .94 * curious;
      p.nod -= 4 * curious;
      p.tail -= .19 * pulse(t % 4.3, .3, .72);
      break;
    }
    case 'listen': {
      const sway = Math.sin(tau * t / 3.5);
      p.lean = .115 * sway;
      p.nod += 3.5 * Math.sin(tau * t / 1.75);
      p.eyes *= 1 - ease(t / .6) + .8 * pulse(t % 6.8, 4.9, 1.65);
      p.happy = .07;
      p.tail = .15 * sway;
      break;
    }
    case 'groove':
      p.lean = .08 * Math.sin(beat / 2);
      p.squash += .056 * tap;
      p.nod += 6 * tap;
      p.rightFoot = 6 * (.5 + .5 * Math.cos(beat));
      p.rightWing += .34 * (1 - tap);
      p.leftWing += .21 + .16 * Math.cos(beat - .8);
      p.tail = .16 * Math.sin(beat - .6);
      p.happy = .8;
      break;
    case 'sing': {
      const phrase = pulse(t % 2.2, 0, 2.2) ** .4;
      p.yaw = -.18 + .29 * Math.sin(t * 2.3);
      p.lean = .105 * Math.cos(t * 3.1);
      p.nod = -7 * phrase;
      p.eyes *= 1 - ease(phrase * 2);
      p.happy = 1;
      p.bill = phrase * (.66 + .24 * Math.cos(t * 15) + .1 * Math.sin(t * 25));
      p.leftWing = .6 + .91 * phrase + .13 * Math.cos(beat);
      p.rightWing = .47 + 1.07 * phrase + .11 * Math.cos(beat - .6);
      p.tail = -.16 * phrase;
      break;
    }
    case 'hop': {
      // Two short hops and a return to the same perch. The feet plant before
      // compression, and the body follows a parabola only while airborne.
      const local = t % 4.6;
      const forward = local < 2.3;
      const phase = local % 2.3;
      const flight = clamp((phase - .46) / .43);
      const air = 4 * flight * (1 - flight);
      const land = pulse(phase, .89, .26);
      p.x = -22 * (forward ? flight : 1 - flight);
      p.lift = 29 * air;
      p.yaw = (forward ? -.65 : .62) * pulse(phase, 0, 1.65);
      p.squash += .1 * pulse(phase, .24, .22) - .038 * air + .11 * land - .023 * pulse(phase, 1.15, .22);
      p.lean = (forward ? -.105 : .105) * air;
      p.leftWing += 1.25 * air;
      p.rightWing += 1.17 * air;
      p.leftFoot = air * 3;
      p.rightFoot = air * 6;
      p.tail -= .2 * air;
      p.eyes *= 1 - land;
      p.happy = 1;
      break;
    }
    case 'rest':
      p.phones = 1;
      p.yaw = .62 * Math.sin(1.65 * t - 1.1);
      p.lean = -.11 * p.yaw;
      p.nod += 2.5;
      p.squash += .035;
      break;
    case 'sleep':
      p.phones = 1;
      p.lean = -.095;
      p.eyes = 0;
      p.nod = 11 + 1.9 * breath;
      p.squash = .16 - .017 * breath;
      p.tail = .12 + breath * .015;
      break;
    case 'wake': {
      const up = ease((t - .2) / 1.12);
      const stretch = pulse(t, .2, 1.56);
      p.phones = 1 - ease((t - .62) / .85);
      p.squash += .16 * (1 - up) - .045 * stretch;
      p.lean -= .095 * (1 - up);
      p.nod += 11 * (1 - up) - 5 * stretch;
      p.eyes *= ease((t - 1.07) / .49);
      p.bill = .78 * stretch;
      p.leftWing += 1.37 * stretch;
      p.rightWing += 1.62 * stretch;
      break;
    }
  }
  return p;
}

export type XiaoyuPose = ReturnType<typeof poseAt>;

export function blendPose(from: XiaoyuPose, to: XiaoyuPose, progress: number): XiaoyuPose {
  if (progress >= 1) return to;
  const k = ease(progress);
  const result = { ...to };
  for (const key of Object.keys(result) as (keyof XiaoyuPose)[]) {
    result[key] = from[key] + (to[key] - from[key]) * k;
  }
  return result;
}

export function previewFrame(mode: Preview, seconds: number, seed = 0) {
  if (mode !== 'auto') return { action: mode, pose: poseAt(mode, seconds, seed) };
  let local = seconds % routineDuration;
  for (let i = 0; i < routine.length; i++) {
    const [action, duration] = routine[i];
    if (local < duration) {
      const [last, length] = routine[(i + routine.length - 1) % routine.length];
      const pose = poseAt(action, local, seed);
      return { action, pose: local >= .55 ? pose : blendPose(poseAt(last, length, seed), pose, local / .55) };
    }
    local -= duration;
  }
  return { action: 'idle' as const, pose: poseAt('idle', 0, seed) };
}
