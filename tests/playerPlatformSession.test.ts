import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import * as runtime from '@/platform/runtime';
import { echoSystem } from '@/native/echoSystem';
import * as http from '@/native/echoHttp';
import { echoPlayer, type PlayerStateEvent } from '@/native/echoPlayer';
import { activateMusicScope, scopedKey, type MusicPlatform } from '@/services/providers/context';
import { claimLegacyMusicData } from '@/services/providers/storage';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { pluginRuntime } from '@/services/plugins/pluginRuntime';
import * as lyrics from '@/services/playback/krcParser';
import * as resolver from '@/services/playback/urlResolver';
import { getTrackKey } from '@/services/playback/trackUtils';
import * as netease from '@/services/netease/bridge';
import { useSettingsStore } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore } from '@/stores/stats';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { useUiStore } from '@/stores/ui';
import type { Song } from '@/types/music';

const local = (i: number): Song => ({
  id: 'local:' + i, hash: '', title: 'Track ' + i, artist: 'Artist', album: '', duration: 180,
  resolvedUrl: 'file:///music/' + i + '.flac', coverUrl: '',
});
const online: Song = { ...local(0), id: 'song', hash: 'hash', resolvedUrl: undefined };
const cloud = (id: number): Song => ({ ...online, id: String(id), platform: 'netease', hash: '' });
const stream = (id: number, level = 'exhigh') => ({
  id: String(id), url: 'https://offline.invalid/test/' + id, level, expi: 1200, format: level === 'lossless' ? 'flac' : 'mp3',
});

describe('desktop player scoped to platform and account', () => {
  let kv: Map<string, unknown>;
  let stateChanged: (event: PlayerStateEvent) => void;
  let player: ReturnType<typeof usePlayerStore>;

  async function switchTo(platform: MusicPlatform, userId = '') {
    await player.suspendPlatformSession();
    activateMusicScope(platform, userId);
    await player.resumePlatformSession();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    kv = new Map();
    vi.spyOn(runtime, 'isDesktopUiMode').mockReturnValue(true);
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(key: string, fallback: T) =>
      kv.has(key) ? kv.get(key) as T : fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => {
      kv.set(key, JSON.parse(JSON.stringify(value)));
    });
    vi.spyOn(lyrics, 'fetchLyricsForSong').mockResolvedValue({
      source: 'none', lines: [], hasWordTiming: false, hasTranslation: false,
    });
    for (const method of ['load', 'play', 'stop', 'setRepeatOne', 'clearNext', 'syncUpcomingTracks'] as const) {
      vi.spyOn(echoPlayer, method).mockResolvedValue(undefined);
    }
    for (const method of ['onTimeUpdate', 'onError', 'onMediaCommand', 'onTrackAutoAdvanced'] as const) {
      vi.spyOn(echoPlayer, method).mockResolvedValue(() => {});
    }
    vi.spyOn(echoPlayer, 'onStateChange').mockImplementation(async cb => {
      stateChanged = cb;
      return () => {};
    });
    activateMusicScope('kugou', 'A');
    await claimLegacyMusicData('A');
    player = usePlayerStore();
  });

  afterEach(() => {
    resolver.clearCachedResolvedStream();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    activateMusicScope('kugou', '');
  });

  it('migrates old KuGou data only for its owner and shares local favorites', async () => {
    kv.set('player.queue.v1', { queue: [local(1)], currentIndex: 0, currentTimeMs: 38_200, playMode: 'sequence' });
    kv.set('player.recent.v1', [local(1)]);
    kv.set('player.fm.config.v1', { mode: 'small', poolId: 1 });
    kv.set('local.favorites.v1', [local(2)]);
    await player.hydrate();
    expect(player.currentSong?.id).toBe('local:1');
    expect(player.fmMode).toBe('small');
    expect(player.recentPlays).toHaveLength(1);
    await player.syncFavoritesFromPlaylist('a', [online]);
    expect(player.isSongFavorite(online)).toBe(true);

    for (const [platform, user] of [['netease', 'A'], ['kugou', 'B'], ['kugou', '']] as const) {
      await switchTo(platform, user);
      expect(player.currentSong).toBeNull();
      expect(player.currentTimeMs).toBe(0);
      expect(player.recentPlays).toEqual([]);
      expect(player.fmMode).toBe('normal');
      expect(player.isSongFavorite(online)).toBe(false);
      expect(player.isSongFavorite(local(2))).toBe(true);
    }
    await switchTo('kugou', 'A');
    expect(player.currentTimeMs).toBe(38_200);
    expect(player.isPlaying).toBe(false);
    expect(echoPlayer.load).not.toHaveBeenCalled();
    expect(echoPlayer.onStateChange).toHaveBeenCalledTimes(1);
  });

  it('ignores a previous account or provider archive while the new shuffle history loads', async () => {
    await player.hydrate();
    const stats = useStatsStore();
    await stats.hydrate('A', 'kugou');
    const tracks = [local(1), local(2)];
    stats.recordSongPlay(tracks[1]);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await player.playQueue(tracks, undefined, 'shuffle');
    expect(player.currentIndex).toBe(0);
    for (const [platform, user] of [['netease', 'A'], ['kugou', 'B']] as const) {
      await switchTo(platform, user);
      await player.playQueue(tracks, undefined, 'shuffle');
      expect(player.currentIndex).toBe(1);
    }
  });

  it('keeps KuGou keys compatible while rejecting foreign tracks with matching IDs and hashes', async () => {
    const foreign: Song = { ...online, platform: 'netease' };
    const kugou: Song = { ...online, platform: 'kugou' };
    expect(getTrackKey(kugou)).toBe(getTrackKey(online));
    expect(getTrackKey(foreign)).not.toBe(getTrackKey(kugou));
    kv.set(scopedKey('player.queue.v1'), { queue: [foreign], currentIndex: 0 });
    kv.set(scopedKey('player.recent.v1'), [foreign, kugou]);
    await player.hydrate();
    expect(player.queue).toEqual([]);
    expect(player.recentPlays.map(getTrackKey)).toEqual([getTrackKey(kugou)]);
    await player.playQueue([foreign]);
    expect(player.queue).toEqual([]);
    expect(echoPlayer.load).not.toHaveBeenCalled();
    await expect(resolver.resolvePlayableStream(foreign)).rejects.toThrow('当前曲库');
  });

  it('cancels old timers and native events, then explicitly reloads a restored track at its position', async () => {
    await player.hydrate();
    await player.playQueue(Array.from({ length: 420 }, (_, i) => local(i)), 350, 'shuffle');
    player.addToQueueNext(local(42));
    player.currentTimeMs = 135_000;
    const order = player.queueOrder.slice();
    await switchTo('netease');
    expect(echoPlayer.stop).toHaveBeenCalledTimes(1);
    expect(echoPlayer.clearNext).toHaveBeenCalled();
    expect(player.canUndoQueueEdit).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    expect(kv.has(scopedKey('player.queue.v1'))).toBe(false);
    await player.playSong(local(999));
    player.currentTimeMs = 42_000;
    await switchTo('kugou', 'A');
    stateChanged({ trackSeq: 3, isPlaying: true, isBuffering: false, ended: false });
    expect(player.isPlaying).toBe(false);
    expect(player.currentSong?.id).toBe('local:350');
    expect(player.queueOrder).toEqual(order);
    expect(player.currentTimeMs).toBe(135_000);
    expect(echoPlayer.load).toHaveBeenCalledTimes(2);
    await player.togglePlay(true);
    expect(echoPlayer.load).toHaveBeenLastCalledWith(expect.objectContaining({
      songId: 'local:350', startPositionMs: 135_000, autoPlay: true,
    }));
    expect(echoPlayer.play).not.toHaveBeenCalled();
    await switchTo('netease');
    expect(player.currentSong?.id).toBe('local:999');
    expect(player.currentTimeMs).toBe(42_000);
  });

  it('starts the selected radio preview without replacing it with a fresh batch', async () => {
    const fm = vi.spyOn(kugouApi, 'getPersonalFm').mockResolvedValue([]);
    await player.hydrate();
    const tracks = Array.from({ length: 14 }, (_, i) => local(i));
    await player.playPersonalFm({ mode: 'normal', poolId: 0, preview: { tracks, index: 3 } });
    expect(player.currentSong?.id).toBe('local:3');
    expect(player.playMode).toBe('fm');
    expect(fm).not.toHaveBeenCalled();
    await player.next();
    expect(player.currentSong?.id).toBe('local:4');
  });

  it('keeps local audio available without calling KuGou in the inactive provider', async () => {
    const fm = vi.spyOn(kugouApi, 'getPersonalFm').mockResolvedValue([online]);
    const plugin = vi.spyOn(pluginRuntime, 'resolveFallbackAudio').mockResolvedValue(null);
    const privilege = vi.spyOn(kugouApi, 'getSongPrivilegeLite');
    await player.hydrate();
    await switchTo('netease');
    await player.playPersonalFm();
    await player.playQueue([online]);
    await expect(resolver.resolvePlayableStream(online)).rejects.toThrow('已切换');
    await player.syncFavoritesFromPlaylist('a', [online]);
    expect(player.queue).toEqual([]);
    expect(player.cloudFavoriteSongs).toEqual([]);
    await player.playSong(local(1));
    await nextTick();
    expect(echoPlayer.load).toHaveBeenCalledTimes(1);
    expect(lyrics.fetchLyricsForSong).not.toHaveBeenCalled();
    expect(fm).not.toHaveBeenCalled();
    expect(plugin).not.toHaveBeenCalled();
    expect(privilege).not.toHaveBeenCalled();
  });

  it('keeps NetEase likes in sync with the native heart and separate from KuGou hashes and local favorites', async () => {
    const native = vi.spyOn(echoPlayer, 'setFavoriteState').mockResolvedValue(undefined);
    const addKg = vi.spyOn(kugouApi, 'addTracksToPlaylist');
    const removeKg = vi.spyOn(kugouApi, 'removeTracksFromPlaylist');
    const api = vi.spyOn(netease, 'requestNetease').mockImplementation(async (op, args) => {
      if (op === 'likedIds') return { ids: [] };
      if (op === 'setLiked' && args?.id === '42') return { ok: true };
      throw new Error('unexpected operation ' + op);
    });
    const ncm = { ...cloud(42), hash: online.hash };
    await player.hydrate();
    await player.syncFavoritesFromPlaylist('1', [online]);
    expect(player.isSongFavorite(online)).toBe(true);
    expect(player.isSongFavorite(ncm)).toBe(false);
    await player.toggleFavorite(ncm);
    expect(api).not.toHaveBeenCalled();

    await switchTo('netease', '8');
    useNeteaseStore().profile = { userId: '8', nickname: 'Fixture', avatar: '' };
    await useNeteaseLibraryStore().refreshLikes();
    player.appendToQueue(ncm);
    expect(player.isCurrentFavorite).toBe(false);
    await player.toggleFavorite(ncm);
    await nextTick();
    expect(api).toHaveBeenCalledWith('setLiked', { id: '42', liked: true });
    expect(player.isCurrentFavorite).toBe(true);
    expect(native).toHaveBeenLastCalledWith(true);
    expect(player.isSongFavorite(online)).toBe(false);
    expect(player.favoriteHashes.size).toBe(0);
    expect(player.cloudFavoriteSongs).toEqual([]);
    await player.toggleFavorite(online);
    await player.toggleFavorite(local(42));
    expect(player.isSongFavorite(local(42))).toBe(true);
    await player.toggleFavorite(ncm);
    await nextTick();
    expect(api).toHaveBeenCalledWith('setLiked', { id: '42', liked: false });
    expect(player.isCurrentFavorite).toBe(false);
    expect(native).toHaveBeenLastCalledWith(false);
    expect(addKg).not.toHaveBeenCalled();
    expect(removeKg).not.toHaveBeenCalled();
    expect(useUiStore().loginModalOpen).toBe(false);
    await switchTo('kugou', 'A');
    expect(player.isSongFavorite(local(42))).toBe(true);
    expect(player.isSongFavorite(ncm)).toBe(false);
  });

  it('ignores repeated heart commands and delayed replies across a provider switch', async () => {
    let acknowledge!: () => void;
    const api = vi.spyOn(netease, 'requestNetease').mockImplementation(async op => {
      if (op === 'likedIds') return { ids: [] };
      if (op === 'setLiked') return new Promise(resolve => { acknowledge = () => resolve({ ok: true }); });
      throw new Error('unexpected operation ' + op);
    });
    await player.hydrate();
    await switchTo('netease', '8');
    useNeteaseStore().profile = { userId: '8', nickname: 'Fixture', avatar: '' };
    await useNeteaseLibraryStore().refreshLikes();
    player.appendToQueue(cloud(42));
    const pending = player.toggleFavorite(cloud(42));
    expect(player.isFavoriteBusy(player.currentSong)).toBe(true);
    expect(player.isFavoriteBusy(local(42))).toBe(false);
    expect(player.isCurrentFavorite).toBe(false);
    await player.toggleFavorite(cloud(42));
    expect(api.mock.calls.filter(([op]) => op === 'setLiked')).toHaveLength(1);
    await switchTo('kugou', 'A');
    await switchTo('netease', '8');
    acknowledge();
    await pending;
    expect(player.currentSong?.id).toBe('42');
    expect(player.isCurrentFavorite).toBe(false);
    expect(player.isFavoriteBusy(player.currentSong)).toBe(false);
  });

  it('requests NetEase login for a guest heart and ignores it during a platform switch', async () => {
    const api = vi.spyOn(netease, 'requestNetease');
    await player.hydrate();
    await switchTo('netease');
    const account = useNeteaseStore();
    await player.toggleFavorite(cloud(42));
    expect(account.loginOpen).toBe(true);
    expect(useUiStore().loginModalOpen).toBe(false);
    account.closeLogin();
    await player.suspendPlatformSession();
    await player.toggleFavorite(cloud(42));
    expect(account.loginOpen).toBe(false);
    expect(api).not.toHaveBeenCalled();
  });

  it('uses only NetEase on play and live quality changes, preserving position and pause state', async () => {
    const settings = useSettingsStore();
    const oldQuality = settings.quality;
    const request = vi.spyOn(netease, 'requestNetease').mockImplementation(async (_, p) =>
      stream(11, p?.level === 'hires' ? 'lossless' : 'exhigh'));
    const plugin = vi.spyOn(pluginRuntime, 'resolveFallbackAudio');
    const privilege = vi.spyOn(kugouApi, 'getSongPrivilegeLite');
    const effect = vi.spyOn(kugouApi, 'resolveSongEffectUrl');
    await player.hydrate();
    await switchTo('netease', 'A');
    await player.playQueue([cloud(11)], 0, 'sequence', { autoPlay: false });
    expect(request).toHaveBeenCalledWith('stream', { id: '11', level: 'exhigh' });
    expect(player.activeStreamQuality).toBe('320');
    expect(lyrics.fetchLyricsForSong).toHaveBeenCalledTimes(1);
    player.currentTimeMs = 53_000;
    player.selectQualityForCurrentTrack('high');
    await vi.advanceTimersByTimeAsync(5);
    expect(request).toHaveBeenLastCalledWith('stream', { id: '11', level: 'hires' });
    expect(echoPlayer.load).toHaveBeenLastCalledWith(expect.objectContaining({
      url: stream(11).url, autoPlay: false, startPositionMs: 53_000, cacheKey: undefined,
      metadata: expect.objectContaining({ requireFullTrack: true }),
    }));
    expect(player.preferredQuality).toBe('high');
    expect(player.activeStreamQuality).toBe('flac');
    expect(player.qualityCapReason).toContain('FLAC');
    expect(player.isPlaying).toBe(false);
    expect(plugin).not.toHaveBeenCalled();
    expect(privilege).not.toHaveBeenCalled();
    expect(effect).not.toHaveBeenCalled();
    await switchTo('netease', 'B');
    expect(player.preferredQuality).toBe('320');
    await switchTo('kugou', 'A');
    expect(player.preferredQuality).toBe(oldQuality);
    await switchTo('netease', 'A');
    expect(player.currentSong?.platform).toBe('netease');
    expect(player.currentTimeMs).toBe(53_000);
    expect(player.preferredQuality).toBe('high');
    expect(JSON.stringify([...kv.values()])).not.toContain('offline.invalid');
  });

  it('keeps in-flight lyrics for the same song and uses only the last pending quality', async () => {
    let provideLyrics!: () => void;
    vi.mocked(lyrics.fetchLyricsForSong).mockImplementationOnce(() => new Promise(resolve => {
      provideLyrics = () => resolve({
        source: 'netease', hasWordTiming: false, hasTranslation: false,
        lines: [{ startMs: 0, endMs: 1000, text: '测试时间轴' }],
      });
    }));
    const api = vi.spyOn(netease, 'requestNetease').mockResolvedValueOnce(stream(11))
      .mockResolvedValue(stream(11, 'lossless'));
    await player.hydrate();
    await switchTo('netease', 'A');
    const loading = player.playSong(cloud(11));
    expect(player.isResolving).toBe(true);
    player.selectQualityForCurrentTrack('128');
    player.selectQualityForCurrentTrack('high');
    await loading;
    await vi.advanceTimersByTimeAsync(5);
    expect(api.mock.calls.map(([, params]) => params?.level)).toEqual(['exhigh', 'hires']);
    expect(player.activeStreamQuality).toBe('flac');
    expect(player.qualityCapReason).toContain('FLAC');
    player.selectQualityForCurrentTrack('flac');
    expect(player.qualityCapReason).toBe('');
    provideLyrics();
    await vi.advanceTimersByTimeAsync(5);
    expect(lyrics.fetchLyricsForSong).toHaveBeenCalledTimes(1);
    expect(player.lyrics.lines[0]?.text).toBe('测试时间轴');
    expect(player.lyricsLoading).toBe(false);
    expect(echoPlayer.load).toHaveBeenCalledTimes(2);
  });

  it('queues without streaming, and defers restored online lyrics until services start', async () => {
    const api = vi.spyOn(netease, 'requestNetease').mockResolvedValue(stream(12));
    await player.hydrate();
    await switchTo('netease', 'A');
    player.appendToQueue(cloud(12));
    await vi.advanceTimersByTimeAsync(500);
    expect(api).not.toHaveBeenCalled();
    expect(echoPlayer.load).not.toHaveBeenCalled();
    await switchTo('kugou', 'A');
    await switchTo('netease', 'A');
    expect(player.currentSong?.id).toBe('12');
    expect(lyrics.fetchLyricsForSong).not.toHaveBeenCalled();
    player.warmRestoredNeteaseTrack();
    await vi.advanceTimersByTimeAsync(5);
    expect(lyrics.fetchLyricsForSong).toHaveBeenCalledOnce();
    expect(api).not.toHaveBeenCalled();
    await player.togglePlay(true);
    expect(echoPlayer.load).toHaveBeenCalledOnce();
  });

  it('never reuses an expired link or tries another provider for a denied recording', async () => {
    const request = vi.spyOn(netease, 'requestNetease').mockResolvedValue({ ...stream(11), expi: 40 });
    const plugin = vi.spyOn(pluginRuntime, 'resolveFallbackAudio');
    await player.hydrate();
    await switchTo('netease', 'A');
    const song = cloud(11);
    await resolver.resolvePlayableStream(song);
    await resolver.resolvePlayableStream(song);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(11_000);
    await resolver.resolvePlayableStream(song);
    expect(request).toHaveBeenCalledTimes(2);
    request.mockRejectedValue('NETEASE_TRIAL');
    await expect(resolver.resolvePlayableStream(cloud(12), 'high', { forceUnblock: true })).rejects.toThrow('试听');
    await player.playSong(cloud(12));
    expect(player.isPlaying).toBe(false);
    expect(echoPlayer.load).not.toHaveBeenCalled();
    expect(plugin).not.toHaveBeenCalled();
    expect(player.playbackStalledReason).toBeTruthy();
  });

  it('keeps the original stream after a failed upgrade and cancels a late upgrade when switching away', async () => {
    const request = vi.spyOn(netease, 'requestNetease').mockResolvedValue(stream(11));
    await player.hydrate();
    await switchTo('netease', 'A');
    await player.playSong(cloud(11));
    request.mockRejectedValueOnce('NETEASE_RESTRICTED');
    player.selectQualityForCurrentTrack('high');
    await vi.advanceTimersByTimeAsync(5);
    expect(player.isPlaying).toBe(true);
    expect(player.activeStreamQuality).toBe('320');
    let finish!: (v: ReturnType<typeof stream>) => void;
    request.mockImplementationOnce(() => new Promise(r => { finish = r; }));
    player.selectQualityForCurrentTrack('flac');
    await switchTo('kugou', 'A');
    finish(stream(11, 'lossless'));
    await vi.advanceTimersByTimeAsync(5);
    expect(player.currentSong).toBeNull();
    expect(echoPlayer.load).toHaveBeenCalledTimes(1);
    expect(resolver.getCachedResolvedStream(cloud(11), 'flac')).toBeNull();
  });

  it('shares local playback, keeps separate lyric offsets and appends to shuffle without interrupting', async () => {
    const settings = useSettingsStore();
    settings.adjustLyricOffset('12', 500);
    settings.adjustLyricOffset('local:1', 200);
    const api = vi.spyOn(netease, 'requestNetease').mockImplementation(async (_, p) => stream(Number(p?.id)));
    await player.hydrate();
    await switchTo('netease', 'A');
    expect(settings.getLyricOffset('12')).toBe(0);
    expect(settings.getLyricOffset('local:1')).toBe(200);
    settings.adjustLyricOffset('12', -500);
    await player.playQueue([local(1)], 0, 'shuffle');
    player.selectQualityForCurrentTrack('128');
    expect(player.preferredQuality).toBe('128');
    expect(api).not.toHaveBeenCalled();
    player.appendToQueue(cloud(12));
    player.appendToQueue(cloud(12));
    player.appendToQueue(online);
    await vi.advanceTimersByTimeAsync(100);
    expect(player.currentSong?.id).toBe('local:1');
    expect(player.queueOrder).toEqual([0, 1]);
    expect(echoPlayer.load).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith('stream', {id: '12',level: 'standard'});
    expect(vi.mocked(echoPlayer.syncUpcomingTracks).mock.calls.at(-1)?.[0][0].metadata.requireFullTrack).toBe(true);
    expect(settings.getLyricOffset('12')).toBe(-500);
    await switchTo('kugou', 'A');
    expect(settings.getLyricOffset('12')).toBe(500);
  });

  it('retains the old queue when its save fails', async () => {
    await player.hydrate();
    await player.playSong(local(1));
    player.currentTimeMs = 11_000;
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('write failed'));
    await expect(player.suspendPlatformSession()).rejects.toThrow('write failed');
    expect(player.currentSong?.id).toBe('local:1');
    expect(player.currentTimeMs).toBe(11_000);
    await player.togglePlay(true);
    expect(echoPlayer.load).toHaveBeenLastCalledWith(expect.objectContaining({ startPositionMs: 11_000 }));
  });

  it('orders the final checkpoint after an earlier in-flight write', async () => {
    await player.hydrate();
    await player.playSong(local(1));
    let release!: () => void;
    vi.mocked(echoSystem.kvSetJson).mockImplementationOnce(async (key, value) => {
      await new Promise<void>(resolve => { release = resolve; });
      kv.set(key, value);
    });
    await vi.advanceTimersByTimeAsync(400);
    player.currentTimeMs = 1200;
    const switching = switchTo('netease');
    await nextTick();
    release();
    await switching;
    await switchTo('kugou', 'A');
    expect(player.currentTimeMs).toBe(1200);
    expect(player.isPlaying).toBe(false);
  });

  it('isolates memory and disk caches and rejects stale stream results on an A → B → A transition', async () => {
    const cloud = { ...online, isCloudTrack: true };
    let finish!: (url: string) => void;
    const delayed = new Promise<string>(resolve => { finish = resolve; });
    vi.spyOn(kugouApi, 'getCloudSongUrl').mockReturnValueOnce(delayed);
    const pending = resolver.resolvePlayableStream(cloud, '320');
    const initial = resolver.buildAudioCacheKey(cloud, '320');
    expect(initial).toBe('v2:hash:hash:320:official');
    resolver.setCachedResolvedStream(cloud, '320', {
      url: 'https://example.com/owner', sourceTag: '', quality: '320', isUnblocked: false,
    });
    activateMusicScope('kugou', 'B');
    const alternate = resolver.buildAudioCacheKey(cloud, '320');
    expect(alternate).not.toBe(initial);
    expect(resolver.getCachedResolvedStream(cloud, '320')).toBeNull();
    activateMusicScope('netease', 'A');
    expect(resolver.buildAudioCacheKey(cloud, '320')).not.toBe(initial);
    activateMusicScope('kugou', 'A');
    finish('https://example.com/delayed');
    await expect(pending).rejects.toThrow('已切换');
    expect(resolver.getCachedResolvedStream(cloud, '320')).toBeNull();
    expect(resolver.buildAudioCacheKey(cloud, '320')).toBe(initial);
  });

  it('prevents late lyric searches from starting downloads or fallback lookups', async () => {
    vi.mocked(lyrics.fetchLyricsForSong).mockRestore();
    const request = vi.spyOn(http, 'nativeHttpRequest').mockRejectedValue(new Error('unexpected fallback'));
    const download = vi.spyOn(kugouApi, 'downloadLyric');
    vi.spyOn(kugouApi, 'searchLyric').mockResolvedValue({
      status: 200, body: { candidates: [{ id: 'test', accesskey: 'sample' }] },
    });
    const pending = lyrics.fetchLyricsForSong(online);
    activateMusicScope('netease', '');
    activateMusicScope('kugou', 'A');
    expect((await pending).source).toBe('none');
    expect(download).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('ignores a stale track resolution and FM response even after switching back', async () => {
    let finishLookup!: (value: resolver.ResolvedStream) => void;
    const stream = await resolver.resolvePlayableStream(local(0));
    vi.spyOn(resolver, 'resolvePlayableStream').mockImplementationOnce(() => new Promise(resolve => {
      finishLookup = resolve;
    }));
    let finishRadio!: (songs: Song[]) => void;
    vi.spyOn(kugouApi, 'getPersonalFm').mockImplementationOnce(() => new Promise(resolve => {
      finishRadio = resolve;
    }));
    await player.hydrate();
    const loading = player.playSong(local(0));
    const radio = player.playPersonalFm();
    await switchTo('netease');
    await switchTo('kugou', 'A');
    finishLookup(stream);
    finishRadio([online]);
    await Promise.all([loading, radio]);
    expect(player.currentSong?.id).toBe('local:0');
    expect(player.isPlaying).toBe(false);
    expect(player.isResolving).toBe(false);
    expect(echoPlayer.load).not.toHaveBeenCalled();
  });
});
