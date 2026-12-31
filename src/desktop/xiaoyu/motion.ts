import type { MusicFrame } from './music';

export const reactionSeconds = { switch: 1.55, skip: 1.7, favorite: 1.65, encore: 1.8 };
export type Reaction = keyof typeof reactionSeconds;
export type Recognition = 'familiar' | 'rediscovery' | 'morning';
export type SongReaction = Reaction | Recognition;

// The preview repeats each short reaction twice.
export const routine = [
  ['idle', 4.8], ['listen', 5.4], ['groove', 4.6], ['sing', 4.2],
  ['switch', reactionSeconds.switch * 2], ['skip', reactionSeconds.skip * 2],
  ['favorite', reactionSeconds.favorite * 2], ['encore', reactionSeconds.encore * 2],
  ['hop', 4.6], ['rest', 3.8], ['sleep', 5.6], ['wake', 3.6],
] as const;
export type XiaoyuAction = typeof routine[number][0];
export type Preview = XiaoyuAction | 'auto';
export const routineDuration = routine.reduce((sum, [, length]) => sum + length, 0);

const tau = Math.PI * 2;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function ease(n: number) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
export function pulse(t: number, start: number, duration: number) {
  return Math.sin(Math.PI * clamp((t - start) / duration)) ** 2;
}
function blink(t: number, seed: number) {
  const cycle = Math.floor(t / 3.7);
  const variation = Math.sin(34 * cycle + seed * 41);
  const at = 1.88 + .92 * variation;
  const local = t % 3.7;
  return 1 - Math.max(pulse(local, at, .19), variation > .5 ? pulse(local, at + .27, .15) : 0);
}

export function poseAt(action: XiaoyuAction, t: number, seed = 0, music?: MusicFrame) {
  const breath = Math.sin(tau * t / 3.4 + seed);
  const look = Math.sin(t * 1.1 + seed) * Math.cos(t * .45 + seed);
  // Only the settings preview has a metronome. Live accents come from the mixer.
  const phase = music ? music.phase : t / (action === 'listen' ? .92 : .46);
  const tap = music ? music.beat : (.5 + .5 * Math.cos(tau * (phase - .11))) ** 3;
  const energetic = music ? music.mood === 'energetic' : action === 'groove';
  const eyes = blink(t, seed);
  const p = {
    x: 0, shift: 0, lift: 0, squash: -.016 * breath, lean: .018 * look, yaw: -.48 + .15 * look,
    nod: -1.6 * breath, eyes, happy: 0, bill: 0, phones: 0,
    ear: 0, tint: 0, red: 0, green: 0, blue: 0,
    leftWing: .045 + .025 * breath, rightWing: .045 + .025 * breath, heart: 0, heartRise: 0,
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
      const tender = !music || music.mood === 'tender';
      const sway = Math.sin(tau * (tender ? phase / 4 : t / 4.9));
      const tilt = pulse(t % 7.4, 4.7, 2.2);
      p.lean = (tender ? .145 : .078) * sway - .085 * tilt;
      p.yaw += .23 * sway + .36 * tilt;
      p.nod += 2.3 * Math.sin(tau * t / 2.2) + 5 * tap - 3 * tilt;
      p.eyes *= 1 - ease(t / .65) + (tender ? .25 : 1) * tilt;
      p.happy = .12;
      p.tail = .14 * sway + .09 * tap;
      if (tender) {
        p.leftWing -= .59 + .1 * sway;
        p.rightWing -= .54 - .1 * sway;
      }
      break;
    }
    case 'groove': {
      const accent = energetic ? pulse(phase % 4, .18, .72) * (music?.stride ?? 1) : 0;
      // Relax the wings and eyelids as the steps turn into smaller taps.
      // Keep the nod and weight transfer on the same beat throughout.
      const soften = music?.bpm ? ease((.65 - music.stride) / .5) : 0;
      p.nod += (energetic ? 11 : 7) * tap - 3 * accent;
      const fan = (energetic ? .32 : .13) + (energetic ? .63 : .38) * tap + .43 * accent - .28 * soften;
      p.rightWing += fan;
      p.leftWing += fan;
      p.tail += .21 * tap;
      p.eyes *= 1 - .8 * soften;
      p.happy = .95 - .55 * soften;
      break;
    }
    case 'sing': {
      const phrase = pulse(t % 2.2, 0, 2.2) ** .4;
      p.yaw = -.18 + .29 * Math.sin(t * 2.3);
      p.lean = .105 * Math.cos(music && !music.bpm ? t * 2.1 : Math.PI * phase / 2);
      p.nod = -9 * phrase + 5 * tap;
      p.eyes *= 1 - ease(phrase * 2);
      p.happy = 1;
      const voice = music ? .56 + music.level * 1.6 : 1;
      p.bill = clamp(voice * phrase * (.66 + .24 * Math.cos(t * 15) + .1 * Math.sin(t * 25)) + .22 * tap);
      const flutter = (energetic ? .36 : .2) * tap;
      p.leftWing = .5 + .86 * phrase + flutter;
      p.rightWing = .44 + .98 * phrase + flutter;
      p.tail = -.16 * phrase;
      break;
    }
    case 'switch': {
      const local = t % reactionSeconds.switch;
      const perk = pulse(local, 0, .68);
      const listen = ease((local - .24) / .41) * (1 - ease((local - 1) / .5));
      p.eyes = 1 - pulse(local, .13, .13);
      p.lean += .22 * listen;
      p.yaw += .95 * listen;
      p.nod -= 9 * perk + 2 * listen;
      p.squash -= .058 * perk;
      p.bill = .32 * perk;
      p.rightWing += 2.72 * listen;
      p.leftWing += .32 * perk;
      p.tail += .28 * pulse(local, .2, .62);
      break;
    }
    case 'skip': {
      const local = t % reactionSeconds.skip;
      const shrug = pulse(local, .05, 1.58) ** .56;
      const turn = pulse(local, .04, .71) - pulse(local, .62, .86);
      p.eyes = 1 - pulse(local, .59, .15);
      p.lean += .22 * turn;
      p.yaw += .44 * shrug + .91 * turn;
      p.nod -= 5 * shrug;
      p.bill = .38 * shrug;
      p.leftWing += .94 * shrug + .25 * turn;
      p.rightWing += .94 * shrug - .25 * turn;
      p.tail -= .26 * turn;
      break;
    }
    case 'favorite': {
      const local = t % reactionSeconds.favorite;
      const flight = clamp((local - .3) / .45);
      const air = 4 * flight * (1 - flight);
      const delight = pulse(local, .16, 1.4) ** .38;
      p.lift = 23 * air;
      p.squash += .105 * (pulse(local, .08, .22) + pulse(local, .75, .28)) - .04 * air;
      p.eyes *= 1 - ease(delight * 1.55);
      p.happy = 1;
      p.nod -= 6 * air;
      p.bill = .65 * air;
      p.leftWing += 1.4 * air;
      p.rightWing += 1.55 * air;
      p.heart = ease((local - .31) / .24) * (1 - ease((local - 1.09) / .48));
      p.heartRise = clamp((local - .31) / 1.26) * (1 - ease((local - 1.57) / .08));
      break;
    }
    case 'encore': {
      const local = t % reactionSeconds.encore;
      const chirp = pulse(local, .26, .38) + pulse(local, .73, .53);
      const smile = pulse(local, .12, 1.58) ** .5;
      p.lean -= .15 * smile;
      p.yaw += .42 * smile;
      p.eyes *= 1 - ease(smile * 1.8);
      p.happy = 1;
      p.nod -= 7 * chirp;
      p.bill = .72 * chirp;
      p.leftWing += .46 * smile + .5 * chirp;
      p.rightWing += .46 * smile + .5 * chirp;
      p.tail += .26 * chirp;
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
  // The voice follows the lyric, the legs follow the same continuous beat
  // through verses, instrumental breaks and choruses. Land at the next beat.
  if ((action === 'groove' || action === 'sing') &&
      (!music || music.mood === 'bright' || energetic)) {
    const locked = !music || music.bpm > 0;
    const stride = locked ? music?.stride ?? 1 : tap;
    const k = phase % 1;
    const arc = locked ? ease(k / .28) * (1 - ease((k - .43) / .55)) : 1;
    const right = !locked || Math.floor(phase) % 2 === 0;
    const side = (locked ? Math.sin(Math.PI * phase) : 1) * stride;
    const step = (energetic ? 25 : 20) * stride * arc;
    if (right) p.rightFoot = step;
    else p.leftFoot = step;
    p.shift = (energetic ? -8 : -6) * side;
    p.lean -= (action === 'sing' ? .062 : energetic ? .13 : .095) * side;
    p.squash += (energetic ? .078 : .052) * tap - .032 * arc * stride;
    p.yaw += .24 * side;
    p.leftWing += .18 * side;
    p.rightWing -= .18 * side;
    p.tail += .19 * side;
  }
  return p;
}

export type XiaoyuPose = ReturnType<typeof poseAt>;

export function blendPose(from: XiaoyuPose, to: XiaoyuPose, progress: number, keepSteps = false): XiaoyuPose {
  if (progress >= 1) return to;
  const k = ease(progress);
  const result = { ...to };
  for (const key of Object.keys(result) as (keyof XiaoyuPose)[]) {
    // A change of expression shouldn't crossfade two opposite planted feet.
    if (keepSteps && (key === 'leftFoot' || key === 'rightFoot' || key === 'shift')) continue;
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
