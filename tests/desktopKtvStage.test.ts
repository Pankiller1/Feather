import { createPinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import DesktopKtvStage from '@/desktop/components/DesktopKtvStage.vue';
import LyricAppearancePopover from '@/components/LyricAppearancePopover.vue';
import { sanitizeDesktopImmersiveMode, useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore, type KtvSignStyle, type LyricFontSize } from '@/stores/settings';
import { echoSystem } from '@/native/echoSystem';
import { createFlowScene, flowColors } from '@/utils/ktvFlow';
import { ktvFrame, prepareKtvLyrics } from '@/utils/ktvLyrics';
import {
  buildPaletteFromSamples, computeRelativeLuminance, DEFAULT_APPLE_PALETTE, hexToRgb, rgbToHsl,
} from '@/services/playback/coverPalette';
import { computeWordSweepPosPercent } from '@/utils/lyricClock';
import { parseKrcText, parseLrcText, parseNeteaseYrcText } from '@/services/playback/krcParser';
import { zhCN, zhTW, enUS } from '@/i18n/messages';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const lines = [
  { startMs: 0, endMs: 800, text: '南枝 - 末班车的窗' },
  { startMs: 900, endMs: 3000, text: '作词：南枝' },
  { startMs: 8000, endMs: 10500, text: '甲', translation: 'Translation', romanization: 'Jia' },
  { startMs: 11000, endMs: 14100, text: '乙' },
  { startMs: 14000, endMs: 16000, text: '丙' },
  { startMs: 24000, endMs: 26000, text: '丁' },
  { startMs: 27000, endMs: 29000, text: '戊' },
];
const cues = prepareKtvLyrics(lines, '末班车的窗', '南枝');
const at = (ms: number) => ktvFrame(cues, ms);
const rows = (ms: number) => at(ms).rows.map(row => row?.text);

describe('KTV cue timeline', () => {
  it('skips timed credits, counts down to the actual first note and stops at onset', () => {
    expect(at(1000).showTitle).toBe(true);
    expect(rows(1000)).toEqual([]);
    expect(rows(4000)).toEqual([]);
    expect(at(4825)).toMatchObject({ opacity: 0.5, dots: 0, showTitle: false });
    expect(rows(5000)).toEqual(['甲', '乙']);
    expect([4999, 5000, 5999, 6000, 6999, 7000, 7999, 8000].map(t => at(t).dots)).toEqual([0, 3, 3, 2, 2, 1, 1, 0]);
    expect(at(8000).showTitle).toBe(false);
  });

  it('keeps the preview in place, even after a seek, and restarts a verse on top after an odd-length stanza', () => {
    expect(rows(10700)).toEqual(['甲', '乙']);
    expect(at(10700).dots).toBe(0);
    expect(rows(11000)).toEqual(['丙', '乙']);
    expect(rows(14200)).toEqual(['丙', '乙']);
    expect(rows(17500)).toEqual([]);
    expect(rows(20000)).toEqual([]);
    expect(rows(21000)).toEqual(['丁', '戊']);
    expect([20999, 21000, 22000, 23000, 24000].map(t => at(t).dots)).toEqual([0, 3, 2, 1, 0]);
    expect(rows(27500)).toEqual(['丁', '戊']);
    expect(rows(30000)).toEqual([]);
    expect(at(30000).dots).toBe(0);
    expect(rows(12000)).toEqual(['丙', '乙']);
    expect(lines[3].endMs).toBe(14100);
    expect(cues[1].endMs).toBe(14000);
  });

  it('preserves absolute word onsets, held notes and rests in both KRC and YRC', () => {
    for (const song of [
      parseKrcText('[6000,13000]<500,1000,0>南 <2500,1500,0>风'),
      parseNeteaseYrcText('[6000,13000](6500,1000,0)南 (8500,1500,0)风'),
    ]) {
      const lyrics = prepareKtvLyrics([...song.lines, { text: '再起', startMs: 19000, endMs: 22000 }]);
      const [first, second] = lyrics[0].words;
      expect(lyrics[0].startMs).toBe(6500);
      expect(ktvFrame(lyrics, 6400).dots).toBe(1);
      expect(first.text + second.text).toBe('南 风');
      expect(computeWordSweepPosPercent(first, 8000)).toBe(0);
      expect(computeWordSweepPosPercent(second, 8000)).toBe(100);
      expect(computeWordSweepPosPercent(second, 9250)).toBe(50);
      expect(ktvFrame(lyrics, 16000).dots).toBe(3);
    }
  });

  it('bounds line-only estimates and does not invent a pause on ordinary LRC lines', () => {
    const lrc = parseLrcText('[00:00]起风\n[00:07]落雨\n[00:26]天晴');
    const lyrics = prepareKtvLyrics(lrc.lines);
    expect(ktvFrame(lyrics, 0).dots).toBe(0);
    expect(ktvFrame(lyrics, 5400).dots).toBe(0);
    expect(computeWordSweepPosPercent(lyrics[0].words[0], 3500)).toBe(50);
    expect(ktvFrame(lyrics, 17500).rows).toEqual([]);
    expect(ktvFrame(lyrics, 23000).dots).toBe(3);
    expect(ktvFrame([], 0)).toMatchObject({ rows: [], dots: 0, showTitle: true });
  });

  it('handles explicit blank cues, short intros, invalid words, and a missing final end', () => {
    const lyrics = prepareKtvLyrics([
      { startMs: 12000, endMs: 0, text: '终' },
      { startMs: 1500, endMs: 12000, text: '初', words: [{ text: '误', startMs: 2200, durationMs: 800 }] },
      { startMs: 5000, endMs: 6000, text: ' ' },
    ]);
    expect(lyrics[0].words[0]).toMatchObject({ text: '初', durationMs: 3500 });
    expect(ktvFrame(lyrics, 0).dots).toBe(2);
    expect(ktvFrame(lyrics, 9100).dots).toBe(3);
    expect(ktvFrame(lyrics, 17000).rows).toEqual([]);
  });
});

describe('Musicman phrase breaks', () => {
  const first = '路边的灯亮起来';
  const second = '橱窗映出一片海';

  it('splits long LRC lines at whitespace, alternating rows across source lines and seeks', () => {
    const source = [
      { text: first + '  \u3000' + second, startMs: 5000, endMs: 11000 },
      { text: '回望', startMs: 11000, endMs: 13000 },
      { text: '新的段落', startMs: 21000, endMs: 25000 },
    ];
    const lyrics = prepareKtvLyrics(source);
    expect(lyrics.map(c => [c.text, c.row, c.startsVerse])).toEqual([
      [first, 0, true], [second, 1, false], ['回望', 0, false], ['新的段落', 0, true],
    ]);
    expect(lyrics[0].words).toEqual([{ text: first, startMs: 5000, durationMs: 3000 }]);
    expect(lyrics[1].words).toEqual([{ text: second, startMs: 8000, durationMs: 3000 }]);
    expect(ktvFrame(lyrics, 2000)).toMatchObject({ dots: 3, rows: [lyrics[0], lyrics[1]] });
    expect(ktvFrame(lyrics, 8000)).toMatchObject({ dots: 0, active: lyrics[1], rows: [lyrics[2], lyrics[1]] });
    expect(ktvFrame(lyrics, 18000).dots).toBe(3);
    expect(ktvFrame(lyrics, 7999).active).toBe(lyrics[0]);
    expect(source[0].text).toBe(first + '  \u3000' + second);
  });

  it('keeps timed syllables and rests across a break without inserting another countdown', () => {
    for (const song of [
      parseKrcText(`[5000,12000]<0,700,0>路边的<700,1100,0>灯亮起来 <8200,2100,0>${second}`),
      parseNeteaseYrcText(`[5000,12000](5000,700,0)路边的(5700,1100,0)灯亮起来 (13200,2100,0)${second}`),
    ]) {
      const before = JSON.stringify(song.lines);
      const lyrics = prepareKtvLyrics(song.lines);
      expect(lyrics.map(c => [c.text, c.startMs, c.endMs])).toEqual([[first, 5000, 6800], [second, 13200, 15300]]);
      expect(lyrics[0].words[1]).toEqual({ text: '灯亮起来', startMs: 5700, durationMs: 1100 });
      expect(ktvFrame(lyrics, 11500)).toMatchObject({ dots: 0, rows: [lyrics[0], lyrics[1]] });
      expect(computeWordSweepPosPercent(lyrics[1].words[0], 14250)).toBe(50);
      expect(JSON.stringify(song.lines)).toBe(before);
    }
  });

  it('breaks one timed token proportionally and leaves adjacent word timings alone', () => {
    const lyrics = prepareKtvLyrics([{
      text: first + ' ' + second, startMs: 2000, endMs: 9000,
      words: [
        { text: '路边的', startMs: 2000, durationMs: 1000 },
        { text: '灯亮起来 橱窗', startMs: 3500, durationMs: 3000 },
        { text: '映出一片海', startMs: 7000, durationMs: 2000 },
      ],
    }]);
    expect(lyrics[0].words[1]).toEqual({ text: '灯亮起来', startMs: 3500, durationMs: 2000 });
    expect(lyrics[1].words).toEqual([
      { text: '橱窗', startMs: 5500, durationMs: 1000 },
      { text: '映出一片海', startMs: 7000, durationMs: 2000 },
    ]);
  });

  it('balances multi-word lines without splitting individual words, short lines or unspaced text', () => {
    const prepare = (text: string) => prepareKtvLyrics([{ text, startMs: 0, endMs: 6000 }]);
    expect(prepare('南 风').map(c => c.text)).toEqual(['南 风']);
    expect(prepare(first + second).map(c => c.text)).toEqual([first + second]);
    const english = prepare('seven quiet lanes seven quiet lanes seven quiet lanes');
    expect(english.map(c => c.text)).toEqual(Array(3).fill('seven quiet lanes'));
    expect(english.map(c => c.row)).toEqual([0, 1, 0]);
    expect(english[2].endMs).toBe(6000);
  });

  it('uses the selected font size to leave room for the stagger without changing the shared lyrics', async () => {
    const pinia = createPinia();
    const player = usePlayerStore(pinia);
    const settings = useSettingsStore(pinia);
    const text = '风吹过那条街 漫过石桥边';
    player.lyrics.lines = [{ text, startMs: 1000, endMs: 6500 }];
    const stage = () => renderToString(createSSRApp(DesktopKtvStage, { positionMs: 2500, motion: false }).use(pinia));
    settings.lyricFontSize = 'standard';
    expect((await stage()).match(/data-ktv-row=/g)).toHaveLength(1);
    settings.lyricFontSize = 'xlarge';
    const html = await stage();
    expect(html.match(/data-ktv-row=/g)).toHaveLength(2);
    expect(html).not.toContain(text);
    expect(player.lyrics.lines).toEqual([{ text, startMs: 1000, endMs: 6500 }]);
  });

  it('honors clipped line ends and never inserts an onset after the next source line', () => {
    const text = first + ' ' + second;
    const next = { text: '下一句', startMs: 5000, endMs: 9000 };
    const clipped = prepareKtvLyrics([{ text, startMs: 0, endMs: 9000 }, { text: '', startMs: 3000, endMs: 3200 }, next]);
    expect(clipped.map(c => c.startMs)).toEqual([0, 1500, 5000]);
    expect(clipped[1].endMs).toBe(3000);
    const overlap = prepareKtvLyrics([{
      text, startMs: 0, endMs: 9000, words: [
        { text: first, startMs: 0, durationMs: 4500 },
        { text: second, startMs: 5500, durationMs: 3500 },
      ],
    }, next]);
    expect(overlap.map(c => c.startMs)).toEqual([0, 5000]);
    expect(ktvFrame(overlap, 5000).active?.text).toBe(next.text);
  });
});

describe('Flow', () => {
  it('groups similar hues, favors broad areas and retains four distinct artwork colors', () => {
    const samples = [
      ...Array(18).fill('#2a5599'), ...Array(3).fill('#264994'), ...Array(10).fill('#c03278'),
      ...Array(6).fill('#ffb06c'), ...Array(4).fill('#229868'), '#ff0000', '#000000', '#bcbcbc',
    ].map(hexToRgb);
    const palette = buildPaletteFromSamples(samples);
    const hue = (hex: string) => Math.round(rgbToHsl(hexToRgb(hex)).h);
    expect(palette.artworkColors).toHaveLength(4);
    const colors = flowColors(palette);
    expect(colors).toHaveLength(4);
    const hues = colors.map(hue);
    expect(hues[0]).toBeGreaterThan(210);
    expect(hues[0]).toBeLessThan(225);
    expect(palette.artworkColors?.slice(1)).toEqual(['#c03278', '#ffb06c', '#229868']);
    // The brightness adjustment rounds back to 8-bit RGB.
    palette.artworkColors!.forEach((hex, i) => expect(Math.abs(hues[i] - hue(hex))).toBeLessThanOrEqual(1));
  });

  it('extends a single hue and falls back to blue-violet for missing or gray artwork', () => {
    const green = flowColors(buildPaletteFromSamples([hexToRgb('#168e79')]));
    expect(new Set(green).size).toBe(4);
    expect(green.every(hex => hexToRgb(hex).g > hexToRgb(hex).r)).toBe(true);
    const fallback = flowColors(DEFAULT_APPLE_PALETTE);
    expect(flowColors(buildPaletteFromSamples([hexToRgb('#777777')]))).toEqual(fallback);
    expect(green).not.toEqual(fallback);
  });

  it.each([
    { samples: [] },
    { samples: ['#ffff00'] },
    { samples: ['#00ff00'] },
    { samples: ['#00ffff'] },
    { samples: ['#ff0000'] },
    { samples: ['#0000ff'] },
    { samples: ['#fff2d9', '#d4ffdd', '#e1fcff', '#ffe177'] },
  ])('keeps the glow and shadow distinct without glare for $samples', ({ samples }) => {
    const colors = flowColors(buildPaletteFromSamples(samples.map(hexToRgb)));
    const [main, side, glow, shadow] = colors.map(computeRelativeLuminance);
    expect(glow).toBeLessThanOrEqual(.16);
    expect(glow).toBeGreaterThan(Math.max(main, side));
    expect(shadow).toBeLessThan(Math.min(main, side));
    for (const hex of colors) expect(rgbToHsl(hexToRgb(hex)).s).toBeLessThan(.75);
  });

  it('blends smoothly over time with a stable paused frame and no audio input', () => {
    const width = 48, height = 27;
    const data = new Uint8ClampedArray(width * height * 4);
    const ctx = {
      canvas: { width, height }, createImageData: () => ({ data }), putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const paint = createFlowScene(ctx, flowColors(DEFAULT_APPLE_PALETTE));
    paint(0);
    const start = data.slice();
    const difference = () => data.reduce((n, value, i) => n + Math.abs(value - start[i]), 0) / data.length;
    paint(.06);
    expect(difference()).toBeLessThan(1);
    paint(15);
    expect(difference()).toBeGreaterThan(5);
    paint(0);
    expect(data).toEqual(start);
  });
});

describe('Desktop KTV stage', () => {
  it('uses the current artwork without altering the shared player palette', () => {
    const warm = buildPaletteFromSamples([hexToRgb('#ed3c0c'), hexToRgb('#ed9c0e')]);
    const cool = buildPaletteFromSamples([hexToRgb('#00b3aa'), hexToRgb('#145fe7')]);
    const before = JSON.stringify(warm);
    expect(flowColors(warm)).not.toEqual(flowColors(cool));
    expect(JSON.stringify(warm)).toBe(before);
  });

  it('renames the sing-along stage without changing the saved mode or preferences', async () => {
    expect(sanitizeDesktopImmersiveMode('ktv')).toBe('ktv');
    expect(zhCN['desktop.stage.modeKtv']).toBe('音你而在');
    expect(zhTW['desktop.stage.modeKtv']).toBe('音你而在');
    expect(enUS['desktop.stage.modeKtv']).toBe('Musicman');
    vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValue({ ktvBackground: 'retired', ktvHighlight: 'pink' });
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    expect(settings.exportSnapshot()).not.toHaveProperty('ktvBackground');
    expect(settings.exportSnapshot()).toMatchObject({ ktvHighlight: 'pink', lyricHighlightColor: 'white' });
  });

  it('defaults to retro and restores a chosen sign independently of the lyric color', async () => {
    const saved = new Map<string, unknown>();
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) => saved.get(key) ?? fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { saved.set(key, value); });
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    expect(settings.ktvSignStyle).toBe('retro');
    settings.ktvSignStyle = 'script';
    await nextTick();
    const restored = useSettingsStore(createPinia());
    await restored.hydrate();
    expect(restored.ktvSignStyle).toBe('script');
    await restored.importSnapshot({ ktvHighlight: 'gold' });
    expect(restored.ktvSignStyle).toBe('script');
    await restored.importSnapshot({ ktvSignStyle: 'unknown' as KtvSignStyle });
    expect(restored.exportSnapshot()).toMatchObject({ ktvSignStyle: 'retro', ktvHighlight: 'gold' });
  });

  it('shows both options only in the KTV appearance menu', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).ktvSignStyle = 'script';
    const menu = (ktv: boolean) => renderToString(createSSRApp(LyricAppearancePopover, { open: true, ktv }).use(pinia));
    const html = await menu(true);
    expect(html).toContain('aria-pressed="true" data-ktv-sign-option="script"');
    expect(html).toContain('aria-pressed="false" data-ktv-sign-option="retro"');
    expect(await menu(false)).not.toContain('data-ktv-sign-option');
    for (const messages of [zhCN, zhTW, enUS]) {
      expect(messages['desktop.stage.ktvSignRetro']).not.toBe(messages['desktop.stage.ktvSignScript']);
    }
  });

  async function render(ms: number, withLyrics = true, motion = false, sign: KtvSignStyle = 'retro', size: LyricFontSize = 'standard') {
    vi.useFakeTimers();
    const pinia = createPinia();
    const app = createSSRApp(DesktopImmersiveStage).use(pinia);
    const settings = useSettingsStore(pinia);
    settings.showTranslation = settings.showRomanization = true;
    settings.desktopImmersiveMotion = motion;
    settings.ktvSignStyle = sign;
    settings.lyricFontSize = size;
    const desktop = useDesktopStore(pinia);
    desktop.openImmersive('ktv');
    const player = usePlayerStore(pinia);
    player.queue = [{ title: '末班车的窗', artist: '南枝', id: 'song', hash: 'song', album: '', coverUrl: '', duration: 100 }];
    player.currentIndex = 0;
    player.lyrics.lines = withLyrics ? lines : [];
    player.currentTimeMs = ms;
    settings.adjustLyricOffset('song', 500);
    return renderToString(app);
  }

  it.each([
    ['standard', 0.8], ['large', 0.9], ['xlarge', 1],
  ] as const)('scales %s within the old standard size on the sing-along stage', async (size, scale) => {
    const html = await render(8750, true, false, 'retro', size);
    expect(html).toContain(`--size:${scale};`);
    expect(html.match(/data-ktv-row=/g)).toHaveLength(2);
  });

  it('shows Feather Studio on the retro sign and respects the stage motion preference', async () => {
    const still = await render(6500);
    expect(still.match(/data-ktv-neon/g)).toHaveLength(1);
    expect(still).toMatch(/<title[^>]*>Feather Studio<\/title>/);
    expect(still).not.toContain('breathing');
    const animated = await render(8750, true, true);
    expect(animated).toContain('data-ktv-neon="retro"');
    expect(animated).toContain('sign breathing');
    expect(animated).toContain('aria-label="Feather Studio"');
    // Letter shapes and light layers share paths inside the same SVG.
    const sign = animated.match(/<svg[^>]*data-ktv-neon[^>]*>[\s\S]*?<\/svg>/)?.[0] ?? '';
    // Only the neon strokes sit over Flow, with no mounting clips or backplate.
    expect(sign).not.toMatch(/<rect\b|<image\b|<feDropShadow\b|shadow-tube|class="shade"/);
    expect(sign).toMatch(/fill="none"/);
    const references = [...sign.matchAll(/<use[^>]*href="#([^"]+)"/g)].map(match => match[1]);
    expect(references.filter(ref => ref.endsWith('-e'))).toHaveLength(2);
    expect(references.filter(ref => ref.endsWith('-t'))).toHaveLength(2);
    for (const ref of new Set(references)) expect(sign).toContain('id="' + ref + '"');
    const script = await render(8750, true, true, 'script');
    expect(script).toContain('data-ktv-neon="script"');
    expect(script).toContain('aria-label="Feather"');
    expect(script).toContain('sign breathing script');
    expect(script).toContain('data-ktv-background="flow"');
    expect(script).toContain('inset(-10% 50% -10% -.06em)');
  });

  it('renders only Flow with two rows, offset-aware countdown and shared playback', async () => {
    const html = await render(6500);
    expect(html).toContain('data-stage-ktv-view');
    expect(html).toContain('data-ktv-background="flow"');
    expect(html).not.toContain('data-ktv-background-trigger');
    expect(html).toContain('data-stage-ktv-controls');
    const countdown = html.match(/data-ktv-countdown="1"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    expect(countdown.match(/<i\b/g)).toHaveLength(3);
    expect(countdown.match(/class="spent"/g)).toHaveLength(2);
    expect(html.match(/data-ktv-row=/g)).toHaveLength(2);
    expect(html).not.toMatch(/Translation|Jia|data-fluid-static|data-stage-romanization-btn/);
    const active = await render(8750);
    expect(active).toContain('inset(-10% 50% -10% -.06em)');
    expect(active).not.toContain('data-ktv-countdown');
  });

  it('keeps the full outline on sung words and clips only the word in progress', async () => {
    const pinia = createPinia();
    usePlayerStore(pinia).lyrics.lines = parseKrcText('[1000,3000]<0,1000,0>晨<1000,1000,0>风<2000,1000,0>起').lines;
    const stage = (positionMs: number) =>
      renderToString(createSSRApp(DesktopKtvStage, { positionMs, motion: false }).use(pinia));

    const html = await stage(2500);
    const sung = html.match(/<span class="sung"[^>]*>[^<]*<\/span>/g);
    expect(sung).toHaveLength(2);
    expect(sung?.[0]).toMatch(/clip-path:none;[^>]*>晨/);
    expect(sung?.[1]).toMatch(/clip-path:inset\(-10% 50%[^>]*>风/);
    expect(await stage(1000)).not.toContain('class="sung"');
  });

  it('retains a title and controls without lyrics', async () => {
    const html = await render(8500, false);
    expect(html).toContain('class="intro"');
    expect(html).toContain('末班车的窗');
    expect(html).not.toContain('data-ktv-row');
    expect(html).toContain('data-stage-ktv-controls');
  });
});
