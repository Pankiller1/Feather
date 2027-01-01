import { defineStore } from 'pinia';
import { reactive, shallowRef, ref } from 'vue';
import { kugouApi } from '@/services/kugou/kugouEngine';
import type { PlaylistSummary, Song } from '@/types/music';

// Each section owns its request sequence. A late response from an earlier
// account or a previous day must never overwrite the current recommendations.
export function createFeed<T extends { id: string }>(fetchPage: (page: number) => Promise<T[]>) {
  const rows = shallowRef<T[]>([]);
  const pending = ref(false);
  const failed = ref(false);
  const more = ref(false);
  let revision = 0;
  let page = 0;

  function reset() {
    revision++;
    rows.value = [];
    pending.value = failed.value = more.value = false;
    page = 0;
  }
  async function load(append = false) {
    if (pending.value || (append && !more.value)) return;
    const ticket = ++revision;
    pending.value = true;
    failed.value = false;
    const next = append ? page + 1 : 1;
    try {
      const result = await fetchPage(next);
      if (revision !== ticket) return;
      const combined = append ? [...rows.value, ...result] : result;
      const unique = [...new Map(combined.map(item => [item.id, item])).values()];
      more.value = unique.length > (append ? rows.value.length : 0);
      if (!append && !result.length) {
        failed.value = true;
        return;
      }
      rows.value = unique;
      page = next;
    } catch {
      if (revision === ticket) failed.value = true;
    } finally {
      if (revision === ticket) pending.value = false;
    }
  }
  return reactive({ rows, pending, failed, more, load, reset });
}

export const useDiscoveryStore = defineStore('phoneDiscovery', () => {
  const daily = createFeed<Song>(() => kugouApi.getEverydayRecommend());
  const radio = createFeed<Song>(() => kugouApi.getPersonalFm({ mode: 'normal', songPoolId: 0 }));
  const featured = createFeed<PlaylistSummary>(page => kugouApi.getTopPlaylists(page, 20));
  const date = ref(new Date());
  let user = '';

  async function refresh() {
    await Promise.all(user ? [featured.load(), radio.load(), daily.load()] : [featured.load()]);
  }
  function start(uid: string) {
    daily.reset();
    radio.reset();
    featured.reset();
    user = uid;
    date.value = new Date();
    void refresh();
  }
  function checkDate(now = new Date()) {
    if (date.value.toDateString() === now.toDateString()) return;
    date.value = now;
    daily.reset();
    if (user) void daily.load();
  }
  return { daily, radio, featured, date, start, refresh, checkDate };
});
