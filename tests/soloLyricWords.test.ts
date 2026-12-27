import { describe, expect, it } from 'vitest';
import type { LyricWord } from '@/types/music';
import { getSoloLyricState, prepareSoloLyrics, prepareSoloWords } from '@/utils/soloLyrics';

function line(text: string, words?: LyricWord[]) {
  return getSoloLyricState([{ text, startMs: 1000, endMs: 4000, words }], 1000)!;
}

describe('Solo lyric lighting cues', () => {
  it('retains source timings across phases and splits Chinese within each actual interval', () => {
    const words = [
      { text: '云间', startMs: 1200, durationMs: 600 },
      { text: '月', startMs: 2500, durationMs: 900 },
    ];
    const { timeline } = prepareSoloLyrics([{ text: '云间月', startMs: 1000, endMs: 4000, words }]);
    const { active, hold } = timeline[0];
    expect(active.words).toBe(words);
    expect(hold.words).toBe(words);
    expect(prepareSoloWords(active)).toEqual([
      { text: '云', startMs: 1200, durationMs: 300 },
      { text: '间', startMs: 1500, durationMs: 300 },
      { text: '月', startMs: 2500, durationMs: 900 },
    ]);
    expect(words[0].text).toBe('云间');
  });

  it('keeps all spaces and punctuation without assigning them separate beats', () => {
    const state = line('「听，风」  don’t stop！', [
      { text: '听风', startMs: 1000, durationMs: 600 },
      { text: '  ', startMs: 1600, durationMs: 0 },
      { text: 'don’t ', startMs: 1700, durationMs: 300 },
      { text: 'stop', startMs: 2200, durationMs: 700 },
    ]);
    const cues = prepareSoloWords(state);
    expect(cues.map(cue => cue.text)).toEqual(['「听，', '风」  ', 'don’t ', 'stop！']);
    expect(cues.map(cue => cue.text).join('')).toBe(state.text);
    expect(cues.map(cue => cue.startMs)).toEqual([1000, 1300, 1700, 2200]);
  });

  it('respects combining marks, supplementary ideographs, and whole Latin words', () => {
    const text = 'か\u3099𠮷Cafe\u0301 나';
    const cues = prepareSoloWords(line(text, [{ text, startMs: 1100, durationMs: 1200 }]));
    expect(cues.map(cue => cue.text)).toEqual(['か\u3099', '𠮷', 'Cafe\u0301 ', '나']);
    expect(cues.map(cue => cue.durationMs)).toEqual([300, 300, 300, 300]);
    expect(prepareSoloWords(line('か\u3099', [
      { text: 'か', startMs: 1000, durationMs: 200 },
      { text: '\u3099', startMs: 1200, durationMs: 200 },
    ]))).toEqual([]);
  });

  it('clips overlapping intervals at the next word and at the line ending', () => {
    expect(prepareSoloWords(line('星空', [
      { text: '星', startMs: 1000, durationMs: 2000 },
      { text: '空', startMs: 2500, durationMs: 2000 },
    ]))).toEqual([
      { text: '星', startMs: 1000, durationMs: 1500 },
      { text: '空', startMs: 2500, durationMs: 1500 },
    ]);
  });

  it('leaves line-only, incomplete, mistimed and mismatched lyrics unsplit', () => {
    const first = { text: '星', startMs: 1000, durationMs: 200 };
    const last = { text: '空', startMs: 1200, durationMs: 200 };
    for (const words of [
      undefined, [], [first], [last], [first, { ...last, text: '海' }],
      [first, { ...last, startMs: 1000 }], [first, { ...last, startMs: 5000 }],
      [first, { ...last, durationMs: 0 }], [first, { ...last, durationMs: Infinity }],
      [first, { ...last, startMs: NaN }],
      [{ ...first, startMs: -1, durationMs: 1200 }, last],
    ]) {
      expect(prepareSoloWords(line('星空', words))).toEqual([]);
    }
  });
});
