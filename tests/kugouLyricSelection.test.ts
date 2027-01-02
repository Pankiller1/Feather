import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Buffer } from 'buffer';
import type { Song } from '@/types/music';
import * as http from '@/native/echoHttp';
import { activateMusicScope } from '@/services/providers/context';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { pluginRuntime } from '@/services/plugins/pluginRuntime';
import { clearLyricsCache, fetchLyricsForSong } from '@/services/playback/krcParser';
import { rankLyrics } from '@/services/playback/kugouLyricSelection';

const song: Song = {
  id: 'sample', hash: 'abcd', artist: 'IU', title: 'Blueming', duration: 217, coverUrl: '', album: '',
};
const candidate = (id: number, format: number) => ({
  id, accesskey: 'sample', singer: 'IU', song: 'Blueming', duration: 217103, content_format: format,
});
const header = Buffer.from(JSON.stringify({
  content: [{ type: 1, lyricContent: [[], ['你好'], ['再见']] }],
})).toString('base64');
const plain = '[9300,2000]<0,1000,0>안녕\n[12000,2000]<0,1000,0>잘 가';
const translated = `[language:${header}]\n[0,1000]<0,500,0>Intro\n[9100,2000]<0,900,0>안녕\n[11800,2000]<0,900,0>잘 가`;
const download = (text: string) => ({ status: 200, body: { content: Buffer.from(text).toString('base64') } });

beforeEach(() => {
  activateMusicScope('kugou', 'A');
  clearLyricsCache();
  vi.spyOn(pluginRuntime, 'applyLyricFilters').mockImplementation(async lyrics => lyrics);
  vi.spyOn(http, 'nativeHttpRequest').mockRejectedValue(new Error('offline'));
  vi.spyOn(kugouApi, 'searchLyric').mockResolvedValue({ status: 200, body: { candidates: [candidate(1, 3)] } });
  vi.spyOn(kugouApi, 'downloadLyric').mockResolvedValue(download(plain));
});
afterEach(() => {
  clearLyricsCache();
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
});

describe('KuGou translated lyric selection', () => {
  it('filters unrelated recordings and prefers format 4 then 2 without mutating the search response', () => {
    const list = [
      candidate(1, 3), candidate(2, 2), { ...candidate(3, 4), singer: 'Cover' },
      { ...candidate(4, 4), song: 'Blueming (Live)' }, { ...candidate(5, 4), duration: 219900 },
      { ...candidate(6, 4), hash: 'ffff' }, candidate(7, 4),
    ];
    expect(rankLyrics(list, song, true).map(row => row.id)).toEqual([7, 2, 1]);
    expect(list[0].id).toBe(1);
  });

  it('downloads only the preferred version when the automatic lookup offers all editions', async () => {
    const candidates = [...Array.from({ length: 16 }, (_, i) => candidate(i + 1, 3)), candidate(17, 4)];
    vi.mocked(kugouApi.searchLyric).mockResolvedValue({ status: 200, body: { candidates } });
    vi.mocked(kugouApi.downloadLyric).mockResolvedValue(download(translated));
    expect((await fetchLyricsForSong(song)).hasTranslation).toBe(true);
    expect(kugouApi.downloadLyric).toHaveBeenCalledExactlyOnceWith('17', 'sample', 'krc');
    expect(http.nativeHttpRequest).not.toHaveBeenCalled();
  });

  it('uses a same-platform search to fill matching rows despite extra credits and caches the result', async () => {
    vi.mocked(http.nativeHttpRequest).mockResolvedValue({
      status: 200, body: JSON.stringify({ candidates: [candidate(1, 3), candidate(17, 4)] }),
      headers: {}, setCookies: [], url: '', bodyEncoding: 'utf8',
    });
    vi.mocked(kugouApi.downloadLyric).mockResolvedValueOnce(download(plain)).mockResolvedValueOnce(download(translated));
    const parsed = await fetchLyricsForSong(song);
    expect(parsed.lines.map(l => [l.words?.[0].startMs, l.translation])).toEqual([[9300, '你好'], [12000, '再见']]);
    expect(await fetchLyricsForSong(song)).toEqual(parsed);
    expect(kugouApi.downloadLyric).toHaveBeenCalledTimes(2);
    expect(http.nativeHttpRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(http.nativeHttpRequest).mock.calls[0][0].url).toMatch(/^https:\/\/lyrics\.kugou\.com\/search\?.*man=yes/);
  });

  it('retains the original when format hints are misleading, a download fails or the extra lookup is offline', async () => {
    vi.mocked(kugouApi.searchLyric).mockResolvedValue({ status: 200, body: {
      candidates: [candidate(1, 4), candidate(2, 2)],
    } });
    vi.mocked(kugouApi.downloadLyric).mockResolvedValueOnce(download(plain)).mockRejectedValueOnce(new Error('offline'));
    expect((await fetchLyricsForSong(song)).lines.map(l => l.text)).toEqual(['안녕', '잘 가']);
    expect(kugouApi.downloadLyric).toHaveBeenCalledTimes(2);
  });

  it('skips translation searches for Chinese lyrics', async () => {
    vi.mocked(kugouApi.downloadLyric).mockResolvedValue(download('[1000,2000]<0,1000,0>你好'));
    await fetchLyricsForSong(song);
    expect(http.nativeHttpRequest).not.toHaveBeenCalled();
  });
});
