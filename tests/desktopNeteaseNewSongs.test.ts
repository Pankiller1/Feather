import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, createSSRApp, ssrContextKey } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, expect, it, vi } from 'vitest';
import DesktopNewSongsView from '@/desktop/views/DesktopNewSongsView.vue';
import { requestNetease } from '@/services/netease/bridge';
import { activateMusicScope } from '@/services/providers/context';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import type { Song } from '@/types/music';

vi.mock('@/services/netease/bridge', () => ({ requestNetease: vi.fn() }));
const request = vi.mocked(requestNetease);

afterEach(() => {
  activateMusicScope('kugou', '');
  request.mockReset();
  vi.restoreAllMocks();
});

it('shares the releases header and shows All only on NetEase', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'new-songs', path: '/new-songs', component: DesktopNewSongsView },
  ] });
  await router.push('/new-songs');
  for (const platform of ['netease', 'kugou'] as const) {
    activateMusicScope(platform, '');
    const pinia = createPinia();
    setActivePinia(pinia);
    useSettingsStore().locale = 'zh-CN';
    const html = await renderToString(createSSRApp(DesktopNewSongsView).use(pinia).use(router));
    for (const label of ['data-desktop-playlist-hero', '新歌速递', '华语精选', '欧美新歌', '韩国新歌', '日本新歌']) {
      expect(html).toContain(label);
    }
    expect(html.includes('全部 · 全球新发行单曲')).toBe(platform === 'netease');
    expect(html.includes('华语精选 · 全球新发行单曲')).toBe(platform === 'kugou');
  }
});

it('keeps the latest region and plays only available tracks matching the page filter', async () => {
  activateMusicScope('netease', '');
  const pinia = createPinia();
  setActivePinia(pinia);
  const play = vi.spyOn(usePlayerStore(), 'playQueue').mockResolvedValue();
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'new-songs', path: '/new-songs', component: DesktopNewSongsView },
  ] });
  await router.push('/new-songs');
  let finish!: () => void;
  request.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ data: [{ id: 1, name: 'Late' }] });
  })).mockResolvedValueOnce({ data: [
    { id: 2, name: 'Other' }, { id: 3, name: 'Match', privilege: { st: -1 } },
    { id: 4, name: 'Track', album: { name: 'Match' } },
  ] });
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
    parentNode: () => null, nextSibling: () => null,
  });
  const app = renderer.createApp({ ...DesktopNewSongsView, render: () => null })
    .use(pinia).use(router).provide(ssrContextKey, {});
  const vm = app.mount({});
  const state = (vm.$ as unknown as { setupState: {
    switchRegion(area: number): void; filterQuery: string; loading: boolean;
    filteredSongs: Song[]; playAll(shuffle?: boolean): void;
  } }).setupState;
  try {
    state.switchRegion(96);
    await vi.waitFor(() => expect(state.loading).toBe(false), { interval: 1 });
    finish();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(request.mock.calls).toEqual([['newSongs', { area: 0 }], ['newSongs', { area: 96 }]]);
    state.filterQuery = 'match';
    expect(state.filteredSongs.map(s => s.id)).toEqual(['3', '4']);
    state.playAll();
    expect(play).toHaveBeenCalledWith([expect.objectContaining({ id: '4' })], 0, 'sequence');
    state.playAll(true);
    expect(play).toHaveBeenLastCalledWith([expect.objectContaining({ id: '4' })], undefined, 'shuffle');
  } finally {
    app.unmount();
  }
});
