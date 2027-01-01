import type { SongPlayStat } from '@/stores/stats';

/** A local, offline-safe print. Draw only public-facing text and the listening curve. */
export function renderReplayPoster(period: string, summary: string, ranking: SongPlayStat[], activity: number[],
  theme: { art: HTMLImageElement; bg: string; ink: string; paper: string; accent: string }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const { paper, ink, accent, bg, art } = theme;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 655);

  function text(value: string, x: number, y: number, size: number, width: number, weight = 600) {
    ctx!.font = weight + ' ' + size + 'px -apple-system, Helvetica Neue, PingFang SC, sans-serif';
    const chars = Array.from(value);
    while (chars.length && ctx!.measureText(chars.join('')).width > width - size) chars.pop();
    ctx!.fillText(chars.join('') + (chars.length < Array.from(value).length ? '…' : ''), x, y);
  }
  ctx.drawImage(art, 0, 0, 369, 656);
  ctx.fillStyle = ink;
  text('E C H O    /    F E A T H E R', 439, 104, 25, 610, 700);
  text(period, 433, 293, 62, 630, 800);
  text(summary, 439, 375, 30, 610);
  const max = Math.max(...activity, 1);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  for (let i = 0; i < 13; i++) {
    ctx.beginPath();
    for (let j = 0; j < activity.length; j++) {
      const x = 439 + j / Math.max(activity.length - 1, 1) * 566;
      const y = 530 + 7 * i - 95 * Math.sqrt(activity[j] / max);
      if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = accent;
  text(ranking.length ? 'ON  REPEAT' : 'LISTENING   TIME', 72, 752, 28, 520, 800);
  if (!ranking.length) text(summary,72,943,54,950);
  ranking.slice(0, 5).forEach((song, index) => {
    const y = 830 + index * 103;
    ctx.fillStyle = accent;
    text('0' + (index + 1), 72, y, 39, 122);
    ctx.fillStyle = '#241f21';
    text(song.title, 164, y, 42, 690, 700);
    text(song.artist, 166, y + 39, 27, 690, 450);
    ctx.textAlign = 'right';
    text(song.count + '×', 1008, y, 36, 195);
    ctx.textAlign = 'left';
  });
  return canvas.toDataURL('image/png');
}
