import { tauriInvoke } from '@/platform/runtime';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { useNeteaseStore } from '@/stores/netease';

// Only the catalog, player and library operations listed by the Rust command are accepted.
// Pass the expected identity separately. The renderer never holds cookies.
export async function requestNetease(operation: string, params: Record<string, string | number | boolean> = {}) {
  const scope = getMusicScope();
  const revision = getScopeRevision();
  if (scope.platform !== 'netease') throw new Error('NETEASE_STALE');
  try {
    const result = await tauriInvoke<Record<string, unknown>>('ncm_catalog', {
      uid: scope.userId, request: { ...params, operation },
    });
    if (revision !== getScopeRevision()) throw new Error('NETEASE_STALE');
    return result;
  } catch (err) {
    if (scope.userId && err === 'NETEASE_AUTH' && revision === getScopeRevision()) {
      useNeteaseStore().markExpired();
    }
    throw err;
  }
}
