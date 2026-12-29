import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { Router } from 'vue-router';
import { getScopeRevision } from '@/services/providers/context';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { loadBrowsePage, type browseRequest, type BrowseResult } from './browse';
import { useNeteasePlayback } from './useNeteasePlayback';

export function useNeteaseBrowsePage(request: ReturnType<typeof browseRequest>, router: Router) {
  const { name, id, size, page } = request;
  const account = useNeteaseStore();
  const library = useNeteaseLibraryStore();
  const scope = getScopeRevision();
  const needsLogin = computed(() => request.privatePage && !account.loggedIn);
  const pageData = shallowRef<BrowseResult>({});
  // The library owns the live list so a successful create, rename or delete
  // updates cards immediately, including when the text filter is active.
  const result = computed<BrowseResult>(() => name === 'library'
    ? { playlists: library.playlists } : pageData.value);
  const playback = useNeteasePlayback(request, () => result.value);
  const busy = ref(false);
  const failed = ref(false);
  const subscriptions = ref<'loading' | 'failed' | 'ready'>('loading');
  let generation = 0;
  onScopeDispose(() => { generation++; });

  // A public playlist is still playable if the private subscription lookup fails.
  async function loadSubscriptions(force = false) {
    if (name !== 'playlist' || !account.loggedIn || scope !== getScopeRevision()) return;
    const current = generation;
    subscriptions.value = 'loading';
    try {
      await library.loadPlaylists(force);
      if (current === generation) subscriptions.value = library.playlistsReady ? 'ready' : 'failed';
    } catch {
      if (current === generation) subscriptions.value = 'failed';
    }
  }

  async function load(force = false) {
    if (needsLogin.value || scope !== getScopeRevision()) return;
    const current = ++generation;
    playback.reset();
    busy.value = true;
    failed.value = false;
    if (account.loggedIn && force) void library.refreshLikes();
    void loadSubscriptions(force);
    try {
      const data = await loadBrowsePage(request, account.loggedIn, () => library.loadPlaylists(force));
      if (current !== generation || scope !== getScopeRevision()) return;
      // Removing the only song on the last page can shrink the page count.
      const last = Math.max(1, Math.ceil((data.total ?? 0) / size));
      if (name === 'playlist' && page > last) {
        void router.replace({ name, params: { id }, query: { page: String(last) } });
        return;
      }
      pageData.value = data;
    } catch {
      if (current === generation) failed.value = true;
    } finally {
      if (current === generation) busy.value = false;
    }
  }

  watch(() => library.revision, () => {
    const change = library.lastChange;
    if (!change || scope !== getScopeRevision()) return;
    if (name === 'library') {
      if (!library.playlistsReady) {
        void load();
        return;
      }
      failed.value = false;
    }
    if (change.kind === 'like') {
      const favorites = library.playlists.find(p => p.isFavorite);
      if (favorites) playback.invalidatePlaylist(favorites.id);
      if (name === 'playlist' && (result.value.detail?.isFavorite || favorites?.id === id || (busy.value && !favorites))) {
        void load();
      }
      return;
    }
    if (change.kind === 'delete' || change.kind === 'tracks') playback.invalidatePlaylist(change.id);
    if (name !== 'playlist' || change.id !== id) return;
    if (change.kind === 'delete') {
      generation++;
      void router.replace({ name: 'library' });
    } else if (change.kind === 'rename' || change.kind === 'tracks') {
      void load();
    }
  }, { flush: 'sync' });

  return { ...playback, result, needsLogin, load, busy, failed, subscriptions, loadSubscriptions };
}
