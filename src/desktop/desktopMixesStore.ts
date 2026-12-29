import { canUseKugou, scopedKey } from '@/services/providers/context';
import { defineStore } from 'pinia';
import { computed, shallowRef, watch } from 'vue';
import { durableReference } from '@/utils/listeningHistory';
import { echoSystem } from '@/native/echoSystem';
import { useAccountsStore } from '@/stores/accounts';
import type { Song } from '@/types/music';
import { validRecipe, type MixRecipe } from './smartMixes';

interface MixBase { id: string; name: string; createdAt: number }
export type SavedMix = MixBase & ({ kind: 'smart'; recipe: MixRecipe } | { kind: 'saved'; songs: Song[] });

export const useDesktopMixesStore = defineStore('desktopMixes', () => {
  const accounts = useAccountsStore();
  const storageKey = computed(() => canUseKugou()
    ? 'desktop.mixes.v1.' + (accounts.activeAccount?.userid || 'guest')
    : scopedKey('desktop.mixes.v1'));
  const items = shallowRef<SavedMix[]>([]);
  const loaded = shallowRef(false);
  let chain = Promise.resolve();
  // Serialize saves, including those issued while an account is still loading.
  function hydrate() {
    const key = storageKey.value;
    loaded.value = false;
    items.value = [];
    chain = chain.then(async () => {
      const data = await echoSystem.kvGetJson<SavedMix[]>(key, []);
      if (key !== storageKey.value) return;
      items.value = Array.isArray(data) ? data.filter(m => m?.id && typeof m.name === 'string' &&
        (m.kind === 'smart' ? validRecipe(m.recipe) : m.kind === 'saved' && Array.isArray(m.songs))) : [];
      loaded.value = true;
    });
  }
  watch(storageKey, hydrate, { immediate: true, flush: 'sync' });

  function commit(update: (prev: SavedMix[]) => SavedMix[]) {
    const key = storageKey.value;
    const pending = chain.then(async () => {
      if (key !== storageKey.value || !loaded.value) throw new Error('Account changed');
      const next = update(items.value);
      await echoSystem.kvSetJson(key, next);
      if (key === storageKey.value) items.value = next;
    });
    chain = pending.catch(() => {});
    return pending;
  }

  function identity(name: string) {
    if (!name.trim()) throw new Error('Missing playlist name');
    return { id: globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36) + Math.random().toString(36).slice(2)), name: name.trim(), createdAt: Date.now() };
  }

  async function savePlaylists(groups: { name: string; songs: Song[] }[]) {
    if (!groups.length || groups.some(g => !g.songs.length)) throw new Error('Empty playlist');
    const entries: SavedMix[] = groups.map(({ name, songs }) => ({
      ...identity(name), kind: 'saved', songs: songs.map(durableReference),
    }));
    // A classification is one change. A failed save must not leave half a set.
    await commit(prev => [...entries, ...prev]);
    return entries.map(entry => entry.id);
  }

  async function savePlaylist(name: string, songs: Song[]) {
    return (await savePlaylists([{ name, songs }]))[0];
  }

  async function saveRecipe(name: string, recipe: MixRecipe, editId?: string) {
    if (!validRecipe(recipe)) throw new Error('Invalid rules');
    const entry: SavedMix = { ...identity(name), kind: 'smart', recipe: JSON.parse(JSON.stringify(recipe)) };
    await commit(prev => {
      if (!editId) return [entry, ...prev];
      return prev.map(m => m.id === editId && m.kind === 'smart' ? { ...m, name: entry.name, recipe: entry.recipe } : m);
    });
    return editId || entry.id;
  }

  function rename(id: string, name: string) {
    if (!name.trim()) throw new Error('Missing playlist name');
    return commit(prev => prev.map(m => m.id === id ? { ...m, name: name.trim() } : m));
  }
  function remove(id: string) {
    return commit(prev => prev.filter(m => m.id !== id));
  }
  return { items, loaded, savePlaylist, savePlaylists, saveRecipe, rename, remove };
});
