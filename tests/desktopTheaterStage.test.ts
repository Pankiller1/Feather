import fs from 'node:fs';
import path from 'node:path';
import { compileTemplate, parse as parseSfc } from 'vue/compiler-sfc';
import { describe, expect, it } from 'vitest';
import { createPinia } from 'pinia';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { getSoloLyricState, prepareSoloLyrics } from '@/utils/soloLyrics';
import { paintTheaterGraffiti } from '@/utils/theaterInk';
import { useSettingsStore } from '@/stores/settings';
import DesktopTheaterLine from '@/desktop/components/DesktopTheaterLine.vue';
import { getTheaterPigment, getTheaterPlacement, theaterTiming } from '@/utils/theaterStage';
import { computeRelativeLuminance } from '@/services/playback/coverPalette';
import { sanitizeDesktopImmersiveMode } from '@/desktop/desktopState';
import { stageModeLabels } from '@/desktop/stageLayout';
import type { CoverPalette } from '@/types/music';
import { zhCN, zhTW, enUS } from '@/i18n/messages';

const palette: CoverPalette = {
  accentLight: '#3456BE',
  accentDark: '#6B96FF',
  fluidColors: ['#111111', '#222222', '#333333', '#444444'],
};

const rootDir = path.resolve(__dirname, '..');
const readText = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

describe('Desktop macOS Ink & Rouge / 黑色幽默 Stage Mode', () => {
  it('1. places each lyric line deterministically at random safe zones without repeating adjacent zones', () => {
    const a1 = getTheaterPlacement('song-hash-1', 0, '第一句歌词');
    const a2 = getTheaterPlacement('song-hash-1', 0, '第一句歌词');
    expect(a1).toEqual(a2);

    const placements = Array.from({ length: 9 }, (_, i) => getTheaterPlacement('song-hash-1', i, `第${i}句`));
    expect(new Set(placements.map(p => p.zone)).size).toBe(9);
    for (let i = 0; i < placements.length; i += 1) {
      const p = placements[i];
      expect(p.xPct).toBeGreaterThanOrEqual(35);
      expect(p.xPct).toBeLessThanOrEqual(65);
      expect(p.yPct).toBeGreaterThanOrEqual(26);
      expect(p.yPct).toBeLessThanOrEqual(64);
      expect(Math.abs(p.rotationDeg)).toBeLessThanOrEqual(2.5);
      if (i > 0) {
        expect(p.zone).not.toBe(placements[i - 1].zone);
        expect(p.rotationDeg * placements[i - 1].rotationDeg).toBeLessThan(0);
      }
    }
  });

  it('2. chooses a single stable spray color per cue with or without artwork', () => {
    for (const cover of [palette, null]) {
      const color = getTheaterPigment(cover, 0);
      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(getTheaterPigment(cover, 1)).not.toBe(color);
      expect(getTheaterPigment(cover, 0)).toBe(color);
    }
    const fallback = getTheaterPigment(null);
    expect(getTheaterPigment({ ...palette, hasCoverColor: false })).toBe(fallback);
    expect(getTheaterPigment({ ...palette, accentDark: 'invalid' })).toBe(fallback);
    const bright = getTheaterPigment({ ...palette, accentDark: '#ffff00' });
    expect(bright).not.toBe(getTheaterPigment(palette));
    expect(computeRelativeLuminance(bright)).toBeLessThanOrEqual(0.3);
  });

  it('3. includes translation in resolved lyric state when present', () => {
    const state = getSoloLyricState(
      [{ startMs: 1000, endMs: 4000, text: 'Hello world', translation: '你好世界' }],
      1500,
    );
    expect(state?.text).toBe('Hello world');
    expect(state?.translation).toBe('你好世界');
  });

  it('4. registers theater mode and renders the graffiti stage with shared controls', () => {
    expect(sanitizeDesktopImmersiveMode('theater')).toBe('theater');
    expect(zhCN['desktop.stage.modeTheater']).toBe('黑色幽默');
    expect(zhTW['desktop.stage.modeTheater']).toBe('黑色幽默');
    expect(enUS['desktop.stage.modeTheater'].trim().length).toBeGreaterThan(0);

    const rel = 'src/desktop/DesktopImmersiveStage.vue';
    const code = readText(rel);
    const parsed = parseSfc(code, { filename: rel });
    expect(parsed.errors).toEqual([]);
    if (parsed.descriptor.template) {
      const compiled = compileTemplate({
        source: parsed.descriptor.template.content,
        filename: rel,
        id: 'desktop-theater-stage',
      });
      expect(compiled.errors).toEqual([]);
    }
    expect(stageModeLabels.theater).toBe('desktop.stage.modeTheater');
    expect(code).toContain('data-stage-theater-view');
    expect(code).toContain('dt-theater-bg-veil');
    expect(code).toContain('<DesktopTheaterLine');
    expect(code).toContain('v-if="useLyricClock"');
    expect(code).toContain('data-stage-theater-controls');
    expect(code).not.toContain('v-html');
  });

  it('5. reuses the prepared line between ticks and shortens overlapping cues', () => {
    const timeline = prepareSoloLyrics([
      { startMs: 1600, endMs: 1900, text: '第二句' },
      { startMs: 1000, endMs: 3000, text: '第一句' },
      { startMs: 1300, endMs: 1400, text: ' ' },
    ]);
    const first = getSoloLyricState(timeline, 1000);
    expect(first?.durationMs).toBe(600);
    expect(getSoloLyricState(timeline, 1300)).toBe(first);
    expect(getSoloLyricState(timeline, 1600)?.text).toBe('第二句');
    expect(getSoloLyricState(timeline, 1100)).toBe(first);
    expect(getSoloLyricState(timeline, 7000)?.phase).toBe('hidden');
  });

  function renderLine(positionMs: number, { motion = true, translated = true, customFont = false, endMs = 4000 } = {}) {
    const line = getSoloLyricState([{
      startMs: 1000, endMs, text: '月落一池青', translation: 'Moonlight',
      words: [
        { text: '月落', startMs: 1200, durationMs: 500 },
        { text: '一池青', startMs: 2900, durationMs: 1100 },
      ],
    }], positionMs)!;
    const pinia = createPinia();
    const app = createSSRApp(() => h(DesktopTheaterLine, { line, songKey: 'song', palette, positionMs, motion }));
    app.use(pinia);
    const settings = useSettingsStore(pinia);
    settings.showTranslation = translated;
    settings.lyricFontFamily = customFont ? 'pingfang' : 'system';
    return renderToString(app);
  }

  it('6. shows the whole lyric and translation even before the first timed word', async () => {
    for (const position of [1000, 1500, 3500]) {
      const html = await renderLine(position);
      expect(html).toContain('data-stage-theater-lyric');
      expect(html.match(/<canvas\b/g)).toHaveLength(1);
      expect(html).toContain('data-stage-theater-graffiti');
      expect(html.indexOf('<canvas')).toBeLessThan(html.indexOf('dt-theater-text'));
      expect(html).toMatch(/Feather Caveat.*Feather Ma Shan Zheng.*Kaiti SC/);
      expect(html).toMatch(/class="dt-theater-text"[^>]*>月落一池青<\/div>/);
      expect(html).toMatch(/data-stage-theater-translation[^>]*>Moonlight<\/div>/);
      expect(html).not.toContain('data-stage-theater-glyphs');
    }
  });

  it('7. reveals only the paint, restores it after a seek, and respects reduced motion', async () => {
    const start = await renderLine(1000);
    expect(start).toMatch(/<canvas\b[^>]*mask-image:/);
    expect(start.slice(start.indexOf('dt-theater-text'))).not.toContain('mask-image:');
    expect(start).toContain('transparent 0%');
    const midway = await renderLine(1500);
    expect(midway).toContain('mask-image:');
    expect(midway).not.toContain('transparent 0%');
    // 270 ms delay + 780 ms sweep, with an 80 ms lyric lead.
    expect(await renderLine(1969)).toContain('mask-image:');
    expect(await renderLine(1970)).not.toContain('mask-image:');
    expect(await renderLine(1000)).toBe(start);
    const still = await renderLine(1000, { motion: false, customFont: true });
    expect(still).toContain('is-still');
    expect(still).not.toContain('mask-image:');
    expect(still).toContain('data-stage-theater-graffiti');
    expect(still).toContain('PingFang SC');
    expect(still).not.toContain('Feather Caveat');
    expect(still).toContain('月落一池青');
    expect(still).toContain('Moonlight');
    expect(await renderLine(1000, { translated: false })).not.toContain('Moonlight');
  });

  it('lets the paint linger after the text and scales both for rapid cues', () => {
    const normal = theaterTiming(Infinity);
    expect(normal.duration).toEqual({ enter: 440, leave: 850 });
    expect(normal.style['--theater-text-out']).toBe('520ms');
    expect(normal.style['--theater-paint-out']).toBe('850ms');
    const short = theaterTiming(400);
    expect(short.duration.enter).toBeLessThan(short.duration.leave);
    expect(short.duration.leave).toBeLessThan(400);
    expect(parseInt(short.style['--theater-text-out'])).toBeLessThan(short.duration.leave);
  });

  it('finishes spraying before a short lyric changes', async () => {
    expect(await renderLine(1180, { endMs: 1400 })).toContain('mask-image:');
    expect(await renderLine(1250, { endMs: 1400 })).not.toContain('mask-image:');
  });

  it('8. varies spray density without mixing another pigment into the strokes or mist', () => {
    const width = 384, height = 160;
    const paint = (seed: number, pigment = '#3456BE') => {
      const data = new Uint8ClampedArray(width * height * 4);
      const ctx = {
        canvas: { width, height },
        createImageData: () => ({ data: new Uint8ClampedArray(data.length), width, height }),
        putImageData(image: ImageData) { data.set(image.data); },
      } as unknown as CanvasRenderingContext2D;
      paintTheaterGraffiti(ctx, seed, pigment);
      return data;
    };
    const pixels = paint(42);
    const alpha = pixels.filter((_, i) => i % 4 === 3);
    // Even behind the lettering, keep both light mist and dense passes of paint.
    const middle = alpha.filter((_, i) => {
      const x = i % width, y = Math.floor(i / width);
      return x >= width / 4 && x < 3 * width / 4 && y >= height / 4 && y < 3 * height / 4;
    });
    expect(middle.filter(a => a < 70).length / middle.length).toBeGreaterThan(.2);
    expect(middle.filter(a => a > 180).length / middle.length).toBeGreaterThan(.3);
    // Wet patches reach full coverage beside worn areas on the same stroke.
    expect(middle.filter(a => a === 255).length / middle.length).toBeGreaterThan(.05);
    expect(alpha.some(a => a > 0 && a < 80)).toBe(true);
    expect(alpha.slice(0, width).some(Boolean)).toBe(false);
    expect(alpha.slice(-width).some(Boolean)).toBe(false);
    const colors = (data: Uint8ClampedArray) => {
      const used = new Set<number>();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]) used.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      }
      return used;
    };
    expect(colors(pixels)).toEqual(new Set([0x3456be]));
    expect(colors(paint(42, '#dc427d'))).toEqual(new Set([0xdc427d]));
    const same = paint(42), other = paint(43);
    expect(pixels.every((value, i) => value === same[i])).toBe(true);
    expect(pixels.some((value, i) => value !== other[i])).toBe(true);
  });
});
