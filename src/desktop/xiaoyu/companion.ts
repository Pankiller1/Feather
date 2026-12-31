import type { EffectiveLocale } from '@/i18n';
import type { LyricLine, SongClimaxRange } from '@/types/music';

export const sizes = [144, 192, 252] as const;
export type PetSize = typeof sizes[number];

export interface XiaoyuSettings {
  enabled: boolean;
  size: PetSize;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  quiet: boolean;
  autoHide: boolean;
}

export function petSettings(input?: Partial<XiaoyuSettings> | null): XiaoyuSettings {
  return {
    enabled: input?.enabled === true,
    size: sizes.find(s => s === input?.size) ?? 192,
    alwaysOnTop: input?.alwaysOnTop !== false,
    clickThrough: input?.clickThrough === true,
    quiet: input?.quiet === true,
    autoHide: input?.autoHide !== false,
  };
}

export interface CompanionStatus {
  settings: XiaoyuSettings;
  locale: EffectiveLocale;
  playing: boolean;
  volume: number;
  singing: boolean;
  hidden: boolean;
}

export const commandEvent = 'xiaoyu://command';
export const statusEvent = 'xiaoyu://status';
export type PetCommand = 'ready' | 'hide' | 'settings' | 'toggle' | 'previous' | 'next' |
  'quiet' | 'alwaysOnTop' | 'clickThrough' | { volumeDelta: number } | { size: PetSize };

// The companion needs only the presence of vocals, never the actual lyrics.
export function vocalAt(lines: LyricLine[], range: SongClimaxRange | null, ms: number) {
  if (!range || ms < range.startMs || ms >= range.endMs) return false;
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].startMs <= ms) lo = mid + 1;
    else hi = mid;
  }
  const line = lines[lo - 1];
  if (!line || !line.text.trim() || /纯音乐|純音樂|^instrumental$/i.test(line.text.trim())) return false;
  const end = line.endMs > line.startMs ? line.endMs : lines[lo]?.startMs ?? line.startMs + 3600;
  if (ms >= Math.min(end, line.startMs + 9500)) return false;
  return !line.words?.length || line.words.some(w => w.startMs <= ms && ms < w.startMs + w.durationMs + 200);
}
