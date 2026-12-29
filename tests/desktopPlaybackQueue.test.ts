import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore } from '@/stores/stats';
import { useDesktopQueue } from '@/desktop/useDesktopQueue';
import { echoPlayer, type PlayerStateEvent, type TrackAutoAdvancedEvent } from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import type { Song } from '@/types/music';
import * as resolver from '@/services/playback/urlResolver';
import * as lyrics from '@/services/playback/krcParser';
import * as covers from '@/services/playback/coverPalette';

const song = (id: number): Song => ({
  id: 'local:' + id, title: 'Track ' + id, artist: 'Artist', hash: '', duration: 180, album: 'Album',
  resolvedUrl: 'file:///music/' + id + '.flac', coverUrl: '',
});
const songs = (n: number) => Array.from({ length: n }, (_, i) => song(i));

describe('Desktop playback queue', () => {
  let stateChanged: (event: PlayerStateEvent) => void;
  let advanced: (event: TrackAutoAdvancedEvent) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (_key, fallback) => fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    vi.spyOn(lyrics, 'fetchLyricsForSong').mockResolvedValue({
      source: 'none', lines: [], hasWordTiming: false, hasTranslation: false,
    });
    for (const method of ['load', 'crossfadeToTrack', 'setRepeatOne', 'clearNext', 'syncUpcomingTracks', 'stop'] as const) {
      vi.spyOn(echoPlayer, method).mockResolvedValue(undefined);
    }
    for (const method of ['onTimeUpdate', 'onError', 'onMediaCommand'] as const) {
      vi.spyOn(echoPlayer, method).mockResolvedValue(() => {});
    }
    vi.spyOn(echoPlayer, 'onStateChange').mockImplementation(async cb => {
      stateChanged = cb;
      return () => {};
    });
    vi.spyOn(echoPlayer, 'onTrackAutoAdvanced').mockImplementation(async cb => {
      advanced = cb;
      return () => {};
    });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ignores a late cover palette after skipping to a different track', async () => {
    const player = usePlayerStore();
    const warm = covers.buildPaletteFromSamples([{ r: 226, g: 65, b: 20 }]);
    const cool = covers.buildPaletteFromSamples([{ r: 10, g: 172, b: 192 }]);
    let finishFirst!: (value: typeof warm) => void;
    const pending = new Promise<typeof warm>(resolve => { finishFirst = resolve; });
    vi.spyOn(covers, 'extractPaletteFromCoverUrl').mockReturnValueOnce(pending).mockResolvedValueOnce(cool);
    await player.playQueue([{ ...song(0), coverUrl: 'warm' }, { ...song(1), coverUrl: 'cool' }]);
    await player.playQueueIndex(1);
    expect(player.palette).toEqual(cool);
    expect(player.paletteCoverUrl).toBe('cool');
    finishFirst(warm);
    await pending;
    expect(player.palette).toEqual(cool);
    expect(player.paletteCoverUrl).toBe('cool');
  });

  it('follows the current song beyond the first 24 entries and counts the unplayed duration', async () => {
    const player = usePlayerStore();
    await player.playQueue(songs(80), 50);
    const view = useDesktopQueue();
    player.currentTimeMs = 30_000;
    expect(view.summary.value).toContain('1:29:30');
    expect(view.miniQueue.value.map(row => row.index)).toEqual(Array.from({ length: 24 }, (_, i) => 50 + i));
    await player.playQueueIndex(79);
    expect(view.miniQueue.value.slice(0, 2).map(row => row.index)).toEqual([79, 0]);
    expect(view.summary.value).toContain('03:00');
    player.playbackSpeed = 2;
    expect(view.summary.value).toContain('01:30');
  });

  it('weights Shuffle All using qualified plays but respects an explicit starting track', async () => {
    const player = usePlayerStore();
    const list = songs(2);
    useStatsStore().recordSongPlay(list[1]);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await player.playQueue(list, undefined, 'shuffle');
    expect(player.currentIndex).toBe(0);
    expect(player.upcomingNextSong?.id).toBe(list[1].id);
    await player.playQueue(list, 1, 'shuffle');
    expect(player.currentIndex).toBe(1);
    expect(player.upcomingNextSong?.id).toBe(list[0].id);
  });

  it('plays the previewed permutation once and protects the next opening from the last fifth', async () => {
    const player = usePlayerStore();
    const list = songs(15);
    await player.playQueue(list, undefined, 'shuffle');
    const order = [...player.queueOrder];
    expect(new Set(order).size).toBe(list.length);
    for (const index of order.slice(1)) {
      expect(player.upcomingNextSong?.id).toBe(list[index].id);
      await player.next();
      expect(player.currentIndex).toBe(index);
    }
    for (let i = 0; i < 3; ++i) {
      await player.next();
      expect(order.slice(-3)).not.toContain(player.currentIndex);
    }
  });

  it('uses the same shuffle order for drag, manual or native next, previous, pins and preview', async () => {
    const player = usePlayerStore();
    await player.hydrate();
    await player.playQueue(songs(12), 5, 'shuffle');
    player.addToQueueNext(song(4)); // Existing entry directly before the cursor
    const view = useDesktopQueue();
    expect(view.pinned.value.has(player.queueOrder[1])).toBe(true);
    expect(player.upcomingNextSong?.id).toBe('local:4');
    expect(player.currentSong?.id).toBe('local:5');
    expect(player.queue).toHaveLength(12);
    player.reorderPlaybackItem(3, 1);
    const next = view.miniQueue.value[1];
    expect(player.upcomingNextSong?.id).toBe(next.song.id);
    await player.next();
    expect(player.currentSong?.id).toBe(next.song.id);
    expect(player.upcomingNextSong?.id).toBe('local:4');
    advanced({ queueIndex: player.queueOrder[view.position.value + 1], trackSeq: 3 });
    expect(player.currentSong?.id).toBe('local:4');
    expect(view.pinned.value.size).toBe(0);
    await player.previous();
    expect(player.currentSong?.id).toBe(next.song.id);
    expect(player.upcomingNextSong?.id).toBe('local:4');
    await player.previous();
    expect(player.currentSong?.id).toBe('local:5');
    await player.next();
    expect(player.currentSong?.id).toBe(next.song.id);
    expect(new Set(player.queueOrder).size).toBe(12);
  });

  it('clears pending audio, stops on EOF and restores the exact order and pins without restarting playback', async () => {
    const player = usePlayerStore();
    await player.hydrate();
    await player.playQueue(songs(8), 3, 'shuffle');
    player.addToQueueNext(song(40));
    const before = player.queueOrder.slice();
    player.currentTimeMs = 12_500;
    player.clearUpcoming();
    expect(player.queue).toHaveLength(1);
    expect(player.isPlaying).toBe(true);
    expect(player.currentTimeMs).toBe(12_500);
    expect(echoPlayer.clearNext).toHaveBeenCalled();
    await player.undoQueueEdit();
    expect(player.queueOrder).toEqual(before);
    expect(player.upcomingNextSong?.id).toBe('local:40');
    expect(player.currentTimeMs).toBe(12_500);
    expect(player.canUndoQueueEdit).toBe(false);
    player.clearUpcoming();
    stateChanged({ trackSeq: 1, isPlaying: false, isBuffering: false, ended: true });
    expect(player.isPlaying).toBe(false);
    expect(player.currentTimeMs).toBe(0);
    expect(echoPlayer.load).toHaveBeenCalledTimes(1);
    expect(echoPlayer.stop).not.toHaveBeenCalled();
    await player.togglePlay(true);
    expect(echoPlayer.load).toHaveBeenCalledTimes(2);
  });

  it('restores edited shuffle and pins relative to a bounded queue snapshot', async () => {
    const player = usePlayerStore();
    await player.playQueue(songs(450), 350, 'shuffle');
    player.addToQueueNext(song(452));
    player.addToQueueNext(song(453));
    player.reorderPlaybackItem(2, 1);
    await vi.advanceTimersByTimeAsync(500);
    const saved = vi.mocked(echoSystem.kvSetJson).mock.calls.find(([key]) => key === 'player.queue.v1')?.[1];
    expect(saved).toBeDefined();
    setActivePinia(createPinia());
    const restored = usePlayerStore();
    vi.mocked(echoSystem.kvGetJson).mockImplementation(async <T>(key: string, fallback: T) =>
      key === 'player.queue.v1' ? saved as T : fallback,
    );
    await restored.hydrate();
    expect(restored.queue.length).toBe(300);
    expect(restored.currentSong?.id).toBe('local:350');
    expect(restored.upcomingNextSong?.id).toBe('local:452');
    expect(restored.pinnedQueueIndices.map(i => restored.queue[i].id)).toEqual(['local:453', 'local:452']);
    expect(new Set(restored.queueOrder).size).toBe(300);
  });

  it('does not repopulate native Up Next if a delayed URL resolves after clear', async () => {
    const player = usePlayerStore();
    const resolve = resolver.resolvePlayableStream;
    let finish!: (result: resolver.ResolvedStream) => void;
    const delayed = new Promise<resolver.ResolvedStream>(resolve => { finish = resolve; });
    vi.spyOn(resolver, 'resolvePlayableStream').mockImplementation((track, ...args) =>
      track.id === 'local:1' ? delayed : resolve(track, ...args),
    );
    await player.playQueue(songs(3));
    player.clearUpcoming();
    finish(await resolve(song(1)));
    await vi.advanceTimersByTimeAsync(500);
    expect(echoPlayer.syncUpcomingTracks).not.toHaveBeenCalled();
    expect(player.queue).toHaveLength(1);
  });

  it('does not send Previous back to a failed automatic advance', async () => {
    const player = usePlayerStore();
    await player.playQueue(songs(4));
    vi.mocked(echoPlayer.load).mockRejectedValueOnce(new Error('Missing file'));
    await player.next({ autoAdvance: true });
    expect(player.currentSong?.id).toBe('local:2');
    await player.previous();
    expect(player.currentSong?.id).toBe('local:0');
  });

  it('cancels repeat-one on clear and allows adding a new next song', async () => {
    const player = usePlayerStore();
    await player.playQueue(songs(3), 1, 'repeat-one');
    player.clearUpcoming();
    expect(player.playMode).toBe('sequence');
    expect(echoPlayer.setRepeatOne).toHaveBeenLastCalledWith(false);
    player.addToQueueNext(song(9));
    expect(player.stopAfterCurrent).toBe(false);
    expect(player.upcomingNextSong?.id).toBe('local:9');
    expect(player.canUndoQueueEdit).toBe(false);
  });

  it('keeps history aligned on edits and restores a deleted playing track at the original position', async () => {
    const player = usePlayerStore();
    await player.playQueue(songs(6), 1);
    await player.playQueueIndex(4);
    player.reorderQueueItem(1, 5);
    player.removeFromQueue(0);
    expect(player.currentSong?.id).toBe('local:4');
    await player.previous();
    expect(player.currentSong?.id).toBe('local:1');
    player.currentTimeMs = 45_000;
    player.removeFromQueue(player.currentIndex);
    expect(player.currentSong?.id).not.toBe('local:1');
    await player.undoQueueEdit();
    expect(player.currentSong?.id).toBe('local:1');
    expect(player.currentTimeMs).toBe(45_000);
  });

  it('wraps to the previewed first song when the active last row is removed in sequence mode', async () => {
    const player = usePlayerStore();
    await player.playQueue(songs(3), 2, 'sequence');
    const next = useDesktopQueue().miniQueue.value[1].song;
    expect(next.id).toBe('local:0');
    player.removeFromQueue(2);
    expect(player.currentSong?.id).toBe(next.id);
    await player.undoQueueEdit();
    expect(player.currentSong?.id).toBe('local:2');
  });

  it('resets the empty queue display and retains undo when removing the only remaining song', async () => {
    const player = usePlayerStore();
    const view = useDesktopQueue();
    await player.playQueue(songs(4), 2);
    player.currentTimeMs = 34_000;
    player.clearUpcoming();
    player.removeFromQueue(0);
    expect(view.summary.value).toBe(view.text.value.count(0));
    expect(player.currentTimeMs).toBe(0);
    expect(player.durationMs).toBe(0);
    expect(player.stopAfterCurrent).toBe(false);
    expect(player.canUndoQueueEdit).toBe(true);
    await player.undoQueueEdit();
    expect(player.currentSong?.id).toBe('local:2');
    expect(player.currentTimeMs).toBe(34_000);
    expect(player.stopAfterCurrent).toBe(true);
    expect(player.isPlaying).toBe(true);
  });

  it.each(['remove', 'clear'])('clears pending playback when an in-flight load loses its last row (%s)', async action => {
    const player = usePlayerStore();
    let finish!: () => void;
    vi.mocked(echoPlayer.setRepeatOne).mockImplementationOnce(() => new Promise<void>(resolve => {
      finish = resolve;
    }));
    const pending = player.playQueue(songs(1));
    await vi.advanceTimersByTimeAsync(2600);
    expect(player.isResolvingSlow).toBe(true);
    if (action === 'remove') player.removeFromQueue(0);
    else player.clearQueue();
    finish();
    await pending;
    expect(player.currentSong).toBeNull();
    expect(player.isBuffering).toBe(false);
    expect(player.isResolving).toBe(false);
    expect(player.isResolvingSlow).toBe(false);
    expect(player.canUndoQueueEdit).toBe(action === 'remove');
    expect(echoPlayer.load).not.toHaveBeenCalled();
  });
});
