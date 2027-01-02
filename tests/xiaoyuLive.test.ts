import { describe, it, expect, vi } from 'vitest';
import { createSSRApp } from 'vue';
import { createPinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import { useSettingsStore } from '@/stores/settings';
import { LiveMotion } from '@/desktop/xiaoyu/liveMotion';
import { petSettings, vocalAt } from '@/desktop/xiaoyu/companion';
import { petTaps, volumeWheel } from '@/desktop/xiaoyu/gestures';
import XiaoyuSettings from '@/desktop/xiaoyu/XiaoyuSettings.vue';

const frame = (energy = .18, trackSeq = 1) => ({
  currentTimeMs: 500, durationMs: 3000, trackSeq, sampledAt: 0, isPlaying: true,
  energy, spectrum: Array(16).fill(Math.round(energy * 255)),
});

describe('Xiaoyu desktop companion', () => {
  it('is opt-in and restores supported preferences only', () => {
    const defaults = petSettings();
    expect(defaults.enabled).toBe(false);
    expect(defaults.clickThrough).toBe(false);
    expect(defaults.announce).toBe(true);
    expect(defaults.autoHide).toBe(true);
    expect(petSettings({ size: 500, enabled: 1, quiet: 'yes' } as never)).toEqual(defaults);
    const custom = { ...defaults, announce: false, enabled: true, size: 252 as const, quiet: true, clickThrough: true };
    const settings = useSettingsStore(createPinia());
    settings.xiaoyu = custom;
    expect(petSettings(settings.exportSnapshot().xiaoyu)).toEqual(custom);
  });

  it('leaves an escape route visible even when the window ignores clicks', async () => {
    const pinia = createPinia();
    const settings = useSettingsStore(pinia);
    settings.locale = 'zh-CN';
    const render = () => renderToString(createSSRApp(XiaoyuSettings).use(pinia));
    expect(await render()).not.toContain('重置位置');
    settings.xiaoyu = petSettings({ enabled: true, clickThrough: true });
    const html = await render();
    expect(html).toContain('关闭鼠标穿透');
    expect(html).toContain('重置位置');
    expect(html).toContain('始终置顶');
    expect(html).toContain('飞羽报幕');
  });

  it('uses the current vocal interval and ignores gaps and instrumentals', () => {
    const range = { startMs: 9000, endMs: 20000 };
    const lines = [
      { text: 'a', startMs: 8000, endMs: 12000 },
      { text: 'b', startMs: 13000, endMs: 16000, words: [{ text: 'b', startMs: 13100, durationMs: 500 }] },
      { text: '纯音乐', startMs: 17000, endMs: 20000 },
    ];
    expect(vocalAt(lines, null, 9500)).toBe(false);
    expect(vocalAt(lines, range, 8500)).toBe(false);
    expect(vocalAt(lines, range, 9500)).toBe(true);
    expect(vocalAt(lines, range, 12500)).toBe(false);
    expect(vocalAt(lines, range, 13400)).toBe(true);
    expect(vocalAt(lines, range, 15000)).toBe(false);
    expect(vocalAt(lines, range, 18000)).toBe(false);
    expect(vocalAt([], range, 18000)).toBe(false);
  });

  it('responds to a low-frequency attack and relaxes again without a fixed metronome', () => {
    const music = new LiveMotion(0);
    music.playback(true, 0);
    music.meter(frame(.08), 0);
    expect(music.frame(.1, 0).action).toBe('listen');
    music.meter({ ...frame(.1), spectrum: [255, 255, 255] }, .4);
    expect(music.frame(.4, 0).action).toBe('groove');
    music.meter(frame(.06), .8);
    music.meter(frame(.65), 1);
    expect(music.frame(1.06, 0).pose.rightFoot).toBeGreaterThan(4);
    expect(music.frame(1.5, 0).pose.rightFoot).toBeLessThan(1);
    expect(music.frame(4, 0).action).toBe('listen');
  });

  it('reserves humming for audible vocals and dampens transitions across word gaps', () => {
    const music = new LiveMotion(0);
    music.playback(true, 0);
    music.preferences(false, true, 0);
    expect(music.frame(.1, 0).action).toBe('listen');
    music.meter(frame(.2), .3);
    expect(music.frame(.35, 0).action).toBe('sing');
    music.preferences(false, false, .45);
    expect(music.frame(.51, 0).action).toBe('sing');
    expect(music.frame(.95, 0).action).not.toBe('sing');
  });

  it('puts down the headphones, dozes after 45 seconds and stretches once', () => {
    const music = new LiveMotion(0);
    music.playback(true, 0);
    music.frame(.5, 0);
    music.playback(false, 2);
    expect(music.frame(2, 0).action).toBe('rest');
    expect(music.frame(4, 0).pose.phones).toBe(1);
    expect(music.frame(46, 0).action).toBe('rest');
    expect(music.frame(48, 0).action).toBe('sleep');
    expect(music.frame(49, 0).pose.eyes).toBe(0);
    music.playback(true, 50);
    expect(music.frame(50, 0).action).toBe('wake');
    expect(music.frame(53, 0).action).toBe('listen');
  });

  it('hops near the perch only during playback and never in quiet mode', () => {
    const music = new LiveMotion(0, () => 0);
    music.playback(true, 0);
    music.meter(frame(.4), 24);
    expect(music.frame(24, 0).action).toBe('hop');
    expect(music.frame(24.65, 0).pose.lift).toBeGreaterThan(22);
    expect(music.frame(28.1, 0).pose.x).toBeCloseTo(0);
    music.preferences(true, true, 29);
    music.meter(frame(.85), 66);
    expect(music.frame(66, 0).action).toBe('listen');
    expect(music.frame(66.5, 0).pose.lift).toBe(0);
    music.playback(false, 67);
    expect(music.frame(100, 0).action).toBe('rest');
  });

  it('layers gaze, affection, shyness and drag inertia over the playing pose', () => {
    const pet = new LiveMotion(0);
    pet.playback(true, 0);
    pet.gaze(1);
    for (let i = 1; i <= 10; i++) pet.frame(i / 10, 0);
    expect(pet.frame(1.1, 0).pose.yaw).toBeGreaterThan(.6);
    pet.touch(1.2, false);
    expect(pet.frame(1.5, 0).pose.eyes).toBe(0);
    pet.touch(2, true);
    expect(pet.frame(2.3, 0).pose.leftWing).toBeLessThan(-2);
    pet.carry(900);
    const carried = pet.frame(2.45, 0).pose;
    expect(carried.lean).toBeLessThan(0);
    expect(carried.lift).toBeGreaterThan(0);
    pet.drop(2.5);
    pet.frame(2.6, 0);
    expect(pet.frame(2.69, 0).pose.squash).toBeGreaterThan(.08);
    expect(pet.frame(3.1, 0).pose.lift).toBe(0);
  });

  it('disambiguates taps, double-clicks and shy bursts, and cancels clicks when dragging', () => {
    vi.useFakeTimers();
    try {
      const touch = vi.fn(), toggle = vi.fn();
      const { tap, cancel } = petTaps(touch, toggle);
      tap();
      expect(touch).toHaveBeenCalledWith(false);
      vi.advanceTimersByTime(350);
      tap(); tap(); tap();
      expect(touch).toHaveBeenLastCalledWith(true);
      vi.advanceTimersByTime(350);
      expect(toggle).not.toHaveBeenCalled();
      tap(); tap();
      vi.advanceTimersByTime(350);
      tap(); tap(); cancel();
      vi.advanceTimersByTime(350);
      expect(toggle).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('bounds volume steps and accepts fractional trackpad input', () => {
    const step = volumeWheel();
    expect(step(0, 0, 0)).toBe(0);
    expect(step(1, 1, .1)).toBeLessThan(0);
    expect(step(-8, 0, .2)).toBeGreaterThan(0);
    let change = 0;
    for (let i = 0; i < 50; i++) change += step(-300, 0, 1 + i * .002);
    expect(change).toBeLessThan(.085);
    expect(step(6, 1, 1.11)).toBeLessThan(0);
  });
});
