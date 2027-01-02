import { describe, expect, it } from 'vitest';
import { parseNeteaseLyrics } from '@/services/netease/lyrics';
import { parseKrcText, parseLrcText, parseNeteaseYrcText } from '@/services/playback/krcParser';
import { preparePlaybackLyrics } from '@/services/playback/lyricPhrases';

describe('companion tracks', () => {
  const lrc = '[00:01]one\n[00:04]two\n[00:07]three';
  const yrc = '[1000,2000](1000,500,0)one\n[4000,2000](4000,500,0)two\n[7000,2000](7000,500,0)three';
  it('fills holes in both directions while keeping the preferred translation and reading', () => {
    for (const timed of [true, false]) {
      const parsed = parseNeteaseLyrics({
        lrc, yrc: timed ? yrc : undefined,
        ytlrc: '[00:01]壹\n[00:07]叁', tlyric: '[00:01]一\n[00:04]二',
        yromalrc: '[00:01]yi\n[00:07]san', romalrc: '[00:04]er',
      });
      expect(parsed.lines.map(l => l.translation)).toEqual([timed ? '壹' : '一', '二', '叁']);
      expect(parsed.lines.map(l => l.romanization)).toEqual(['yi', 'er', 'san']);
    }
  });
  it('corrects consistent early and late tracks and bounded drift between anchors', () => {
    for (const track of [
      '[00:01.70]一\n[00:04.72]二\n[00:07.68]三',
      '[00:00.30]一\n[00:03.28]二\n[00:06.32]三',
      '[00:01]一\n[00:04.45]二\n[00:07]三',
    ]) {
      expect(parseLrcText(lrc, track).lines.map(l => l.translation)).toEqual(['一', '二', '三']);
    }
  });
  it('does not steal an adjacent translation or guess at an ambiguous midpoint', () => {
    const rows = '[00:01]first\n[00:01.20]next';
    expect(parseLrcText(rows, '[00:01.20]后句').lines.map(l => l.translation)).toEqual([undefined, '后句']);
    expect(parseLrcText(rows, '[00:01.10]未知').hasTranslation).toBe(false);
    expect(parseLrcText(lrc, '[00:04.45]孤立').hasTranslation).toBe(false);
  });
  it('recovers interleaved translations from ordinary lyrics even with timed original words', () => {
    const bilingual = '[00:01]one\n[00:01.05]一\n[00:04]two\n[00:04.05]二\n[00:07]three\n[00:07]三';
    const plain = parseLrcText(bilingual);
    expect(plain.lines.map(l => l.endMs)).toEqual([4000, 7000, 11000]);
    expect(parseNeteaseLyrics({ yrc, lrc: bilingual }).lines.map(l => l.translation)).toEqual(['一', '二', '三']);
    expect(parseLrcText('[00:01]hello\n[00:01.05]你好').lines).toHaveLength(2);
  });
});

describe('playback phrasing', () => {
  const first = '远处的路灯慢慢亮了起来';
  const second = '街边的树影在微风中摇晃';
  const raw = `[1000,8000](1000,3200,0)${first} (4900,3600,0)${second}`;
  it('keeps word clocks and leaves the cached data intact for both KRC and YRC', () => {
    for (const parsed of [
      parseNeteaseYrcText(raw),
      parseKrcText(`[1000,8000]<0,3200,0>${first} <3900,3600,0>${second}`),
    ]) {
      const before = JSON.stringify(parsed);
      const result = preparePlaybackLyrics(parsed);
      expect(result.lines).toMatchObject([
        { text: first, startMs: 1000, endMs: 4200, words: [{ text: first, startMs: 1000, durationMs: 3200 }] },
        { text: second, startMs: 4900, endMs: 9000, words: [{ text: second, startMs: 4900, durationMs: 3600 }] },
      ]);
      expect(JSON.stringify(parsed)).toBe(before);
    }
  });
  it('keeps companion phrases together and rejects uncertain translations', () => {
    const timed = parseNeteaseYrcText(raw, '[00:01]Lights glow. Shadows sway.', '[00:01]a b');
    expect(preparePlaybackLyrics(timed).lines.map(l => [l.translation, l.romanization])).toEqual([
      ['Lights glow.', 'a'], ['Shadows sway.', 'b'],
    ]);
    expect(preparePlaybackLyrics(parseNeteaseYrcText(raw, '[00:01]One whole thought')).lines).toHaveLength(1);
  });
  it('handles sentence punctuation, multiple rests and Japanese without spaces', () => {
    const input = '[0,10000](0,3000,0)風が吹いている。(3000,2500,0)空が晴れていく(6100,3000,0)朝がやってくる';
    expect(preparePlaybackLyrics(parseNeteaseYrcText(input)).lines.map(l => l.startMs)).toEqual([0, 3000, 6100]);
  });
  it('distinguishes a phrase separator from spaces between every syllable', () => {
    const joined = parseNeteaseYrcText(`[0,6000](0,3000,0)${first} (3000,3000,0)${second}`);
    expect(preparePlaybackLyrics(joined).lines.map(l => l.text)).toEqual([first, second]);
    const spaced = [...first + second].map((c, i) => `(${i * 300},300,0)${c}`).join(' ');
    expect(preparePlaybackLyrics(parseNeteaseYrcText(`[0,7000]${spaced}`)).lines).toHaveLength(1);
  });
  it('does not split a held note, dense rap, a timed syllable, or ordinary LRC', () => {
    for (const parsed of [
      parseNeteaseYrcText(`[0,9000](0,6000,0)${first}(6000,3000,0)${second}`),
      parseNeteaseYrcText('[0,3000](0,1500,0)one two three four five six (1500,1500,0)seven eight nine ten eleven twelve'),
      parseNeteaseYrcText('[0,8000](0,3000,0)This is the begin(3700,4000,0)ning of another day'),
      parseLrcText(`[00:01]${first}。${second}\n[00:12]next`),
    ]) {
      expect(preparePlaybackLyrics(parsed).lines).toEqual(parsed.lines);
    }
  });
});
