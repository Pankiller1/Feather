import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { echoSystem } from '@/native/echoSystem';
import { isDesktopRuntime, isMacDesktopRuntime, tauriInvoke, tauriListen } from '@/platform/runtime';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { useConnectStore } from '@/services/sync/meluneConnectService';
import { parseReplayPayload, replayAccountKey, replayPayload, replayRosterWithSelf } from '@/services/sync/replayPayload';
import {
  beginReplayPair, newPairCode, pairStorageKey, PAIR_TIMEOUT, validPair, type SavedPair,
} from '@/services/sync/replayPairing';
import { useAccountsStore } from './accounts';
import { useStatsStore } from './stats';

const ENABLED = 'replay.lan.enabled.v1';
const CACHE = 'replay.lan.credential.v1';
const TTL = 24 * 60 * 60 * 1000;
const PEER_TIMEOUT = 15_000;
const MATCH_GRACE = 6_000; // Allow two more beacons after either side changes credentials.
const SUCCESS_GRACE = 60_000;
const newSession = () => crypto.getRandomValues(new Uint32Array(4)).join('-');
interface CachedKey { uid: string; key: string; at: number }
interface LanEvent {
  session: string;
  kind: 'nearby' | 'snapshot' | 'listening' | 'blocked' | 'transfer-failed';
  data: string;
}

export const useReplayLanStore = defineStore('replayLan', () => {
  const stats = useStatsStore();
  const accounts = useAccountsStore();
  const connect = useConnectStore();
  const enabled = ref(true);
  const ready = ref(false);
  const lastSync = ref(0);
  const checking = ref(false);
  const checkFailed = ref(false);
  const blocked = ref(false);
  const coolingDown = ref(false);
  const now = ref(Date.now());
  const lastNearby = ref(0);
  const unmatchedSince = ref(0);
  const transferFailedAt = ref(0);
  const saved = shallowRef<SavedPair | null>(null);
  const pending = shallowRef<ReturnType<typeof beginReplayPair>>(null);
  const paired = computed(() => !!saved.value);
  const pairing = computed(() => !!pending.value);
  const pairCode = ref('');
  const pairError = ref<'' | 'invalid' | 'expired' | 'storage' | 'offline'>('');
  let pairTimer: ReturnType<typeof setTimeout> | undefined;
  let pairRequest = 0;
  const status = computed(() => {
    if (blocked.value) return 'blocked';
    // A second desktop may fail to connect back after a successful two-way transfer.
    if (lastSync.value && now.value - lastSync.value < SUCCESS_GRACE) return 'synced';
    if (transferFailedAt.value && now.value - transferFailedAt.value < PEER_TIMEOUT) return 'transfer-failed';
    if (checking.value) return 'checking';
    if (checkFailed.value) return 'offline';
    if (lastNearby.value && now.value - lastNearby.value < PEER_TIMEOUT) {
      if (unmatchedSince.value && lastNearby.value - unmatchedSince.value >= MATCH_GRACE) return 'unmatched';
      return 'discovering';
    }
    return lastSync.value ? 'synced' : 'waiting';
  });
  let session = '';
  let uid = '';
  const deviceId = ref('');
  const canSyncNow = computed(() => !!deviceId.value && !!active(session) && !checking.value && !coolingDown.value && !pairing.value);
  let credential: CachedKey | null = null;
  let rosterWithSelf = '';
  let includeSelf = false;
  let unlisten: (() => void) | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let cooldown: ReturnType<typeof setTimeout> | undefined;
  let lastPublished = '';
  let lastCheck = 0;
  let queue = Promise.resolve();
  const received = new Map<string, string>();

  function active(id: string) {
    return id && id === session && enabled.value && accounts.isLoggedIn && uid === accounts.activeAccount?.userid;
  }

  // Serialize stop/start commands, including rapid switches between accounts.
  function update(id: string, key: string, snapshot: string) {
    queue = queue.then(async () => {
      if (id && !active(id)) return;
      await tauriInvoke('echo_replay_lan_update', { session: id, key, snapshot });
    }).catch(() => {
      if (id === session) {
        blocked.value = true;
        lastPublished = '';
      }
    });
    return queue;
  }

  function publish(force = false) {
    if (!active(session) || !deviceId.value) return;
    if (pending.value) {
      if (Date.now() >= pending.value.expires) return expirePairing();
      if (force) return update(session, pending.value.key, pending.value.hello);
      return;
    }
    if (credential && Date.now() - credential.at >= TTL) {
      credential = null;
      force = true;
    }
    const shard = stats.exportOwnShard(deviceId.value, isMacDesktopRuntime() ? 'macos' : 'windows', 'replay');
    const payload = replayPayload(shard);
    const content = JSON.stringify({ ...payload, updatedAt: 0 });
    if (!force && lastPublished === content) return;
    lastPublished = content;
    const key = credential && (saved.value?.key || (includeSelf && rosterWithSelf) || credential.key);
    return update(session, key || '', JSON.stringify(payload));
  }

  async function matchAccount(id: string, manual = false) {
    if (checking.value || (!manual && lastCheck && Date.now() - lastCheck < 55_000)) return;
    lastCheck = now.value = Date.now();
    checking.value = true;
    try {
      const result = await kugouApi.getLoginDevices();
      if (!active(id)) return;
      const key = result.ok && replayAccountKey(uid, result.devices);
      if (!key) throw new Error('No private login device list');
      const changed = key !== credential?.key;
      rosterWithSelf = replayRosterWithSelf(uid, result);
      if (changed) includeSelf = false;
      credential = { uid, key, at: Date.now() };
      checkFailed.value = false;
      if (changed) unmatchedSince.value = 0;
      if (changed || manual) await publish(true);
      if (active(id)) await echoSystem.kvSetJson(CACHE, credential).catch(() => {});
    } catch {
      if (!active(id)) return;
      checkFailed.value = true;
      // Even offline, retry discovery with any unexpired same-account credential.
      if (manual) await publish(true);
    } finally {
      if (active(id)) checking.value = false;
    }
  }

  function syncNow() {
    if (!canSyncNow.value) return;
    coolingDown.value = true;
    cooldown = setTimeout(() => { coolingDown.value = false; }, 5_000);
    return matchAccount(session, true);
  }

  // Isolate every pairing hello from real snapshots, including queued events
  // from a cancelled attempt or a previous transport on the same account.
  function restartTransport() {
    session = newSession();
    checking.value = false;
    lastSync.value = lastNearby.value = unmatchedSince.value = transferFailedAt.value = 0;
    received.clear();
    return publish(true);
  }

  function clearPending() {
    pairRequest++;
    clearTimeout(pairTimer);
    pending.value = null;
    pairCode.value = pairError.value = '';
  }

  function cancelPairing() {
    const restart = pairing.value && active(session);
    clearPending();
    if (restart) void restartTransport();
  }

  function expirePairing() {
    cancelPairing();
    pairError.value = 'expired';
  }

  async function beginPair(input: string, host: boolean) {
    const id = session;
    if (!active(id) || !deviceId.value || paired.value || pairing.value || checking.value) return;
    const request = ++pairRequest;
    pairError.value = '';
    if (!credential || checkFailed.value || Date.now() - credential.at >= 55_000) {
      await matchAccount(id, true);
    }
    if (!active(id) || request !== pairRequest) return;
    if (!credential || checkFailed.value) { pairError.value = 'offline'; return; }
    const attempt = beginReplayPair(uid, deviceId.value, input, host);
    if (!attempt) { pairError.value = 'invalid'; return; }
    pending.value = attempt;
    pairCode.value = host ? input : '';
    pairTimer = setTimeout(expirePairing, PAIR_TIMEOUT);
    await restartTransport();
  }

  async function confirmPair(data: string) {
    const attempt = pending.value;
    if (!attempt) return;
    if (Date.now() >= attempt.expires) return expirePairing();
    const pair = attempt.confirm(data);
    if (!pair) return;
    clearPending();
    saved.value = pair;
    void restartTransport();
    try {
      await echoSystem.kvSetJson(pairStorageKey(uid), pair);
    } catch {
      if (saved.value === pair) pairError.value = 'storage';
    }
  }

  async function forgetPair() {
    const id = session;
    if (!active(id) || !paired.value) return;
    try {
      await echoSystem.kvDelete(pairStorageKey(uid));
    } catch {
      if (active(id)) pairError.value = 'storage';
      return;
    }
    if (!active(id)) return;
    saved.value = null;
    pairError.value = '';
    await restartTransport();
  }

  async function receive(event: LanEvent) {
    const id = event.session;
    if (!active(id)) return;
    now.value = Date.now();
    if (event.kind === 'nearby') {
      if (pairing.value) return;
      if (event.data !== 'unmatched' || !credential || now.value - lastNearby.value >= PEER_TIMEOUT) {
        unmatchedSince.value = 0;
      }
      if (event.data === 'unmatched' && credential) unmatchedSince.value ||= now.value;
      lastNearby.value = now.value;
      // Try the complete roster only after persistent disagreement. Leave
      // already working v1 sessions and explicitly paired desktops alone.
      if (status.value === 'unmatched' && !includeSelf && !paired.value && !lastSync.value &&
          rosterWithSelf && rosterWithSelf !== credential?.key) {
        includeSelf = true;
        unmatchedSince.value = 0;
        return publish(true);
      }
      return matchAccount(id);
    }
    if (event.kind === 'transfer-failed') { transferFailedAt.value = now.value; return; }
    if (event.kind === 'blocked' || event.kind === 'listening') {
      blocked.value = event.kind === 'blocked';
      return;
    }
    if (event.kind !== 'snapshot' || !credential) return;
    if (pairing.value) return confirmPair(event.data);
    const shard = parseReplayPayload(event.data, deviceId.value);
    if (!shard || (saved.value && shard.deviceId !== saved.value.peer)) return;
    if (received.get(shard.deviceId) !== event.data) {
      received.set(shard.deviceId, event.data);
      try {
        await stats.mergePeerShards({ [shard.deviceId]: shard }, deviceId.value);
      } catch {
        if (active(id)) {
          received.delete(shard.deviceId);
          blocked.value = true;
        }
        return;
      }
    }
    if (active(id)) {
      blocked.value = checkFailed.value = false;
      lastNearby.value = unmatchedSince.value = transferFailedAt.value = 0;
      lastSync.value = now.value = Date.now();
    }
  }

  function stop() {
    if (session) void update('', '', '');
    clearPending();
    saved.value = null;
    rosterWithSelf = '';
    includeSelf = false;
    session = uid = deviceId.value = lastPublished = '';
    credential = null;
    lastSync.value = lastCheck = 0;
    lastNearby.value = unmatchedSince.value = transferFailedAt.value = 0;
    checking.value = checkFailed.value = blocked.value = coolingDown.value = false;
    received.clear();
    clearInterval(timer);
    clearTimeout(cooldown);
    unlisten?.();
    unlisten = undefined;
  }

  async function start() {
    stop();
    if (!isDesktopRuntime() || !accounts.isLoggedIn) return;
    uid = accounts.activeAccount?.userid || '';
    if (!uid) return;
    const id = session = newSession();
    try {
      if (!ready.value) {
        const saved = await echoSystem.kvGetJson(ENABLED, true);
        if (id !== session) return;
        enabled.value = saved !== false;
        ready.value = true;
      }
      if (!active(id)) return;
      const [localId, cached, pair] = await Promise.all([
        connect.ensureLocalDeviceId(), echoSystem.kvGetJson<CachedKey | null>(CACHE, null),
        echoSystem.kvGetJson<SavedPair | null>(pairStorageKey(uid), null),
      ]);
      if (!active(id)) return;
      const cleanup = await tauriListen<LanEvent>('replay-lan', event => { void receive(event); });
      if (!active(id)) { cleanup(); return; }
      unlisten = cleanup;
      deviceId.value = localId;
      if (validPair(pair, localId)) saved.value = pair;
      if (cached?.uid === uid && Date.now() - cached.at < TTL && /^[a-f0-9]{64}$/.test(cached.key)) credential = cached;
      timer = setInterval(() => { now.value = Date.now(); void publish(); }, 15_000);
      await publish(true);
    } catch {
      if (active(id)) blocked.value = true;
    }
  }

  function setEnabled(value: boolean) {
    enabled.value = value;
    if (value) void start();
    else stop();
    void echoSystem.kvSetJson(ENABLED, value).catch(() => { blocked.value = true; });
  }

  return {
    enabled, ready, status, lastSync, start, stop, setEnabled, publish, checking, canSyncNow, syncNow,
    paired, pairing, pairCode, pairError, cancelPairing, forgetPair,
    createPairCode: () => beginPair(newPairCode(), true),
    joinPair: (code: string) => beginPair(code, false),
  };
});
