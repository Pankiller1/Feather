import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { echoSystem } from '@/native/echoSystem';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import { useAccountsStore, type AccountProfile } from '@/stores/accounts';
import { useConnectStore } from '@/services/sync/meluneConnectService';
import { useStatsStore } from '@/stores/stats';
import { usePhoneReplay, decodeDesktopCode } from '@/stores/phoneReplay';
import { useDesktopPhoneReplay } from '@/stores/desktopPhoneReplay';
import { beginReplayPair, newPairCode } from '@/services/sync/replayPairing';
import { phoneArchive, readPhoneArchive } from '@/services/sync/phoneArchive';
import { collectPeriodTracks } from '@/utils/replayPeriod';

const uid = '321';
const mobile = 'mobile-fixture';
const desktop = 'pc-fixture';
const hash = 'a'.repeat(32);
const song = {
  id:'song', hash, title:'听歌样例', artist:'歌手', album:'专辑', duration:174,
  coverUrl:'https://example.org/secret.jpg', resolvedUrl:'https://example.org/secret.mp3',
  cloudFileId:'secret', fileId:456,
};
let kv: Map<string, unknown>;
async function device(id: string) {
  const pinia = createPinia();
  const accounts = useAccountsStore(pinia);
  accounts.accounts = [{ userid:uid, token:'secret-token' } as AccountProfile];
  vi.spyOn(useConnectStore(pinia), 'ensureLocalDeviceId').mockResolvedValue(id);
  const stats = useStatsStore(pinia);
  await stats.hydrate(uid, 'kugou', id === mobile);
  return { stats, accounts, pinia };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 23, 23, 30));
  setActivePinia(createPinia());
  kv = new Map();
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(k: string, fallback:T) =>
    kv.has(k) ? kv.get(k) as T : fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (k,v) => {
    kv.set(k, JSON.parse(JSON.stringify(v)));
  });
  vi.spyOn(echoSystem, 'kvDelete').mockImplementation(async k => { kv.delete(k); });
});

afterEach(() => {
  __setMeluneRuntimeForTest(null);
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Replay phone pairing', () => {
  it('accepts a phone QR or a plain code, separating accounts and desktop pairs', () => {
    const code = newPairCode();
    const url = 'feather-replay://pair/' + code + '?ip=192.168.0.1&os=windows';
    expect(decodeDesktopCode(url)?.name).toBe('Windows');
    expect(decodeDesktopCode(code)?.host).toBe('');
    expect(decodeDesktopCode('https://example.org/' + code)).toBeNull();
    const host = beginReplayPair(uid, desktop, code, true, true)!;
    const guest = beginReplayPair(uid, mobile, code, false, true)!;
    expect(host.key).toBe(guest.key);
    expect(host.key).not.toBe(beginReplayPair('another', mobile, code, false, true)?.key);
    expect(host.key).not.toBe(beginReplayPair(uid, desktop, code, true)?.key);
    expect(host.confirm(guest.hello)?.key).toBe(guest.confirm(host.hello)?.key);
    expect(host.confirm(host.hello)).toBeNull();
    expect(beginReplayPair(uid, mobile, code, false)).toBeNull();
  });

  it('only uploads the phone, merges once, and restores detail without contaminating local tracks', async () => {
    const pc = await device(desktop);
    pc.stats.recordSongPlay(song);
    for (let i=0;i<2;i++) pc.stats.addListeningDeltaSec(10);
    const desktopStorage = kv;
    kv = new Map();
    const phone = await device(mobile);
    phone.stats.recordSongPlay(song);
    phone.stats.recordSongPlay(song);
    for (let i=0;i<3;i++) phone.stats.addListeningDeltaSec(14);
    await phone.stats.mergePeerShards({ [desktop]:pc.stats.exportOwnShard(desktop, 'macos', 'replay') }, mobile);
    const raw = phoneArchive(phone.stats.exportOwnShard(mobile, 'android', 'replay'), phone.stats.listenedTracks);
    const data = JSON.stringify(raw);
    expect(data).not.toMatch(/secret|example\.org|resolvedUrl|fileId|cloudFileId|token|playlist/i);
    expect(readPhoneArchive(data, 'mobile-someoneelse')).toBeNull();
    const shard = readPhoneArchive(data, mobile)!;
    expect(shard.totalPlays).toBe(2);
    kv = desktopStorage;
    for (let i = 0; i < 3; i++) await pc.stats.mergePeerShards({ [mobile]:shard }, desktop);
    expect(pc.stats.totalSeconds).toBe(62);
    expect(pc.stats.totalPlays).toBe(3);
    expect(pc.stats.listenedTracks[hash].count).toBe(1);
    expect(pc.stats.exportOwnShard(desktop,'macos','replay').totalPlays).toBe(1);
    const restored = await device(desktop);
    expect(restored.stats.listenedTracks[hash].count).toBe(1);
    expect(restored.stats.replayTracks[hash].count).toBe(3);
    const report = collectPeriodTracks('2026-10','month', restored.stats.monthly, restored.stats.replayTracks);
    expect(report.repeat?.count).toBe(2);
    expect(report.ranking[0].count).toBe(3);
    expect(restored.stats.monthly['2026-10'].hours[23].seconds).toBe(62);
  });

  it('keeps Android guest, account and second account histories separate across restarts', async () => {
    const stats = useStatsStore();
    await stats.hydrate('', 'kugou', true);
    stats.recordSongPlay({ ...song, hash:'guest' });
    await stats.hydrate(uid, 'kugou', true);
    expect(stats.totalPlays).toBe(0);
    stats.recordSongPlay(song);
    await stats.hydrate('other', 'kugou', true);
    expect(Object.keys(stats.listenedTracks)).toEqual([]);
    stats.recordSongPlay({ ...song, hash:'other' });
    await stats.hydrate('', 'kugou', true);
    expect(Object.keys(stats.listenedTracks)).toEqual(['guest']);
    const restarted = await device(mobile);
    expect(Object.keys(restarted.stats.listenedTracks)).toEqual([hash]);
    expect(restarted.stats.exportOwnShard(mobile, 'android', 'replay').totalPlays).toBe(1);
  });

  it('sends nothing without a pair, retries unsaved changes, and stops on logout or forget', async () => {
    const { pinia, stats, accounts } = await device(mobile);
    const phone = usePhoneReplay(pinia);
    const code = newPairCode();
    const host = beginReplayPair(uid, desktop, code, true, true)!;
    let key = '';
    const send = vi.spyOn(echoSystem,'uploadReplay').mockImplementation(async (secret, _, data) => {
      if (secret === host.key) {
        expect(data).not.toContain('totalPlays');
        key = host.confirm(data)!.key;
        return { host:'10.0.0.2', receipt:host.hello };
      }
      expect(secret).toBe(key);
      expect(JSON.parse(data).platform).toBe('android');
      return { host:'10.0.0.2', receipt:'saved' };
    });
    await phone.start();
    await phone.sync(true);
    expect(send).not.toHaveBeenCalled();
    expect(await phone.pair(code)).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(phone.computers[0].lastSync).toBe(Date.now());
    await phone.sync();
    expect(send).toHaveBeenCalledTimes(2);
    stats.recordSongPlay(song);
    send.mockRejectedValueOnce(new Error('offline'));
    await phone.sync();
    expect(phone.waiting).toEqual([desktop]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(phone.waiting).toEqual([]);
    expect(send).toHaveBeenCalledTimes(4);
    accounts.sessionExpired = true;
    await phone.sync(true);
    expect(send).toHaveBeenCalledTimes(4);
    accounts.sessionExpired = false;
    await phone.forget(desktop);
    await phone.start();
    expect(phone.computers).toEqual([]);
    expect(send).toHaveBeenCalledTimes(4);
    phone.stop();
  });

  it('only returns a receipt after the matching archive is written', async () => {
    const { pinia, stats } = await device(desktop);
    type Args = { session:string; key:string; hello:string };
    let active: Args;
    let emit: (e: unknown) => void;
    const replies: string[] = [];
    __setMeluneRuntimeForTest('tauri', {
      async invoke<T>(cmd:string, args?:Record<string, unknown>) {
        if (cmd === 'echo_replay_phone_listen') active = args as Args;
        if (cmd === 'echo_replay_phone_ack') {
          replies.push(String(args!.ticket));
          return true as T;
        }
        return '10.0.0.2' as T;
      },
      async listen(event, callback) {
        if (event === 'replay-phone') emit = callback as typeof emit;
        return () => {};
      },
      convertFileSrc: path => path,
    });
    const receiver = useDesktopPhoneReplay(pinia);
    await receiver.start();
    receiver.pair();
    await vi.advanceTimersByTimeAsync(1);
    const pair = beginReplayPair(uid, mobile, receiver.code, false, true)!;
    const deliver = async (ticket:string, data:unknown) => {
      emit({ kind:'incoming', session:active.session, data:JSON.stringify(data), ticket });
      await vi.advanceTimersByTimeAsync(1);
    };
    const saved = pair.confirm(active!.hello)!;
    await deliver('pair',JSON.parse(pair.hello));
    expect(active!.key).toBe(saved.key);
    expect(active!.hello).toBe('');
    expect(receiver.paired).toBe(true);
    const data = phoneArchive(stats.exportOwnShard(mobile, 'android', 'replay'), {});
    await deliver('other',{ ...data, deviceId:'mobile-other' });
    expect(replies).toEqual(['pair']);
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('disk'));
    await deliver('failed',data);
    expect(replies).toEqual(['pair']);
    await deliver('ok',data);
    expect(replies).toEqual(['pair','ok']);
    expect(stats.peerShards[mobile].platform).toBe('android');
    await receiver.forget();
    expect(active!.session).toBe('');
    receiver.stop();
  });
});
