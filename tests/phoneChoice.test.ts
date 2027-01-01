import { describe, expect, it } from 'vitest';
import { choicePlacement } from '@/phone/choice';

const screen = { width:360, top:36, bottom:759, left:12, right:12 };

describe('Android floating choices', () => {
  it('aligns settings to the trailing edge and opens above low controls', () => {
    const rect = { left:32, right:328, top:610, bottom:665 };
    expect(choicePlacement(rect,screen,248,190)).toMatchObject({ up:true, top:413, left:80 });
    expect(choicePlacement({ ...rect, top:105, bottom:160 },screen,248,190))
      .toMatchObject({ up:false, top:167, left:80 });
  });

  it('anchors both sort groups under the top-right menu on a small phone', () => {
    const rect = { left:264, right:308, top:31, bottom:75 };
    const box = choicePlacement(rect,{ ...screen,width:320,bottom:619 },232,257);
    expect(box).toMatchObject({ left:76, top:82, up:false });
    expect(box.maxHeight).toBeGreaterThanOrEqual(257);
  });

  it('keeps a scrollable list inside asymmetric cutouts in landscape', () => {
    const landscape = { width:720, top:28, bottom:298, left:54, right:34 };
    for (const top of [31,104,198,224]) {
      for (const right of [50,715]) {
        const box = choicePlacement({ left:right-44,right,top,bottom:top+44 },landscape,248,409);
        expect(box.left).toBeGreaterThanOrEqual(54);
        expect(box.left+248).toBeLessThanOrEqual(686);
        expect(box.top).toBeGreaterThanOrEqual(28);
        expect(box.top + box.maxHeight).toBeLessThanOrEqual(298);
        expect(box.maxHeight).toBeLessThan(409);
      }
    }
  });
});
