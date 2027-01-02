// Rounded 24-point glyphs. Keep the same silhouette in both tab states.
function symbol(body: string, stroke = 2.1) {
  return {
    width:24, height:24,
    body:'<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="' + stroke + '">' + body + '</g>',
  };
}
function tab(path: string, filled: boolean) {
  return symbol('<path fill="' + (filled ? 'currentColor' : 'none') + '" d="' + path + '"/>', 1.9);
}
const house = 'M3.5 10.4Q3.5 9.3 4.4 8.5L10.5 3.3Q12 2 13.5 3.3L19.6 8.5Q20.5 9.3 20.5 10.4V19Q20.5 21 18.5 21H15V15Q15 13.5 13.5 13.5H10.5Q9 13.5 9 15V21H5.5Q3.5 21 3.5 19Z';
const person = 'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7ZM4 19.5C4 12 20 12 20 19.5Q20 21 18 21H6Q4 21 4 19.5Z';
export const home = tab(house,false);
export const homeSelected = tab(house,true);
export const user = tab(person,false);
export const userSelected = tab(person,true);
export const search = symbol('<circle cx="10.3" cy="10.3" r="7"/><path d="m15.6 15.6 5.2 5.2"/>',2.4);
export const right = symbol('<path d="m9 5.5 6.3 6.5L9 18.5"/>',2.6);
export const grid = symbol('<path stroke="none" fill="currentColor" d="M5 3h4q2 0 2 2v4q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm10 0h4q2 0 2 2v4q0 2-2 2h-4q-2 0-2-2V5q0-2 2-2ZM5 13h4q2 0 2 2v4q0 2-2 2H5q-2 0-2-2v-4q0-2 2-2Zm10 0h4q2 0 2 2v4q0 2-2 2h-4q-2 0-2-2v-4q0-2 2-2Z"/>');
export const audio = symbol('<path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10m4.5-7v4"/>',2.45);
export const lyrics = symbol('<path d="M5 4h14q3 0 3 3v8q0 3-3 3h-8l-5 3v-3H5q-3 0-3-3V7q0-3 3-3Z"/><path d="M9.5 9H8v1.6h1.5q0 2-1.5 2.6M16 9h-1.5v1.6H16q0 2-1.5 2.6"/>',1.9);
export const storage = symbol('<path d="M2 14 5 5.5Q5.5 4 7 4h10q1.5 0 2 1.5l3 8.5"/><rect x="2" y="12" width="20" height="8" rx="3"/><path d="M6 16h.1m3.5 0h.1"/>',1.9);
export const sync = symbol('<path d="M6 18a5 5 0 0 1-.5-9.9 6.8 6.8 0 0 1 13 .6A4.8 4.8 0 0 1 18 18M12 20V10m-3.3 3.3L12 10l3.3 3.3"/>',2);
