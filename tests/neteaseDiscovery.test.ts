import { createPinia, setActivePinia } from 'pinia';
import { effectScope } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browseRequest, loadBrowsePage } from '@/desktop/netease/browse';
import { useNeteaseBrowsePage } from '@/desktop/netease/useNeteaseBrowsePage';
import { echoSystem } from '@/native/echoSystem';
import { requestNetease } from '@/services/netease/bridge';
import { dailyCategories, firstListen, newSongs, saveCategory, stylePreferences } from '@/services/netease/discovery';
import { createNeteaseReporter } from '@/services/netease/reporting';
import { activateMusicScope } from '@/services/providers/context';
import { useNeteaseStore } from '@/stores/netease';
import { useUiStore } from '@/stores/ui';
import { createListeningClock } from '@/utils/listeningHistory';
import type { Song } from '@/types/music';

vi.mock('@/services/netease/bridge', () => ({ requestNetease: vi.fn() }));
const request = vi.mocked(requestNetease);
const route = (name: string, query = {}) => browseRequest({ name, params: {}, query });
const track = { id: 31, name: 'Track', dt: 180000, ar: [{ name: 'Artist' }] };
const song: Song = { platform: 'netease', id: '31', title: 'Track', artist: 'Artist', album: '', duration: 180, hash: '', coverUrl: '' };

beforeEach(() => {
  setActivePinia(createPinia());
  activateMusicScope('netease', '8');
  useNeteaseStore().profile = { userId: '8', nickname: 'A', avatar: '' };
});
afterEach(() => {
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
  request.mockReset();
});

describe('NetEase discovery', () => {
  it('prefers personalized playlists and keeps public recommendations available on failure', async () => {
    const item = { id: 1, name: 'List', picUrl: 'https://p1.music.126.net/cover' };
    request.mockResolvedValueOnce({ recommend: [item] })
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ result: [item] });
    expect(await loadBrowsePage(route('home'), true)).toMatchObject({
      personalized: true, playlists: [{ id: '1', coverUrl: item.picUrl }],
    });
    expect(await loadBrowsePage(route('home'), true)).toMatchObject({ playlists: [{ id: '1' }] });
    expect(request.mock.calls.map(([op]) => op)).toEqual(['dailyPlaylists', 'dailyPlaylists', 'recommend']);
  });

  it('loads public charts as playlists with ranked previews, skipping duplicate and invalid IDs', async () => {
    activateMusicScope('netease', '');
    request.mockResolvedValueOnce({ list: [
      { id: 12, name: 'Chart', trackCount: 100, updateFrequency: 'Weekly',
        coverImgUrl: '//p1.music.126.net/cover', tracks: ['A','B','C','D'].map(first => ({ first, second: 'Artist' })) },
      { id: '12', name: 'Duplicate' }, null, { id: '1,2', name: 'Invalid' },
      { id: 13, name: 'Another', coverImgUrl: 'https://invalid.test/image' },
    ] });
    const { charts } = await loadBrowsePage(route('rankings'), false);
    expect(request).toHaveBeenCalledExactlyOnceWith('toplist');
    expect(charts).toMatchObject([
      { id: '12', globalCollectionId: '12', trackCount: 100, coverUrl: 'https://p1.music.126.net/cover',
        update: 'Weekly', preview: ['A','B','C'].map(title => ({ title, artist: 'Artist' })) },
      { id: '13', coverUrl: '', preview: [] },
    ]);
    request.mockResolvedValueOnce({ list: null });
    await expect(loadBrowsePage(route('rankings'), false)).rejects.toThrow('NETEASE_INVALID');
  });

  it('keeps new releases public and skips private calls when signed out', async () => {
    activateMusicScope('netease', '');
    request.mockResolvedValueOnce({ data: [null, {
      id: 31, name: 'Track', duration: 180000, artists: [{ name: 'Artist' }],
      album: { name: 'Album', picUrl: '//p1.music.126.net/cover' }, privilege: { st: -1 },
    }] });
    expect(await newSongs(0)).toMatchObject([
      { ...song, album: 'Album', coverUrl: 'https://p1.music.126.net/cover', isGray: true },
    ]);
    expect(request).toHaveBeenCalledWith('newSongs', { area: 0 });
    for (const name of ['desktop-replay', 'daily']) {
      expect(await loadBrowsePage(route(name), false)).toEqual({});
    }
    await expect(firstListen('31')).rejects.toThrow('NETEASE_AUTH');
    await expect(stylePreferences()).rejects.toThrow('NETEASE_AUTH');
    expect(request).toHaveBeenCalledOnce();
  });

  it('normalizes preferences and loads daily style songs separately from the default list', async () => {
    request.mockResolvedValueOnce({ tags: [{ tagName: 'Jazz', ratio: '23%' }, {}] })
      .mockResolvedValueOnce({ data: { songs: [track] } });
    expect(await stylePreferences()).toEqual([{ name: 'Jazz', ratio: '23%' }]);
    expect(await loadBrowsePage(route('daily', { tab: 'style' }), true)).toMatchObject({ songs: [song] });
    expect(request.mock.calls.map(([op]) => op)).toEqual(['stylePreference', 'categorySongs']);
  });

  it('reads NetEase categorys and tagVOList without inferring saved preferences', async () => {
    request.mockResolvedValueOnce({ data: { categorys: [
      { categoryId: 1, categoryName: 'Scene A', tagVOList: [
        { categoryId: 1, tagId: 11, tagName: 'Pop' }, { tagName: 'Missing ID' },
      ] },
      { categoryId: 2, categoryName: 'Scene B', tagVOList: [
        { categoryId: 2, tagId: 22, tagName: 'Jazz' },
      ] },
    ] } });
    const groups = await dailyCategories();
    expect(groups).toEqual([
      { id: '1', name: 'Scene A', selected: false, tags: [{ id: '11', name: 'Pop', selected: false }] },
      { id: '2', name: 'Scene B', selected: false, tags: [{ id: '22', name: 'Jazz', selected: false }] },
    ]);
    await expect(saveCategory(groups[0], ['22'])).rejects.toThrow('NETEASE_INVALID');
    expect(request).toHaveBeenCalledExactlyOnceWith('categoryConfigs', {});
  });

  it('only submits explicitly selected, available tags and propagates failed saves', async () => {
    request.mockResolvedValueOnce({ data: {
      categoryList: [{ categoryId: 3, categoryName: 'Scene', tags: [{ tagId: 7, tagName: 'Jazz' }, { id: 9, name: 'Pop' }] }],
      userConfig: { categoryId: 3, tagIds: [7] },
    } });
    const [group] = await dailyCategories();
    expect(group).toMatchObject({ selected: true, tags: [{ id: '7', selected: true }, { id: '9', selected: false }] });
    for (const ids of [[], ['7', '7'], ['42']]) await expect(saveCategory(group, ids)).rejects.toThrow('NETEASE_INVALID');
    expect(request).toHaveBeenCalledOnce();
    request.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    await expect(saveCategory(group, ['9'])).rejects.toThrow('NETEASE_REJECTED');
    await saveCategory(group, ['7', '9']);
    expect(request).toHaveBeenLastCalledWith('saveCategory', { category: '3', tags: '7,9' });
  });

  it('changes a daily row only after confirmed feedback and ignores responses from a prior session', async () => {
    const scope = effectScope();
    const router = createRouter({ history: createMemoryHistory(), routes: [] });
    vi.spyOn(useUiStore(), 'showToast').mockImplementation(() => {});
    const page = scope.run(() => useNeteaseBrowsePage(route('daily'), router))!;
    try {
      request.mockResolvedValueOnce({ data: { dailySongs: [track] } })
        .mockResolvedValueOnce({ ok: false })
        .mockResolvedValueOnce({ ok: true, replacement: { ...track, id: 32 } })
        .mockResolvedValueOnce({ ok: true });
      await page.load();
      await page.dislike(song);
      expect(page.result.value.songs?.[0].id).toBe('31');
      await page.dislike(song);
      expect(page.result.value.songs?.[0].id).toBe('32');
      const pending = page.dislike(page.result.value.songs![0]);
      activateMusicScope('netease', '9');
      await pending;
      expect(page.result.value.songs?.[0].id).toBe('32');
    } finally {
      scope.stop();
    }
  });

  it('requests the current user’s weekly and all-time records and preserves play counts', async () => {
    request.mockResolvedValue({ records: [{ song: track, playCount: 8 }, { song: {} }] });
    for (const period of ['week', 'all']) {
      const data = await loadBrowsePage(route('desktop-replay', { period }), true);
      expect(data).toMatchObject({ songs: [song], plays: { '31': 8 } });
      expect(request).toHaveBeenLastCalledWith('listeningRecord', { weekly: period === 'week' });
    }
  });

  it('shows only available memory fields and discards invalid timestamps', async () => {
    request.mockResolvedValueOnce({ date: '2025-01-02', likedOn: '2025-01-03', count: 12 })
      .mockResolvedValueOnce({ timestamp: 1, count: -1 });
    expect(await firstListen('31')).toEqual({ date: '2025-01-02', likedOn: '2025-01-03', plays: 12 });
    expect(await firstListen('32')).toEqual({ date: '', plays: 0, likedOn: '' });
  });
});

describe('NetEase playback reporting', () => {
  it('opts in per account, never backfills a partial play and reports once per qualified play', async () => {
    const read = vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValue(false);
    const write = vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    request.mockResolvedValue({ ok: true });
    const reporter = createNeteaseReporter();
    await reporter.restore();
    const clock = createListeningClock();
    function listen(start: number, end: number) {
      for (let i = start; i <= end; i++) {
        const tick = clock.sample(i * 1000, i * 1000, 180000);
        if (tick) reporter.sample(song, tick);
      }
    }
    listen(0, 25);
    await reporter.toggle();
    expect(write).toHaveBeenCalledWith('player.scrobble.v1:netease:user:8', true);
    listen(26, 40);
    expect(request).not.toHaveBeenCalled();
    clock.reset();
    listen(0, 29);
    expect(request).not.toHaveBeenCalled();
    listen(30, 45);
    expect(request).toHaveBeenCalledWith('scrobble', { id: '31', seconds: 30 });
    activateMusicScope('netease', '9');
    clock.reset();
    listen(0, 40);
    await reporter.restore();
    expect(read).toHaveBeenLastCalledWith('player.scrobble.v1:netease:user:9', false);
    expect(reporter.enabled.value).toBe(false);
    expect(request).toHaveBeenCalledOnce();
  });

  it('fails closed after a failed opt-in and excludes local files and other platforms', async () => {
    vi.spyOn(echoSystem, 'kvSetJson').mockRejectedValueOnce(new Error('storage')).mockResolvedValue();
    const reporter = createNeteaseReporter();
    const tick = { started: true, qualified: true, seconds: 2 };
    await expect(reporter.toggle()).rejects.toThrow('storage');
    expect(reporter.enabled.value).toBe(false);
    reporter.sample(song, tick);
    await reporter.toggle();
    reporter.sample({ ...song, localFilePath: '/test' }, tick);
    reporter.sample({ ...song, platform: 'kugou' }, tick);
    await reporter.toggle();
    reporter.sample(song, tick);
    expect(request).not.toHaveBeenCalled();
  });
});
