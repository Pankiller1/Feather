import { beforeEach, afterEach, vi, describe, it, expect } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { useNeteaseStore } from '@/stores/netease';
import { usePlatformsStore } from '@/stores/platforms';
import { getActiveKugouSessionSnapshot, setActiveKugouAuth } from '@/services/kugou/kugouEngine';
import { getMusicScope, activateMusicScope, getScopeRevision } from '@/services/providers/context';
import { requestNetease } from '@/services/netease/bridge';

const user = { userId: '7', nickname: 'Cloud', avatar: '' };
const local = new Map<string, string>();
const actions: string[] = [];
let stored: typeof user | null;
let poll: () => Promise<string>;
let verify: () => Promise<typeof user>;
let catalog: (uid: string) => Promise<unknown>;
async function boot() {
  setActivePinia(createPinia());
  const platforms = usePlatformsStore();
  await platforms.hydrate({
    suspend: async () => { actions.push('suspend'); },
    resume: async () => { actions.push('resume'); },
  });
  return { platforms, store: useNeteaseStore() };
}

beforeEach(() => {
  local.clear();
  local.set('accounts.v1', JSON.stringify({ activeUserId: '7', accounts: [{ userid: '7', token: 'kugou-only' }] }));
  stored = null;
  actions.length = 0;
  poll = async () => 'success';
  verify = async () => user;
  catalog = async uid => ({ uid });
  __setMeluneRuntimeForTest('tauri', {
    invoke: async <T>(cmd: string, args?: Record<string, unknown>) => {
      const req = args?.request as { action: string };
      const key = String(args?.key);
      if (cmd === 'echo_sys_kv_get') return { value: local.get(key) } as T;
      if (cmd === 'echo_sys_kv_set') {
        local.set(key, String(args?.value));
        return undefined as T;
      }
      if (cmd === 'ncm_catalog') return await catalog(String(args?.uid)) as T;
      if (cmd !== 'ncm_session') throw new Error(cmd);
      actions.push(req.action);
      switch (req.action) {
        case 'profile': return stored as T;
        case 'verify': return await verify() as T;
        case 'start': return { ticket: 'ticket', url: 'https://music.163.com/login?codekey=fixture' } as T;
        case 'poll': return await poll() as T;
        case 'accept': stored = user; return user as T;
        case 'logout': stored = null; return undefined as T;
        case 'cancel': return undefined as T;
        default: throw new Error('Unknown native command');
      }
    },
    listen: async () => () => {},
    convertFileSrc: input => input,
  });
});
afterEach(() => {
  __setMeluneRuntimeForTest(null);
  activateMusicScope('kugou', '');
  setActiveKugouAuth(null);
  vi.restoreAllMocks();
});

describe('NetEase native session lifecycle', () => {
  it('restores independent identities with equal IDs and never passes KuGou credentials to NetEase', async () => {
    const { store, platforms } = await boot();
    expect(actions).toEqual(['profile']);
    await expect(requestNetease('hot')).rejects.toThrow('NETEASE_STALE');
    await platforms.switchPlatform('netease');
    expect(getActiveKugouSessionSnapshot().token).toBe('');
    expect(await requestNetease('hot')).toEqual({ uid: '' });
    store.openLogin();
    const qr = await store.startQr();
    await store.pollQr(qr.ticket);
    expect(actions.slice(-4)).toEqual(['poll', 'suspend', 'accept', 'resume']);
    expect(store.loginOpen).toBe(false);
    expect(getMusicScope()).toEqual({ platform: 'netease', userId: '7' });
    const restored = await boot();
    expect(restored.store.loggedIn).toBe(true);
    expect(await requestNetease('daily')).toEqual({ uid: '7' });
    await restored.platforms.switchPlatform('kugou');
    expect(getActiveKugouSessionSnapshot().token).toBe('kugou-only');
    await restored.platforms.switchPlatform('netease');
    expect(restored.store.profile).toEqual(user);
    await restored.store.logout();
    expect(getMusicScope().userId).toBe('');
    expect(stored).toBeNull();
    expect(JSON.parse(local.get('accounts.v1')!).accounts[0].token).toBe('kugou-only');
  });

  it('drops confirmation after dismissing or switching during a poll', async () => {
    const { store, platforms } = await boot();
    await platforms.switchPlatform('netease');
    let finish!: (value: string) => void;
    poll = () => new Promise(resolve => { finish = resolve; });
    store.openLogin();
    const qr = await store.startQr();
    const result = store.pollQr(qr.ticket);
    await platforms.switchPlatform('kugou');
    finish('success');
    await expect(result).rejects.toThrow('NETEASE_STALE');
    expect(actions).toContain('cancel');
    expect(actions).not.toContain('accept');
    expect(stored).toBeNull();
  });

  it('does not expire credentials on network problems and ignores late errors after reauthentication', async () => {
    stored = user;
    const { store, platforms } = await boot();
    await platforms.switchPlatform('netease');
    verify = async () => { throw 'NETEASE_NETWORK'; };
    await store.verify();
    expect(store.loggedIn).toBe(true);
    catalog = async () => { throw 'NETEASE_AUTH'; };
    await expect(requestNetease('daily')).rejects.toBe('NETEASE_AUTH');
    expect(store.expired).toBe(true);
    const rev = getScopeRevision();
    let fail!: (reason: string) => void;
    catalog = () => new Promise((_, reject) => { fail = reject; });
    const stale = requestNetease('daily');
    store.openLogin();
    await store.pollQr((await store.startQr()).ticket);
    expect(getScopeRevision()).toBeGreaterThan(rev);
    fail('NETEASE_AUTH');
    await expect(stale).rejects.toBe('NETEASE_AUTH');
    expect(store.loggedIn).toBe(true);
  });
});
