import { afterEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import * as http from '@/native/echoHttp';
import { lookupDialogue } from '@/services/dialogueLookup';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { parseNeteaseLyrics } from '@/services/netease/lyrics';
import { activateMusicScope } from '@/services/providers/context';
import { alignDialogue, enrichDialogue } from '@/utils/dialogueAlignment';
import { applyDialogueRoles, assignDialogueRoles, prepareDialogue } from '@/utils/dialogueStage';
import type { ParsedLyrics, Song } from '@/types/music';

const song: Song = { title: '手心的蔷薇', artist: '林俊杰 / G.E.M.邓紫棋', id: '1', hash: 'abc',
  album: '', coverUrl: '', duration: 280 };
const jay = { ...song, title: '不该', artist: '周杰伦、张惠妹' };
const line = (text: string, startMs: number) => ({ text, startMs, endMs: startMs + 3000 });
const rows = (...texts: string[]) => texts.map((text, i) => line(text, i * 4000));
const lyrics: ParsedLyrics = { source: 'kugou-krc', lines: rows('灯下', '夜空', '晨风'), hasTranslation: false, hasWordTiming: false };
const base = prepareDialogue(lyrics.lines, song);
const sides = (lines: ReturnType<typeof prepareDialogue>) => lines.map(l => l.side);

afterEach(() => {
  vi.restoreAllMocks();
  activateMusicScope('kugou', '');
});

describe('dialogue singer recognition', () => {
  it('ends a duet on the next alias and keeps unmarked lines with the same voice', () => {
    const source = rows('不该 - 周杰伦/张惠妹', 'Jay：', '甲', '乙', 'AMEI：', '丙', '合：', '丁', 'Jay∶戊', '己', 'aMEL：庚');
    const result = prepareDialogue(source, jay);
    expect(sides(result)).toEqual(['left','left','right','both','left','left','right']);
    expect(result.map(l => l.text).join('')).toBe('甲乙丙丁戊己庚');
    expect(result.every(l => l.tagged)).toBe(true);
  });

  it('handles unique surnames and preserves existing manual keys for previously visible labels', () => {
    const source = rows('林：甲', '乙', '邓：丙', '丁', '合：戊', '己', 'JJ：庚');
    const result = prepareDialogue(source, song);
    expect(sides(result)).toEqual(['left','left','right','right','both','both','left']);
    expect(result[0].roleKey).toBe(prepareDialogue(source)[0].roleKey);
    expect(prepareDialogue(source, { ...song, artist: '林甲、林乙' })[0].text).toBe('林：甲');
  });

  it('learns two recurring handles without swallowing ordinary punctuation', () => {
    const result = prepareDialogue(rows('Sky：甲', 'Fire：乙', '我说：明天', 'Sky：丙', 'Fire：丁'), jay);
    expect(sides(result)).toEqual(['left','right','right','left','right']);
    expect(result[2].text).toBe('我说：明天');
  });

  it('splits explicit inline changes without a second edition or timing the speaker label', () => {
    const words = [...'男：云女：雨合：风'].map((text,i) => ({ text, startMs: i * 250, durationMs: 200 }));
    const src = prepareDialogue([{ ...line('男：云女：雨合：风', 0), words }], song);
    const parts = enrichDialogue(src, {}, {});
    expect(parts.map(l => [l.text,l.startMs,l.side])).toEqual([
      ['云',0,'left'], ['雨',1250,'right'], ['风',2000,'both'],
    ]);
    expect(parts.flatMap(l => l.words?.map(w => w.text))).toEqual(['云','雨','风']);
  });

  it('splits a multi-singer line on its own clock, keeping edits and reset stable', () => {
    const words = [...'星月光'].map((text,i) => ({ text, startMs: 4000 + i * 750, durationMs: 500 }));
    const src = prepareDialogue([line('开头',0), { ...line('星月光',4000), words, translation: 'a' }], song);
    const ref = prepareDialogue([line('林：开头',100), line('林：星',4050), line('邓：月',4830), line('合：光',5600)], song);
    const plan = alignDialogue(src,ref);
    const show = (roles = {}) => applyDialogueRoles(enrichDialogue(src,plan,roles),roles);
    const split = show();
    expect(split.map(l => [l.index,l.startMs,l.side])).toEqual([
      [0,0,'left'], [1,4000,'left'], [2,4750,'right'], [3,5500,'both'],
    ]);
    expect(split.flatMap(l => l.words ?? [])).toEqual(words);
    expect(split.filter(l => l.translation)).toHaveLength(1);
    const whole = assignDialogueRoles({}, [src[1]], 'right');
    expect(sides(show(whole))).toEqual(['left','right']);
    expect(show(assignDialogueRoles(whole,[src[1]],'auto'))).toEqual(split);
    expect(show(assignDialogueRoles({},[split[2]],'left'))[2].side).toBe('left');
    expect(alignDialogue(base,ref)).toEqual({});
  });

  it('uses the exact NetEase companion without sending the song to other providers', async () => {
    const request = vi.spyOn(http,'nativeHttpRequest');
    const parsed = parseNeteaseLyrics({
      lrc: '[00:00]Jay∶云\n[00:04]雨\n[00:08]aMEL：风',
      yrc: '[0,900](0,900,0)云\n[4000,900](4000,900,0)雨\n[8000,900](8000,900,0)风',
    });
    const src = prepareDialogue(parsed.lines,jay);
    const plan = await lookupDialogue({ ...jay, platform: 'netease' },parsed,src,'id:1',()=>true);
    expect(sides(enrichDialogue(src,plan,{}))).toEqual(['left','left','right']);
    expect(parsed.lines[1].words?.[0].startMs).toBe(4000);
    expect(request).not.toHaveBeenCalled();
  });

  it('checks recording metadata, caches only assignments, and stops on scope changes', async () => {
    const data = new Map<string,unknown>();
    vi.spyOn(echoSystem,'kvGetJson').mockImplementation(async (k,v) => data.get(k) ?? v);
    vi.spyOn(echoSystem,'kvSetJson').mockImplementation(async (k,v) => { data.set(k,v); });
    const row = { id:1, song:song.title, singer:'林俊杰、G.E.M.邓紫棋', duration:280000, accesskey:'a' };
    const response = { status:200, body: JSON.stringify({ candidates:[{...row,id:2,duration:300000},row] }),
      headers:{},setCookies:[],url:'',bodyEncoding:'utf8' as const };
    const request = vi.spyOn(http,'nativeHttpRequest').mockResolvedValue(response);
    const download = vi.spyOn(kugouApi,'downloadLyric').mockResolvedValue({status:200,body:{
      content:Buffer.from('[00:00]林：灯下\n[00:04]夜空\n[00:08]邓：晨风').toString('base64'),
    }});
    const fetch = (s: Song) => lookupDialogue(s,lyrics,base,'hash:abc',()=>true);
    for (const s of [{ ...song, localFilePath:'/file' },{ ...song, isCloudTrack:true },{ ...song, platform:'netease' as const }]) {
      expect(await fetch(s)).toEqual({});
    }
    const plan = await fetch(song);
    expect(sides(enrichDialogue(base,plan,{}))).toEqual(['left','left','right']);
    expect(await fetch(song)).toEqual(plan);
    expect(download).toHaveBeenCalledExactlyOnceWith('1','a','krc');
    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...data.values()])).not.toContain('灯下');
    data.clear();
    request.mockImplementationOnce(async () => { activateMusicScope('netease','B'); return response; });
    expect(await fetch(song)).toEqual({});
    expect(download).toHaveBeenCalledTimes(1);
    expect(data.size).toBe(0);
  });
});
