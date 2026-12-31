import type { PlayerTimeEvent } from '@/native/echoPlayer';
import { blendPose, poseAt, type XiaoyuAction, type XiaoyuPose } from './motion';

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const sleepDelay = 45;

// All times are monotonic seconds. Metering comes from the mixer at 10 Hz.
// React to rising transients relative to the recent level, not a preset BPM.
export class LiveMotion {
  private track = -1;
  private level = 0;
  private bass = 0;
  private lastAudio = -Infinity;
  private strike = -Infinity;
  private strength = 0;
  private energeticUntil = 0;
  private vocalUntil = 0;
  private playing = false;
  private restingSince: number;
  private wakingUntil = 0;
  private quiet = false;
  private nextHop: number;
  private hopAt = -Infinity;
  private action?: XiaoyuAction;
  private changedAt = 0;
  private from?: XiaoyuPose;
  private base?: XiaoyuPose;
  private lastFrame = 0;
  private look?: [number, number];
  private interest = 0;
  private touchAt = -Infinity;
  private shy = false;
  private carried = false;
  private swing = 0;
  private grip = 0;
  private landed = -Infinity;

  constructor(now: number, private random = Math.random) {
    this.restingSince = now;
    this.nextHop = now + 24 + random() * 34;
  }

  playback(playing: boolean, now: number) {
    if (this.playing === playing) return;
    this.playing = playing;
    if (playing) {
      if (now - this.restingSince >= sleepDelay && !this.quiet) this.wakingUntil = now + 1.95;
      this.nextHop = now + 24 + this.random() * 34;
    } else {
      this.restingSince = now;
      this.hopAt = this.strike = this.lastAudio = -Infinity;
      this.wakingUntil = this.vocalUntil = this.energeticUntil = this.level = this.bass = 0;
    }
  }

  preferences(quiet: boolean, singing: boolean, now: number) {
    this.quiet = quiet;
    this.vocalUntil = singing ? Infinity : Math.min(now + .38, this.vocalUntil);
    if (quiet) {
      this.hopAt = -Infinity;
      this.wakingUntil = 0;
    }
  }

  meter(ev: PlayerTimeEvent, now: number) {
    if (!ev.isPlaying) return;
    if (this.track !== ev.trackSeq || now - this.lastAudio > 1) {
      this.level = this.bass = this.energeticUntil = 0;
      this.strike = -Infinity;
      this.track = ev.trackSeq;
    }
    this.lastAudio = now;
    const energy = clamp(ev.energy || 0);
    const bins = ev.spectrum ?? [];
    const low = clamp(((bins[0] || 0) + (bins[1] || 0) + (bins[2] || 0)) / 765);
    const rise = .65 * (energy - this.level) + .35 * (low - this.bass);
    if (energy > .055 && rise > .058 && now - this.strike > .245) {
      this.strike = now;
      this.strength = clamp(rise * 4.8);
      if (rise > .11) this.energeticUntil = now + 1.65;
    }
    this.level += .23 * (energy - this.level);
    this.bass += .28 * (low - this.bass);
    if (this.level > .3) this.energeticUntil = now + 1.65;
  }

  gaze(x?: number, y = 0) {
    this.look = x === undefined ? undefined : [clamp(x, -1), clamp(y, -1)];
  }
  touch(now: number, shy: boolean) {
    this.touchAt = this.restingSince = now;
    this.shy = shy;
  }
  carry(velocity: number) {
    this.carried = true;
    this.swing = clamp(.5 * this.swing - velocity * .00022, -.27, .27);
    this.look = undefined;
    this.hopAt = this.touchAt = -Infinity;
  }
  drop(now: number) {
    this.carried = false;
    this.landed = this.restingSince = now;
    this.nextHop = now + 30 + this.random() * 35;
  }

  private choose(now: number): XiaoyuAction {
    if (!this.playing) return now - this.restingSince >= sleepDelay ? 'sleep' : 'rest';
    if (this.quiet) return 'listen';
    if (now < this.wakingUntil) return 'wake';
    if (now - this.hopAt < 4.6) return 'hop';
    if (now < this.vocalUntil && now - this.lastAudio < .8 && this.level > .02) return 'sing';
    if (now >= this.nextHop && now - this.lastAudio < .8 && !this.look && !this.carried && now - this.touchAt > 2 && this.level > .035) {
      this.hopAt = now;
      this.nextHop = now + 38 + this.random() * 51;
      return 'hop';
    }
    if (now < this.energeticUntil) return 'groove';
    return 'listen';
  }

  frame(now: number, seed: number) {
    const dt = clamp(now - this.lastFrame, 0, .1);
    this.lastFrame = now;
    const action = this.choose(now);
    if (action !== this.action) {
      this.action = action;
      this.changedAt = now;
      this.from = this.base;
    }
    const age = now - this.changedAt;
    const t = action === 'hop' ? now - this.hopAt : age;
    const p = poseAt(action === 'groove' ? 'idle' : action, t, seed);
    const hit = now - this.strike;
    const beat = this.strength * clamp(hit / .055) * Math.exp(-hit * 6.8);
    const energy = this.level * clamp(1 - (now - this.lastAudio - .3) / .6);
    if (action === 'sing') {
      p.bill = clamp(p.bill * (.56 + energy * 1.6) + .22 * beat);
      p.nod += 4 * beat;
    } else if (action === 'groove') {
      p.lean = .065 * Math.sin(t * 3.3);
      p.nod += 12 * beat;
      p.squash += .08 * beat;
      p.rightFoot = 10 * beat;
      p.leftWing += .1 + .55 * beat;
      p.rightWing += .16 + .6 * beat;
      p.tail += .28 * beat;
      p.happy = .95;
    } else if (action === 'listen') {
      p.nod += 5 * beat + 2 * energy;
      p.tail += .18 * beat;
    }
    if (this.quiet) {
      p.lean *= .3;
      p.tail *= .23;
      p.nod *= .5;
      p.yaw *= .6;
    }
    this.base = this.from ? blendPose(this.from, p, age / (action === 'hop' ? .23 : .45)) : p;
    let pose = { ...this.base };

    // Layer short interactions over the current action. They never restart the
    // music animation or pause clock when the pointer moves.
    const attentive = this.look && action !== 'sleep' && !this.carried && action !== 'hop';
    this.interest += ((attentive ? 1 : 0) - this.interest) * (1 - Math.exp(-dt * 13));
    if (this.interest > .005) {
      const [x, y] = this.look ?? [0, 0];
      pose = blendPose(pose, { ...pose, yaw: x * .85, lean: .15 * x, nod: 7 * y,
        eyes: 1, bill: 0 }, this.interest);
    }
    const touched = now - this.touchAt;
    const span = this.shy ? 1.7 : .92;
    if (touched < span) {
      const weight = Math.min(touched / .16, (span - touched) / .35);
      const wing = this.shy ? -2.24 : .35 + .13 * Math.sin(touched * 17);
      pose = blendPose(pose, { ...pose, eyes: 0, happy: 1, bill: 0, yaw: 0,
        lean: this.shy ? .035 : -.13, squash: .09, nod: 5,
        leftWing: wing, rightWing: wing, tail: .22 * Math.sin(16 * touched) }, weight);
    }
    const after = now - this.landed;
    this.swing *= Math.exp(-dt * 5);
    this.grip = this.carried ? Math.min(1, this.grip + dt * 9) : Math.max(0, this.grip - dt * 7);
    if (this.grip > 0) {
      const kick = Math.sin(now * 15);
      pose = blendPose(pose, { ...pose, x: 0, lift: 13, squash: -.045, lean: this.swing, yaw: this.swing,
        phones: 0, eyes: 1, nod: 4, bill: .3, tail: -this.swing, leftWing: .61 + kick * .2,
        rightWing: .61 - kick * .2, leftFoot: -5 - kick * 4, rightFoot: -5 + kick * 4 }, this.grip);
    }
    if (!this.carried && after < .5) {
      const squash = Math.sin(Math.PI * clamp((after - .08) / .22)) ** 2;
      pose.squash += .11 * squash;
      pose.lift += 3.8 * Math.sin(Math.PI * clamp((after - .28) / .22));
      pose.eyes *= 1 - squash;
      pose.happy = 1;
    }
    return { action, pose };
  }
}
