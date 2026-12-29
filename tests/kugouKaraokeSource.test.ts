import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { activateMusicScope } from '@/services/providers/context';
import type { Song } from '@/types/music';

// Keep both route adapters real, but intercept all I/O before the HTTP layer.
const request = vi.hoisted(() => vi.fn());
vi.mock('@kugou/util/request.js', () => ({ createRequest: request }));
vi.mock('@kugou/util/util.js', () => ({ default: {} }));
vi.mock('@/native/echoSystem', () => ({
  echoSystem: { kvGetJson: async () => ({ dfid: 'fixture', mid: 'fixture' }), kvSetJson: vi.fn() },
}));

const song: Song = {
  platform: 'kugou', hash: 'A'.repeat(32), id: '1', mixSongId: 33, albumId: '12',
  title: 'Test', album: 'Fixture', artist: 'Artist', coverUrl: '', duration: 263,
};
const stem = {
  quality: 'magic_acappella', status: 1, hash: 'B'.repeat(32),
  privilege: 8, fail_process: 0, info: { filesize: 12794270, duration: 263000 },
};
const catalog = (item: Record<string, unknown> = stem, hash = song.hash) => ({
  status: 200, body: { status: 1, data: [{ hash, relate_goods: [item] }] },
});
const url = 'https://media.example.invalid/dual.MKV?test=1';
const stream = (overrides: Record<string, unknown> = {}) => ({
  status: 200, body: { status: 1, hash: stem.hash, timeLength: 263, url: [url], ...overrides },
});

describe('KuGou desktop karaoke source', () => {
  beforeEach(() => { request.mockReset(); });
  afterEach(() => { activateMusicScope('kugou', ''); });

  it('asks for the stem only for karaoke without modifying shared quality requests', async () => {
    request.mockResolvedValueOnce(catalog()).mockResolvedValueOnce(stream()).mockResolvedValueOnce(catalog());
    expect(await kugouApi.resolveKaraokeSource(song)).toEqual({ url, bytes: stem.info.filesize });
    await kugouApi.getSongPrivilegeLite(song.hash, song.albumId);
    const [special, magic, normal] = request.mock.calls.map(([config]) => config);
    expect(special.url).toBe('/v2/get_res_privilege/lite');
    expect(special.data.qualities).toEqual([...normal.data.qualities, 'magic_acappella']);
    expect(normal.data.qualities).not.toContain('magic_acappella');
    expect(magic.url).toBe('/v5/url');
    expect(magic.params).toMatchObject({
      hash: song.hash.toLowerCase(), album_id: 12, album_audio_id: 33, quality: 'magic_acappella', IsFreePart: 0,
    });
  });

  it('does not send local, third-party, cloud, or NetEase tracks to KuGou', async () => {
    for (const input of [
      { localFilePath: '/tmp/fixture.flac' }, { resolvedUrl: 'file:///fixture.flac' },
      { sourcePluginId: 'fixture' }, { isCloudTrack: true }, { sourceTag: '音乐云盘' },
      { hash: 'local_abc' }, { platform: 'netease' as const },
    ]) {
      expect(await kugouApi.resolveKaraokeSource({ ...song, ...input })).toBeNull();
    }
    activateMusicScope('netease', 'example');
    expect(await kugouApi.resolveKaraokeSource(song)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('accepts a duration of zero in the catalogue when the tracker returns the full file', async () => {
    request.mockResolvedValueOnce(catalog({ ...stem, info: { ...stem.info, duration: 0 } }))
      .mockResolvedValueOnce(stream({ hash: song.hash, timeLength: 263523, fileSize: stem.info.filesize }));
    expect(await kugouApi.resolveKaraokeSource(song)).toEqual({ url, bytes: stem.info.filesize });
  });

  it('does not resolve a missing, denied, or mismatched stem, even after a previous success', async () => {
    request.mockResolvedValueOnce(catalog()).mockResolvedValueOnce(stream());
    expect(await kugouApi.resolveKaraokeSource(song)).toEqual({ url, bytes: stem.info.filesize });
    const denied = [
      catalog(stem, 'C'.repeat(32)), catalog({ ...stem, quality: 'multitrack' }),
      catalog({ ...stem, album_audio_id: 34 }),
      catalog({ ...stem, status: 0, fail_process: 12 }), catalog({ ...stem, fail_process: ['buy'] }),
      catalog({ ...stem, info: { filesize: 'invalid' } }), catalog({ ...stem, info: { filesize: 0 } }), catalog({ ...stem, info: { filesize: 40000, duration: 30000 } }),
    ];
    for (const response of denied) {
      request.mockResolvedValueOnce(response);
      expect(await kugouApi.resolveKaraokeSource(song)).toBeNull();
    }
    expect(request).toHaveBeenCalledTimes(denied.length + 2);
  });

  it('rejects ordinary streams, trial URLs, denied playback, and other versions', async () => {
    for (const response of [
      { url: ['https://media.example.invalid/ordinary.mp3?name=dual.mkv'] }, { free_part: 1 },
      { data: { is_try_listen: '1' } }, { trans_param: { is_free_part: 1 } },
      { data: [{ fail_process: ['buy'] }] }, { status: 0 }, { hash: 'C'.repeat(32) },
      { timeLength: 60 }, { timeLength: 202000 }, { fileSize: 1400000 }, { album_audio_id: 34 },
    ]) {
      request.mockResolvedValueOnce(catalog()).mockResolvedValueOnce(stream(response));
      expect(await kugouApi.resolveKaraokeSource(song)).toBeNull();
    }
  });

  it('discards a stream received after a user switch', async () => {
    request.mockResolvedValueOnce(catalog()).mockImplementationOnce(async () => {
      activateMusicScope('kugou', 'other');
      return stream();
    });
    await expect(kugouApi.resolveKaraokeSource(song)).rejects.toThrow(/session changed/);
  });
});
