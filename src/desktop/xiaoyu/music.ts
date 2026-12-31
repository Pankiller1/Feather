import type { PlayerTimeEvent } from '@/native/echoPlayer';

export type Mood = 'calm' | 'tender' | 'bright' | 'energetic';
const unit = (v: number) => Math.max(0, Math.min(1, v));

function smooth(value: number) {
  const t = unit(value);
  return t * t * (3 - 2 * t);
}

interface Accent {
  at: number;
  bassKick: boolean;
  power: number;
}

// Fit the recent attacks to a beat grid. The desktop meter runs at ~10 Hz,
// so a 128 BPM pulse will produce both 400 and 500 ms intervals. Reward
// coverage as well as alignment to avoid locking to double/half time.
function beatPeriod(hits: Accent[], weak: number[]) {
  if (hits.length < 4) return 0;
  const end = hits[hits.length - 1].at;
  // A quiet fill between two kicks should cost less than missing a kick.
  // Compare against this mix so a quietly mastered song works just as well.
  const mean = hits.reduce((sum, hit) => sum + hit.power, 0) / hits.length;
  const weights = hits.map(hit => Math.max(.3, 1 - 3 * unit(1 - hit.power / mean)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let best = 0, period = 0;
  for (let ticks = 30; ticks <= 120; ticks++) {
    const step = ticks / 100;
    const tolerance = Math.min(.115, step * .26);
    let matched = 0, weight = 0, last = -1, bestAtBeat = 0;
    for (let i = 0; i < hits.length; i++) {
      const age = end - hits[i].at;
      const index = Math.round(age / step);
      const error = Math.abs(age - index * step) / tolerance;
      if (error > 1) continue;
      // Give each beat credit for at most one onset, even for a double hit.
      if (last !== index) {
        last = index;
        bestAtBeat = 0;
        matched++;
      }
      const credit = (1 + weights[i]) * (1 - .48 * error * error);
      weight += Math.max(0, credit - bestAtBeat);
      bestAtBeat = Math.max(bestAtBeat, credit);
    }
    const expected = 1 + Math.round((end - hits[0].at) / step);
    const score = weight / (total + expected);
    // Very fast grids have only three samples per beat. Demand a closer
    // match there so uneven accents do not look like rapid footwork.
    const threshold = step < .36 ? .84 : step < .46 ? .80 : .76;
    if (matched >= 4 && score > best && score > threshold) {
      best = score;
      period = step;
    }
  }
  // A 128 BPM arrangement can have only 64 prominent accents per minute.
  // Require repeated midpoints or a run of distinct bass-dominated kicks.
  // Equally spaced broadband pulses alone are equally plausible slow music.
  if (period >= .73 && period <= 1.04) {
    let between = 0, kicks = 0;
    for (const hit of hits) {
      if (hit.bassKick) kicks++;
      if (hit.at !== end && weak.some(t => Math.abs(t - hit.at - period / 2) < .105)) between++;
    }
    if ((between >= 3 && between >= (hits.length - 1) * .7 && between >= weak.length * .5) ||
        kicks >= hits.length * .8) return period / 2;
  }
  return period;
}

// A short run of kicks can restore the old phase before a fill has aged
// out of the full window. Check each of the four preceding beat positions.
// Limit extra hits so a dense roll cannot match every possible tempo.
function confirmsPulse(hits: Accent[], period: number) {
  const end = hits[hits.length - 1].at;
  const tolerance = Math.min(.095, period * .23);
  const recent = hits.filter(hit => end - hit.at <= 4 * period + tolerance);
  if (recent.length < 5 || recent.length > 8) return false;
  for (let i = 1; i <= 4; i++) {
    if (!recent.some(hit => Math.abs(end - hit.at - i * period) <= tolerance)) return false;
  }
  return true;
}

export class MusicPulse {
  private lastSample = -Infinity;
  private lastPosition = 0;
  private lastAudio = -Infinity;
  private lastAudible = -Infinity;
  private previous = 0;
  private level = 0;
  private bass = 0;
  private treble = 0;
  private hits: Accent[] = [];
  private weak: number[] = [];
  private strike = -Infinity;
  private strength = 0;
  private drive = 0;
  private period = 0;
  private candidate = 0;
  private repeats = 0;
  private anchor = -Infinity;
  private lastFit = -Infinity;
  private lastAccent = -Infinity;
  private confirmations = 0;
  private recoveryFrom = 1;
  private beatIndex = 0;
  private mood: Mood = 'calm';

  reset() {
    this.lastSample = this.lastAudio = this.lastAudible = -Infinity;
    this.level = 0;
    this.releaseBeat();
  }

  private releaseBeat() {
    this.strike = this.anchor = this.lastFit = this.lastAccent = -Infinity;
    this.repeats = this.confirmations = 0;
    this.recoveryFrom = 1;
    this.strength = this.period = this.candidate = this.drive = this.beatIndex = 0;
    this.hits.length = this.weak.length = 0;
    this.mood = 'calm';
  }

  meter(ev: PlayerTimeEvent, now: number) {
    // Use native sample times for tempo, and the webview's monotonic clock
    // for animation. A seek or suspended webview starts a fresh observation.
    const time = ev.sampledAt > 0 ? ev.sampledAt / 1000 : now;
    const jump = ev.currentTimeMs - this.lastPosition;
    const peaks = ev.rhythmPeaks;
    const energy = unit(Math.max(ev.energy || 0, peaks?.[0] || 0));
    const bins = ev.spectrum ?? [];
    const band = (i: number) => unit(((bins[i] || 0) + (bins[i + 1] || 0) + (bins[i + 2] || 0)) / 765);
    const low = Math.max(band(0), peaks?.[1] || 0);
    const high = Math.max(band(9), peaks?.[2] || 0);
    if (now - this.lastAudio > 1 || time - this.lastSample > 1 || time < this.lastSample ||
        jump < -300 || jump > 1000) {
      this.reset();
      this.level = this.previous = energy;
      this.bass = low;
      this.treble = high;
    }
    this.lastSample = time;
    this.lastPosition = ev.currentTimeMs;
    this.lastAudio = now;
    if (energy > .005) this.lastAudible = now;

    // Relative changes let a soft, quick track keep its pulse. A sustained
    // loud chord, on the other hand, should not make Xiaoyu dance.
    const rise = (energy - .65 * this.previous - .35 * this.level) / (.012 + energy);
    const kick = (low - this.bass) / (.06 + low);
    const snap = (high - this.treble) / (.09 + high);
    // A hi-hat between kicks should not steal the next downbeat. Give
    // treble accents weight only if the bass or overall level rose too.
    const accent = rise > .09 || kick > .10 ? .55 * snap + .3 * rise : 0;
    const attack = Math.max(.68 * rise + .32 * kick, .76 * kick, accent);
    const contrast = Math.max(kick, (energy - this.previous) / (.012 + energy));
    const interval = time - (this.hits.at(-1)?.at ?? -Infinity);
    const strong = energy > .006 && attack > .11 && interval > .17;
    const weak = energy > .006 && contrast > .07;
    if (strong || weak) {
      this.recoveryFrom = this.established ? this.strideScale(now) : 1;
      this.lastAccent = now;
    }
    if (strong) {
      const bassKick = kick > .4 && kick > snap * 1.5 && low > Math.max(.2, 1.25 * high);
      this.hits.push({ at: time, bassKick, power: energy + .2 * low });
      while (this.hits.length > 14 || time - this.hits[0].at > 6) this.hits.shift();
      while (this.weak.length && this.weak[0] < this.hits[0].at) this.weak.shift();
      this.strike = now;
      this.strength = unit(attack * 2);
      const punch = .8 * unit(attack) + .2 * low / (.05 + low + high);
      this.drive += (punch - this.drive) * (this.hits.length === 1 ? 1 : .35);

      this.followBeat(beatPeriod(this.hits, this.weak), now, true);
      // Before the tempo settles, respond to a distinct kick or a pair of
      // quick attacks without mistaking every loud opening chord for a beat.
      if (!this.period) {
        if (this.hits.length > 5) this.mood = 'calm';
        else if (attack > .46 && (interval < .67 || kick > rise + .45)) this.mood = 'bright';
      }
    } else if (weak) {
      if (interval > .17) {
        this.weak.push(time);
        if (this.weak.length > 64) this.weak.shift();
      }
      // A vocal accent just before a kick can consume the 170 ms onset
      // window. The kick can still confirm a predicted beat, never start one.
      if (this.established && Math.max(attack, kick) > .10) this.followBeat(0, now, false);
    }
    this.previous = energy;
    this.level += .23 * (energy - this.level);
    this.bass = low;
    this.treble = high;
  }

  private get established() {
    return this.confirmations >= 4 && this.period <= .70;
  }

  private followBeat(step: number, now: number, strong: boolean) {
    // Require one extra estimate to replace a settled tempo or start a
    // fast subdivision. A single syncopated note can look like double time.
    if (strong) {
      this.repeats = step > 0 && Math.abs(step - this.candidate) < .05 ? this.repeats + 1 : 1;
      this.candidate = step;
    }
    const stable = step > 0 && this.repeats >= (this.established || step < .45 ? 3 : 2);
    const follow = this.period > 0 && Math.abs(step - this.period) < (this.established ? .045 : .07);
    if (this.period && (!stable || follow)) {
      const age = now - this.anchor;
      const beats = Math.round(age / this.period);
      const error = age - beats * this.period;
      const confirmed = follow || (strong && this.established && Math.abs(error) < .35 * this.period &&
        confirmsPulse(this.hits, this.period));
      if (!confirmed) {
        if (beats < 1 || Math.abs(error) > Math.min(.11, this.period * .23)) return;
        if (!this.established && now - this.lastFit > 1.55) return;
      }
      this.beatIndex += beats;
      // Limit phase corrections near foot contact. A weak accent only
      // supports the predicted beat, it can't change the phase or tempo.
      const correction = (confirmed ? .46 : strong ? .15 : 0) * Math.max(-.14, Math.min(.14, error));
      this.anchor += beats * this.period + correction;
      if (follow) this.period += (this.established ? .17 : .44) * (step - this.period);
      if (!confirmed) return;
      this.confirmations++;
    } else if (stable) {
      this.beatIndex = 0;
      this.anchor = now;
      this.period = step;
      this.confirmations = 1;
      this.recoveryFrom = 1;
    } else return;
    this.lastFit = now;
    // Hysteresis keeps a phrase near the boundary in the same pose.
    if (this.period > (this.mood === 'tender' ? .64 : .70)) this.mood = 'tender';
    else if (this.period < .57 && this.drive > (this.mood === 'energetic' ? .48 : .58)) this.mood = 'energetic';
    else this.mood = 'bright';
  }

  private releaseAt() {
    if (!this.established) return this.anchor + Math.min(2.6, 4.5 * this.period);
    // At most ten beats through an active fill. An unchanging signal gets
    // less time, and isolated onsets cannot substitute for a repeated pulse.
    return Math.min(this.anchor + Math.min(5, 10 * this.period), this.lastAccent + 2.9, this.lastFit + 6.5);
  }

  private strideScale(now: number) {
    const p = this.period;
    if (!p) return 0;
    const elapsed = now - this.anchor;
    const remaining = this.releaseAt() - now;
    if (!this.established) return unit(remaining / (Math.min(2.6, 4.5 * p) - 1.75 * p));
    // Two full steps, then smaller toe taps while the accompaniment is
    // active. A sustained chord or quiet passage gets a shorter release.
    const coast = 1 - .54 * smooth((elapsed / p - 2) / 2.5);
    const recover = this.recoveryFrom + (1 - this.recoveryFrom) * smooth((now - this.lastAccent) / .26);
    return Math.min(coast * smooth(remaining / (2 * p)), recover);
  }

  read(now: number) {
    const age = now - this.strike;
    const level = this.level * unit(1 - (now - this.lastAudio - .3) / .5);
    if (this.hits.length && (level < .005 || now - this.lastAudible > .65 ||
        (this.period ? now >= this.releaseAt() : age > 1.35))) {
      this.releaseBeat();
    }
    const hit = this.strength * unit(age / .055) * Math.exp(-age * 6.8);
    const phase = this.period ? this.beatIndex + (now - this.anchor) / this.period : 0;
    // Keep the phase moving across short breaks. Let the *size* of each
    // step fade separately from the quick accent at ground contact.
    const stride = (.66 + .34 * unit(this.drive * 1.45)) * this.strideScale(now);
    const cycle = (.5 + .5 * Math.cos(2 * Math.PI * (phase - .09))) ** 2;
    const beat = this.period ? .22 * hit + .78 * cycle * stride : hit;
    return { mood: this.mood, level, beat, phase, stride, bpm: this.period ? 60 / this.period : 0 };
  }
}

export type MusicFrame = ReturnType<MusicPulse['read']>;
