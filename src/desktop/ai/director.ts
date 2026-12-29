import type { ParsedLyrics, Song } from '@/types/music';
import type { RainIntensity } from '@/stores/settings';
import { listeningKey } from '@/utils/listeningHistory';
import { prepareStageCues } from '@/utils/stageCues';
import { hslToHex } from '@/services/playback/coverPalette';
import type { DesktopImmersiveMode } from '../desktopState';
import { shortText } from './client';

export interface Scene {
  start: number;
  label: string;
  hue: number;
  light: number;
  x: number;
  rain: RainIntensity;
}
export interface Direction { name: string; scenes: Scene[] }

export const directorTask = [
  'Design a lighting score for the selected stage only. Follow the musical contour, rests and user visual brief.',
  'Use 3 to 7 distinct scenes with increasing start times in seconds. First start is 0. Respect duration and phrase boundaries.',
  'Return {"name":"short title","scenes":[{"start":0,"label":"intro","hue":208,"light":40,"x":30,"rain":"light"}]}.',
  'Hue is 0–359 degrees. Light intensity and horizontal light position x are 0–100. Rain is light, steady or heavy.',
  'Use short, localized section labels. Do not include lyrics in the labels.',
].join(' ');

export function directionId(song: Song, mode: DesktopImmersiveMode) {
  return mode + ':' + listeningKey(song);
}

export function directorInput(song: Song, mode: DesktopImmersiveMode, duration: number, lyrics: ParsedLyrics, share: boolean, brief: string) {
  const cues = prepareStageCues(lyrics.lines, song.title, song.artist);
  // Keep a spread across the whole track even for unusually long recordings.
  const step = Math.max(1, Math.ceil(cues.length / 100));
  return {
    stage: mode, title: song.title, artist: song.artist, album: song.album,
    durationSeconds: duration, brief: brief.trim().slice(0, 300),
    phrases: cues.filter((_, i) => i % step === 0).map(c => ({
      at: Math.round(c.startMs / 100) / 10, length: Math.round((c.endMs - c.startMs) / 100) / 10,
      ...(share && { text: c.text.slice(0, 80) }),
    })),
  };
}

export function parseDirection(raw: Record<string, unknown>, duration: number): Direction {
  if (!Array.isArray(raw.scenes)) throw new Error('format');
  const scenes: Scene[] = [];
  for (const cue of raw.scenes.slice(0, 7)) {
    if (!cue || ![cue.start, cue.hue, cue.light, cue.x].every(Number.isFinite)) throw new Error('format');
    if (cue.start < 0 || cue.start >= duration || cue.start <= (scenes.at(-1)?.start ?? -1)) continue;
    scenes.push({
      start: cue.start, label: shortText(cue.label, 32),
      hue: Math.max(0, Math.min(359, cue.hue)), light: Math.max(0, Math.min(100, cue.light)),
      x: Math.max(0, Math.min(100, cue.x)),
      rain: ['light', 'steady', 'heavy'].includes(cue.rain) ? cue.rain : 'steady',
    });
  }
  if (scenes.length < 2 || scenes[0].start !== 0) throw new Error('format');
  return { name: shortText(raw.name, 56), scenes };
}

export function sceneAt(plan: Direction | undefined, ms: number) {
  return plan?.scenes.reduce((current, scene) => scene.start * 1000 <= ms ? scene : current, plan.scenes[0]);
}

export function stageTint(scene: Scene) {
  return hslToHex({ h: scene.hue, s: .62, l: .26 + scene.light * .0018 });
}
