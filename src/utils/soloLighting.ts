import type { LyricWord } from '@/types/music';
import { findActiveLyricIndex } from './lyricClock';

const REST = 0.36;
const AFTERGLOW = 0.7;
const ATTACK_MS = 80;
const RELEASE_LEAD_MS = 45;
const RELEASE_MS = 155;
export const SOLO_REFLECTION_DELAYS = [50, 105] as const;
const TAIL_MS = RELEASE_MS + SOLO_REFLECTION_DELAYS[1];

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// Light arrives just before the syllable. Keep the peak through a held note,
// then let the previous letter settle while the new one takes focus.
export function soloWordOpacity(word: LyricWord, timeMs: number, motion: boolean) {
  const elapsed = timeMs - word.startMs;
  const remaining = word.durationMs - elapsed;
  if (!motion) return elapsed < 0 ? REST : remaining > 0 ? 1 : AFTERGLOW;
  const attack = Math.min(ATTACK_MS, word.durationMs * 0.65);
  const release = Math.min(RELEASE_LEAD_MS, word.durationMs * 0.3);
  if (elapsed < 0) return REST + (1 - REST) * ease(1 + elapsed / attack);
  if (remaining >= release) return 1;
  return 1 - (1 - AFTERGLOW) * ease((release - remaining) / (release + RELEASE_MS));
}

// Skip unchanged frames during sustained notes and rests once the reflections settle.
export function soloLightTime(words: LyricWord[], now: number, motion: boolean) {
  if (!words.length) return 0;
  const i = findActiveLyricIndex(words, now, 0);
  const word = words[i];
  const next = words[i + 1];
  if (motion && next && next.startMs - now < ATTACK_MS) return now;
  if (!word) return -ATTACK_MS;
  const end = word.startMs + word.durationMs;
  if (!motion) return now < end ? word.startMs : end;
  const anchor = now < end - RELEASE_LEAD_MS ? word.startMs : end;
  return Math.min(now, anchor + TAIL_MS);
}
