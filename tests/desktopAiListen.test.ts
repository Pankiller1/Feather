import { describe, expect, it, vi } from 'vitest';
import { buildListeningPlan } from '@/desktop/ai/listen';
import type { MixCandidate } from '@/desktop/smartMixes';
import type { Song } from '@/types/music';

function song(n: number, artist = '歌手' + n, duration = 180): Song {
  return {
    id: 'private-id-' + n, hash: 'private-hash-' + n, title: '曲目' + n, artist,
    album: '专辑', duration, coverUrl: 'https://private-cover.test/' + n,
    resolvedUrl: 'https://private-audio.test/' + n, resolvedHeaders: { Authorization: 'private-key' },
  };
}
const now = new Date(2026, 11, 28, 8);
function info(track: Song, days = 190, liked = true): MixCandidate {
  return {
    song: track, liked, lossless: false, plays: days, last: now.getTime() - days * 86400000,
    weekly: 0, night: 0, anniversary: false,
  };
}
type Input = Parameters<typeof buildListeningPlan>[0];
const ask = (...answers: Record<string, unknown>[]) => vi.fn<Input['ask']>(async () => {
  const answer = answers.shift();
  if (!answer) throw new Error('Unexpected prompt');
  return answer;
});

describe('One sentence listening', () => {
  it('hard-filters a personal history request, including unknown timestamps, without sending any track metadata', async () => {
    const model = ask({ name: '再听一次', liked: true, idleDays: 180, order: 'oldest', noLive: true, queries: ['歌手'] });
    const search = vi.fn(async () => [song(42)]);
    const pool = [
      info(song(1), 185), info(song(2), 179), info({ ...song(3), title: '现场版' }),
      info(song(4), 300, false), info({ ...song(5), isGray: true }), info(song(6), 201),
      { ...info(song(7)), last: 0 }, info({ ...song(8), album: '巡回演唱会' }),
    ];
    const result = await buildListeningPlan({ pool, ask: model, prompt: '收藏里半年没听过的歌，不要现场版', search, now });
    expect(result.songs.map(s => s.title)).toEqual(['曲目6', '曲目1']);
    expect(model).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(model.mock.calls.map(([, input]) => input))).not.toMatch(/private|曲目|歌手|专辑/);
    expect(search).not.toHaveBeenCalled();
  });

  it('uses real anonymous choices for a 45-minute mood mix and fits whole tracks to the requested length', async () => {
    const model = ask({ name: '夜间驾驶', liked: true, minutes: 45, style: '夜间驾驶' },
      { picks: [1, 0, 0, 2, 3, '5', -1, 99, { id: 'fake' }] });
    const pool = [600, 1200, 1500, 550, 0].map((s, n) => info({ ...song(n, '歌手', s), localFilePath: 'file:///private-folder', album: 'private-folder' }));
    const result = await buildListeningPlan({ pool, ask: model, prompt: '从收藏里挑 45 分钟夜间开车听的' });
    expect(result.seconds).toBe(2700);
    expect(result.songs.map(s => s.duration).sort()).toEqual([1200, 1500]);
    expect(model).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(model.mock.calls.map(([, input]) => input))).not.toMatch(/private|resolvedUrl|lastPlayedAt|file:|liked":true/);
    expect(result.songs.every(s => pool.some(p => p.song === s))).toBe(true);
  });

  it('matches artists, excludes live versions and deduplicates actual search hits with local tracks', async () => {
    const local = song(1, '小何');
    const remote = song(2, '小何');
    const search = vi.fn(async () => [
      { ...local, hash: 'other-encoding' }, remote, { ...song(3, '小何'), title: '曲目3 (Live)' },
      { ...song(4, '小何'), isGray: true }, song(5, '小何乐队'),
    ]);
    const model = ask({ name: '早年的小何', artists: ['小何'], style: '早期', noLive: true, queries: ['小何', '小何'] },
      { picks: [0, 1, 2] });
    const result = await buildListeningPlan({ pool: [info(local)], ask: model, search, prompt: '小何早期的歌曲，排除现场' });
    expect(result.songs).toEqual([local, remote]);
    expect(search).toHaveBeenCalledTimes(1);
    expect(result.searched).toBe(true);
  });

  it('limits model context and accepts fewer than the requested number rather than adding unranked songs', async () => {
    const pool = Array.from({ length: 180 }, (_, n) => info(song(n)));
    const model = ask({ name: '雨天记忆', count: 10, style: '下雨天的粤语歌' }, { picks: [7, 2, 1, 4, 4, 100] });
    const result = await buildListeningPlan({ pool, ask: model, prompt: '雨天粤语歌 10 首' });
    expect(result.songs).toHaveLength(4);
    const { tracks } = model.mock.calls[1][1] as { tracks: Record<string, unknown>[] };
    expect(tracks).toHaveLength(100);
    expect(Object.keys(tracks[0]).sort()).toEqual(['album', 'artist', 'index', 'title']);
    expect(JSON.stringify(tracks)).not.toContain('private-');
  });

  it('preserves the user-edited prefix on follow-ups and subtracts its time from the target', async () => {
    const pool = Array.from({ length: 12 }, (_, i) => info(song(i), i + 1));
    const first = await buildListeningPlan({
      pool, ask: ask({ name: '通勤', count: 9, liked: true, order: 'popular' }), prompt: '收藏最常听的九首',
    });
    const edited = first.songs.slice(1);
    const model = ask({ name: '安静的女声', style: '安静的女声', keep: 5, minutes: 21 }, { picks: [0, 1, 2, 3, 4] });
    const second = await buildListeningPlan({
      pool, ask: model, prompt: '保留前五首，接下来换成女声，再安静一点，21分钟',
      previous: { ...first, songs: edited },
    });
    expect(second.songs.slice(0, 5)).toEqual(edited.slice(0, 5));
    expect(second.seconds).toBe(21 * 60);
    expect(second.songs).toHaveLength(7);
    expect(new Set(second.songs.map(s => s.id)).size).toBe(7);
    expect(second.rules).toMatchObject({ liked: true, count: 9, keep: 5 });
    expect(model.mock.calls[0][1]).toMatchObject({ previous: first.rules });
  });

  it('spaces artists even if the first ranked track is a minority artist, with a strict cap on consecutive duplicates', async () => {
    const pool = [info(song(1, '乙'), 12), info(song(2, '甲'), 11), info(song(3, '甲'), 10), info(song(4, '甲'), 9)];
    const result = await buildListeningPlan({
      pool, prompt: '同歌手不连播', ask: ask({ name: '同行', order: 'popular', spaceArtists: true }),
    });
    expect(result.songs.map(s => s.artist)).toEqual(['甲', '乙', '甲']);
    const adjusted = await buildListeningPlan({
      pool, previous: result, prompt: '保留第一首，只听六分钟', ask: ask({ name: '返程', minutes: 6, keep: 1 }),
    });
    expect(adjusted.songs.map(s => s.artist)).toEqual(['甲', '乙']);
  });

  it('regenerates from the previous filters without a second interpretation, preferring new tracks', async () => {
    const pool = Array.from({ length: 12 }, (_, n) => info(song(n), n + 1));
    const model = ask({ name: '常听', order: 'popular', count: 3 });
    const first = await buildListeningPlan({ prompt: '最常听的三首', pool, ask: model });
    const next = await buildListeningPlan({ prompt: '', pool, ask: model, previous: first, regenerate: true });
    expect(model).toHaveBeenCalledTimes(1);
    expect(next.songs.map(s => s.title)).toEqual(['曲目8', '曲目7', '曲目6']);
  });

  it('retains a complete prefix without extra ranking or discovery requests', async () => {
    const pool = [info(song(1)), info(song(2))];
    const first = await buildListeningPlan({ pool, prompt: '两首歌', ask: ask({ name: '精选', count: 2 }) });
    const model = ask({ name: '留下两首', keep: 2, style: '抒情', queries: ['抒情'] });
    const search = vi.fn(async () => [song(3)]);
    const next = await buildListeningPlan({ pool, prompt: '保留前两首', ask: model, search, previous: first });
    expect(next.songs).toEqual(first.songs);
    expect(model).toHaveBeenCalledTimes(1);
    expect(search).not.toHaveBeenCalled();
  });

  it('requires a semantic match for discovery queries even if the interpreter omits a style', async () => {
    const model = ask({ name: '晴天', queries: ['太阳'] }, { picks: [] });
    const result = await buildListeningPlan({ pool: [info(song(1))], ask: model, prompt: '关于太阳的歌' });
    expect(result.songs).toEqual([]);
    expect(model.mock.calls[1][1]).toMatchObject({ style: '太阳' });
  });

  it('keeps successful searches when others fail, caps searches and does not execute model-generated links', async () => {
    const model = ask({ name: '歌手', artists: ['歌手1'], queries: ['https://bad.test', '歌手1', '音乐', '第一张', '第四'] });
    const search = vi.fn(async (key: string) => {
      if (key === '歌手1') return [song(1)];
      throw new Error('offline');
    });
    const result = await buildListeningPlan({ pool: [], prompt: '歌手1', ask: model, search });
    expect(result.songs).toEqual([song(1)]);
    expect(result.searchFailed).toBe(true);
    expect(search.mock.calls.length).toBeLessThanOrEqual(3);
    expect(search.mock.calls.every(([key]) => !key.includes('http'))).toBe(true);
  });

  it('aborts remaining searches and ranking if the user changes account or closes the preview', async () => {
    let valid = true;
    const check = () => { if (!valid) throw new Error('stale'); };
    const model = ask({ name: '月光', queries: ['柔和', '放松'], style: '安静' });
    const search = vi.fn(async () => { valid = false; return [song(1)]; });
    await expect(buildListeningPlan({ pool: [], prompt: '安静', ask: model, search, check })).rejects.toThrow('stale');
    expect(model).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid constraints and out-of-range picks, and allows a genuinely empty response', async () => {
    const pool = [info(song(1))];
    for (const model of [
      ask({}), ask({ name: 'x', liked: 'false' }), ask({ name: 'x', count: -4 }),
      ask({ name: 'x', style: '雨天' }, { picks: [-1, '0', 73] }),
    ]) await expect(buildListeningPlan({ pool, ask: model, prompt: '新歌' })).rejects.toThrow('format');
    const empty = await buildListeningPlan({ pool, prompt: '新歌', ask: ask({ name: 'x', style: '雨天' }, { picks: [] }) });
    expect(empty.songs).toEqual([]);
  });
});
