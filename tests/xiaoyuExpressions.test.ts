import { describe, expect, it } from 'vitest';
import { prepareStageCues } from '@/utils/stageCues';
import {
  bedtimeAt, coverTint, daylightAt, isVocalLine, neutralCues, songPartAt, type PlayerCues,
} from '@/desktop/xiaoyu/companion';
import { LiveMotion } from '@/desktop/xiaoyu/liveMotion';

type Status = PlayerCues & { playing: boolean };

function companion(initial: Partial<Status> = {}) {
  const pet = new LiveMotion(0, () => 0);
  let status = { ...neutralCues, playing: true, ...initial };
  let tick = 0;
  const now = () => tick / 30;
  const sync = (change: Partial<Status>, quiet = false) => {
    status = { ...status, ...change };
    pet.sync(status, quiet, now());
  };
  sync({});
  let frame = pet.frame(0, .26);
  const advance = (seconds: number) => {
    const end = tick + Math.round(seconds * 30);
    while (tick < end) {
      tick++;
      frame = pet.frame(now(), .26);
    }
    return frame.pose;
  };
  return { pet, sync, advance, now };
}

describe('Xiaoyu player cues', () => {
  it('uses timed vocals, word endings and the configured lyric offset for the next breath', () => {
    const lines = prepareStageCues([
      { startMs: 0, endMs: 2000, text: 'Artist - Title' },
      { startMs: 2000, endMs: 4000, text: '作曲：A' },
      { startMs: 4000, endMs: 14500, text: 'a', words: [{ text: 'a', startMs: 4300, durationMs: 1400 }] },
      { startMs: 6000, endMs: 14000, text: '[间奏]' },
      { startMs: 14500, endMs: 18000, text: 'b' },
      { startMs: 24000, endMs: 27000, text: 'c' },
    ], 'Title', 'Artist').filter(isVocalLine);
    const range = { startMs: 14000, endMs: 19000 };
    const part = (ms: number, offset = 0) => songPartAt(lines, range, ms, 34000, offset);
    expect(part(3100)).toBe('intro');
    expect(part(4400)).toBe('music');
    expect(part(6200)).toBe('interlude');
    expect(part(12800)).toBe('interlude');
    expect(part(12800, 400)).toBe('anticipate');
    expect(part(14000)).toBe('anticipate');
    expect(part(14500)).toBe('sing');
    expect(part(19100)).toBe('interlude');
    expect(part(27500)).toBe('outro');
    expect(songPartAt(lines, null, 35000, 180000)).toBe('music');
    expect(songPartAt(lines, { startMs: 9000, endMs: 12000 }, 8000, 34000)).toBe('interlude');
  });

  it('waits for the actual word when the climax starts inside a vocal pause', () => {
    const lines = prepareStageCues([{ startMs: 4000, endMs: 10000, text: 'a b', words: [
      { startMs: 4000, durationMs: 800, text: 'a' },
      { startMs: 9000, durationMs: 1000, text: 'b' },
    ] }]);
    const range = { startMs: 8000, endMs: 16000 };
    expect(songPartAt(lines, range, 7000, 30000)).toBe('music');
    expect(songPartAt(lines, range, 8200, 30000)).toBe('anticipate');
    expect(songPartAt(lines, range, 9100, 30000)).toBe('sing');
  });

  it('keeps the beat in instrumental tracks and never predicts vocals from duration alone', () => {
    const lines = prepareStageCues([{ startMs: 0, endMs: 180000, text: '纯音乐，请欣赏' }]).filter(isVocalLine);
    const part = (ms: number) => songPartAt(lines, { startMs: 54000, endMs: 85000 }, ms, 180000);
    expect(part(1100)).toBe('intro');
    expect(part(53000)).toBe('music');
    expect(part(60000)).toBe('music');
    expect(part(175000)).toBe('outro');
    expect(songPartAt([], null, 22000, 0)).toBe('music');
  });

  it('uses local time and supports both countdown and end-of-track bedtime', () => {
    expect([5, 6, 9, 10, 21, 22].map(daylightAt)).toEqual(['night', 'morning', 'morning', 'day', 'day', 'night']);
    expect(bedtimeAt('off', 0, 0, 0)).toBe('off');
    expect(bedtimeAt('track', 0, 0, 0)).toBe('armed');
    expect(bedtimeAt('15', 61, 50000, 49000)).toBe('armed');
    expect(bedtimeAt('30', 60, 0, 0)).toBe('drowsy');
    expect(bedtimeAt('60', 10, 0, 0)).toBe('closing');
    expect(bedtimeAt('track', 0, 180000, 130000)).toBe('drowsy');
    expect(bedtimeAt('track', 0, 180000, 171000)).toBe('closing');
  });

  it('reflects the current cover smoothly and discards stale, default or invalid palettes', () => {
    const palette = { accentLight: '#ff5533', accentDark: '', artworkColors: ['#2288ee'],
      fluidColors: ['', '', '', ''] as [string, string, string, string] };
    expect(coverTint('b', 'a', palette)).toBeNull();
    expect(coverTint('', '', palette)).toBeNull();
    expect(coverTint('a', 'a', { ...palette, hasCoverColor: false })).toBeNull();
    expect(coverTint('a', 'a', { ...palette, artworkColors: ['invalid'] })).toBeNull();
    const { sync, advance } = companion();
    sync({ tint: coverTint('a', 'a', palette) });
    expect(advance(.1).tint).toBeLessThan(.3);
    expect(advance(2)).toMatchObject({ red: 34, green: 136, blue: 238 });
    sync({ tint: coverTint('a', 'a', { ...palette, artworkColors: [] }) });
    expect(advance(.1).red).toBeLessThan(100);
    expect(advance(2).red).toBeGreaterThan(250);
    sync({ tint: null });
    expect(advance(2.5).tint).toBeLessThan(.01);
  });
});

describe('Xiaoyu layered expressions', () => {
  it('smoothly handles wheel bursts, softer listening, mute, and restoring both ear cups', () => {
    const { pet, advance, sync } = companion({ volume: .3 });
    expect(advance(.5).rightWing).toBeLessThan(.5);
    pet.gaze(-1);
    advance(.4);
    for (const volume of [.4, .5, .6, .7, .8]) {
      sync({ volume });
      advance(.1);
    }
    const smile = advance(.15);
    expect(smile.rightWing).toBeGreaterThan(2);
    expect(smile.eyes).toBeLessThan(.05);
    pet.gaze();
    sync({ volume: .35 });
    expect(advance(.5).lean).toBeGreaterThan(.15);
    sync({ volume: 0, part: 'sing' });
    expect(advance(.6)).toMatchObject({ ear: 1, eyes: 1 });
    expect(advance(2.3).bill).toBe(0);
    expect(advance(.6).ear).toBe(1);
    sync({ volume: .6 });
    expect(advance(.6).ear).toBe(0);
    expect(advance(1).rightWing).toBeLessThan(1);
  });

  it('follows a reversing drag on the same side, releases smoothly and yields to touch', () => {
    const { pet, advance, sync, now } = companion();
    advance(.4);
    sync({ scrub: .97 });
    expect(advance(.45).yaw).toBeGreaterThan(.7);
    sync({ scrub: .78 });
    expect(advance(.35).yaw).toBeLessThan(-.25);
    sync({ scrub: .93 });
    const right = advance(.45);
    sync({ scrub: null });
    expect(advance(.04).yaw).toBeCloseTo(right.yaw, 1);
    expect(advance(.6).yaw).toBeLessThan(0);
    sync({ scrub: .6 });
    pet.touch(now(), true);
    expect(advance(.4).rightWing).toBeLessThan(-2);
  });

  it('recognizes familiar songs with a smile, and old songs with a surprised look first', () => {
    const { pet, advance, now } = companion();
    pet.react('familiar', now());
    expect(advance(.55)).toMatchObject({ happy: 1, eyes: 0, bill: 0 });
    expect(advance(2.3).happy).toBeLessThan(.3);
    pet.react('rediscovery', now());
    expect(advance(.4).eyes).toBe(1);
    expect(advance(.8)).toMatchObject({ happy: 1, eyes: 0 });
    pet.react('switch', now());
    expect(pet.frame(now() + .45, 0).action).toBe('switch');
  });

  it('listens closely during the intro, folds its wings in a gap, inhales and settles', () => {
    const { advance, sync } = companion({ part: 'intro' });
    expect(advance(.9).eyes).toBe(1);
    sync({ part: 'interlude' });
    expect(advance(.65)).toMatchObject({ eyes: 0, bill: 0, rightWing: -.53 });
    sync({ part: 'anticipate' });
    const breath = advance(1.4);
    expect(breath.nod).toBeLessThan(-7);
    expect(breath.squash).toBeLessThan(0);
    sync({ part: 'outro' });
    expect(advance(2).squash).toBeGreaterThan(.03);
  });

  it('yawns once on setting the timer, curls up, and sleeps on expiry but not cancellation', () => {
    const { pet, advance, sync, now } = companion();
    sync({ bedtime: 'armed' });
    expect(advance(1).bill).toBeGreaterThan(.8);
    sync({ bedtime: 'armed' });
    expect(advance(2).bill).toBe(0);
    sync({ bedtime: 'drowsy' });
    const drowsy = advance(2);
    sync({ bedtime: 'closing' });
    const closing = advance(2);
    expect(closing.squash).toBeGreaterThan(drowsy.squash);
    expect(closing.phones).toBeGreaterThan(.7);
    sync({ bedtime: 'off' });
    expect(advance(.6).phones).toBe(0);
    sync({ bedtime: 'closing' });
    advance(4);
    sync({ bedtime: 'off', playing: false });
    expect(pet.frame(now(), 0).action).toBe('sleep');
    expect(advance(.7).phones).toBe(1);
  });

  it('avoids spontaneous night hops, suppresses hidden gestures and does not replay them', () => {
    const { pet, advance, sync, now } = companion({ daylight: 'night' });
    advance(24);
    pet.meter({ currentTimeMs: 24000, durationMs: 96000, trackSeq: 1,
      sampledAt: 24000, isPlaying: true, energy: .7, spectrum: [] }, now());
    expect(pet.frame(now(), 0).action).not.toBe('hop');
    sync({ volume: .8, scrub: 1, bedtime: 'armed' }, true);
    pet.react('rediscovery', now());
    expect(advance(.5).yaw).toBeLessThan(0);
    sync({ scrub: null, volume: .2 });
    const after = advance(.5);
    expect(after.bill).toBe(0);
    expect(after.rightWing).toBeLessThan(.1);
  });
});
