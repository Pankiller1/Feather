import { computed, ref, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { useDesktopText } from '@/desktop/desktopText';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { neteaseCatalog } from '@/services/netease/catalog';
import {
  createPlaylist, editLibrary, readLikedIds, validNeteaseId, validPlaylistName,
} from '@/services/netease/library';
import type { PlaylistSummary, Song } from '@/types/music';
import { useNeteaseStore } from './netease';
import { useUiStore } from './ui';

type LibraryChange = {
  kind: 'like' | 'create' | 'rename' | 'delete' | 'tracks' | 'subscribe';
  id: string;
};
type LibraryDialog =
  | { kind: 'add'; song: Song }
  | { kind: 'create'; song?: Song }
  | { kind: 'rename'; playlist: PlaylistSummary }
  | { kind: 'delete'; playlist: PlaylistSummary }
  | { kind: 'unsubscribe'; playlist: PlaylistSummary }
  | { kind: 'remove'; playlist: PlaylistSummary; song: Song };

function isCloudSong(song?: Partial<Song> | null) {
  return song?.platform === 'netease' && !song.localFilePath && !song.resolvedUrl && validNeteaseId(song.id);
}

export const useNeteaseLibraryStore = defineStore('neteaseLibrary', () => {
  const account = useNeteaseStore();
  const ui = useUiStore();
  const tr = useDesktopText();
  const playlists = shallowRef<PlaylistSummary[]>([]);
  const liked = shallowRef(new Set<string>());
  const playlistsReady = ref(false);
  const likesReady = ref(false);
  const busy = ref(false);
  const dialog = shallowRef<LibraryDialog | null>(null);
  const dialogError = ref('');
  const revision = ref(0);
  const lastChange = shallowRef<LibraryChange | null>(null);
  const signedIn = computed(() => {
    const scope = getMusicScope();
    return scope.platform === 'netease' && !!scope.userId && account.loggedIn &&
      scope.userId === account.profile?.userId;
  });
  let session = 0;
  let likesRequest: Promise<void> | undefined;
  let listsRequest: Promise<PlaylistSummary[]> | undefined;
  let lastRead = 0;

  // Invalidate reads as well as writes. Even signing back in with the same
  // account cannot re-activate the previous dialog or a late network reply.
  watch([getScopeRevision, signedIn], () => {
    const interrupted = busy.value && account.expired && getMusicScope().platform === 'netease';
    session++;
    likesRequest = listsRequest = undefined;
    lastRead = 0;
    playlists.value = [];
    liked.value = new Set();
    playlistsReady.value = likesReady.value = busy.value = false;
    dialog.value = lastChange.value = null;
    dialogError.value = '';
    if (interrupted) account.openLogin();
  }, { flush: 'sync' });

  function authorize() {
    if (getMusicScope().platform !== 'netease' || busy.value) return false;
    if (signedIn.value) return true;
    account.openLogin();
    return false;
  }

  function canManage(list: PlaylistSummary) {
    return signedIn.value && list.isOwner === true && !list.isFavorite && !list.isSystem && validNeteaseId(list.id) &&
      list.createUserId === getMusicScope().userId;
  }
  function isSubscribed(id: string) {
    return signedIn.value && playlists.value.some(p => p.id === id && !p.isOwner);
  }
  function isLiked(song?: Partial<Song> | null) {
    return signedIn.value && !!song?.id && isCloudSong(song) && liked.value.has(song.id);
  }

  async function refreshLikes() {
    if (!signedIn.value) return;
    if (likesRequest) return likesRequest;
    const token = session;
    const request = readLikedIds().then(ids => {
      if (likesRequest !== request || token !== session) return;
      liked.value = ids;
      likesReady.value = true;
    }).catch(() => {
      // Keep the last display on transient failures. A toggle must first verify
      // the current state so an unknown value is never interpreted as "unliked".
      if (likesRequest === request) likesReady.value = false;
    }).finally(() => {
      if (likesRequest === request) likesRequest = undefined;
    });
    likesRequest = request;
    return request;
  }

  async function loadPlaylists(force = false): Promise<PlaylistSummary[]> {
    if (!signedIn.value) return [];
    if (listsRequest) return listsRequest;
    if (!force && playlistsReady.value && Date.now() - lastRead < 60_000) return playlists.value;
    const token = session;
    const request: Promise<PlaylistSummary[]> = neteaseCatalog.getUserPlaylists().then(lists => {
      if (session !== token) return [];
      // A write superseded this snapshot. Join a newer read if the initial
      // library hasn't loaded yet, otherwise keep the confirmed changes.
      if (listsRequest !== request) return playlistsReady.value ? playlists.value : loadPlaylists();
      playlists.value = lists;
      playlistsReady.value = true;
      lastRead = Date.now();
      return lists;
    }).finally(() => {
      if (listsRequest === request) listsRequest = undefined;
    });
    listsRequest = request;
    return request;
  }

  function errorText(error: unknown) {
    switch (error instanceof Error ? error.message : error) {
      case 'NETEASE_DUPLICATE': return tr('歌曲已在这个歌单中', '歌曲已在此歌單中', 'This track is already in the playlist.');
      case 'NETEASE_FORBIDDEN': return tr('当前账号无法编辑这个歌单', '目前帳號無法編輯此歌單', 'This account can’t edit that playlist.');
      case 'NETEASE_NOT_FOUND': return tr('歌单或歌曲已不存在，请刷新', '歌單或歌曲已不存在，請重新整理', 'Playlist or song not found. Refresh and try again.');
      case 'NETEASE_INVALID': return tr('数据无效，请刷新后重试', '資料無效，請重新整理後再試', 'Invalid data. Refresh and try again.');
      case 'NETEASE_REJECTED': return tr('网易云未确认此操作，请刷新后检查', '網易雲未確認此操作，請重新整理後檢查', 'NetEase did not confirm the change. Refresh to check.');
      default: return tr('未能确认结果，请检查网络并刷新', '無法確認結果，請檢查網路並重新整理', 'Couldn’t confirm the change. Check your connection and refresh.');
    }
  }

  function open(next: LibraryDialog | null) {
    dialogError.value = '';
    dialog.value = next;
  }
  function close() {
    if (!busy.value) open(null);
  }
  function openCreate() {
    if (authorize()) open({ kind: 'create', song: dialog.value?.kind === 'add' ? dialog.value.song : undefined });
  }
  function openRename(playlist: PlaylistSummary) {
    if (authorize() && canManage(playlist)) open({ kind: 'rename', playlist });
  }
  function openDelete(playlist: PlaylistSummary) {
    if (authorize() && canManage(playlist)) open({ kind: 'delete', playlist });
  }
  function openAdd(song: Song) {
    if (isCloudSong(song) && authorize()) open({ kind: 'add', song });
  }
  function openRemove(playlist: PlaylistSummary, song: Song) {
    if (isCloudSong(song) && authorize() && canManage(playlist)) open({ kind: 'remove', playlist, song });
  }

  // Serialize clicks, never queue an intent for a different account. Only
  // update confirmed changes, without reloading the player's current queue.
  async function write(action: (current: () => boolean) => Promise<void>) {
    if (!authorize()) return;
    const token = session;
    const current = () => token === session && signedIn.value;
    busy.value = true;
    dialogError.value = '';
    try {
      await action(current);
    } catch (err) {
      if (!current()) return;
      if (dialog.value) dialogError.value = errorText(err);
      else ui.showToast(errorText(err));
    } finally {
      if (current()) busy.value = false;
    }
  }

  function changed(kind: LibraryChange['kind'], id: string, message: string) {
    listsRequest = undefined;
    lastChange.value = { kind, id };
    revision.value++;
    open(null);
    ui.showToast(message);
  }
  function adjustCount(matches: (p: PlaylistSummary) => boolean, delta: number) {
    playlists.value = playlists.value.map(p => matches(p)
      ? { ...p, trackCount: Math.max(0, p.trackCount + delta) } : p);
  }

  async function toggleLike(song: Song) {
    if (!isCloudSong(song) || dialog.value) return;
    await write(async current => {
      if (!likesReady.value || likesRequest) await refreshLikes();
      if (!current()) return;
      if (!likesReady.value) {
        ui.showToast(tr('无法读取喜欢列表，请重试', '無法讀取喜歡清單，請重試', 'Couldn’t load liked songs. Try again.'));
        return;
      }
      const id = song.id;
      const next = !liked.value.has(id);
      try {
        await editLibrary({ operation: 'setLiked', id, liked: next });
      } catch (err) {
        if (current()) likesReady.value = false;
        throw err;
      }
      if (!current()) return;
      likesRequest = undefined;
      const ids = new Set(liked.value);
      if (next) ids.add(id);
      else ids.delete(id);
      liked.value = ids;
      likesReady.value = true;
      adjustCount(p => !!p.isFavorite, next ? 1 : -1);
      changed('like', id, next
        ? tr('已加入我喜欢的音乐', '已加入我喜歡的音樂', 'Added to Liked Songs')
        : tr('已取消喜欢', '已取消喜歡', 'Removed from Liked Songs'));
    });
  }

  async function subscribe(playlist: PlaylistSummary, subscribed: boolean, current: () => boolean) {
    const id = playlist.id;
    await editLibrary({ operation: 'subscribePlaylist', id, subscribed });
    if (!current()) return;
    playlists.value = playlists.value.filter(p => p.id !== id);
    if (subscribed) playlists.value = [...playlists.value, playlist];
    changed('subscribe', id, subscribed
      ? tr('已收藏歌单', '已收藏歌單', 'Playlist saved')
      : tr('已取消收藏歌单', '已取消收藏歌單', 'Playlist removed from library'));
  }
  async function toggleSubscription(playlist: PlaylistSummary) {
    if (dialog.value || playlist.isOwner || !validNeteaseId(playlist.id)) return;
    const shown = playlistsReady.value ? isSubscribed(playlist.id) : undefined;
    await write(async current => {
      await loadPlaylists();
      if (!current() || playlists.value.some(p => p.id === playlist.id && p.isOwner)) return;
      const saved = isSubscribed(playlist.id);
      // A phone may have updated the subscription since the button was
      // rendered. Never invert the user's click when refreshing an old list.
      if (shown !== undefined && shown !== saved) {
        ui.showToast(tr('收藏状态已同步', '收藏狀態已同步', 'Saved status updated'));
        return;
      }
      if (saved) open({ kind: 'unsubscribe', playlist });
      else await subscribe(playlist, true, current);
    });
  }

  async function submit(options: { name?: string; private?: boolean; id?: string } = {}) {
    const modal = dialog.value;
    if (!modal) return;
    await write(async current => {
      const name = options.name?.trim() || '';
      if ((modal.kind === 'create' || modal.kind === 'rename') && !validPlaylistName(name)) {
        dialogError.value = tr('歌单名需要 1 至 40 个字符', '歌單名稱需要 1 至 40 個字元', 'Enter a name of 1 to 40 characters.');
        return;
      }
      if (modal.kind === 'create') {
        const isPrivate = options.private ?? true;
        const id = await createPlaylist(name, isPrivate);
        if (!current()) return;
        const created: PlaylistSummary = {
          id, globalCollectionId: id, listId: id, name, coverUrl: '', trackCount: 0,
          isOwner: true, isPrivate, createUserId: getMusicScope().userId, creator: account.profile?.nickname,
        };
        playlists.value = [created, ...playlists.value.filter(p => p.id !== id)];
        changed('create', id, tr('已新建歌单', '已新增歌單', 'Playlist created'));
        if (modal.song) open({ kind: 'add', song: modal.song });
        return;
      }
      if (modal.kind === 'unsubscribe') return subscribe(modal.playlist, false, current);
      const list = modal.kind === 'add' ? playlists.value.find(p => p.id === options.id) : modal.playlist;
      if (!list || !canManage(list)) throw new Error('NETEASE_FORBIDDEN');
      const id = list.id;
      if (modal.kind === 'rename') {
        if (name === list.name) return open(null);
        await editLibrary({ operation: 'renamePlaylist', id, name });
        if (!current()) return;
        playlists.value = playlists.value.map(p => p.id === id ? { ...p, name } : p);
        changed('rename', id, tr('歌单已改名', '歌單已重新命名', 'Playlist renamed'));
      } else if (modal.kind === 'delete') {
        await editLibrary({ operation: 'deletePlaylist', id });
        if (!current()) return;
        playlists.value = playlists.value.filter(p => p.id !== id);
        changed('delete', id, tr('歌单已删除', '歌單已刪除', 'Playlist deleted'));
      } else {
        if (!isCloudSong(modal.song)) throw new Error('NETEASE_INVALID');
        const add = modal.kind === 'add';
        await editLibrary({ operation: 'editPlaylistTracks', id, trackId: modal.song.id, add });
        if (!current()) return;
        adjustCount(p => p.id === id, add ? 1 : -1);
        changed('tracks', id, add
          ? tr('已添加到「' + list.name + '」', '已加入「' + list.name + '」', 'Added to “' + list.name + '”')
          : tr('已从歌单移除', '已從歌單移除', 'Removed from playlist'));
      }
    });
  }

  return {
    playlists, playlistsReady, likesReady, busy, revision, lastChange, dialog, dialogError,
    isLiked, isSubscribed, canManage, refreshLikes, loadPlaylists, toggleLike, toggleSubscription,
    openCreate, openRename, openDelete, openAdd, openRemove, submit, close,
  };
});
