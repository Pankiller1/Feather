import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types/music';
import { activateMusicScope } from '@/services/providers/context';
import { fetchNeteaseLyrics, parseNeteaseLyrics } from '@/services/netease/lyrics';
import { clearLyricsCache, fetchLyricsForSong } from '@/services/playback/krcParser';
import { pluginRuntime } from '@/services/plugins/pluginRuntime';
import { kugouApi } from '@/services/kugou/kugouEngine';
import * as http from '@/native/echoHttp';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/netease/bridge', () => ({ requestNetease: request }));

const song: Song = {
  platform: 'netease', id: '42', hash: '', title: 'Test', artist: 'Fixture',
  album: '', duration: 10, coverUrl: '',
};
const fixture = { lrc: { lyric: '[00:01.00]测试行' } };

beforeEach(() => {
  activateMusicScope('netease', 'A');
  clearLyricsCache();
  request.mockReset();
  vi.spyOn(http, 'nativeHttpRequest').mockRejectedValue(new Error('Unexpected external request'));
  vi.spyOn(kugouApi, 'searchLyric').mockRejectedValue(new Error('Unexpected KuGou request'));
  vi.spyOn(pluginRuntime, 'applyLyricFilters').mockImplementation(async lyrics => lyrics);
});
afterEach(() => {
  clearLyricsCache();
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
});

describe('NetEase lyric tracks', () => {
  it('uses timed words, preserves punctuation, skips JSON credits and aligns companions by timestamp', () => {
    const parsed = parseNeteaseLyrics({
      ...fixture,
      yrc: { lyric: '{"t":0,"c":[]}\n[1000,1500](1100,400,0)A (test) (1800,500,0)B' },
      ytlrc: { lyric: '[00:01.100]第一行' },
      yromalrc: { lyric: '[1100,1200](1100,500,0)uno (1600,500,0)dos' },
      tlyric: { lyric: '[00:01.00]other' },
    });
    expect(parsed).toMatchObject({
      source: 'netease', hasWordTiming: true, hasTranslation: true, hasRomanization: true,
      lines: [{
        startMs: 1000, endMs: 2500, text: 'A (test) B', translation: '第一行', romanization: 'uno dos',
        words: [
          { startMs: 1100, durationMs: 400, text: 'A (test) ' },
          { startMs: 1800, durationMs: 500, text: 'B' },
        ],
      }],
    });
  });

  it('interprets relative offsets consistently, including words later than the line start', () => {
    const parsed = parseNeteaseLyrics({
      yrc: { lyric: '[500,2400](0,500,0)甲(1100,300,0)乙' },
      tlyric: { lyric: '[00:00.800]outside tolerance' },
      romalrc: { lyric: '[00:00.510]jia yi' },
    });
    expect(parsed.lines[0].words?.map(w => w.startMs)).toEqual([500, 1600]);
    expect(parsed.lines[0].romanization).toBe('jia yi');
    expect(parsed.hasTranslation).toBe(false);
  });

  it('prefers original LRC over malformed or credit-only YRC and respects offsets and multiple timestamps', () => {
    const parsed = parseNeteaseLyrics({
      yrc: { lyric: '[0,100]credit' },
      lrc: { lyric: '[offset:+250]\n[00:01.00][00:02.50]文本' },
      tlyric: { lyric: '[00:01.00]text' },
      romalrc: { lyric: '[00:02.55]wen ben' },
    });
    expect(parsed.hasWordTiming).toBe(false);
    expect(parsed.lines).toMatchObject([
      { startMs: 750, endMs: 2250, translation: 'text' },
      { startMs: 2250, romanization: 'wen ben' },
    ]);
  });

  it('returns no lyric for instrumental, uncollected or invalid payloads', () => {
    for (const payload of [
      { ...fixture, nolyric: true }, { ...fixture, uncollected: true },
      { yrc: { lyric: '[1000,1000]//' }, lrc: null }, { lrc: { lyric: 42 } },
    ]) {
      expect(parseNeteaseLyrics(payload)).toMatchObject({ source: 'none', lines: [] });
    }
  });

  it('can align a word-timed secondary track with a line-timed original', () => {
    const parsed = parseNeteaseLyrics({ ...fixture, ytlrc: { lyric: '[1000,1000](1000,500,0)Test' } });
    expect(parsed.lines[0].translation).toBe('Test');
    expect(parsed.hasWordTiming).toBe(false);
  });
});

describe('NetEase lyric dispatch', () => {
  it('uses the exact ID, scopes cache entries to the account and does not consult any alternate source', async () => {
    request.mockResolvedValue(fixture);
    const parsed = await fetchLyricsForSong(song, { resolvedSourcePlatform: 'netease', resolvedExternalId: '99' });
    expect(request).toHaveBeenCalledWith('lyrics', { id: '42' });
    expect(parsed.source).toBe('netease');
    expect(await fetchLyricsForSong(song)).toEqual(parsed);
    expect(request).toHaveBeenCalledTimes(1);
    activateMusicScope('netease', 'B');
    await fetchLyricsForSong(song);
    expect(request).toHaveBeenCalledTimes(2);
    expect(http.nativeHttpRequest).not.toHaveBeenCalled();
    expect(kugouApi.searchLyric).not.toHaveBeenCalled();
    expect(pluginRuntime.applyLyricFilters).not.toHaveBeenCalled();
  });

  it('never associates a numeric local ID or a track from another platform with NetEase lyrics', async () => {
    request.mockResolvedValue(fixture);
    await fetchLyricsForSong(song);
    const local = { ...song, resolvedUrl: 'file:///fixture.mp3' };
    expect((await fetchLyricsForSong(local)).source).toBe('none');
    expect((await fetchNeteaseLyrics(local)).source).toBe('none');
    expect((await fetchLyricsForSong({ ...song, platform: 'kugou' })).source).toBe('none');
    expect((await fetchLyricsForSong({ ...song, id: 'ncm_42' })).source).toBe('none');
    activateMusicScope('kugou', 'A');
    expect((await fetchLyricsForSong(song)).source).toBe('none');
    expect(request).toHaveBeenCalledTimes(1);
    expect(kugouApi.searchLyric).not.toHaveBeenCalled();
    expect(http.nativeHttpRequest).not.toHaveBeenCalled();
  });

  it('does not fall back or cache a temporary failure', async () => {
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(fixture);
    expect((await fetchLyricsForSong(song)).source).toBe('none');
    expect((await fetchLyricsForSong(song)).source).toBe('netease');
    expect(request).toHaveBeenCalledTimes(2);
    expect(kugouApi.searchLyric).not.toHaveBeenCalled();
    expect(http.nativeHttpRequest).not.toHaveBeenCalled();
  });

  it('discards an in-flight response after a platform round trip', async () => {
    let complete!: (value: unknown) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; })).mockResolvedValueOnce(fixture);
    const pending = fetchLyricsForSong(song);
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    activateMusicScope('kugou', 'A');
    activateMusicScope('netease', 'A');
    complete(fixture);
    expect((await pending).source).toBe('none');
    expect((await fetchLyricsForSong(song)).source).toBe('netease');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
