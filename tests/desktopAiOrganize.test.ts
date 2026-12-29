import { describe, expect, it, vi } from 'vitest';
import {
  classifyPlaylist, directCategory, needsClassification, ORGANIZE_BATCH_SIZE, scanPlaylist, type OrganizeBy,
} from '@/desktop/ai/organize';
import type { TrackTags } from '@/services/kugou/trackTags';
import type { Song } from '@/types/music';

function song(id: string, fields: Partial<Song> = {}): Song {
  return { id, hash: '', title: id, artist: '南枝', album: '日出', coverUrl: '', duration: 180, ...fields };
}

function metadata(fields: Partial<TrackTags> = {}): TrackTags {
  return { genres: [], scenes: [], moods: [], ...fields };
}

describe('Playlist scan', () => {
  it('selects the best playable copy at the original position without editing the source playlist', () => {
    const original = song('1', { title: '南风', hash: 'A1' });
    const high = song('2', { title: ' 南风 ', hash: 'a2', hashFlac: 'lossless' });
    const unavailable = song('3', { hash: 'a1', hashHigh: 'high', isGray: true });
    const other = song('4');
    const source = Object.freeze([original, other, high, unavailable]);
    const result = scanPlaylist(source, {});
    expect(result.cleaned).toEqual([high, other]);
    expect(result.duplicates[0].songs).toEqual([high, original, unavailable]);
    expect(result.versions).toEqual([]);
    expect(source).toEqual([original, other, high, unavailable]);
  });

  it('keeps live, cover and remaster recordings and does not associate unrelated artists by title', () => {
    const original = song('1', { title: '同名曲' });
    const live = song('2', { title: '同名曲（Live）' });
    const cover = song('3', { title: '同名曲 (Cover 南枝)', artist: '小空' });
    const remaster = song('4', { title: '同名曲 - 2021 Remastered' });
    const unrelated = song('5', { title: '同名曲', artist: '远方' });
    const source = [original, live, cover, remaster, unrelated];
    const result = scanPlaylist(source, {});
    expect(result.cleaned).toEqual(source);
    expect(result.duplicates).toEqual([]);
    expect(result.versions).toEqual([{ name: '同名曲 · 现场 / 翻唱 / 重制', songs: source.slice(0, 4) }]);
  });

  it('does not collapse unknown artists, different subtitles, durations or distinct catalog sources', () => {
    const tracks = [
      song('1', { title: 'Summer', artist: 'Unknown Artist' }),
      song('2', { title: 'Summer', artist: 'Unknown Artist' }),
      song('3', { title: 'Summer' }), song('4', { title: 'Summer (The End)' }),
      song('5', { title: 'Summer', duration: 246 }), song('6', { title: 'Summer', album: '新专辑' }),
      song('3', { title: 'Summer', platform: 'netease' }), song('7', { title: 'Solo (Acoustic)' }),
    ];
    const report = scanPlaylist(tracks, {}, 90, 'en');
    expect(report.cleaned).toEqual(tracks);
    expect(report.versions.map(g => g.name)).toEqual(['Summer · Check versions', 'Solo · Acoustic']);
  });

  it('handles version suffixes without stripping ordinary subtitles', () => {
    const recordings = ['晴天', '晴天现场版', '晴天-重制版', '晴天【翻唱】'].map((title, i) => song(String(i), { title }));
    const result = scanPlaylist([...recordings, song('extra', { title: '晴天（第一章）' })], {});
    expect(result.versions).toEqual([{ name: '晴天 · 现场 / 重制 / 翻唱', songs: recordings }]);
    expect(result.cleaned).toHaveLength(5);
  });

  it('uses known last plays or addition times in seconds and milliseconds, never missing dates', () => {
    const now = new Date(2026, 11, 31, 12);
    const cutoff = new Date(2026, 10, 1, 12).getTime();
    const old = song('1', { hash: 'X' });
    const favorite = song('2', { addedAt: cutoff });
    const cloud = song('3', { addedAt: cutoff / 1000 });
    const recent = song('4', { addedAt: cutoff - 5000 });
    const history = { x: { lastPlayedAt: cutoff }, '4': { lastPlayedAt: cutoff + 1 } };
    const stats = { '5': { lastPlayedAt: cutoff + 100 } };
    const tracks = [old, favorite, cloud, recent, song('5', { addedAt: cutoff - 1000 }), song('6')];
    expect(scanPlaylist(tracks, history, 60, 'zh-CN', now, stats).idle).toEqual([old, favorite, cloud]);
  });
});

describe('Kugou playlist categories', () => {
  const requested = '华语流行、K-Pop、摇滚';
  const mixed = metadata({
    genres: ['流行', '摇滚', '粤语流行', '流行摇滚 Pop Rock', '华语流行'],
    year: 1993, language: '粤语', moods: ['鼓舞励志'], scenes: ['在路上'],
  });

  it('matches bilingual tags to requested parent genres while preserving user spelling', async () => {
    const tracks = [song('1'), song('2'), song('3'), song('4')];
    const tags = new Map([
      [tracks[0], metadata({ genres: ['流行', '粤语流行', '华语流行'] })],
      [tracks[1], metadata({ genres: ['流行', '韩语流行 Kpop'] })],
      [tracks[2], metadata({ genres: ['流行摇滚 Pop Rock'] })],
      [tracks[3], metadata({ genres: ['国语流行 Mandopop'] })],
    ]);
    const ask = vi.fn();
    expect(await classifyPlaylist(tracks, 'genre', '華語流行, K‑Pop, 搖滾', ask, 'zh-TW', tags)).toEqual([
      { name: '華語流行', songs: [tracks[0], tracks[3]] },
      { name: 'K‑Pop', songs: [tracks[1]] },
      { name: '搖滾', songs: [tracks[2]] },
    ]);
    expect(ask).not.toHaveBeenCalled();
    expect(directCategory('genre', 'Rock, K-Pop', mixed)).toBe('Rock');
    const koreanPop = metadata({ genres: ['嘻哈', '流行', '韩国流行', '舞曲流行', '流行说唱 Pop Rap'] });
    expect(directCategory('genre', requested, koreanPop)).toBe('K-Pop');
    expect(directCategory('genre', '华语流行、Kpop、摇滚', koreanPop)).toBe('Kpop');
    expect(directCategory('genre', '', metadata({ genres: ['爵士'] }))).toBe('爵士');
  });

  it('resolves a single hierarchy locally and keeps competing families as separate choices', async () => {
    const oneBranch = metadata({ genres: ['流行', '华语流行', '粤语流行'] });
    const siblings = metadata({ genres: ['国语流行', '华语流行', '粤语流行'] });
    expect(directCategory('genre', '', oneBranch)).toBe('粤语流行');
    expect(directCategory('genre', '', siblings)).toBe('华语流行');
    expect(directCategory('genre', 'C-Pop', oneBranch)).toBe('C-Pop');
    expect(needsClassification('genre', '华语流行、粤语流行', oneBranch)).toBe(true);
    expect(needsClassification('genre', '', metadata({ genres: ['流行', '韩语流行', '华语流行'] }))).toBe(true);
    const track = song('1');
    const result = await classifyPlaylist([track], 'genre', '', async (_, input) => {
      expect(input).toMatchObject({ tracks: [{ tags: { genres: mixed.genres }, candidates: ['华语流行', '摇滚'] }] });
      return { groups: [{ name: '摇滚', indices: [0] }] };
    }, 'zh-CN', new Map([[track, mixed]]));
    expect(result).toEqual([{ name: '摇滚', songs: [track] }]);
  });

  it('does not expose tags of directly classified songs even as initial group names', async () => {
    const direct = song('1');
    const pending = song('2');
    const tags = new Map([[direct, mixed], [pending, metadata({ language: '国语/英语' })]]);
    const result = await classifyPlaylist([direct, pending], 'language', '', async (_, input) => {
      expect(input).toMatchObject({ priorGroups: [], tracks: [{ index: 0, tags: { language: '国语 / 英语' } }] });
      expect(JSON.stringify(input)).not.toMatch(/粤语|1993|moods|genres|scenes/);
      return { groups: [{ name: '法语', indices: [0] }] };
    }, 'zh-CN', tags);
    expect(result).toEqual([{ name: '粤语', songs: [direct] }, { name: '待确认', songs: [pending] }]);
  });

  it('keeps definite out-of-scope tags for review without AI or inferring genre from language', async () => {
    const tracks = [song('1'), song('2')];
    const tags = new Map([
      [tracks[0], metadata({ genres: ['古典'], language: '韩语' })],
      [tracks[1], metadata({ genres: ['流行'], language: '国语' })],
    ]);
    const ask = vi.fn();
    for (const tag of tags.values()) {
      expect(directCategory('genre', requested, tag)).toBeUndefined();
      expect(needsClassification('genre', requested, tag)).toBe(false);
    }
    expect(await classifyPlaylist(tracks, 'genre', requested, ask, 'en', tags))
      .toEqual([{ name: 'Needs review', songs: tracks }]);
    expect(ask).not.toHaveBeenCalled();
  });

  it('sends only missing and conflicting tracks with relevant evidence, and enforces per-track choices', async () => {
    const tracks = [song('mixed'), song('direct'), song('missing'), song('contradiction'), song('ambiguous')];
    const tags = new Map([
      [tracks[0], mixed], [tracks[1], metadata({ genres: ['摇滚'] })],
      [tracks[2], metadata({ language: '韩语', year: 2007 })], [tracks[3], mixed], [tracks[4], mixed],
    ]);
    expect(directCategory('genre', requested, mixed)).toBeUndefined();
    expect(needsClassification('genre', requested, mixed)).toBe(true);
    expect(needsClassification('genre', requested, tags.get(tracks[1]))).toBe(false);
    expect(needsClassification('genre', requested, tags.get(tracks[2]))).toBe(true);
    const result = await classifyPlaylist(tracks, 'genre', requested, async (_, input) => {
      const { tracks: pending } = input as { tracks: unknown[] };
      expect(pending).toHaveLength(4);
      expect(pending[0]).toMatchObject({
        index: 0, title: 'mixed', tags: { genres: mixed.genres }, candidates: ['摇滚', '华语流行'],
      });
      expect(pending[1]).toEqual({ index: 1, title: 'missing', album: '日出', artist: '南枝' });
      expect(JSON.stringify(input)).not.toMatch(/direct|1993|2007|language|moods|scenes/);
      return { groups: [
        { name: '摇滚', indices: [1, 0, 3] }, { name: 'K-Pop', indices: [2] },
        { name: '华语流行', indices: [3] },
      ] };
    }, 'zh-CN', tags);
    expect(result).toEqual([
      { name: '摇滚', songs: tracks.slice(0, 3) }, { name: '待确认', songs: tracks.slice(3) },
    ]);
  });

  it('keeps missing, ambiguous and unrelated tracks in source order when AI is disabled', async () => {
    const tracks = [song('1'), song('2'), song('3'), song('4')];
    const tags = new Map([
      [tracks[1], metadata({ genres: ['Kpop'] })], [tracks[2], mixed], [tracks[3], metadata({ genres: ['Jazz'] })],
    ]);
    const ask = vi.fn();
    const result = await classifyPlaylist(tracks, 'genre', requested, ask, 'zh-CN', tags, false);
    expect(result).toEqual([
      { name: 'K-Pop', songs: [tracks[1]] }, { name: '待确认', songs: [tracks[0], tracks[2], tracks[3]] },
    ]);
    expect(ask).not.toHaveBeenCalled();
  });

  it('uses the requested dimension for direct matches, skipping empty and placeholder tags', async () => {
    const track = song('1');
    const ask = vi.fn();
    const cases = { decade: '1990s', language: '粤语', mood: '鼓舞励志', scene: '在路上' };
    for (const [key, name] of Object.entries(cases)) {
      const by = key as OrganizeBy;
      expect(directCategory(by, '', mixed)).toBe(name);
      expect(needsClassification(by, '', mixed)).toBe(false);
      expect(await classifyPlaylist([track], by, '', ask, 'zh-CN', new Map([[track, mixed]])))
        .toEqual([{ name, songs: [track] }]);
      expect(needsClassification(by, '', metadata())).toBe(true);
    }
    expect(ask).not.toHaveBeenCalled();
    expect(needsClassification('custom', '歌手', mixed)).toBe(true);
    expect(needsClassification('language', '', metadata({ language: '未知' }))).toBe(true);
    expect(needsClassification('decade', '', metadata({ year: 0 }))).toBe(true);
    expect(directCategory('mood', '', metadata({ moods: ['轻松', ' 轻松 ', ''] }))).toBe('轻松');
  });

  it('bounds requests by unresolved tracks and interleaves repeated direct matches across batches', async () => {
    const direct = song('local-match');
    const tracks = Array.from({ length: ORGANIZE_BATCH_SIZE + 1 }, (_, i) => [song(String(i)), direct]).flat();
    const tags = new Map<Song, TrackTags>([[direct, mixed]]);
    for (const s of tracks) if (s !== direct) tags.set(s, { ...mixed, scenes: ['在路上', '运动'] });
    const seen: number[] = [];
    const result = await classifyPlaylist(tracks, 'scene', '', async (_, input, batch, total) => {
      expect(total).toBe(2);
      const { tracks: pending } = input as { tracks: { index: number }[] };
      seen.push(pending.length);
      expect(pending[0]).toMatchObject({ index: 0, tags: { scenes: ['在路上', '运动'] } });
      expect(JSON.stringify(input)).not.toMatch(/local-match|genres|moods|language|year/);
      expect(batch).toBe(seen.length);
      return { groups: [{ name: '在路上', indices: pending.map(t => t.index).reverse() }] };
    }, 'zh-CN', tags);
    expect(seen).toEqual([ORGANIZE_BATCH_SIZE, 1]);
    expect(result).toEqual([{ name: '在路上', songs: tracks }]);
  });
});

describe('AI playlist categories', () => {
  it('sends only public metadata and maps anonymous indices back to the same objects in source order', async () => {
    const local = song('private-id', {
      title: '南风', album: 'private-folder', localFilePath: '/private-recording', coverUrl: 'https://private-cover',
      hash: 'private-hash', resolvedHeaders: { Authorization: 'private-token' }, addedAt: 123456789,
    });
    const cloud = song('2', { title: '海', resolvedUrl: 'https://private-stream', cloudFileId: 'private-cloud' });
    const third = song('3', { title: 'file:///private-track' });
    const result = await classifyPlaylist([local, cloud, third], 'mood', '', async (_, input) => {
      expect(JSON.stringify(input)).not.toMatch(/private|123456789|coverUrl|resolved|hash/);
      expect(input).toMatchObject({ tracks: [{ index: 0, title: '南风' }, { index: 1, title: '海', album: '日出' }, { index: 2, title: '' }] });
      return { groups: [{ name: '暮色', indices: [1, 0, -1, 1, 99, '2', 0.2, { id: 'invented' }] }] };
    });
    expect(result).toEqual([{ name: '暮色', songs: [local, cloud] }, { name: '待确认', songs: [third] }]);
    expect(result[0].songs[0]).toBe(local);
  });

  it('restricts genre assignments to user labels and keeps uncertain or conflicting tracks for review', async () => {
    const tracks = Array.from({ length: 7 }, (_, i) => song('曲目' + i));
    const requested = '华语流行、K-Pop，摇滚';
    const result = await classifyPlaylist(tracks, 'genre', requested, async (task, input) => {
      expect(task).toContain('genre');
      expect(input).toMatchObject({ by: 'genre', instruction: requested, allowedGenres: ['华语流行', 'K-Pop', '摇滚'] });
      return { groups: [
        { name: '华语流行', indices: [0, 3, 4] },
        { name: 'Kpop', indices: [1] },
        { name: '摇滚', indices: [2, 3] },
        { name: '另类', indices: [5] },
      ], unclassified: [4] };
    });
    expect(result).toEqual([
      { name: '华语流行', songs: [tracks[0]] },
      { name: 'K-Pop', songs: [tracks[1]] },
      { name: '摇滚', songs: [tracks[2]] },
      { name: '待确认', songs: tracks.slice(3) },
    ]);
  });

  it('supports inferred genre labels when no list is specified', async () => {
    const result = await classifyPlaylist([song('1'), song('2')], 'genre', '', async (_, input) => {
      expect(input).not.toHaveProperty('allowedGenres');
      return { groups: [{ name: 'Synthpop', indices: [1] }] };
    }, 'en');
    expect(result.map(g => g.name)).toEqual(['Synthpop', 'Needs review']);
  });

  it.each<OrganizeBy>(['decade', 'language', 'scene', 'custom'])('uses bounded %s batches and carries prior labels across them', async by => {
    const size = ORGANIZE_BATCH_SIZE;
    const songs = Array.from({ length: size + 1 }, (_, i) => song(String(i)));
    const seen: number[] = [];
    const groups = await classifyPlaylist(songs, by, '旅途', async (_, input, batch, total) => {
      seen.push(batch);
      expect(total).toBe(2);
      const count = batch === 1 ? size : 1;
      expect(input).toMatchObject({ by, priorGroups: batch === 1 ? [] : ['Waves'] });
      if (by === 'custom') expect(input).toMatchObject({ instruction: '旅途' });
      expect((input as { tracks: unknown[] }).tracks).toHaveLength(count);
      return { groups: [{ name: batch === 1 ? 'Waves' : ' waves ', indices: Array.from({ length: count }, (_, i) => i) }] };
    });
    expect(seen).toEqual([1, 2]);
    expect(groups).toEqual([{ name: 'Waves', songs }]);
  });

  it('does not request empty input, and rejects invalid structure and fabricated indices', async () => {
    const ask = vi.fn().mockResolvedValue({ groups: 'unexpected' });
    expect(await classifyPlaylist([], 'language', '', ask)).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
    await expect(classifyPlaylist([song('1')], 'scene', '', ask)).rejects.toThrow('format');
    ask.mockResolvedValue({ groups: [{ name: 'fake', indices: [9] }] });
    await expect(classifyPlaylist([song('1')], 'scene', '', ask)).rejects.toThrow('format');
    ask.mockResolvedValue({ groups: [] });
    expect((await classifyPlaylist([song('1')], 'scene', '', ask, 'zh-TW'))[0].name).toBe('待確認');
  });

  it('holds a stable snapshot during batch requests and stops on a failed batch', async () => {
    const initial = Array.from({ length: 2 * ORGANIZE_BATCH_SIZE + 1 }, (_, i) => song(String(i)));
    const input = [...initial];
    const result = await classifyPlaylist(input, 'genre', '', async () => {
      input.reverse();
      return { groups: [] };
    });
    expect(result[0].songs).toEqual(initial);
    const ask = vi.fn().mockResolvedValueOnce({ groups: [] }).mockRejectedValue(new Error('cancelled'));
    await expect(classifyPlaylist(initial, 'custom', '按风格', ask)).rejects.toThrow('cancelled');
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
