import type { Song } from '@/types/music';
import { pinyin } from 'pinyin-pro';

export const sortOptions = [
  { value:'default', label:'默认' }, { value:'title', label:'名称' }, { value:'artist', label:'艺人' },
  { value:'asc', label:'升序', divider:true }, { value:'desc', label:'降序' },
] as const;
export type SortChoice = typeof sortOptions[number]['value'];
export type PhoneSort = { field:'default'|'title'|'artist'; direction:'asc'|'desc' };
export type LetterGroup = { label:string; index:number };

export function phoneSortMode(saved: string | null): PhoneSort {
  const [field, direction] = (saved || '').split(':');
  return {
    field:field === 'title' || field === 'artist' ? field : 'default',
    direction:direction === 'desc' ? 'desc' : 'asc',
  };
}

export function selectSort(sort:PhoneSort, value:SortChoice): PhoneSort {
  return value === 'asc' || value === 'desc' ? { ...sort, direction:value } : { ...sort, field:value };
}

// The API returns collection order, not necessarily the user's manual order.
// Never mix positions from one page with array indices from another.
export function playlistBaseOrder(rows:Song[], system:boolean) {
  if (!rows.every(s => s.playlistOrder)) return system ? [...rows].reverse() : rows;
  return [...rows].sort((a,b) => a.playlistOrder!.position - b.playlistOrder!.position
    || b.playlistOrder!.collectedAt - a.playlistOrder!.collectedAt);
}

// Match the online playlist index in Sonify. Keep the group independent of
// the full spelling so punctuation and polyphonic names can't split a group.
const prefixes: [RegExp,string][] = [
  [/^单(依纯|雄信|田芳)/,'S'], [/^(解晓东|厦门)/,'X'], [/^仇/,'Q'], [/^(曾|查良镛|西藏)/,'Z'],
  [/^(重[庆逢温复生演]|长[安城春沙])/,'C'], [/^(乐[队团章曲器园]|音乐)/,'Y'], [/^秘鲁/,'B'],
];
const kana = ('a a i i u u e e o o ka ga ki gi ku gu ke ge ko go sa za shi ji su zu se ze so zo ' +
  'ta da chi ji t tsu zu te de to do na ni nu ne no ha ba pa hi bi pi fu bu pu he be pe ho bo po ' +
  'ma mi mu me mo ya ya yu yu yo yo ra ri ru re ro wa wa wi we wo n v ka ke').split(' ');
const consonants = 'g k n d t r m b p s s _ j j c k t p h'.split(' ');
const vowels = 'a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i'.split(' ');
const special:Record<string,string> = {
  Ø:'O', Æ:'AE', Œ:'OE', Ł:'L', Ð:'D', Þ:'TH', ẞ:'SS',
  桜:'SAKURA', 駅:'EKI', 涙:'NAMIDA', 凪:'NAGI', 雫:'SHIZUKU', 辻:'TSUJI', 込:'KOMI', 峠:'TOUGE', 畑:'HATA', 畠:'HATAKE',
};
// WebView does not expose Android ICU's Any-Latin transliterator.
for (const [letters,sounds] of [
  ['АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯІЇЄҐ','A B V G D E E ZH Z I J K L M N O P R S T U F H C CH SH SHCH # Y # E IU IA I I IE G'],
  ['ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ','A B G D E Z E TH I K L M N X O P R S T Y PH CH PS O'],
  ['ابتثجحخدذرزسشصضطظعغفقكلمنهوي','A B T TH J H KH D DH R Z S SH S D T Z A GH F Q K L M N H W Y'],
  ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ','G K N D T R M B P S S O J J C K T P H'],
]) {
  sounds.split(' ').forEach((sound,i) => { special[letters[i]] = sound; });
}
function romanize(ch:string) {
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const syllable = Math.floor((code - 0xac00) / 28);
    const start = consonants[Math.floor(syllable / 21)];
    return (start === '_' ? '' : start) + vowels[syllable % 21];
  }
  const sound = kana[code - (code >= 0x30a1 ? 0x30a1 : 0x3041)];
  return sound ?? special[ch.toUpperCase()] ?? ch;
}

function indexKey(raw:string) {
  const name = raw.replace(/[！-～｡-ﾟ]/g,ch => ch.normalize('NFKC')).replace(/^[\s《》「」『』【】〈〉()\[\]{}"'“”‘’·•・—_~!?*.、-]+/u, '');
  const override = prefixes.find(([pattern]) => pattern.test(name))?.[1];
  const text = Array.from(name.slice(0,24),romanize).join('');
  const spelling = (/[\u3400-\u9fff]/.test(text) ? pinyin(text,{ toneType:'none',separator:'' }) : text)
    .normalize('NFD').replace(/[\u0300-\u036f\s]/g,'').toUpperCase();
  const key = override ? override + spelling.slice(1) : spelling;
  const label = /^[A-Z]/.test(key) ? key[0] : '#';
  return { label, key:(label === '#' ? '~' : label) + key };
}

function compare(a:string, b:string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function orderedTracks(base:Song[], { field, direction }:PhoneSort) {
  const groups:LetterGroup[] = [];
  const descending = direction === 'desc';
  if (field === 'default') return { songs:descending ? [...base].reverse() : base, groups };
  const keys = new Map<string,ReturnType<typeof indexKey>>();
  const entries = base.map(song => {
    const name = song[field] || '';
    let token = keys.get(name);
    if (!token) { token = indexKey(name); keys.set(name,token); }
    return { song, name, ...token };
  });
  const sign = descending ? -1 : 1;
  entries.sort((a,b) => sign * (compare(a.key,b.key) || compare(a.name,b.name)));
  const songs = entries.map(({song,label},index) => {
    if (groups[groups.length-1]?.label !== label) groups.push({ label, index });
    return song;
  });
  return { songs, groups:groups.length > 1 ? groups : [] };
}
