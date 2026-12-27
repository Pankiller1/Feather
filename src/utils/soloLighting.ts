import type { LyricWord } from '@/types/music';
import { findActiveLyricIndex } from './lyricClock';

const REST = 0.36;
const ATTACK_MS = 80;
export const SOLO_REFLECTION_DELAYS = [50, 105] as const;
const LAST_REFLECTION_MS = Math.max(...SOLO_REFLECTION_DELAYS);

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// Once sung, a word stays fully lit until the entire line fades out.
export function soloWordOpacity(word: LyricWord, timeMs: number, motion: boolean) {
  const elapsed = timeMs - word.startMs;
  if (elapsed >= 0) return 1;
  if (!motion) return REST;
  const attack = Math.min(ATTACK_MS, word.durationMs * 0.65);
  return REST + (1 - REST) * ease(1 + elapsed / attack);
}

// Skip unchanged frames during sustained notes and rests once the reflections settle.
export function soloLightTime(words: LyricWord[], now: number, motion: boolean) {
  if (!words.length) return 0;
  const i = findActiveLyricIndex(words, now, 0);
  const word = words[i];
  const next = words[i + 1];
  if (motion && next && next.startMs - now < ATTACK_MS) return now;
  if (!word) return -ATTACK_MS;
  return motion ? Math.min(now, word.startMs + LAST_REFLECTION_MS) : word.startMs;
}
