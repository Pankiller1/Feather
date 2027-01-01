import { createEmptyMonthlyBucket } from '@/utils/monthlyReport';
import { pad } from './presentation';
import type { EchoMonths } from './report';

// Original sample sleeves, rendered by the same image component as real albums.
function sleeve(i: number, title: string) {
  const colors = ['#183668','#786f99','#245447','#8d301f','#294535','#c65742'];
  const tint = ['#f6a357','#ebc9e8','#ebd07a','#f5cc9e','#88b694','#f9cb6d'];
  const ink = colors[i%6];
  const glow = tint[i%6];
  const paths = Array.from({length:10},(_,n)=>{
    const y = 145 + n*19;
    return `<path d="M-30 ${y} Q68 ${y-62+i*4} 175 ${y} T385 ${y} V365H-30Z"
      fill="${ink}" stroke="${glow}" stroke-width="1.6" opacity="${.45+n/18}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="540" viewBox="0 0 360 360">
    <rect width="360" height="360" fill="${ink}"/><circle cx="${i%2?109:243}" cy="127" r="81" fill="${glow}"/>
    <g transform="rotate(${i%3*9-8} 180 180)">${paths}</g>
    <text x="22" y="321" font-size="39" font-family="serif" fill="#fff6e1" letter-spacing="4">${title}</text>
    <text x="337" y="321" text-anchor="end" font-size="14" fill="#fff6e1">STEREO · ${pad(i+1)}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// A read-only example for new listeners. No audio, provider IDs, storage or network.
export function sampleMonths(): EchoMonths {
  const result: EchoMonths = {};
  const songs = ['返航','一场小雨','长夏','远方来信','山丘以北','晴日海岸','一刻','薄雾散去','晚风','青石路','月台','再见冬天'];
  const artists = ['岸边电台','程野','树影乐队','南方小岛'];
  const art = songs.map((song,i)=>sleeve(i,song));
  for (let i=1; i<=12; i++) {
    const id = '2026-' + pad(i);
    const month = createEmptyMonthlyBucket();
    const days = new Date(2026, i, 0).getDate();
    for (let k=1; k<=days; k++) {
      if ((k+i)%5 === 0) continue;
      const seconds = Math.round((720 + (k*531+i*897)%5200) * (.5 + i%5*.21));
      month.days[id+'-'+pad(k)] = { seconds, plays: 0 };
      month.seconds += seconds;
      month.hours[(k+i*3)%24].seconds += seconds;
    }
    for (let j=0;j<songs.length;j++) {
      const index = (j+12-i)%12, key = 'example-'+index;
      const artist = artists[index%artists.length];
      const count = Math.max(1,36-j*3+i%4+(j===0?i:0));
      month.songs[key] = { key, title:songs[index], artist, coverUrl:art[index], count, lastPlayedAt:0 };
      month.plays += count;
      month.artists[artist] = (month.artists[artist] || 0) + count;
    }
    result[id] = { ...month, repeat: { key:'example-'+((14-i)%12), count:3+i%8 } };
    if (i===1) result[id].first = {key:'example-3',at:new Date(2026,0,1,10).getTime()};
  }
  return result;
}
