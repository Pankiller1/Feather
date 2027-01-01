import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createSSRApp, h, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { echoSystem } from '@/native/echoSystem';
import { activateMusicScope } from '@/services/providers/context';
import { useStatsStore } from '@/stores/stats';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { createEmptyMonthlyBucket } from '@/utils/monthlyReport';
import { addListenedTrack } from '@/utils/listeningHistory';
import { resolveReplaySong } from '@/utils/replayPeriod';
import { useEchoArchive } from '@/desktop/echo/archive';
import { buildEdition, captureMonth, readMonths, shelfGroups } from '@/desktop/echo/report';
import { sampleMonths } from '@/desktop/echo/sample';
import { coverImage } from '@/desktop/echo/art';
import { travelFrames, turnFrames } from '@/desktop/echo/motion';
import { navGroups, sidebarPreferences } from '@/desktop/sidebarLayout';
import EchoLeaf from '@/desktop/echo/EchoLeaf.vue';

const song = { id:'15', platform:'netease' as const, hash:'', title:'Blue', artist:'A',
  album:'First', duration:188, coverUrl:'https://example.org/a.jpg', resolvedUrl:'https://example.org/?secret' };
const bucket = (seconds: number) => ({ ...createEmptyMonthlyBucket(), plays:1, seconds });
const saved = new Map<string,unknown>();

describe('Echo Cards',()=>{
  beforeEach(()=>{
    saved.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027,0,12,10));
    setActivePinia(createPinia());
    vi.spyOn(echoSystem,'kvGetJson').mockImplementation(async <T>(key:string, fallback:T) =>
      saved.has(key) ? saved.get(key) as T : fallback);
    vi.spyOn(echoSystem,'kvSetJson').mockImplementation(async (key,value)=>{saved.set(key,JSON.parse(JSON.stringify(value)));});
  });
  afterEach(()=>{
    activateMusicScope('kugou','');
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(['kugou','netease'] as const)('keeps the %s module independently pinnable and hideable',platform=>{
    const pref = sidebarPreferences(platform,{pinned:['echo-cards','echo-cards']});
    const groups = navGroups(pref.order,pref.pinned);
    expect(groups.pinned).toEqual(['echo-cards']);
    expect(groups.library).toContain(platform==='netease'?'record':'replay');
    expect(sidebarPreferences(platform,{hidden:['echo-cards']}).hidden).toEqual(['echo-cards']);
  });

  it('never freezes playback credentials, never doubles peer counts, and can resolve NetEase IDs',()=>{
    const refs = { '15':addListenedTrack(undefined,song,2,new Date(2026,11,13)) };
    const input = bucket(210);
    input.songs['15']={key:'15',count:4,title:'Blue',artist:'A',coverUrl:'',lastPlayedAt:10};
    const m = captureMonth('2026-12', input, refs);
    expect(m.songs['15']).toMatchObject({ count:4,coverUrl:song.coverUrl });
    expect(captureMonth('2026-12',input,{},m.songs).songs['15'].coverUrl).toBe(song.coverUrl);
    expect(JSON.stringify(m)).not.toContain('secret');
    expect(m.first?.key).toBe('15');
    expect(m.repeat).toEqual({key:'15',count:2});
    expect(resolveReplaySong(m.songs['15'],refs,new Map())?.platform).toBe('netease');
    expect(readMonths({'2026-12':m})['2026-12']).toEqual(m);
  });

  it('seals completed months, keeps previews live, and only applies larger late syncs on request',async()=>{
    const stats = useStatsStore();
    stats.monthly = { '2026-12':bucket(180),'2027-01':bucket(90) };
    const cards = useEchoArchive();
    await cards.hydrate();
    expect(cards.ready).toBe(true);
    expect(Object.keys(cards.sealed)).toEqual(['2026-12']);
    stats.monthly['2026-12'].seconds=270;
    stats.songs={};
    await nextTick();
    expect(cards.updates).toEqual(['2026-12']);
    expect(cards.sealed['2026-12'].seconds).toBe(180);
    await cards.update('2026-12');
    expect(buildEdition('2026',cards.sealed,'2027-01').summary.seconds).toBe(270);
    vi.setSystemTime(new Date(2027,1,1));
    useMonthlyReplayStore().refresh();
    await nextTick();
    expect(cards.sealed['2027-01'].seconds).toBe(90);
    stats.monthly={};
    await cards.hydrate();
    expect(Object.keys(cards.sealed)).toEqual(['2026-12','2027-01']);
    activateMusicScope('netease','15');
    expect(cards.ready).toBe(false);
    await stats.hydrate('15','netease');
    await cards.hydrate();
    expect(cards.sealed).toEqual({});
    activateMusicScope('kugou','');
    await stats.hydrate('');
    await cards.hydrate();
    expect(cards.sealed['2026-12'].seconds).toBe(270);
  });

  it('allows a failed archive write to be retried without losing the snapshot',async()=>{
    useStatsStore().monthly={'2026-12':bucket(50)};
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('full'));
    const archive = useEchoArchive();
    await archive.hydrate();
    expect(archive.failed).toBe(true);
    await archive.retry();
    expect(archive.failed).toBe(false);
    expect(saved.has('echo.cards.v1')).toBe(true);
  });

  it('keeps the annual month strip aligned with the months a recording was heard',()=>{
    const data = sampleMonths();
    delete data['2026-04'];
    delete data['2026-08'];
    const year = buildEdition('2026',data,'2027-01');
    expect(year.companion.count).toBe(10);
    expect(year.companionMonths).toEqual([true,true,true,false,true,true,true,false,true,true,true,true]);
    expect(year.activity).toHaveLength(12);
    expect(year.favorites).toHaveLength(10);
    expect(data['2026-01'].first?.key).toBe(year.first?.track.key);
  });

  it('keeps sparse months readable, including leap days and years with missing months',()=>{
    const data = { '2024-02':bucket(1),'2024-09':bucket(20),'2023-02':bucket(14) };
    const month = buildEdition('2024-02',data,'2025-01');
    expect(month.pages).toEqual(['cover','time','back']);
    expect(month.activity).toHaveLength(29);
    const year = buildEdition('2024',data,'2025-01');
    expect(year.comparison?.months).toEqual(['02']);
    expect(year.favorites.map(f=>f.month)).toEqual(['2024-02','2024-09']);
    expect(shelfGroups(data,'2024-08')[0].ids).toEqual(['2024','2024-02']);
  });

  it('draws 13 distinct offline covers and personalizes them from activity',()=>{
    const months=sampleMonths();
    const ids=shelfGroups(months,'2027-01')[0].ids;
    expect(ids).toHaveLength(13);
    const art=ids.map(id=>decodeURIComponent(coverImage(id,[0,600])));
    expect(new Set(art).size).toBe(13);
    for(const svg of art) {
      expect(svg).toContain('viewBox="0 0 360 640"');
      expect(svg).not.toMatch(/NaN|Infinity|<script|href=/);
    }
    expect(coverImage('2026-12',[0,600])).not.toBe(coverImage('2026-12',[600,0]));
  });

  it('renders every annual chapter, including the playable track list and export action',async()=>{
    const edition=buildEdition('2026',sampleMonths(),'2027-01');
    const router=createRouter({ history:createMemoryHistory(),routes:[{path:'/',component:EchoLeaf}] });
    const catalog={resolve:()=>song,play:vi.fn()};
    const app=createSSRApp({render:()=>edition.pages.map((_,index)=>h(EchoLeaf,{edition,index,catalog,cover:'cover',sample:false}))});
    const html=await renderToString(app.use(createPinia()).use(router));
    expect(html).toContain(song.coverUrl);
    expect(html).toContain('class="ending"');
    expect(html).toContain('class="months"');
    expect(html).toContain('class="rank"');
    expect(edition.favorites).toHaveLength(12);
    expect(edition.pages).toContain('companion');
    expect(edition.pages).not.toContain('compare');
  });

  it('flips in opposite directions and tucks the sheet underneath at the edge',()=>{
    for(const dir of [1,-1] as const){
      const frames = turnFrames(dir,320,300);
      expect(frames[0].zIndex).toBe('2');
      expect(frames.at(-1)?.zIndex).toBe('0');
      expect(frames.at(-1)?.transform).toContain('rotateY('+(-dir*180)+'deg)');
      expect(frames.at(-1)?.transform).toContain('translateX('+(-dir*160)+'px)');
      expect(frames.at(-1)?.transform).toContain('translate('+(-dir*160)+'px,0px)');
      expect(Math.max(...frames.map(frame=>frame.light))).toBeGreaterThan(.99);
    }
    const a={x:10,y:33,width:120,height:210} as DOMRect;
    const b={x:100,y:51,width:360,height:640} as DOMRect;
    expect(travelFrames(a,b,true,false).at(0)).toEqual(travelFrames(a,b,true,true).at(-1));
  });
});
