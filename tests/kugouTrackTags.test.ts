import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateMusicScope } from '@/services/providers/context';
import { getTrackTags } from '@/services/kugou/trackTags';
import type { Song } from '@/types/music';

// Keep the client registry and krm_audio adapter real. No device or network I/O.
const request = vi.hoisted(() => vi.fn());
vi.mock('@kugou/util/request.js', () => ({ createRequest: request }));
vi.mock('@kugou/util/util.js', () => ({ default: {} }));
vi.mock('@/native/echoSystem', () => ({
  echoSystem: { kvGetJson: async () => ({ dfid: 'fixture' }), kvSetJson: vi.fn() },
}));

const track = (id: number): Song => ({
  mixSongId: id, id: String(id), title: 'Same title', artist: 'Artist', album: 'Album',
  hash: 'fixture', duration: 100, coverUrl: '',
});
const check = () => {};
const ok = (data: unknown) => ({ status: 200, body: { status: 1, data } });
const row = (id: number) => ({ base: { album_audio_id: id, language: '国语' } });
const tag = (id: number, pid: number, name: string) => ({ id, pid, name, is_publish: 1 });

describe('KuGou track tags', () => {
  beforeEach(() => {
    request.mockReset();
    activateMusicScope('kugou', 'fixture', true);
  });
  afterEach(() => {
    vi.useRealTimers();
    activateMusicScope('kugou', '');
  });

  it('requests only IDs and two public fields, then matches shuffled rows by album audio ID', async () => {
    const a = track(32155307);
    const b = { ...track(573120919), platform: 'kugou' as const };
    const duplicate = { ...a };
    request.mockResolvedValueOnce(ok([
      {
        base: { album_audio_id: '573120919', language: '未知' },
        tags: [
          { id: 19, name: '粤语', pid: 7 }, tag(882, 3, '流行'), tag(984, 1541, '粤语流行'),
          tag(988, 882, '网络流行'), tag(1534, 988, '未细分网络流行'), tag(1701, 4, '抒情伤怀'),
          tag(1720, 988, '质量一般'), tag(1773, 5, '活动'), tag(1779, 1773, '独处时光'),
          tag(1806, 6, '爱情'), tag(3233, 0, '单曲'), tag(3278, 3252, '女声版'),
        ],
      },
      null, row(9999), { tags: [tag(883, 3, '摇滚')] },
      {
        base: { album_audio_id: 32155307, language: '粤语', publish_date: '1993-05-14' },
        tags: [
          tag(984, 1541, '粤语流行'), tag(882, 3, '流行'), tag(883, 3, '摇滚'), tag(1541, 882, '华语流行'),
          tag(1022, 883, '流行摇滚 Pop Rock'), tag(1707, 4, '鼓舞励志'), tag(1780, 1773, '在路上'),
          { ...tag(888, 3, '测试'), is_publish: 0 }, tag(882, 3, '流行'),
        ],
      },
    ]));
    const result = await getTrackTags([a, b, duplicate], check);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toMatchObject({ url: '/kmr/v2/audio', method: 'POST' });
    expect(request.mock.calls[0][0].data).toEqual({
      fields: 'base,tags', data: [{ entity_id: 32155307 }, { entity_id: 573120919 }],
    });
    expect(result.size).toBe(3);
    expect(result.get(a)).toEqual({
      genres: ['流行', '摇滚', '华语流行', '流行摇滚 Pop Rock', '粤语流行'], language: '粤语',
      moods: ['鼓舞励志'], scenes: ['在路上'], year: 1993,
    });
    expect(result.get(duplicate)).toEqual(result.get(a));
    expect(result.get(b)).toEqual({
      genres: ['流行', '网络流行', '粤语流行'], language: '粤语', moods: ['抒情伤怀'], scenes: ['独处时光'],
    });
  });

  it('skips invalid IDs, private files, other catalogs and NetEase sessions', async () => {
    const local = track(1);
    const excluded: Song[] = [
      ...[0, -1, 1.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(track),
      { ...local, mixSongId: undefined }, { ...local, localFilePath: 'fixture' }, { ...local, hash: 'local_1' },
      { ...local, resolvedUrl: 'file:///fixture' }, { ...local, sourcePluginId: 'fixture' },
      { ...local, isCloudTrack: true }, { ...local, platform: 'netease' },
    ];
    expect((await getTrackTags(excluded, check)).size).toBe(0);
    activateMusicScope('netease', 'fixture');
    expect((await getTrackTags([local], check)).size).toBe(0);
    expect(request).not.toHaveBeenCalled();
  });

  it('processes batches serially and never accepts an ID reserved for a later batch', async () => {
    const tracks = Array.from({ length: 41 }, (_, i) => track(i + 1));
    let active = 0;
    let peak = 0;
    request.mockImplementation(async ({ data }) => {
      peak = Math.max(++active, peak);
      await Promise.resolve();
      active--;
      return data.data[0].entity_id === 1 ? ok([row(1), row(41)]) : ok([]);
    });
    const progress = vi.fn();
    const result = await getTrackTags([...tracks, tracks[0]], check, progress);
    expect(peak).toBe(1);
    expect(request.mock.calls.map(([cfg]) => cfg.data.data.length)).toEqual([20, 20, 1]);
    expect(progress.mock.calls).toEqual([[0, 41], [20, 41], [40, 41], [41, 41]]);
    expect([...result.keys()]).toEqual([tracks[0]]);
  });

  it('ignores failures, malformed data, cycles and non-catalog fields without caching misses', async () => {
    const song = track(22);
    request.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ status: 503, body: { data: [row(22)] } })
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok([{
        base: { album_audio_id: 22, language: '未知', publish_date: '0000-00-00' },
        tags: [null, tag(510, 520, '测试'), tag(520, 510, '循环'), tag(88, 6, '题材')],
      }]))
      .mockResolvedValueOnce(ok([row(22)]));
    for (let i = 0; i < 4; i++) expect((await getTrackTags([song], check)).size).toBe(0);
    expect((await getTrackTags([song], check)).get(song)?.language).toBe('国语');
  });

  it('stops after repeated transport failures and preserves successful matches', async () => {
    const tracks = Array.from({ length: 100 }, (_, i) => track(i + 1));
    request.mockResolvedValueOnce(ok([row(1)])).mockRejectedValue(new Error('offline'));
    const result = await getTrackTags(tracks, check);
    expect(request).toHaveBeenCalledTimes(3);
    expect([...result.keys()]).toEqual([tracks[0]]);
  });

  it('caches by ID for five minutes within one account revision', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    request.mockResolvedValue(ok([row(3)]));
    await getTrackTags([track(3)], check);
    const copy = track(3);
    expect((await getTrackTags([copy], check)).get(copy)?.language).toBe('国语');
    expect(request).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 301_000);
    await getTrackTags([copy], check);
    activateMusicScope('kugou', 'other');
    await getTrackTags([copy], check);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('propagates cancellation after a failed request and rejects stale platform responses', async () => {
    const tracks = Array.from({ length: 21 }, (_, i) => track(i + 1));
    let cancelled = false;
    request.mockImplementationOnce(async () => {
      cancelled = true;
      throw new Error('offline');
    }).mockImplementationOnce(async () => {
      activateMusicScope('netease', 'other');
      activateMusicScope('kugou', 'fixture');
      return ok([row(1)]);
    });
    await expect(getTrackTags(tracks, () => { if (cancelled) throw new Error('stopped'); })).rejects.toThrow('stopped');
    await expect(getTrackTags(tracks, check)).rejects.toThrow('cancelled');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
