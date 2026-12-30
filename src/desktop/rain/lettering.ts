import { findActiveLyricIndex } from '@/utils/lyricClock';
import { computeRowKaraokeSweepWidth, layoutLyricLines } from '@/utils/lyricCanvasEngine';
import type { StageCue } from '@/utils/stageCues';
import type { LyricFontSize } from '@/stores/settings';
import type { LyricWord } from '@/types/music';

const MIST_MS = 1500;
const APPROACH_MS = 1100;

export function rainLineAt(cues: readonly StageCue[], ms: number, motion: boolean) {
  const index = findActiveLyricIndex(cues, ms, 0);
  const line = cues[index];
  if (!line) return null;
  const end = Math.min(line.endMs + (motion ? MIST_MS : 0), cues[index + 1]?.startMs ?? Infinity);
  if (ms >= end) return null;
  if (!motion) return { line, opacity: 1, scale: 1, previous: undefined };
  const duration = line.endMs - line.startMs;
  // Use the playback clock so a pause or seek lands at the same depth. Give
  // quick lines a gentler entrance, leaving most of the line at full size.
  const approachMs = Math.min(APPROACH_MS, duration * .4);
  const progress = Math.min(1, (ms - line.startMs) / approachMs);
  const scale = 1 - .4 * (approachMs / APPROACH_MS) * (1 - progress) ** 2;
  // On back-to-back lines leave almost all of the last note visible.
  const fade = Math.max(Math.min(125, duration * .14), end - line.endMs);
  const opacity = Math.min(1, .5 + (ms - line.startMs) / Math.min(260, duration * .4), (end - ms) / fade);
  const previous = cues[index - 1];
  return { line, opacity, scale, previous: previous && line.startMs - previous.endMs < MIST_MS ? previous : undefined };
}

export interface RainText {
  line: StageCue;
  previous?: StageCue;
  fontSize: LyricFontSize;
  translation: boolean;
  romanization: boolean;
  karaoke: boolean;
}

/**
 * The rain pane writes one character at a time. KRC words can cover several
 * characters, so split them and share their timing; lines with only LRC
 * timestamps borrow the line span and reveal at a relaxed handwriting pace.
 */
export function rainWritingLine(line: StageCue, enabled: boolean): StageCue {
  if (!enabled) return line;
  const tokens: LyricWord[] = [];
  if (line.words.length) {
    for (const word of line.words) {
      const chars = Array.from(word.text);
      if (!chars.length) continue;
      const slot = Math.max(1, word.durationMs / chars.length);
      chars.forEach((text, i) => tokens.push({
        text,
        startMs: word.startMs + Math.round(i * slot),
        durationMs: Math.max(1, Math.round(slot)),
      }));
    }
  } else {
    const chars = Array.from(line.text);
    if (!chars.length) return line;
    const duration = Number.isFinite(line.endMs) ? Math.max(0, line.endMs - line.startMs) : 0;
    const paced = Math.max(360, chars.length * 190);
    const available = duration > 0 ? Math.max(180, duration * .82) : paced;
    const step = Math.min(paced, available) / chars.length;
    chars.forEach((text, i) => tokens.push({
      text,
      startMs: line.startMs + Math.round(i * step),
      durationMs: Math.max(1, Math.round(step)),
    }));
  }
  return { ...line, words: tokens };
}

/**
 * Rasterize only when the line, viewport or typography changes. Red carries the
 * handwriting, green carries the smaller captions. The shader can then refract
 * both through the same drops and move the clearing edge without redrawing text.
 */
export function paintLettering(canvas: HTMLCanvasElement, width: number, height: number, text: RainText) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const scale = Math.min(width / 960, height / 570);
  const pageWidth = width * .86 / scale;
  const composed = rainWritingLine(text.line, text.karaoke);
  const { lines: [line], metrics } = layoutLyricLines([composed], {
    viewportWidth: pageWidth, viewportHeight: 570,
    fontSize: text.fontSize, centered: true, poem: true, quill: true,
    showTranslation: text.translation, showRomanization: text.romanization,
  }, (str, font) => {
    ctx.font = font;
    return ctx.measureText(str).width;
  });
  const density = Math.min(scale, height * .62 / line.height);
  const ghost = line.height * density < height * .45 ? text.previous : undefined;
  const margin = ghost ? metrics.mainLineHeight : 16;
  canvas.width = Math.ceil(pageWidth * density);
  canvas.height = Math.ceil((line.height + margin * 2) * density);
  ctx.scale(density, density);
  ctx.textBaseline = 'middle';
  if (ghost) {
    // The top strip carries only a faint trace of the previous sentence.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00f';
    ctx.font = metrics.mainFont;
    ctx.save();
    ctx.translate(pageWidth / 2, margin * .38);
    ctx.scale(.66, .66);
    ctx.fillText(ghost.text, 0, 0, pageWidth * 1.16);
    ctx.restore();
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#f00';
  for (const row of line.mainRows) {
    for (const run of row.runs ?? []) {
      ctx.font = run.font;
      ctx.fillText(run.text, run.x, margin + row.y + row.lineHeight / 2);
    }
  }
  let y = margin + line.mainRows.length * metrics.mainLineHeight;
  for (const [rows, gap, size, color] of [
    [line.romaRows, metrics.romaGap, metrics.romaFontSize, '#00c500'],
    [line.transRows, metrics.transGap, metrics.transFontSize, '#00ea00'],
  ] as const) {
    if (!rows.length) continue;
    y += gap;
    ctx.font = '300 ' + size * .9 + 'px -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    for (const row of rows) {
      ctx.fillText(row.text, pageWidth / 2, y + row.lineHeight / 2, pageWidth - metrics.padX);
      y += row.lineHeight;
    }
  }
  const last = line.mainRows[line.mainRows.length - 1];
  return {
    width: canvas.width / width,
    height: canvas.height / height,
    trace(ms: number) {
      return ghost ? Math.max(0, 1 - (ms - ghost.endMs) / MIST_MS) : 0;
    },
    // The third coordinate gives half a row's height in mask coordinates.
    pen(ms: number) {
      if (!line.hasWords || !text.karaoke) return [2, 2, 0];
      const row = line.mainRows.find(r => {
        const word = r.tokens[r.tokens.length - 1];
        return ms < word.startMs + word.durationMs;
      }) ?? last;
      const x = row.x + computeRowKaraokeSweepWidth(row, ms);
      const half = row.lineHeight * .5;
      return [x * density / canvas.width, (margin + row.y + half) * density / canvas.height, half * density / canvas.height];
    },
  };
}
