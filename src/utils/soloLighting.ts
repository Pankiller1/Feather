import type { LyricWord } from '@/types/music';
import { findActiveLyricIndex } from './lyricClock';

export const SOLO_LIGHT_CONTROLS = {
  angle: { min: -46, max: 46, step: 1, initial: 0 },
  length: { min: 0.85, max: 2.1, step: 0.01, initial: 1.42 },
  brightness: { min: 25, max: 80, step: 1, initial: 56 },
} as const;

export type SoloLighting = Record<keyof typeof SOLO_LIGHT_CONTROLS, number>;

export function soloLightingOf(raw?: unknown): SoloLighting {
  const input = raw && typeof raw === 'object' ? raw as Partial<SoloLighting> : {};
  function value(key: keyof SoloLighting) {
    const { min, max, step, initial } = SOLO_LIGHT_CONTROLS[key];
    const n = input[key];
    if (typeof n !== 'number' || !Number.isFinite(n)) return initial;
    const clamped = Math.max(min, Math.min(max, n));
    return Number((Math.round(clamped / step) * step).toFixed(2));
  }
  return { angle: value('angle'), length: value('length'), brightness: value('brightness') };
}

// Sample the slider ticks without repeating the previous value of any control.
export function randomSoloLighting(current: SoloLighting): SoloLighting {
  function pick(key: keyof SoloLighting) {
    const { min, max, step } = SOLO_LIGHT_CONTROLS[key];
    const ticks = Math.round((max - min) / step);
    const skip = Math.round((current[key] - min) / step);
    const i = Math.floor(Math.random() * ticks);
    return Number((min + (i < skip ? i : i + 1) * step).toFixed(2));
  }
  return { angle: pick('angle'), length: pick('length'), brightness: pick('brightness') };
}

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
