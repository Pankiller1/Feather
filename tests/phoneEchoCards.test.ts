import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bannerImage } from '@/desktop/echo/art';
import { usePhoneEchoArchive } from '@/desktop/echo/archive';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { useStatsStore } from '@/stores/stats';
import { echoSystem } from '@/native/echoSystem';
import { phoneEchoShelf } from '@/phone/echoCards';

describe('Android Echo Cards', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('uses a different offline panorama every month', () => {
    const images = Array.from({length:12}, (_,i) => decodeURIComponent(bannerImage('2027-'+String(i+1).padStart(2,'0'))));
    expect(new Set(images).size).toBe(12);
    for (const svg of images) {
      expect(svg).toContain('viewBox="0 0 360 98"');
      expect(svg).not.toMatch(/NaN|Infinity|undefined|href=/);
    }
    expect(images[0]).toContain('cx="258" cy="47" r="36"');
  });

  it('excludes desktop shards from previews, archives and annual rankings across month and account changes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027,0,15));
    const kv = new Map<string,unknown>();
    vi.spyOn(echoSystem,'kvGetJson').mockImplementation(async <T>(key:string,value:T) => kv.has(key)? kv.get(key) as T:value);
    vi.spyOn(echoSystem,'kvSetJson').mockImplementation(async (key,value) => {kv.set(key,JSON.parse(JSON.stringify(value)));});
    const pc = useStatsStore(createPinia());
    const pinia = createPinia();
    const stats = useStatsStore(pinia);
    const archive = usePhoneEchoArchive(pinia);
    const clock = useMonthlyReplayStore(pinia);
    const shelf = () => phoneEchoShelf(stats,clock.current,archive.sealed);
    const song = { id:'a', hash:'a', title:'One', artist:'A', coverUrl:'', album:'', duration:90 };
    await stats.hydrate('', 'kugou', true);
    pc.recordSongPlay(song);
    pc.recordSongPlay({...song,id:'b',hash:'b'},new Date(2026,11,31));
    await stats.mergePeerShards({pc:pc.exportOwnShard('pc','macos','replay')},'phone');
    await archive.hydrate();
    expect(shelf().cards).toHaveLength(0);
    stats.recordSongPlay(song);
    stats.addListeningDeltaSec(12);
    expect(stats.totalPlays).toBe(3);
    expect(shelf().cards.map(c => c.id)).toEqual(['2027-01','2027']);
    expect(shelf().open('2027').summary).toMatchObject({seconds:12,plays:1});
    vi.setSystemTime(new Date(2027,1,1));
    clock.refresh();
    await nextTick();
    expect(archive.sealed['2027-01'].plays).toBe(1);
    stats.recordSongPlay(song,new Date(2027,0,31));
    await nextTick();
    await archive.hydrate();
    expect(shelf().open('2027-01').ranking[0].count).toBe(2);
    expect(kv.has('echo.phone.cards.v1.guest')).toBe(true);
    await stats.hydrate('other','kugou',true);
    await archive.hydrate();
    expect(shelf().cards).toHaveLength(0);
  });
});
