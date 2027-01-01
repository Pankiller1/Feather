import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createFeed, useDiscoveryStore } from '@/phone/discovery';
import { kugouApi } from '@/services/kugou/kugouEngine';
import type { Song } from '@/types/music';

const song = (id: string): Song => ({ id, title:id, hash:id, artist:'Artist', coverUrl:'', album:'', duration:180 });

describe('Android home recommendations', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(kugouApi, 'getTopPlaylists').mockResolvedValue([
      { name:'List', id:'1', globalCollectionId:'1', coverUrl:'', trackCount:3 },
    ]);
    vi.spyOn(kugouApi, 'getEverydayRecommend').mockResolvedValue([song('daily')]);
    vi.spyOn(kugouApi, 'getPersonalFm').mockResolvedValue([song('fm')]);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('only loads public playlists as a guest', async () => {
    const home = useDiscoveryStore();
    home.start('');
    await vi.waitFor(() => expect(home.featured.rows).toHaveLength(1));
    expect(kugouApi.getPersonalFm).not.toHaveBeenCalled();
    expect(kugouApi.getEverydayRecommend).not.toHaveBeenCalled();
  });

  it('keeps a manual refresh pending until the last section settles, even when another fails', async () => {
    const home = useDiscoveryStore();
    home.start('A');
    await vi.waitFor(() => expect(home.daily.pending).toBe(false));
    let finish!: (rows:Song[]) => void;
    vi.mocked(kugouApi.getEverydayRecommend).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    vi.mocked(kugouApi.getPersonalFm).mockRejectedValueOnce(new Error('offline'));
    const done = vi.fn();
    const refresh = home.refresh().then(done);
    await vi.waitFor(() => expect(home.radio.failed).toBe(true));
    expect(home.radio.rows).toEqual([song('fm')]);
    expect(done).not.toHaveBeenCalled();
    finish([song('fresh')]);
    await refresh;
    expect(home.daily.rows).toEqual([song('fresh')]);
    expect(done).toHaveBeenCalledOnce();
  });

  it('drops late results across account switches, with independent failures', async () => {
    let finish!: (songs: Song[]) => void;
    const old = new Promise<Song[]>(resolve => { finish = resolve; });
    vi.mocked(kugouApi.getEverydayRecommend).mockReturnValueOnce(old);
    vi.mocked(kugouApi.getPersonalFm).mockRejectedValue(new Error('offline'));
    const home = useDiscoveryStore();
    home.start('A');
    home.start('B');
    await vi.waitFor(() => expect(home.daily.rows).toEqual([song('daily')]));
    finish([song('old')]);
    await old;
    expect(home.daily.rows).toEqual([song('daily')]);
    expect(home.radio.failed).toBe(true);
    expect(home.featured.rows).toHaveLength(1);
    home.start('');
    expect(home.daily.rows).toEqual([]);
  });

  it('refreshes only daily tracks once when the calendar date changes', async () => {
    const home = useDiscoveryStore();
    home.start('A');
    const tomorrow = new Date(home.date);
    tomorrow.setDate(tomorrow.getDate() + 1);
    home.checkDate(tomorrow);
    home.checkDate(tomorrow);
    expect(kugouApi.getEverydayRecommend).toHaveBeenCalledTimes(2);
    expect(kugouApi.getPersonalFm).toHaveBeenCalledTimes(1);
  });

  it('retries the same page, keeps earlier results and stops after a repeated page', async () => {
    const load = vi.fn<(page: number) => Promise<Song[]>>()
      .mockResolvedValueOnce([song('a')])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([song('a'), song('b')]);
    const feed = createFeed(load);
    await feed.load();
    await feed.load(true);
    expect(feed.rows).toEqual([song('a')]);
    expect(feed.failed).toBe(true);
    await feed.load(true);
    await feed.load(true);
    expect(feed.rows).toEqual([song('a'), song('b')]);
    expect(load.mock.calls.flat()).toEqual([1,2,2,3]);
    expect(feed.more).toBe(false);
  });
});
