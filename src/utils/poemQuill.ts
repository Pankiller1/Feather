import type { CanvasWrappedRow, TextWidthMeasurer } from './lyricCanvasEngine';

export const POEM_SCRIPT = '"Xingkai SC", "STXingkai", "Xingkai TC", "Kaiti SC", "STKaiti", KaiTi, "LXGW WenKai", "Songti SC", serif';
export const POEM_MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", serif';
export const POEM_SERIF = 'Baskerville, "Palatino Linotype", Georgia, "Songti SC", "STSong", SimSun, serif';

export interface InkRun {
  text: string;
  font: string;
  x: number;
}

// Keep italic isolated to Latin runs. Applying italic to the whole line
// synthetically slants Xingkai as well, including its punctuation.
export function poemTypesetter(text: string, size: number, measure: TextWidthMeasurer) {
  const native = /[\u3040-\u30ff]/u.test(text) ? POEM_MINCHO : POEM_SCRIPT;
  const main = `300 ${size}px ${native}`;
  const italic = `italic 400 ${size}px ${POEM_SERIF}`;
  const segments = (s: string) => s.split(/([\x20-\x7e\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff’‘“”–—…]+)/u);
  function width(s: string) {
    return segments(s).reduce((sum, part, i) =>
      part ? sum + measure(part, i % 2 ? italic : main) : sum, 0);
  }

  function position(row: CanvasWrappedRow, centered: boolean, viewportWidth: number) {
    const runs: InkRun[] = [];
    let cursor = 0;
    for (const word of row.tokens) {
      const start = cursor;
      segments(word.text).forEach((part, i) => {
        if (!part) return;
        const font = i % 2 ? italic : main;
        let run = runs.at(-1);
        if (!run || run.font !== font) {
          run = { text: '', x: cursor, font };
          runs.push(run);
        }
        run.text += part;
        // KRC can split even a single English word into syllables. Measure
        // the joined prefix so the sweep respects kerning at each boundary.
        cursor = run.x + measure(run.text, font);
      });
      word.x = start;
      word.width = cursor - start;
    }
    row.width = cursor;
    if (centered) row.x = (viewportWidth - cursor) / 2;
    for (const word of row.tokens) word.x += row.x;
    for (const run of runs) run.x += row.x;
    row.runs = runs;
  }
  return { width, position };
}

export interface QuillPose {
  row: number;
  opacity: number;
  lift: number;
  angle: number;
}

function ease(t: number) {
  const v = Math.min(1, Math.max(0, t));
  return v * v * (3 - 2 * v);
}

// Stateless in lyric time: pausing, changing speed and seeking use exactly
// the same pose as playing through that instant. Only one row can own the nib.
export function quillPoseAt(rows: CanvasWrappedRow[], now: number): QuillPose | null {
  let row = rows.length - 1;
  while (row >= 0 && (rows[row].tokens[0]?.startMs ?? Infinity) > now) row--;
  if (row < 0) return null;
  const tokens = rows[row].tokens;
  let index = tokens.length - 1;
  while (index > 0 && tokens[index].startMs > now) index--;
  const word = tokens[index];
  const elapsed = now - word.startMs;
  const rest = elapsed - word.durationMs;
  const next = tokens[index + 1];
  const remaining = next ? next.startMs - now : Infinity;
  const landing = ease((now - tokens[0].startMs) / 75);
  const release = ease(rest / 160) * ease(remaining / 125);
  const fade = next ? ease((rest - 350) / 260) * ease(remaining / 130) : release;
  const opacity = landing * (1 - fade);
  if (opacity <= 0) return null;
  const lift = Math.max(1 - landing, release);
  const sway = Math.sin(now / 340) * .024 + Math.sin(now / 148) * .009;
  return { row, opacity, lift, angle: .085 * lift + sway * Math.min(1, word.durationMs / 280) };
}

let vane: Path2D | undefined;
let shaft: Path2D | undefined;

// The two paths share the preview's 124 × 142 coordinates. (4,138) is
// the writing point and the pivot, independent of screen scale and rotation.
export function drawPoemQuill(
  ctx: CanvasRenderingContext2D, pose: QuillPose, x: number, y: number,
  size: number, ink: string, alpha: number,
) {
  vane ??= new Path2D('M14 113 Q11 84 32 59 L30 71 Q40 40 82 17 L75 27 Q91 7 120 6 C106 16 112 28 85 39 L101 36 Q88 61 61 70 L77 67 C63 84 32 84 14 113 Z');
  shaft ??= new Path2D('M4 138 Q12 88 80 36 Q21 88 4 138 Z');
  ctx.save();
  ctx.translate(x, y - size * .12 * pose.lift);
  ctx.rotate(pose.angle);
  const scale = size / 116;
  ctx.scale(scale, scale);
  ctx.translate(-4, -138);
  ctx.globalAlpha *= pose.opacity * alpha;
  const glint = ctx.createRadialGradient(4, 138, 0, 4, 138, 19);
  glint.addColorStop(0, `rgba(${ink}, ${.22 * (1 - pose.lift)})`);
  glint.addColorStop(1, `rgba(${ink}, 0)`);
  ctx.fillStyle = glint;
  ctx.fillRect(-15, 119, 38, 38);
  ctx.fillStyle = ctx.strokeStyle = `rgb(${ink})`;
  ctx.lineWidth = Math.max(3.3, 1 / scale);
  ctx.lineJoin = 'round';
  ctx.stroke(vane);
  ctx.fill(shaft);
  ctx.restore();
}
