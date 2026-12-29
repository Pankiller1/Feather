import { echoSystem } from '@/native/echoSystem';
import { getMusicScope, scopedKey, type MusicScope } from './context';

const LEGACY_OWNER = 'desktop.legacyMusicOwner.v1';

let legacyOwner: string | null = null;

export function ownsLegacyMusicData(scope = getMusicScope()) {
  return scope.platform === 'kugou' && legacyOwner === scope.userId;
}

// Claim all unscoped v1 keys together, even the ones read lazily (search).
// Keep the originals intact for rollbacks and never expose them to a second user.
export async function claimLegacyMusicData(userId: string) {
  const owner = await echoSystem.kvGetJson<string | null>(LEGACY_OWNER, null);
  legacyOwner = owner ?? userId;
  if (owner === null) {
    // A read-only device must still be able to open an existing queue.
    await echoSystem.kvSetJson(LEGACY_OWNER, userId).catch(() => {});
  }
}

export async function readScopedValue<T>(base: string, fallback: T, scope: MusicScope = getMusicScope()): Promise<T> {
  const key = scopedKey(base, scope);
  const saved = await echoSystem.kvGetJson<T | undefined>(key, undefined);
  if (saved !== undefined) return saved;
  if (!ownsLegacyMusicData(scope)) return fallback;
  const legacy = await echoSystem.kvGetJson<T | undefined>(base, undefined);
  if (legacy === undefined) return fallback;
  await echoSystem.kvSetJson(key, legacy).catch(() => {});
  return legacy;
}
