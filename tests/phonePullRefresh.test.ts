import { describe, expect, it } from 'vitest';
import { pullIntent, pullOffset, PULL_THRESHOLD, REFRESH_HEIGHT } from '@/phone/pullRefresh';

describe('phone pull to refresh', () => {
  it('leaves taps, horizontal rails and upward scrolling to the page', () => {
    expect(pullIntent(2,5)).toBe('pending');
    expect(pullIntent(-19,9)).toBe('ignore');
    expect(pullIntent(8,8)).toBe('ignore');
    expect(pullIntent(0,-24)).toBe('ignore');
    expect(pullIntent(-9,24)).toBe('pull');
  });

  it('settles at the threshold and adds resistance on longer pulls', () => {
    expect(pullOffset(-30)).toBe(0);
    expect(pullOffset(PULL_THRESHOLD)).toBe(REFRESH_HEIGHT);
    expect(pullOffset(2*PULL_THRESHOLD)).toBeGreaterThan(REFRESH_HEIGHT);
    expect(pullOffset(1000)).toBeLessThan(REFRESH_HEIGHT * 1.61);
    expect(pullOffset(2*PULL_THRESHOLD)-REFRESH_HEIGHT).toBeLessThan(REFRESH_HEIGHT);
  });
});
