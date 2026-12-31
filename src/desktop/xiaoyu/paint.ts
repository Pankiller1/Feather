import type { XiaoyuPose } from './motion';

type Context = CanvasRenderingContext2D;
type Fill = CanvasGradient | string;
export interface XiaoyuArt {
  plumage: CanvasImageSource;
  feather: Path2D;
}

const tau = Math.PI * 2;
function oval(c: Context, x: number, y: number, w: number, h: number, fill: Fill, tilt = 0) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, w, h, tilt, 0, tau);
  c.fill();
}
function stops(gradient: CanvasGradient, colors: string[]) {
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  return gradient;
}
function vertical(c: Context, y1: number, y2: number, ...colors: string[]) {
  return stops(c.createLinearGradient(0, y1, 0, y2), colors);
}
function soft(c: Context, x: number, y: number, w: number, h: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  oval(c, 0, 0, 1, 1, g);
  c.restore();
}
function stroke(c: Context, fill: Fill, width: number) {
  c.lineWidth = width;
  c.lineCap = 'round';
  c.strokeStyle = fill;
  c.stroke();
}

function tail(c: Context, art: XiaoyuArt, angle: number) {
  c.save();
  c.translate(49, 53);
  c.rotate(angle - .36);
  for (let i = 0; i < 3; i++) {
    c.rotate(.18);
    c.drawImage(art.plumage, 660, 330, 300, 150, -2, -20, 107 - i * 9, 50);
  }
  c.restore();
}

function foot(c: Context, side: number, rise: number, lift: number) {
  c.save();
  const forward = lift ? 0 : Math.max(0, Math.min(1, rise / 20));
  c.translate(side * (30 + 11 * forward), 253 - rise - lift);
  c.rotate(side * (.085 + (forward ? .017 : .026) * (rise - lift)));
  c.scale(1 + .12 * forward, 1 + .1 * forward);
  if (forward) soft(c, 0, 5, 22, 10, '#462d3d46');
  else oval(c, 0, -6, 5, 11, '#774542');
  for (const i of [-1, 1, 0]) {
    c.save();
    c.translate(8 * i, 1 - Math.abs(i) * 1.5);
    c.rotate(-.51 * i);
    oval(c, 0, 0, 5.6, 8.6, stops(c.createRadialGradient(-1.4, 2, 0, 0, 0, 8.8),
      ['#ffcf9c', '#f3a373', '#b8614d', '#6c3334']));
    c.restore();
  }
  c.restore();
}

function wing(c: Context, art: XiaoyuArt, side: number, spread: number, turn: number) {
  c.save();
  c.translate(side * 70 + turn * 6, 13);
  c.scale(side, 1);
  c.rotate(.08 - spread);
  soft(c, -3, 29, 31, 44, '#382c395b');
  c.drawImage(art.plumage, 660, 0, 300, 330, -50, -30, 100, 110);
  c.restore();
}

function eye(c: Context, x: number, y: number, p: XiaoyuPose) {
  c.save();
  c.translate(x, y);
  const h = 11.4 * p.eyes;
  if (h > 1.4) {
    soft(c, 0, 1.2, 16, h + 6, '#602b1997');
    oval(c, 0, 0, 10.6, h, vertical(c, -h, h, '#42363c', '#14101a', '#201721', '#754732'));
    oval(c, 0, -.8, 8.8, h * .91, '#17131a');
    oval(c, -3.2, -h * .45, 3.1, h * .265, '#fffffe');
    oval(c, 4.1, h * .29, 1.35, h * .117, '#e4d8d2');
  } else {
    c.beginPath();
    c.moveTo(-9.1, 1);
    c.quadraticCurveTo(0, 11 - 21 * p.happy, 9.1, 1);
    stroke(c, '#342835', 3.8);
  }
  c.restore();
}

function face(c: Context, p: XiaoyuPose) {
  c.save();
  c.translate(p.yaw * 24, -14 + p.nod);
  for (const side of [-1, 1]) {
    const perspective = 1 - .095 * p.yaw * side;
    c.save();
    c.scale(perspective, 1);
    soft(c, side * 44, 19, 23, 14, '#fd747dbf');
    soft(c, side * 44, 19, 16, 10, '#ff9e9978');
    eye(c, side * 34, 0, p);
    c.restore();
  }

  c.translate(p.yaw * 5, 6);
  soft(c, 0, 6, 15, 10, '#996b5666');
  const gap = p.bill * 14;
  if (gap > .1) {
    oval(c, 0, 4 + gap * .34, 8, 3.4 + gap * .55, '#452127');
    oval(c, 0, 5 + gap * .64, 5.6, 1.8 + gap * .15, '#fa8782');
  }
  c.beginPath();
  c.moveTo(-10, 1);
  c.bezierCurveTo(-8, -5.6, 7.5, -5.6, 10, 1);
  c.quadraticCurveTo(7, 4, 0, 8 - 4 * p.bill);
  c.quadraticCurveTo(-6, 5, -10, 1);
  c.fillStyle = vertical(c, -4, 6, '#75605a', '#32232b', '#201922');
  c.fill();
  oval(c, -2.5, -1.8, 2.6, .88, '#fff7de87', -.14);
  c.restore();
}

function reflection(p: XiaoyuPose) {
  return `rgb(${Math.round(p.red)},${Math.round(p.green)},${Math.round(p.blue)})`;
}

function band(c: Context, p: XiaoyuPose) {
  // Rotate the arch behind the head as the cups slide down to the collar.
  const low = p.phones;
  c.save();
  c.translate(0, -18 + 67 * low);
  c.scale(1 - .23 * low, 1);
  const top = -82 + low * 113;
  c.beginPath();
  c.moveTo(-91, 0);
  c.bezierCurveTo(-91, top * .65, -55, top, 0, top);
  c.bezierCurveTo(55, top, 91, top * .65, 91, 26 * p.ear);
  stroke(c, '#602635', 17);
  stroke(c, vertical(c, top - 8, top + 7, '#ff8781', '#f9313c', '#ad1224'), 13);
  stroke(c, '#ff71685e', 4);
  if (p.tint > .005) {
    c.globalAlpha *= .55 * p.tint;
    stroke(c, reflection(p), 6);
  }
  c.restore();
}

function collar(c: Context, low: number) {
  if (low < .62) return;
  c.save();
  c.globalAlpha = (low - .62) / .38;
  c.translate(0, 64 * low);
  c.beginPath();
  c.moveTo(-60, -13);
  c.bezierCurveTo(-37, 11, 37, 11, 60, -13);
  stroke(c, '#622439', 12);
  stroke(c, vertical(c, -11, 11, '#a5102b', '#ff5c55', '#d40d2e'), 9);
  c.restore();
}

function cup(c: Context, art: XiaoyuArt, side: number, p: XiaoyuPose) {
  const low = p.phones;
  const slip = side === 1 ? p.ear * (1 - low) : 0;
  const front = .51 - .36 * p.yaw * side + .085 * low;
  c.save();
  c.translate(side * (86 - 32 * low) + p.yaw * 5 - 5 * slip, -15 + 65 * low + 27 * slip);
  c.rotate(side * (.035 + low * .78) + .53 * slip);
  c.scale(side, 1);
  soft(c, -6, 3, 39, 50, '#49202f80');
  oval(c, -5, 0, 10 + 24 * front, 36.5, vertical(c, -37, 37, '#65525a', '#282330', '#14131b'));
  oval(c, -1, -1, 10 + 21 * front, 35, vertical(c, -35, 35, '#988089', '#413541', '#18161d'));
  oval(c, 3, 0, 9 + 22 * front, 33.6, vertical(c, -36, 35, '#ff9d89', '#ed1d2d', '#b0091d', '#7a0a26'));
  c.translate(11, 0);
  c.scale(side * front, 1);
  oval(c, 0, 0, 31, 31.8, vertical(c, -34, 34, '#ffe1c4', '#ff5555', '#92091c'));
  oval(c, 0, 0, 29.2, 30.1, stops(c.createRadialGradient(-12, -22, 1, 0, 0, 32),
    ['#ff7970', '#ff4149', '#ed182a', '#cc0b23']));
  if (p.tint > .005) {
    // Keep the red shell and white feather visible under a soft colored rim.
    c.save();
    const color = reflection(p);
    c.globalAlpha *= .62 * p.tint;
    stroke(c, color, 5.4);
    c.globalAlpha *= .48;
    oval(c, 0, -7, 27, 21, color);
    c.restore();
  }
  oval(c, -10, -23, 7, 1.3, '#fff5d68f', -.38);
  c.scale(.625, .625);
  c.translate(-32, -32);
  c.fillStyle = '#fffafa';
  c.fill(art.feather, 'evenodd');
  c.restore();
}

function heart(c: Context, p: XiaoyuPose) {
  c.save();
  c.translate(264 + 16 * p.heartRise, 83 - 57 * p.heartRise);
  c.rotate(.15);
  c.scale(p.heart, p.heart);
  c.globalAlpha = p.heart;
  c.beginPath();
  c.moveTo(0, 17);
  c.bezierCurveTo(-31, -1, -13, -24, 0, -10);
  c.bezierCurveTo(13, -24, 31, -1, 0, 17);
  c.fillStyle = vertical(c, -14, 17, '#ff8792', '#fa294a', '#c71432');
  c.fill();
  stroke(c, '#fff3ec', 2.6);
  oval(c, -9, -7, 3.2, 1.7, '#fff5ea', -.6);
  c.restore();
}

// Transparent 360 × 300 design space. Scale the canvas once at the host.
export function paintXiaoyu(c: Context, art: XiaoyuArt, p: XiaoyuPose) {
  c.clearRect(0, 0, 360, 300);
  c.save();
  c.translate(166 + p.x, 0);
  c.globalAlpha = 1 - p.lift / 48;
  soft(c, 7, 261, 118 + p.lift, 16, '#41233650');
  soft(c, 0, 260, 60, 6.5, '#39243c61');
  c.globalAlpha = 1;
  // The planted toes stay on the perch. The lifted foot swings in front
  // of the belly instead of disappearing behind the lower plumage.
  const leftForward = p.leftFoot > 0 && !p.lift;
  const rightForward = p.rightFoot > 0 && !p.lift;
  if (!leftForward) foot(c, -1, p.leftFoot, p.lift);
  if (!rightForward) foot(c, 1, p.rightFoot, p.lift);
  c.save();
  c.translate(p.shift, 249 - p.lift);
  c.scale(1 + p.squash * .43, 1 - p.squash);
  c.translate(0, -92);
  tail(c, art, p.tail);
  c.save();
  c.rotate(p.lean);
  band(c, p);
  c.drawImage(art.plumage, 660, 480, 300, 180, -56, -114, 96, 57.6);
  c.drawImage(art.plumage, 0, 0, 660, 660, -110, -110, 220, 220);
  face(c, p);
  c.restore();
  wing(c, art, -1, p.leftWing, p.yaw);
  // The raised wing passes in front of the ear cup when adjusting it.
  const adjusting = p.rightWing > 1.94;
  if (!adjusting) wing(c, art, 1, p.rightWing, p.yaw);
  c.save();
  c.rotate(p.lean);
  collar(c, p.phones);
  cup(c, art, -1, p);
  cup(c, art, 1, p);
  c.restore();
  if (adjusting) wing(c, art, 1, p.rightWing, p.yaw);
  c.restore();
  if (leftForward) foot(c, -1, p.leftFoot, 0);
  if (rightForward) foot(c, 1, p.rightFoot, 0);
  c.restore();
  if (p.heart > .001) heart(c, p);
}
