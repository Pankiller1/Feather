import { computed, reactive, shallowRef, watch } from 'vue';
import { isAndroidRuntime, isDesktopRuntime } from '@/platform/runtime';
import { androidKaraokeBridge } from '@/native/echoPlayer';
import { tauriPlayerBridge } from '@/platform/tauriBridges';
import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import { canRequestKaraoke, KaraokeSourceError, kugouApi } from '@/services/kugou/kugouEngine';
import type { ParsedLyrics, Song } from '@/types/music';
import { canSupplementKtvLyrics, createNeteaseKtv, isNeteaseKtvSong } from './neteaseKtv';

type KtvTrack = ReturnType<typeof createNeteaseKtv>;
interface Session {
  track?: KtvTrack;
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
  currentLyrics: () => ParsedLyrics | null = () => null,
) {
  const bridge = isAndroidRuntime() ? androidKaraokeBridge : tauriPlayerBridge;
  const state = reactive({
    status: 'off' as KaraokeStatus,
    failure: '' as Failure | '',
    vocal: 100, accompaniment: 100, holding: false,
  });
  let counter = 0;
  let session: Session | undefined;
  let upcoming: {
    song: Song;
    scope: number;
    expires: number;
    source: ReturnType<typeof kugouApi.resolveKaraokeSource>;
  } | undefined;
  const ktv = shallowRef<KtvTrack>();
  const supplement = shallowRef<ParsedLyrics | null>(null);
  const singing = shallowRef<ParsedLyrics | null>(null);
  const ktvLyrics = computed(() => ktv.value && ktv.value.song === currentSong()
    ? singing.value ?? supplement.value : null);

  // Only DesktopKtvStage subscribes. Other lyric consumers (including the
  // desktop overlay) continue to read the player's original lyrics.
  function enterKtvStage() {
    return watch([currentSong, getScopeRevision], ([song, revision], _, cleanup) => {
      if (!isDesktopRuntime() || canUseKugou() || !song || !isNeteaseKtvSong(song)) return;
      const live = (): boolean => ktv.value === track && currentSong() === song && getScopeRevision() === revision;
      const track = createNeteaseKtv(song, live);
      ktv.value = track;
      const stop = watch([currentLyrics, hasDecoder], ([original, ready], previous, cancel) => {
        if (original !== previous[0]) supplement.value = null;
        if (!ready || !original || !canSupplementKtvLyrics(original) || supplement.value) return;
        let cancelled = false;
        cancel(() => { cancelled = true; });
        void track.supplement(original).then(lyrics => {
          if (!cancelled && live() && currentLyrics() === original) supplement.value = lyrics;
        }).catch(() => { /* Keep the original lyrics on lookup failure. */ });
      }, { immediate: true });
      cleanup(() => {
        stop();
        if (ktv.value !== track) return;
        ktv.value = undefined;
        supplement.value = null;
        void exitKaraoke();
      });
    }, { immediate: true });
  }

  const karaoke = computed(() => {
    const song = currentSong();
    const available = !!song && (isDesktopRuntime() || isAndroidRuntime()) &&
      (canRequestKaraoke(song) || (!canUseKugou() && ktv.value?.song === song)) &&
      (session !== undefined || hasDecoder());
    return { ...state, available };
  });

  function current(s: Session) {
    return session === s && currentSequence() === s.seq &&
      (s.track ? ktv.value === s.track && currentSong() === s.track.song && !canUseKugou() : canUseKugou());
  }

  function finish(status: 'off' | 'unavailable', failure: Failure | '' = '') {
    const old = session;
    session = undefined;
    singing.value = null;
    state.holding = false;
    state.failure = failure;
    state.status = status;
    if (status === 'off') {
      state.vocal = 100;
      state.accompaniment = 100;
    }
    if (old?.native) return bridge.exitKaraoke(old.seq, old.id).catch(() => {});
  }

  function exitKaraoke() {
    return finish('off');
  }

  function karaokeFailed(id?: number, failure: Failure = 'decode') {
    if (session && (id === undefined || id === session.id)) return finish('unavailable', failure);
  }

  // Resolve only the next recording's URL. Never start a second player or persist
  // the result. Consume once so that a manual retry always gets a fresh URL.
  function prepareNextKaraoke(song: Song | null) {
    if (!song || !isAndroidRuntime() || !canRequestKaraoke(song)) {
      upcoming = undefined;
      return;
    }
    const scope = getScopeRevision();
    if (upcoming?.song === song && upcoming.scope === scope && upcoming.expires > Date.now()) return;
    const source = kugouApi.resolveKaraokeSource(song);
    upcoming = { song, scope, expires: Date.now() + 45_000, source };
    void source.catch(() => {
      if (upcoming?.source === source) upcoming = undefined;
    });
  }

  function resolveKaraokeSource(song: Song) {
    const next = upcoming;
    if (next?.song === song) {
      upcoming = undefined;
      if (next.scope === getScopeRevision() && next.expires > Date.now()) return next.source;
    }
    return kugouApi.resolveKaraokeSource(song);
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
        const ok = await bridge.setKaraokeMix(s.seq, s.id,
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
      const prepared = await Promise.race([
        s.track ? s.track.prepare(() => current(s))
          : resolveKaraokeSource(song).then(source => source && { source, lyrics: null }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 12000); }),
      ]);
      clearTimeout(timer);
      if (!current(s)) return;
      if (!prepared) return karaokeFailed(s.id, 'source');
      s.native = true;
      const revision = s.revision;
      await bridge.startKaraoke(s.seq, s.id, prepared.source, state.vocal / 100, state.accompaniment / 100);
      if (!current(s)) {
        // A close may have raced the async command before native registration.
        await bridge.exitKaraoke(s.seq, s.id);
        return;
      }
      singing.value = prepared.lyrics;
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
      session = { seq: currentSequence(), id: ++counter, native: false, sending: false, revision: 0, track: ktv.value };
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

  return { karaoke, ktvLyrics, enterKtvStage, prepareNextKaraoke, setKaraokeMix, holdKaraokeOriginal, exitKaraoke, karaokeFailed };
}
