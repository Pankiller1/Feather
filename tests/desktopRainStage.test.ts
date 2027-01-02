import { createPinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sanitizeDesktopImmersiveMode, useDesktopStore } from '@/desktop/desktopState';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import LyricAppearancePopover from '@/components/LyricAppearancePopover.vue';
import { rainGlyphFont, rainGlyphLayout, rainLineAt, rainWrapTokens, rainWritingLine } from '@/desktop/rain/lettering';
import { createRainField } from '@/desktop/rain/water';
import { prepareStageCues } from '@/utils/stageCues';
import { useSettingsStore, type RainIntensity, type RainLyricStyle } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import { echoSystem } from '@/native/echoSystem';
import { zhCN, zhTW, enUS } from '@/i18n/messages';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const lines = [
  { startMs: 0, endMs: 500, text: '作词：南枝' },
  { startMs: 1000, endMs: 9000, text: '雨声', translation: 'Rain', romanization: 'yǔ shēng',
    words: [{ text: '雨', startMs: 1200, durationMs: 500 }, { text: '声', startMs: 2200, durationMs: 800 }] },
  { startMs: 9500, endMs: 12000, text: '窗外' },
  { startMs: 12000, endMs: 14000, text: '路灯' },
];

describe('Endless Rain', () => {
  it('keeps a cleared stroke visible until handoff and re-fogs on the playback clock', () => {
    const cues = prepareStageCues([
      { text: '雨落', startMs: 0, endMs: 2000 },
      { text: '在你心上', startMs: 2000, endMs: 5000 },
    ]);
    const at = (ms: number) => rainLineAt(cues, ms, true, true);
    expect(at(1999)?.opacity).toBe(1);
    expect(at(2000)?.previous).toBe(cues[0]);
    expect(at(5750)?.opacity).toBeCloseTo(.5);
    expect(at(6500)).toBeNull();
    expect(at(1999)?.opacity).toBe(1);
    expect(rainLineAt(cues, 1999, true)?.opacity).toBeLessThan(.1);
  });

  it('approaches full size once per cue, independently of playback history or word timing', () => {
    const cues = prepareStageCues([
      { text: '窗外的雨', startMs: 1000, endMs: 5000 },
      { text: '滴答', startMs: 5000, endMs: 5500 },
    ]);
    const scale = (ms: number) => rainLineAt(cues, ms, true)?.scale;
    expect(scale(1000)).toBeCloseTo(.6);
    expect(scale(1550)).toBeCloseTo(.9);
    expect(scale(2100)).toBe(1);
    expect(scale(4990)).toBe(1);
    expect(scale(5000)).toBeGreaterThan(.9);
    expect(scale(5000)).toBeLessThan(1);
    expect(scale(5200)).toBe(1);
    expect(scale(1550)).toBeCloseTo(.9);
    expect(rainLineAt(cues, 1000, false)?.scale).toBe(1);
  });

  it('keeps the full lyric and timed rests, then lets the glass fog over during a break', () => {
    const cues = prepareStageCues(lines);
    const at = (ms: number) => rainLineAt(cues, ms, true);
    expect(at(1199)).toBeNull();
    expect(at(1800)?.line).toMatchObject({ ...lines[1], startMs: 1200, endMs: 3000 });
    expect(at(2400)?.line).toBe(at(1800)?.line);
    expect(at(3000)?.opacity).toBe(1);
    expect(at(3750)?.opacity).toBeCloseTo(.5);
    expect(at(4500)).toBeNull();
    expect(at(12000)?.line.text).toBe('路灯');
    expect(at(12000)?.previous?.text).toBe('窗外');
    expect(at(9600)?.previous).toBeUndefined();
    expect(rainLineAt(cues, 12000, false)?.previous).toBeUndefined();
    expect(at(9600)?.line.text).toBe('窗外');
    expect(rainLineAt(cues, 1200, false)?.opacity).toBe(1);
    expect(rainLineAt(cues, 3000, false)).toBeNull();
    expect(lines[1].endMs).toBe(9000);
  });

  it('ignores broken timing and falls back to an intact line', () => {
    const cues = prepareStageCues([{ ...lines[1], text: '长长的雨声' }]);
    expect(cues[0].words).toHaveLength(0);
    expect(rainLineAt(cues, 5000, true)?.line.text).toBe('长长的雨声');
  });

  it('writes Chinese one character at a time, splitting KRC words and pacing LRC lines', () => {
    const cues = prepareStageCues([
      { text: '雨声', startMs: 1000, endMs: 5000, words: [{ text: '雨声', startMs: 1200, durationMs: 1000 }] },
    ]);
    const split = rainWritingLine(cues[0], true);
    expect(split.words.map(w => w.text)).toEqual(['雨', '声']);
    expect(split.words[0]).toMatchObject({ startMs: 1200, durationMs: 500 });
    expect(split.words[1]).toMatchObject({ startMs: 1700, durationMs: 500 });
    const lrc = prepareStageCues([{ text: '窗外', startMs: 1000, endMs: 5000 }])[0];
    const paced = rainWritingLine(lrc, true);
    expect(paced.words.map(w => w.text)).toEqual(['窗', '外']);
    expect(paced.words[0].startMs).toBe(1000);
    expect(paced.words[1].startMs).toBeGreaterThan(1000);
    expect(paced.words[1].startMs + paced.words[1].durationMs).toBeLessThanOrEqual(5000);
    expect(rainWritingLine(lrc, false)).toBe(lrc);
  });

  it('merges timed syllables into whole English words and keeps the first onset', () => {
    const [cue] = prepareStageCues([{
      text: 'Still waiting for you', startMs: 1000, endMs: 5000, words: [
        { text: 'St', startMs: 1000, durationMs: 100 },
        { text: 'ill', startMs: 1100, durationMs: 300 },
        { text: 'wait', startMs: 1500, durationMs: 300 },
        { text: 'ing', startMs: 1800, durationMs: 400 },
        { text: 'for you', startMs: 2500, durationMs: 1000 },
      ],
    }]);
    expect(rainWritingLine(cue, true).words).toEqual([
      { text: 'Still', startMs: 1000, durationMs: 400 },
      { text: 'waiting', startMs: 1500, durationMs: 700 },
      { text: 'for', startMs: 2500, durationMs: 500 },
      { text: 'you', startMs: 3000, durationMs: 500 },
    ]);
    expect(cue.words).toHaveLength(5);
  });

  it('keeps contractions, hyphenated words and punctuation together in a mixed line', () => {
    const [cue] = prepareStageCues([{
      text: "雨落，Don’t stop, it's a rain-soaked night.", startMs: 1200, endMs: 5200,
    }]);
    const words = rainWritingLine(cue, true).words;
    expect(words.map(w => w.text)).toEqual(['雨', '落，', 'Don’t', 'stop,', "it's", 'a', 'rain-soaked', 'night.']);
    expect(words[0].startMs).toBe(1200);
    expect(words.at(-1)!.startMs).toBeLessThan(4400);
  });

  it.each([[1600, 900], [550, 720], [1080, 430]])('reserves space for long words at %i × %i', (w, h) => {
    const [cue] = prepareStageCues([{
      text: 'Somewhere in the night a window stays wide open', startMs: 1000, endMs: 5200,
    }]);
    const measure = (s: string) => s.length * 60;
    const layout = (motion: boolean) => rainGlyphLayout(cue, w, h, 'xlarge', motion, measure);
    const glyphs = layout(true);
    expect(glyphs.map(g => g.text)).toEqual(cue.text.split(' '));
    expect(layout(false)).toEqual(glyphs.map(g => ({ ...g, startMs: cue.startMs })));
    for (const [i, a] of glyphs.entries()) {
      expect(a.width).toBeGreaterThanOrEqual(a.size * measure(a.text) / 100);
      expect(a.x - a.width / 2).toBeGreaterThan(0);
      expect(a.x + a.width / 2).toBeLessThan(w);
      expect(a.y - a.height / 2).toBeGreaterThan(0);
      expect(a.y + a.height / 2).toBeLessThan(h * .74);
      for (const b of glyphs.slice(0, i)) {
        expect(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
          Math.abs(a.y - b.y) >= (a.height + b.height) / 2).toBe(true);
      }
    }
  });

  it.each([
    { w: 1600, h: 900, vertical: false, text: '窗外落下的雨' },
    { w: 540, h: 960, vertical: true, text: '窗外落下的雨' },
  ])('keeps a short phrase on one reading path at $w × $h', ({ w, h, vertical, text }) => {
    const [line] = prepareStageCues([{ text, startMs: 1000, endMs: 4200 }]);
    const glyphs = rainGlyphLayout(line, w, h, 'standard', true);
    expect(glyphs.map(g => g.text).join('')).toBe(text);
    for (const [i, next] of glyphs.slice(1).entries()) {
      const prev = glyphs[i];
      if (vertical) expect(next.y - prev.y).toBeGreaterThan((prev.height + next.height) / 2);
      else expect(next.x - prev.x).toBeGreaterThan((prev.width + next.width) / 2);
    }
  });

  it.each([
    { w: 1280, h: 720, vertical: false, text: '窗边的水滴，沿着玻璃画出一条蜿蜒的小路。' },
    { w: 480, h: 800, vertical: true, text: '窗边的水滴，沿着玻璃画出一条蜿蜒的小路。' },
    { w: 480, h: 800, vertical: false, text: '雨落，Don’t stop, it’s a rain-soaked night.' },
  ])('wraps into ordered, non-overlapping bands at $w × $h ($vertical)', ({ w, h, vertical, text }) => {
    const [line] = prepareStageCues([{ text, startMs: 1700, endMs: 8200 }]);
    const glyphs = rainGlyphLayout(line, w, h, 'xlarge', true);
    expect(glyphs.map(g => g.text)).toEqual(rainWritingLine(line, true).words.map(t => t.text));
    let end = 0, bandEnd = 0, previousBandEnd = 0;
    for (const g of glyphs) {
      const [along, across, length, breadth] = vertical ? [g.y, g.x, g.height, g.width] : [g.x, g.y, g.width, g.height];
      if (along < end) {
        previousBandEnd = bandEnd;
        end = 0;
      }
      expect(along - length / 2).toBeGreaterThan(end);
      expect(across - breadth / 2).toBeGreaterThan(previousBandEnd);
      expect(g.x + g.width / 2).toBeLessThanOrEqual(w * .93 + 1e-6);
      expect(g.y + g.height / 2).toBeLessThanOrEqual(h * .73 + 1e-6);
      end = along + length / 2;
      bandEnd = Math.max(bandEnd, across + breadth / 2);
    }
    expect(previousBandEnd).toBeGreaterThan(0);
  });

  it('scatters complete glyphs at stable random positions without overlapping', () => {
    const cue = prepareStageCues([
      { text: '晚霞寄来一封信', startMs: 1000, endMs: 5200,
        words: [{ text: '晚霞寄来一封信', startMs: 1000, durationMs: 4200 }] },
    ])[0];
    const first = rainGlyphLayout(cue, 1600, 900, 'standard', true);
    expect(first.map(g => g.text)).toEqual(Array.from('晚霞寄来一封信'));
    expect(first.map(g => g.startMs)).toEqual([1000, 1600, 2200, 2800, 3400, 4000, 4600]);
    expect(new Set(first.map(g => `${Math.round(g.x)},${Math.round(g.y)}`)).size).toBe(7);
    expect(new Set(first.map(g => Math.round(g.y))).size).toBeGreaterThan(4);
    for (const glyph of first) {
      expect(glyph.x).toBeGreaterThan(0);
      expect(glyph.x).toBeLessThan(1600);
      expect(glyph.y).toBeGreaterThan(0);
      expect(glyph.y).toBeLessThan(900);
      expect(Math.abs(glyph.angle)).toBeLessThanOrEqual(.115);
      expect(glyph.size).toBeGreaterThan(0);
    }
    for (let i = 0; i < first.length; i += 1) {
      for (let j = i + 1; j < first.length; j += 1) {
        const gap = (first[i].size + first[j].size) * .55;
        expect(Math.hypot(first[i].x - first[j].x, first[i].y - first[j].y)).toBeGreaterThanOrEqual(gap * 1.1);
      }
    }
    expect(rainGlyphLayout(cue, 1600, 900, 'standard', true)).toEqual(first);
    expect(rainGlyphLayout(cue, 1600, 900, 'standard', false).every(g => g.startMs === 1000)).toBe(true);
    expect(rainGlyphFont('晚', 100)).toContain('"Jason Handwriting 1"');
    expect(rainGlyphFont('A', 100)).toMatch(/^400 100px "Nothing You Could Do"/);
    expect(rainGlyphFont('雨 Rain', 100)).toMatch(/Nothing You Could Do.*Jason Handwriting 1/);
    expect(rainGlyphFont('かな', 100)).toContain('Mincho');
  });

  it('keeps punctuation with handwritten words while retaining spaces and real timings', () => {
    const cue = { text: 'Rain keeps falling, 我想你。', startMs: 0, endMs: 4000, words: [] };
    const tokens = rainWrapTokens(cue).map(word => word.text);
    expect(tokens.join('')).toBe(cue.text);
    expect(tokens).toContain('falling,');
    expect(tokens).toContain('你。');
    const timed = { ...cue, words: [{ text: cue.text, startMs: 0, durationMs: 2000 }] };
    expect(rainWrapTokens(timed)).toBe(timed.words);
  });

  it('registers rain with shared playback, timing, caption preferences and no fluid backdrop', async () => {
    expect(sanitizeDesktopImmersiveMode('rain')).toBe('rain');
    expect([zhCN, zhTW, enUS].map(m => m['desktop.stage.modeRain'])).toEqual(['雨一直下', '雨一直下', 'Endless Rain']);
    vi.useFakeTimers();
    const pinia = createPinia();
    const desktop = useDesktopStore(pinia);
    desktop.openImmersive('rain');
    const player = usePlayerStore(pinia);
    player.queue = [{ title: '晚潮', artist: '南枝', id: 'abc', hash: 'abc', album: '', duration: 99, coverUrl: '' }];
    player.currentIndex = 0;
    player.lyrics.lines = lines;
    player.currentTimeMs = 900;
    const settings = useSettingsStore(pinia);
    settings.adjustLyricOffset('abc', 500);
    settings.showTranslation = settings.showRomanization = true;
    const render = () => renderToString(createSSRApp(DesktopImmersiveStage).use(pinia));
    const html = await render();
    expect(html).toContain('data-stage-rain-view');
    expect(html).toContain('data-stage-rain-controls');
    expect(html).toContain('data-stage-solo-progress');
    expect(html).toContain('data-stage-rain-lyric');
    expect(html).toContain('yǔ shēng');
    expect(html).toContain('>Rain<');
    expect(html).not.toContain('data-fluid-static');
    settings.showTranslation = settings.showRomanization = false;
    expect(await render()).not.toMatch(/yǔ shēng|>Rain</);
    player.lyrics.lines = [];
    const instrumental = await render();
    expect(instrumental).toContain('data-stage-rain-view');
    expect(instrumental).not.toContain('data-stage-rain-lyric');
  });

  it('persists the rain level, accepts older backups and exposes it only in the rain menu', async () => {
    const saved = new Map<string, unknown>();
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) => saved.get(key) ?? fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { saved.set(key, value); });
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    expect(settings.rainIntensity).toBe('steady');
    expect(settings.rainLyricStyle).toBe('scatter');
    settings.rainIntensity = 'heavy';
    settings.rainLyricStyle = 'line';
    await nextTick();
    const pinia = createPinia();
    const restored = useSettingsStore(pinia);
    await restored.hydrate();
    await restored.importSnapshot({ lyricFontSize: 'large' });
    expect(restored.exportSnapshot()).toMatchObject({ rainIntensity: 'heavy', rainLyricStyle: 'line' });
    const menu = (rain: boolean) => renderToString(createSSRApp(LyricAppearancePopover, { open: true, rain }).use(pinia));
    const html = await menu(true);
    expect(html).toContain('aria-pressed="true" data-rain-intensity="heavy"');
    expect(html.match(/data-rain-intensity=/g)).toHaveLength(3);
    expect(html).toContain('aria-pressed="true" data-rain-lyric-style-opt="line"');
    expect(html.match(/data-rain-lyric-style-opt=/g)).toHaveLength(2);
    expect(html).not.toMatch(/data-lyric-(font|color|spacing|align)-opt/);
    expect(await menu(false)).not.toContain('data-rain-intensity');
    await restored.importSnapshot({ rainIntensity: 'invalid' as RainIntensity, rainLyricStyle: 'invalid' as RainLyricStyle });
    expect(restored.rainIntensity).toBe('steady');
    expect(restored.rainLyricStyle).toBe('scatter');
  });
});

describe('Rain on the window', () => {
  it('preserves existing drops on resize and intensity changes, and old trails evaporate', () => {
    let seed = 73;
    const field = createRainField(1.6, 'steady', () => (seed = seed * 16807 % 2147483647) / 2147483647);
    const start = field.drops[0];
    const oldY = start.y / field.height;
    const oldTrace = field.trails[0];
    const count = field.drops.length;
    field.resize(2);
    expect(start.y / field.height).toBeCloseTo(oldY);
    field.setIntensity('heavy');
    expect(field.drops.length).toBeGreaterThan(count);
    field.setIntensity('light');
    expect(field.drops.length).toBeLessThan(count);
    expect(field.drops[0]).toBe(start);
    const y = start.y;
    field.step(1 / 30);
    expect(start.y).toBeGreaterThan(y);
    for (let i = 0; i < 150; i++) field.step(1 / 30);
    expect(field.trails).not.toContain(oldTrace);
    expect(field.trails.length).toBeGreaterThan(0);
  });
});
