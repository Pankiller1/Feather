import { shallowRef } from 'vue';

export type MusicPlatform = 'kugou' | 'netease';
export interface MusicScope {
  readonly platform: MusicPlatform;
  readonly userId: string;
}

// One immutable identity per renderer. Requests capture a revision so even an
// A → B → A transition cannot make an old response current again.
const current = shallowRef<MusicScope>({ platform: 'kugou', userId: '' });
const revision = shallowRef(0);

export const getMusicScope = () => current.value;
export const getScopeRevision = () => revision.value;
export const canUseKugou = () => current.value.platform === 'kugou';

export function activateMusicScope(platform: MusicPlatform, userId: string, renewed = false) {
  if (!renewed && current.value.platform === platform && current.value.userId === userId) return;
  current.value = Object.freeze({ platform, userId });
  revision.value++;
}

export function scopedKey(base: string, scope = getMusicScope()): string {
  const account = scope.userId ? 'user:' + encodeURIComponent(scope.userId) : 'guest';
  return base + ':' + scope.platform + ':' + account;
}
