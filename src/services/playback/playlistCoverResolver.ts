import { reactive } from 'vue';
import type { PlaylistSummary, Song } from '@/types/music';
import { echoSystem } from '@/native/echoSystem';
import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import { legacyCollectionIds, playlistStorageKey } from './playlistCacheKeys';
import { kugouApi } from '@/services/kugou/kugouEngine';

const LEGACY_COVER_KEY = 'playlist.covers.v1';

const PLACEHOLDER_COVER_RE =
  /(default\.jpg|default_playlist|default_album|default_cover|20130807185439172736|nopic|no_pic|blank\.png|placeholder)/i;

const KNOWN_BROKEN_HOST_RE = /mobileservice\.bssdl\.kugou\.com\/(?:null|undefined)?$/i;

export function normalizeCoverUrl(url?: string | null, size = 400): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('data:image/') || raw.startsWith('asset://') || raw.startsWith('http://asset.localhost/')) {
    return raw;
  }
  let u = raw
    .replace(/\{size\}/gi, String(size))
    .replace(/%7Bsize%7D/gi, String(size));
  if (u.startsWith('//')) {
    u = `https:${u}`;
  } else if (
    u.startsWith('http://') &&
    !/^http:\/\/(127\.0\.0\.1|localhost|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u)
  ) {
    u = `https://${u.slice(7)}`;
  }
  return u;
}

const runtimeBrokenUrls = reactive(new Set<string>());

export function markCoverUrlBroken(url?: string | null): void {
  const norm = normalizeCoverUrl(url);
  if (norm) runtimeBrokenUrls.add(norm);
}

export function isCoverUrlMarkedBroken(url?: string | null): boolean {
  const norm = normalizeCoverUrl(url);
  return Boolean(norm && runtimeBrokenUrls.has(norm));
}

export function isValidCoverUrl(url?: string | null): boolean {
  const u = normalizeCoverUrl(url);
  if (!u) return false;
  if (u.startsWith('data:image/') || u.startsWith('asset://') || u.startsWith('http://asset.localhost/')) {
    return true;
  }
  if (!/^https?:\/\//i.test(u)) return false;
  if (u.includes('{size}') || u.includes('%7Bsize%7D')) return false;
  if (PLACEHOLDER_COVER_RE.test(u)) return false;
  if (KNOWN_BROKEN_HOST_RE.test(u)) return false;
  if (runtimeBrokenUrls.has(u)) return false;
  return true;
}

export function getPlaylistCacheKey(pl: Pick<PlaylistSummary, 'globalCollectionId' | 'id' | 'listId'>): string {
  return String(pl.globalCollectionId || pl.listId || pl.id || '').trim();
}

export function extractDistinctCoversFromSongs(songs: Song[], limit = 4): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of songs) {
    const norm = normalizeCoverUrl(s.coverUrl);
    if (!isValidCoverUrl(norm)) continue;
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= limit) break;
  }
  return out;
}

interface CoverCache {
  storageKey: string;
  covers: Record<string, string[]>;
  pending: Set<string>;
  load?: Promise<void>;
}

let activeCache: CoverCache | undefined;

function currentCache(): CoverCache {
  const storageKey = playlistStorageKey(LEGACY_COVER_KEY);
  if (activeCache?.storageKey !== storageKey) {
    activeCache = { storageKey, covers: reactive({}), pending: new Set() };
  }
  return activeCache;
}

export async function hydratePlaylistCoverCache(): Promise<void> {
  const cache = currentCache();
  if (cache.load) return cache.load;
  cache.load = (async () => {
    let saved = await echoSystem.kvGetJson<Record<string, string[]> | null>(cache.storageKey, null);
    if (!saved && cache.storageKey !== LEGACY_COVER_KEY && canUseKugou()) {
      const ids = await legacyCollectionIds();
      if (ids.size && currentCache() === cache) {
        const legacy = await echoSystem.kvGetJson<Record<string, string[]>>(LEGACY_COVER_KEY, {});
        saved = Object.fromEntries(Object.entries(legacy).filter(([key]) => ids.has(key)));
      }
    }
    if (currentCache() !== cache || !saved || typeof saved !== 'object') return;
    for (const [k, v] of Object.entries(saved)) {
      if (Array.isArray(v) && !cache.covers[k]) {
        const valid = v.map(item => normalizeCoverUrl(item)).filter(isValidCoverUrl).slice(0, 4);
        if (valid.length) cache.covers[k] = valid;
      }
    }
  })();
  return cache.load;
}

async function persistCoverCache(cache: CoverCache): Promise<void> {
  await echoSystem.kvSetJson(cache.storageKey, { ...cache.covers });
}

export function evictBrokenPlaylistCover(playlistKey: string, brokenUrl: string): void {
  const norm = normalizeCoverUrl(brokenUrl);
  if (norm) {
    runtimeBrokenUrls.add(norm);
  }
  if (!playlistKey) return;
  const cache = currentCache();
  const cached = cache.covers[playlistKey];
  if (!Array.isArray(cached) || !cached.length) return;
  const filtered = cached.filter((u) => normalizeCoverUrl(u) !== norm && isValidCoverUrl(u));
  if (filtered.length !== cached.length) {
    if (filtered.length > 0) {
      cache.covers[playlistKey] = filtered;
    } else {
      delete cache.covers[playlistKey];
    }
    void persistCoverCache(cache);
  }
}

export function getResolvedPlaylistCovers(playlistKey: string, explicitCoverUrl?: string): string[] {
  const normExplicit = normalizeCoverUrl(explicitCoverUrl);
  if (isValidCoverUrl(normExplicit)) {
    return [normExplicit];
  }
  const cache = currentCache();
  const cached = cache.covers[playlistKey];
  if (Array.isArray(cached) && cached.length > 0) {
    return cached.filter(isValidCoverUrl);
  }
  return [];
}

export function recordPlaylistCoversFromSongs(playlistKey: string, songs: Song[]): void {
  if (!playlistKey || !songs.length) return;
  const covers = extractDistinctCoversFromSongs(songs, 4);
  if (!covers.length) return;
  const cache = currentCache();
  const prev = cache.covers[playlistKey];
  if (prev && prev.length === covers.length && prev.every((u, i) => u === covers[i])) {
    return;
  }
  cache.covers[playlistKey] = covers;
  void persistCoverCache(cache);
}

export async function backfillMissingPlaylistCovers(playlists: PlaylistSummary[], concurrency = 3): Promise<void> {
  if (!canUseKugou()) return;
  const revision = getScopeRevision();
  const cache = currentCache();
  const isCurrent = () => revision === getScopeRevision() && canUseKugou();
  await hydratePlaylistCoverCache();
  if (!isCurrent()) return;

  const targets = playlists.filter((pl) => {
    if (isValidCoverUrl(pl.coverUrl)) return false;
    const key = getPlaylistCacheKey(pl);
    if (!key || cache.pending.has(key)) return false;
    const existing = cache.covers[key]?.filter(isValidCoverUrl) || [];
    return existing.length < 1;
  });

  if (!targets.length) return;

  let cursor = 0;
  let dirty = false;

  async function worker() {
    while (cursor < targets.length && isCurrent()) {
      const pl = targets[cursor++];
      const key = getPlaylistCacheKey(pl);
      if (!key || cache.pending.has(key)) continue;
      cache.pending.add(key);
      try {
        const page = await kugouApi.getPlaylistTracksPaged({
          globalCollectionId: pl.globalCollectionId || pl.id,
          listId: pl.listId,
          page: 1,
          pagesize: 12,
        });
        if (!isCurrent()) return;
        const covers = extractDistinctCoversFromSongs(page.songs, 4);
        if (covers.length > 0) {
          cache.covers[key] = covers;
          dirty = true;
        }
      } catch {
        // non-fatal
      } finally {
        cache.pending.delete(key);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));
  if (dirty && isCurrent()) {
    await persistCoverCache(cache);
  }
}
