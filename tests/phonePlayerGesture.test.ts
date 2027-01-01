import { describe, expect, it } from 'vitest';
import { playerGesture } from '@/phone/playerGesture';

const point = (clientX: number, clientY: number, timeStamp: number) => ({ clientX, clientY, timeStamp });
const gesture = (cover = true, height = 900) => playerGesture(point(0, 0, 0), cover, height);

describe('phone player drag', () => {
  it('keeps taps intact and restores a slow, short pull', () => {
    const drag = gesture();
    drag.update(point(-2, 4, 60));
    expect(drag.action()).toBe('tap');
    drag.update(point(0, 50, 380));
    expect(drag.action()).toBe('restore');
  });

  it('locks to the first direction even if the thumb wanders diagonally', () => {
    const vertical = gesture();
    vertical.update(point(2, 14, 50));
    expect(vertical.update(point(170, 130, 520))).toEqual({ axis:'y', distance:130 });
    expect(vertical.action()).toBe('close');
    const horizontal = gesture();
    horizontal.update(point(-16, 5, 30));
    horizontal.update(point(-105, 220, 480));
    expect(horizontal.action()).toBe('next');
  });

  it('only changes track on the large artwork', () => {
    for (const cover of [false, true]) {
      const drag = gesture(cover);
      drag.update(point(92, 3, 320));
      expect(drag.action()).toBe(cover ? 'previous' : 'restore');
    }
  });

  it('accepts a short flick after a pause, but drops stale momentum on hold', () => {
    const drag = gesture();
    drag.update(point(0, 11, 430));
    drag.update(point(0, 50, 475));
    expect(drag.action()).toBe('close');
    drag.update(point(0, 50, 710));
    expect(drag.action()).toBe('restore');
  });

  it('cancels a deep pull on an upward flick before release', () => {
    const drag = gesture();
    drag.update(point(0, 210, 300));
    drag.update(point(0, 150, 368));
    expect(drag.action()).toBe('restore');
  });

  it('keeps the momentum of a short flick when the WebView delivers a late pointer-up', () => {
    const drag = gesture();
    for (const [t, y] of [[21,20],[37,31],[54,42],[71,54],[104,72],[190,86]]) {
      drag.update(point(0, y, t));
    }
    expect(drag.action()).toBe('close');
  });

  it('adapts the slow-pull distance to short screens', () => {
    const portrait = gesture(true, 900);
    const landscape = gesture(true, 400);
    for (const drag of [portrait, landscape]) drag.update(point(1, 75, 600));
    expect(portrait.action()).toBe('restore');
    expect(landscape.action()).toBe('close');
  });
});
