import { describe, expect, it, vi } from 'vitest';
import { randomSoloLighting, soloLightingOf, SOLO_REFLECTION_DELAYS, soloLightTime, soloWordOpacity } from '@/utils/soloLighting';

const words = [
  { text: '星', startMs: 1000, durationMs: 1300 },
  { text: '河', startMs: 2300, durationMs: 100 },
  { text: '远', startMs: 2400, durationMs: 150 },
  { text: '去', startMs: 3200, durationMs: 500 },
];

function levels(now: number, delay = 0) {
  const time = soloLightTime(words, now, true) - delay;
  return words.map(word => soloWordOpacity(word, time, true));
}

describe('Solo lyric brightness', () => {
  it('randomizes every slider on its own ticks, including both endpoints', () => {
    const random = vi.spyOn(Math, 'random');
    try {
      let previous = soloLightingOf();
      for (const sample of [0, 1 - Number.EPSILON, .5, .5, 0, 0]) {
        random.mockReturnValue(sample);
        const next = randomSoloLighting(previous);
        expect(next).toEqual(soloLightingOf(next));
        expect(next.angle).not.toBe(previous.angle);
        expect(next.length).not.toBe(previous.length);
        expect(next.brightness).not.toBe(previous.brightness);
        if (sample > .99) expect(next).toEqual({ angle: 46, length: 2.1, brightness: 80 });
        previous = next;
      }
      expect(previous).toEqual({ angle: -45, length: .86, brightness: 26 });
    } finally {
      random.mockRestore();
    }
  });

  it('keeps a long syllable at full brightness as the next words begin', () => {
    const level = (ms: number) => soloWordOpacity(words[0], ms, true);
    expect(level(800)).toBeGreaterThan(0);
    expect(level(800)).toBeLessThan(level(960));
    expect(level(960)).toBeLessThan(level(1000));
    expect(level(1000)).toBe(1);
    expect(level(2150)).toBe(1);
    expect(level(2299)).toBe(1);
    expect(level(2350)).toBe(1);
    expect(level(2600)).toBe(1);
  });

  it('preserves short notes and their reflections on pause and backward seeks', () => {
    const frame = (now: number) => [0, ...SOLO_REFLECTION_DELAYS].map(delay => levels(now, delay));
    const start = frame(2300);
    const [main, near, far] = start;
    expect(main[1]).toBe(1);
    expect(main[1]).toBeGreaterThan(near[1]);
    expect(near[1]).toBeGreaterThan(far[1]);
    expect(frame(2300)).toEqual(start);
    expect(levels(2400)[2]).toBe(1);
    expect(frame(2300)).toEqual(start);
  });

  it('keeps sung words fully lit during a rest and after the last note', () => {
    expect(levels(2850)).toEqual([1, 1, 1, 0.36]);
    expect(levels(3200)).toEqual([1, 1, 1, 1]);
    expect(levels(4000)).toEqual([1, 1, 1, 1]);
  });

  it('skips unchanged frames without altering the text or delayed reflections', () => {
    expect(soloLightTime(words, 1400, true)).toBe(soloLightTime(words, 2000, true));
    expect(soloLightTime(words, 4500, true)).toBe(soloLightTime(words, 9000, true));
    for (const motion of [true, false]) {
      for (let now = 800; now < 4200; now += 13) {
        const cached = soloLightTime(words, now, motion);
        for (const delay of motion ? [0, ...SOLO_REFLECTION_DELAYS] : [0]) {
          const sample = (ms: number) => words.map(w => soloWordOpacity(w, ms - delay, motion));
          expect(sample(cached)).toEqual(sample(now));
        }
      }
    }
  });
});
