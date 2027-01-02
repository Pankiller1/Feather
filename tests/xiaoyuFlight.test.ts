import { expect, it } from 'vitest';
import { featherSize, flightEnd, flightFrame, lineOffset, pluck } from '@/desktop/xiaoyu/flight';
import { poseAt } from '@/desktop/xiaoyu/motion';

const flight = { id: 1, trackStart: 0, size: 192 as const, title: 'A', artist: 'B', start: 0, end: 3000, x: 217, y: 197, below: false };

it('keeps the open feather slightly wider than the visible bird at every size', () => {
  for (const size of [144, 192, 252] as const) {
    const { width, height } = featherSize(size);
    const bird = size * .71;
    // The feather path spans x=6 through x=254 in the 260-wide viewBox.
    const visible = width * 248 / 260;
    expect(visible / bird).toBeGreaterThan(1.1);
    expect(visible / bird).toBeLessThan(1.16);
    expect(height).toBeGreaterThanOrEqual(58);
  }
});

it('plucks once and keeps the feather open across rapid track changes', () => {
  const idle = poseAt('idle', 0);
  expect(pluck(idle, .23, false).rightWing).toBeLessThan(0);
  expect(pluck(idle, .4, false).rightWing).toBeGreaterThan(1);
  expect(pluck(idle, 1.2, false)).toEqual(idle);
  expect(flightFrame(flight, 400, false)).toMatchObject({ x: 217, y: 197, text: 0 });
  expect(flightFrame(flight, 800, false)).toMatchObject({ x: 152, y: 87, scale: 1, text: 1 });
  expect(flightFrame(flight, 2800, false).alpha).toBe(.5);
  expect(flightFrame(flight, 3000, false).alpha).toBe(0);
  expect(flightFrame({ ...flight, title: 'C', trackStart: 2100, end: 5100 }, 3000, false)).toMatchObject({ alpha: 1, scale: 1, text: 1 });
});

it('keeps the announcement still for reduced motion', () => {
  const below = { ...flight, below: true };
  expect(flightFrame(below, 0, true)).toEqual(flightFrame(below, 2000, true));
  expect(flightFrame(below, 0, true)).toMatchObject({ y: 270, text: 1, alpha: 1 });
});

it('keeps short tracks at three seconds and extends for the greater overflow, not the sum', () => {
  const short = { width: 90, content: 90 };
  const title = { width: 90, content: 170 };
  const artist = { width: 80, content: 200 };
  expect(flightEnd(0, [short, short])).toBe(3000);
  expect(flightEnd(0, [title, short])).toBe(5000);
  expect(flightEnd(0, [title, artist])).toBe(6000);
  expect(flightEnd(0, [artist, title])).toBe(6000);
});

it('uses the extra time for scrolling and holds the last characters before fading', () => {
  const long = { ...flight, end: 6000 };
  expect(lineOffset(long, 1040, 90, 210, false)).toBe(0);
  expect(lineOffset(long, 3190, 90, 210, false)).toBe(60);
  expect(lineOffset(long, 3190, 80, 78, false)).toBe(0);
  expect(lineOffset(long, 5340, 90, 210, false)).toBe(120);
  expect(flightFrame(long, 5340, false).alpha).toBe(1);
  expect(flightFrame(long, 6000, false).alpha).toBe(0);
});

it('restarts scrolling for a rapid skip without replaying the pluck', () => {
  const next = { ...flight, id: 2, trackStart: 2100, end: 8100 };
  expect(lineOffset(next, 2150, 90, 210, false)).toBe(0);
  expect(lineOffset(next, 7440, 90, 210, false)).toBe(120);
  expect(lineOffset(next, 7440, 90, 210, true)).toBe(120);
  expect(flightEnd(2600, [])).toBe(5600);
});
