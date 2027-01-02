import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { echoPlayer } from '@/native/echoPlayer';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { phraseSelection, phraseRange, previewLyric, offsetLabel } from '@/utils/phraseLoop';
import type { LyricLine, Song } from '@/types/music';

const lines: LyricLine[] = [
  { startMs: 100, endMs: 1500, text: 'A' },
  { startMs: 3000, endMs: 4500, text: 'B', words: [{ startMs: 3000, durationMs: 1700, text: 'B' }] },
  { startMs: 5000, endMs: 8000, text: 'C' },
  { startMs: 7000, endMs: 9500, text: 'D' },
];

afterEach(() => {
  __setMeluneRuntimeForTest(null);
  vi.restoreAllMocks();
});

describe('歌词选句与预览', () => {
  it('caps a drag in either direction at four lines', () => {
    expect(phraseSelection(2, 2)).toEqual({ first: 2, last: 2 });
    expect(phraseSelection(5, 0)).toEqual({ first: 2, last: 5 });
    expect(phraseSelection(1, 9)).toEqual({ first: 1, last: 4 });
  });

  it('applies pre-roll and offset once, preserves final words and clamps at the next line or EOF', () => {
    expect(phraseRange(lines, 1, 1, 100, 9000)).toMatchObject({ startMs: 2700, endMs: 4600 });
    expect(phraseRange(lines, 0, 2, 0, 9000)).toMatchObject({ startMs: 0, endMs: 7000 });
    expect(phraseRange(lines, 1, 3, -200, 9000)).toMatchObject({ startMs: 3000, endMs: 9000 });
    expect(phraseRange(lines, 3, 3, 0, 6800)).toBeNull();
    expect(phraseRange(lines, 0, 4, 0, 9000)).toBeNull();
  });

  it('previews only the original line at the exact shifted time and hides gaps', () => {
    expect(previewLyric(lines, 0, 0)).toBe('');
    expect(previewLyric(lines, 2899, 100)).toBe('');
    expect(previewLyric(lines, 2900, 100)).toBe('B');
    expect(previewLyric(lines, 4600, 100)).toBe('');
    expect(previewLyric(lines, 7100, -100)).toBe('D');
    expect(previewLyric([], 500, 0)).toBe('');
    expect(offsetLabel(100)).toBe('提前 0.1 秒');
    expect(offsetLabel(-200)).toBe('延后 0.2 秒');
  });

  it('updates native bounds while practicing, retains original speed across reselection and clears on track change', async () => {
    __setMeluneRuntimeForTest('android');
    const pinia = createPinia();
    const player = usePlayerStore(pinia);
    const settings = useSettingsStore(pinia);
    const bridge = vi.spyOn(echoPlayer, 'setPhraseLoop').mockResolvedValue();
    player.queue = [{ id:'first', hash:'TRACK' }, { id:'next' }] as Song[];
    player.currentIndex = 0;
    player.durationMs = 9000;
    player.lyrics.lines = lines;
    player.isPlaying = true;
    player.playbackSpeed = 1.25;
    await player.startPhraseLoop(1, 2);
    expect(bridge).toHaveBeenLastCalledWith(0, 1, 2800, 7000, true);
    settings.adjustLyricOffset(player.songOffsetKey, 100);
    await nextTick();
    expect(bridge).toHaveBeenLastCalledWith(0, 1, 2700, 6900, false);
    player.playbackSpeed = 0.75;
    await player.startPhraseLoop(2, 3);
    expect(bridge).toHaveBeenLastCalledWith(0, 2, 4700, 9000, true);
    player.currentIndex = 1;
    expect(bridge).toHaveBeenLastCalledWith(0, 2);
    expect(player.phraseLoop).toBeNull();
    expect(player.playbackSpeed).toBe(1.25);
  });
});
