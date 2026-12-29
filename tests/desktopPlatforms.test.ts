import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import { callKugouRoute, getActiveKugouSessionSnapshot, kugouApi, setActiveKugouAuth } from '@/services/kugou/kugouEngine';
import { activateMusicScope, getMusicScope, getScopeRevision, scopedKey } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import { neteaseCatalog } from '@/services/netease/catalog';
import { readScopedValue } from '@/services/providers/storage';
import { usePlatformsStore } from '@/stores/platforms';
import { useAccountsStore } from '@/stores/accounts';
import { useStatsStore } from '@/stores/stats';

const key = 'desktop.activePlatform.v1';
let saved: Map<string, unknown>;
let transitions: string[];

async function boot() {
  setActivePinia(createPinia());
  const store = usePlatformsStore();
  await store.hydrate({
    suspend: async () => { transitions.push('save ' + scopedKey('queue')); },
    resume: async () => { transitions.push('load ' + scopedKey('queue')); },
  });
  return store;
}

beforeEach(() => {
  transitions = [];
  saved = new Map<string, unknown>([
    ['accounts.v1', { activeUserId: 'b', accounts: [
      { userid: 'a', token: 'test-a', nickname: 'First' },
      { userid: 'b', token: 'test-b', nickname: 'Second' },
    ] }],
    ['search.history.v1', ['old query']],
  ]);
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (name, fallback) => saved.has(name)
    ? JSON.parse(JSON.stringify(saved.get(name))) : fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (name, data) => {
    saved.set(name, JSON.parse(JSON.stringify(data)));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  setActiveKugouAuth(null);
  activateMusicScope('kugou', '');
});

describe('desktop provider sessions', () => {
  it('preserves the selected KuGou account and never falls back to its API or credentials in NetEase', async () => {
    saved.set(key, 'unknown');
    const store = await boot();
    const accounts = useAccountsStore();
    expect(store.activePlatform).toBe('kugou');
    expect(getCatalog()).toBe(kugouApi);
    expect(getActiveKugouSessionSnapshot().userid).toBe('b');
    expect(await store.switchPlatform('netease')).toBe(true);
    expect(accounts.activeAccount).toBeNull();
    expect(accounts.activeUserId).toBe('');
    expect(accounts.accounts).toEqual([]);
    expect(accounts.isLoggedIn).toBe(false);
    expect(accounts.kugouLoggedIn).toBe(true);
    expect(getActiveKugouSessionSnapshot().token).toBe('');
    expect(getCatalog()).toBe(neteaseCatalog);
    await expect(callKugouRoute('/user/detail')).rejects.toThrow('session changed');
    expect(transitions).toEqual(['save queue:kugou:user:b', 'load queue:netease:guest']);
    const restarted = await boot();
    expect(restarted.activePlatform).toBe('netease');
    expect(useAccountsStore().activeAccount).toBeNull();
    await restarted.switchPlatform('kugou');
    expect(getActiveKugouSessionSnapshot().token).toBe('test-b');
    expect(useAccountsStore().accounts).toHaveLength(2);
  });

  it('keeps per-account selection on logout and restart and migrates old searches only once', async () => {
    const store = await boot();
    const accounts = useAccountsStore();
    await accounts.switchAccount('a');
    expect(await readScopedValue('search.history.v1', [])).toEqual([]);
    await store.switchPlatform('netease');
    expect(await readScopedValue('search.history.v1', [])).toEqual([]);
    await store.switchPlatform('kugou');
    expect(accounts.activeUserId).toBe('a');
    await accounts.removeAccount('a');
    expect(getMusicScope()).toEqual({ platform: 'kugou', userId: 'b' });
    expect(await readScopedValue('search.history.v1', [])).toEqual(['old query']);
    saved.set(scopedKey('search.history.v1'), []);
    await boot();
    expect(await readScopedValue('search.history.v1', [])).toEqual([]);
    expect(saved.get('search.history.v1')).toEqual(['old query']);
    await useAccountsStore().removeAccount('b');
    expect(getActiveKugouSessionSnapshot().token).toBe('');
    expect(await readScopedValue('search.history.v1', [])).toEqual([]);
  });

  it('rejects overlapping requests and ignores stale profile replies after a round trip', async () => {
    const store = await boot();
    const accounts = useAccountsStore();
    const rev = getScopeRevision();
    let resolve!: (v: any) => void;
    vi.spyOn(kugouApi, 'getUserDetail').mockImplementation(() => new Promise(r => { resolve = r; }));
    vi.spyOn(kugouApi, 'getBatchUnionVipInfo').mockRejectedValue(new Error('offline'));
    vi.spyOn(kugouApi, 'getUserVipDetail').mockRejectedValue(new Error('offline'));
    const pending = accounts.refreshAccountProfile();
    const first = store.switchPlatform('netease');
    expect(await store.switchPlatform('kugou')).toBe(false);
    await first;
    await store.switchPlatform('kugou');
    resolve({ body: { data: { nickname: 'late reply' } } });
    await pending;
    expect(accounts.activeAccount?.nickname).toBe('Second');
    expect(getScopeRevision()).toBeGreaterThan(rev);
    expect(transitions).toHaveLength(4);
  });

  it('never lets a concurrent profile save undo a selection on disk', async () => {
    await boot();
    const accounts = useAccountsStore();
    let release!: () => void;
    let started!: () => void;
    const writing = new Promise<void>(r => { started = r; });
    const gate = new Promise<void>(r => { release = r; });
    vi.mocked(echoSystem.kvSetJson).mockImplementationOnce(async (name, value) => {
      started();
      await gate;
      saved.set(name, JSON.parse(JSON.stringify(value)));
    });
    const switchAccount = accounts.switchAccount('a');
    await writing;
    const update = accounts.updateVipExpiry('b', '2030-01-01');
    release();
    await Promise.all([switchAccount, update]);
    expect(accounts.activeUserId).toBe('a');
    await boot();
    expect(useAccountsStore().activeUserId).toBe('a');
  });

  it('keeps expired account prompts on the originating provider', async () => {
    const store = await boot();
    const accounts = useAccountsStore();
    accounts.markSessionExpired('renew');
    await store.switchPlatform('netease');
    expect(accounts.sessionExpired).toBe(false);
    expect(accounts.sessionExpiredReason).toBe('');
    expect(accounts.kugouLoggedIn).toBe(false);
    await store.switchPlatform('kugou');
    expect(accounts.sessionExpiredReason).toBe('renew');
  });

  it('restores the previous session if the platform preference cannot be stored', async () => {
    const store = await boot();
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('storage unavailable'));
    expect(await store.switchPlatform('netease')).toBe(false);
    expect(transitions).toEqual(['save queue:kugou:user:b', 'load queue:kugou:user:b']);
    expect(store.switching).toBe(false);
    expect(store.activePlatform).toBe('kugou');
    expect(getActiveKugouSessionSnapshot().userid).toBe('b');
  });

  it('isolates Replay for both anonymous and equal numerical user IDs', async () => {
    await boot();
    const stats = useStatsStore();
    await stats.hydrate('', 'netease');
    expect(stats.archiveScope).toBe('.netease.guest');
    expect(saved.has('replay.archive.owner.v1')).toBe(false);
    await stats.hydrate('123', 'kugou');
    expect(stats.archiveScope).toBe('');
    await stats.hydrate('123', 'netease');
    expect(stats.archiveScope).toBe('.netease.user.123');
    expect(saved.get('replay.archive.owner.v1')).toBe('123');
  });
});
