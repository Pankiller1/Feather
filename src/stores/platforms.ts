import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { echoSystem } from '@/native/echoSystem';
import { useI18n } from '@/i18n';
import { useAccountsStore } from './accounts';
import { useNeteaseStore } from './netease';
import { useUiStore } from './ui';
import { getMusicScope, type MusicPlatform } from '@/services/providers/context';
import { platforms } from '@/services/providers/registry';
import { claimLegacyMusicData } from '@/services/providers/storage';

const ACTIVE_PLATFORM_KEY = 'desktop.activePlatform.v1';

interface SessionHooks {
  suspend: () => Promise<void>;
  resume: () => Promise<void>;
}

export const usePlatformsStore = defineStore('platforms', () => {
  const accounts = useAccountsStore();
  const netease = useNeteaseStore();
  const ui = useUiStore();
  const { t } = useI18n();
  const activePlatform = computed(() => getMusicScope().platform);
  const switching = ref(false);
  const ready = ref(false);
  let hooks: SessionHooks;

  // Login/logout and switching between two KuGou accounts use the same
  // ordering as a provider change. No player reads run between scope writes.
  async function changeSession(commit: () => Promise<void>) {
    if (!ready.value || switching.value) throw new Error('Session change already in progress');
    switching.value = true;
    try {
      await hooks.suspend();
      try {
        await commit();
      } finally {
        // A failed persistence write leaves the previous identity selected.
        await hooks.resume();
      }
    } finally {
      switching.value = false;
    }
  }

  async function hydrate(sessionHooks: SessionHooks) {
    hooks = sessionHooks;
    const saved = await echoSystem.kvGetJson<string>(ACTIVE_PLATFORM_KEY, 'kugou');
    const platform = platforms.find(p => p.id === saved)?.id ?? 'kugou';
    await netease.hydrate(changeSession);
    await accounts.hydrate({ deferNetworkRefresh: true, platform, changeSession, neteaseUserId: netease.profile?.userId });
    await claimLegacyMusicData(accounts.kugouAccount?.userid || '');
    ready.value = true;
  }

  async function switchPlatform(id: MusicPlatform) {
    if (!ready.value || switching.value || !platforms.some(p => p.id === id)) return false;
    if (id === activePlatform.value) return true;
    if (id !== 'netease') netease.closeLogin();
    try {
      await changeSession(async () => {
        await echoSystem.kvSetJson(ACTIVE_PLATFORM_KEY, id);
        accounts.activatePlatform(id, netease.profile?.userId);
      });
      return true;
    } catch {
      ui.showToast(t('platforms.switchFailed'));
      return false;
    }
  }

  return { platforms, activePlatform, switching, ready, hydrate, switchPlatform };
});
