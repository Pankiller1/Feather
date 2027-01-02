import type { CoverPalette, LyricLine, LyricWord, Song } from '@/types/music';
import { hexToRgb, hslToHex, rgbToHsl } from '@/services/playback/coverPalette';
import { stageCredit } from './stageCues';
import { prepareSoloWords } from './soloLyrics';

export type Side = 'left' | 'right' | 'both';
export type DialogueRoles = Record<string, Side>;
export interface DialogueLine extends LyricLine {
  tagged: boolean;
  turns?: { word: number; side: Side; prefix?: string }[];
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

const rolePrefix = /^(?:[【\[（(]([^】\]）)]{1,48})[】\]）)]\s*[:：∶]?|([^:：∶]{1,48})[:：∶])\s*/u;
const instrumental = /^(?:(?:纯音乐|純音樂)(?:[，,、\s]*[请請]欣[赏賞])?|此歌曲为没有填词的纯音乐|instrumental)[。.!！]?$/i;
const artistSeparator = /\s*[/、,&，＆]\s*/;
const productionCredit = /^(?:(?:配唱制作人|制作协力|吉他|贝斯|鼓|弦乐(?:指挥|录音助理|翻译|线上录音)?|(?:首席|第一|第二)?小提琴手?|[中大]提琴|录音[室师]|混音[室师]|OP|SP)\s*[:：]|[A-Z]{2}[A-Z0-9]{3}\d{7}$)/i;

type Credits = Pick<Song, 'title' | 'artist' | 'artists'>;
export function dialogueArtists(song?: Credits | null) {
  return (song?.artists?.length ? song.artists.map(a => a.name) : song?.artist.split(artistSeparator) ?? [])
    .map(name => name.trim()).filter(Boolean);
}

// Only infer aliases within this recording. A surname shared by both singers
// is ambiguous, and isolated punctuation in a lyric isn't a speaker label.
function aliasesFor(lines: readonly LyricLine[], names: string[]) {
  const aliases = new Map<string, Side>();
  if (names.length !== 2) return aliases;
  const counts = new Map<string, number>();
  const standalone = new Set<string>();
  for (const line of lines) {
    const m = line.text.trim().match(rolePrefix);
    if (!m) continue;
    const label = (m[1] ?? m[2]).trim().toLowerCase();
    if (!/^(?:[a-z][a-z.]{0,15}|\p{Script=Han}{1,3})$/u.test(label) ||
        /^(?:合|合唱|男|女|both|all|duet|男声|女声|male|female|verse|chorus|bridge|rap|oh|yeah|我说|你说)$/.test(label)) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
    if (m[0] === line.text.trim()) standalone.add(label);
  }
  const repeated = [...counts.keys()].filter(k => counts.get(k)! >= 2);
  for (const label of counts.keys()) {
    const matches = names.map(name => {
      const han = name.match(/\p{Script=Han}+/u)?.[0];
      const latin = name.match(/[a-z.]+/g)?.map(s => s.replace(/\./g, ''));
      return name === label || han === label || han?.[0] === label ||
        latin?.includes(label.replace(/\./g, '')) ||
        (han === '周杰伦' && label === 'jay') || (han === '张惠妹' && /^ame[il]$/.test(label)) ||
        (han === '林俊杰' && label === 'jj');
    });
    if (!!matches[0] !== !!matches[1]) aliases.set(label, matches[0] ? 'left' : 'right');
  }
  // Repeated short handles can identify two voices even when
  // the catalog contains no English names. Keep their order stable.
  if (repeated.length === 2 && repeated.every(k => /^[a-z.]+$/.test(k) || standalone.has(k))) {
    const [a, b] = repeated;
    const first = aliases.get(a) ?? (aliases.get(b) === 'left' ? 'right' : 'left');
    aliases.set(a, first);
    if (!aliases.has(b)) aliases.set(b, first === 'left' ? 'right' : 'left');
  }
  return aliases;
}

function readRole(text: string, names: string[], aliases?: Map<string, Side>) {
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
  else if (aliases?.has(name)) side = aliases.get(name)!;
  else if (singers.length > 1 && singers.every(s => names.includes(s) || aliases?.has(s) || s === '男' || s === '女')) side = 'both';
  else return;
  return { side, prefix: match[0] };
}

// Some providers time the role label, others start timing at the first sung word.
export function withoutPrefix(words: LyricWord[] | undefined, prefix: string) {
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

// Some KRC rows contain both speakers. Only split a second label when it
// starts at a timed word, leaving punctuation in the sung text untouched.
function inlineTurns(words: LyricWord[] | undefined, text: string, side: Side, names: string[], aliases: Map<string, Side>) {
  if (!words || !/[:：∶]/.test(text)) return;
  const turns: NonNullable<DialogueLine['turns']> = [{ word: 0, side }];
  let offset = 0;
  const raw = words.map(w => w.text).join('');
  if (raw.trim() !== text) return;
  for (let i = 1; i < words.length; i++) {
    offset += words[i-1].text.length;
    const rest = raw.slice(offset);
    const role = readRole(rest, names, aliases);
    if (!role || !/[:：∶]/.test(role.prefix) || !rest.slice(role.prefix.length).trim() ||
        words[i].startMs <= words[i-1].startMs || role.side === turns.at(-1)?.side) continue;
    turns.push({ word: i, side: role.side, prefix: role.prefix });
  }
  if (turns.length > 1 && turns.every(({ word, prefix }, i) =>
    words.slice(word, turns[i+1]?.word).map(w => w.text).join('').slice(prefix?.length ?? 0).trim())) return turns;
}

// Match the sung text and source timestamp, independent of display offsets or inserted credits.
export function lineKey(startMs: number, text: string) {
  let hash = 2166136261;
  const compact = text.normalize().replace(/\s+/g, '');
  for (let i = 0; i < compact.length; i++) hash = Math.imul(hash ^ compact.charCodeAt(i), 16777619);
  return Math.round(startMs) + ':' + (hash >>> 0).toString(16).padStart(8, '0');
}

function isGrouped(prev: DialogueLine | undefined, side: Side, startMs: number) {
  return !!prev && side !== 'both' && side === prev.side && startMs - prev.startMs < 4500;
}

export function prepareDialogue(lines: readonly LyricLine[], song?: Credits | null) {
  const names = dialogueArtists(song).map(name => name.toLowerCase());
  const aliases = aliasesFor(lines, names);
  const labels = new Set(lines.map(l => readRole(l.text.trim(), names, aliases)?.side));
  const duet = labels.has('left') && labels.has('right');
  const headers = song ? [song.artist + ' - ' + song.title, song.title + ' - ' + song.artist] : [];
  const result: DialogueLine[] = [];
  const occurrences = new Map<string, number>();
  let section: Side | undefined;
  let turn: Side = 'left';
  let run = 0;
  for (const line of [...lines].sort((a, b) => a.startMs - b.startMs)) {
    const raw = line.text.trim();
    if (!Number.isFinite(line.startMs) || !raw || raw === '//' || stageCredit.test(raw) || productionCredit.test(raw) ||
        (!result.length && headers.includes(raw)) || instrumental.test(raw)) continue;
    if (!result.length && song && raw.split(/\s+-\s+/).includes(song.title) && names.some(n => raw.toLowerCase().includes(n))) continue;
    const role = readRole(raw, names, aliases);
    const text = raw.slice(role?.prefix.length ?? 0).trim();
    if (!text) {
      section = role?.side;
      continue;
    }
    if (role) section = duet ? role.side : undefined;
    const prev = result.at(-1);
    const gap = prev ? line.startMs - prev.startMs : line.startMs;
    const unfinished = prev && (/[，,、…]$/.test(prev.text) || (prev.text.length <= 4 && !/[？！?!。]$/.test(prev.text)));
    const linked = prev && prev.side !== 'both' && run < 3 && gap > 0 &&
      (gap < 1350 || (gap < 2650 && unfinished));
    const side: Side = role?.side ?? section ?? (linked ? prev.side : turn);
    const grouped = isGrouped(prev, side, line.startMs);
    // Preserve the old manual key for previously unrecognised prefixes.
    const key = lineKey(line.startMs, role && (!readRole(raw, names) || role.prefix.includes('∶')) ? raw : text);
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    run = grouped ? run + 1 : 1;
    if (side !== 'both') turn = side === 'left' ? 'right' : 'left';
    const words = withoutPrefix(line.words, role?.prefix ?? '');
    const turns = role || section ? inlineTurns(words, text, side, names, aliases) : undefined;
    if (turns) section = turns.at(-1)!.side;
    result.push({
      ...line, text, side, tagged: !!role || !!section, grouped, index: result.length,
      roleKey: occurrence ? key + ':' + occurrence : key,
      words, turns,
      typingAt: gap >= (prev ? 1650 : 750) ? line.startMs - 750 : Infinity,
    });
  }
  return result;
}

export function applyDialogueRoles(lines: DialogueLine[], roles: DialogueRoles) {
  const result: DialogueLine[] = [];
  for (const line of lines) {
    const side = roles[line.roleKey] ?? line.side;
    result.push({ ...line, side, index: result.length, grouped: isGrouped(result.at(-1), side, line.startMs) });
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
