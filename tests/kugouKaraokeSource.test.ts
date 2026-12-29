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

  it('uses the same effect provider as the existing backing-track button when the base tier is unavailable', async () => {
    // The ordinary catalogue for 可惜没如果 reports the status of quality 128
    // and does not list magic_acappella. The dedicated effect has its own result.
    const current = { ...song, title: '可惜没如果', duration: 298, hash: 'D'.repeat(32) };
    const record = {
      hash: current.hash, quality: '128', status: 0, fail_process: 12, privilege: 10, _errno: 0,
      relate_goods: ['128', '320', 'flac', 'viper_atmos', 'viper_tape', 'viper_clear', 'multitrack']
        .map(quality => ({ quality })),
    };
    const ordinary = { status: 200, body: { status: 1, error_code: 0, data: [record] } };
    const allowed = stream({ fileSize: 14484763, timeLength: 298344 });
    request.mockResolvedValueOnce(ordinary).mockResolvedValueOnce(allowed)
      .mockResolvedValueOnce(ordinary).mockResolvedValueOnce(allowed);
    const effect = await kugouApi.resolveSongEffectUrl(current, 'accompany');
    expect(effect).toMatchObject({ url, audioTrackIndex: 0, kind: 'magic_mkv' });
    expect(await kugouApi.resolveKaraokeSource(current)).toEqual({ url, bytes: 14484763 });
    const [normal, magic, lookup, karaoke] = request.mock.calls.map(([config]) => config);
    expect(lookup.url).toBe('/v2/get_res_privilege/lite');
    expect(lookup.data).toEqual(normal.data);
    expect(lookup.data.qualities).not.toContain('magic_acappella');
    for (const call of [magic, karaoke]) {
      expect(call.url).toBe('/v5/url');
      expect(call.params).toMatchObject({
        hash: current.hash.toLowerCase(), album_id: 12, album_audio_id: 33, quality: 'magic_acappella', IsFreePart: 0,
      });
    }
  });

  it('uses a listed effect identity, tolerates absent catalogue fields and accepts extensionless CDN paths', async () => {
    request.mockResolvedValueOnce(catalog({ hash: stem.hash, quality: ' Acappella ' }))
      .mockResolvedValueOnce(stream({ url: ['https://example.invalid/content?type=mkv'] }));
    expect(await kugouApi.resolveKaraokeSource(song)).toEqual({ url: 'https://example.invalid/content?type=mkv' });
    expect(request.mock.calls[1][0].params.hash).toBe(stem.hash.toLowerCase());
    request.mockResolvedValueOnce({ status: 200, body: { data: [{ relate_goods: [] }] } })
      .mockResolvedValueOnce(stream({ fileSize: 12794270 }));
    expect(await kugouApi.resolveKaraokeSource(song)).toEqual({ url, bytes: 12794270 });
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

  it('stops on an explicit denial or a different recording, even after a previous success', async () => {
    request.mockResolvedValueOnce(catalog()).mockResolvedValueOnce(stream());
    expect(await kugouApi.resolveKaraokeSource(song)).toEqual({ url, bytes: stem.info.filesize });
    const denied = [
      catalog(stem, 'C'.repeat(32)), catalog({ ...stem, album_audio_id: 34 }),
      catalog({ ...stem, status: 0, fail_process: 12 }), catalog({ ...stem, fail_process: ['buy'] }),
      catalog({ ...stem, info: { filesize: 40000, duration: 30000 } }),
    ];
    for (const response of denied) {
      request.mockResolvedValueOnce(response);
      await expect(kugouApi.resolveKaraokeSource(song)).rejects.toMatchObject({ reason: expect.stringMatching(/access|version/) });
    }
    expect(request).toHaveBeenCalledTimes(denied.length + 2);
  });

  it('rejects an ordinary stream even if its query string mentions MKV', async () => {
    request.mockResolvedValueOnce(catalog({ quality: '128' }))
      .mockResolvedValueOnce(stream({ url: ['https://media.example.invalid/ordinary.mp3?name=dual.mkv'] }));
    await expect(kugouApi.resolveKaraokeSource(song)).resolves.toBeNull();
  });

  it('rejects trials, denied playback, incomplete streams and other recordings', async () => {
    for (const [response, reason] of [
      [{ free_part: 1 }, 'access'], [{ data: { is_try_listen: '1' } }, 'access'],
      [{ trans_param: { is_free_part: 1 } }, 'access'], [{ data: [{ fail_process: ['buy'] }] }, 'access'],
      [{ status: 0 }, 'access'], [{ hash: 'C'.repeat(32) }, 'version'], [{ timeLength: 60 }, 'version'],
      [{ timeLength: 202000 }, 'version'], [{ fileSize: 1400000 }, 'incomplete'], [{ album_audio_id: 34 }, 'version'],
    ] as const) {
      request.mockResolvedValueOnce(catalog()).mockResolvedValueOnce(stream(response));
      await expect(kugouApi.resolveKaraokeSource(song)).rejects.toMatchObject({ reason });
    }
    expect(request).toHaveBeenCalledTimes(20);
  });

  it('discards a stream received after a user switch', async () => {
    request.mockResolvedValueOnce(catalog()).mockImplementationOnce(async () => {
      activateMusicScope('kugou', 'other');
      return stream();
    });
    await expect(kugouApi.resolveKaraokeSource(song)).rejects.toThrow(/session changed/);
  });
});
