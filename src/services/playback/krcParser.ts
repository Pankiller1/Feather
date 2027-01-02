import pako from 'pako';
import { Buffer } from 'buffer';
import type { LyricLine, LyricWord, ParsedLyrics, Song } from '@/types/music';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { nativeHttpRequest } from '@/native/echoHttp';
import { pluginRuntime } from '@/services/plugins/pluginRuntime';
import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import { isDirectAudioUri } from './urlResolver';
import { attachSecondaryTrack, mergeInterleaved } from './lyricAlignment';
import { needsTranslation, rankLyrics, supplementLyrics, type LyricCandidate } from './kugouLyricSelection';

// Standard KuGou KRC XOR decryption key (16 bytes)
const KRC_XOR_KEY = [64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105];

/**
 * Decode Base64-encoded encrypted KuGou KRC payload -> UTF-8 KRC text
 */
export function decodeKrcBase64(base64Content: string): string {
  const raw = Buffer.from(base64Content.trim(), 'base64');
  // KRC starts with 4-byte magic header "krc1"
  if (raw.length < 5) return raw.toString('utf8');
  const isMagic = raw[0] === 0x6b && raw[1] === 0x72 && raw[2] === 0x63 && raw[3] === 0x31;
  if (!isMagic) {
    // Already plain text / LRC encoded in base64
    return raw.toString('utf8');
  }
  const decrypted = new Uint8Array(raw.length - 4);
  for (let i = 0; i < decrypted.length; i += 1) {
    decrypted[i] = raw[i + 4] ^ KRC_XOR_KEY[i % KRC_XOR_KEY.length];
  }
  const inflated = pako.inflate(decrypted);
  return Buffer.from(inflated).toString('utf8').replace(/^\uFEFF/, '');
}

interface KrcLanguageTrack {
  type: number; // 0 = romanization/transliteration, 1 = translation
  lyricContent: string[][];
}

function parseKrcLanguageHeader(krcText: string): { translations: string[]; romanizations: string[] } {
  const m = /\[language:([A-Za-z0-9+/=]+)\]/i.exec(krcText);
  if (!m) return { translations: [], romanizations: [] };
  try {
    const jsonStr = Buffer.from(m[1], 'base64').toString('utf8');
    const parsed = JSON.parse(jsonStr) as { content?: KrcLanguageTrack[] };
    const tracks = Array.isArray(parsed?.content) ? parsed.content : [];
    const translations: string[] = [];
    const romanizations: string[] = [];
    for (const track of tracks) {
      if (!Array.isArray(track?.lyricContent)) continue;
      if (track.type === 1) {
        for (const row of track.lyricContent) {
          translations.push(Array.isArray(row) ? row.join('').trim() : String(row || '').trim());
        }
      } else if (track.type === 0) {
        for (const row of track.lyricContent) {
          romanizations.push(Array.isArray(row) ? row.join(' ').trim() : String(row || '').trim());
        }
      }
    }
    return { translations, romanizations };
  } catch {
    return { translations: [], romanizations: [] };
  }
}

/**
 * Parse decoded KRC text into word-by-word LyricLine[] with translations
 */
export function parseKrcText(krcText: string): ParsedLyrics {
  const cleaned = String(krcText || '').replace(/^\uFEFF/, '');
  const { translations, romanizations } = parseKrcLanguageHeader(cleaned);
  const rawLines = cleaned.split(/\r?\n/);

  const lineRe = /^\[(\d+),(\d+)\](.*)$/;
  const wordRe = /<(\d+),(\d+),\d+>([^<]*)/g;

  const lines: LyricLine[] = [];
  let lyricIdx = 0;

  for (const raw of rawLines) {
    const m = lineRe.exec(raw.trim());
    if (!m) continue;
    const lineStart = Number(m[1]);
    const lineDur = Number(m[2]);
    const body = m[3] || '';

    const words: LyricWord[] = [];
    let fullText = '';
    wordRe.lastIndex = 0;
    let wm: RegExpExecArray | null;
    while ((wm = wordRe.exec(body)) !== null) {
      const wOffset = Number(wm[1]);
      const wDur = Number(wm[2]);
      const wText = wm[3] || '';
      if (wText.length > 0) {
        words.push({
          startMs: lineStart + wOffset,
          durationMs: Math.max(40, wDur),
          text: wText,
        });
        fullText += wText;
      }
    }

    const trimmedText = (fullText || body.replace(/<[^>]+>/g, '')).trim();
    const translation = translations[lyricIdx] || undefined;
    const romanization = romanizations[lyricIdx] || undefined;
    lyricIdx += 1;

    if (!trimmedText) continue;
    lines.push({
      startMs: lineStart,
      endMs: lineStart + Math.max(200, lineDur),
      text: trimmedText,
      translation: translation && translation !== '//' ? translation : undefined,
      romanization: romanization && romanization !== '//' ? romanization : undefined,
      words: words.length > 0 ? words : undefined,
    });
  }

  lines.sort((a, b) => a.startMs - b.startMs);
  return {
    lines,
    hasWordTiming: lines.some((l) => Boolean(l.words && l.words.length > 0)),
    hasTranslation: lines.some((l) => Boolean(l.translation)),
    hasRomanization: lines.some((l) => Boolean(l.romanization)),
    source: 'kugou-krc',
  };
}

function parseLrcOffsetMs(text: string): { hasTag: boolean; offsetMs: number } {
  const m = /\[offset\s*:\s*([+-]?\d+)\]/i.exec(String(text || ''));
  if (!m) return { hasTag: false, offsetMs: 0 };
  const val = Number(m[1]);
  return {
    hasTag: true,
    offsetMs: Number.isFinite(val) ? Math.max(-30000, Math.min(30000, Math.round(val))) : 0,
  };
}

interface TimestampedTextEntry {
  startMs: number;
  text: string;
}

function parseTimestampedLrcEntries(text: string, fallbackOffsetMs = 0): TimestampedTextEntry[] {
  const timeRe = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  const parsedOffset = parseLrcOffsetMs(text);
  const offsetMs = parsedOffset.hasTag ? parsedOffset.offsetMs : fallbackOffsetMs;
  const out: TimestampedTextEntry[] = [];
  for (const raw of String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const matches = [...raw.matchAll(timeRe)];
    if (!matches.length) continue;
    const content = raw.replace(timeRe, '').trim();
    if (!content || content === '//') continue;
    for (const m of matches) {
      const min = Number(m[1]) || 0;
      const sec = Number(m[2]) || 0;
      const ms = Number(String(m[3] || '0').padEnd(3, '0').slice(0, 3)) || 0;
      // Standard LRC [offset:+ms] makes lyrics appear earlier (subtract offset); negative delays them.
      const startMs = Math.max(0, min * 60000 + sec * 1000 + ms - offsetMs);
      out.push({ startMs, text: content });
    }
  }
  out.sort((a, b) => a.startMs - b.startMs);
  return out;
}

type TrackInput = string | readonly string[];

function attachTracks(lines: LyricLine[], translations?: TrackInput, romanizations?: TrackInput, offset = 0) {
  function fill(field: 'translation' | 'romanization', input?: TrackInput) {
    if (!input) return;
    for (const raw of new Set(typeof input === 'string' ? [input] : input)) {
      if (raw) attachSecondaryTrack(lines, parseNeteaseSecondary(raw, offset), field);
    }
  }
  fill('translation', translations);
  fill('romanization', romanizations);
}

/**
 * Parse NetEase Cloud Music word-level YRC lyrics (`[lineStart,lineDur](wordStart,wordDur,0)text...`)
 * with companion tracks in priority order.
 */
export function parseNeteaseYrcText(
  yrcText: string,
  translationLrc?: TrackInput,
  romanizationLrc?: TrackInput,
): ParsedLyrics {
  const cleaned = String(yrcText || '').replace(/^\uFEFF/, '');
  const rawLines = cleaned.split(/\r?\n/);
  const lineRe = /^\[(\d+),(\d+)\](.*)$/;
  const wordRe = /\((\d+),(\d+),\d+\)/g;

  const lines: LyricLine[] = [];
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('{')) continue;
    const m = lineRe.exec(trimmed);
    if (!m) continue;
    const lineStart = Number(m[1]);
    const lineDur = Number(m[2]);
    if (!Number.isSafeInteger(lineStart + lineDur)) continue;
    const body = m[3] || '';
    // A literal opening parenthesis may be part of the lyric. Split only at
    // well-formed timing tags and decide the time base once for the whole line.
    const marks = [...body.matchAll(wordRe)];
    const relative = marks.length > 0 && Number(marks[0][1]) < lineStart - 200;
    const words: LyricWord[] = [];
    for (const [i, mark] of marks.entries()) {
      const text = body.slice(mark.index + mark[0].length, marks[i + 1]?.index);
      const startMs = Number(mark[1]) + (relative ? lineStart : 0);
      const durationMs = Math.max(40, Number(mark[2]));
      if (!text || !Number.isSafeInteger(startMs + durationMs)) continue;
      words.push({ startMs, durationMs, text });
    }

    const text = body.replace(wordRe, '').trim();
    if (!text || text === '//') continue;
    lines.push({
      startMs: lineStart,
      endMs: lineStart + Math.max(200, lineDur),
      text,
      words: words.length > 0 ? words : undefined,
    });
  }

  lines.sort((a, b) => a.startMs - b.startMs);
  attachTracks(lines, translationLrc, romanizationLrc);

  return {
    lines,
    hasWordTiming: lines.some((l) => Boolean(l.words && l.words.length > 0)),
    hasTranslation: lines.some((l) => Boolean(l.translation)),
    hasRomanization: lines.some((l) => Boolean(l.romanization)),
    source: 'netease',
  };
}

function parseNeteaseSecondary(raw: string, fallbackOffsetMs = 0): TimestampedTextEntry[] {
  // A YRC companion may itself contain word timing. Only its sentence and
  // onset are needed to align translation or romanization with the main text.
  return /^\s*\[\d+,\d+\]/m.test(raw)
    ? parseNeteaseYrcText(raw).lines
    : parseTimestampedLrcEntries(raw, fallbackOffsetMs);
}

/**
 * Parse standard LRC (supporting `[offset:±ms]`, interleaved bilingual translation,
 * and timestamp alignment for separate translation/romanization tracks).
 */
export function parseLrcText(
  lrcText: string,
  translationLrc?: TrackInput,
  source: ParsedLyrics['source'] = 'kugou-lrc',
  romanizationLrc?: TrackInput,
): ParsedLyrics {
  const mainOffset = parseLrcOffsetMs(lrcText).offsetMs;
  const mainEntries = parseTimestampedLrcEntries(lrcText);
  const grouped = new Map<number, string[]>();
  for (const item of mainEntries) {
    const bucket = grouped.get(item.startMs) ?? [];
    if (!bucket.includes(item.text)) bucket.push(item.text);
    grouped.set(item.startMs, bucket);
  }

  const sortedTimes = Array.from(grouped.keys()).sort((a, b) => a - b);
  const rows: LyricLine[] = sortedTimes.map((startMs, idx) => {
    const texts = grouped.get(startMs)!;
    const nextStart = sortedTimes[idx + 1] ?? startMs + 4000;
    return {
      startMs,
      endMs: Math.max(startMs + 300, nextStart),
      text: texts[0],
      translation: texts.length > 1 ? texts[1] : undefined,
    };
  });

  const lines = mergeInterleaved(rows);
  attachTracks(lines, translationLrc, romanizationLrc, mainOffset);

  return {
    lines,
    hasWordTiming: false,
    hasTranslation: lines.some((l) => Boolean(l.translation)),
    hasRomanization: lines.some((l) => Boolean(l.romanization)),
    source,
  };
}

export async function fetchNeteaseLyricsById(ncmId: string): Promise<ParsedLyrics | null> {
  const revision = getScopeRevision();
  const cleanId = String(ncmId || '').trim();
  if (!/^\d+$/.test(cleanId)) return null;
  const headers = {
    Referer: 'https://music.163.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
  };
  const endpoints = [
    `https://music.163.com/api/song/lyric/new?id=${cleanId}&cp=false&tv=0&lv=0&rv=0&kv=0&yv=0&ytv=0&yrv=0`,
    `https://music.163.com/api/song/lyric?id=${cleanId}&lv=1&tv=1&rv=1&yv=1`,
  ];

  for (const url of endpoints) {
    if (revision !== getScopeRevision()) return null;
    try {
      const lrcRes = await nativeHttpRequest({
        method: 'GET',
        url,
        headers,
        readTimeoutMs: 6500,
      });
      const parsedLrc = JSON.parse(lrcRes.body);
      const { parseNeteaseLyrics } = await import('@/services/netease/lyrics');
      const parsed = parseNeteaseLyrics(parsedLrc);
      if (parsed.lines.length) return parsed;
    } catch {
      // try next endpoint
    }
  }
  return null;
}

async function fetchNeteaseFallbackLyrics(song: Song): Promise<ParsedLyrics | null> {
  const revision = getScopeRevision();
  try {
    const rawId = String(song.id || '').trim();
    if (rawId.startsWith('ncm_') && /^\d+$/.test(rawId.slice(4))) {
      const direct = await fetchNeteaseLyricsById(rawId.slice(4));
      if (revision !== getScopeRevision()) return null;
      if (direct) return direct;
    }

    const kw = encodeURIComponent(`${song.title} ${song.artist}`.trim());
    const searchRes = await nativeHttpRequest({
      method: 'GET',
      url: `https://music.163.com/api/search/get/web?s=${kw}&type=1&offset=0&limit=6`,
      headers: { Referer: 'https://music.163.com/', 'User-Agent': 'Mozilla/5.0' },
      readTimeoutMs: 6000,
    });
    const parsedSearch = JSON.parse(searchRes.body);
    const songs = Array.isArray(parsedSearch?.result?.songs) ? parsedSearch.result.songs : [];
    if (!songs.length) return null;

    // Pick the candidate whose duration matches the playing audio track most closely (prevents Studio vs Live desync!)
    const targetDurMs = Math.max(0, Math.round((song.duration || 0) * 1000));
    let bestSong = songs[0];
    if (targetDurMs > 0) {
      let bestDiff = Number.POSITIVE_INFINITY;
      for (const cand of songs) {
        const candDur = Number(cand?.duration || cand?.dt || 0);
        const diff = candDur > 0 ? Math.abs(candDur - targetDurMs) : 60000;
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSong = cand;
        }
      }
    }
    const id = bestSong?.id;
    if (!id || revision !== getScopeRevision()) return null;
    return await fetchNeteaseLyricsById(String(id));
  } catch {
    return null;
  }
}

export async function downloadKugouLyrics(row: LyricCandidate): Promise<ParsedLyrics | null> {
  try {
    const response = await kugouApi.downloadLyric(String(row.id), String(row.accesskey), 'krc');
    if (!response.body?.content) return null;
    const decoded = decodeKrcBase64(String(response.body.content));
    const parsed = decoded.includes('<') && /\[\d+,\d+\]/.test(decoded)
      ? parseKrcText(decoded) : parseLrcText(decoded, undefined, 'kugou-lrc');
    return parsed.lines.length ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchKugouLyrics(song: Song): Promise<ParsedLyrics | null> {
  const revision = getScopeRevision();
  const keyword = `${song.artist} - ${song.title}`.trim();
  const duration = Math.round(song.duration * 1000);
  const attempted = new Set<string>();
  let base: ParsedLyrics | null = null;
  // At most one search per mode and three distinct downloads in total.
  for (const manual of [false, true]) {
    if (revision !== getScopeRevision()) return null;
    if (manual && (!song.artist || !song.title || !duration || song.localFilePath || attempted.size >= 3)) break;
    let candidates: LyricCandidate[];
    try {
      if (manual) {
        // Automatic hash lookup can return a single untranslated edition.
        const params = new URLSearchParams({ keyword, ver: '1', man: 'yes', client: 'pc', duration: String(duration) });
        const result = await nativeHttpRequest({
          method: 'GET', url: `https://lyrics.kugou.com/search?${params}`, callTimeoutMs: 4000,
        });
        candidates = rankLyrics(JSON.parse(result.body)?.candidates, song, true);
      } else {
        const result = await kugouApi.searchLyric(keyword, song.hash, duration);
        candidates = rankLyrics(result.body?.candidates, song, false);
      }
    } catch {
      continue;
    }
    for (const row of candidates) {
      if (revision !== getScopeRevision()) return null;
      if (attempted.size >= 3) break;
      if (attempted.has(String(row.id)) || (base && ![4, 2].includes(Number(row.content_format)))) continue;
      attempted.add(String(row.id));
      const parsed = await downloadKugouLyrics(row);
      if (revision !== getScopeRevision()) return null;
      if (!parsed) continue;
      if (!base) base = parsed;
      else if (parsed.hasTranslation) base = supplementLyrics(base, parsed);
      if (!needsTranslation(base)) return base;
    }
  }
  return base;
}

async function fetchLrclibFallbackLyrics(song: Song): Promise<ParsedLyrics | null> {
  try {
    const url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(song.title)}&artist_name=${encodeURIComponent(song.artist)}`;
    const res = await nativeHttpRequest({
      method: 'GET',
      url,
      headers: { 'User-Agent': 'EchoMusicMobile/1.0' },
      readTimeoutMs: 6000,
    });
    if (res.status !== 200) return null;
    const data = JSON.parse(res.body);
    const synced = String(data?.syncedLyrics || '').trim();
    if (!synced) return null;
    const parsed = parseLrcText(synced, undefined, 'lrclib');
    return parsed.lines.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

const lyricsCache = new Map<string, ParsedLyrics>();
let lyricsRevision = -1;

export function clearLyricsCache(): void {
  lyricsCache.clear();
}

export interface FetchLyricsOptions {
  resolvedSourcePlatform?: string;
  resolvedExternalId?: string;
  sourceTag?: string;
}

export async function fetchLyricsForSong(song: Song, options?: FetchLyricsOptions): Promise<ParsedLyrics> {
  const empty: ParsedLyrics = { lines: [], hasWordTiming: false, hasTranslation: false, source: 'none' };
  const revision = getScopeRevision();
  if (revision !== lyricsRevision) {
    clearLyricsCache();
    lyricsRevision = revision;
  }
  if (song.platform === 'netease') {
    if (canUseKugou() || song.localFilePath || isDirectAudioUri(song.resolvedUrl)) return empty;
    // Official NetEase tracks only use their exact catalog ID. Never send
    // private track metadata to KuGou, third-party lookups or plugin filters.
    const key = `netease:${song.id}`;
    const cached = lyricsCache.get(key);
    if (cached) return cached;
    try {
      const { fetchNeteaseLyrics } = await import('@/services/netease/lyrics');
      if (revision !== getScopeRevision()) return empty;
      const parsed = await fetchNeteaseLyrics(song);
      if (revision !== getScopeRevision()) return empty;
      if (parsed.lines.length) lyricsCache.set(key, parsed);
      return parsed;
    } catch {
      return empty;
    }
  }
  if (!canUseKugou()) return empty;
  const rawId = String(song.id || '').trim();
  const explicitNcmId =
    options?.resolvedSourcePlatform === 'netease' && options?.resolvedExternalId && /^\d+$/.test(options.resolvedExternalId)
      ? options.resolvedExternalId
      : rawId.startsWith('ncm_') && /^\d+$/.test(rawId.slice(4))
        ? rawId.slice(4)
        : '';

  const preferNetease = Boolean(
    explicitNcmId ||
      options?.resolvedSourcePlatform === 'netease' ||
      song.sourcePluginId === 'melune-netease-cloud' ||
      /网易云|netease|ncm/i.test(String(options?.sourceTag || song.sourceTag || '')),
  );

  const scopePrefix = preferNetease ? `ncm:${explicitNcmId || 'search'}` : 'default';
  const cacheKey = `${scopePrefix}:${song.hash || song.id || `${song.artist}:${song.title}`}`;
  let result = lyricsCache.get(cacheKey);
  if (!result) {
    // Keep the original KuGou / extension source order, but never start a
    // follow-up lookup or cache a reply after switching platforms or accounts.
    const loadNetease = explicitNcmId ? () => fetchNeteaseLyricsById(explicitNcmId) : fetchNeteaseFallbackLyrics;
    const lookups = preferNetease
      ? [loadNetease, fetchKugouLyrics, fetchLrclibFallbackLyrics]
      : [fetchKugouLyrics, loadNetease, fetchLrclibFallbackLyrics];
    for (const lookup of lookups) {
      const fetched = await lookup(song);
      if (revision !== getScopeRevision()) return empty;
      if (fetched) {
        result = fetched;
        lyricsCache.set(cacheKey, fetched);
        break;
      }
    }
  }
  if (!result) return empty;
  const filtered = await pluginRuntime.applyLyricFilters(result, song);
  return revision === getScopeRevision() ? filtered : empty;
}
