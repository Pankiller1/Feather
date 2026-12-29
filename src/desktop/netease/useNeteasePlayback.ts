import { computed, onScopeDispose, shallowRef, watch } from 'vue';
import { neteaseCatalog } from '@/services/netease/catalog';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary, Song } from '@/types/music';
import { useDesktopText } from '../desktopText';
import type { browseRequest, BrowseResult } from './browse';

// Browse pages are small. Build a complete queue only after the listener asks
// to play a playlist, and leave their existing queue intact until it is ready.
export function useNeteasePlayback(request: ReturnType<typeof browseRequest>, result: () => BrowseResult) {
  const player = usePlayerStore();
  const settings = useSettingsStore();
  const ui = useUiStore();
  const tr = useDesktopText();
  const revision = getScopeRevision();
  const progress = shallowRef<{ loaded: number; total: number }>();
  let pending: { id: string; aborted: boolean } | undefined;
  let cached: { id: string; songs: Song[]; at: number } | undefined;
  const current = () => revision === getScopeRevision() && getMusicScope().platform === 'netease';
  const activeIndex = computed(() => {
    const song = player.currentSong;
    const songs = result().songs;
    if (!songs || song?.platform !== 'netease') return -1;
    const offset = request.name === 'playlist' ? (request.page - 1) * request.size : 0;
    const index = player.currentIndex - offset;
    return songs[index]?.id === song.id ? index : songs.findIndex(s => s.id === song.id);
  });

  function cancel() {
    if (pending) pending.aborted = true;
    pending = undefined;
    progress.value = undefined;
  }

  function reset() {
    cancel();
    cached = undefined;
  }

  function invalidatePlaylist(id: string) {
    if (pending?.id === id) cancel();
    if (cached?.id === id) cached = undefined;
  }

  onScopeDispose(reset);
  watch(getScopeRevision, reset, { flush: 'sync' });
  // New actions from the dock or queue take precedence over a slow playlist.
  watch([() => player.queue, () => player.queue.length, () => player.currentIndex], cancel, { flush: 'sync' });

  async function play(index?: number, shuffle = false, card?: PlaylistSummary) {
    cancel();
    if (!current()) return;
    const data = result();
    const selected = index === undefined ? undefined : data.songs?.[index];
    if (index !== undefined && (!selected || selected.isGray)) return;
    if (selected) {
      if (activeIndex.value === index) return player.togglePlay();
      if (settings.desktopDoubleClickMode === 'insert-single') return player.playSong(selected);
    }

    const fromPlaylist = request.name === 'playlist';
    const playlistId = card?.id ?? (fromPlaylist ? request.id : '');
    let songs = data.songs ?? [];
    const fullPage = !card && request.page === 1 && !data.hasMore && (data.total ?? songs.length) <= request.size;
    if (playlistId && !fullPage) {
      if (cached?.id === playlistId && Date.now() - cached.at < 60_000) {
        songs = cached.songs;
      } else {
        const signal = { id: playlistId, aborted: false };
        pending = signal;
        const expectedCount = card?.trackCount ?? data.total;
        progress.value = { loaded: 0, total: expectedCount ?? 0 };
        try {
          const all = await neteaseCatalog.fetchAllPlaylistTracks({
            globalCollectionId: playlistId, expectedCount, signal,
            onProgress(batch, total) {
              if (!signal.aborted && current()) progress.value = { loaded: batch.length, total };
            },
          });
          if (signal.aborted || !current()) return;
          songs = all.songs;
          if (songs.length) cached = { id: playlistId, songs, at: Date.now() };
        } catch {
          if (!signal.aborted && current()) {
            ui.showToast(tr('未能加载完整歌单，请重试', '無法載入完整歌單，請重試', 'Couldn’t load the playlist. Try again.'));
          }
          return;
        } finally {
          if (pending === signal) cancel();
        }
      }
    }

    if (!songs.length) {
      ui.showToast(tr('歌单里暂无歌曲', '歌單裡暫無歌曲', 'This playlist is empty.'));
      return;
    }
    let start = (index ?? 0) + (selected && fromPlaylist ? (request.page - 1) * request.size : 0);
    // Preserve duplicate positions. Missing tracks can shift indices between
    // browsing a page and loading the queue, so verify the requested ID too.
    if (selected && songs[start]?.id !== selected.id) {
      start = songs.findIndex(s => s.id === selected.id);
      if (start < 0) {
        reset();
        ui.showToast(tr('歌单已更新，请刷新后再试', '歌單已更新，請重新整理後再試', 'The playlist changed. Refresh and try again.'));
        return;
      }
    }
    // A blocked first track should not stop Play All. Keep the position of
    // the user's selection when earlier restricted rows are left out.
    if (songs.some(song => song.isGray)) {
      if (songs[start]?.isGray && selected) {
        ui.showToast(tr('这首歌暂不可播放', '這首歌暫時無法播放', 'This track is unavailable.'));
        return;
      }
      const playable = songs.filter(song => !song.isGray);
      if (!playable.length) {
        ui.showToast(tr('暂时没有可播放的歌曲', '暫時沒有可播放的歌曲', 'No playable tracks are available.'));
        return;
      }
      start = selected ? songs.slice(0, start).filter(song => !song.isGray).length : 0;
      songs = playable;
    }
    if (shuffle) start = Math.floor(Math.random() * songs.length);
    await player.playQueue(songs, start, shuffle ? 'shuffle' : selected ? undefined : 'sequence');
  }

  function enqueue(index: number, next: boolean) {
    const song = result().songs?.[index];
    if (!song || song.isGray || !current()) return;
    cancel();
    if (next) player.addToQueueNext(song);
    else player.appendToQueue(song);
  }

  return { activeIndex, progress, play, enqueue, cancel, reset, invalidatePlaylist };
}
