import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kugouApi } from '@/services/kugou/kugouEngine';

const recommend = vi.hoisted(() => vi.fn());
vi.mock('@kugou/module/ai_recommend.js', () => ({ default: recommend }));
vi.mock('@kugou/util/request.js', () => ({ createRequest: vi.fn() }));
vi.mock('@kugou/util/util.js', () => ({ default: {} }));
vi.mock('@/native/echoSystem', () => ({
  echoSystem: { kvGetJson: async () => ({ dfid: 'test-device' }), kvSetJson: vi.fn() },
}));

describe('kugouApi.getSongRecommendations', () => {
  beforeEach(() => { recommend.mockReset(); });

  it('passes a string seed to ai_recommend and normalizes data.song_list', async () => {
    const track = {
      album_audio_id: 456, filename: 'Artist - Track.flac',
      audio_info: { hash: 'ABC', timelength: 183000 },
      album_info: { album_name: 'Album', sizable_cover: 'http://example.org/{size}/cover.jpg' },
    };
    recommend.mockResolvedValue({ status: 200, body: { data: { song_list: [null, track] } } });
    const songs = await kugouApi.getSongRecommendations(123);
    expect(recommend).toHaveBeenCalledWith(expect.objectContaining({ album_audio_id: '123' }), expect.any(Function));
    expect(songs).toMatchObject([{
      title: 'Track', artist: 'Artist', album: 'Album', mixSongId: 456,
      hash: 'ABC', duration: 183, coverUrl: 'https://example.org/480/cover.jpg',
    }]);
  });

  it('ignores invalid IDs without invoking the route', async () => {
    for (const id of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(await kugouApi.getSongRecommendations(id)).toEqual([]);
    }
    expect(recommend).not.toHaveBeenCalled();
  });

  it('handles empty or malformed recommendation lists', async () => {
    for (const song_list of [[], undefined, {}]) {
      recommend.mockResolvedValueOnce({ status: 200, body: { data: { song_list } } });
      expect(await kugouApi.getSongRecommendations(123)).toEqual([]);
    }
  });
});
