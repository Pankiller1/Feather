import { compareArtistNames } from './artistSort';

// Keep version labels and track numbers. Only fold case, width and outer decoration.
function titleKey(title: string): string {
  const text = (title || '').trim().normalize('NFKC').toLowerCase();
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || text;
}

/** Match the artist index: A–Z, Latin then pinyin per letter, numeric titles after Z. */
export function compareSongTitles(a: string, b: string): number {
  return compareArtistNames(titleKey(a), titleKey(b));
}
