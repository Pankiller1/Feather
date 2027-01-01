import type { CoverPalette, LyricLine, LyricWord, Song } from '@/types/music';
import { hexToRgb, hslToHex, rgbToHsl } from '@/services/playback/coverPalette';
import { stageCredit } from './stageCues';
import { prepareSoloWords } from './soloLyrics';

export type Side = 'left' | 'right' | 'both';
export type DialogueRoles = Record<string, Side>;
export interface DialogueLine extends LyricLine {
  roleKey: string;
  side: Side;
  index: number;
  grouped: boolean;
  typingAt: number;
}

const fallback = { left: '#ffffff', right: '#95ec69', ink: '#141815' };

export function dialoguePalette(palette: CoverPalette) {
  if (palette.hasCoverColor === false) return fallback;
  const colors = (palette.artworkColors ?? [palette.accentDark, ...palette.fluidColors])
    .filter(hex => /^#[a-f\d]{6}$/i.test(hex))
    .map(hex => rgbToHsl(hexToRgb(hex)))
    .filter(c => c.s >= .14);
  const primary = colors[0];
  if (!primary) return fallback;
  const secondary = colors.find(c => Math.abs((c.h - primary.h + 540) % 360 - 180) >= 36);
  if (!secondary) return fallback;
  // Keep both ends of the shared bubble light enough for the same dark ink.
  return {
    left: hslToHex({ h: secondary.h, s: .37, l: .91 }),
    right: hslToHex({ h: primary.h, s: Math.min(.95, primary.s + .27), l: .79 }),
    ink: hslToHex({ h: secondary.h, s: .4, l: .12 }),
  };
}

const rolePrefix = /^(?:[【\[（(]([^】\]）)]{1,48})[】\]）)]\s*[:：]?|([^:：]{1,48})[:：])\s*/u;
const instrumental = /^(?:(?:纯音乐|純音樂)(?:[，,、\s]*[请請]欣[赏賞])?|此歌曲为没有填词的纯音乐|instrumental)[。.!！]?$/i;
const artistSeparator = /\s*[/、,&，＆]\s*/;

function readRole(text: string, names: string[]) {
  const match = text.match(rolePrefix);
  if (!match) return;
  const name = (match[1] ?? match[2]).trim().toLowerCase();
  const artist = names.indexOf(name);
  const singers = name.split(artistSeparator);
  let side: Side;
  if (/^(合|合唱|齐唱|齊唱|男女合唱|both|all|duet)$/.test(name)) side = 'both';
  else if (/^(男|男声|男聲|male|男生)$/.test(name)) side = 'left';
  else if (/^(女|女声|女聲|female|女生)$/.test(name)) side = 'right';
  else if (artist >= 0) side = artist % 2 ? 'right' : 'left';
  else if (singers.length > 1 && singers.every(s => names.includes(s) || s === '男' || s === '女')) side = 'both';
  else return;
  return { side, prefix: match[0] };
}

// Some providers time the role label, others start timing at the first sung word.
function withoutPrefix(words: LyricWord[] | undefined, prefix: string) {
  if (!prefix || !words?.length) return words;
  const compact = prefix.replace(/\s/g, '');
  if (!words.map(w => w.text).join('').replace(/\s/g, '').startsWith(compact)) return words;
  let remaining = compact.length;
  return words.flatMap(word => {
    if (!remaining) return word;
    const text = word.text.replace(/\s/g, '');
    const rest = text.slice(remaining);
    remaining -= text.length - rest.length;
    return rest ? { ...word, text: rest } : [];
  });
}

// Match the sung text and source timestamp, independent of display offsets or inserted credits.
function lineKey(startMs: number, text: string) {
  let hash = 2166136261;
  const compact = text.normalize().replace(/\s+/g, '');
  for (let i = 0; i < compact.length; i++) hash = Math.imul(hash ^ compact.charCodeAt(i), 16777619);
  return Math.round(startMs) + ':' + (hash >>> 0).toString(16).padStart(8, '0');
}

function isGrouped(prev: DialogueLine | undefined, side: Side, startMs: number) {
  return !!prev && side !== 'both' && side === prev.side && startMs - prev.startMs < 4500;
}

export function prepareDialogue(lines: readonly LyricLine[], song?: Pick<Song, 'title' | 'artist' | 'artists'> | null) {
  const credits = song?.artists?.length ? song.artists.map(a => a.name) : song?.artist.split(artistSeparator) ?? [];
  const names = credits.map(name => name.trim().toLowerCase()).filter(Boolean);
  const headers = song ? [song.artist + ' - ' + song.title, song.title + ' - ' + song.artist] : [];
  const result: DialogueLine[] = [];
  const occurrences = new Map<string, number>();
  let section: Side | undefined;
  let turn: Side = 'left';
  let run = 0;
  for (const line of [...lines].sort((a, b) => a.startMs - b.startMs)) {
    const raw = line.text.trim();
    if (!Number.isFinite(line.startMs) || !raw || raw === '//' || stageCredit.test(raw) ||
        (!result.length && headers.includes(raw)) || instrumental.test(raw)) continue;
    const role = readRole(raw, names);
    const text = raw.slice(role?.prefix.length ?? 0).trim();
    if (!text) {
      section = role?.side;
      continue;
    }
    if (role) section = undefined;
    const prev = result.at(-1);
    const gap = prev ? line.startMs - prev.startMs : line.startMs;
    const unfinished = prev && (/[，,、…]$/.test(prev.text) || (prev.text.length <= 4 && !/[？！?!。]$/.test(prev.text)));
    const linked = prev && prev.side !== 'both' && run < 3 && gap > 0 &&
      (gap < 1350 || (gap < 2650 && unfinished));
    const side: Side = role?.side ?? section ?? (linked ? prev.side : turn);
    const grouped = isGrouped(prev, side, line.startMs);
    const key = lineKey(line.startMs, text);
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    run = grouped ? run + 1 : 1;
    if (side !== 'both') turn = side === 'left' ? 'right' : 'left';
    result.push({
      ...line, text, side, grouped, index: result.length,
      roleKey: occurrence ? key + ':' + occurrence : key,
      words: withoutPrefix(line.words, role?.prefix ?? ''),
      typingAt: gap >= (prev ? 1650 : 750) ? line.startMs - 750 : Infinity,
    });
  }
  return result;
}

export function applyDialogueRoles(lines: DialogueLine[], roles: DialogueRoles) {
  if (!Object.keys(roles).length) return lines;
  const result: DialogueLine[] = [];
  for (const line of lines) {
    const side = roles[line.roleKey] ?? line.side;
    result.push({ ...line, side, grouped: isGrouped(result.at(-1), side, line.startMs) });
  }
  return result;
}

export function assignDialogueRoles(roles: DialogueRoles, lines: DialogueLine[], side: Side | 'auto' | 'swap') {
  const next = { ...roles };
  for (const line of lines) {
    if (side === 'auto') delete next[line.roleKey];
    else if (side === 'swap') {
      if (line.side !== 'both') next[line.roleKey] = line.side === 'left' ? 'right' : 'left';
    } else next[line.roleKey] = side;
  }
  return next;
}

export function dialogueWords(line: DialogueLine) {
  const last = line.words?.at(-1);
  if (!last) return [];
  return prepareSoloWords({
    ...line, durationMs: Math.max(line.endMs || 0, last.startMs + last.durationMs) - line.startMs,
  });
}
