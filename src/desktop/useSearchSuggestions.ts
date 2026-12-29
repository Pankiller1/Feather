import { ref, shallowRef, watch, type Ref } from 'vue';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import { useNetworkStore } from '@/stores/network';
import type { AlbumSummary, ArtistSummary, PlaylistSummary, Song } from '@/types/music';

interface Suggestions {
  songs: Song[];
  artists: ArtistSummary[];
  albums: AlbumSummary[];
  playlists: PlaylistSummary[];
}

const limit = 2;
const empty = (): Suggestions => ({ songs: [], artists: [], albums: [], playlists: [] });

export function useSearchSuggestions(query: Ref<string>, open: Ref<boolean>) {
  const network = useNetworkStore();
  const results = shallowRef(empty());
  const loading = ref(false);
  const revision = getScopeRevision();

  watch([() => query.value.trim(), open, () => network.isOnline, getScopeRevision], ([keyword, visible, online, current], _, onCleanup) => {
    results.value = empty();
    loading.value = false;
    if (!visible || !keyword || !online || current !== revision) return;
    const catalog = getCatalog();
    if (!catalog) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      loading.value = true;
      // A slow or failed category shouldn't block the others. Only suggest pages available on this platform.
      async function load<K extends keyof Suggestions>(key: K, request: Promise<Suggestions[K]>) {
        const rows = await request.catch(() => []);
        if (cancelled || revision !== getScopeRevision()) return;
        results.value = { ...results.value, [key]: rows.slice(0, limit) };
      }
      const requests = [load('songs', catalog.searchSongs(keyword, 1, limit).then(r => r.songs))];
      if (getMusicScope().platform === 'kugou') {
        requests.push(load('artists', catalog.searchArtists(keyword, 1, limit)));
        requests.push(load('albums', catalog.searchAlbums(keyword, 1, limit)));
      } else {
        requests.push(load('playlists', catalog.searchPlaylists(keyword, 1, limit)));
      }
      await Promise.all(requests);
      if (!cancelled) loading.value = false;
    }, 250);
    onCleanup(() => {
      cancelled = true;
      clearTimeout(timer);
    });
  }, { immediate: true, flush: 'sync' });

  return { results, loading };
}
