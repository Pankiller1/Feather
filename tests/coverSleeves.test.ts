import { describe, expect, it } from 'vitest';
import {
  computeCoverRailCardSize, coverRailIndex, getCoverRailVisibleRange,
} from '@/utils/coverRail';
import { advanceSleeve, SLEEVE_BEFORE, sleevePose } from '@/utils/coverSleeves';
import { stepCriticallyDampedSpring } from '@/utils/heroMorph';

describe('Sealed cover shelf', () => {
  it('shares the nine-song loop with the gallery and never duplicates a short queue', () => {
    for (const center of [-1, 0, 5, 8, 18]) {
      const { start, end } = getCoverRailVisibleRange(center, 9, SLEEVE_BEFORE);
      expect([start, end]).toEqual([center - 3, center + 5]);
      const indices = Array.from({ length: end - start + 1 }, (_, i) => coverRailIndex(start + i, 9));
      expect(new Set(indices).size).toBe(9);
      expect(indices[3]).toBe(coverRailIndex(center, 9));
    }
    expect(getCoverRailVisibleRange(0, 4, SLEEVE_BEFORE)).toEqual({ start: 0, end: 3 });
    expect(getCoverRailVisibleRange(3, 4, SLEEVE_BEFORE)).toEqual({ start: 0, end: 3 });
    expect(getCoverRailVisibleRange(0, 0, SLEEVE_BEFORE)).toEqual({ start: 0, end: -1 });
  });

  it.each([[936, 385], [1264, 592], [1860, 846], [2440, 810]])(
    'keeps the same nine positions with distinct visible spines at %d × %d', (width, height) => {
      const size = computeCoverRailCardSize(width, height);
      const pose = (i: number) => sleevePose(i, 0, width, size, { slot: 0, extension: 1 });
      let edge = -width / 2;
      let previousY = Infinity;
      for (let i = -3; i <= 5; i++) {
        const item = pose(i);
        expect(item.opacity).toBe(1);
        expect(item.y).toBeLessThan(previousY);
        previousY = item.y;
        if (i === 0) {
          expect(edge).toBeLessThan(-size / 2);
          expect(item.caption).toBe(1);
          edge = size / 2;
        } else {
          expect(item.caption).toBe(0);
          expect(item.x + 0.17 * size * item.scale).toBeGreaterThan(edge);
          edge = item.x + 0.3 * size * item.scale;
        }
      }
      expect(edge).toBeLessThan(width / 2);
      expect(pose(-3.5).opacity).toBe(0);
      expect(pose(5.5).opacity).toBe(0);
    },
  );

  it.each([30, 60, 120])('reverses mid-stroke and only extracts the final target at %d Hz', hz => {
    const motion = { slot: 0, extension: 1 };
    let focus = 0;
    let velocity = 0;
    const opened = new Set<number>();
    const step = (destination: number) => {
      const before = { ...motion };
      const next = advanceSleeve(motion, focus, destination, 1 / hz);
      expect(Math.abs(motion.extension - before.extension)).toBeLessThanOrEqual(4.2 / hz);
      if (before.slot !== motion.slot) expect(before.extension).toBe(0);
      if (motion.extension > 0) opened.add(motion.slot);
      if (!next.canScroll) return;
      const spring = stepCriticallyDampedSpring(focus, destination, velocity, 1 / hz, 21, 0.004, 0.04);
      focus = spring.position;
      velocity = spring.velocity;
    };
    step(1);
    const partial = motion.extension;
    expect(partial).toBeLessThan(1);
    step(0);
    expect(motion.extension).toBeGreaterThan(partial);
    for (let i = 0; i < hz / 8; i++) step(1);
    expect(focus).toBe(0);
    for (let i = 0; i < hz; i++) step(4);
    expect(opened).toEqual(new Set([0, 4]));
    expect(focus).toBe(4);
    expect(motion).toEqual({ slot: 4, extension: 1 });
    for (let i = 0; i < hz / 3; i++) advanceSleeve(motion, 4, null, 1 / hz);
    expect(motion.extension).toBe(0);
  });
});
