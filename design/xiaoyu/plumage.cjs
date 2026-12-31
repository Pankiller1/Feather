// Rebuild the transparent down and wing atlas with Node and @napi-rs/canvas.
// Only the resulting WebP ships. Each strand is lit on the curved surface,
// so the small character doesn't need a particle system or WebGL at runtime.
const { createCanvas } = require('@napi-rs/canvas');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

const canvas = createCanvas(960, 660);
const ctx = canvas.getContext('2d');
ctx.scale(3, 3);
ctx.lineCap = 'round';
let seed = 135;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const clamp = x => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * clamp(t);
function color(dark, light, t, variation) {
  return 'rgb(' + light.map((v, i) => Math.round(mix(dark[i], v, t) + variation)).join(',') + ')';
}

function fluff(wing) {
  // Orthographic projection. Paint the rim first and comb the nap downwards
  // in little tufts. The shape narrows at the tips of the flight feathers.
  const radius = wing ? [21, 37] : [91, 89];
  const dark = wing ? [27, 30, 42] : [139, 128, 136];
  const light = wing ? [124, 129, 142] : [252, 249, 241];
  const samples = wing ? 19000 : 124000;
  ctx.fillStyle = wing ? '#454655' : '#f5f1ee';
  ctx.beginPath();
  ctx.ellipse(0, 0, radius[0] * .94, radius[1] * .94, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < samples; i++) {
    const z = (i + random()) / samples;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const u = Math.sin(a) * r, v = Math.cos(a) * r;
    const x = radius[0] * u * (wing ? 1 - .34 * v : 1 + .115 * v)
      + (wing ? 5 * v : 0);
    const y = radius[1] * v;
    const tuft = .48 * Math.sin(.45 * x + .24 * y) + .32 * Math.cos(.31 * y - .25 * x)
      + .2 * Math.cos(.97 * x - .47 * y);
    const diffuse = clamp(-.38 * u - .65 * v + .76 * z + .16);
    const rim = Math.pow(1 - z, 2);
    let shade = .22 + .77 * diffuse + .27 * rim + .05 * tuft;
    if (!wing) {
      shade += .15 * Math.exp(-3 * ((u - .65) ** 2 + (v - .44) ** 2));
      shade -= .13 * Math.exp(-32 * ((Math.abs(u) - .84) ** 2 + (v + .12) ** 2));
    } else {
      shade = .64 * shade + .05 * tuft + .29 * Math.exp(-10 * (v + .44) ** 2);
      if (v > -.07 + .48 * u + .17 * u * u) {
        const quill = (.4 + u + .25 * v) * 2.3;
        shade += .16 * Math.sin(quill * Math.PI) - .27;
      }
      if (Math.abs(v + .09 - .44 * u - .17 * u * u) < .085 && u < .64) shade += .72;
    }
    const jitter = random() * 2 - 1;
    const len = (wing ? 2.5 : 4.4) * (.5 + random()) * (.78 + .42 * rim);
    const dx = (u * .7 + .32 * tuft + .33 * jitter) * len;
    const dy = (v * .83 + .68 * z + .18 * tuft + (wing ? .37 : 0)) * len;
    const variation = (random() - .49) * (wing ? 34 : 27);
    ctx.strokeStyle = color(dark, light, shade, variation);
    ctx.lineWidth = .73 + .8 * random();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + .57 * dx, y + .57 * dy);
    ctx.stroke();
    ctx.strokeStyle = color(dark, light, shade, variation + 9);
    ctx.lineWidth = .23 + .5 * random();
    ctx.beginPath();
    ctx.moveTo(x + .3 * dx, y + .3 * dy);
    ctx.quadraticCurveTo(x + dx * .73 + jitter * .42, y + .67 * dy, x + dx, y + dy);
    ctx.stroke();
  }
}

// Body, centered at (110,110), and a right wing at (270,55).
ctx.translate(110, 110);
fluff(false);
ctx.translate(160, -55);
fluff(true);

// Swept tail feather with an ivory tip. Layer three at the rump.
ctx.translate(-48, 75);
for (let i = 0; i < 8400; i++) {
  const u = random();
  const v = random() * 2 - 1;
  const x = u * 88;
  const y = v * Math.sqrt(1 - u ** 4) * 9 + u * (1 - u) * 25;
  const shade = .72 - .31 * v - .12 * Math.abs(v);
  ctx.strokeStyle = u + .03 * v > .81
    ? color([145, 144, 159], [255, 253, 239], shade, 13 * random())
    : color([12, 10, 22], [92, 92, 109], shade, 14 * random() - 7);
  ctx.lineWidth = .58 + .53 * random();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 2 + random(), y + .4 * v - .65 * u);
  ctx.stroke();
}

// Soft crest tufts at the crown, catching the key light.
ctx.translate(47, 76);
for (let i = 0; i < 6200; i++) {
  const left = i < 3200;
  const u = random();
  const v = random() * 2 - 1;
  const x = (left ? -2 : 10) - u ** 2 * (left ? 22 : 12) + v * 12 * Math.sqrt(1 - u * u);
  const y = -31 * u * (left ? 1 : 1.2) + 3 * random();
  ctx.strokeStyle = color([212, 203, 204], [255, 254, 248], .7 + .26 * u - .17 * v, random() * 19 - 7);
  ctx.lineWidth = .38 + .64 * random();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x, y - 2, x - 5 * u, y - 3.3 * random());
  ctx.stroke();
}
writeFileSync(join(__dirname, 'plumage.webp'), canvas.toBuffer('image/webp', 94));
