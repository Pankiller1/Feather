import { computed, reactive } from 'vue';
import { isDesktopRuntime } from '@/platform/runtime';
import { tauriPlayerBridge } from '@/platform/tauriBridges';
import { canUseKugou } from '@/services/providers/context';
import { canRequestKaraoke, kugouApi } from '@/services/kugou/kugouEngine';
import type { Song } from '@/types/music';

interface Session {
  seq: number;
  id: number;
  native: boolean;
  sending: boolean;
  revision: number;
}

type KaraokeStatus = 'off' | 'loading' | 'active' | 'unavailable';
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

  function finish(status: 'off' | 'unavailable') {
    const old = session;
    session = undefined;
    state.holding = false;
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

  function karaokeFailed(id?: number) {
    if (session && (id === undefined || id === session.id)) return finish('unavailable');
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
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 12000); }),
      ]);
      if (!current(s)) return;
      if (!source) return karaokeFailed();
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
    } catch {
      if (current(s)) return karaokeFailed();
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
