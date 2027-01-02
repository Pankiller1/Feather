// All geometry is drawn locally. Only numeric date and listening values enter the artwork.
const inks = [
  ['Annual', '#181923', '#ffe3a2', '#faf3df', '#936126'],
  ['January', '#f5ead3', '#8a211f', '#fcf0da', '#ad3223'],
  ['February', '#73243a', '#ffddd3', '#fff0ea', '#ab3652'],
  ['March', '#a0d7df', '#163f49', '#e5f7f5', '#167785'],
  ['April', '#195359', '#f3f2ce', '#ecf3e3', '#177269'],
  ['May', '#ffe379', '#2e441e', '#fff7d5', '#536720'],
  ['June', '#c6e7d8', '#174b45', '#e5f8f5', '#12695f'],
  ['July', '#174db3', '#fff5bd', '#fff2d0', '#194ea8'],
  ['August', '#24194d', '#f4dcff', '#f1e9ff', '#6640a3'],
  ['September', '#3d2543', '#ffe9b3', '#fff1d5', '#8d3f38'],
  ['October', '#e4e9bf', '#133f30', '#eef1d8', '#0c634b'],
  ['November', '#ffcc97', '#481b19', '#ffefe2', '#ad3622'],
  ['December', '#112959', '#fff7df', '#e7edff', '#2249a6'],
];

export function theme(id: string) {
  const month = id.length === 4 ? 0 : +id.slice(-2);
  const [label, bg, ink, paper, accent] = inks[month];
  return { month, label, bg, ink, paper, accent };
}

const many = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const point = (x: number) => Math.round(x * 10) / 10;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const star = (x: number, y: number, r: number, color: string) =>
  `<path transform="translate(${x} ${y}) scale(${r})" d="M0 -1Q.04 -.04 .75 0Q.04 .04 0 1Q-.04 .04 -.75 0Q-.04 -.04 0 -1" fill="${color}"/>`;

const januaryBird = '<path d="M25 340Q70 248 130 283L169 262L149 286Q172 295 197 303L143 302Q185 331 191 393L107 321L61 322L87 308Z" fill="#302c31"/>';

function illustration(month: number, ink: string, seed: number, wide = false) {
  const drift = seed % 19 - 9;
  const sun = '#ed5837';
  const stars = many(55, k => circle(9 + (k * 97 + seed) % 343, 224 + (k*k*39 + seed) % 268, k % 4 ? 1 : 2, ink));
  const mountains = (colors: string[]) => wide ? '' : many(3, j => {
    const ridge = (x: number) => point(383 + j*64 + 37*Math.sin(x/81+j*2.44+drift/24) + 22*Math.cos(x/54+j*2.44) - Math.cos(x/18)*3);
    const path = 'M-10 ' + ridge(-10) + many(38, k => 'L'+k*10+' '+ridge(k*10));
    return `<path d="${path} V670 H-10Z" fill="${colors[j]}"/>` +
      many(17, k => `<path d="${path}" transform="translate(0 ${k*6.5})" fill="none" stroke="${ink}" stroke-width="1.35" opacity="${(.7-k*.034).toFixed(2)}"/>`);
  });
  const bloom = (x: number, y: number, r: number, petals: number, color: string, middle: string) =>
    `<g transform="translate(${x} ${y}) rotate(${drift}) scale(${r/100})">` +
    many(petals, k => `<ellipse cy="-55" rx="${205/petals}" ry="47" fill="${color}" transform="rotate(${k*360/petals})"/>`) +
    circle(0,0,26,middle) + '</g>';
  const leaf = (angle: number, scale: number, c: string) =>
    `<g transform="translate(161 522) rotate(${angle+drift/3}) scale(${scale})">
      <path d="M0 0Q-102-110 0-244Q88-113 0 0Z" fill="${c}"/>` +
    many(23, k => `<path d="M0 ${-6-k*9}q-8-14 ${point(-8-40*Math.sin(k*.128))} -40 M0 ${-6-k*9}q13-14 ${point(8+34*Math.sin(k*.128))} -40" fill="none" stroke="#e3edbf" opacity=".65" stroke-width="1.5"/>`) +
    '<path d="M0 0V-240" stroke="#d2e2ae" stroke-width="2"/></g>';
  switch (month) {
    case 0:
      return `<g transform="translate(180 371) scale(.88) rotate(${drift-23})" fill="none">` +
        many(64, k => `<ellipse rx="217" ry="${point(42+k*2.2)}" transform="rotate(${point(k*2.6)})" stroke="${k%6?'#edb867':'#ffebac'}" stroke-width="${k%6?1.18:2}" opacity="${(.55+.38*Math.sin(k*.15)**2).toFixed(2)}"/>`) +
        '</g>' + star(180,370,44,ink) + star(292,262,21,ink) + star(73,454,16,ink);
    case 1:
      return circle(232 + drift, 282, 89, '#d7472e') + mountains(['#cc9380','#b64b36','#f0d8b4']) +
        januaryBird;
    case 2:
      return many(5, k => {
        const r = 1.12-k*.18;
        return `<g transform="rotate(${k*17+drift} 180 378)">` + bloom(180,378,147*r,8,['#ef736c','#9d2f4b','#ffb6a8','#dc4957','#ffd0af'][k],'#ffc753') + '</g>';
      }) + star(180,378,33,ink);
    case 3:
      return many(4, k => `<path d="M-10 ${305+k*66} Q130 ${237+k*74} 370 ${305+k*56}" fill="none" stroke="#ffffe8" stroke-width="${k*4+3}"/>`) +
        `<g transform="translate(${drift} 0)"><path d="M202 356Q49 413 136 468T65 563" stroke="${ink}" stroke-width="2" fill="none"/>
        <path d="M161 260L246 202L303 296L176 422Z" fill="#f84c32"/><path d="M246 202L176 422L162 260Z" fill="#ffe35d"/>
        <path d="M162 260L303 296L176 422Z" fill="#13509b"/><path d="M162 260L222 274L176 422Z" fill="#fff5d6"/></g>`;
    case 4:
      return many(54,k => `<path d="M${(k*71+seed)%408} ${222+k*89%290}l-14 34" stroke="#92dfcd" stroke-width="3"/>`) +
        `<g transform="rotate(${drift-14} 173 391)"><path d="M170 255V492q0 54 39 18" fill="none" stroke="${ink}" stroke-width="8" stroke-linecap="round"/>
        <path d="M9 405C10 222 330 222 335 405Q278 373 225 405Q169 375 115 405Q57 373 9 405" fill="#ff6747"/>
        <path d="M115 405Q120 275 170 267Q225 275 225 405Q169 375 115 405" fill="#ffcc68"/></g>`;
    case 5:
      return '<path d="M94 293L170 555L287 244M166 543L243 470" fill="none" stroke="#57813d" stroke-width="9"/>' +
        bloom(270,257,82,11,'#f67347',ink) + bloom(84,338,118,13,'#fffcec','#d9522d') + bloom(241,455,88,12,'#fffcec',ink);
    case 6:
      return many(15,k => `<ellipse cx="182" cy="375" rx="${34+k*15}" ry="${12+k*12}" fill="none" stroke="#67ad9f" stroke-width="1.6"/>`) +
        many(2, k => `<g transform="rotate(${k*180+drift} 180 378)">
          <path d="M206 235C60 201 -2 422 111 443C173 437 73 307 208 258L283 298L260 254L299 209Z" fill="${k ? '#f66540' : '#fffce0'}"/>
          <path d="M75 342Q98 377 131 359L133 332Q99 337 87 297Z" fill="${k?'#fff3d1':'#ef5e33'}"/>${circle(94,412,5,ink)}</g>`);
    case 7:
      return circle(88 + drift,302,89,'#ffb126') +
        (wide ? '<path d="M-800 367Q-270 453 620 357V620H-800Z" fill="#2298c4"/><path d="M-800 466Q-10 568 620 443V620H-800Z" fill="#72dfdf"/>' :
          '<path d="M0 355H360V556H0Z" fill="#2298c4"/><path d="M0 491Q211 532 360 444V556H0Z" fill="#72dfdf"/>') +
        '<path d="M226 223V409H77ZM243 290V409H328Z" fill="#fff7dc"/><path d="M72 424H334L290 461H117Z" fill="#ef5033"/>' +
        many(7,k => `<path d="M${k*23} ${474+k*10}h${170-k*13}" stroke="${ink}" stroke-width="3"/>`);
    case 8:
      return stars + many(10,k => {
        const x=(k*101+seed)%379, y=242+k*29;
        return `<path d="M${x} ${y}l151-84-148 88Z" fill="#d396ff"/>`+star(x,y,k%2?9:18,ink);
      }) + mountains(['#734398','#4d2e7a','#30205b']);
    case 9:
      return circle(185+drift,355,147,ink) +
        many(19,k => `<g transform="translate(${k*22-24} 554) rotate(${drift+Math.sin(k)*17})"><path d="M0 0V-${63+k*7}" stroke="#c57446" stroke-width="3"/><ellipse cy="-${87+k*7}" rx="9" ry="36" fill="${k%2?'#ec8440':'#aa4d36'}"/></g>`);
    case 10:
      return circle(106,309,97,'#f5b536') + leaf(40,1.46,'#3e8454') + leaf(-54,1.16,'#77934e') + leaf(4,1.23,'#184f37') + leaf(68,.86,'#286846') + leaf(-80,.9,'#345d3d');
    case 11:
      return circle(182,365,131,sun) + '<path d="M0 388H360V640H0Z" fill="#ffcc97"/>' +
        many(33,k => `<path d="${wide?'M-500':'M0'} ${394+5*k}h${wide?1100:360}" stroke="#ce713f"/><path d="M${point(60+2.6*k+Math.cos(k*1.7)*17)} ${394+5*k}h${point(244-5.2*k+Math.sin(k*1.7)*16)}" stroke="#db4328" stroke-width="4.4"/>`) +
        many(4,k => `<path transform="translate(${[96,153,221,281][k]} ${[284,315,266,296][k]+drift}) scale(${[1.22,.9,.83,.54][k]}) rotate(${[-17,10,-22,8][k]})" d="M-39-10Q-15-12 0 0Q13-17 37-14Q14-9 3 6L-4 9Q-11-3-39-10" fill="#482520"/>`);
    default:
      return stars + circle(242+drift,286,49,ink) + star(76,269,15,ink) + star(144,237,9,ink) + mountains(['#889fe0','#4266b0','#253f79']);
  }
}

// The inner pages reuse the issue's illustration without its cover typography.
export function sceneImage(id:string, activity:number[]) {
  const { month, ink, bg } = theme(id);
  const seed = activity.reduce((s,n,i)=>s+(i+1)*Math.round(n),+id.slice(0,4))%997;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" width="720" height="1280">
      <rect width="360" height="640" fill="${bg}"/>${illustration(month,ink,seed)}</svg>`);
}

// The bottom sound wave encodes daily (annual: monthly) listening activity.
export function coverImage(id: string, activity: number[]) {
  const { month, label, bg, ink } = theme(id);
  const seed = activity.reduce((s, n, i) => s + (i+1)*Math.round(n), +id.slice(0,4)) % 997;
  const max = Math.max(1,...activity);
  const width = 296/activity.length;
  const grooves = activity.map((n,i) => {
    const x = point(30+(i+.5)*width);
    const h = point(1+Math.sqrt(n/max)*7);
    return `M${x} ${567-h}v${2*h}`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" width="720" height="1280">
    <rect width="360" height="640" fill="${bg}"/>
    ${illustration(month,ink,seed)}
    <g fill="${ink}" font-family="Helvetica Neue,Arial,sans-serif" font-weight="600">
      <text x="24" y="44" font-size="24">Feather</text>
      <text x="336" y="44" font-size="19" text-anchor="end" letter-spacing="2">${month ? +id.slice(0,4) : 'ANNUAL'}</text>
      <path stroke="${ink}" d="M24 62H336" opacity=".65"/>
      <text x="18" y="${month?199:157}" font-family="Baskerville,Georgia,serif" font-size="${month?163:108}" font-weight="400" letter-spacing="-4">${month?String(month).padStart(2,'0'):+id.slice(0,4)}</text>
      <path d="${grooves}" stroke="${ink}" stroke-linecap="round" stroke-width="3" opacity=".64"/>
      <text x="24" y="610" font-size="19" letter-spacing="2">${month?label.toUpperCase():'YEAR IN MUSIC'}</text>
      ${star(321,602,17,ink)}
    </g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Wide companion to the 9:16 cover. Leave the title and chevron in clear sky.
export function bannerImage(id: string) {
  const { month, bg, ink } = theme(id);
  const ridges = [
    'M-4 69 C38 65 68 84 122 74 S182 50 219 57 S251 68 288 61 S340 58 364 67',
    'M-4 92 C26 83 47 79 75 80 S128 89 168 78 S222 73 247 77 S312 54 364 66',
    'M-4 86 C30 86 65 102 113 98 S179 78 226 88 S273 94 306 85 S350 73 364 76',
  ];
  const layers = (colors: string[]) => ridges.map((d,j) =>
    `<path d="${d}V110H-4Z" fill="${colors[j]}"/>` +
    many(15,i => `<path d="${d}" transform="translate(0 ${i*2.75})" fill="none" stroke="${ink}" stroke-width=".61" opacity="${.72-i*.041}"/>`)
  ).join('');
  let art: string;
  if (month === 1) {
    art = circle(258,47,36,'#d7472e') + layers(['#cc9380','#b64b36','#f0d8b4']) +
      `<g transform="translate(155 -88) scale(.4)">${januaryBird}</g>`;
  } else {
    // Crop the illustrated part of each issue without stretching the motif.
    const widths = [0,0,112,130,112,118,106,114,146,102,114,130,140];
    const w = widths[month];
    const center = [0,0,378,321,380,364,373,342,366,360,360,358,338][month];
    const motif = illustration(month, ink, +id.slice(0,4), true);
    art = `<g opacity=".16">${layers([bg,bg,bg])}</g>
      <g transform="translate(238 48) scale(${w/360}) translate(-180 ${-center})">${motif}</g>`;
    if (month === 8) art += layers(['#734398','#4d2e7a','#30205b']);
    if (month === 12) art += layers(['#889fe0','#4266b0','#253f79']);
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 98" width="1080" height="294">
      <rect width="360" height="98" fill="${bg}"/>${art}</svg>`);
}
