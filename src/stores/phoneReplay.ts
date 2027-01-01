import { computed, ref, shallowRef, toRaw } from 'vue';
import { defineStore } from 'pinia';
import { echoSystem } from '@/native/echoSystem';
import { useConnectStore } from '@/services/sync/meluneConnectService';
import { beginReplayPair, validPair, type SavedPair } from '@/services/sync/replayPairing';
import { phoneArchive } from '@/services/sync/phoneArchive';
import { useAccountsStore } from './accounts';
import { useStatsStore } from './stats';

interface Desktop extends SavedPair { host: string; lastSync: number; name: string }
const storage = (uid: string) => 'replay.phone.desktops.v1:' + uid;

export function decodeDesktopCode(input: string) {
  const raw = input.trim();
  const match = /^feather-replay:\/\/pair\/([a-fA-F0-9-]+)\?ip=([.0-9]*)&os=(macos|windows)$/.exec(raw);
  const code = (match?.[1] || raw).replace(/[\s-]/g, '');
  if (!/^[a-f0-9]{32}$/i.test(code)) return null;
  return { code, host:match?.[2] || '', name:match ? (match[3] === 'macos' ? 'Mac' : 'Windows') : '电脑' };
}

export const usePhoneReplay = defineStore('phoneReplay', () => {
  const accounts = useAccountsStore();
  const stats = useStatsStore();
  const connect = useConnectStore();
  const targets = shallowRef<Desktop[]>([]);
  const computers = computed(() => targets.value.map(({ peer, name, lastSync }) => ({ peer, name, lastSync })));
  const ready = ref(false);
  const busy = ref(false);
  const error = ref('');
  const waiting = ref<string[]>([]);
  let revision = 0;
  let local = '';
  let uid = '';
  let timer: ReturnType<typeof setInterval> | undefined;
  const sent = new Map<string, string>();

  function active(id: number) {
    return ready.value && revision === id && accounts.isLoggedIn && uid === accounts.activeAccount?.userid &&
      stats.tracksAccountId === uid;
  }

  function stop() {
    revision++;
    clearInterval(timer);
    if (busy.value) void echoSystem.cancelReplayUpload().catch(() => {});
    ready.value = busy.value = false;
    error.value = uid = local = '';
    targets.value = [];
    waiting.value = [];
    sent.clear();
  }

  async function start() {
    stop();
    const id = revision;
    uid = accounts.activeAccount?.userid || '';
    if (!uid || !accounts.isLoggedIn || stats.tracksAccountId !== uid) return;
    try {
      const [device, saved] = await Promise.all([connect.ensureLocalDeviceId(),
        echoSystem.kvGetJson<Desktop[]>(storage(uid), [])]);
      if (id !== revision) return;
      local = device;
      targets.value = Array.isArray(saved) ? saved.filter(p => validPair(p, local)) : [];
      ready.value = true;
      timer = setInterval(() => { void sync(); }, 60_000);
      void sync(true);
    } catch { if (id === revision) error.value = '无法读取配对信息'; }
  }

  async function save(rows: Desktop[], id: number) {
    if (!active(id)) return;
    await echoSystem.kvSetJson(storage(uid), rows);
    if (active(id)) targets.value = rows;
  }

  async function pair(input: string) {
    const id = revision;
    if (!active(id) || busy.value) return false;
    const info = decodeDesktopCode(input);
    const attempt = info && beginReplayPair(uid, local, info.code, false, true);
    if (!info || !attempt) { error.value = '请使用桌面端「配对手机」生成的二维码或配对码'; return false; }
    busy.value = true;
    error.value = '';
    try {
      const result = await echoSystem.uploadReplay(attempt.key, info.host, attempt.hello);
      if (!active(id) || Date.now() >= attempt.expires) return false;
      const saved = attempt.confirm(result.receipt);
      if (!saved) throw new Error('invalid');
      const row = { ...saved, host:result.host, name:info.name, lastSync:0 };
      await save([...targets.value.filter(p => p.peer !== saved.peer), row], id);
      if (!active(id)) return false;
      sent.delete(saved.peer);
    } catch (e) {
      if (active(id)) error.value = (e as Error).message === 'wifi' ? '请连接与电脑相同的 Wi-Fi' :
        '配对失败，请确认两端登录同一酷狗账号、连接同一局域网，配对码仍有效';
      return false;
    } finally { if (id === revision) busy.value = false; }
    await sync(true);
    return true;
  }

  async function forget(peer: string) {
    const id = revision;
    if (!active(id) || busy.value) return;
    busy.value = true;
    try {
      await save(targets.value.filter(p => p.peer !== peer), id);
      if (!active(id)) return;
      waiting.value = waiting.value.filter(p => p !== peer);
      sent.delete(peer);
      error.value = '';
    } catch { if (active(id)) error.value = '无法解除配对，请重试'; }
    finally { if (id === revision) busy.value = false; }
  }

  async function sync(force = false) {
    const id = revision;
    if (!active(id) || busy.value || !targets.value.length) return;
    const stamp = stats.totalPlays + '/' + stats.totalSeconds;
    const changed = targets.value.filter(row => force || sent.get(row.peer) !== stamp);
    if (!changed.length) return;
    busy.value = true;
    error.value = '';
    try {
      const shard = stats.exportOwnShard(local, 'android', 'replay');
      const archive = JSON.stringify(phoneArchive(shard, toRaw(stats.listenedTracks)));
      if (new TextEncoder().encode(archive).length > 8 * 1024 * 1024) {
        error.value = '本机听歌档案超过 8 MB，暂时无法发送';
        return;
      }
      const rows = [...targets.value];
      for (const row of changed) {
        if (!active(id)) return;
        try {
          const result = await echoSystem.uploadReplay(row.key, row.host, archive);
          if (!active(id)) return;
          if (result.receipt !== 'saved') throw new Error('unconfirmed');
          rows[rows.indexOf(row)] = { ...row, host:result.host, lastSync:Date.now() };
          sent.set(row.peer, stamp);
          waiting.value = waiting.value.filter(p => p !== row.peer);
        } catch {
          if (!active(id)) return;
          sent.delete(row.peer);
          if (!waiting.value.includes(row.peer)) waiting.value = [...waiting.value, row.peer];
        }
      }
      if (rows.some((row,i) => targets.value[i] !== row)) await save(rows, id);
    } catch { if (active(id)) error.value = '保存同步状态失败，请重试'; }
    finally { if (id === revision) busy.value = false; }
  }

  return { start, stop, ready, busy, computers, waiting, error, pair, forget, sync };
});
