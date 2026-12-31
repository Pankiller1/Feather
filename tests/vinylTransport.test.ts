import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tauriPlayerBridge } from '@/platform/tauriBridges';
import { createVinylTransport } from '@/services/playback/vinyl';

function setup(playing = true, native = true) {
  const bridge = vi.spyOn(tauriPlayerBridge, 'vinyl').mockResolvedValue(true);
  const sequence = vi.fn(() => 9);
  const toggle = vi.fn(async (on: boolean) => { playing = on; });
  const seek = vi.fn(async () => {});
  const hold = createVinylTransport({ sequence, playing: () => playing, ready: () => native, toggle, seek });
  return { hold, sequence, toggle, seek, bridge };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('vinyl playback transport', () => {
  it('coalesces blocked moves and commits one seek after release without toggling play', async () => {
    const { hold, bridge, seek, toggle } = setup();
    let respond!: (ok: boolean) => void;
    const pending = new Promise<boolean>(resolve => { respond = resolve; });
    bridge.mockResolvedValueOnce(true).mockReturnValueOnce(pending);
    const turn = hold(800);
    turn.move(950);
    await vi.advanceTimersByTimeAsync(1);
    turn.move(870);
    turn.move(650);
    expect(bridge).toHaveBeenCalledTimes(2);
    respond(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(bridge.mock.calls).toEqual([
      [9, 1, 'hold', 800], [9, 1, 'move', 950], [9, 1, 'move', 650],
    ]);
    expect(seek).not.toHaveBeenCalled();
    await turn.finish('scratch', 650);
    await turn.finish('cancel');
    expect(bridge).toHaveBeenLastCalledWith(9, 1, 'release', 0);
    expect(toggle).not.toHaveBeenCalled();
    expect(seek.mock.calls).toEqual([[650, { autoResume: false }]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('refreshes stationary holds and releases on cancel without advancing', async () => {
    const { hold, bridge, seek, toggle } = setup();
    const turn = hold(1200);
    await vi.advanceTimersByTimeAsync(2700);
    expect(bridge.mock.calls.filter(call => call[2] === 'move')).toHaveLength(3);
    await turn.finish('cancel');
    await vi.advanceTimersByTimeAsync(3000);
    expect(bridge).toHaveBeenCalledTimes(5);
    expect(seek).not.toHaveBeenCalled();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('keeps a paused scratch paused, plays a needle drop and parks without resetting time', async () => {
    const { hold, seek, toggle } = setup(false);
    await hold(1100).finish('scratch', 880);
    await hold(880).finish('drop', 54000);
    expect(seek.mock.calls).toEqual([[880, { autoResume: false }], [54000, { autoResume: true }]]);
    expect(toggle).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    const playing = setup();
    await playing.hold(5000).finish('park');
    expect(playing.seek).not.toHaveBeenCalled();
    expect(playing.toggle).toHaveBeenCalledWith(false);
  });

  it('ignores the release of a replaced gesture, song or revoked native hold', async () => {
    const { hold, sequence, seek, toggle, bridge } = setup();
    const first = hold(1000);
    const second = hold(1300);
    await first.finish('drop', 3000);
    expect(second.current()).toBe(true);
    sequence.mockReturnValue(10);
    await second.finish('park');
    const third = hold(2000);
    bridge.mockResolvedValueOnce(false);
    third.move(2300);
    await vi.advanceTimersByTimeAsync(1);
    expect(third.current()).toBe(false);
    await third.finish('scratch', 2300);
    expect(seek).not.toHaveBeenCalled();
    expect(toggle).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('falls back to a temporary pause and a single seek when no native deck is available', async () => {
    const { hold, toggle, bridge, seek } = setup(true, false);
    await hold(1000).finish('cancel');
    expect(toggle.mock.calls).toEqual([[false], [true]]);
    const turn = hold(1100);
    turn.move(950);
    await turn.finish('scratch', 950);
    expect(seek.mock.calls).toEqual([[950, { autoResume: true }]]);
    expect(bridge).not.toHaveBeenCalled();
  });

  it('does not pause a new native track when its sequence has already changed', async () => {
    const { hold, toggle, bridge, seek } = setup();
    bridge.mockResolvedValueOnce(false);
    const turn = hold(1000);
    await vi.advanceTimersByTimeAsync(1);
    await turn.finish('drop', 4000);
    expect(seek).not.toHaveBeenCalled();
    expect(toggle).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
