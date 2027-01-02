import type { LyricLine } from '@/types/music';

type Entry = Pick<LyricLine, 'startMs' | 'text'>;

// Both tracks are sorted. Assign each entry to its closest onset, keeping only
// the best candidate per line. A missing line must never shift the rest.
function nearest(lines: LyricLine[], track: Entry[], shift: number) {
  const matches = new Map<number, { delta: number; text: string }>();
  let i = 0;
  for (const entry of track) {
    const time = entry.startMs - shift;
    while (i + 1 < lines.length && time > (lines[i].startMs + lines[i + 1].startMs) / 2) i++;
    const delta = time - lines[i].startMs;
    const distance = Math.abs(delta);
    const neighbor = lines[delta > 0 ? i + 1 : i - 1];
    if (distance > 1500 || (neighbor && distance && Math.abs(time - neighbor.startMs) - distance < 80)) continue;
    const prev = matches.get(i);
    if (!prev || distance < Math.abs(prev.delta)) matches.set(i, { delta, text: entry.text });
  }
  return matches;
}

export function attachSecondaryTrack(lines: LyricLine[], track: Entry[], field: 'translation' | 'romanization') {
  if (!lines.length || !track.length) return;
  let matches = nearest(lines, track, 0);
  const offsets = Array.from(matches.values(), m => m.delta).sort((a, b) => a - b);
  const shift = offsets[Math.floor(offsets.length / 2)];
  // Require several independent votes before correcting a whole track.
  if (offsets.length >= 3 && Math.abs(shift) > 120 &&
      offsets.filter(d => Math.abs(d - shift) <= 120).length >= track.length * 0.7) {
    matches = nearest(lines, track, shift);
  }
  for (const [i, { delta, text }] of matches) {
    const line = lines[i];
    if (line[field] || !text || text === line.text) continue;
    // Allow local drift only between two reliable anchors with sufficient space.
    const anchored = Math.abs(matches.get(i - 1)?.delta ?? Infinity) <= 250 &&
      Math.abs(matches.get(i + 1)?.delta ?? Infinity) <= 250;
    const tolerance = anchored ? Math.max(250, Math.min(600,
      (line.startMs - lines[i - 1].startMs) / 4, (lines[i + 1].startMs - line.startMs) / 4)) : 250;
    if (Math.abs(delta) <= tolerance) line[field] = text;
  }
}

// Some bilingual LRC files stagger the Chinese row by a few milliseconds.
// Require a repeated pattern to avoid treating a single bilingual duet as a translation.
export function mergeInterleaved(lines: LyricLine[]) {
  const pairs = new Set<number>();
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i], b = lines[i + 1];
    if (a.translation || b.translation || b.startMs - a.startMs > 150 ||
        !/[a-zぁ-ヿ가-힣а-я]/i.test(a.text) || !/\p{Script=Han}/u.test(b.text) ||
        /[ぁ-ヿ가-힣]/.test(b.text)) continue;
    pairs.add(i++);
  }
  if (pairs.size < 2) return lines;
  return lines.flatMap((line, i) => {
    if (pairs.has(i - 1)) return [];
    if (!pairs.has(i)) return [line];
    const next = lines[i + 1];
    return [{ ...line, translation: next.text, endMs: next.endMs }];
  });
}
