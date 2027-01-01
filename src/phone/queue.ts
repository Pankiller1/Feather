import type { Song } from '@/types/music';

export const ROW_HEIGHT = 66;

export function queueWindow(length: number, top: number, height: number) {
  const first = Math.min(Math.floor(Math.max(0, top) / ROW_HEIGHT), Math.max(0, length - 1));
  const start = Math.max(0, first - 5);
  const end = Math.min(length, first + Math.ceil(height / ROW_HEIGHT) + 6);
  return Array.from({ length: end - start }, (_, i) => i + start);
}

export function queueMatches(order: number[], songs: Song[], term: string) {
  const parts = term.trim().toLowerCase().split(/\s+/);
  return term.trim() ? order.filter(i => {
    const s = songs[i];
    const text = [s.title, s.artist, s.album].join(' ').toLowerCase();
    return parts.every(word => text.includes(word));
  }) : order;
}

export function timeLeft(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
}
