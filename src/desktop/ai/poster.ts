import { isDesktopRuntime } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import type { Reading } from './reading';

export async function saveIssue(issue: Reading) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const paper = '#fff5da';
  const ink = '#922432';
  const gradient = ctx.createLinearGradient(0, 0, 1080, 940);
  gradient.addColorStop(0, ink);
  gradient.addColorStop(1, '#d14b2d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.strokeStyle = '#ffe2a633';
  ctx.lineWidth = 3;
  for (let r = 40; r < 900; r += 23) {
    ctx.beginPath();
    ctx.arc(970, 880, r, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.fillStyle = paper;
  ctx.fillRect(68, 166, 944, 3);
  ctx.fillRect(0, 940, 1080, 410);
  const text = (s: string, y: number, size: number, weight = 600) => {
    ctx.font = weight + ' ' + size + 'px -apple-system, PingFang SC, sans-serif';
    ctx.fillText(s, 68, y, 944);
  };
  text('FEATHER    /    MAGAZINE', 125, 67, 850);
  text(issue.period, 229, 34);
  const chars = Array.from(issue.title);
  const lines: string[] = [];
  ctx.font = '750 88px -apple-system, PingFang SC, sans-serif';
  while (chars.length && lines.length < 4) {
    let row = '';
    while (chars.length && ctx.measureText(row + chars[0]).width <= 944) row += chars.shift();
    lines.push(row);
  }
  if (chars.length) lines[3] += '…';
  lines.forEach((s, i) => text(s, 730 - (lines.length - 1 - i) * 106, 88, 750));
  text(issue.keywords.join('   /   '), 854, 40);
  ctx.fillStyle = ink;
  issue.picks.forEach((pick, i) => text('0' + (i + 1) + '     ' + pick.title + '   ·   ' + pick.artist, 1040 + 90 * i, 40));
  text('FEATHER   /   AI', 1310, 23);
  const filename = 'Feather_Magazine_' + Date.now() + '.png';
  const data = canvas.toDataURL('image/png');
  if (isDesktopRuntime()) {
    if (!(await tauriSystemBridge.saveImageToPictures(data, filename)).saved) throw new Error('save');
  } else {
    const link = document.createElement('a');
    link.download = filename;
    link.href = data;
    link.click();
  }
}
