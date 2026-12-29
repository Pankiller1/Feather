import { isDesktopUiMode } from '@/platform/runtime';
import { echoSystem } from '@/native/echoSystem';
import { getMusicScope, scopedKey } from '@/services/providers/context';
import type { PlaylistSummary } from '@/types/music';

export function playlistStorageKey(base: string): string {
  return isDesktopUiMode() ? scopedKey(base) : base;
}

// Keep the native cache cleaner's prefixes at the beginning of every key.
// The existing KuGou manifest and daily keys already include the account ID.
export function playlistManifestKey(userId: string): string {
  return 'playlists.list.v1:' + accountSuffix(userId);
}

export function dailySnapshotKey(userId: string): string | null {
  if (!userId || (isDesktopUiMode() && getMusicScope().userId !== userId)) return null;
  return 'daily.recommend.v1:' + accountSuffix(userId);
}

function accountSuffix(userId: string): string {
  const scope = getMusicScope();
  return scope.platform === 'kugou' ? userId : scopedKey('account', { ...scope, userId });
}

// Pre-1.1 snapshots and covers only carried a collection ID. Bare list IDs
// can repeat between accounts, so only recover known global IDs for KuGou.
export async function legacyCollectionIds(): Promise<Set<string>> {
  const { platform, userId } = getMusicScope();
  if (platform !== 'kugou' || !userId) return new Set();
  const manifest = await echoSystem.kvGetJson<PlaylistSummary[]>(playlistManifestKey(userId), []);
  if (!Array.isArray(manifest)) return new Set();
  return new Set(manifest.map(p => p?.globalCollectionId).filter(Boolean));
}
