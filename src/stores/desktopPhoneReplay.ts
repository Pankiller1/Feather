import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import { echoSystem } from '@/native/echoSystem';
import { isDesktopRuntime, tauriInvoke, tauriListen } from '@/platform/runtime';
import { useConnectStore } from '@/services/sync/meluneConnectService';
import { beginReplayPair, newPairCode, PAIR_TIMEOUT, validPair, type SavedPair } from '@/services/sync/replayPairing';
import { readPhoneArchive } from '@/services/sync/phoneArchive';
import { useAccountsStore } from './accounts';
import { useStatsStore } from './stats';

interface PhoneEvent { session: string; kind: 'incoming' | 'blocked' | 'listening'; ticket: string; data: string }
const storage = (uid: string) => 'replay.phone.inbox.v1:' + uid;

export const useDesktopPhoneReplay = defineStore('desktopPhoneReplay', () => {
  const stats = useStatsStore();
  const accounts = useAccountsStore();
  const connect = useConnectStore();
  const saved = shallowRef<SavedPair | null>(null);
  const paired = computed(() => !!saved.value);
  const pending = shallowRef<ReturnType<typeof beginReplayPair>>(null);
  const code = ref('');
  const ip = ref('');
  const ready = ref(false);
  const busy = ref(false);
  const lastReceived = ref(0);
  const error = ref<'' | 'blocked' | 'expired' | 'storage'>('');
  let uid = '';
  let device = '';
  let session = '';
  let epoch = 0;
  let unlisten: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();

  function active(revision: number) {
    return epoch === revision && accounts.isLoggedIn && uid === accounts.activeAccount?.userid &&
      stats.tracksAccountId === uid;
  }

  function listen() {
    const attempt = pending.value;
    const key = attempt?.key ?? saved.value?.key ?? '';
    const id = session = key ? newPairCode() : '';
    const revision = epoch;
    ip.value = '';
    queue = queue.then(async () => {
      if (id && (!active(revision) || id !== session)) return;
      const host = await tauriInvoke<string>('echo_replay_phone_listen', { session:id, key, hello:attempt?.hello || '' });
      if (id && session === id) ip.value = host || '';
    }).catch(() => { if (id && session === id) error.value = 'blocked'; });
    return queue;
  }

  function cancel() {
    if (!pending.value) return;
    clearTimeout(timer);
    pending.value = null;
    code.value = '';
    void listen();
  }

  function pair() {
    if (!active(epoch) || !ready.value || paired.value || busy.value) return;
    clearTimeout(timer);
    error.value = '';
    code.value = newPairCode();
    pending.value = beginReplayPair(uid, device, code.value, true, true);
    if (!pending.value) { code.value = ''; error.value = 'storage'; return; }
    timer = setTimeout(() => { cancel(); error.value = 'expired'; }, PAIR_TIMEOUT);
    void listen();
  }

  async function receive(event: PhoneEvent) {
    const revision = epoch;
    const current = () => active(revision) && !!session && event.session === session;
    if (!current()) return;
    if (event.kind === 'blocked') { error.value = 'blocked'; return; }
    if (event.kind === 'listening') { error.value = ''; return; }
    if (busy.value || event.kind !== 'incoming') return;
    const attempt = pending.value;
    const ack = () => tauriInvoke<boolean>('echo_replay_phone_ack', { ticket:event.ticket });
    busy.value = true;
    try {
      if (attempt) {
        if (attempt.expires <= Date.now()) return;
        const pair = attempt.confirm(event.data);
        if (!pair) return;
        const key = storage(uid);
        await echoSystem.kvSetJson(key, pair);
        if (!current() || !await ack()) {
          await echoSystem.kvDelete(key);
          return;
        }
        if (!current()) return;
        saved.value = pair;
        cancel();
      } else if (saved.value) {
        const archive = readPhoneArchive(event.data, saved.value.peer);
        if (!archive) return;
        await stats.mergePeerShards({ [archive.deviceId]:archive }, device);
        if (!current()) return;
        lastReceived.value = Date.now();
        error.value = '';
        await ack();
      }
    } catch {
      if (current()) error.value = 'storage';
    } finally {
      if (epoch === revision) busy.value = false;
    }
  }

  function stop() {
    epoch++;
    unlisten?.();
    unlisten = undefined;
    clearTimeout(timer);
    pending.value = saved.value = null;
    code.value = ip.value = error.value = '';
    ready.value = busy.value = false;
    lastReceived.value = 0;
    uid = device = '';
    if (session) void listen();
  }

  async function start() {
    stop();
    if (!isDesktopRuntime() || !accounts.isLoggedIn) return;
    uid = accounts.activeAccount?.userid || '';
    const revision = epoch;
    if (!uid || !active(revision)) return;
    try {
      const [local, pair] = await Promise.all([connect.ensureLocalDeviceId(),
        echoSystem.kvGetJson<SavedPair | null>(storage(uid), null)]);
      if (!active(revision)) return;
      const release = await tauriListen<PhoneEvent>('replay-phone', event => { void receive(event); });
      if (!active(revision)) { release(); return; }
      unlisten = release;
      device = local;
      ready.value = true;
      if (validPair(pair, local, true)) {
        saved.value = pair;
        await listen();
      }
    } catch { if (active(revision)) error.value = 'storage'; }
  }

  async function forget() {
    if (!paired.value || busy.value) return;
    const revision = epoch;
    busy.value = true;
    try {
      await echoSystem.kvDelete(storage(uid));
      if (!active(revision)) return;
      saved.value = null;
      lastReceived.value = 0;
      error.value = '';
      await listen();
    } catch { if (active(revision)) error.value = 'storage'; }
    finally { if (epoch === revision) busy.value = false; }
  }

  return { start, stop, code, ip, paired, pair, cancel, forget, ready, busy, error, lastReceived };
});
