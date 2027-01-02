import type { EffectiveLocale } from '@/i18n';
import type { ParsedLyrics, Song } from '@/types/music';
import { getTrackKey } from '@/services/playback/trackUtils';
import { stageCredit } from '@/utils/stageCues';

export type Translations = Record<number, string>;
export interface TranslationRow { id: number; text: string }

export const translationTask = [
  'Translate each supplied lyric into the requested language, preserving meaning, tone and imagery.',
  'Keep each translation concise and on one line. Do not combine lines, quote the original or add commentary.',
  'Return {"lines":[{"id":0,"translation":"..."}]} with every supplied integer id exactly once.',
].join(' ');

export function translationKey(song: Song, locale: EffectiveLocale, lyrics: ParsedLyrics) {
  // Invalidate index-based translations if the source or phrase boundaries change.
  let version = 2166136261;
  for (const line of lyrics.lines) {
    const value = `${line.startMs}:${line.text}\n`;
    for (let i = 0; i < value.length; i++) version = Math.imul(version ^ value.charCodeAt(i), 16777619);
  }
  return `${locale}:${getTrackKey(song)}:${version >>> 0}`;
}

export function translationRows(lyrics: ParsedLyrics, locale: EffectiveLocale) {
  const rows: TranslationRow[] = [];
  lyrics.lines.forEach((line, id) => {
    const text = line.text.trim();
    if (line.translation || !/\p{L}/u.test(text) || stageCredit.test(text)) return;
    if (locale !== 'en' && !/[^\p{Script=Han}\p{P}\p{N}\p{S}\s]/u.test(text)) return;
    rows.push({ id, text });
  });
  return rows;
}

export function parseTranslations(output: Record<string, unknown>, rows: TranslationRow[]): Translations {
  const pending = new Set(rows.map(row => row.id));
  const result: Translations = {};
  if (!Array.isArray(output.lines)) throw new Error('format');
  for (const item of output.lines) {
    if (!pending.delete(item?.id) || typeof item.translation !== 'string') throw new Error('format');
    const text = item.translation.trim();
    if (!text || text.length > 1000 || /[\r\n]/.test(text)) throw new Error('format');
    result[item.id] = text;
  }
  if (pending.size) throw new Error('format');
  return result;
}

export function withTranslations(lyrics: ParsedLyrics, translations?: Translations): ParsedLyrics {
  let changed = false;
  const lines = lyrics.lines.map((line, i) => {
    if (line.translation && !line.aiTranslated) return line;
    const translation = translations?.[i];
    if (line.translation === translation) return line;
    changed = true;
    return { ...line, translation, aiTranslated: !!translation };
  });
  return changed ? { ...lyrics, lines, hasTranslation: lines.some(l => !!l.translation) } : lyrics;
}
