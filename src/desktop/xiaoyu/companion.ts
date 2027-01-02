import type { EffectiveLocale } from '@/i18n';
import type { CoverPalette, LyricLine, SleepTimerMode, SongClimaxRange } from '@/types/music';

export const sizes = [144, 192, 252] as const;
export type PetSize = typeof sizes[number];

export interface XiaoyuSettings {
  enabled: boolean;
  size: PetSize;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  announce: boolean;
  quiet: boolean;
  autoHide: boolean;
}

export function petSettings(input?: Partial<XiaoyuSettings> | null): XiaoyuSettings {
  return {
    enabled: input?.enabled === true,
    size: sizes.find(s => s === input?.size) ?? 192,
    alwaysOnTop: input?.alwaysOnTop !== false,
    clickThrough: input?.clickThrough === true,
    announce: input?.announce !== false,
    quiet: input?.quiet === true,
    autoHide: input?.autoHide !== false,
  };
}

export type SongPart = 'intro' | 'music' | 'interlude' | 'anticipate' | 'sing' | 'outro';
export type Bedtime = 'off' | 'armed' | 'drowsy' | 'closing';
export type Daylight = 'morning' | 'day' | 'night';

export interface PlayerCues {
  volume: number;
  scrub: number | null;
  part: SongPart;
  bedtime: Bedtime;
  daylight: Daylight;
  tint: number | null;
}

export const neutralCues: PlayerCues = {
  volume: .5, scrub: null, part: 'music', bedtime: 'off', daylight: 'day', tint: null,
};

export interface CompanionStatus extends PlayerCues {
  settings: XiaoyuSettings;
  locale: EffectiveLocale;
  playing: boolean;
  hidden: boolean;
}

export const commandEvent = 'xiaoyu://command';
export const statusEvent = 'xiaoyu://status';
export const announcementEvent = 'xiaoyu://announcement';
export const featherReadyEvent = 'xiaoyu://feather-ready';
export const flightTimingEvent = 'xiaoyu://flight-timing';
export interface FlightTiming { id: number; end: number }
export const flightEvent = 'xiaoyu://flight';
export interface Announcement { title: string; artist: string }
export interface Flight extends Announcement, FlightTiming {
  size: PetSize;
  start: number; trackStart: number; x: number; y: number; below: boolean;
}
export const reactionEvent = 'xiaoyu://reaction';
export type PetCommand = 'ready' | 'hide' | 'settings' | 'toggle' | 'previous' | 'next' |
  'quiet' | 'alwaysOnTop' | 'clickThrough' | { volumeDelta: number } | { size: PetSize };

export function daylightAt(hour: number): Daylight {
  return hour >= 22 || hour < 6 ? 'night' : hour < 10 ? 'morning' : 'day';
}

export function coverTint(cover: string | undefined, sampledCover: string, palette: CoverPalette) {
  if (!cover || cover !== sampledCover || palette.hasCoverColor === false) return null;
  const hex = palette.artworkColors?.[0] ?? palette.accentLight;
  return /^#[\da-f]{6}$/i.test(hex) ? Number.parseInt(hex.slice(1), 16) : null;
}

export function bedtimeAt(mode: SleepTimerMode, seconds: number, durationMs: number, ms: number): Bedtime {
  if (mode === 'off') return 'off';
  if (mode === 'track' && durationMs <= 0) return 'armed';
  const remaining = mode === 'track' ? (durationMs - ms) / 1000 : seconds;
  return remaining <= 10 ? 'closing' : remaining <= 60 ? 'drowsy' : 'armed';
}

export function isVocalLine(line: LyricLine) {
  const text = line.text.trim();
  return !!text && !/纯音乐|純音樂|^[[(【（]?\s*(?:instrumental|intro|outro|interlude|前奏|间奏|間奏|尾奏)\s*[\])】）]?$/i.test(text);
}

function nextLine(lines: LyricLine[], ms: number) {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].startMs <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function lineEnd(line: LyricLine, next?: LyricLine) {
  const end = line.endMs > line.startMs ? line.endMs : next?.startMs ?? line.startMs + 3600;
  return line.words?.length ? end : Math.min(end, line.startMs + 9500);
}

// The companion needs only the presence of vocals, never the actual lyrics.
export function vocalAt(lines: LyricLine[], range: SongClimaxRange | null, ms: number) {
  if (!range || ms < range.startMs || ms >= range.endMs) return false;
  const i = nextLine(lines, ms);
  const line = lines[i - 1];
  if (!line || !isVocalLine(line) || ms >= lineEnd(line, lines[i])) return false;
  return !line.words?.length || line.words.some(w => w.startMs <= ms && ms < w.startMs + w.durationMs + 200);
}

// Use the stage's prepared vocal cues. Only predict a breath if a sung phrase
// overlaps the start of the climax or follows it closely.
export function songPartAt(lines: LyricLine[], range: SongClimaxRange | null,
  position: number, duration: number, offset = 0): SongPart {
  const ms = position + offset;
  const remaining = duration > 0 ? duration - position : Infinity;
  if (!lines.length) {
    if (remaining <= Math.min(8500, duration * .12)) return 'outro';
    return position < Math.min(6500, (duration || Infinity) * .1) ? 'intro' : 'music';
  }
  if (vocalAt(lines, range, ms)) return 'sing';
  if (range && ms >= range.startMs - 1600 && ms < range.startMs + 2000) {
    const i = nextLine(lines, range.startMs);
    const prev = lines[i - 1];
    const word = prev?.words?.find(w => w.startMs + w.durationMs > range.startMs);
    const entry = prev && lineEnd(prev, lines[i]) > range.startMs
      ? Math.max(range.startMs, word?.startMs ?? range.startMs)
      : lines[i]?.startMs;
    if (entry < Math.min(range.endMs, range.startMs + 2000) && ms < entry && ms >= entry - 1600) {
      return 'anticipate';
    }
  }
  const i = nextLine(lines, ms);
  if (!i) return 'intro';
  const end = lineEnd(lines[i - 1], lines[i]);
  if (ms >= end) {
    // A partial transcript is not evidence of an interlude lasting the
    // entire remaining track. Look for another vocal cue on the far side.
    if (i === lines.length) return remaining <= 22_000 ? 'outro' : 'music';
    if (lines[i].startMs - end >= 4800) return 'interlude';
  }
  return 'music';
}
