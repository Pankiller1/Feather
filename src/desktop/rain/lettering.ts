import { findActiveLyricIndex } from '@/utils/lyricClock';
import { computeRowKaraokeSweepWidth, layoutLyricLines } from '@/utils/lyricCanvasEngine';
import type { StageCue } from '@/utils/stageCues';
import type { LyricFontSize, RainLyricStyle } from '@/stores/settings';
import type { LyricWord } from '@/types/music';
import { POEM_MINCHO, POEM_SCRIPT, POEM_SERIF } from '@/utils/poemQuill';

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
  style: RainLyricStyle;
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

const LATIN_GLYPH = /^[\x20-\x7e\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff’‘“”–—…]+$/u;

// Match the centered style's poem typesetting: Xingkai/Kaiti at light weight
// for CJK and italic serif for Latin runs.
export function rainGlyphFont(text: string, size: number): string {
  const native = /[\u3040-\u30ff]/u.test(text) ? POEM_MINCHO : POEM_SCRIPT;
  return LATIN_GLYPH.test(text)
    ? `italic 400 ${size}px ${POEM_SERIF}`
    : `300 ${size}px ${native}`;
}

export interface RainGlyph {
  text: string;
  startMs: number;
  durationMs: number;
  x: number;
  y: number;
  size: number;
  angle: number;
}

const SAFE = { left: .07, right: .93, top: .13, bottom: .73 };
const SIZE_SCALE: Record<LyricFontSize, number> = { standard: 1, large: 1.08, xlarge: 1.18 };

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function glyphTokens(line: StageCue, animate: boolean): LyricWord[] {
  if (!animate) {
    const duration = Number.isFinite(line.endMs) ? Math.max(1, line.endMs - line.startMs) : 1;
    return Array.from(line.text).map(text => ({ text, startMs: line.startMs, durationMs: duration }));
  }
  return rainWritingLine(line, true).words;
}

/**
 * Scatter a line's characters across the glass at deterministic random spots.
 * Each character is an independent patch of cleared fog, not a line of text.
 */
export function rainGlyphLayout(
  line: StageCue,
  width: number,
  height: number,
  fontSize: LyricFontSize,
  animate: boolean,
): RainGlyph[] {
  const tokens = glyphTokens(line, animate).filter(token => token.text.trim().length > 0);
  if (!tokens.length || width <= 0 || height <= 0) return [];

  const left = width * SAFE.left;
  const right = width * SAFE.right;
  const top = height * SAFE.top;
  const bottom = height * SAFE.bottom;
  const baseSize = Math.min(width * .085, height * .135) * SIZE_SCALE[fontSize]
    * Math.min(1, Math.sqrt(8 / Math.max(1, tokens.length)));
  const seed = hashSeed(`${line.startMs}|${line.endMs}|${line.text}`);

  for (let shrink = 0; shrink < 10; shrink += 1) {
    const random = seededRandom(seed + shrink * 2654435761);
    const size = baseSize * .88 ** shrink;
    const placed: Array<{ x: number; y: number; r: number }> = [];
    const glyphs: RainGlyph[] = [];
    let complete = true;
    for (const token of tokens) {
      const charSize = size * (.9 + random() * .2);
      const radius = charSize * .55;
      const minX = left + radius;
      const maxX = right - radius;
      const minY = top + radius;
      const maxY = bottom - radius;
      let candidate: { x: number; y: number; r: number } | null = null;
      for (let attempt = 0; attempt < 500; attempt += 1) {
        const x = minX + random() * Math.max(0, maxX - minX);
        const y = minY + random() * Math.max(0, maxY - minY);
        if (placed.every(other => {
          const gap = other.r + radius;
          return (x - other.x) ** 2 + (y - other.y) ** 2 >= (gap * 1.12) ** 2;
        })) {
          candidate = { x, y, r: radius };
          break;
        }
      }
      if (!candidate) {
        complete = false;
        break;
      }
      placed.push(candidate);
      glyphs.push({
        text: token.text,
        startMs: token.startMs,
        durationMs: token.durationMs,
        x: candidate.x,
        y: candidate.y,
        size: charSize,
        angle: (random() * 2 - 1) * .115,
      });
    }
    if (complete) return glyphs;
  }
  return [];
}

/**
 * Classic centered layout: the line scales up on entry while each character is
 * swept in by the playback clock. Used by the "Centered reveal" rain style.
 */
export function paintLineLettering(canvas: HTMLCanvasElement, width: number, height: number, text: RainText) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const scale = Math.min(width / 960, height / 570);
  const pageWidth = width * .86 / scale;
  const { lines: [line], metrics } = layoutLyricLines([text.line], {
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
      return [
        x * density / canvas.width,
        (margin + row.y + half) * density / canvas.height,
        half * density / canvas.height,
      ];
    },
  };
}

interface RainLayers {
  width: number;
  height: number;
  pixels: Uint8Array;
  changed: boolean;
  trace: number;
}

/**
 * Rasterize scattered glyphs into three grayscale layers, then pack them into
 * one RGBA texture: R = current clear-glass mask, G = captions, B = previous
 * line drifting back into the fog.
 */
export function createRainLettering() {
  const body = document.createElement('canvas');
  const caps = document.createElement('canvas');
  const ghost = document.createElement('canvas');
  let bodyCtx: CanvasRenderingContext2D | null = null;
  let capsCtx: CanvasRenderingContext2D | null = null;
  let ghostCtx: CanvasRenderingContext2D | null = null;
  let width = 0;
  let height = 0;
  let pixels = new Uint8Array(0);
  let dirty = true;
  let lineRef: StageCue | null | undefined;
  let previousRef: StageCue | null | undefined;
  let fontSizeRef: LyricFontSize | undefined;
  let translationRef = false;
  let romanizationRef = false;
  let karaokeRef = false;
  let currentGlyphs: RainGlyph[] = [];
  let revealed = -1;

  function clearLayer(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  function paintGlyphs(ctx: CanvasRenderingContext2D, glyphs: readonly RainGlyph[]) {
    clearLayer(ctx);
    for (const glyph of glyphs) {
      ctx.save();
      ctx.translate(glyph.x, glyph.y);
      ctx.rotate(glyph.angle);
      ctx.font = rainGlyphFont(glyph.text, glyph.size);
      ctx.fillText(glyph.text, 0, 0);
      ctx.restore();
    }
  }

  function paintCaptions(req: RainText) {
    const ctx = capsCtx!;
    clearLayer(ctx);
    const lines: string[] = [];
    if (req.romanization && req.line.romanization?.trim()) lines.push(req.line.romanization.trim());
    if (req.translation && req.line.translation?.trim()) lines.push(req.line.translation.trim());
    if (!lines.length) return;
    const size = Math.max(14, Math.min(width * .015, height * .025));
    const step = size * 1.45;
    const first = height * .79 - (lines.length - 1) * step * .5;
    ctx.font = `300 ${size}px -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", sans-serif`;
    lines.forEach((text, index) => ctx.fillText(text, width / 2, first + index * step, width * .86));
  }

  function readLayer(ctx: CanvasRenderingContext2D): Uint8ClampedArray {
    return ctx.getImageData(0, 0, width, height).data;
  }

  function syncBody() {
    const data = readLayer(bodyCtx!);
    const count = width * height;
    for (let i = 0; i < count; i += 1) {
      const p = i * 4;
      pixels[p] = data[p];
    }
    dirty = false;
  }

  function syncCaptionsAndGhost() {
    const capsData = readLayer(capsCtx!);
    const ghostData = readLayer(ghostCtx!);
    const count = width * height;
    for (let i = 0; i < count; i += 1) {
      const p = i * 4;
      pixels[p + 1] = capsData[p];
      pixels[p + 2] = ghostData[p];
    }
    dirty = false;
  }

  function resize(w: number, h: number) {
    if (w === width && h === height) return;
    width = w;
    height = h;
    for (const canvas of [body, caps, ghost]) {
      canvas.width = w;
      canvas.height = h;
    }
    bodyCtx = body.getContext('2d', { alpha: false });
    capsCtx = caps.getContext('2d', { alpha: false });
    ghostCtx = ghost.getContext('2d', { alpha: false });
    pixels = new Uint8Array(w * h * 4);
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
    lineRef = undefined;
    previousRef = undefined;
    fontSizeRef = undefined;
    revealed = -1;
    dirty = true;
  }

  function render(text: RainText | null, ms: number): RainLayers {
    if (!width || !height || !bodyCtx || !capsCtx || !ghostCtx) {
      return { width, height, pixels, changed: false, trace: 0 };
    }
    if (!text) {
      let changed = false;
      if (dirty) {
        pixels.fill(0);
        for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
        dirty = false;
        changed = true;
      }
      return { width, height, pixels, changed, trace: 0 };
    }

    const lineChanged = text.line !== lineRef || (text.previous ?? null) !== (previousRef ?? null)
      || text.fontSize !== fontSizeRef || text.translation !== translationRef
      || text.romanization !== romanizationRef || text.karaoke !== karaokeRef;
    let bodyChanged = false;
    let changed = false;
    if (lineChanged) {
      lineRef = text.line;
      previousRef = text.previous ?? null;
      fontSizeRef = text.fontSize;
      translationRef = text.translation;
      romanizationRef = text.romanization;
      karaokeRef = text.karaoke;
      currentGlyphs = rainGlyphLayout(text.line, width, height, text.fontSize, text.karaoke);
      revealed = -1;
      paintCaptions(text);
      paintGlyphs(ghostCtx, text.previous
        ? rainGlyphLayout(text.previous, width, height, text.fontSize, true)
        : []);
      syncCaptionsAndGhost();
      changed = true;
    }

    let count = currentGlyphs.length;
    if (text.karaoke) {
      count = 0;
      while (count < currentGlyphs.length && currentGlyphs[count].startMs <= ms) count += 1;
    }
    if (count !== revealed) {
      revealed = count;
      paintGlyphs(bodyCtx, currentGlyphs.slice(0, count));
      bodyChanged = true;
    }
    if (bodyChanged) {
      syncBody();
      changed = true;
    }

    const trace = text.previous
      ? Math.max(0, 1 - (ms - text.previous.endMs) / MIST_MS)
      : 0;
    return { width, height, pixels, changed: changed || dirty, trace };
  }

  function dispose() {
    for (const canvas of [body, caps, ghost]) {
      canvas.width = 0;
      canvas.height = 0;
    }
    pixels = new Uint8Array(0);
  }

  return { resize, render, dispose };
}
