import { describe, expect, it, vi } from 'vitest';
import { ipodLayout } from '@/phone/ipodLayout';
import { startWheelGesture } from '@/desktop/ipodWheel';

describe('Android iPod safe area', () => {
  it.each([
    [320, 320], [320, 335], [280, 300], [320, 480], [360, 568], [360, 748], [393, 799], [412, 920], [320, 904],
    [720, 820], [690, 684], [900, 1280], [1280, 800], [756, 316], [530, 250],
  ])('fits all controls within %i × %i without collisions', (width, height) => {
    const { screen, actions, wheel } = ipodLayout(width, height);
    const boxes = [screen, actions, wheel].map(item => {
      const span = 'span' in item ? Number(item.span) : item.size;
      return { l: item.x - span / 2, r: item.x + span / 2, t: item.y - item.size / 2, b: item.y + item.size / 2 };
    });
    for (const box of boxes) {
      expect(box.l).toBeGreaterThan(0);
      expect(box.r).toBeLessThan(width);
      expect(box.t).toBeGreaterThan(0);
      expect(box.b).toBeLessThan(height);
    }
    expect(boxes[0].b < boxes[1].t || boxes[0].r < boxes[1].l).toBe(true);
    expect(boxes[0].b < boxes[2].t || boxes[0].r < boxes[2].l).toBe(true);
    expect(boxes[1].b).toBeLessThan(boxes[2].t);
    expect(actions.span).toBeGreaterThan(actions.size * 34 / 8);
    expect(wheel.size).toBeLessThanOrEqual(340);
    expect(screen.size).toBeLessThanOrEqual(420);
  });

  it('keeps the preview proportions at 20:9 with system bars', () => {
    const { screen, wheel, actions } = ipodLayout(360, 748);
    expect(screen.size).toBeCloseTo(295.2);
    expect(actions.size).toBe(42);
    expect(wheel.size).toBeCloseTo(237.6);
  });
});

it('holding skip seeks without changing tracks, and turning cancels repeat', () => {
  vi.useFakeTimers();
  try {
    const key = vi.fn(), seek = vi.fn(), turn = vi.fn();
    const p = { pointerId: 1, clientX: 190, clientY: 100 };
    const q = { ...p, clientX: 100, clientY: 190 };
    const gesture = startWheelGesture('next', p, { left: 0, top: 0, width: 200, height: 200 }, key, turn, seek);
    vi.advanceTimersByTime(900);
    expect(seek).toHaveBeenCalledTimes(2);
    gesture.move(q);
    vi.advanceTimersByTime(900);
    gesture.release(q);
    expect(seek).toHaveBeenCalledTimes(2);
    expect(key).not.toHaveBeenCalled();
    expect(turn).toHaveBeenCalledWith(25, Math.PI / 2);
  } finally {
    vi.useRealTimers();
  }
});
