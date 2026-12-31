import { createPinia, setActivePinia } from 'pinia';
import { effectScope, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveMotion } from '@/desktop/xiaoyu/liveMotion';
import { neutralCues } from '@/desktop/xiaoyu/companion';
import { MusicPulse } from '@/desktop/xiaoyu/music';
import { useSongReactions } from '@/desktop/xiaoyu/useSongReactions';
import { echoPlayer } from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore } from '@/stores/stats';

function sample(tick: number, energy: number, trackSeq = 1) {
  return {
    currentTimeMs: tick * 100, durationMs: 180_000, sampledAt: 1_700_000_000_000 + tick * 100,
    trackSeq, isPlaying: true, energy, spectrum: Array(16).fill(Math.round(energy * 255)),
  };
}

// Sample at the native meter's 10 Hz rate, including non-integer beat intervals.
function pulse(tick: number, bpm: number, peak: number, omitEvery = 0) {
  const beat = Math.floor(tick * bpm / 600);
  const hit = beat > Math.floor((tick - 1) * bpm / 600) && (!omitEvery || beat % omitEvery);
  return sample(tick, hit ? peak : .035);
}

// A compressed mix can have a clear pulse with only modest variations in
// RMS and bass, or a short kick that falls entirely between 100ms snapshots.
function dance(tick: number, pattern: 'dense' | 'short' | 'half' | 'weak' = 'dense') {
  const beat = Math.floor(tick * 128 / 600);
  const hit = beat > Math.floor((tick - 1) * 128 / 600);
  const strong = hit && beat % 2 === 0;
  if (pattern === 'short') {
    const peaks: [number, number, number] = hit ? [.35, .56, .2] : [.14, .22, .2];
    return { ...sample(tick, .1), rhythmPeaks: peaks };
  }
  if (pattern === 'weak') return sample(tick, strong ? .32 : hit ? .089 : .08);
  const bass = pattern === 'half' ? (strong ? 107 : 9) : hit ? 136 : 115;
  const energy = pattern === 'half' ? (strong ? .42 : .035) : hit ? .34 : .28;
  return { ...sample(tick, energy), spectrum: [bass, bass, bass, ...Array(13).fill(60)] };
}

describe('Xiaoyu music response', () => {
  it.each([
    [60, .08, 'tender'], [60, .42, 'tender'], [75, .08, 'tender'],
    [100, .08, 'bright'], [128, .42, 'energetic'], [150, .08, 'bright'], [150, .42, 'energetic'],
  ] as const)('recognizes %i BPM at peak %f as %s', (bpm, peak, mood) => {
    const music = new MusicPulse();
    for (let i = 0; i <= 100; i++) music.meter(pulse(i, bpm, peak), i / 10 + (i % 3) * .01);
    const state = music.read(10.05);
    expect(Math.abs(state.bpm - bpm)).toBeLessThan(3);
    expect(state.mood).toBe(mood);
  });

  it.each(['dense', 'short', 'half', 'weak'] as const)('recovers 128 BPM on %s dance beats', pattern => {
    const music = new MusicPulse();
    for (let i = 0; i <= 150; i++) {
      music.meter(dance(i, pattern), i / 10);
      const state = music.read(i / 10);
      if (i >= 65) {
        expect(Math.abs(state.bpm - 128)).toBeLessThan(4);
        expect(['bright', 'energetic']).toContain(state.mood);
      }
    }
  });

  it('does not double ordinary slow accents or promote background flutter to a beat', () => {
    const slow = new MusicPulse(), flutter = new MusicPulse();
    for (let i = 0; i <= 140; i++) {
      slow.meter(pulse(i, 64, .44), i / 10);
      flutter.meter(sample(i, .3 + .012 * Math.sin(i * 1.9)), i / 10);
    }
    expect(slow.read(14).mood).toBe('tender');
    expect(flutter.read(14)).toMatchObject({ bpm: 0, mood: 'calm' });
  });

  it('keeps the downbeat under offbeat hi-hats and variations in native sample time', () => {
    const music = new MusicPulse();
    let ms = 0, last = 0;
    for (let i = 0; i < 190; i++) {
      ms += 100 + (i * 7) % 10;
      const phase = ms * 128 / 60000;
      const kick = Math.floor(phase) > Math.floor(last);
      const hat = Math.floor(phase + .5) > Math.floor(last + .5);
      last = phase;
      const bass = kick ? 148 : 65;
      const high = hat ? 110 : 48;
      music.meter({ ...sample(i, kick ? .31 : .15), sampledAt: 1700000000000 + ms, currentTimeMs: ms,
        spectrum: [bass, bass, bass, 0, 0, 0, 0, 0, 0, high, high, high] }, ms / 1000);
      const state = music.read(ms / 1000);
      if (i > 60) expect(Math.abs(state.bpm - 128)).toBeLessThan(4);
    }
  });

  it('keeps the feet in phase across the breath and chorus, then settles on mute or quiet mode', () => {
    const dancers = [new LiveMotion(0), new LiveMotion(0)];
    for (const pet of dancers) pet.sync({ ...neutralCues, playing: true }, false, 0);
    for (let i = 0; i < 360; i++) {
      const t = i / 30;
      if (i === 121 || i === 163 || i === 249) {
        const part = i === 121 ? 'anticipate' : i === 163 ? 'sing' : 'interlude';
        dancers[1].sync({ ...neutralCues, playing: true, part }, false, t);
      }
      if (i === 300) {
        dancers[0].sync({ ...neutralCues, playing: true, volume: 0 }, false, t);
        dancers[1].sync({ ...neutralCues, playing: true, part: 'sing' }, true, t);
      }
      const [one, two] = dancers.map(pet => {
        if (i % 3 === 0) pet.meter(dance(i / 3), t);
        return pet.frame(t, .42).pose;
      });
      if (i < 300) {
        expect(two.leftFoot).toBeCloseTo(one.leftFoot);
        expect(two.rightFoot).toBeCloseTo(one.rightFoot);
      } else if (i >= 318) {
        for (const pose of [one, two]) expect(pose.leftFoot + pose.rightFoot).toBe(0);
      }
    }
  });

  it('carries alternating steps through two missing beats and fades out without inventing a new tempo', () => {
    const music = new MusicPulse();
    for (let i = 0; i <= 80; i++) music.meter(pulse(i, 120, .45), i / 10);
    for (let i = 81; i <= 93; i++) music.meter(sample(i, .035), i / 10);
    const coast = music.read(9.3);
    expect(coast.bpm).toBeCloseTo(120);
    expect(coast.beat).toBeGreaterThan(0);
    for (let i = 94; i <= 110; i++) music.meter(sample(i, .035), i / 10);
    expect(music.read(11)).toMatchObject({ bpm: 0, mood: 'calm' });
    music.meter(sample(111, .18), 11.1);
    expect(music.read(11.1).bpm).toBe(0);
  });

  it('keeps the main pulse under syncopation, vocal accents and short masked kicks', () => {
    const music = new MusicPulse();
    let phase = 0, ms = 0;
    for (let i = 0; i < 270; i++) {
      ms += 100 + (i * 3) % 7;
      const next = ms * 116 / 60_000;
      const beat = Math.floor(next);
      const kick = beat !== Math.floor(phase) && beat % 13 !== 10;
      const fill = beat >= 14 && beat % 3 !== 0 &&
        Math.floor(next + .5) > Math.floor(phase + .5);
      phase = next;
      const peaks: [number, number, number] = kick ? [.32, .54, .19] :
        fill ? [.23, .27, .61] : [.15, .25, .18];
      music.meter({ ...sample(i, .12), rhythmPeaks: peaks, sampledAt: ms, currentTimeMs: ms }, ms / 1000);
      const state = music.read(ms / 1000);
      if (beat < 13) continue;
      expect(Math.abs(state.bpm - 116)).toBeLessThan(5);
      expect(state.stride).toBeGreaterThan(.4);
      if (kick) expect(Math.abs(state.phase - Math.round(state.phase))).toBeLessThan(.26);
    }
  });

  it('softens to small taps over a long fill and recovers in phase without snapping back', () => {
    const music = new MusicPulse();
    for (let i = 0; i <= 80; i++) music.meter(pulse(i, 120, .45), i / 10);
    const full = music.read(8);
    // Small, irregular changes in the backing track, no distinct downbeats.
    for (let i = 81; i < 115; i++) {
      music.meter(sample(i, i % 7 === 2 || i % 5 === 3 ? .077 : .07), i / 10);
      const state = music.read(i / 10);
      expect(state.bpm).toBeCloseTo(120);
      expect(state.phase - full.phase).toBeCloseTo((i - 80) / 5);
    }
    const tap = music.read(11.45);
    expect(tap.stride).toBeGreaterThan(.3);
    expect(tap.stride).toBeLessThan(.6 * full.stride);
    music.meter(pulse(115, 120, .45), 11.5);
    expect(music.read(11.5).stride).toBeCloseTo(tap.stride, 1);
    expect(music.read(11.8).stride).toBeGreaterThan(.8 * full.stride);
    for (let i = 116; i <= 150; i++) {
      music.meter(pulse(i, 120, .45), i / 10);
      expect(music.read(i / 10).phase - full.phase).toBeCloseTo((i - 80) / 5);
    }
  });

  it('does not keep dancing to background fluctuation or carry the old tempo into a slow verse', () => {
    const quiet = new MusicPulse(), slow = new MusicPulse();
    for (let i = 0; i <= 210; i++) {
      const intro = pulse(i, 120, .42);
      quiet.meter(i <= 80 ? intro : sample(i, i % 7 === 2 || i % 5 === 3 ? .077 : .07), i / 10);
      slow.meter(i <= 80 ? intro : pulse(i, 60, .12), i / 10);
      const a = quiet.read(i / 10), b = slow.read(i / 10);
      if (i >= 135) expect(a).toMatchObject({ bpm: 0, stride: 0, mood: 'calm' });
      if (i >= 175) {
        expect(b.mood).toBe('tender');
        expect(b.bpm).toBeCloseTo(60);
      }
    }
  });

  it('keeps alternating feet when a spontaneous hop is due, then respects pause and a new track', () => {
    const pet = new LiveMotion(0, () => 0);
    pet.sync({ ...neutralCues, playing: true }, false, 0);
    const feet: string[] = [];
    for (let i = 0; i <= 900; i++) {
      if (i % 3 === 0) pet.meter(pulse(i / 3, 120, .42), i / 30);
      const { action, pose } = pet.frame(i / 30, .25);
      if (i < 690 || i % 15 !== 5) continue;
      expect(action).toBe('groove');
      expect(Math.max(pose.leftFoot, pose.rightFoot)).toBeGreaterThan(12);
      feet.push(pose.leftFoot > pose.rightFoot ? 'L' : 'R');
    }
    expect(feet).toHaveLength(14);
    expect(feet.every((foot, i) => foot !== feet[i - 1])).toBe(true);
    pet.playback(false, 30.1, 1);
    expect(pet.frame(30.7, 0).action).toBe('rest');
    pet.meter(sample(0, .14, 2), 31);
    expect(pet.frame(31.6, 0).pose).toMatchObject({ leftFoot: 0, rightFoot: 0 });
  });

  it.each(['music', 'interlude', 'sing'] as const)('plants one foot and visibly lifts the other during %s', part => {
    const pet = new LiveMotion(0);
    pet.sync({ ...neutralCues, playing: true, part }, false, 0);
    let singing = false;
    const feet: string[] = [];
    for (let i = 0; i <= 360; i++) {
      const now = i / 30;
      if (i % 3 === 0) pet.meter(dance(i / 3), now);
      const { action, pose } = pet.frame(now, .25);
      if (now < 5) continue;
      expect(action).toBe(part === 'sing' ? 'sing' : 'groove');
      const top = Math.max(pose.leftFoot, pose.rightFoot);
      if (top >= 12) {
        const foot = pose.leftFoot > pose.rightFoot ? 'left' : 'right';
        if (foot !== feet.at(-1)) feet.push(foot);
        expect(Math.min(pose.leftFoot, pose.rightFoot)).toBeCloseTo(0);
        if (pose.bill > .25) singing = true;
      }
    }
    expect(feet.length).toBeGreaterThanOrEqual(13);
    expect(singing).toBe(part === 'sing');
  });

  it('keeps time across a missed kick but lets go on a sustained loud chord or missing data', () => {
    const music = new MusicPulse();
    for (let i = 0; i <= 100; i++) music.meter(pulse(i, 120, .45, 5), i / 10);
    expect(music.read(10.05).bpm).toBeCloseTo(120);
    expect(music.read(10.05).beat).toBeGreaterThan(.4);
    for (let i = 101; i <= 150; i++) music.meter(sample(i, .6), i / 10);
    expect(music.read(15)).toMatchObject({ mood: 'calm', bpm: 0 });
    expect(music.read(16).level).toBe(0);
  });

  it('does not alternate between half and double time as the arrangement changes', () => {
    const music = new MusicPulse();
    const moods = new Set<string>();
    for (let i = 0; i <= 180; i++) {
      music.meter(pulse(i, i <= 100 ? 60 : 120, .08), i / 10);
      const state = music.read(i / 10);
      if (i >= 100) {
        if (moods.has('bright')) expect(state.mood).toBe('bright');
        moods.add(state.mood);
      }
    }
    expect([...moods]).toEqual(['tender', 'bright']);
  });

  it('alternates feet on soft fast beats, then resets on seeking and ignores stale decoders', () => {
    const pet = new LiveMotion(0);
    const feet: string[] = [];
    for (let i = 0; i <= 80; i++) {
      pet.meter(pulse(i, 150, .08), i / 10);
      const { pose } = pet.frame(i / 10 + .05, .3);
      if (i >= 40 && i % 4 === 0) {
        expect(Math.max(pose.leftFoot, pose.rightFoot)).toBeGreaterThan(4);
        feet.push(pose.leftFoot > pose.rightFoot ? 'left' : 'right');
      }
    }
    expect(feet.every((foot, i) => foot !== feet[i - 1])).toBe(true);
    pet.meter({ ...sample(81, .4), currentTimeMs: 49_000 }, 8.1);
    expect(pet.frame(8.1, 0).action).toBe('listen');
    pet.meter(sample(82, .1, 2), 8.2);
    expect(pet.frame(8.2, 0).action).toBe('listen');
    pet.playback(false, 8.3, 2);
    pet.meter(sample(83, .6, 1), 8.3);
    expect(pet.frame(8.3, 0).action).toBe('rest');
  });

  it('perks up during loading and looks both ways on rapid skips without restarting every tap', () => {
    const pet = new LiveMotion(0);
    pet.meter(sample(0, .3), 0);
    pet.preferences(false, true, 0);
    pet.frame(0, 0);
    const singing = pet.frame(.2, 0);
    expect(singing.action).toBe('sing');
    pet.react('switch', .3);
    pet.playback(false, .3);
    expect(pet.frame(.3, 0).pose).toEqual(singing.pose);
    expect(pet.frame(1, 0).pose.rightWing).toBeGreaterThan(2.5);
    pet.react('switch', 1.1);
    expect(pet.frame(1.1, 0).action).toBe('skip');
    expect(pet.frame(1.5, 0).pose.yaw).toBeGreaterThan(.5);
    pet.react('switch', 1.6);
    expect(pet.frame(2.15, 0).pose.yaw).toBeLessThan(-.5);
    pet.meter(sample(0, .15, 4), 2.8);
    expect(pet.frame(2.9, 0).action).toBe('listen');
  });

  it('gives favorites a short heart and suppresses reactions in quiet mode and while held', () => {
    const pet = new LiveMotion(0);
    pet.playback(true, 0);
    pet.react('favorite', 1);
    expect(pet.frame(1.55, 0).pose.heart).toBe(1);
    pet.preferences(true, true, 1.6);
    pet.react('switch', 1.7);
    expect(pet.frame(1.8, 0).action).toBe('listen');
    expect(pet.frame(2.4, 0).pose.heart).toBe(0);
    pet.preferences(false, false, 3);
    pet.carry(100);
    pet.react('encore', 3);
    expect(pet.frame(3.1, 0).action).toBe('listen');
  });
});

describe('Xiaoyu song events', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('recognizes a song once after the switch, using only the active account and platform', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 1, 14));
    setActivePinia(createPinia());
    const player = usePlayerStore();
    const stats = useStatsStore();
    const scope = effectScope();
    const react = vi.fn();
    scope.run(() => useSongReactions(() => true, react));
    player.queue = ['a', 'b', 'c'].map(id => ({
      id, hash: id.toUpperCase(), title: id, album: '', artist: '', duration: 180, coverUrl: '',
    }));
    stats.tracksAccountId = '';
    const lastMonth = Date.now() - 31 * 86400_000;
    stats.listenedTracks.a = { song: player.queue[0], count: 5, firstPlayedAt: lastMonth, lastPlayedAt: Date.now() };
    stats.listenedTracks.b = { song: player.queue[1], count: 1, firstPlayedAt: lastMonth, lastPlayedAt: lastMonth };
    player.isPlaying = true;
    async function open(index: number) {
      player.currentIndex = index;
      player.currentTimeMs = 0;
      await nextTick();
      react.mockClear();
      player.currentTimeMs = 1800;
      await nextTick();
      expect(react).not.toHaveBeenCalled();
      player.currentTimeMs = 2100;
      await nextTick();
    }
    await open(0);
    expect(react.mock.calls).toEqual([['familiar']]);
    stats.listenedTracks.a.lastPlayedAt = lastMonth;
    await open(0);
    expect(react).not.toHaveBeenCalled();
    await open(1);
    expect(react.mock.calls).toEqual([['rediscovery']]);
    stats.tracksAccountId = 'other';
    await open(0);
    expect(react).not.toHaveBeenCalled();
    stats.tracksAccountId = '';
    stats.archiveScope = '.netease.guest';
    await open(1);
    expect(react).not.toHaveBeenCalled();
    stats.archiveScope = '';
    vi.setSystemTime(new Date(2026, 9, 2, 8));
    await open(2);
    expect(react.mock.calls).toEqual([['morning']]);
    await open(0);
    await open(2);
    expect(react).not.toHaveBeenCalled();
    scope.stop();
  });

  it('distinguishes a new song, likes, natural repeats and manual seeks in the player store', async () => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    vi.spyOn(echoPlayer, 'seek').mockResolvedValue(undefined);
    const player = usePlayerStore();
    const scope = effectScope();
    const active = ref(true);
    const react = vi.fn();
    scope.run(() => useSongReactions(() => active.value, react));
    player.queue = ['a', 'b'].map(id => ({
      id, title: id, album: '', artist: '', hash: '', duration: 180, coverUrl: '',
      resolvedUrl: 'file:///music/' + id + '.flac',
    }));
    player.currentIndex = 0;
    await nextTick();
    player.queue[0] = { ...player.queue[0], resolvedQuality: 'flac' };
    player.isPlaying = true;
    await nextTick();
    expect(react).not.toHaveBeenCalled();
    player.currentIndex = 1;
    await nextTick();
    expect(react.mock.calls).toEqual([['switch']]);
    await player.toggleFavorite(player.queue[1]);
    await player.toggleFavorite(player.queue[1]);
    await player.toggleFavorite(player.queue[0]);
    expect(react.mock.calls).toEqual([['switch'], ['favorite']]);
    player.playMode = 'repeat-one';
    player.durationMs = 180_000;
    player.currentTimeMs = 178_000;
    await nextTick();
    player.currentTimeMs = 100;
    await nextTick();
    expect(react).toHaveBeenLastCalledWith('encore');
    react.mockClear();
    player.currentTimeMs = 178_000;
    await nextTick();
    await player.seek(0);
    active.value = false;
    await nextTick();
    player.currentIndex = 0;
    await nextTick();
    active.value = true;
    await nextTick();
    expect(react).not.toHaveBeenCalled();
    scope.stop();
  });
});
