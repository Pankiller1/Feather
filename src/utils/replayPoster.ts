import type { SongPlayStat } from '@/stores/stats';

/** A local, offline-safe print. Draw only public-facing text and the listening curve. */
export function renderReplayPoster(period: string, summary: string, ranking: SongPlayStat[], activity: number[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const paper = '#fff3df';
  const ink = '#2e171c';
  const accent = '#c8273c';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 1080, 655);

  function text(value: string, x: number, y: number, size: number, width: number, weight = 600) {
    ctx!.font = weight + ' ' + size + 'px -apple-system, Helvetica Neue, PingFang SC, sans-serif';
    const chars = Array.from(value);
    while (chars.length && ctx!.measureText(chars.join('')).width > width - size) chars.pop();
    ctx!.fillText(chars.join('') + (chars.length < Array.from(value).length ? '…' : ''), x, y);
  }
  ctx.fillStyle = paper;
  text('Feather', 72, 103, 48, 410, 800);
  text('R E P L A Y', 790, 98, 32, 260);
  ctx.fillRect(72, 142, 936, 2);
  text(period, 68, 313, 112, 960, 800);
  text(summary, 74, 390, 38, 960);
  const max = Math.max(...activity, 1);
  ctx.strokeStyle = paper;
  ctx.lineWidth = 3;
  for (let i = 0; i < 13; i++) {
    ctx.beginPath();
    for (let j = 0; j < activity.length; j++) {
      const x = 72 + j / Math.max(activity.length - 1, 1) * 936;
      const y = 530 + 7 * i - 95 * Math.sqrt(activity[j] / max);
      if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  text('ON  REPEAT', 72, 752, 28, 420, 800);
  ranking.slice(0, 5).forEach((song, index) => {
    const y = 830 + index * 103;
    ctx.fillStyle = accent;
    text('0' + (index + 1), 72, y, 39, 122);
    ctx.fillStyle = ink;
    text(song.title, 164, y, 42, 690, 700);
    text(song.artist, 166, y + 39, 27, 690, 450);
    ctx.textAlign = 'right';
    text(song.count + '×', 1008, y, 36, 195);
    ctx.textAlign = 'left';
  });
  return canvas.toDataURL('image/png');
}
