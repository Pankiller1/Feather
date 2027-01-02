import { lineKey, withoutPrefix, type DialogueLine, type DialogueRoles, type Side } from './dialogueStage';

type Cut = { word: number; side: Side };
export type DialoguePlan = Record<string, Cut[]>;

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Match across different line breaks, but cut only at real word boundaries
// on the playing track. Never borrow times or text from the other edition.
function tokens(line: DialogueLine) {
  const timed = line.words?.map(w => w.text).join('').trim() === line.text;
  const words = timed ? line.words! : [line];
  return words.flatMap((w, word) => Array.from(fold(w.text), char => ({
    char, word, timed, time: w.startMs, side: line.tagged ? line.side : undefined,
  })));
}

export function alignDialogue(base: DialogueLine[], reference: DialogueLine[]): DialoguePlan {
  const sides = new Set(reference.filter(l => l.tagged).map(l => l.side));
  if (!sides.has('left') || !sides.has('right')) return {};
  const pool = reference.flatMap(tokens);
  const plan: DialoguePlan = {};
  let cursor = 0;
  let matched = 0;
  for (const line of base) {
    const chars = tokens(line);
    if (!chars.length) continue;
    const hits: number[] = [];
    for (let i = cursor; i + chars.length <= pool.length; i++) {
      if (Math.abs(pool[i].time - chars[0].time) > 1500) continue;
      // With line-only LRC, compare onsets, not each syllable to the
      // (single) timestamp of an entire sentence.
      if (chars.every((c, j) => {
        const other = pool[i + j];
        return c.char === other.char && other.side &&
          (!c.timed || !other.timed || Math.abs(other.time - c.time) <= 2000);
      })) hits.push(i);
    }
    if (hits.length !== 1) continue;
    const [at] = hits;
    cursor = at + chars.length;
    matched++;
    if (line.tagged) continue;
    const cuts: Cut[] = [];
    for (const [j, c] of chars.entries()) {
      const side = pool[at+j].side!;
      if (side === cuts.at(-1)?.side) continue;
      if (j && (chars[j-1].word === c.word || c.time <= chars[j-1].time ||
          c.time >= Math.min(line.endMs, base[line.index+1]?.startMs ?? Infinity))) {
        cuts.length = 0;
        break;
      }
      cuts.push({ word: j ? c.word : 0, side });
    }
    if (cuts.length) plan[line.roleKey] = cuts;
  }
  // Reject live versions, covers and incidental shared refrains.
  return matched >= Math.max(2, base.length * .5) ? plan : {};
}

export function enrichDialogue(lines: DialogueLine[], plan: DialoguePlan, manual: DialogueRoles) {
  return lines.flatMap(line => {
    const cuts = line.turns ?? (line.tagged ? undefined : plan[line.roleKey]);
    if (!Array.isArray(cuts) || !cuts.length || (cuts.length > 1 && manual[line.roleKey]) ||
        cuts.some((c, i) => !c || !['left','right','both'].includes(c.side) || !Number.isInteger(c.word) ||
          (i ? c.word <= cuts[i-1].word || !line.words?.[c.word] : c.word !== 0))) return [line];
    if (cuts.length === 1) return [{ ...line, side: cuts[0].side }];
    return cuts.map(({ word, side }, i) => {
      const end = cuts[i+1]?.word;
      const words = withoutPrefix(line.words!.slice(word, end), line.turns?.[i].prefix ?? '')!;
      const startMs = i ? words[0].startMs : line.startMs;
      const text = words.map(w => w.text).join('').trim();
      return {
        ...line, side, words, text, startMs, roleKey: lineKey(startMs, text),
        endMs: end === undefined ? line.endMs : line.words![end].startMs,
        typingAt: i ? Infinity : line.typingAt,
        translation: i ? undefined : line.translation, romanization: i ? undefined : line.romanization,
      };
    });
  });
}
