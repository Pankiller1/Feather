import { createPinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import {
  createVinylTurn, currentVinylLyric, vinylArmAngle, vinylNeedleTarget, vinylPointerAngle, vinylSwipe,
} from '@/utils/vinylStage';

const lines = [
  { startMs: 1000, endMs: 2100, text: '一盏灯', translation: 'A lamp', romanization: 'yì zhǎn dēng' },
  { startMs: 4500, endMs: 0, text: '一扇窗' },
  { startMs: 7000, endMs: 9000, text: '  ' },
];

async function render(mode: 'studio' | 'vinyl', options: {
  playing?: boolean;
  buffering?: boolean;
  motion?: boolean;
  instrumental?: boolean;
  plainLyrics?: boolean;
  offset?: number;
} = {}) {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', () => 1);
  const pinia = createPinia();
  const app = createSSRApp(DesktopImmersiveStage).use(pinia);
  const desktop = useDesktopStore(pinia);
  desktop.immersiveOpen = true;
  desktop.immersiveMode = mode;
  const player = usePlayerStore(pinia);
  player.queue = [{
    id: 'record', hash: '', title: '晚潮', artist: '南枝', album: '漫游手记', coverUrl: '', duration: 180,
  }];
  player.currentIndex = 0;
  player.currentTimeMs = 1600;
  const cues = options.plainLyrics ? lines.map(({ startMs, endMs, text }) => ({ startMs, endMs, text })) : lines;
  player.lyrics.lines = options.instrumental ? [] : cues;
  player.lyrics.hasTranslation = !options.instrumental && !options.plainLyrics;
  player.lyrics.hasRomanization = player.lyrics.hasTranslation;
  player.isPlaying = options.playing ?? true;
  player.isBuffering = Boolean(options.buffering);
  const settings = useSettingsStore(pinia);
  settings.desktopSpectrumEnabled = true;
  settings.desktopImmersiveMotion = options.motion ?? true;
  settings.showTranslation = true;
  settings.showRomanization = true;
  settings.lyricOffsets = { record: options.offset ?? 0 };
  return renderToString(app);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Desktop vinyl and studio stages', () => {
  it('maps the whole needle arc back to the timeline and separates parking from the lead-in', () => {
    for (const progress of [0, .04, .5, .9, 1]) {
      const angle = vinylArmAngle(progress, true) * Math.PI / 180;
      const pointer = vinylPointerAngle(1060 - 640 * Math.sin(angle), 160 + 640 * Math.cos(angle));
      const target = vinylNeedleTarget(pointer);
      expect(target.progress).toBeCloseTo(progress);
      expect(target.parked).toBe(false);
    }
    expect(vinylNeedleTarget(vinylArmAngle(0, true) - 3).parked).toBe(false);
    expect(vinylNeedleTarget(-4).parked).toBe(true);
    expect(vinylNeedleTarget(90).progress).toBeCloseTo(1);
  });

  it('turns in either direction across the angle seam without jumping through the spindle', () => {
    const disc = createVinylTurn(2000, 5000, 900, 500, 0);
    expect(disc.move(500, 900, 100).ms).toBeCloseTo(2450);
    expect(disc.move(100, 500, 200).ms).toBeCloseTo(2900);
    expect(disc.move(500, 100, 300).ms).toBeCloseTo(3350);
    expect(disc.move(900, 500, 400).ms).toBeCloseTo(3800);
    expect(disc.move(500, 100, 500).ms).toBeCloseTo(3350);
    expect(disc.move(500, 500, 510).ms).toBeCloseTo(3350);
    expect(disc.move(500, 900, 520).ms).toBeCloseTo(3350);
    expect(disc.coast(530)).toBeNull();
  });

  it('coasts only on a fresh flick, slows down, and clamps to track boundaries', () => {
    const disc = createVinylTurn(1000, 2000, 900, 500, 0);
    disc.move(500, 900, 60);
    const coast = disc.coast(65)!;
    const middle = coast(205);
    expect(middle.ms).toBeGreaterThan(1450);
    expect(middle.velocity).toBeLessThan(1);
    expect(coast(345)).toMatchObject({ ms: 2000, velocity: 0, done: true });
    const back = createVinylTurn(250, 2000, 900, 500, 0);
    expect(back.move(500, 100, 50).ms).toBe(0);
    expect(back.coast(180)).toBeNull();
  });

  it('changes tracks only on deliberate horizontal sleeve swipes', () => {
    expect(vinylSwipe(-80, 30, 400)).toBe(1);
    expect(vinylSwipe(80, 30, 400)).toBe(-1);
    expect(vinylSwipe(-80, 90, 400)).toBe(0);
    expect(vinylSwipe(30, 0, 400)).toBe(0);
  });

  it('moves the stylus inward on the actual grooves and parks outside the platter', () => {
    const radius = (progress: number, playing = true) => {
      const a = vinylArmAngle(progress, playing) * Math.PI / 180;
      return Math.hypot(560 - Math.sin(a) * 640, -340 + Math.cos(a) * 640);
    };
    expect(radius(0)).toBeCloseTo(460);
    expect(radius(0.5)).toBeCloseTo(331);
    expect(radius(1)).toBeCloseTo(202);
    expect(radius(0.5, false)).toBeGreaterThan(500);
    expect(radius(NaN)).toBe(radius(0));
    expect(radius(1.25)).toBe(radius(1));
  });

  it('shows a single synced cue including translations, clearing gaps and blank lines', () => {
    expect(currentVinylLyric(lines, 0)).toBeNull();
    expect(currentVinylLyric(lines, 1500)).toBe(lines[0]);
    expect(currentVinylLyric(lines, 3600)).toBeNull();
    expect(currentVinylLyric(lines, 6300)).toBe(lines[1]);
    expect(currentVinylLyric(lines, 7500)).toBeNull();
    expect(currentVinylLyric([], 1500)).toBeNull();
  });

  it('keeps the artwork, spectrum and lyric column in Studio and the sleeve and needle in Vinyl', async () => {
    const studio = await render('studio');
    expect(studio).toContain('data-stage-studio-view');
    expect(studio).toContain('dt-studio-lyrics');
    expect(studio).toContain('data-desktop-spectrum="stage"');
    expect(studio).not.toContain('data-vinyl-deck');

    const vinyl = await render('vinyl');
    expect(vinyl).toContain('data-vinyl-record');
    expect(vinyl).toContain('data-vinyl-arm');
    expect(vinyl).toContain('data-vinyl-sleeve');
    expect(vinyl).toMatch(/data-vinyl-arm[^>]*role="slider"[^>]*tabindex="0"/);
    expect(vinyl).toMatch(/class="[^"]*\bis-spinning\b[^"]*"[^>]*data-vinyl-record/);
    expect(vinyl).toContain('vd-sleeve');
    expect(vinyl).toContain('南枝 · 漫游手记');
    expect(vinyl).toContain('data-vinyl-caption');
    expect(vinyl).toContain('A lamp');
    expect(vinyl).toContain('yì zhǎn dēng');
    expect(vinyl).toContain('data-vinyl-toggle');
    expect(vinyl).not.toContain('data-vinyl-lyrics');
    expect(vinyl).not.toContain('dt-studio-lyrics');
    expect(vinyl).not.toContain('一扇窗');
    expect(vinyl).toContain('aria-valuenow="1600"');
    expect(vinyl).toContain('aria-valuemax="180000"');
  });

  it('fits the entire disc inside the sleeve without scaling during an exchange', async () => {
    const html = await render('vinyl');
    function box(className: string) {
      const style = html.match(new RegExp(`class="${className}"[^>]*style="([^"]*)"`))?.[1] ?? '';
      const percent = (property: string) => Number(style.match(new RegExp(`${property}:([0-9.]+)%`))?.[1]);
      return { top: percent('top'), width: percent('width'), height: percent('height') };
    }
    const sleeve = box('vd-sleeve');
    const disc = box('vd-platter');
    expect(disc.width).toBe(disc.height);
    expect(disc.width).toBeLessThan(sleeve.width);
    const margin = disc.top - sleeve.top;
    expect(margin).toBeGreaterThan(0);
    expect(disc.height + 2 * margin).toBeCloseTo(sleeve.height);
  });

  it('keeps the same caption space while lyrics are cleared and new details load', async () => {
    const slotStyle = (html: string) => html.match(/class="dt-vinyl-caption"[^>]*style="([^"]*)"/)?.[1];
    const current = slotStyle(await render('vinyl'));
    expect(current).toBeTruthy();
    expect(slotStyle(await render('vinyl', { instrumental: true }))).toBe(current);
    expect(slotStyle(await render('vinyl', { plainLyrics: true }))).toBe(current);
  });

  it('respects track offsets, motion preference, pause, buffering and lyric-free playback', async () => {
    const offset = await render('vinyl', { offset: 3000, motion: false });
    expect(offset).toContain('一扇窗');
    expect(offset).not.toContain('一盏灯');
    expect(offset).toContain('vd-deck is-still');
    const paused = await render('vinyl', { playing: false });
    expect(paused).not.toContain('is-spinning');
    expect(paused).toContain('rotate(-4.00deg)');
    const buffering = await render('vinyl', { buffering: true });
    expect(buffering).not.toContain('is-spinning');
    expect(buffering).not.toContain('rotate(-4.00deg)');
    const instrumental = await render('vinyl', { instrumental: true });
    expect(instrumental).not.toContain('data-vinyl-caption');
    expect(instrumental).not.toContain('data-vinyl-toggle');
    expect(instrumental).toContain('data-vinyl-deck');
  });
});
