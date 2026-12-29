import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { activateMusicScope, canUseKugou, getScopeRevision, type MusicPlatform } from '@/services/providers/context';
import type { AccountProfile, VipTierStatus } from '@/types/music';
export type { AccountProfile, VipTierStatus };
import { echoSystem } from '@/native/echoSystem';
import {
  fixCoverUrl,
  isKugouAuthExpiredResponse,
  kugouApi,
  setActiveKugouAuth,
  setKugouAuthExpiredHandler,
  setKugouVerificationHandler,
  type VerificationChallenge,
} from '@/services/kugou/kugouEngine';
import { fetchVipExpiryText } from '@/services/kugou/accountProfileHelpers';

const STORAGE_KEY = 'accounts.v1';
export const VERIFICATION_CANCEL_COOLDOWN_MS = 60_000;

interface PersistedAccounts {
  accounts: AccountProfile[];
  activeUserId: string;
}

function isFutureDate(dateStr?: string): boolean {
  if (!dateStr) return false;
  const ts = Date.parse(String(dateStr).replace(/-/g, '/'));
  return !Number.isNaN(ts) && ts > Date.now();
}

function parseVipTiers(vipData: Record<string, any> | null, fallbackListenExpiry: string) {
  const busiList: any[] = Array.isArray(vipData?.busi_vip) ? vipData!.busi_vip : [];

  const findTier = (pred: (item: any) => boolean): VipTierStatus => {
    const matched = busiList.find(pred);
    if (!matched) return { active: false };
    const end = String(matched.vip_end_time || matched.end_time || '').trim();
    const active = Number(matched.is_vip) === 1 && (!end || isFutureDate(end));
    return { active, endTime: active ? end || undefined : undefined };
  };

  // KuGou Concept Edition populates su_vip_end_time even for non-SVIP accounts,
  // so strictly trust busi_vip.is_vip === 1 for legacy fields and focus UI on Concept + Listen VIP.
  const svip = findTier((b) => /svip|super/i.test(String(b?.product_type || b?.busi_type || '')));
  const luxuryVip = findTier((b) => /^vip$/i.test(String(b?.product_type || '')) || /luxury|music/i.test(String(b?.busi_type || '')));

  let conceptVip = findTier((b) => /concept|youth/i.test(String(b?.busi_type || b?.product_type || '')));
  if (!conceptVip.active && vipData?.m_end_time) {
    const end = String(vipData.m_end_time).trim();
    if (isFutureDate(end)) conceptVip = { active: true, endTime: end };
  }

  let listenVip = findTier((b) => /tvip|roam|listen|changting/i.test(String(b?.product_type || b?.busi_type || '')));
  const listenFallback = String(vipData?.tvip_end_time || vipData?.roam_end_time || fallbackListenExpiry || '').trim();
  if ((!listenVip.active || !listenVip.endTime) && isFutureDate(listenFallback)) {
    listenVip = { active: true, endTime: listenFallback };
  }

  return { svip, luxuryVip, conceptVip, listenVip };
}

export const useAccountsStore = defineStore('accounts', () => {
  // Only KuGou owns the original encrypted accounts.v1 record. A provider
  // without a session must not inherit the first account through the fallback.
  const kugouAccounts = ref<AccountProfile[]>([]);
  const kugouUserId = ref('');
  const accounts = computed({
    get: () => canUseKugou() ? kugouAccounts.value : [],
    set: (value: AccountProfile[]) => { if (canUseKugou()) kugouAccounts.value = value; },
  });
  const activeUserId = computed({
    get: () => canUseKugou() ? kugouUserId.value : '',
    set: (value: string) => { if (canUseKugou()) kugouUserId.value = value; },
  });
  const refreshing = ref(false);
  const expiredReason = ref('');
  const kugouExpired = ref(false);
  const sessionExpired = computed({
    get: () => canUseKugou() && kugouExpired.value,
    set: (value: boolean) => { if (canUseKugou()) kugouExpired.value = value; },
  });
  const sessionExpiredReason = computed(() => canUseKugou() ? expiredReason.value : '');

  const pendingChallenge = ref<VerificationChallenge | null>(null);
  let challengeResolver: ((ok: boolean) => void) | null = null;
  let pendingChallengePromise: Promise<boolean> | null = null;
  let verificationSuppressedUntil = 0;

  const kugouAccount = computed(() =>
    kugouAccounts.value.find(a => a.userid === kugouUserId.value) || kugouAccounts.value[0] || null);
  const kugouLoggedIn = computed(() => Boolean(kugouAccount.value?.token) && !kugouExpired.value);
  const activeAccount = computed(() => canUseKugou() ? kugouAccount.value : null);
  const isLoggedIn = computed(() => Boolean(activeAccount.value?.token) && !sessionExpired.value);

  function markSessionExpired(reason?: string) {
    if (!activeAccount.value?.token) return;
    sessionExpired.value = true;
    expiredReason.value = String(reason || '').trim() || '登录状态已过期，请重新登录';
  }

  function clearSessionExpired() {
    sessionExpired.value = false;
    expiredReason.value = '';
  }

  function syncActiveAuth() {
    const acc = activeAccount.value;
    setActiveKugouAuth(
      acc
        ? {
            token: acc.token,
            userid: acc.userid,
            t1: acc.t1,
            vipType: acc.vipType || (acc.isVip ? 6 : 0),
            vipToken: acc.vipToken,
          }
        : null,
    );
  }

  // Serialize profile and selection writes to the encrypted KuGou record.
  let pendingWrite = Promise.resolve();
  function persist(next?: AccountProfile[], userid?: string) {
    // Background profile updates queued during a switch must use the selection
    // at write time. Only an explicit selection may replace the active ID.
    const write = pendingWrite.then(() => echoSystem.kvSetJson(STORAGE_KEY, {
      accounts: next ?? kugouAccounts.value, activeUserId: userid ?? kugouUserId.value,
    }));
    pendingWrite = write.catch(() => {});
    return write;
  }

  type ChangeSession = (commit: () => Promise<void>) => Promise<void>;
  let changeSession: ChangeSession | undefined;

  function activatePlatform(platform: MusicPlatform, neteaseUserId = '') {
    if (pendingChallenge.value) resolveVerification(false);
    resetVerificationCooldown();
    refreshing.value = false;
    activateMusicScope(platform, platform === 'kugou' ? kugouAccount.value?.userid || '' : neteaseUserId);
    syncActiveAuth();
  }

  async function hydrate(options: {
    deferNetworkRefresh?: boolean;
    platform?: MusicPlatform;
    neteaseUserId?: string;
    changeSession?: ChangeSession;
  } = {}) {
    const saved = await echoSystem.kvGetJson<PersistedAccounts>(STORAGE_KEY, {
      accounts: [],
      activeUserId: '',
    });
    kugouAccounts.value = Array.isArray(saved.accounts) ? saved.accounts : [];
    kugouUserId.value = kugouAccounts.value.some(a => a.userid === saved.activeUserId)
      ? saved.activeUserId : kugouAccounts.value[0]?.userid || '';
    changeSession = options.changeSession;
    activatePlatform(options.platform ?? 'kugou', options.neteaseUserId);

    setKugouVerificationHandler((challenge) => requestVerification(challenge));
    setKugouAuthExpiredHandler((reason) => {
      markSessionExpired(reason);
    });

    if (activeAccount.value && !options.deferNetworkRefresh) {
      void refreshAccountProfile(activeAccount.value.userid);
    }
  }

  function requestVerification(challenge: VerificationChallenge): Promise<boolean> {
    if (!canUseKugou()) return Promise.resolve(false);
    if (pendingChallengePromise) {
      return pendingChallengePromise;
    }
    if (Date.now() < verificationSuppressedUntil) {
      return Promise.resolve(false);
    }
    pendingChallengePromise = new Promise<boolean>((resolve) => {
      pendingChallenge.value = challenge;
      challengeResolver = resolve;
    });
    return pendingChallengePromise;
  }

  function resolveVerification(passed: boolean) {
    const fn = challengeResolver;
    challengeResolver = null;
    pendingChallengePromise = null;
    pendingChallenge.value = null;
    if (passed) {
      verificationSuppressedUntil = 0;
    } else {
      verificationSuppressedUntil = Date.now() + VERIFICATION_CANCEL_COOLDOWN_MS;
    }
    fn?.(passed);
  }

  function resetVerificationCooldown() {
    verificationSuppressedUntil = 0;
  }

  let selecting = false;
  async function saveSelection(next: AccountProfile[], userid: string, refresh: boolean) {
    const changed = userid !== activeUserId.value;
    const commit = async () => {
      await persist(next, userid);
      kugouAccounts.value = next;
      kugouUserId.value = userid;
      if (changed || refresh) clearSessionExpired();
      if (changed) activatePlatform('kugou');
      else syncActiveAuth();
    };
    if (selecting) return;
    selecting = true;
    try {
      if (changed && changeSession) await changeSession(commit);
      else await commit();
    } finally {
      selecting = false;
    }
    if (refresh && (!changed || !changeSession) && activeUserId.value === userid) void refreshAccountProfile(userid);
  }

  async function addOrUpdateAccount(profile: AccountProfile) {
    if (!canUseKugou()) return;
    const next = [...accounts.value];
    const idx = next.findIndex(a => a.userid === profile.userid);
    if (idx >= 0) next[idx] = { ...next[idx], ...profile, lastUsedAt: Date.now() };
    else next.unshift({ ...profile, addedAt: Date.now(), lastUsedAt: Date.now() });
    await saveSelection(next, profile.userid, true);
  }

  async function switchAccount(userid: string) {
    if (!accounts.value.some(a => a.userid === userid)) return;
    const next = accounts.value.map(a => a.userid === userid ? { ...a, lastUsedAt: Date.now() } : a);
    await saveSelection(next, userid, true);
  }

  async function removeAccount(userid: string) {
    if (!canUseKugou()) return;
    const next = accounts.value.filter(a => a.userid !== userid);
    await saveSelection(next, activeUserId.value === userid ? next[0]?.userid || '' : activeUserId.value, false);
  }

  async function updateVipExpiry(userid: string, expiryText: string) {
    const acc = accounts.value.find((a) => a.userid === userid);
    if (!acc || !expiryText) return;
    acc.tvipEndTime = expiryText;
    acc.vipEndTime = expiryText;
    acc.isVip = true;
    if (acc.vipTiers) {
      acc.vipTiers.listenVip = { active: true, endTime: expiryText };
    }
    await persist();
  }

  async function refreshAccountProfile(userid?: string) {
    const target = accounts.value.find((a) => a.userid === (userid || activeUserId.value));
    if (!target) return;
    const revision = getScopeRevision();
    const current = () => revision === getScopeRevision() && accounts.value.includes(target);
    if (!current()) return;
    refreshing.value = true;
    try {
      const auth = { token: target.token, userid: target.userid };
      const [detailRes, vipRes, expiry] = await Promise.all([
        kugouApi.getUserDetail(auth).catch(() => null),
        kugouApi.getUserVipDetail(auth).catch(() => null),
        fetchVipExpiryText(auth).catch(() => ''),
      ]);

      if (!current()) return;
      if (isKugouAuthExpiredResponse(detailRes) || isKugouAuthExpiredResponse(vipRes)) {
        if (target === activeAccount.value) markSessionExpired();
        return;
      }

      const data = detailRes?.body?.data;
      if (data && typeof data === 'object') {
        if (target === activeAccount.value) clearSessionExpired();
        if (data.nickname) target.nickname = String(data.nickname);
        if (data.pic) target.avatar = fixCoverUrl(String(data.pic), 240);
        if (data.vip_type !== undefined) target.vipType = Number(data.vip_type);
        if (data.p_grade !== undefined) target.pGrade = Number(data.p_grade);
        if (data.friends !== undefined) target.friends = Number(data.friends);
        if (data.follows !== undefined) target.follows = Number(data.follows);
        if (data.fans !== undefined) target.fans = Number(data.fans);
        if (data.n_visitors !== undefined || data.visitors !== undefined) {
          target.visitors = Number(data.n_visitors ?? data.visitors ?? 0);
        }
        if (data.gender !== undefined) target.gender = Number(data.gender);
        if (data.province) target.province = String(data.province);
        if (data.city) target.city = String(data.city);
        if (data.rtime) target.registerTime = Number(data.rtime);
        if (data.duration !== undefined) target.listenDurationMin = Number(data.duration);
      }

      const vipData = vipRes?.body?.data ?? null;
      const tiers = parseVipTiers(vipData, expiry || target.tvipEndTime || '');
      target.vipTiers = tiers;

      const bestListenExpiry = expiry || tiers.listenVip.endTime || '';
      if (bestListenExpiry) {
        target.tvipEndTime = bestListenExpiry;
        target.vipEndTime = bestListenExpiry;
        target.isVip = true;
      }
      // Opportunistically obtain vip_token (used by /v6/priv_url for true VIP FLAC / Hi-Res) if missing
      if (!target.vipToken && target.token && target.userid) {
        try {
          const tokRes = await kugouApi.refreshToken({ token: target.token, userid: target.userid, t1: target.t1 });
          if (!current()) return;
          const td = tokRes?.body?.data ?? tokRes?.body ?? {};
          const nextVipTok = String(td?.vip_token || '').trim();
          const nextTok = String(td?.token || '').trim();
          if (nextVipTok) target.vipToken = nextVipTok;
          if (nextTok) target.token = nextTok;
        } catch {
          // non-fatal: keep existing session token
        }
      }
      if (!current()) return;
      if (target.userid === activeUserId.value) {
        syncActiveAuth();
      }
      await persist();
    } finally {
      if (current()) refreshing.value = false;
    }
  }

  return {
    accounts,
    kugouAccount: computed(() => {
      const a = kugouAccount.value;
      return a ? { userid: a.userid, nickname: a.nickname } : null;
    }),
    kugouLoggedIn,
    activatePlatform,
    activeUserId,
    activeAccount,
    isLoggedIn,
    sessionExpired,
    sessionExpiredReason,
    refreshing,
    pendingChallenge,
    markSessionExpired,
    clearSessionExpired,
    hydrate,
    requestVerification,
    resolveVerification,
    resetVerificationCooldown,
    addOrUpdateAccount,
    switchAccount,
    removeAccount,
    updateVipExpiry,
    refreshAccountProfile,
  };
});
