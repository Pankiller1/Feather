import { createEmptyMonthlyBucket } from '@/utils/monthlyReport';
import { pad } from './presentation';
import type { EchoMonths } from './report';

// Original sample sleeves, rendered by the same image component as real albums.
function sleeve(i: number, title: string) {
  const colors = ['#df7642','#786f99','#245447','#3b695f','#294535','#c65742','#0f4b86','#827aa5','#a44930','#172e5a','#542441','#37637e'];
  const tint = ['#ffdd93','#ebc9e8','#ebd07a','#f5cc9e','#88b694','#f9cb6d','#94ceca','#efaf73','#ebc2aa','#e8bf73','#ef8a6b','#f2d9bc'];
  const ink = colors[i];
  const glow = tint[i];
  const paths = Array.from({length:10},(_,n)=>{
    const y = 145 + n*19;
    return `<path d="M-30 ${y} Q68 ${y-62+i*4} 175 ${y} T385 ${y} V365H-30Z"
      fill="${ink}" stroke="${glow}" stroke-width="1.6" opacity="${.45+n/18}"/>`;
  }).join('');
  const landscape = `<circle cx="${i%2?109:243}" cy="127" r="81" fill="${glow}"/>
    <g transform="rotate(${i%3*9-8} 180 180)">${paths}</g>`;
  const rosette = Array.from({length:12},(_,k)=>`<ellipse cx="180" cy="156" rx="${i%2?40:75}" ry="135"
    transform="rotate(${k*15} 180 156)" fill="none" stroke="${glow}" stroke-width="3"/>`).join('');
  const lighthouse = `<circle cx="246" cy="134" r="78" fill="${glow}"/>
    <path d="M0 201H360V360H0Z" fill="#507389"/>
    <path d="M0 200L45 209L73 182H121L170 246L215 281L304 320L360 310V360H0Z" fill="#132742"/>
    <path d="M74 188L80 92H97L106 188Z" fill="#fff4db"/>
    <path d="M68 106H109V111H68ZM68 91L88 73L109 91ZM31 63Q41 60 51 68Q59 59 70 61L51 74Z" fill="#162a47"/>
    <path d="M77 128L101 141V157L76 145Z" fill="#cc4731"/>
    <path d="M204 207h91m-97 9h80m-64 10h65m-47 9h37m-43 8h36" stroke="#f9c370" stroke-width="4"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="540" viewBox="0 0 360 360">
    <rect width="360" height="360" fill="${ink}"/>${i===0?lighthouse:i%3===1?rosette:landscape}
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
    // Round the running total so that daily counts add up to the printed total.
    let elapsed = 0, assigned = 0;
    for (const day of Object.values(month.days)) {
      elapsed += day.seconds;
      day.plays = Math.round(month.plays * elapsed / month.seconds) - assigned;
      assigned += day.plays;
    }
    result[id] = { ...month, repeat: { key:'example-'+(i===12?0:(14-i)%12), count:3+i%8 } };
    if (i===1) result[id].first = {key:'example-3',at:new Date(2026,0,1,10).getTime()};
    if (i===3) result[id].returns = [{key:'example-4',first:1,last:29},{key:'example-2',first:3,last:31}];
    if (i===8) result[id].reunion = {key:'example-1',gap:27,returned:15};
    if (i===5) result[id].albums = {'example-1':'清晨的回声','example-5':'清晨的回声'};
  }
  return result;
}
