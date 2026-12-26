import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LyricLine } from '@/types/music';
import {
  computeDesiredScrollY, computeRowKaraokeSweepWidth, layoutLyricLines, renderLyricCanvas,
  type CanvasLyricDocumentLayout, type CanvasRenderParams,
} from '@/utils/lyricCanvasEngine';
import { quillPoseAt } from '@/utils/poemQuill';

const settings = {
  viewportWidth: 640, viewportHeight: 480, fontSize: 'standard',
  showTranslation: true, centered: true, poem: true, quill: true, animatePoem: true, renderMode: 'karaoke',
} as const;

function cue(text: string): LyricLine {
  return {
    startMs: 500, endMs: 500 + text.length * 500, text,
    words: Array.from(text, (s, index) => ({ text: s, startMs: 500 + index * 500, durationMs: 500 })),
  };
}

function measure(text: string, font: string) {
  const width = font.startsWith('italic') ? 18 : 36;
  return width * Array.from(text).length - (text.includes('AV') ? 4 : 0);
}

const layout = (line: LyricLine, options: Partial<Parameters<typeof layoutLyricLines>[1]> = {}) =>
  layoutLyricLines([line], { ...settings, ...options }, measure);

function paint(doc: CanvasLyricDocumentLayout, time: number, overrides: Partial<CanvasRenderParams> = {}) {
  vi.stubGlobal('Path2D', class { constructor(public path: string) {} });
  const gradient = { addColorStop: vi.fn() };
  const canvas = {
    clearRect: vi.fn(), fillText: vi.fn(), createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    stroke: vi.fn(), fill: vi.fn(), fillRect: vi.fn(), clip: vi.fn(), rect: vi.fn(), beginPath: vi.fn(),
    rotate: vi.fn(), translate: vi.fn(), scale: vi.fn(), save: vi.fn(), restore: vi.fn(), arc: vi.fn(),
    globalAlpha: 1,
  };
  renderLyricCanvas({
    doc, ctx: canvas as unknown as CanvasRenderingContext2D, activeIndex: 0, renderMode: 'karaoke',
    viewportWidth: 640, viewportHeight: 480, scrollY: 0, nowMs: time, alphas: new Float32Array([1]),
    animatePoem: true, ...overrides,
  });
  expect(canvas.save.mock.calls).toHaveLength(canvas.restore.mock.calls.length);
  return canvas;
}
afterEach(() => vi.unstubAllGlobals());

describe('Quill typography', () => {
  it('measures the actual mixed-script runs once at layout and preserves the timing of joined syllables', () => {
    const line = { ...cue('月AV光'), translation: '译文' };
    const doc = layout(line);
    const row = doc.lines[0].mainRows[0];
    expect(row.runs?.map(run => run.text)).toEqual(['月', 'AV', '光']);
    expect(row.runs?.[0].font).toContain('Xingkai SC');
    expect(row.runs?.[1].font).toMatch(/^italic.*Baskerville/);
    expect(doc.metrics.transFont).toContain('Songti SC');
    expect(row.tokens.map(t => t.width)).toEqual([36, 18, 14, 36]);
    expect(row.tokens.map(t => t.startMs)).toEqual(line.words?.map(w => w.startMs));
    expect(row.x * 2 + row.width).toBe(640);
    expect(row.runs?.[2].x).toBe(row.x + 68);
    expect(computeRowKaraokeSweepWidth(row, 1750)).toBe(61);
    expect(layout(cue('月の光')).lines[0].mainRows[0].runs?.[0].font).toContain('Mincho');
  });

  it('preserves mixed timing within a single token and leaves other modes intact', () => {
    const line = { ...cue('风'), text: '风AV', words: [{ text: '风AV', startMs: 500, durationMs: 750 }] };
    const row = layout(line).lines[0].mainRows[0];
    expect(row.tokens).toHaveLength(1);
    expect(row.runs?.map(r => r.text)).toEqual(['风', 'AV']);
    expect(row.width).toBe(68);
    for (const options of [{ quill: false }, { poem: false }]) {
      const normal = layout(line, options);
      expect(normal.lines[0].mainRows[0].runs).toBeUndefined();
      expect(normal.metrics.mainFont).not.toContain('Xingkai');
      expect(paint(normal, 830).stroke).not.toHaveBeenCalled();
    }
  });

  it('reserves room for a second-row plume and places the translation below it', () => {
    const doc = layout({ ...cue('月落无声风也轻'), translation: '风' }, {viewportWidth: 260});
    const line = doc.lines[0];
    expect(line.mainRows.map(row => row.text)).toEqual(['月落无声', '风也轻']);
    const lower = line.mainRows[1];
    expect(lower.y).toBeGreaterThan(doc.metrics.mainFontSize * 2);
    expect(lower.x + lower.width + doc.metrics.mainFontSize).toBeLessThan(260);
    expect(line.height).toBe(lower.y + lower.lineHeight + doc.metrics.transGap + doc.metrics.transLineHeight);
    expect(line.y + line.height / 2 - computeDesiredScrollY(doc, 0, 480)).toBeCloseTo(240);
    const canvas = paint(doc, 2750);
    expect(canvas.stroke).toHaveBeenCalledOnce();
    expect(canvas.translate).toHaveBeenCalledWith(lower.x + 18, line.y + lower.y + doc.metrics.mainFontSize * .1);
    expect(canvas.fillText).toHaveBeenCalledWith('风', line.transRows[0].x, line.y + line.height - doc.metrics.transLineHeight);
  });
});

describe('Quill playback', () => {
  it('tracks the exact fill edge, pauses without drift and jumps directly backwards on seek', () => {
    const doc = layout(cue('月落无声'));
    const rows = doc.lines[0].mainRows;
    const first = quillPoseAt(rows, 820);
    expect(first?.opacity).toBe(1);
    for (const time of [820, 2100, 820]) {
      const canvas = paint(doc, time);
      expect(canvas.stroke).toHaveBeenCalledOnce();
      expect(canvas.translate).toHaveBeenCalledWith(rows[0].x + computeRowKaraokeSweepWidth(rows[0], time),
        doc.lines[0].y + doc.metrics.mainFontSize * .1);
    }
    expect(quillPoseAt(rows, 820)).toEqual(first);
    expect(quillPoseAt(rows, 480)).toBeNull();
    expect(quillPoseAt(rows, 2580)?.opacity).toBeCloseTo(.5);
    expect(quillPoseAt(rows, 2700)).toBeNull();
  });

  it('lifts during a rest without writing through it and resumes at the next timed syllable', () => {
    const line = cue('清风');
    line.words![1].startMs = 2200;
    const rows = layout(line).lines[0].mainRows;
    expect(quillPoseAt(rows, 1200)?.lift).toBe(1);
    expect(quillPoseAt(rows, 1800)).toBeNull();
    expect(computeRowKaraokeSweepWidth(rows[0], 2000)).toBe(36);
    expect(quillPoseAt(rows, 2200)?.lift).toBe(0);
    expect(quillPoseAt(rows, 2380)?.opacity).toBe(1);
  });

  it('never simulates a nib for line-only cues, empty timings, interludes, reduced motion or manual scrolling', () => {
    const line = cue('风');
    const doc = layout(line);
    for (const opts of [{animatePoem:false}, {userScrolling:true}, {renderMode:'line' as const}, {activeIndex:-1}]) {
      expect(paint(doc, 760, opts).stroke).not.toHaveBeenCalled();
    }
    for (const words of [undefined, [{text:'风',startMs:500,durationMs:0}]]) {
      const plain = layout({ ...line, words });
      expect(paint(plain, 600).stroke).not.toHaveBeenCalled();
      expect(plain.lines[0].mainRows[0].runs?.[0].font).toContain('Xingkai');
    }
    doc.lines[0].interlude = true;
    const gap = paint(doc, 760);
    expect(gap.stroke).not.toHaveBeenCalled();
    expect(gap.arc).toHaveBeenCalledTimes(3);
  });
});
