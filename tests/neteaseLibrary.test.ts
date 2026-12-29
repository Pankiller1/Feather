import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { activateMusicScope } from '@/services/providers/context';
import * as bridge from '@/services/netease/bridge';
import { neteaseCatalog } from '@/services/netease/catalog';
import { validPlaylistName } from '@/services/netease/library';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary, Song } from '@/types/music';

const song: Song = { platform: 'netease', id: '100', title: 'Fixture', hash: '', artist: 'Test', album: '', duration: 100, coverUrl: '' };
const own: PlaylistSummary = { id: '20', name: 'My list', globalCollectionId: '20', createUserId: '7', isOwner: true, coverUrl: '', trackCount: 2 };
const liked = { ...own, id: '10', name: 'Likes', isFavorite: true, isSystem: true };
const saved = { ...own, id: '30', createUserId: '2', isOwner: false };
const account = { userId: '7', nickname: 'Cloud', avatar: '' };
const api = vi.mocked(bridge.requestNetease);
vi.mock('@/services/netease/bridge', () => ({ requestNetease: vi.fn() }));
let library: ReturnType<typeof useNeteaseLibraryStore>;

beforeEach(() => {
  setActivePinia(createPinia());
  activateMusicScope('netease', '7');
  useNeteaseStore().profile = account;
  api.mockReset();
  vi.spyOn(neteaseCatalog, 'getUserPlaylists').mockResolvedValue([liked, own, saved]);
  library = useNeteaseLibraryStore();
});

afterEach(() => {
  useUiStore().clearToast();
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
});

describe('NetEase library writes', () => {
  it('gates ownership, protects special playlists and rejects other providers and local files', async () => {
    await library.loadPlaylists();
    for (const list of [liked, saved, { ...own, isSystem: true }, { ...own, createUserId: '8' }, { ...own, id: '20,30' }]) {
      expect(library.canManage(list)).toBe(false);
      library.openDelete(list);
      library.openRename(list);
      library.openRemove(list, song);
      expect(library.dialog).toBeNull();
    }
    for (const foreign of [{ ...song, platform: 'kugou' as const }, { ...song, localFilePath: '/music/test' }, { ...song, id: '0' }]) {
      library.openAdd(foreign);
      expect(library.dialog).toBeNull();
      await library.toggleLike(foreign);
    }
    await library.toggleSubscription(own);
    expect(api).not.toHaveBeenCalled();
  });

  it('creates a private list by default, preserves add intent and uses confirmed counts', async () => {
    await library.loadPlaylists();
    library.openAdd(song);
    library.openCreate();
    await library.submit({ name: '  ' });
    expect(library.dialogError).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
    api.mockResolvedValueOnce({ id: '99' });
    await library.submit({ name: '  New  ' });
    expect(api).toHaveBeenCalledWith('createPlaylist', { name: 'New', private: true });
    expect(library.dialog).toEqual({ kind: 'add', song });
    expect(library.canManage(library.playlists[0])).toBe(true);
    await library.submit({ id: liked.id });
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValue({ ok: true });
    await library.submit({ id: '99' });
    expect(api).toHaveBeenLastCalledWith('editPlaylistTracks', { id: '99', trackId: song.id, add: true });
    const list = library.playlists[0];
    expect(list.trackCount).toBe(1);
    library.openRemove(list, song);
    library.close();
    await library.submit();
    expect(api).toHaveBeenCalledTimes(2);
    library.openRemove(list, song);
    await library.submit();
    expect(api).toHaveBeenLastCalledWith('editPlaylistTracks', { id: '99', trackId: song.id, add: false });
    expect(library.playlists[0].trackCount).toBe(0);
    expect(library.lastChange).toEqual({ kind: 'tracks', id: '99' });
  });

  it('retains names and membership on rejection, requires delete confirmation and ignores duplicate submits', async () => {
    await library.loadPlaylists();
    library.openRename(own);
    api.mockResolvedValueOnce({ ok: false });
    await library.submit({ name: 'Rejected' });
    expect(library.playlists[1].name).toBe(own.name);
    expect(library.revision).toBe(0);
    expect(library.dialogError).toBeTruthy();
    api.mockResolvedValue({ ok: true });
    await Promise.all([library.submit({ name: 'New' }), library.submit({ name: 'Another' })]);
    expect(api).toHaveBeenCalledTimes(2);
    expect(library.playlists[1].name).toBe('New');
    library.openDelete(own);
    library.close();
    expect(api).toHaveBeenCalledTimes(2);
    library.openDelete(own);
    api.mockRejectedValueOnce('NETEASE_FORBIDDEN');
    await library.submit();
    expect(library.playlists).toHaveLength(3);
    expect(library.dialogError).toBeTruthy();
    await library.submit();
    expect(library.playlists).toHaveLength(2);
    expect(api).toHaveBeenLastCalledWith('deletePlaylist', { id: '20' });
  });

  it('confirms removal of saved playlists and leaves the original owner intact', async () => {
    api.mockResolvedValue({ ok: true });
    await library.toggleSubscription(saved);
    expect(library.dialog?.kind).toBe('unsubscribe');
    expect(api).not.toHaveBeenCalled();
    await library.submit();
    expect(library.isSubscribed(saved.id)).toBe(false);
    expect(api).toHaveBeenLastCalledWith('subscribePlaylist', { id: saved.id, subscribed: false });
    await library.toggleSubscription(saved);
    expect(api).toHaveBeenLastCalledWith('subscribePlaylist', { id: saved.id, subscribed: true });
    expect(library.isSubscribed(saved.id)).toBe(true);
    expect(library.canManage(saved)).toBe(false);
  });

  it('never guesses an unknown like state or retries an ambiguous write', async () => {
    await library.loadPlaylists();
    api.mockResolvedValueOnce({ ids: ['bad-id'] });
    await library.toggleLike(song);
    expect(api).toHaveBeenCalledTimes(1);
    expect(library.likesReady).toBe(false);
    api.mockResolvedValueOnce({ ids: ['100'] }).mockRejectedValueOnce('NETEASE_NETWORK');
    await library.toggleLike(song);
    expect(api).toHaveBeenLastCalledWith('setLiked', { id: '100', liked: false });
    expect(library.isLiked(song)).toBe(true);
    expect(library.likesReady).toBe(false);
    expect(library.playlists[0].trackCount).toBe(2);
    api.mockResolvedValueOnce({ ids: ['100'] }).mockResolvedValueOnce({ ok: true });
    await library.toggleLike(song);
    expect(library.isLiked(song)).toBe(false);
    expect(library.playlists[0].trackCount).toBe(1);
  });

  it('does not re-subscribe when a second client has already removed the saved playlist', async () => {
    await library.loadPlaylists();
    vi.mocked(neteaseCatalog.getUserPlaylists).mockResolvedValueOnce([own]);
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await library.toggleSubscription(saved);
    time.mockRestore();
    expect(api).not.toHaveBeenCalled();
    expect(library.isSubscribed(saved.id)).toBe(false);
    expect(library.dialog).toBeNull();
  });

  it('coalesces list reads and discards dialogs and stale responses on re-login', async () => {
    let release!: (lists: PlaylistSummary[]) => void;
    vi.mocked(neteaseCatalog.getUserPlaylists).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const reads = Promise.all([library.loadPlaylists(), library.loadPlaylists()]);
    expect(neteaseCatalog.getUserPlaylists).toHaveBeenCalledOnce();
    library.openDelete(own);
    activateMusicScope('netease', '7', true);
    release([own]);
    await reads;
    expect(library.dialog).toBeNull();
    expect(library.playlists).toEqual([]);
    await library.submit();
    expect(api).not.toHaveBeenCalled();
    await library.loadPlaylists();
    library.openAdd(song);
    useNeteaseStore().markExpired();
    expect(library.playlists).toEqual([]);
    expect(library.dialog).toBeNull();
    library.openCreate();
    expect(useNeteaseStore().loginOpen).toBe(true);
  });

  it('accepts 40 Unicode characters and rejects controls', () => {
    expect(validPlaylistName('🎧'.repeat(40))).toBe(true);
    expect(validPlaylistName('A'.repeat(41))).toBe(false);
    expect(validPlaylistName('a\nb')).toBe(false);
  });

  it('joins a new snapshot if the first read overlaps a successful edit', async () => {
    let finish!: (lists: PlaylistSummary[]) => void;
    vi.mocked(neteaseCatalog.getUserPlaylists)
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce([{ ...liked, trackCount: 3 }, own, saved]);
    const slow = library.loadPlaylists();
    api.mockResolvedValueOnce({ ids: [] }).mockResolvedValueOnce({ ok: true });
    await library.toggleLike(song);
    finish([liked, own, saved]);
    await slow;
    expect(library.playlistsReady).toBe(true);
    expect(library.playlists[0].trackCount).toBe(3);
  });

  it('expires an interrupted write without replaying the intent after login', async () => {
    const account = useNeteaseStore();
    library.openDelete(own);
    api.mockImplementationOnce(async () => {
      account.markExpired();
      throw new Error('NETEASE_AUTH');
    });
    await library.submit();
    expect(account.loginOpen).toBe(true);
    expect(library.dialog).toBeNull();
    expect(library.busy).toBe(false);
    account.expired = false;
    activateMusicScope('netease', '7', true);
    await library.submit();
    expect(api).toHaveBeenCalledTimes(1);
  });
});
