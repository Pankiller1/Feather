import type { RouteLocationNormalizedLoaded } from 'vue-router';
import { categorySongs, dailyPlaylists, getCharts, listeningRecord, type NeteaseChart } from '@/services/netease/discovery';
import { getScopeRevision } from '@/services/providers/context';
import type { HotSearchItem, PlaylistSummary, Song } from '@/types/music';
import {
  getPlaylistDetail, getPlaylistPage, getRecommendedPlaylists, neteaseCatalog, searchPlaylistPage,
} from '@/services/netease/catalog';

// Keep the tab and page in the route so Back from a playlist restores the same results.
export function browseRequest(route: Pick<RouteLocationNormalizedLoaded, 'name' | 'params' | 'query'>) {
  const { name, params, query } = route;
  const keywords = typeof query.q === 'string' ? query.q.trim() : '';
  const paged = name === 'playlist' || (name === 'search' && keywords !== '');
  const page = typeof query.page === 'string' ? Number(query.page) : 1;
  const size = name === 'playlist' ? 50 : 30;
  return {
    name, keywords, size,
    id: typeof params.id === 'string' ? params.id : '',
    page: paged && page > 0 && Number.isSafeInteger(page * size) && Number.isInteger(page) ? page : 1,
    tab: query.tab === 'playlists' ? 'playlists' : 'songs',
    styled: name === 'daily' && query.tab === 'style',
    weekly: query.period !== 'all',
    privatePage: name === 'daily' || name === 'library' || name === 'desktop-replay',
  };
}

export interface BrowseResult {
  hot?: HotSearchItem[];
  charts?: NeteaseChart[];
  playlists?: PlaylistSummary[];
  detail?: PlaylistSummary;
  songs?: Song[];
  plays?: Record<string, number>;
  personalized?: boolean;
  total?: number;
  hasMore?: boolean;
}

export async function loadBrowsePage(
  request: ReturnType<typeof browseRequest>,
  loggedIn: boolean,
  loadPlaylists = neteaseCatalog.getUserPlaylists,
): Promise<BrowseResult> {
  const { name, id, page, size, tab, keywords } = request;
  if (request.privatePage && !loggedIn) return {};
  switch (name) {
    case 'home': {
      if (loggedIn) {
        const scope = getScopeRevision();
        const playlists = await dailyPlaylists().catch(() => []);
        if (scope !== getScopeRevision()) throw new Error('NETEASE_STALE');
        if (playlists.length) return { playlists, personalized: true };
      }
      return { playlists: await getRecommendedPlaylists() };
    }
    case 'rankings':
      return { charts: await getCharts() };
    case 'desktop-replay':
      return listeningRecord(request.weekly);
    case 'library':
      return { playlists: await loadPlaylists() };
    case 'daily':
      return { songs: request.styled ? await categorySongs() : await neteaseCatalog.getEverydayRecommend() };
    case 'playlist': {
      const [detail, tracks] = await Promise.all([getPlaylistDetail(id), getPlaylistPage(id, page, size)]);
      return { detail, ...tracks };
    }
    case 'search': {
      if (!keywords) return { hot: (await neteaseCatalog.getHotSearchTabs())[0]?.items ?? [] };
      if (tab === 'playlists') return searchPlaylistPage(keywords, page, size);
      const result = await neteaseCatalog.searchSongs(keywords, page, size);
      return { ...result, hasMore: result.songs.length > 0 && page * size < result.total };
    }
    default:
      throw new Error('Unsupported NetEase view');
  }
}
