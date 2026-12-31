import type { PlayerTimeEvent } from '@/native/echoPlayer';
import type { PlayerCues } from './companion';
import { Expressions } from './expressions';
import { blendPose, poseAt, reactionSeconds, type Reaction, type SongReaction, type XiaoyuAction, type XiaoyuPose } from './motion';
import { MusicPulse, type MusicFrame, type Mood } from './music';

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const sleepDelay = 45;

// All animation times are monotonic seconds.
export class LiveMotion {
  private track = -1;
  private music = new MusicPulse();
  private expressions = new Expressions();
  private mood?: Mood;
  private locked = false;
  private keepSteps = false;
  private reaction?: Reaction;
  private reactionAt = -Infinity;
  private lastSwitch = -Infinity;
  private vocalUntil = 0;
  private playing = false;
  private lastStatusPlaying = false;
  private restingSince: number;
  private wakingUntil = 0;
  private quiet = false;
  private nextHop: number;
  private hopAt = -Infinity;
  private action?: XiaoyuAction;
  private changedAt = 0;
  private blendAt = 0;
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

  playback(playing: boolean, now: number, sequence?: number) {
    if (sequence !== undefined) {
      if (sequence < this.track) return;
      if (sequence !== this.track) this.music.reset();
      this.track = sequence;
    }
    if (this.playing === playing) return;
    this.playing = playing;
    if (playing) {
      if (now - this.restingSince >= sleepDelay && !this.quiet) this.wakingUntil = now + 1.95;
      this.nextHop = now + 24 + this.random() * 34;
    } else {
      this.restingSince = now;
      this.music.reset();
      this.hopAt = -Infinity;
      this.wakingUntil = this.vocalUntil = 0;
    }
  }

  preferences(quiet: boolean, singing: boolean, now: number) {
    this.quiet = quiet;
    this.vocalUntil = singing ? Infinity : Math.min(now + .38, this.vocalUntil);
    if (quiet) {
      this.hopAt = -Infinity;
      this.wakingUntil = 0;
      this.reaction = undefined;
      this.lastSwitch = -Infinity;
    }
  }

  sync(cues: PlayerCues & { playing: boolean }, quiet: boolean, now: number) {
    const bedtimeEnded = this.expressions.closing && cues.bedtime === 'off' && this.lastStatusPlaying && !cues.playing;
    this.lastStatusPlaying = cues.playing;
    this.preferences(quiet, cues.part === 'sing', now);
    if (cues.part === 'interlude' || cues.part === 'anticipate') this.vocalUntil = 0;
    this.playback(cues.playing, now);
    this.expressions.update(cues, now, quiet || this.carried);
    if (bedtimeEnded && !quiet) this.restingSince = now - sleepDelay;
    if (this.expressions.resting) {
      this.hopAt = -Infinity;
      this.wakingUntil = 0;
    }
    if (this.expressions.scrubbing || this.expressions.muted || this.expressions.closing) {
      this.reaction = undefined;
    }
  }

  meter(ev: PlayerTimeEvent, now: number) {
    if (!ev.isPlaying || ev.trackSeq < this.track) return;
    this.playback(true, now, ev.trackSeq);
    this.music.meter(ev, now);
  }

  // A decoder sequence can also change on quality upgrades and retries.
  // Only the main window knows when the actual song changes.
  react(kind: SongReaction, now: number) {
    if (this.quiet || this.carried) return;
    if (kind === 'familiar' || kind === 'rediscovery' || kind === 'morning') {
      if (this.playing && !this.expressions.resting && !this.reaction && now - this.touchAt > 2) {
        this.expressions.recognize(kind, now);
      }
      return;
    }
    this.expressions.cancel();
    if (kind === 'switch') {
      this.music.reset();
      this.vocalUntil = 0;
      if (now - this.lastSwitch < 2.2) kind = 'skip';
      this.lastSwitch = now;
    }
    if (this.expressions.scrubbing || this.expressions.muted || this.expressions.closing) return;
    if (this.reaction === kind && now - this.reactionAt < reactionSeconds[kind]) return;
    if (!this.playing) this.restingSince = now;
    this.hopAt = -Infinity;
    this.wakingUntil = 0;
    this.nextHop = now + 24 + this.random() * 34;
    this.reaction = kind;
    this.reactionAt = now;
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
    this.reaction = undefined;
    this.expressions.cancel();
    this.swing = clamp(.5 * this.swing - velocity * .00022, -.27, .27);
    this.look = undefined;
    this.hopAt = this.touchAt = -Infinity;
  }
  drop(now: number) {
    this.carried = false;
    this.landed = this.restingSince = now;
    this.nextHop = now + 30 + this.random() * 35;
  }

  private choose(now: number, music: MusicFrame): XiaoyuAction {
    if (this.reaction && now - this.reactionAt < reactionSeconds[this.reaction]) return this.reaction;
    this.reaction = undefined;
    if (!this.playing) return now - this.restingSince >= sleepDelay ? 'sleep' : 'rest';
    if (this.quiet || this.expressions.resting) return 'listen';
    if (now < this.wakingUntil) return 'wake';
    if (now - this.hopAt < 4.6) return 'hop';
    if (now < this.vocalUntil && music.level > .02) return 'sing';
    const lively = music.mood === 'bright' || music.mood === 'energetic';
    // Let an existing hop land, but don't interrupt alternating footsteps
    // with a 4.6 second excursion away from the perch.
    const hopCue = !music.bpm && !lively && music.level > .3;
    if (now >= this.nextHop && hopCue && this.expressions.canHop && !this.look && !this.carried && now - this.touchAt > 2) {
      this.hopAt = now;
      this.nextHop = now + 38 + this.random() * 51;
      return 'hop';
    }
    return lively ? 'groove' : 'listen';
  }

  frame(now: number, seed: number) {
    const dt = clamp(now - this.lastFrame, 0, .1);
    this.lastFrame = now;
    const music = this.music.read(now);
    const action = this.choose(now, music);
    const still = this.quiet || this.expressions.resting;
    const musical = !still && (action === 'listen' || action === 'groove' || action === 'sing');
    const mood = musical ? music.mood : undefined;
    const locked = musical && music.bpm > 0;
    if (action !== this.action || mood !== this.mood || locked !== this.locked) {
      this.keepSteps = locked && this.locked && (this.action === 'groove' || this.action === 'sing') &&
        (action === 'groove' || action === 'sing');
      if (action !== this.action) this.changedAt = now;
      this.action = action;
      this.mood = mood;
      this.locked = locked;
      this.blendAt = now;
      this.from = this.base;
    }
    const t = now - (this.reaction ? this.reactionAt : this.changedAt);
    const p = poseAt(action, t, seed, still ? { ...music, mood: 'calm', beat: 0 } : music);
    if (this.quiet) {
      p.lean *= .3;
      p.tail *= .23;
      p.nod *= .5;
      p.yaw *= .6;
    }
    const fade = this.reaction ? .18 : action === 'hop' ? .23 : .45;
    this.base = this.from ? blendPose(this.from, p, (now - this.blendAt) / fade, this.keepSteps) : p;
    const available = !this.quiet && !this.carried && (musical || action === 'listen' || action === 'rest');
    let pose = this.expressions.apply({ ...this.base }, now, dt, this.playing, available ? action : undefined);

    // Layer short interactions over the current action. They never restart the
    // music animation or pause clock when the pointer moves.
    const attentive = this.look && !this.reaction && action !== 'sleep' && !this.carried &&
      action !== 'hop' && !this.expressions.followingControls(now);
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
      pose = blendPose(pose, { ...pose, x: 0, shift: 0, lift: 13, squash: -.045, lean: this.swing, yaw: this.swing,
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
