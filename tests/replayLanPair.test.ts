import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import type { AccountProfile } from '@/stores/accounts';

// Booting two Tauri runtimes in one process must not register mobile plugins twice.
vi.mock('@capacitor/core', async importOriginal => ({
  ...await importOriginal<typeof import('@capacitor/core')>(), registerPlugin: () => ({}),
}));

type Frame = { session: string; key: string; snapshot: string };
type Desktop = Awaited<ReturnType<typeof desktop>>;

// Each desktop needs its own runtime listeners, login API and KV even when both
// receivers are awaiting a write or their publication timers fire together.
async function desktop(platform: 'macos' | 'windows', uid = '111', kv = new Map<string, unknown>()) {
  vi.resetModules();
  const runtime = await import('@/platform/runtime');
  const { echoSystem } = await import('@/native/echoSystem');
  const { kugouApi } = await import('@/services/kugou/kugouEngine');
  const { useConnectStore } = await import('@/services/sync/meluneConnectService');
  const { useAccountsStore } = await import('@/stores/accounts');
  const { useStatsStore } = await import('@/stores/stats');
  const { useReplayLanStore } = await import('@/stores/replayLan');
  const frames: Frame[] = [];
  let emit: (event: unknown) => void;
  runtime.__setMeluneRuntimeForTest('tauri', {
    async invoke<T>(cmd: string, args?: Record<string, unknown>) {
      if (cmd === 'echo_replay_lan_update') frames.push(args as Frame);
      return undefined as T;
    },
    async listen(event, callback) {
      if (event === 'replay-lan') emit = callback as typeof emit;
      return () => {};
    },
    convertFileSrc: path => path,
  });
  vi.spyOn(runtime, 'isMacDesktopRuntime').mockReturnValue(platform === 'macos');
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(key: string, fallback: T) =>
    kv.has(key) ? kv.get(key) as T : fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => {
    kv.set(key, JSON.parse(JSON.stringify(value)));
  });
  vi.spyOn(echoSystem, 'kvDelete').mockImplementation(async key => { kv.delete(key); });
  const mid = platform + '-private-install-id';
  const devices = vi.spyOn(kugouApi, 'getLoginDevices').mockResolvedValue({
    ok: true, devices: [{ mid, dfid: '', isCurrent: true }], currentMid: mid, currentDfid: '',
  } as Awaited<ReturnType<typeof kugouApi.getLoginDevices>>);
  const pinia = createPinia();
  vi.spyOn(useConnectStore(pinia), 'ensureLocalDeviceId').mockResolvedValue('pc-' + platform);
  const accounts = useAccountsStore(pinia);
  accounts.accounts = [{ userid: uid, token: platform + '-token' } as AccountProfile];
  const stats = useStatsStore(pinia);
  await stats.hydrate(uid);
  const lan = useReplayLanStore(pinia);
  await lan.start();
  const latest = () => frames.at(-1)!;
  const deliver = (snapshot: string, session = latest().session) => emit({ session, kind: 'snapshot', data: snapshot });
  return { lan, stats, accounts, kv, latest, deliver, devices };
}

async function exchange(mac: Desktop, win: Desktop) {
  const a = mac.latest();
  const b = win.latest();
  expect(a.key).toMatch(/^[a-f0-9]{64}$/);
  expect(b.key).toBe(a.key);
  mac.deliver(b.snapshot, a.session);
  win.deliver(a.snapshot, b.session);
  await vi.advanceTimersByTimeAsync(1);
}

describe('Replay desktop pairing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 11));
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pairs different private rosters on one account before exchanging any listening history', async () => {
    const mac = await desktop('macos');
    const win = await desktop('windows');
    mac.stats.addListeningDeltaSec(11);
    win.stats.addListeningDeltaSec(7);
    await Promise.all([mac.lan.syncNow(), win.lan.syncNow()]);
    expect(mac.latest().key).not.toBe(win.latest().key);
    await vi.advanceTimersByTimeAsync(5_000);
    await mac.lan.createPairCode();
    const code = mac.lan.pairCode;
    expect(code).toMatch(/^[a-f0-9]{4}([ -][a-f0-9]{4}){7}$/i);
    const archive = win.latest().snapshot;
    await win.lan.joinPair(code);
    expect(win.lan.pairCode).toBe('');
    const handshake = mac.latest();
    const sessions = [mac.latest().session, win.latest().session];
    for (const pc of [mac, win]) {
      expect(pc.lan.pairing).toBe(true);
      expect(pc.lan.paired).toBe(false);
      expect(pc.latest().snapshot).not.toMatch(/totalSeconds|totalPlays|monthly|songs|private-install-id|token/);
      expect(pc.latest().snapshot).not.toContain(code);
      expect(pc.latest().snapshot.toLowerCase()).not.toContain(code.replace(/[ -]/g, '').toLowerCase());
    }
    mac.deliver(archive);
    mac.deliver(handshake.snapshot);
    await vi.advanceTimersByTimeAsync(1);
    expect(mac.lan.pairing).toBe(true);
    expect(mac.stats.totalSeconds).toBe(11);
    await exchange(mac, win);
    expect([mac.stats.totalSeconds, win.stats.totalSeconds]).toEqual([11, 7]);
    for (const [index, pc] of [mac, win].entries()) {
      expect(pc.lan.paired).toBe(true);
      expect(pc.lan.pairing).toBe(false);
      expect(pc.lan.pairCode).toBe('');
      expect(pc.latest().session).not.toBe(sessions[index]);
    }
    const pairedKey = mac.latest().key;
    expect(pairedKey).not.toBe(handshake.key);
    mac.deliver(JSON.stringify({ ...JSON.parse(win.latest().snapshot), deviceId: 'pc-third' }));
    await vi.advanceTimersByTimeAsync(1);
    expect(mac.stats.totalSeconds).toBe(11);
    expect(mac.lan.lastSync).toBe(0);
    await exchange(mac, win);
    await exchange(mac, win);
    for (const pc of [mac, win]) {
      expect(pc.lan.status).toBe('synced');
      expect(pc.stats.totalSeconds).toBe(18);
      pc.lan.stop();
    }

    const otherAccount = await desktop('macos', '222', mac.kv);
    expect(otherAccount.lan.paired).toBe(false);
    expect(otherAccount.latest().key).toBe('');
    expect(otherAccount.stats.totalSeconds).toBe(0);
    otherAccount.lan.stop();
    const restored = await desktop('macos', '111', mac.kv);
    expect(restored.lan.paired).toBe(true);
    expect(restored.latest().key).toBe(pairedKey);
    await restored.lan.syncNow();
    expect(restored.latest().key).toBe(pairedKey);
    await restored.lan.forgetPair();
    expect(restored.lan.paired).toBe(false);
    expect(restored.latest().key).not.toBe(pairedKey);
    await restored.lan.start();
    expect(restored.lan.paired).toBe(false);
    expect(restored.latest().key).not.toBe(pairedKey);
  });

  it('requires a valid code, matching UID and a private login check', async () => {
    const mac = await desktop('macos');
    const win = await desktop('windows', '222');
    await win.lan.joinPair('bad-code');
    expect(win.lan.pairError).toBe('invalid');
    expect(win.lan.pairing).toBe(false);
    await mac.lan.createPairCode();
    await win.lan.joinPair(mac.lan.pairCode);
    // The transport only delivers snapshots when both sides have the same key.
    expect(win.latest().key).toBeTruthy();
    expect(mac.latest().key).not.toBe(win.latest().key);
    expect(win.lan.paired).toBe(false);
    const pending = win.latest();
    await win.lan.cancelPairing();
    win.deliver(mac.latest().snapshot, pending.session);
    await vi.advanceTimersByTimeAsync(1);
    expect(win.latest().session).not.toBe(pending.session);
    expect(win.lan.paired).toBe(false);
    expect(win.lan.pairing).toBe(false);
    expect(win.lan.pairCode).toBe('');
    const offline = await desktop('windows');
    offline.devices.mockRejectedValue(new Error('offline'));
    await offline.lan.joinPair(mac.lan.pairCode);
    expect(offline.lan.pairError).toBe('offline');
    expect(offline.lan.pairing).toBe(false);
  });

  it('expires codes after five minutes and ignores stale events after timeout and logout', async () => {
    const mac = await desktop('macos');
    const win = await desktop('windows');
    win.stats.addListeningDeltaSec(8);
    await win.lan.publish(true);
    const archive = win.latest().snapshot;
    await mac.lan.createPairCode();
    await win.lan.joinPair(mac.lan.pairCode);
    const offer = mac.latest();
    const reply = win.latest();
    win.accounts.sessionExpired = true;
    win.lan.stop();
    win.deliver(offer.snapshot, reply.session);
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1);
    expect(mac.lan.pairError).toBe('expired');
    expect(mac.lan.pairCode).toBe('');
    expect(mac.lan.pairing).toBe(false);
    expect(mac.latest().session).not.toBe(offer.session);
    mac.deliver(reply.snapshot, offer.session);
    mac.deliver(archive, offer.session);
    await vi.advanceTimersByTimeAsync(1);
    expect(mac.lan.paired).toBe(false);
    expect(mac.stats.totalSeconds).toBe(0);
    win.accounts.sessionExpired = false;
    await win.lan.start();
    expect(win.lan.paired).toBe(false);
    expect(win.stats.totalSeconds).toBe(8);
  });
});
