import { createPinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/stores/settings';
import XiaoyuPreview from '@/desktop/xiaoyu/XiaoyuPreview.vue';
import { blendPose, poseAt, previewFrame, routine, routineDuration, type XiaoyuPose } from '@/desktop/xiaoyu/motion';

describe('Xiaoyu', () => {
  it('carries every joint through each change of action and the loop boundary', () => {
    let boundary = 0;
    for (const [action, duration] of routine) {
      expect(previewFrame('auto', boundary + .01).action).toBe(action);
      boundary += duration;
      const before = previewFrame('auto', boundary - .00001, .27).pose;
      const after = previewFrame('auto', boundary + .00001, .27).pose;
      for (const key of Object.keys(before) as (keyof XiaoyuPose)[]) {
        expect(after[key], `${action} → ${key}`).toBeCloseTo(before[key], 2);
      }
    }
    expect(previewFrame('auto', routineDuration).action).toBe('idle');
  });

  it('blends from the visible pose even if another action interrupts a hop', () => {
    const air = poseAt('hop', .67);
    const rest = poseAt('rest', 0);
    const partial = blendPose(air, rest, .5);
    expect(partial.phones).toBe(.5);
    expect(partial.lift).toBeCloseTo(air.lift / 2);
    const newTarget = poseAt('groove', 0);
    expect(blendPose(partial, newTarget, 0)).toEqual(partial);
    expect(blendPose(partial, newTarget, 1)).toEqual(newTarget);
  });

  it('plants the feet during anticipation and landing and returns to the original spot', () => {
    const samples = Array.from({ length: 461 }, (_, i) => poseAt('hop', i / 100));
    expect(samples[35].squash).toBeGreaterThan(.07);
    expect(samples[67].lift).toBeGreaterThan(25);
    expect(samples[102].squash).toBeGreaterThan(.07);
    expect(samples.every(p => p.lift >= 0 && Math.abs(p.x) <= 22)).toBe(true);
    expect(samples.filter(p => !p.lift).every(p => !p.leftFoot && !p.rightFoot)).toBe(true);
    expect(samples[180].x).toBeLessThan(0);
    expect(samples.at(-1)?.x).toBeCloseTo(0);
  });

  it('keeps breathing while asleep and puts the headphones back on during the stretch', () => {
    expect(poseAt('rest', 1).phones).toBe(1);
    const asleep = poseAt('sleep', 0);
    const breath = poseAt('sleep', 1);
    expect(breath.eyes).toBe(0);
    expect(breath.phones).toBe(1);
    expect(breath.squash).not.toBe(asleep.squash);
    expect(poseAt('wake', 0).phones).toBe(1);
    expect(poseAt('wake', 1).rightWing).toBeGreaterThan(1);
    expect(poseAt('wake', 2.5).phones).toBe(0);
    expect(poseAt('wake', 2.5).eyes).toBe(1);
  });

  it.each([
    ['zh-CN', '戴着红耳机的小羽', '伸懒腰'],
    ['zh-TW', '戴著紅耳機的小羽', '伸懶腰'],
    ['en', 'Xiaoyu in red headphones', 'Stretch'],
  ] as const)('exposes all twelve preview actions in %s without a desktop or player', async (locale, label, stretch) => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = locale;
    const html = await renderToString(createSSRApp(XiaoyuPreview, { dark: true }).use(pinia));
    expect(html).toContain(label);
    expect(html).toContain(stretch);
    expect(html.match(/data-motion=/g)).toHaveLength(12);
    for (const [action] of routine) expect(html).toContain(`data-motion="${action}"`);
  });
});
