import { createPinia } from 'pinia';
import { createRenderer, createSSRApp, ssrContextKey } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it, vi } from 'vitest';
import DesktopSongTable from '@/desktop/DesktopSongTable.vue';
import { sortPlaylistSongs } from '@/services/playback/playlistSnapshotCache';
import type { Song } from '@/types/music';
import { compareSongTitles } from '@/utils/songTitleSort';

function songs(titles: string[]): Song[] {
  return titles.map((title, i) => ({
    id: String(i), hash: '', title, artist: 'Artist', album: '', duration: 180, coverUrl: '',
  }));
}

describe('Mixed Chinese and Latin song titles', () => {
  it('interleaves pinyin initials and Latin letters without changing the playlist', () => {
    const input = songs(['水星记', 'Yellow', '《爱你》', 'ABCD', '晴天', '风', 'Blue', '咖啡', 'Jazz']);
    const expected = ['ABCD', '《爱你》', 'Blue', '风', 'Jazz', '咖啡', '晴天', '水星记', 'Yellow'];
    expect(sortPlaylistSongs(input, 'title').map(s => s.title)).toEqual(expected);
    expect(sortPlaylistSongs(input, 'artist').map(s => s.title)).toEqual(expected);
    expect(input[0].title).toBe('水星记');
  });

  it('orders titles within one letter by natural Latin order then pinyin, keeping equal keys stable', () => {
    const titles = ['水星記', 'Song 10', '🎵 山海', 'Ｓｏｎｇ ２', '失眠', 'song 2', '《Sea》'];
    expect(titles.sort(compareSongTitles)).toEqual([
      '《Sea》', 'Ｓｏｎｇ ２', 'song 2', 'Song 10', '🎵 山海', '失眠', '水星記',
    ]);
  });

  it('folds accents and puts numbers, symbols and blank titles after Z', () => {
    const titles = ['10年', ' ', 'Falling', '2年', 'Été', '走马', '★', '雨'];
    expect(titles.sort(compareSongTitles)).toEqual(['Été', 'Falling', '雨', '走马', '2年', '10年', '★', ' ']);
  });

  it('uses the same order for saved ascending and descending title columns', async () => {
    const input = songs(['水星记', 'ABCD', 'Yesterday', '爱你']);
    try {
      for (const dir of ['asc', 'desc']) {
        vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ column: 'title', dir }) });
        const app = createSSRApp(DesktopSongTable, { songs: input, sortPersistKey: 'mixed' });
        app.use(createPinia()).use(createRouter({ history: createMemoryHistory(), routes: [] }));
        const html = await renderToString(app);
        const ids = Array.from(html.matchAll(/data-song-key="(\d+)"/g), m => m[1]);
        expect(ids).toEqual(dir === 'asc' ? ['1', '3', '0', '2'] : ['2', '0', '3', '1']);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('queues the visible order, preserves the clicked duplicate, and can return to playlist order', () => {
    const renderer = createRenderer({
      createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
      insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
      parentNode: () => null, nextSibling: () => null,
    });
    const input = songs(['水星记', '水星记', 'ABCD', 'Yesterday']);
    const storage = { getItem: () => '{"column":"title","dir":"asc"}', removeItem: vi.fn() };
    vi.stubGlobal('localStorage', storage);
    const app = renderer.createApp({ ...DesktopSongTable, render: () => null }, {
      songs: input, sortPersistKey: 'mixed',
    }).use(createPinia()).use(createRouter({ history: createMemoryHistory(), routes: [] })).provide(ssrContextKey, {});
    try {
      const table = app.mount({}) as InstanceType<typeof DesktopSongTable>;
      expect(table.getPlaybackOrder()).toEqual({ songs: [input[2], input[0], input[1], input[3]], index: 0 });
      expect(table.getPlaybackOrder(1).index).toBe(2);
      table.resetSort();
      expect(storage.removeItem).toHaveBeenCalled();
      expect(table.getPlaybackOrder()).toEqual({ songs: input, index: 0 });
    } finally {
      app.unmount();
      vi.unstubAllGlobals();
    }
  });
});
