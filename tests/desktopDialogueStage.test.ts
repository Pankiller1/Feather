import { createPinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { DEFAULT_APPLE_PALETTE, computeRelativeLuminance } from '@/services/playback/coverPalette';
import { parseKrcText, parseLrcText } from '@/services/playback/krcParser';
import { dialoguePalette, dialogueWords, prepareDialogue } from '@/utils/dialogueStage';

const song = { id: 'test', hash: 'test', artist: '迟夏 / 林屿', title: '晚潮', album: '', coverUrl: '/art.jpg', duration: 180 };
function line(text: string, startMs: number) {
  return { text, startMs, endMs: startMs + 900 };
}

function setup() {
  vi.useFakeTimers();
  const pinia = createPinia();
  const player = usePlayerStore(pinia);
  const settings = useSettingsStore(pinia);
  settings.locale = 'zh-CN';
  player.queue = [song];
  player.currentIndex = 0;
  useDesktopStore(pinia).openImmersive('dialogue');
  async function render(time: number) {
    player.currentTimeMs = time;
    return renderToString(createSSRApp(DesktopImmersiveStage).use(pinia));
  }
  return { player, settings, render };
}
afterEach(() => { vi.useRealTimers(); });

describe('消散对白', () => {
  it('recognizes inline roles, named singers and section labels while retaining unrecognized punctuation', () => {
    const source = parseLrcText([
      '[00:00]迟夏 / 林屿 - 晚潮', '[00:01]作词：迟夏', '[00:02]（女）晚风', '[00:04]男：微光',
      '[00:08]【林屿】靠岸', '[00:09]迟夏: 再见', '[00:10]合：远方', '[00:12][合唱]',
      '[00:14]海浪', '[00:18]我说：明天', '[00:22]女：月亮',
    ].join('\n')).lines;
    const cues = prepareDialogue(source, song);
    expect(cues.map(c => [c.text, c.side])).toEqual([
      ['晚风', 'right'], ['微光', 'left'], ['靠岸', 'right'], ['再见', 'left'], ['远方', 'both'],
      ['海浪', 'both'], ['我说：明天', 'both'], ['月亮', 'right'],
    ]);
    expect(source[2].text).toBe('（女）晚风');
  });

  it('groups short replies without permanently pinning rapid lyrics to one side', () => {
    const lines = [line('一句', 2000), line('两句', 3000), line('三句', 4000), line('换边', 4900), line('回答', 9500)];
    const timeline = prepareDialogue(lines);
    expect(timeline.map(c => c.side)).toEqual(['left', 'left', 'left', 'right', 'left']);
    expect(timeline.map(c => c.grouped)).toEqual([false, true, true, false, false]);
    expect(timeline.map(c => c.typingAt)).toEqual([1250, Infinity, Infinity, Infinity, 8750]);
    expect(prepareDialogue([...lines].reverse())).toEqual(timeline);
  });

  it('keeps real word timing with or without a timed singer prefix', () => {
    const source = parseKrcText('[1000,2000]<0,100,0>男<100,100,0>：<200,300,0>晚<500,500,0>风').lines;
    const expected = source[0].words!.slice(2);
    expect(dialogueWords(prepareDialogue(source)[0])).toEqual(expected);
    expect(dialogueWords(prepareDialogue([{ ...source[0], words: expected }])[0])).toEqual(expected);
    expect(source[0].words).toHaveLength(4);
  });

  it('chooses two readable cover colors or falls back to white and WeChat green', () => {
    const palette = { ...DEFAULT_APPLE_PALETTE, hasCoverColor: true };
    const fallback = dialoguePalette(DEFAULT_APPLE_PALETTE);
    expect(fallback).toMatchObject({ left: '#ffffff', right: '#95ec69' });
    for (const artworkColors of [[], ['#cccccc'], ['#df4020', '#e54322'], ['bad']]) {
      expect(dialoguePalette({ ...palette, artworkColors })).toEqual(fallback);
    }
    const pair = dialoguePalette({ ...palette, artworkColors: ['#e99261', '#478b9b'] });
    expect(pair.left).not.toBe(fallback.left);
    expect(pair.right).not.toBe(fallback.right);
    for (const color of [pair.left, pair.right]) {
      expect((computeRelativeLuminance(color) + .05) / (computeRelativeLuminance(pair.ink) + .05)).toBeGreaterThan(4.5);
    }
  });

  it('shows artwork through the intro, retains history through breaks and restores it on seek', async () => {
    const { player, render, settings } = setup();
    player.lyrics.lines = [line('作曲：迟夏', 0), { ...line('女：晚风', 5000), translation: 'Breeze', romanization: 'wan feng' },
      line('男：听见', 5800), line('合：一起', 19200)];
    settings.showTranslation = settings.showRomanization = true;
    settings.adjustLyricOffset('test', 500);
    const intro = await render(1000);
    expect(intro).toContain('消散对白');
    expect(intro).toContain('data-stage-dialogue-controls');
    expect(intro).not.toContain('data-stage-solo-meta');
    expect(intro).toContain('dialogue intro');
    expect(intro).toContain('/art.jpg');
    const dots = await render(3900);
    expect(dots).toContain('bubble right typing');
    expect(dots).not.toMatch(/晚风|Breeze|wan feng/);
    const first = await render(4500);
    expect(first).toContain('晚风');
    expect(first).toContain('Breeze');
    expect(first).toContain('wan feng');
    expect(first).not.toMatch(/听见|typing/);
    const pause = await render(14000);
    expect(pause).toContain('晚风');
    expect(pause).toContain('听见');
    expect(pause).not.toMatch(/一起|typing/);
    const end = await render(50000);
    expect(end).toContain('bubble both');
    expect(end).toContain('一起');
    expect(end).not.toContain('typing');
    expect(await render(4500)).toBe(first);
    settings.showTranslation = settings.showRomanization = false;
    expect(await render(4500)).not.toMatch(/Breeze|wan feng/);
    player.lyrics.lines = [line('纯音乐，请欣赏', 0)];
    expect(await render(100000)).toContain('dialogue intro');
    player.lyrics.lines = [];
    expect(await render(100000)).toContain('dialogue intro');
  });
});
