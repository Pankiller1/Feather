import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref, shallowRef } from 'vue';
import * as runtime from '@/platform/runtime';
import { tauriPlayerBridge as bridge } from '@/platform/tauriBridges';
import { activateMusicScope } from '@/services/providers/context';
import { createDesktopKaraoke } from '@/services/playback/desktopKaraoke';
import { alignKtvLyrics, isNeteaseKtvSong, matchKtvSong } from '@/services/playback/neteaseKtv';
import { parseKrcText } from '@/services/playback/krcParser';
import type { ParsedLyrics, Song } from '@/types/music';

// Exercise the real route adapters and parsers with synthetic timing data.
const request = vi.hoisted(() => vi.fn());
vi.mock('@kugou/util/request.js', () => ({ createRequest: request }));

const song: Song = {
  id: '4321', platform: 'netease', hash: '', album: 'Demo', title: '测试曲目',
  artist: '甲 / 乙', duration: 130, coverUrl: '',
};
const hash = 'A'.repeat(32);
const hit: Song = { ...song, platform: 'kugou', hash, artist: '乙、甲', mixSongId: 33 };
const rows = Array.from({ length: 12 }, (_, i) => (i + 1) * 10000);
const krc = rows.map((ms, i) => '[' + ms + ',1800]<100,700,0>编号<800,700,0>测试' + i).join('\n');
const raw = parseKrcText(krc);
function original(offset = 1200): ParsedLyrics {
  return {
    source: 'netease', hasTranslation: false, hasWordTiming: false,
    lines: rows.map((ms, i) => ({
      startMs: ms + 100 + offset, endMs: ms + 1500 + offset, text: '编号 测试' + i + '。',
    })),
  };
}

describe('NetEase KTV recording and lyric checks', () => {
  it('keeps artist sets and version tags, prefers the same album and rejects unrelated sources', () => {
    const live = { ...hit, title: song.title + ' (Live)' };
    expect(matchKtvSong(song, [live, { ...hit, artist: '甲' }, { ...hit, duration: 133 }])).toBeNull();
    expect(matchKtvSong({ ...song, title: song.title + '（Live版）' }, [hit, live])).toBe(live);
    expect(matchKtvSong(song, [{ ...hit, album: 'other' }, hit])).toBe(hit);
    expect(matchKtvSong(song, [{ ...hit, title: song.title + ' Remix' }])).toBeNull();
    expect(matchKtvSong(song, [{ ...hit, title: song.title + ' A Test Song' }])).toBeTruthy();
    for (const bad of [{ id: '0' }, { hash }, { localFilePath: '/music' }, { isCloudTrack: true },
      { sourcePluginId: 'test' }, { resolvedUrl: 'file:///local' }, { duration: 0 }]) {
      expect(isNeteaseKtvSong({ ...song, ...bad })).toBe(false);
    }
  });

  it.each([1200, -430])('aligns real word onsets by %i ms without modifying either input', offset => {
    const lrc = original(offset);
    const result = alignKtvLyrics(lrc, raw, song)!;
    expect(result.lines[0]).toMatchObject({ startMs: 10000 + offset, endMs: 11800 + offset });
    expect(result.lines[0].words![0].startMs).toBe(lrc.lines[0].startMs);
    expect(result.lines[0].words![1]).toMatchObject({ startMs: 10800 + offset, durationMs: 700 });
    expect(raw.lines[0].words![0].startMs).toBe(10100);
    expect(lrc.lines[0].words).toBeUndefined();
  });

  it('matches a split phrase in either direction, counting its onset only once', () => {
    const lrc = original();
    lrc.lines = lrc.lines.flatMap((line, i) => [
      { ...line, text: '编号' }, { ...line, startMs: line.startMs + 700, text: '测试' + i },
    ]);
    expect(alignKtvLyrics(lrc, raw, song)?.lines[0].startMs).toBe(11200);
    const split = parseKrcText(rows.map((ms, i) =>
      '[' + ms + ',800]<100,700,0>编号\n[' + (ms + 800) + ',700]<0,700,0>测试' + i).join('\n'));
    expect(alignKtvLyrics(original(), split, song)?.lines[0].startMs).toBe(11200);
    lrc.lines = lrc.lines.slice(0, 14);
    expect(alignKtvLyrics(lrc, raw, song)).toBeNull();
  });

  it('rejects drift, outliers, excessive shift, repeated text and small excerpts', () => {
    const drift = original(0);
    drift.lines.forEach((line, i) => { line.startMs += i * 40; });
    expect(alignKtvLyrics(drift, raw, song)).toBeNull();
    const outliers = original();
    outliers.lines[3].startMs += 500;
    outliers.lines[7].startMs -= 500;
    expect(alignKtvLyrics(outliers, raw, song)).toBeNull();
    expect(alignKtvLyrics(original(1700), raw, song)).toBeNull();
    const repeated = original();
    repeated.lines.forEach(l => { l.text = '编号测试'; });
    expect(alignKtvLyrics(repeated, parseKrcText(krc.replace(/测试\d+/g, '测试')), song)).toBeNull();
    expect(alignKtvLyrics(original(), raw, { ...song, duration: 300 })).toBeNull();
    expect(alignKtvLyrics({ ...original(), hasWordTiming: true }, raw, song)).toBeNull();
  });
});

const url = 'https://example.invalid/dual.mkv';
const payloads: Record<string, unknown> = {
  '/v2/search/song': { data: { lists: [{
    SongName: hit.title, SingerName: hit.artist, FileHash: hash, AlbumID: '12', MixSongID: 33, Duration: 130,
  }] } },
  '/v1/search': { candidates: [{ id: '15', accesskey: 'test', duration: 130000 }] },
  '/download': { content: Buffer.from(krc).toString('base64') },
  '/v2/get_res_privilege/lite': { status: 1, data: [{ hash }] },
  '/v5/url': { status: 1, url: [url], timeLength: 130, fileSize: 6400000 },
};
const routes = () => request.mock.calls.map(([config]) => config.url);
function setup(initial: ParsedLyrics | null = original()) {
  const current = ref<Song | null>(song);
  const lrc = shallowRef(initial);
  const ready = ref(true);
  const player = createDesktopKaraoke(() => current.value, () => 9, () => ready.value, () => lrc.value);
  return { ...player, current, ready, lrc };
}

describe('NetEase playback on the desktop KTV stage', () => {
  beforeEach(() => {
    activateMusicScope('netease', 'fixture');
    request.mockReset().mockImplementation(async ({ url }) => ({ status: 200, body: payloads[url] }));
    vi.spyOn(runtime, 'isDesktopRuntime').mockReturnValue(true);
    vi.spyOn(bridge, 'startKaraoke').mockResolvedValue(undefined);
    vi.spyOn(bridge, 'exitKaraoke').mockResolvedValue(undefined);
    vi.spyOn(bridge, 'setKaraokeMix').mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    activateMusicScope('kugou', '');
  });

  it('only fetches lyrics for the mounted stage with a ready decoder and usable LRC', async () => {
    const p = setup(null);
    expect(p.karaoke.value.available).toBe(false);
    const leave = p.enterKtvStage();
    p.ready.value = false;
    p.lrc.value = original();
    await nextTick();
    expect(request).not.toHaveBeenCalled();
    p.ready.value = true;
    await vi.waitFor(() => expect(p.ktvLyrics.value?.lines[0].startMs).toBe(11200));
    expect(routes()).toEqual(['/v2/search/song', '/v1/search', '/download']);
    p.lrc.value = { ...raw, source: 'netease' };
    await nextTick();
    expect(p.ktvLyrics.value).toBeNull();
    leave();
    expect(p.karaoke.value.available).toBe(false);
  });

  it('shares the lookup, switches only at native commit and restores the aligned lyrics on exit or error', async () => {
    const p = setup();
    let commit!: () => void;
    vi.mocked(bridge.startKaraoke).mockReturnValueOnce(new Promise(resolve => { commit = resolve; }));
    const leave = p.enterKtvStage();
    const pending = p.setKaraokeMix(30, 100);
    await vi.waitFor(() => expect(bridge.startKaraoke).toHaveBeenCalledWith(
      9, 1, { url, bytes: 6400000 }, 0.3, 1));
    expect(p.karaoke.value.status).toBe('loading');
    const aligned = p.ktvLyrics.value;
    expect(aligned?.lines[0].startMs).toBe(11200);
    commit();
    await pending;
    expect(p.karaoke.value.status).toBe('active');
    expect(p.ktvLyrics.value?.lines[0].startMs).toBe(10000);
    expect(p.lrc.value).toEqual(original());
    expect(routes()).toEqual(Object.keys(payloads));
    for (const [config] of request.mock.calls) {
      expect(config.cookie).toEqual({ KUGOU_API_MID: '0', dfid: '-' });
      expect(config.params?.token).toBeUndefined();
    }
    expect(request.mock.calls[4][0].params).toMatchObject({
      hash: hash.toLowerCase(), quality: 'magic_acappella', album_audio_id: 33, IsFreePart: 0,
    });
    await p.exitKaraoke();
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(9, 1);
    expect(p.ktvLyrics.value).toBe(aligned);
    await p.setKaraokeMix(0, 100);
    expect(routes().slice(5)).toEqual(['/v2/get_res_privilege/lite', '/v5/url']);
    await p.karaokeFailed(2);
    expect(p.ktvLyrics.value).toBe(aligned);
    leave();
    expect(p.ktvLyrics.value).toBeNull();
  });

  it('keeps native YRC until explicit activation, then exits on a track change', async () => {
    const p = setup({ ...raw, source: 'netease' });
    const leave = p.enterKtvStage();
    await nextTick();
    expect(request).not.toHaveBeenCalled();
    await p.setKaraokeMix(0, 100);
    expect(p.ktvLyrics.value?.source).toBe('kugou-krc');
    p.current.value = { ...song, id: '99', localFilePath: '/local' };
    await nextTick();
    expect(bridge.exitKaraoke).toHaveBeenCalledWith(9, 1);
    expect(p.karaoke.value).toMatchObject({ status: 'off', available: false });
    expect(p.ktvLyrics.value).toBeNull();
    leave();
  });

  it.each(['stage', 'scope', 'cancel'])('discards delayed results on %s change', async cause => {
    let release!: () => void;
    request.mockImplementationOnce(() => new Promise(resolve => {
      release = () => resolve({ status: 200, body: payloads['/v2/search/song'] });
    }));
    const p = setup(null);
    const leave = p.enterKtvStage();
    const pending = p.setKaraokeMix(0, 100);
    await vi.waitFor(() => expect(release).toBeDefined());
    if (cause === 'stage') leave();
    if (cause === 'scope') activateMusicScope('kugou', '');
    if (cause === 'cancel') await p.exitKaraoke();
    release();
    await pending;
    expect(routes()).not.toContain('/v5/url');
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    expect(p.karaoke.value.status).toBe('off');
    expect(p.ktvLyrics.value).toBeNull();
    leave();
  });

  it('keeps playback when a recording, timed lyrics or the dual stream is unavailable', async () => {
    for (const [missing, body] of [
      ['/v2/search/song', { data: { lists: [] } }],
      ['/v1/search', { candidates: [{ id: '1', accesskey: 'key', duration: 145000 }] }],
      ['/v1/search', { candidates: [{ id: '1', accesskey: 'key', singer: '丙' }] }],
      ['/v1/search', { candidates: [{ id: '1', accesskey: 'key', song: '测试曲目 (Live)' }] }],
      ['/download', { content: Buffer.from('[100,500]line only').toString('base64') }],
      ['/download', { content: Buffer.from('[100,500]<0,500,0>line only').toString('base64') }],
      ['/v5/url', { status: 1, url: ['https://example.invalid/ordinary.mp3'] }],
    ] as const) {
      request.mockImplementation(async ({ url }) => ({ status: 200, body: url === missing ? body : payloads[url] }));
      const p = setup(original(2000));
      const leave = p.enterKtvStage();
      await p.setKaraokeMix(0, 100);
      expect(p.karaoke.value).toMatchObject({ status: 'unavailable', failure: 'source' });
      expect(p.ktvLyrics.value).toBeNull();
      expect(bridge.startKaraoke).not.toHaveBeenCalled();
      leave();
    }
  });

  it('retries only the failed requests and shares two delays with the in-flight lyric lookup', async () => {
    vi.useFakeTimers();
    const failed = new Set<string>();
    request.mockImplementation(async ({ url }) => {
      if ((url === '/download' || url === '/v5/url') && !failed.has(url)) {
        failed.add(url);
        throw { status: 502, body: { status: 0, msg: { response: { status: 503 } } } };
      }
      return { status: 200, body: payloads[url] };
    });
    const p = setup();
    const leave = p.enterKtvStage();
    const start = p.setKaraokeMix(0, 100);
    await vi.advanceTimersByTimeAsync(299);
    expect(routes()).toEqual(['/v2/search/song', '/v1/search', '/download']);
    await vi.advanceTimersByTimeAsync(800);
    expect(routes().slice(3)).toEqual(['/download', '/v2/get_res_privilege/lite', '/v5/url']);
    expect(p.karaoke.value.status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    await start;
    expect(routes().slice(6)).toEqual(['/v5/url']);
    expect(p.karaoke.value.status).toBe('active');
    leave();
  });

  it('stops after two retries and allows a fresh manual attempt', async () => {
    vi.useFakeTimers();
    const p = setup(null);
    const leave = p.enterKtvStage();
    const failure = { status: 502, body: { status: 0, msg: '网络请求失败: connection reset' } };
    request.mockRejectedValueOnce(failure).mockRejectedValueOnce(failure).mockRejectedValueOnce(failure);
    const start = p.setKaraokeMix(0, 100);
    await vi.advanceTimersByTimeAsync(1500);
    await start;
    expect(request).toHaveBeenCalledTimes(3);
    expect(p.karaoke.value.failure).toBe('network');
    await p.setKaraokeMix(0, 100);
    expect(p.karaoke.value.status).toBe('active');
    leave();
  });

  it('keeps a shared lookup usable on immediate re-entry during backoff', async () => {
    vi.useFakeTimers();
    const p = setup(null);
    const leave = p.enterKtvStage();
    request.mockRejectedValueOnce(new Error('网络请求失败'));
    const first = p.setKaraokeMix(0, 100);
    await vi.advanceTimersByTimeAsync(100);
    await p.exitKaraoke();
    const second = p.setKaraokeMix(30, 100);
    await vi.advanceTimersByTimeAsync(200);
    await Promise.all([first, second]);
    expect(bridge.startKaraoke).toHaveBeenCalledTimes(1);
    expect(p.karaoke.value).toMatchObject({ status: 'active', vocal: 30 });
    leave();
  });

  it.each(['exit', 'track', 'timeout'])('does not retry after %s during backoff', async cause => {
    vi.useFakeTimers();
    const p = setup(null);
    const leave = p.enterKtvStage();
    request.mockImplementationOnce(async () => {
      if (cause === 'timeout') await new Promise(resolve => setTimeout(resolve, 11900));
      throw new Error('网络请求失败');
    });
    const start = p.setKaraokeMix(0, 100);
    await vi.advanceTimersByTimeAsync(100);
    if (cause === 'exit') await p.exitKaraoke();
    if (cause === 'track') p.current.value = { ...song, id: '123' };
    await vi.advanceTimersByTimeAsync(12500);
    await start;
    expect(request).toHaveBeenCalledTimes(1);
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    expect(p.karaoke.value.failure).toBe(cause === 'timeout' ? 'timeout' : '');
    leave();
  });

  it.each([
    { status: 502, body: { status: 0, error_code: 20028 } },
    { status: 502, body: { status: 0, error_code: 12345 } },
    { status: 502, body: { msg: { response: { status: 403 } } } },
    { status: 502, body: { msg: { response: { status: 429 } } } },
    { status: 502, body: { msg: { response: { status: 503, headers: { 'retry-after': '30' } } } } },
  ])('does not retry a denial, challenge or business error %#', async error => {
    const p = setup(null);
    const leave = p.enterKtvStage();
    request.mockRejectedValueOnce(error);
    await p.setKaraokeMix(0, 100);
    expect(request).toHaveBeenCalledTimes(1);
    expect(bridge.startKaraoke).not.toHaveBeenCalled();
    leave();
  });

  it('retries after network failure and ignores cancelled native preparation', async () => {
    const p = setup(null);
    const leave = p.enterKtvStage();
    request.mockRejectedValueOnce(new Error('offline'));
    await p.setKaraokeMix(30, 100);
    expect(p.karaoke.value.failure).toBe('network');
    expect(p.ktvLyrics.value).toBeNull();
    let commit!: () => void;
    vi.mocked(bridge.startKaraoke).mockReturnValueOnce(new Promise(resolve => { commit = resolve; }));
    const pending = p.setKaraokeMix(30, 100);
    await vi.waitFor(() => expect(bridge.startKaraoke).toHaveBeenCalledTimes(1));
    await p.exitKaraoke();
    await p.setKaraokeMix(0, 100);
    commit();
    await pending;
    expect(bridge.exitKaraoke).toHaveBeenLastCalledWith(9, 2);
    expect(p.karaoke.value).toMatchObject({ status: 'active', vocal: 0 });
    expect(p.ktvLyrics.value?.source).toBe('kugou-krc');
    leave();
  });
});

// Run both real catalog adapters and the Pinia player with an in-memory desktop bridge.
it('keeps the NetEase queue, original lyrics and playback position through a complete mix', async () => {
  const { createPinia, setActivePinia } = await import('pinia');
  const { usePlayerStore } = await import('@/stores/player');
  const { echoSystem } = await import('@/native/echoSystem');
  vi.useFakeTimers();
  setActivePinia(createPinia());
  activateMusicScope('netease', '');
  request.mockReset().mockImplementation(async ({ url }) => ({ status: 200, body: payloads[url] }));
  const commands = vi.fn();
  const listeners = new Map<string, (payload: any) => void>();
  runtime.__setMeluneRuntimeForTest('tauri', {
    invoke: async (cmd, args) => {
      const operation = (args?.request as { operation?: string })?.operation;
      if (cmd === 'ncm_catalog' && operation === 'lyrics') {
        return { lrc: { lyric: rows.map((ms, i) => '[' + Math.floor(ms / 60000) + ':' + (ms % 60000 / 1000 + 1) + '.30]编号测试' + i).join('\n') } };
      }
      if (cmd === 'ncm_catalog' && operation === 'stream') {
        return { id: song.id, url: 'https://example.invalid/net.flac', level: 'lossless', format: 'flac' };
      }
      return commands(cmd, args);
    },
    listen: async (event, cb) => {
      listeners.set(event, cb);
      return () => listeners.delete(event);
    },
    convertFileSrc: path => path,
  });
  try {
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(_key: string, fallback: T) => fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    const player = usePlayerStore();
    await player.hydrate();
    const leave = player.enterKtvStage();
    await player.playSong(song);
    const loads = () => commands.mock.calls.filter(([cmd]) => cmd === 'echo_player_load');
    const trackSeq = loads()[0][1].options.trackSeq;
    listeners.get('echo-player://state-change')!({ trackSeq, isPlaying: true, isBuffering: false, ended: false });
    await vi.waitFor(() => expect(player.ktvLyrics?.source).toBe('kugou-krc'));
    const aligned = player.ktvLyrics;
    const lyrics = player.lyrics;
    const track = player.currentSong;
    expect(lyrics.source).toBe('netease');
    expect(aligned!.lines[0].startMs).toBe(11200);
    await player.setKaraokeMix(30, 100);
    expect(commands).toHaveBeenCalledWith('echo_player_start_karaoke', {
      trackSeq, sessionId: 1, source: { url, bytes: 6400000 }, vocal: .3, accompaniment: 1,
    });
    expect(player.ktvLyrics?.lines[0].startMs).toBe(10000);
    expect(player.lyrics).toBe(lyrics);
    await player.seek(23000);
    await player.exitKaraoke();
    expect(commands).toHaveBeenCalledWith('echo_player_exit_karaoke', { trackSeq, sessionId: 1 });
    expect(player.currentTimeMs).toBe(23000);
    expect(player.currentSong).toBe(track);
    expect(player.queue).toHaveLength(1);
    expect(player.ktvLyrics).toBe(aligned);
    expect(player.lyrics).toBe(lyrics);
    expect(loads()).toHaveLength(1);
    await player.setKaraokeMix(0, 100);
    leave();
    expect(commands).toHaveBeenCalledWith('echo_player_exit_karaoke', { trackSeq, sessionId: 2 });
    expect(player.ktvLyrics).toBeNull();
    expect(player.lyrics).toBe(lyrics);
    expect(player.karaoke.available).toBe(false);
  } finally {
    runtime.__setMeluneRuntimeForTest(null);
    activateMusicScope('kugou', '');
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});
