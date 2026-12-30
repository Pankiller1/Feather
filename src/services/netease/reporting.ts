import { ref } from 'vue';
import { echoSystem } from '@/native/echoSystem';
import { getMusicScope, scopedKey } from '@/services/providers/context';
import { useNeteaseStore } from '@/stores/netease';
import type { Song } from '@/types/music';
import { requestNetease } from './bridge';

const preference = 'player.scrobble.v1';

// Separate from backups and shared preferences. Never copy one account's
// opt-in to another account or count audio played before the user opted in.
export function createNeteaseReporter() {
  const enabled = ref(false);
  const saving = ref(false);
  let owner = getMusicScope();
  let activeId = '';
  let elapsed = 0;
  let pending = Promise.resolve();

  async function restore() {
    const scope = getMusicScope();
    owner = scope;
    activeId = '';
    enabled.value = false;
    if (scope.platform !== 'netease' || !scope.userId) return;
    const value = await echoSystem.kvGetJson(scopedKey(preference, scope), false);
    if (scope === getMusicScope()) enabled.value = value === true;
  }

  async function toggle() {
    if (saving.value || owner !== getMusicScope() || owner.platform !== 'netease') return;
    const account = useNeteaseStore();
    if (!account.loggedIn || account.profile?.userId !== owner.userId) return account.openLogin();
    const scope = owner;
    const next = !enabled.value;
    activeId = '';
    saving.value = true;
    try {
      const write = echoSystem.kvSetJson(scopedKey(preference, scope), next);
      pending = write.catch(() => {});
      await write;
      if (scope === getMusicScope()) enabled.value = next;
    } finally {
      saving.value = false;
    }
  }

  function sample(song: Song, tick: { started: boolean; qualified: boolean; seconds: number }) {
    if (!enabled.value || saving.value || owner !== getMusicScope() || owner.platform !== 'netease' ||
        !owner.userId || song.platform !== 'netease' || song.localFilePath || song.resolvedUrl ||
        !/^[1-9]\d*$/.test(song.id)) {
      activeId = '';
      return;
    }
    if (tick.started) {
      activeId = song.id;
      elapsed = 0;
    }
    if (activeId !== song.id) return;
    elapsed += tick.seconds;
    if (!tick.qualified) return;
    activeId = '';
    const account = useNeteaseStore();
    if (!account.loggedIn || owner.userId !== account.profile?.userId) return;
    const seconds = Math.floor(elapsed);
    // Never replay a timed-out write. The SDK may already have sent one or both events.
    if (seconds > 0) void requestNetease('scrobble', { id: song.id, seconds }).catch(() => {});
  }

  return { enabled, saving, restore, toggle, sample, flush: () => pending };
}
