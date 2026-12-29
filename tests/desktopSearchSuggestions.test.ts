import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, ref } from 'vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { useDesktopShortcutLabels } from '@/desktop/useDesktopShortcutLabels';
import { useSearchSuggestions } from '@/desktop/useSearchSuggestions';
import { activateMusicScope } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import { useNetworkStore } from '@/stores/network';
import { useSettingsStore } from '@/stores/settings';
import type { Song } from '@/types/music';

const song: Song = { id: '1', hash: '', title: 'Satellite', artist: 'Test', album: 'Demo', duration: 180, coverUrl: '' };
const artist = { id: '2', name: song.artist, avatar: '', albumCount: 1, songCount: 2, fansCount: 3 };
const album = { id: '3', name: song.album, artist: song.artist, coverUrl: '' };
const playlist = { id: '4', globalCollectionId: '4', name: 'Mix', trackCount: 3, coverUrl: '' };
let scope: ReturnType<typeof effectScope>;

beforeEach(() => {
  setActivePinia(createPinia());
  scope = effectScope();
  vi.useFakeTimers();
});
afterEach(() => {
  scope.stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
  activateMusicScope('kugou', '');
});

function setup() {
  const catalog = getCatalog()!;
  const songs = vi.spyOn(catalog, 'searchSongs').mockResolvedValue({ songs: [song], total: 1 });
  const artists = vi.spyOn(catalog, 'searchArtists').mockResolvedValue([artist]);
  const albums = vi.spyOn(catalog, 'searchAlbums').mockResolvedValue([album]);
  const playlists = vi.spyOn(catalog, 'searchPlaylists').mockResolvedValue([playlist]);
  const query = ref('');
  const open = ref(true);
  const suggestions = scope.run(() => useSearchSuggestions(query, open))!;
  return { ...suggestions, query, open, songs, artists, albums, playlists };
}

describe('desktop search previews', () => {
  it('debounces edits, limits each category and keeps working when one source fails', async () => {
    const { query, results, songs, artists, albums, playlists, loading } = setup();
    songs.mockResolvedValueOnce({ songs: [song, song, song], total: 3 });
    artists.mockRejectedValueOnce(new Error('unavailable'));
    query.value = 'a';
    await vi.advanceTimersByTimeAsync(180);
    query.value = ' ab ';
    await vi.advanceTimersByTimeAsync(240);
    expect(songs).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    expect(songs).toHaveBeenCalledExactlyOnceWith('ab', 1, 2);
    expect(albums).toHaveBeenCalledOnce();
    expect(playlists).not.toHaveBeenCalled();
    expect(results.value).toEqual({ songs: [song, song], artists: [], albums: [album], playlists: [] });
    expect(loading.value).toBe(false);
  });

  it('drops late results on another edit, close, or an account change', async () => {
    const { query, open, results, songs, loading } = setup();
    let finish!: () => void;
    songs.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ songs: [{ ...song, title: 'outdated' }], total: 1 });
    }));
    query.value = 'old';
    await vi.advanceTimersByTimeAsync(250);
    expect(results.value.artists).toEqual([artist]);
    expect(loading.value).toBe(true);
    query.value = 'new';
    expect(results.value.artists).toEqual([]);
    await vi.advanceTimersByTimeAsync(250);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(results.value.songs).toEqual([song]);
    open.value = false;
    expect(results.value.songs).toEqual([]);
    open.value = true;
    activateMusicScope('kugou', 'other-user');
    await vi.advanceTimersByTimeAsync(500);
    expect(songs).toHaveBeenCalledTimes(2);
    expect(results.value.songs).toEqual([]);
  });

  it('avoids offline queries and only links to supported NetEase views', async () => {
    activateMusicScope('netease', 'demo');
    const { query, results, artists, albums, songs } = setup();
    useNetworkStore().setOnline(false);
    query.value = 'test';
    await vi.advanceTimersByTimeAsync(300);
    expect(songs).not.toHaveBeenCalled();
    useNetworkStore().setOnline(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(artists).not.toHaveBeenCalled();
    expect(albums).not.toHaveBeenCalled();
    expect(results.value).toEqual({ songs: [song], artists: [], albums: [], playlists: [playlist] });
    query.value = 'more';
    scope.stop();
    await vi.advanceTimersByTimeAsync(300);
    expect(songs).toHaveBeenCalledOnce();
  });
});

it('reads current shortcut overrides and formats them for the desktop platform', () => {
  const desktop = useDesktopStore();
  const settings = useSettingsStore();
  const { shortcut, withShortcut } = useDesktopShortcutLabels();
  desktop.windowState.platform = 'macos';
  expect(shortcut('focusPageFilter')).toBe('⌘ + F');
  expect(shortcut('locateCurrent')).toBe('⌘ + L');
  expect(shortcut('historyBack')).toBe('⌥ + ←');
  settings.desktopCustomShortcuts.focusSearch = 'Mod+Shift+F';
  expect(shortcut('focusSearch')).toBe('⌘ + ⇧ + F');
  desktop.windowState.platform = 'windows';
  expect(shortcut('focusSearch')).toBe('Ctrl + Shift + F');
  settings.desktopCustomShortcuts.next = 'Alt+N';
  expect(withShortcut('Next', 'next')).toBe('Next (Alt + N)');
  settings.desktopGlobalShortcuts = false;
  expect(withShortcut('Next', 'next')).toBe('Next');
  expect(shortcut('focusPageFilter')).toBe('');
});
