import { neutralCues, type PlayerCues } from './companion';
import { blendPose, ease, pulse, type Recognition, type XiaoyuAction, type XiaoyuPose } from './motion';

type Expression = 'scrub' | 'mute' | 'louder' | 'softer' | 'yawn' | 'drowsy' | 'closing' |
  'intro' | 'interlude' | 'anticipate' | 'outro' | Recognition;

// One expression at a time over the beat. Fading from the last displayed
// pose lets a drag interrupt a smile without resetting the musical clock.
export class Expressions {
  private cues = neutralCues;
  private initialized = false;
  private volumeAt = -Infinity;
  private louder = false;
  private yawnAt = -Infinity;
  private memoryAt = -Infinity;
  private memory?: Recognition;
  private turn = 0;
  private gaze = 0;
  private current?: Expression;
  private since = 0;
  private last?: XiaoyuPose;
  private from?: XiaoyuPose;
  private tint = 0;
  private red = 0;
  private green = 0;
  private blue = 0;
  private softness = 0;

  get muted() { return this.cues.volume === 0; }
  get scrubbing() { return this.cues.scrub !== null; }
  get closing() { return this.cues.bedtime === 'closing'; }
  followingControls(now: number) {
    return this.scrubbing || now - this.volumeAt < 1.1;
  }
  get resting() {
    const { part, bedtime } = this.cues;
    return this.muted || this.scrubbing || this.closing || bedtime === 'drowsy' || part === 'outro';
  }
  get canHop() {
    return !this.resting && this.cues.daylight !== 'night' && this.cues.bedtime === 'off' &&
      this.cues.part === 'music';
  }

  update(next: PlayerCues, now: number, quiet: boolean) {
    const prev = this.cues;
    if (this.initialized && !quiet) {
      if (prev.volume !== next.volume && (Math.abs(prev.volume - next.volume) >= .001 || !next.volume)) {
        this.louder = next.volume > prev.volume;
        this.volumeAt = now;
      }
      if (prev.bedtime === 'off' && next.bedtime !== 'off') this.yawnAt = now;
    }
    if (next.bedtime === 'off') this.yawnAt = -Infinity;
    if (next.scrub !== null && next.scrub !== prev.scrub) {
      const position = 2 * next.scrub - 1;
      // Follow reversals even when both positions are on the same half.
      this.turn = prev.scrub === null ? position : .4 * position + .6 * Math.sign(next.scrub - prev.scrub);
    }
    this.cues = next;
    this.initialized = !quiet;
    if (quiet) {
      this.cancel();
      this.current = this.from = this.last = undefined;
    }
  }

  recognize(kind: Recognition, now: number) {
    this.memory = kind;
    this.memoryAt = now;
  }

  cancel() {
    this.memory = undefined;
    this.volumeAt = this.yawnAt = -Infinity;
  }

  private choose(now: number, playing: boolean): Expression | undefined {
    const { part, bedtime } = this.cues;
    if (this.scrubbing) return 'scrub';
    if (this.muted && now - this.volumeAt < 1.8) return 'mute';
    if (now - this.volumeAt < .92) return this.louder ? 'louder' : 'softer';
    if (now - this.yawnAt < 2) return 'yawn';
    if (!playing) return;
    if (bedtime === 'closing' || bedtime === 'drowsy') return bedtime;
    if (this.muted) return 'mute';
    if (this.memory && now - this.memoryAt < 2.1) return this.memory;
    if (part !== 'sing' && part !== 'music') return part;
  }

  apply(p: XiaoyuPose, now: number, dt: number, playing: boolean, action?: XiaoyuAction) {
    const next = action && this.choose(now, playing);
    // A lyric gap says nothing about whether the instruments are dancing.
    const kind = next === 'interlude' && action === 'groove' ? undefined : next;
    if (kind !== this.current) {
      this.from = this.last;
      this.current = kind;
      this.since = now;
    }
    const t = now - this.since;
    const sway = Math.sin(now * 1.85);
    const { daylight, bedtime } = this.cues;
    const soften = daylight === 'night' || bedtime !== 'off';
    this.softness += ((soften ? 1 : 0) - this.softness) * (1 - Math.exp(-dt * 2));
    if (this.softness > .001) {
      const scale = 1 - .43 * this.softness;
      p.x *= scale;
      p.shift *= scale;
      p.lift *= scale;
      p.leftFoot *= scale;
      p.rightFoot *= scale;
      p.lean *= scale;
      p.tail *= scale;
      if (playing && action) {
        p.nod = p.nod * scale + 2 * this.softness;
        p.squash *= scale;
        p.leftWing *= scale;
        p.rightWing *= scale;
      }
    }
    switch (kind) {
      case 'scrub':
        this.gaze += (this.turn - this.gaze) * (1 - Math.exp(-dt * 15));
        p.yaw = .93 * this.gaze;
        p.lean = .15 * this.gaze;
        p.nod = 5 - 4 * Math.abs(this.gaze);
        p.eyes = 1;
        p.bill = 0;
        p.tail = -.18 * this.gaze;
        break;
      case 'mute': {
        const puzzled = 1 - ease((now - this.volumeAt - 1.1) / .9);
        p.phones = 0;
        p.ear = 1;
        p.yaw = .38 * puzzled - .16;
        p.lean = .08 + .12 * puzzled + .025 * sway;
        p.eyes = .64 + .36 * puzzled - .64 * pulse(t % 5, 2.3, .32);
        p.bill = .27 * puzzled;
        p.nod = 3 - 7 * puzzled;
        p.rightWing = 2.35 * puzzled;
        break;
      }
      case 'louder':
        p.phones = 0;
        p.lean = -.1;
        p.nod = -4 + .35 * p.nod;
        p.rightWing = 2.64;
        p.eyes = 0;
        p.happy = 1;
        p.bill = .22;
        p.tail += .19 * Math.sin(t * 10);
        break;
      case 'softer':
        p.lean = .2;
        p.yaw = .36;
        p.nod = 4;
        p.eyes = 1;
        p.rightWing = .57;
        p.bill = 0;
        break;
      case 'familiar':
      case 'rediscovery':
      case 'morning': {
        const surprise = kind === 'rediscovery' ? 1 - ease((t - .46) / .45) : 0;
        const nod = pulse(t, .4, .6) + .72 * pulse(t, 1.05, .7);
        p.yaw = -.08 + .36 * surprise;
        p.lean = -.12 + .3 * surprise;
        p.eyes = surprise;
        p.happy = 1;
        p.nod = -4 - 6 * surprise + 8 * nod;
        p.bill = .43 * surprise;
        p.leftWing = -.68 + 1.23 * surprise;
        p.rightWing = kind === 'morning' ? 1.55 + .28 * Math.sin(t * 10) : p.leftWing;
        p.tail = .13 * Math.sin(t * 8);
        break;
      }
      case 'intro':
        p.lean = .13 + .045 * sway;
        p.yaw = .22 + .23 * sway;
        p.nod = -4 + .45 * p.nod;
        p.eyes = 1 - pulse(t % 4.8, 2.4, .2);
        p.bill = 0;
        break;
      case 'interlude':
        p.lean = .115 * sway;
        p.eyes = 0;
        p.happy = .22;
        p.leftWing = p.rightWing = -.53;
        p.bill = 0;
        break;
      case 'anticipate': {
        const inhale = ease(t / 1.3);
        p.nod = 3 - 12 * inhale;
        p.squash = .035 - .09 * inhale;
        p.eyes = 1 - inhale;
        p.happy = .9;
        p.leftWing = p.rightWing = .08 + .62 * inhale;
        p.bill = .15 * inhale;
        break;
      }
      case 'outro':
      case 'drowsy':
      case 'closing': {
        const depth = kind === 'closing' ? .95 : kind === 'drowsy' ? .57 : .35;
        p.lean = -.09 * depth + .055 * sway * (1 - depth);
        p.eyes = 0;
        p.happy = .38 * (1 - depth);
        p.bill = 0;
        p.nod = depth * 10 + 1.5 * sway;
        p.squash = depth * .15 + .013 * sway;
        p.leftWing = p.rightWing = -.32 - .45 * depth;
        p.tail *= 1 - depth;
        p.phones = .8 * ease((depth - .55) / .4);
        break;
      }
      case 'yawn': {
        const stretch = pulse(t, 0, 1.95);
        p.nod = 4 - 12 * stretch;
        p.squash = .06 - .105 * stretch;
        p.eyes = 0;
        p.happy = 0;
        p.bill = .91 * stretch;
        p.leftWing = .93 * stretch;
        p.rightWing = 1.42 * stretch;
        break;
      }
    }
    const fade = kind === 'scrub' ? .14 : kind === 'closing' || kind === 'outro' || kind === 'drowsy' ? 1.6 : .32;
    if (this.from && t < fade) p = blendPose(this.from, p, t / fade, action === 'groove' || action === 'sing');
    this.last = p;
    this.reflect(p, dt);
    return p;
  }

  private reflect(p: XiaoyuPose, dt: number) {
    const color = this.cues.tint;
    const k = 1 - Math.exp(-dt * 2.2);
    if (color !== null) {
      const mix = this.tint < .001 ? 1 : k;
      this.red += ((color >> 16) - this.red) * mix;
      this.green += (((color >> 8) & 255) - this.green) * mix;
      this.blue += ((color & 255) - this.blue) * mix;
    }
    this.tint += ((color === null ? 0 : 1) - this.tint) * k;
    p.tint = this.tint;
    p.red = this.red;
    p.green = this.green;
    p.blue = this.blue;
  }
}
