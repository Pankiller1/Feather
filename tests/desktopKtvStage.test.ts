import { createPinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import LyricAppearancePopover from '@/components/LyricAppearancePopover.vue';
import { sanitizeDesktopImmersiveMode, useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore, type KtvSignStyle, type LyricFontSize } from '@/stores/settings';
import { echoSystem } from '@/native/echoSystem';
import { createFlowScene, flowColors } from '@/utils/ktvFlow';
import { ktvFrame, prepareKtvLyrics } from '@/utils/ktvLyrics';
import { buildPaletteFromSamples, DEFAULT_APPLE_PALETTE, hexToRgb, rgbToHsl } from '@/services/playback/coverPalette';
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
    expect(rows(4000)).toEqual(['甲', '乙']);
    expect([3999, 4000, 5000, 6000, 7000, 7999, 8000].map(t => at(t).dots)).toEqual([0, 4, 3, 2, 1, 1, 0]);
    expect(at(8000).showTitle).toBe(false);
  });

  it('keeps the preview in place, even after a seek, and restarts a verse on top after an odd-length stanza', () => {
    expect(rows(10700)).toEqual(['甲', '乙']);
    expect(at(10700).dots).toBe(0);
    expect(rows(11000)).toEqual(['丙', '乙']);
    expect(rows(14200)).toEqual(['丙', '乙']);
    expect(rows(17500)).toEqual([]);
    expect(rows(20000)).toEqual(['丁', '戊']);
    expect(at(20000).dots).toBe(4);
    expect(at(23700).dots).toBe(1);
    expect(at(24000).dots).toBe(0);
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
      expect(ktvFrame(lyrics, 15000).dots).toBe(4);
    }
  });

  it('bounds line-only estimates and does not invent a pause on ordinary LRC lines', () => {
    const lrc = parseLrcText('[00:00]起风\n[00:07]落雨\n[00:26]天晴');
    const lyrics = prepareKtvLyrics(lrc.lines);
    expect(ktvFrame(lyrics, 0).dots).toBe(0);
    expect(ktvFrame(lyrics, 5400).dots).toBe(0);
    expect(computeWordSweepPosPercent(lyrics[0].words[0], 3500)).toBe(50);
    expect(ktvFrame(lyrics, 17500).rows).toEqual([]);
    expect(ktvFrame(lyrics, 22500).dots).toBe(4);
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

  it('displays one Feather sign and respects the stage motion preference', async () => {
    const still = await render(6500);
    expect(still.match(/data-ktv-neon/g)).toHaveLength(1);
    expect(still).toMatch(/<title[^>]*>Feather<\/title>/);
    expect(still).not.toContain('breathing');
    const animated = await render(8750, true, true);
    expect(animated).toContain('data-ktv-neon="retro"');
    expect(animated).toContain('sign breathing');
    expect(animated).toContain('aria-label="Feather"');
    // All light layers and the two E's share paths inside the same SVG.
    const sign = animated.match(/<svg[^>]*data-ktv-neon[^>]*>[\s\S]*?<\/svg>/)?.[0] ?? '';
    // Only the neon strokes sit over Flow, with no mounting clips or backplate.
    expect(sign).not.toMatch(/<rect\b|shadow-tube|class="shade"/);
    expect(sign).toMatch(/fill="none"/);
    const references = [...sign.matchAll(/<use[^>]*href="#([^"]+)"/g)].map(match => match[1]);
    expect(references.filter(ref => ref.endsWith('-e'))).toHaveLength(2);
    for (const ref of new Set(references)) expect(sign).toContain('id="' + ref + '"');
    const script = await render(8750, true, true, 'script');
    expect(script).toContain('data-ktv-neon="script"');
    expect(script).toContain('sign breathing script');
    expect(script).toContain('data-ktv-background="flow"');
    expect(script).toContain('inset(-10% 50% -10% 0)');
  });

  it('renders only Flow with two rows, offset-aware countdown and shared playback', async () => {
    const html = await render(6500);
    expect(html).toContain('data-stage-ktv-view');
    expect(html).toContain('data-ktv-background="flow"');
    expect(html).not.toContain('data-ktv-background-trigger');
    expect(html).toContain('data-stage-ktv-controls');
    expect(html).toContain('data-ktv-countdown="1"');
    expect(html.match(/data-ktv-row=/g)).toHaveLength(2);
    expect(html).not.toMatch(/Translation|Jia|data-fluid-static|data-stage-romanization-btn/);
    const active = await render(8750);
    expect(active).toContain('inset(-10% 50% -10% 0)');
    expect(active).not.toContain('data-ktv-countdown');
  });

  it('retains a title and controls without lyrics', async () => {
    const html = await render(8500, false);
    expect(html).toContain('class="intro"');
    expect(html).toContain('末班车的窗');
    expect(html).not.toContain('data-ktv-row');
    expect(html).toContain('data-stage-ktv-controls');
  });
});
