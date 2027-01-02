import { computed, ref, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { useStatsStore } from '@/stores/stats';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { echoSystem } from '@/native/echoSystem';
import { getMusicScope, type MusicScope } from '@/services/providers/context';
import { isMonthKey } from '@/utils/monthlyReport';
import { captureMonth, readMonths, type EchoMonths } from './report';

// A year is assembled from its sealed months. Keeping a single copy also lets an
// explicitly accepted late sync update the monthly and annual editions together.
export const useEchoArchive = defineStore('echoArchive', () => createArchive(false));
export const usePhoneEchoArchive = defineStore('phoneEchoArchive', () => createArchive(true));

function createArchive(phone: boolean) {
  const stats = useStatsStore();
  const clock = useMonthlyReplayStore();
  const sealed = shallowRef<EchoMonths>({});
  const owner = shallowRef<MusicScope>();
  const storageKey = () => (phone ? 'echo.phone.cards.v1' : 'echo.cards.v1') + stats.archiveScope;
  let key = '';
  const ready = computed(() => !!owner.value && owner.value === getMusicScope() && key === storageKey());
  const failed = ref(false);
  const updates = shallowRef<string[]>([]);
  let pending = Promise.resolve();
  let generation = 0;

  function save(next: EchoMonths) {
    const dest = key;
    const version = generation;
    sealed.value = next;
    pending = pending.then(async () => {
      try {
        await echoSystem.kvSetJson(dest, next);
        if (version === generation) failed.value = false;
      } catch {
        if (version === generation) failed.value = true;
      }
    });
    return pending;
  }

  function reconcile() {
    if (!ready.value) return;
    const next = { ...sealed.value };
    let changed = false;
    const newer: string[] = [];
    for (const [id, bucket] of Object.entries(phone ? stats.ownMonthly : stats.monthly)) {
      if (!isMonthKey(id) || id >= clock.current || !(bucket.plays || bucket.seconds)) continue;
      const old = next[id];
      if (!old || (phone && (bucket.plays > old.plays || bucket.seconds > old.seconds + .01))) {
        next[id] = phone ? captureMonth(id, bucket, stats.listenedTracks, stats.ownSongs)
          : captureMonth(id, bucket, stats.replayTracks, stats.songs);
        changed = true;
      } else if (bucket.plays >= old.plays && bucket.seconds >= old.seconds &&
                 (bucket.plays > old.plays || bucket.seconds > old.seconds + 0.01)) {
        newer.push(id);
      }
    }
    updates.value = newer;
    if (changed) return save(next);
  }

  // Track play/merge boundaries, never rescan the track catalog on progress ticks.
  watch([() => clock.current, () => phone ? stats.ownMonthly : stats.songs], reconcile);
  async function hydrate() {
    const revision = ++generation;
    const session = getMusicScope();
    const dest = storageKey();
    owner.value = undefined;
    sealed.value = {};
    updates.value = [];
    failed.value = false;
    await pending;
    const stored = await echoSystem.kvGetJson<EchoMonths>(dest, {});
    if (revision !== generation || dest !== storageKey() || session !== getMusicScope()) return;
    sealed.value = readMonths(stored);
    key = dest;
    owner.value = session;
    await reconcile();
  }

  function update(id: string) {
    if (phone || !ready.value || !updates.value.includes(id) || !stats.monthly[id]) return;
    const next = { ...sealed.value, [id]: captureMonth(id, stats.monthly[id], stats.replayTracks, stats.songs) };
    updates.value = updates.value.filter(m => m !== id);
    return save(next);
  }
  function retry() {
    if (ready.value) return save(sealed.value);
  }
  return { ready, sealed, updates, failed, hydrate, update, retry };
}
