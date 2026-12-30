import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { activateMusicScope } from '@/services/providers/context';
import { radioBatch } from '@/services/netease/catalog';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { useSettingsStore } from '@/stores/settings';
import NeteaseRoam from '@/desktop/netease/NeteaseRoam.vue';
import type { Song } from '@/types/music';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/netease/bridge', () => ({ requestNetease: request }));
vi.mock('@/services/playback/urlResolver', async original => ({
  ...await original<typeof import('@/services/playback/urlResolver')>(),
  resolvePlayableStream: vi.fn(async () => ({ url: 'https://test.invalid/song', sourceTag: 'test', quality: '320' })),
}));
vi.mock('@/services/playback/krcParser', async original => ({
  ...await original<typeof import('@/services/playback/krcParser')>(),
  fetchLyricsForSong: vi.fn(async () => ({ lines: [], source: 'none' })),
}));

const seed: Song = { id: '10', platform: 'netease', artist: 'A', title: 'Start', album: '', hash: '', duration: 196, coverUrl: '' };
const tracks = (ids: number[]) => ids.map(id => ({ id, name: 'Title ' + id, artists: [{ name: 'A' }], duration: 196000 }));
const mode = { kind: 'roam', mode: 'focus' } as const;
const saved = new Map<string, string>();
let pinia: ReturnType<typeof createPinia>;
let player: ReturnType<typeof usePlayerStore>;

beforeEach(() => {
  saved.clear();
  request.mockReset();
  __setMeluneRuntimeForTest('tauri', {
    invoke: async <T>(cmd: string, args?: Record<string, unknown>) => {
      const key = String(args?.key);
      if (cmd === 'echo_sys_kv_set') saved.set(key, String(args?.value));
      if (cmd === 'echo_sys_kv_get') return { value: saved.get(key) } as T;
      return undefined as T;
    },
    listen: async () => () => {},
    convertFileSrc: input => input,
  });
  pinia = createPinia();
  setActivePinia(pinia);
  activateMusicScope('netease', '7');
  useSettingsStore().locale = 'zh-CN';
  useNeteaseStore().profile = { userId: '7', nickname: 'A', avatar: '' };
  vi.spyOn(useUiStore(), 'showToast').mockImplementation(() => {});
  player = usePlayerStore();
});
afterEach(async () => {
  await player.suspendPlatformSession();
  __setMeluneRuntimeForTest(null);
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
});

describe('NetEase radio', () => {
  it('renders the selected station, filters unusable tracks and resumes the same mode after a switch', async () => {
    const [first] = tracks([1]);
    request.mockResolvedValueOnce({ data: [first, first, null, { ...first, id: 55, privilege: { st: -1 } }, ...tracks([2,3,4])] });
    await player.startNeteaseRadio(mode);
    expect(request).toHaveBeenCalledExactlyOnceWith('roam', { mode: 'focus' });
    expect(player.queue.map(s => s.id)).toEqual(['1','2','3','4']);
    expect(player.isPlaying).toBe(true);
    expect(player.currentSong).toMatchObject({ platform: 'netease', artist: 'A', duration: 196 });
    const page = await renderToString(createSSRApp(NeteaseRoam).use(pinia));
    expect(page).toContain('私人漫游');
    expect(page).toContain('Title 1');
    expect(page).toContain('Title 2');
    expect(page).toContain('data-netease-roam-mode="focus" aria-pressed="true"');
    await player.suspendPlatformSession();
    expect(player.neteaseRadio).toBeNull();
    await player.resumePlatformSession();
    expect(player.neteaseRadio).toEqual(mode);
    expect(player.currentSong?.id).toBe('1');
    expect(player.isPlaying).toBe(false);
    await player.playSong(seed);
    expect(player.neteaseRadio).toBeNull();
  });

  it('uses the liked collection and selected seed for Heartbeat, skipping repeats and malformed rows', async () => {
    vi.spyOn(useNeteaseLibraryStore(), 'loadPlaylists').mockResolvedValue([
      { id: '91', name: 'Liked', isFavorite: true, trackCount: 1, globalCollectionId: '91', coverUrl: '' },
    ]);
    request.mockResolvedValueOnce({ data: [null, ...tracks([10,11,11,12,13]).map(songInfo => ({ songInfo }))] });
    await player.startNeteaseRadio({ kind: 'heartbeat', seed });
    expect(request).toHaveBeenCalledExactlyOnceWith('heartbeat', { id: '10', playlist: '91' });
    expect(player.queue.map(s => s.id)).toEqual(['10','11','12','13']);
    expect(player.neteaseRadio).toEqual({ kind: 'heartbeat', playlist: '91' });
    expect(player.playMode).toBe('fm');
  });

  it('shares a boundary request with prefetch and never wraps to the start on an empty batch', async () => {
    let deliver!: (value: unknown) => void;
    request.mockResolvedValueOnce({ data: tracks([1]) })
      .mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }))
      .mockResolvedValue({ data: [] });
    await player.startNeteaseRadio(mode);
    const next = player.next();
    expect(request).toHaveBeenCalledTimes(2);
    deliver({ data: tracks([1,2]) });
    await next;
    expect(player.currentSong?.id).toBe('2');
    await player.next({ autoAdvance: true });
    expect(player.isPlaying).toBe(false);
    expect(player.currentSong?.id).toBe('2');
    expect(player.upcomingNextSong).toBeNull();
  });

  it('uses the Heartbeat tail for continuation and discards the response after exiting', async () => {
    let deliver!: (value: unknown) => void;
    request.mockResolvedValueOnce({ data: tracks([11, 12]).map(songInfo => ({ songInfo })) })
      .mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
    await player.startNeteaseRadio({ kind: 'heartbeat', seed, favoriteId: '91' });
    expect(request).toHaveBeenLastCalledWith('heartbeat', { id: '12', playlist: '91' });
    player.cyclePlayMode();
    deliver({ data: tracks([13, 14]).map(songInfo => ({ songInfo })) });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(player.playMode).toBe('sequence');
    expect(player.neteaseRadio).toBeNull();
    expect(player.queue.map(s => s.id)).toEqual(['10', '11', '12']);
  });

  it('ignores a slow response even after switching away and back to the same account', async () => {
    let deliver!: (value: unknown) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
    const pending = player.startNeteaseRadio(mode);
    activateMusicScope('kugou', '7');
    activateMusicScope('netease', '7');
    deliver({ data: tracks([11, 12, 13, 14]) });
    await pending;
    expect(player.queue).toEqual([]);
    expect(player.neteaseRadio).toBeNull();
  });

  it('keeps the old queue on errors, empty feeds, and a response superseded by manual playback', async () => {
    player.queue = [seed];
    player.currentIndex = 0;
    let deliver!: (value: unknown) => void;
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: [] })
      .mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
    await player.startNeteaseRadio(mode);
    await player.startNeteaseRadio(mode);
    expect(player.currentSong?.id).toBe(seed.id);
    const pending = player.startNeteaseRadio(mode);
    await player.playQueue([{ ...seed, id: '99' }]);
    deliver({ data: tracks([1,2,3]) });
    await pending;
    expect(player.currentSong?.id).toBe('99');
    expect(player.neteaseRadio).toBeNull();
    expect(player.radioLoading).toBe(false);
  });

  it('prompts guests and rejects a malformed station before contacting the catalog', async () => {
    useNeteaseStore().profile = null;
    await player.startNeteaseRadio(mode);
    expect(useNeteaseStore().loginOpen).toBe(true);
    await expect(radioBatch({ kind: 'heartbeat', playlist: '1,2' }, [seed])).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
