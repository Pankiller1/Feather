import { computed, reactive } from 'vue';
import { isDesktopRuntime } from '@/platform/runtime';
import { tauriPlayerBridge } from '@/platform/tauriBridges';
import { canUseKugou } from '@/services/providers/context';
import { canRequestKaraoke, KaraokeSourceError, kugouApi } from '@/services/kugou/kugouEngine';
import type { Song } from '@/types/music';

interface Session {
  seq: number;
  id: number;
  native: boolean;
  sending: boolean;
  revision: number;
}

type KaraokeStatus = 'off' | 'loading' | 'active' | 'unavailable';
type Failure = KaraokeSourceError['reason'] | 'source' | 'decode' | 'stale' | 'timeout';
function failureReason(error: unknown, native: boolean): Failure {
  if (error instanceof KaraokeSourceError) return error.reason;
  // Don't expose provider URLs, account details or raw errors in the UI.
  const message = String(error);
  if (/超时|timeout/i.test(message)) return 'timeout';
  if (/曲目已切换|session changed/i.test(message)) return 'stale';
  if (/HTTP (401|403)/i.test(message)) return 'access';
  if (/音源不完整/.test(message)) return 'incomplete';
  if (!native || /音频流|HTTP/.test(message)) return 'network';
  return 'decode';
}
const percent = (v: number) => Math.min(100, Math.max(0, Math.round(v)));

// The stage owns this mix. It neither changes the system volume nor writes the
// persistent song effect, queue, stream quality or audio cache.
export function createDesktopKaraoke(
  currentSong: () => Song | null,
  currentSequence: () => number,
  hasDecoder: () => boolean,
) {
  const state = reactive({
    status: 'off' as KaraokeStatus,
    failure: '' as Failure | '',
    vocal: 100, accompaniment: 100, holding: false,
  });
  let counter = 0;
  let session: Session | undefined;

  const karaoke = computed(() => {
    const song = currentSong();
    const available = !!song && isDesktopRuntime() && canRequestKaraoke(song) &&
      (session !== undefined || hasDecoder());
    return { ...state, available };
  });

  function current(s: Session) {
    return session === s && currentSequence() === s.seq && canUseKugou();
  }

  function finish(status: 'off' | 'unavailable', failure: Failure | '' = '') {
    const old = session;
    session = undefined;
    state.holding = false;
    state.failure = failure;
    state.status = status;
    if (status === 'off') {
      state.vocal = 100;
      state.accompaniment = 100;
    }
    if (old?.native) return tauriPlayerBridge.exitKaraoke(old.seq, old.id).catch(() => {});
  }

  function exitKaraoke() {
    return finish('off');
  }

  function karaokeFailed(id?: number, failure: Failure = 'decode') {
    if (session && (id === undefined || id === session.id)) return finish('unavailable', failure);
  }

  // Only one gain IPC is outstanding. Rapid slider events and V down/up are
  // coalesced to the last requested pair, never reordered on the native side.
  async function send(s: Session) {
    if (s.sending || !s.native || !current(s)) return;
    s.sending = true;
    try {
      let revision: number;
      do {
        revision = s.revision;
        const ok = await tauriPlayerBridge.setKaraokeMix(s.seq, s.id,
          state.holding ? 1 : state.vocal / 100, state.holding ? 1 : state.accompaniment / 100);
        if (!ok && state.status === 'active' && current(s)) return karaokeFailed();
      } while (current(s) && s.revision !== revision);
    } catch {
      if (current(s)) return karaokeFailed();
    } finally {
      s.sending = false;
    }
  }

  async function prepare(s: Session, song: Song) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const source = await Promise.race([
        kugouApi.resolveKaraokeSource(song),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 12000); }),
      ]);
      clearTimeout(timer);
      if (!current(s)) return;
      if (!source) return karaokeFailed(s.id, 'source');
      s.native = true;
      const revision = s.revision;
      await tauriPlayerBridge.startKaraoke(s.seq, s.id, source, state.vocal / 100, state.accompaniment / 100);
      if (!current(s)) {
        // A close may have raced the async command before native registration.
        await tauriPlayerBridge.exitKaraoke(s.seq, s.id);
        return;
      }
      state.status = 'active';
      if (revision !== s.revision) await send(s);
    } catch (error) {
      if (current(s)) return karaokeFailed(s.id, failureReason(error, s.native));
    } finally {
      clearTimeout(timer);
    }
  }

  function setKaraokeMix(vocal: number, accompaniment: number) {
    const song = currentSong();
    if (!song || !karaoke.value.available || state.holding ||
        !Number.isFinite(vocal) || !Number.isFinite(accompaniment)) return;
    state.vocal = percent(vocal);
    state.accompaniment = percent(accompaniment);
    if (!session) {
      if (!hasDecoder()) return;
      session = { seq: currentSequence(), id: ++counter, native: false, sending: false, revision: 0 };
      state.failure = '';
      state.status = 'loading';
      return prepare(session, song);
    }
    session.revision++;
    return send(session);
  }

  function holdKaraokeOriginal(held: boolean) {
    if (!session || state.status !== 'active' || state.holding === held) return;
    state.holding = held;
    session.revision++;
    return send(session);
  }

  return { karaoke, setKaraokeMix, holdKaraokeOriginal, exitKaraoke, karaokeFailed };
}
