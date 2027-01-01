import fs from 'node:fs';
import path from 'node:path';
import { compileTemplate, parse as parseSfc } from 'vue/compiler-sfc';
import { createPinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LyricLine } from '@/types/music';
import {
  SOLO_LYRIC_DIM_OPACITY,
  SOLO_LYRIC_GAP_FADE_MS,
  SOLO_LYRIC_GAP_HOLD_MS,
  getSoloLyricState,
} from '@/utils/soloLyrics';
import { sanitizeDesktopImmersiveMode, useDesktopStore } from '@/desktop/desktopState';
import { stageModeLabels } from '@/desktop/stageLayout';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import DesktopSoloLighting from '@/desktop/components/DesktopSoloLighting.vue';
import { echoSystem } from '@/native/echoSystem';
import { buildPaletteFromSamples, DEFAULT_APPLE_PALETTE } from '@/services/playback/coverPalette';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { zhCN, zhTW, enUS } from '@/i18n/messages';

const rootDir = path.resolve(__dirname, '..');
const readText = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

const lines: LyricLine[] = [
  { startMs: 1000, endMs: 2500, text: '第一句歌词' },
  { startMs: 3000, endMs: 4500, text: '' },
  { startMs: 5000, endMs: 9000, text: '第二句歌词' },
  { startMs: 14000, endMs: 16000, text: '第三句歌词' },
];

function lyricLayers(html: string) {
  const layer = /<div\b([^>]*\bdt-solo-(?:text|reflection)(?=[\s"])[^>]*)>(.*?)<\/div>/gs;
  return Array.from(html.matchAll(layer), ([, attrs, body]) => ({
    hidden: attrs.includes('aria-hidden="true"'),
    text: body.replace(/<[^>]*>/g, ''),
    opacity: Array.from(body.matchAll(/\bopacity:\s*([\d.]+)/g), ([, value]) => Number(value)),
  }));
}

describe('Desktop macOS Solo Monologue Stage Mode', () => {
  it('1. resolves active, dimmed previous and long-gap faded lyric states', () => {
    expect(getSoloLyricState(lines, 0)).toBeNull();
    expect(getSoloLyricState([], 5000)).toBeNull();

    const active = getSoloLyricState(lines, 1600);
    expect(active?.text).toBe('第一句歌词');
    expect(active?.opacity).toBe(1);
    expect(active?.phase).toBe('active');

    // After the line ends, keep the previous line dimmed.
    const held = getSoloLyricState(lines, 2500);
    expect(held?.text).toBe('第一句歌词');
    expect(held?.opacity).toBeCloseTo(SOLO_LYRIC_DIM_OPACITY, 5);
    expect(held?.phase).toBe('hold');

    // Long instrumental gap between lines 2 and 3: retain dimmed, then fade out completely.
    const gapStart = 9000;
    const fading = getSoloLyricState(
      lines,
      gapStart + SOLO_LYRIC_GAP_HOLD_MS + SOLO_LYRIC_GAP_FADE_MS / 2,
    );
    expect(fading?.text).toBe('第二句歌词');
    expect(fading?.opacity).toBe(0);
    expect(fading?.phase).toBe('fade');
    const hidden = getSoloLyricState(
      lines,
      gapStart + SOLO_LYRIC_GAP_HOLD_MS + SOLO_LYRIC_GAP_FADE_MS + 50,
    );
    expect(hidden?.opacity).toBe(0);
    expect(hidden?.phase).toBe('hidden');

    // Timestamp-gap lyric (LRC style endMs == next startMs) switches cleanly to the next line.
    const lrcLines = [
      { startMs: 0, endMs: 5000, text: 'A' },
      { startMs: 5000, endMs: 9000, text: 'B' },
    ];
    expect(getSoloLyricState(lrcLines, 5200)?.text).toBe('B');
    expect(getSoloLyricState(lrcLines, 5200)?.opacity).toBe(1);

    // Long lines get compact sizing classes, allowed to wrap up to two lines.
    expect(getSoloLyricState([{ startMs: 0, endMs: 5000, text: '这是一句比较长的歌词用来测试自动缩小字号以及最多两行显示的效果' }], 1000)?.sizeClass).toBe('is-long');
    expect(
      getSoloLyricState(
        [{ startMs: 0, endMs: 5000, text: 'This is an extremely long lyric line used to verify that very long sentences receive the compact font size class without breaking the layout' }],
        1000,
      )?.sizeClass,
    ).toBe('is-very-long');
  });

  it('2. registers solo mode in the stage mode menu and locales', () => {
    expect(sanitizeDesktopImmersiveMode('solo')).toBe('solo');
    expect(zhCN['desktop.stage.modeSolo']).toBe('词不达意');
    expect(zhTW['desktop.stage.modeSolo']).toBe('詞不達意');
    expect(enUS['desktop.stage.modeSolo']).toBe('Solo');
  });

  it('3. renders centered single-line lyric with close reflection and shared fluid cover background', () => {
    const rel = 'src/desktop/DesktopImmersiveStage.vue';
    const code = readText(rel);
    const line = readText('src/desktop/components/DesktopSoloLine.vue');
    const parsed = parseSfc(code, { filename: rel });
    expect(parsed.errors).toEqual([]);
    if (parsed.descriptor.template) {
      const compiled = compileTemplate({
        source: parsed.descriptor.template.content,
        filename: rel,
        id: 'desktop-solo-stage',
      });
      expect(compiled.errors).toEqual([]);
    }
    expect(stageModeLabels.solo).toBe('desktop.stage.modeSolo');
    expect(code).toContain('getSoloLyricState');
    expect(code).toContain('data-stage-solo-view');
    expect(code).toContain('data-stage-solo-lyric');
    expect(code).toContain('<FluidCoverBackground');
    expect(code).toContain('<DesktopSoloLine');
    expect(line).toContain('dt-solo-reflection');
    expect(code).toContain("desktop.immersiveMode === 'solo'");
    for (const source of [code, line]) {
      expect(source).not.toContain('dt-solo-bg-veil');
      expect(source).not.toContain('rotateY(');
      expect(source).not.toContain('perspective:');
      expect(source).not.toContain('desktopSoloPerspective');
      expect(source).not.toContain('text-shadow:');
      expect(source).not.toContain('v-html');
    }
    expect(line).toContain('transform-origin: 50% 0;');
    expect(line).toContain('skewX(var(--solo-angle)) scaleY(calc(-1 * var(--solo-length))) translateY(-100%)');
    expect(line).toContain('var(--solo-brightness)');
    expect(code).toContain('skewX(var(--solo-angle))');
    expect(line).toContain('dt-solo-text-wrap');
    expect(line).toContain('filter: drop-shadow(0 8px 26px rgba(0, 0, 0, 0.55));');
    expect(code).toContain('.dt-solo-line-fade');
    expect(code).toContain(':class="`is-${soloLyric.phase}`"');
    expect(code).toContain('transition: opacity 900ms cubic-bezier(0.22, 1, 0.36, 1);');
    expect(code).toContain('transition-duration: 1800ms;');
    expect(code).toContain('transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);');
    expect(line).toContain('.dt-solo-reflection.is-far');
    expect(line).toContain('prefers-reduced-motion: no-preference');
    expect(code).toContain('prefers-reduced-motion: no-preference');
    expect(code).toContain('.dt-solo-stage.has-motion.is-playing.has-line .dt-solo-spotlight');
    expect(code).toContain('var(--stage-energy)');
    expect(line).toContain('-webkit-line-clamp: 2;');
    // Basic playback controls remain available inside Solo mode.
    expect(code).toContain('data-stage-solo-controls');
    expect(code).toContain('data-stage-solo-meta');
    expect(code).toContain("player.currentSong?.title || t('app.fullName')");
    expect(code).toContain('player.currentSong.artist');
    expect(code).toContain('flex items-baseline gap-1.5 min-w-0 whitespace-nowrap');
    expect(code).toContain('text-[17.5px] font-semibold text-white/94 truncate min-w-0');
    expect(code).toContain('text-[15.5px] font-medium text-white/58 truncate min-w-0 max-w-[52%] shrink-0');
    expect(code).toContain("hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'");
    expect(code).toContain('data-stage-solo-prev');
    expect(code).toContain('data-stage-solo-play');
    expect(code).toContain('data-stage-solo-next');
    expect(code).toContain('data-stage-solo-progress');
    expect(code).toContain("@click=\"player.previous()\"");
    expect(code).toContain("@click=\"player.togglePlay()\"");
    expect(code).toContain("@click=\"player.next()\"");
    expect(code).not.toContain('KrcLyricsView\n              v-if="stageContentReady"\n              :active="desktop.immersiveOpen && desktop.immersiveMode === \'solo\'"');
    const settingsView = readText('src/desktop/views/DesktopSettingsView.vue');
    expect(settingsView).not.toContain('data-settings-solo-perspective-row');
    expect(settingsView).not.toContain('desktopSoloPerspective');
  });

  describe('Solo stage lyric rendering', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal('requestAnimationFrame', () => 1);
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    function render(position: number, { lyrics = lines, playing = true, buffering = false, motion = true } = {}) {
      const pinia = createPinia();
      const app = createSSRApp(DesktopImmersiveStage).use(pinia);
      const desktop = useDesktopStore(pinia);
      desktop.immersiveMode = 'solo';
      desktop.immersiveOpen = true;
      const player = usePlayerStore(pinia);
      player.lyrics.lines = lyrics;
      player.currentTimeMs = position;
      player.audioEnergy = 0.75;
      player.isPlaying = playing;
      player.isBuffering = buffering;
      useSettingsStore(pinia).desktopImmersiveMotion = motion;
      return renderToString(app);
    }

    it('starts vertical and keeps one saved light across tracks, seeks, restarts and snapshot imports', async () => {
      const saved = new Map<string, unknown>();
      vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) => saved.get(key) ?? fallback);
      vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { saved.set(key, value); });
      const pinia = createPinia();
      const settings = useSettingsStore(pinia);
      await settings.hydrate();
      expect(settings.soloLighting).toEqual({ angle: 0, length: 1.42, brightness: 56 });
      const desktop = useDesktopStore(pinia);
      desktop.openImmersive('solo');
      const player = usePlayerStore(pinia);
      player.queue = ['first', 'second'].map(id => ({ id, title: id, hash: id, artist: '', album: '', coverUrl: '', duration: 60 }));
      player.lyrics.lines = lines;
      const stage = () => renderToString(createSSRApp(DesktopImmersiveStage).use(pinia));
      expect(await stage()).toContain('--solo-angle:0deg');
      const choice = { angle: -31, length: 1.63, brightness: 62 };
      settings.soloLighting = { ...choice };
      await nextTick();
      for (const [index, time] of [[0, 1600], [0, 5500], [1, 0], [1, 5100], [0, 1200]]) {
        player.currentIndex = index;
        player.currentTimeMs = time;
        const html = await stage();
        expect(html).toContain('--solo-angle:-31deg');
        expect(html).toContain('--solo-length:1.63');
        expect(html).toContain('--solo-brightness:0.62');
      }
      const panel = await renderToString(createSSRApp(DesktopSoloLighting).use(pinia));
      expect(panel.match(/type="range"/g)).toHaveLength(3);
      expect(panel).toContain('1.63×');
      const reopened = useSettingsStore(createPinia());
      await reopened.hydrate();
      expect(reopened.soloLighting).toEqual(choice);
      await reopened.importSnapshot({ lyricFontSize: 'large' });
      expect(reopened.soloLighting).toEqual(choice);
      const snapshot = reopened.exportSnapshot();
      await reopened.importSnapshot({ soloLighting: { angle: 200, length: 0, brightness: NaN } });
      expect(reopened.soloLighting).toEqual({ angle: 46, length: .85, brightness: 56 });
      await reopened.importSnapshot(snapshot);
      expect(reopened.soloLighting).toEqual(choice);
      desktop.openImmersive('studio');
      expect(await stage()).not.toContain('--solo-angle');
    });

    it('keeps untimed lines whole with two decorative reflections and dims the beam during gaps', async () => {
      const active = await render(1600);
      expect(active).toContain('has-line is-playing has-motion');
      expect(active).toMatch(/<div(?=[^>]*class="dt-solo-spotlight")(?=[^>]*aria-hidden="true")/);
      const layers = lyricLayers(active);
      expect(layers.map(layer => layer.hidden)).toEqual([false, true, true]);
      for (const layer of layers) {
        expect(layer.text).toBe(lines[0].text);
        expect(layer.opacity).toEqual([]);
      }
      const intro = await render(0);
      expect(intro).not.toContain('dt-solo-reflection');
      expect(intro).toContain('dt-solo-spotlight');
      expect(intro).not.toContain('has-line');
      const gap = await render(9600);
      expect(gap).not.toContain('has-line');
      expect(gap).toContain('is-hold');
      expect(await render(1600, { buffering: true })).not.toContain('is-playing');
      expect(await render(1600, { motion: false })).not.toContain('has-motion');
    });

    it('shows the whole line, lighting the sung character first and then each reflection', async () => {
      const lyrics = [{
        text: '风起时', startMs: 1000, endMs: 3000,
        words: [
          { text: '风', startMs: 1000, durationMs: 500 },
          { text: '起', startMs: 1600, durationMs: 500 },
          { text: '时', startMs: 2200, durationMs: 700 },
        ],
      }];
      const layers = lyricLayers(await render(1600, { lyrics }));
      expect(layers.map(layer => layer.hidden)).toEqual([false, true, true]);
      for (const layer of layers) {
        expect(layer.text).toBe(lyrics[0].text);
        expect(layer.opacity).toHaveLength(3);
      }
      const [main, near, far] = layers.map(layer => layer.opacity);
      expect(main).toEqual([1, 1, 0.36]);
      expect(main[1]).toBeGreaterThan(near[1]);
      expect(near[1]).toBeGreaterThan(far[1]);

      const later = lyricLayers(await render(2400, { lyrics }));
      for (const { opacity } of later) expect(opacity).toEqual([1, 1, 1]);
      expect(lyricLayers(await render(1600, { lyrics, playing: false }))).toEqual(layers);
      expect(lyricLayers(await render(1600, { lyrics }))).toEqual(layers);

      const still = lyricLayers(await render(1600, { lyrics, motion: false }));
      expect(still[0].opacity).toEqual([1, 1, 0.36]);
      expect(still[1].opacity).toEqual(still[0].opacity);
      expect(still[2].opacity).toEqual(still[0].opacity);
    });
  });

  it('uses the cover palette for the solo lights and fluid background, with a neutral fallback only in solo', async () => {
    vi.useFakeTimers();
    try {
      const render = (palette: typeof DEFAULT_APPLE_PALETTE, mode: 'solo' | 'studio' = 'solo') => {
        const pinia = createPinia();
        const app = createSSRApp(DesktopImmersiveStage).use(pinia);
        const desktop = useDesktopStore(pinia);
        desktop.immersiveMode = mode;
        desktop.immersiveOpen = true;
        usePlayerStore(pinia).palette = palette;
        return renderToString(app);
      };
      for (const sample of [{ r: 223, g: 83, b: 33 }, { r: 0, g: 173, b: 174 }]) {
        const palette = buildPaletteFromSamples([sample]);
        const html = await render(palette);
        expect(html).toContain(`--stage-accent:${palette.accentDark}`);
        expect(html).toContain(`--stage-fluid-1:${palette.fluidColors[0]}`);
        expect(html).toContain(`--stage-fluid-2:${palette.fluidColors[1]}`);
        expect(html).toContain(`radial-gradient(circle at 22% 20%, ${palette.fluidColors[0]}`);
      }
      const gray = buildPaletteFromSamples([{ r: 128, g: 128, b: 128 }]);
      for (const palette of [gray, DEFAULT_APPLE_PALETTE]) {
        const html = await render(palette);
        expect(html).toMatch(/--stage-accent:#([\da-f]{2})\1\1/i);
        expect(html).toMatch(/radial-gradient\(circle at 22% 20%, #([\da-f]{2})\1\1/i);
        expect(await render(palette, 'studio')).toContain(`--stage-accent:${palette.accentDark}`);
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
