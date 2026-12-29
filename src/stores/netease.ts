import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { isDesktopRuntime, tauriInvoke } from '@/platform/runtime';
import { activateMusicScope, getMusicScope, getScopeRevision } from '@/services/providers/context';

interface Profile {
  userId: string;
  nickname: string;
  avatar: string;
}
type ChangeSession = (commit: () => Promise<void>) => Promise<void>;
type Ticket = { ticket: string; url: string };
type Scan = 'waiting' | 'scanned' | 'expired' | 'success';
const active = () => getMusicScope().platform === 'netease';
const session = <T>(action: string, args: Record<string, string> = {}) =>
  tauriInvoke<T>('ncm_session', { request: { action, ...args } });

export const useNeteaseStore = defineStore('netease', () => {
  const profile = ref<Profile | null>(null);
  const expired = ref(false);
  const loggedIn = computed(() => !!profile.value && !expired.value);
  const loginOpen = ref(false);
  let changeSession: ChangeSession;
  let generation = 0;
  let pending = '';

  async function hydrate(change: ChangeSession) {
    changeSession = change;
    // This is a local read, even when another provider is selected. Network
    // verification is deferred until consent and activation of NetEase.
    profile.value = isDesktopRuntime() ? await session<Profile | null>('profile').catch(() => null) : null;
    expired.value = false;
  }

  function markExpired() {
    if (active() && profile.value) expired.value = true;
  }

  async function verify() {
    if (!active() || !profile.value) return;
    const revision = getScopeRevision();
    const uid = profile.value.userId;
    try {
      const fresh = await session<Profile>('verify', { uid });
      if (revision !== getScopeRevision() || fresh.userId !== uid) return;
      profile.value = fresh;
      expired.value = false;
    } catch (err) {
      // Transient connectivity problems do not invalidate a saved identity.
      if (revision === getScopeRevision() && err === 'NETEASE_AUTH') markExpired();
    }
  }

  function openLogin() {
    if (active()) loginOpen.value = true;
  }

  async function cancelQr(ticket: string) {
    if (!ticket) return;
    if (ticket === pending) pending = '';
    await session<void>('cancel', { ticket });
  }

  function closeLogin() {
    generation++;
    loginOpen.value = false;
    if (pending) void cancelQr(pending).catch(() => {});
  }

  async function startQr() {
    if (!active() || !loginOpen.value) throw new Error('NETEASE_STALE');
    const attempt = ++generation;
    const qr = await session<Ticket>('start');
    if (attempt !== generation || !active() || !loginOpen.value) {
      await cancelQr(qr.ticket);
      throw new Error('NETEASE_STALE');
    }
    pending = qr.ticket;
    return qr;
  }

  async function pollQr(ticket: string): Promise<Scan> {
    const attempt = generation;
    function check() {
      if (!ticket || ticket !== pending || !active() || !loginOpen.value || attempt !== generation) {
        throw new Error('NETEASE_STALE');
      }
    }
    check();
    const status = await session<Scan>('poll', { ticket });
    check();
    if (status !== 'success') return status;
    await changeSession(async () => {
      check();
      const account = await session<Profile>('accept', { ticket });
      pending = '';
      loginOpen.value = false;
      profile.value = account;
      expired.value = false;
      activateMusicScope('netease', account.userId, true);
    });
    return status;
  }

  async function logout() {
    if (!active() || !profile.value) return;
    closeLogin();
    const uid = profile.value.userId;
    await changeSession(async () => {
      await session<void>('logout', { uid });
      profile.value = null;
      expired.value = false;
      activateMusicScope('netease', '');
    });
  }

  return { profile, expired, loggedIn, loginOpen, hydrate, verify, markExpired,
    openLogin, closeLogin, startQr, pollQr, cancelQr, logout };
});
