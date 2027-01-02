import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { usePlayerStore } from '@/stores/player';
import { usePlaylistsStore } from '@/stores/playlists';
import { useAccountsStore } from '@/stores/accounts';
import { useUiStore } from '@/stores/ui';
import { echoSystem } from '@/native/echoSystem';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { queueMatches } from '@/phone/queue';
import { rememberQuery, useSearchHistory, type RecentQuery } from '@/phone/searchHistory';
import { sameRecording, canRemoveSong } from '@/phone/songActions';
import type { PlaylistSummary, Song } from '@/types/music';

const song = (id:string):Song => ({
  id, title:id, artist:'Blue Sky', album:'春天', hash:'Hash'+id, coverUrl:'', duration:180,
});
const list:PlaylistSummary = { name:'周末', id:'g', listId:'42', globalCollectionId:'g', trackCount:2, coverUrl:'', isOwner:true };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('手机歌单与搜索', () => {
  it('uses all search terms and retains original positions even for duplicate titles', () => {
    const tracks = [song('A'), song('B'), { ...song('B'), artist:'Yellow' }];
    expect(queueMatches([0,1,2], tracks, '  b   SKY 春天 ')).toEqual([0,1]);
    expect(queueMatches([0,1,2], tracks, 'B yellow')).toEqual([2]);
    expect(queueMatches([0,1,2], tracks, '   ')).toEqual([0,1,2]);
  });
  it('matches recording hashes across search and playlist IDs without crossing catalogs', () => {
    expect(sameRecording(song('A'), { ...song('a'), id:'99' })).toBe(true);
    expect(sameRecording(song('A'), { ...song('A'), platform:'netease' })).toBe(false);
    expect(sameRecording(song('A'), { ...song('A'), hash:'different' })).toBe(false);
    expect(sameRecording(song('A'), null)).toBe(false);
  });
  it('keeps ten distinct final queries and remembers the latest search category', () => {
    let rows:RecentQuery[] = [];
    for (let i=0; i<12; i++) rows = rememberQuery(rows,'Listen '+i,false);
    rows = rememberQuery(rows,' LISTEN  3 ',true);
    expect(rows[0]).toEqual({term:'LISTEN 3', byList:true});
    expect(rows).toHaveLength(10);
    expect(rows.at(-1)?.term).toBe('Listen 2');
    expect(rememberQuery(rows,' ',true)).toBe(rows);
  });
  it('isolates local history and clears only the active account', () => {
    const storage = new Map();
    vi.stubGlobal('localStorage',{ getItem:(k:string) => storage.get(k), setItem:(k:string,v:string) => storage.set(k,v), removeItem:(k:string) => storage.delete(k) });
    setActivePinia(createPinia());
    const accounts = useAccountsStore();
    accounts.accounts = [{userid:'a',token:'a'},{userid:'b',token:'b'}] as typeof accounts.accounts;
    accounts.activeUserId = 'a';
    const a = useSearchHistory();
    a.save([{ term:'A', byList:false }]);
    accounts.activeUserId = 'b';
    const b = useSearchHistory();
    expect(b.rows.value).toEqual([]);
    b.save([{ term:'B', byList:true }]);
    b.save([]);
    expect(storage.size).toBe(1);
    expect(a.rows.value[0].term).toBe('A');
  });
  it('restricts removal to personal playlists with usable song identity', () => {
    expect(canRemoveSong(list,song('A'))).toBe(true);
    expect(canRemoveSong({...list,isFavorite:true,isSystem:true},song('A'))).toBe(true);
    for (const meta of [{isOwner:false},{isSystem:true},{listId:''},{collectedAlbumId:'5'}]) {
      expect(canRemoveSong({...list,...meta},song('A'))).toBeFalsy();
    }
    expect(canRemoveSong(list,{...song('A'),hash:''})).toBe(false);
  });
  it('does not mutate a playlist when cloud removal fails', async () => {
    setActivePinia(createPinia());
    const accounts = useAccountsStore();
    accounts.accounts = [{userid:'me',token:'test'}] as typeof accounts.accounts;
    const lists = usePlaylistsStore();
    lists.playlists = [{...list}];
    const before = lists.playlistMutationSeq;
    vi.spyOn(kugouApi,'removeTracksFromPlaylist').mockResolvedValue({status:200,body:{status:0}});
    await expect(lists.removeSongsFromPlaylist(list,[{...song('A'),fileId:1}])).rejects.toThrow();
    expect(lists.playlists[0].trackCount).toBe(2);
    expect(lists.playlistMutationSeq).toBe(before);
  });
  it('gives one haptic and one success signal without moving the playing cursor', () => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    const player = usePlayerStore();
    const ui = useUiStore();
    const tick = vi.spyOn(echoSystem, 'haptic').mockImplementation(() => {});
    const checked = vi.fn();
    player.queue = [song('a'),song('b'),song('c')];
    player.currentIndex = 0;
    player.addToQueueNext(song('c'),checked);
    expect(tick).toHaveBeenCalledExactlyOnceWith('selection');
    expect(checked).toHaveBeenCalledTimes(1);
    expect(player.queue.map(s => s.id)).toEqual(['a','c','b']);
    expect(ui.toastMessage).toBe('已移至下一首');
    player.addToQueueNext(song('c'),checked);
    expect(ui.toastMessage).toBe('已在下一首');
    player.addToQueueNext(song('a'),checked);
    expect(ui.toastMessage).toBe('正在播放这首歌');
    expect(checked).toHaveBeenCalledTimes(2);
    expect(player.currentIndex).toBe(0);
  });
});
