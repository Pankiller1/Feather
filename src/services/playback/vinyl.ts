import { tauriPlayerBridge } from '@/platform/tauriBridges';

export type VinylEnd = 'cancel' | 'scratch' | 'drop' | 'park';
export interface VinylTransport {
  sequence: () => number;
  ready: () => boolean;
  playing: () => boolean;
  toggle: (playing: boolean) => Promise<void>;
  seek: (ms: number, options?: { autoResume?: boolean }) => Promise<void>;
}

// Leave the real playhead in place until release. In particular, a scratch is
// never a sequence of normal seeks and doesn't change the playback-speed setting.
export function createVinylTransport(player: VinylTransport) {
  let serial = 0;
  return (startMs: number) => {
    const seq = player.sequence();
    const id = ++serial;
    let interrupted = false;
    const current = () => !interrupted && player.sequence() === seq && serial === id;
    const native = player.ready();
    const wasPlaying = player.playing();
    let latest = Math.round(startMs);
    let revision = 0;
    let sent = 0;
    let closed = false;
    let paused = false;
    let held = false;
    let pending: Promise<void> | undefined;

    async function start() {
      if (native) {
        // A rejected hold can mean the mixer already advanced to a newer
        // track. A fallback pause here would silence that unrelated track.
        held = await tauriPlayerBridge.vinyl(seq, id, 'hold', latest);
        interrupted = !held;
      } else if (wasPlaying && current() && !closed) {
        await player.toggle(false);
        paused = true;
      }
    }
    const started = start().catch(() => { interrupted = true; });

    // Coalesce pointer events even when a disk read or a slow IPC is outstanding.
    async function send() {
      await started;
      while (current() && !closed && held && sent !== revision) {
        sent = revision;
        held = await tauriPlayerBridge.vinyl(seq, id, 'move', latest).catch(() => false);
        // A seek or transport command from outside the deck revoked our hold.
        if (!held) interrupted = true;
      }
    }
    function move(ms: number) {
      if (!native || !current() || closed) return;
      latest = Math.round(ms);
      revision++;
      if (!pending) pending = send().finally(() => { pending = undefined; });
    }
    const keepAlive = native ? setInterval(() => move(latest), 900) : undefined;
    async function finish(mode: VinylEnd, ms = startMs) {
      if (closed) return;
      closed = true;
      clearInterval(keepAlive);
      try {
        await (pending ?? started);
        if (!current()) return;
        if (mode === 'park') {
          if (player.playing()) await player.toggle(false);
        } else if (mode === 'drop' || mode === 'scratch') {
          await player.seek(Math.round(ms), { autoResume: mode === 'drop' || paused });
        } else if (paused) {
          await player.toggle(true);
        }
      } finally {
        if (native) await tauriPlayerBridge.vinyl(seq, id, 'release', 0).catch(() => false);
      }
    }
    return { move, finish, current };
  };
}
