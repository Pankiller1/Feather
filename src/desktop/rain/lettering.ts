import { findActiveLyricIndex } from '@/utils/lyricClock';
import { computeRowKaraokeSweepWidth, layoutLyricLines } from '@/utils/lyricCanvasEngine';
import type { StageCue } from '@/utils/stageCues';
import type { LyricFontSize } from '@/stores/settings';
import type { LyricWord } from '@/types/music';
import { POEM_MINCHO } from '@/utils/poemQuill';

const MIST_MS = 1500;
const APPROACH_MS = 1100;

export function rainLineAt(cues: readonly StageCue[], ms: number, motion: boolean, scatter = false) {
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
  // In scatter mode the same cleared patch becomes the previous-line mask.
  // Its moisture must not jump back to full visibility at a cue boundary.
  const remaining = scatter ? 1 - Math.max(0, ms - line.endMs) / MIST_MS : (end - ms) / fade;
  const opacity = Math.min(1, .5 + (ms - line.startMs) / Math.min(260, duration * .4), remaining);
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

// Tokenize the displayed line before applying timing. A KRC syllable may cover
// part of an English word, several Han characters, or multiple words.
function writingUnits(text: string) {
  const units: { text: string; from: number; to: number }[] = [];
  const pattern = /[\p{Script=Latin}\p{N}\p{M}]+(?:['’‐‑-][\p{Script=Latin}\p{N}\p{M}]+)*|\S\p{M}*/gu;
  let prefix = '';
  for (const match of text.matchAll(pattern)) {
    const part = match[0];
    const last = units.at(-1);
    if (/^\p{P}+$/u.test(part)) {
      if (!last || /^[\p{Ps}\p{Pi}]$/u.test(part) || (part === '"' && /\s/.test(text[match.index - 1]))) {
        prefix += part;
      } else {
        last.text += part;
      }
      continue;
    }
    units.push({ text: prefix + part, from: match.index, to: match.index + part.length });
    prefix = '';
  }
  if (prefix && units.length) units[units.length - 1].text += prefix;
  return units;
}

export function rainWritingLine(line: StageCue, enabled: boolean): StageCue {
  if (!enabled) return line;
  const units = writingUnits(line.text);
  if (!units.length) {
    const words = line.text.trim() ? [{ text: line.text, startMs: line.startMs, durationMs: line.endMs - line.startMs }] : [];
    return { ...line, words };
  }
  const times: LyricWord[] = [];
  let offset = 0;
  let first = 0;
  for (const word of line.words) {
    const source = word.text.trim();
    if (!source) continue;
    const start = line.text.indexOf(source, offset);
    if (start < 0) break;
    offset = start + source.length;
    while (first < units.length && units[first].to <= start) first++;
    let until = first;
    while (until < units.length && units[until].from < offset) until++;
    for (let i = first; i < until; i++) {
      const slot = word.durationMs / (until - first);
      const startMs = times[i]?.startMs ?? word.startMs + Math.round((i - first) * slot);
      const end = word.startMs + Math.round((i + 1 - first) * slot);
      times[i] = { text: units[i].text, startMs, durationMs: Math.max(1, end - startMs) };
    }
  }
  if (times.length === units.length && units.every((_, i) => times[i])) return { ...line, words: times };

  // With only a line timestamp, leave the last fifth for reading the complete phrase.
  const pace = units.some(u => /\p{Script=Latin}/u.test(u.text)) ? 430 : 260;
  const span = Math.min(units.length * pace, (line.endMs - line.startMs) * .8);
  const step = span / units.length;
  const words = units.map(({ text }, i) => ({
    text, startMs: line.startMs + Math.round(step * i), durationMs: Math.max(1, Math.round(step)),
  }));
  return { ...line, words };
}

const LATIN_GLYPH = /^[\x20-\x7e\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff’‘“”–—…]+$/u;

// Jason also supplies Latin glyphs. Put the English face first for mixed lines.
export const RAIN_FONT = '"Nothing You Could Do", "Jason Handwriting 1", "Kaiti SC", KaiTi, sans-serif';

export function rainGlyphFont(text: string, size: number): string {
  const family = /[\u3040-\u30ff]/u.test(text) ? `"Nothing You Could Do", ${POEM_MINCHO}` : RAIN_FONT;
  return `400 ${size}px ${family}`;
}

function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxWidth?: number) {
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * .02;
  ctx.strokeText(text, x, y, maxWidth);
  ctx.fillText(text, x, y, maxWidth);
}

export interface RainGlyph {
  text: string;
  startMs: number;
  durationMs: number;
  x: number;
  y: number;
  size: number;
  width: number;
  height: number;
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

/** Scatter in reading order. Each row (or vertical column) has its own
 * band, so jitter cannot move a word past its neighbor or into another row. */
export function rainGlyphLayout(
  line: StageCue,
  width: number,
  height: number,
  fontSize: LyricFontSize,
  animate: boolean,
  measure?: (text: string, font: string) => number,
): RainGlyph[] {
  if (width <= 0 || height <= 0) return [];
  const tokens = rainWritingLine(line, true).words;
  if (!tokens.length) return [];
  const random = seededRandom(hashSeed(`${line.startMs}|${line.endMs}|${line.text}`));
  // Keep Latin words horizontal, even in a narrow window.
  const vertical = height > width && tokens.every(token => /^\p{Script=Han}/u.test(token.text));
  const boxes = tokens.map(token => {
    const advance = measure ? measure(token.text, rainGlyphFont(token.text, 100)) / 100
      : Array.from(token.text).reduce((sum, c) => sum + (LATIN_GLYPH.test(c) ? .62 : 1), 0);
    const angle = (random() - .5) * .13;
    const factor = .94 + random() * .12;
    const em = Math.max(1, advance);
    const w = factor * (em + .34 + Math.abs(angle));
    const h = factor * (1.27 + Math.abs(angle) * em);
    return { token, factor, angle, w, h, along: vertical ? h : w, across: vertical ? w : h };
  });
  const availableW = width * (SAFE.right - SAFE.left);
  const availableH = height * (SAFE.bottom - SAFE.top);
  const length = vertical ? availableH : availableW;
  const breadth = vertical ? availableW : availableH;
  const widest = boxes.reduce((max, b) => Math.max(max, b.along), 0);
  const tallest = boxes.reduce((max, b) => Math.max(max, b.across), 0);
  const gap = .1; // Extra breathing room beyond the rotated bounds, in em.
  const standard = Math.min(width * .082, height * .123) * SIZE_SCALE[fontSize];
  // Let short phrases occupy more of the pane without forcing another row.
  const singleRow = length / (boxes.reduce((sum, box) => sum + box.along, 0) + gap * (boxes.length - 1));
  const base = Math.max(standard, Math.min(standard * 1.3, singleRow * .98));

  function wrap(limit: number) {
    const rows: { boxes: typeof boxes; used: number }[] = [];
    for (const box of boxes) {
      let row = rows.at(-1);
      if (!row || row.used + gap + box.along > limit) {
        row = { boxes: [], used: 0 };
        rows.push(row);
      }
      row.used += (row.boxes.length ? gap : 0) + box.along;
      row.boxes.push(box);
    }
    return rows;
  }

  let size = Math.min(base, length / widest, breadth / tallest);
  let rows = wrap(length / size);
  while (rows.length > 1 && rows.length * tallest * size * 1.24 > breadth) {
    size *= .92;
    rows = wrap(length / size);
  }
  // Balance wrapped lines instead of leaving a lone last character.
  if (rows.length > 1) {
    let low = widest, high = length / size;
    for (let i = 0; i < 10; i++) {
      const mid = (low + high) / 2;
      const balanced = wrap(mid);
      if (balanced.length > rows.length) low = mid;
      else {
        high = mid;
        rows = balanced;
      }
    }
  }

  const band = breadth / rows.length;
  const glyphs: RainGlyph[] = [];
  for (const [index, row] of rows.entries()) {
    const spare = Math.max(0, length - row.used * size);
    const step = spare / row.boxes.length;
    const drift = Math.min(band - tallest * size, size * 2.6) * .45;
    const phase = random() * 2 * Math.PI;
    let cursor = 0;
    for (const [i, box] of row.boxes.entries()) {
      // Jitter only within each share of the spare space. A gentle wave
      // connects neighbors while preserving the handwriting's irregularity.
      const along = cursor + box.along * size / 2 + (i + .15 + random() * .7) * step;
      const across = (index + .5) * band + drift * (.65 * Math.sin(phase + i * 1.1) + .7 * (random() - .5));
      glyphs.push({
        ...box.token, startMs: animate ? box.token.startMs : line.startMs,
        x: width * SAFE.left + (vertical ? across : along),
        y: height * SAFE.top + (vertical ? along : across),
        width: box.w * size, height: box.h * size, size: box.factor * size, angle: box.angle,
      });
      cursor += (box.along + gap) * size;
    }
  }
  return glyphs;
}

// Keep punctuation with the adjacent word when balancing untimed lines.
// Preserve whitespace as separate tokens so wrapping can trim it at row ends.
export function rainWrapTokens(line: StageCue) {
  if (line.words.length) return line.words;
  const tokens: LyricWord[] = [];
  let cursor = 0;
  for (const unit of writingUnits(line.text)) {
    const gap = line.text.slice(cursor, unit.from).match(/\s+/u)?.[0];
    if (gap && tokens.length) tokens.push({ text: gap, startMs: line.startMs, durationMs: 0 });
    tokens.push({ text: unit.text, startMs: line.startMs, durationMs: 0 });
    cursor = unit.to;
  }
  return tokens;
}

/**
 * Classic centered layout: the line scales up on entry while each character is
 * swept in by the playback clock. Used by the "Centered reveal" rain style.
 */
export function paintLineLettering(canvas: HTMLCanvasElement, width: number, height: number, text: RainText) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  // Give short phrases room to match the fingertip-sized scattered letters.
  ctx.font = rainGlyphFont(text.line.text, 42);
  const fit = width * .76 / Math.max(1, ctx.measureText(text.line.text).width);
  const scale = Math.max(Math.min(width / 960, height / 570), Math.min(fit, height / 320, width / 540));
  const pageWidth = width * .86 / scale;
  const { lines: [line], metrics } = layoutLyricLines([{ ...text.line, words: rainWrapTokens(text.line) }], {
    viewportWidth: pageWidth, viewportHeight: 570,
    fontSize: text.fontSize, centered: true, poem: true,
    fontAtSize: size => rainGlyphFont(text.line.text, size),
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
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(density, density);
  ctx.textBaseline = 'middle';
  if (ghost) {
    // The top strip carries only a faint trace of the previous sentence.
    ctx.fillStyle = '#00f';
    ctx.font = rainGlyphFont(ghost.text, metrics.mainFontSize);
    ctx.save();
    ctx.translate(pageWidth / 2, margin * .38);
    const ghostWidth = ctx.measureText(ghost.text).width;
    const shrink = Math.min(.66, pageWidth * .78 / ghostWidth);
    ctx.scale(shrink, shrink);
    write(ctx, ghost.text, -ghostWidth / 2, 0, metrics.mainFontSize);
    ctx.restore();
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#f00';
  ctx.font = metrics.mainFont;
  for (const row of line.mainRows) {
    write(ctx, row.text, row.x, margin + row.y + row.lineHeight / 2, metrics.mainFontSize);
  }
  let y = margin + line.mainRows.length * metrics.mainLineHeight;
  for (const [rows, gap, size, color] of [
    [line.romaRows, metrics.romaGap, metrics.romaFontSize, '#00c500'],
    [line.transRows, metrics.transGap, metrics.transFontSize, '#00ea00'],
  ] as const) {
    if (!rows.length) continue;
    y += gap;
    ctx.font = rainGlyphFont(rows[0].text, size);
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    for (const row of rows) {
      write(ctx, row.text, pageWidth / 2, y + row.lineHeight / 2, size, pageWidth - metrics.padX);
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
      if (!text.line.words.length || !text.karaoke) return [2, 2, 0];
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

// Use the same RGB mask as the centered layout. Additive drawing keeps the
// previous line (blue) separate even when a new word (red) lands on top.
export function paintScatterLettering(ctx: CanvasRenderingContext2D, width: number, height: number, text: RainText) {
  ctx.canvas.width = width;
  ctx.canvas.height = height;
  ctx.imageSmoothingQuality = 'high';
  const measure = (value: string, font: string) => {
    ctx.font = font;
    return ctx.measureText(value).width;
  };
  const glyphs = rainGlyphLayout(text.line, width, height, text.fontSize, text.karaoke, measure);
  const previous = text.previous;
  const ghost = previous ? rainGlyphLayout(previous, width, height, text.fontSize, false, measure) : [];
  let revealed = -1;

  function paint(g: RainGlyph, old: boolean) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    ctx.fillStyle = old ? '#00f' : '#f00';
    const advance = measure(g.text, rainGlyphFont(g.text, g.size));
    write(ctx, g.text, -advance / 2, 0, g.size);
    ctx.restore();
  }
  function reset() {
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const g of ghost) paint(g, true);
    const captions = [
      text.romanization && text.line.romanization?.trim(),
      text.translation && text.line.translation?.trim(),
    ].filter((s): s is string => !!s);
    const size = Math.min(width * .036, height * (captions.length > 1 ? .044 : .064)) * SIZE_SCALE[text.fontSize];
    ctx.save();
    ctx.fillStyle = '#0f0';
    ctx.textAlign = 'center';
    captions.forEach((caption, i) => {
      ctx.font = rainGlyphFont(caption, size);
      const y = height * .8 + (i - (captions.length - 1) / 2) * size * 1.32;
      write(ctx, caption, width / 2, y, size, width * .84);
    });
    ctx.restore();
    revealed = 0;
  }

  return (ms: number) => {
    const count = text.karaoke ? findActiveLyricIndex(glyphs, ms, 0) + 1 : glyphs.length;
    const changed = count !== revealed;
    if (revealed < 0 || count < revealed) reset();
    while (revealed < count) paint(glyphs[revealed++], false);
    const active = text.karaoke && glyphs[count - 1];
    const remaining = previous ? Math.max(0, 1 - (ms - previous.endMs) / MIST_MS) : 0;
    const handoff = Math.min(1, Math.max(0, (ms - text.line.startMs) / 270));
    return {
      changed,
      trace: remaining * (1 - .78 * handoff * handoff * (3 - 2 * handoff)),
      bounds: active ? [active.x / width, active.y / height, active.width / width, active.height / height] : [0, 0, 0, 0],
      age: active ? (ms - active.startMs) / Math.min(180, active.durationMs * .7) : 1,
    };
  };
}
