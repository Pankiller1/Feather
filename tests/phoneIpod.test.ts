import { describe, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import IpodPlayer from '@/components/IpodPlayer.vue';
import { useSettingsStore } from '@/stores/settings';
import { ipodLayout } from '@/phone/ipodLayout';
import { startWheelGesture } from '@/desktop/ipodWheel';

describe('Android iPod safe area', () => {
  it('exempts the iPod screen from the phone button press fade, just like the regular artwork', async () => {
    const html = await renderToString(createSSRApp(IpodPlayer, { mobile: true, volume: .5 }).use(createPinia()));
    expect(html.match(/<button[^>]*class="screen"[^>]*>/)?.[0]).toContain('data-player-cover');
    expect(html.match(/data-player-cover/g)).toHaveLength(1);
  });

  it('puts the display toggle on the left and play mode on the right, leaving back to Android', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'zh-CN';
    const html = await renderToString(createSSRApp(IpodPlayer, { mobile: true, volume: .5 }).use(pinia));
    const actions = html.split('class="ipod-actions"')[1].split('</div>')[0];
    expect(actions.match(/<button /g)).toHaveLength(2);
    expect(actions.match(/aria-label="[^"]+"/g)).toEqual(['aria-label="显示频谱"', 'aria-label="顺序循环"']);
  });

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

  it('follows the paused artwork size on short, landscape and tablet screens', () => {
    expect(ipodLayout(360, 588, 194.4).screen.size).toBeCloseTo(194.4);
    expect(ipodLayout(320, 428, 75.6).screen.size).toBeCloseTo(75.6);
    expect(ipodLayout(800, 308, 164.9).screen.size).toBeCloseTo(164.9);
    expect(ipodLayout(900, 1280, 429.9).screen.size).toBeCloseTo(429.9);
  });

  it('matches the compact song cover at 20:9 with system bars', () => {
    const { screen, wheel, actions } = ipodLayout(360, 748, 280.2);
    expect(screen.size).toBeCloseTo(280.2);
    expect(actions.size).toBe(38);
    expect(wheel.size).toBeCloseTo(216);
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
