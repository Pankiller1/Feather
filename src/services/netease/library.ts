import { requestNetease } from './bridge';

export function validNeteaseId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value);
}

export function validPlaylistName(name: string) {
  const value = name.trim();
  return value.length > 0 && [...value].length <= 40 && !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

type Edit =
  | { operation: 'setLiked'; id: string; liked: boolean }
  | { operation: 'subscribePlaylist'; id: string; subscribed: boolean }
  | { operation: 'renamePlaylist'; id: string; name: string }
  | { operation: 'deletePlaylist'; id: string }
  | { operation: 'editPlaylistTracks'; id: string; trackId: string; add: boolean };

export async function readLikedIds(): Promise<Set<string>> {
  const { ids } = await requestNetease('likedIds');
  if (!Array.isArray(ids) || !ids.every(validNeteaseId)) throw new Error('NETEASE_INVALID');
  return new Set(ids);
}

// Only explicit acknowledgements may update the UI. A timed-out write may
// already have reached the account, so it must not be retried automatically.
export async function editLibrary({ operation, ...params }: Edit) {
  const result = await requestNetease(operation, params);
  if (result?.ok !== true) throw new Error('NETEASE_REJECTED');
}

export async function createPlaylist(name: string, isPrivate: boolean): Promise<string> {
  const { id } = await requestNetease('createPlaylist', { name, private: isPrivate });
  if (!validNeteaseId(id)) throw new Error('NETEASE_REJECTED');
  return id;
}
