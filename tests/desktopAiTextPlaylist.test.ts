import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types/music';
import {
  localTextMatches, lookupTextMatches, parseTextPlaylist, selectedTextSongs, textTrackLimit,
} from '@/desktop/ai/textPlaylist';

const title = '南风';
const artist = '南枝';
const first = { title, artist };
const second = { title: '长街', artist };
const song: Song = {
  id: '1', hash: 'hash1', title, artist, album: '小城', duration: 201, coverUrl: '',
};
const other: Song = { ...song, id: '2', hash: 'hash2', title: second.title };
const live: Song = { ...song, id: '3', hash: 'hash3', title: title + ' (Live)' };
const different: Song = { ...song, id: '4', hash: 'hash4', artist: '另一个人' };
const active = () => true;
const progress = () => {};
afterEach(() => vi.useRealTimers());

describe('Import pasted playlists', () => {
  it('extracts only quoted metadata from the pasted text in order and discards model-supplied song details', () => {
    const raw = { name: '  小城  ', tracks: [
      null, { title: '编造', artist }, { title, artist: '虚构歌手' }, { title: 'https://private.test' },
      { ...second, resolvedUrl: 'file:///wrong.mp3', id: 'malicious' }, { ...first, hash: 'wrong' },
      { title: '《南风》', artist }, { title: '南风 (Live)' }, { title: '' },
    ] };
    const parsed = parseTextPlaylist(raw, 'https://private.test\n南枝的歌单\n00:42 长街\n07:00 《南风》\n加演 南风（Live）');
    expect(parsed).toEqual({ name: '小城', tracks: [second, first, { title: '南风 (Live)', artist: '' }] });
    expect(() => parseTextPlaylist({ tracks: null }, '')).toThrow('format');
    expect(parseTextPlaylist({ tracks: [] }, '').tracks).toEqual([]);
  });

  it('bounds the number of catalog lookups and rejects overlong metadata', () => {
    const tracks = Array.from({ length: 120 }, (_, i) => ({ title: 'Track' + i }));
    tracks.unshift({ title: 'x'.repeat(121) });
    const parsed = parseTextPlaylist({ tracks }, tracks.map(t => t.title).join('\n'));
    expect(parsed.tracks).toHaveLength(textTrackLimit);
    expect(parsed.tracks[0].title).toBe('Track0');
  });

  it('prefers the requested version and local files while keeping distinct versions available', () => {
    const local = { ...song, id: 'local:11', hash: '', localFilePath: 'file:///a.flac' };
    const rows = localTextMatches([second, first, { title: '南风（Live）', artist }], [song, other, live, local, song], 'kugou');
    expect(rows[1].options).toEqual([local, song, live]);
    expect(selectedTextSongs(rows)).toEqual([other, local, live]);
    rows[2].choice = rows[2].options.indexOf(local);
    expect(selectedTextSongs(rows)).toEqual([other, local]);
    rows[1].checked = rows[2].checked = false;
    expect(selectedTextSongs(rows)).toEqual([other]);
  });

  it('does not preselect an ambiguous artist, a different version, unavailable songs or another service', () => {
    const rows = localTextMatches([{ title, artist: '' }, { title: title + ' (Remix)', artist }, second],
      [song, different, live, { ...other, platform: 'netease' }, { ...other, isGray: true }, { ...other, privilege: 5 }], 'kugou');
    expect(rows[0].options).toHaveLength(3);
    expect(rows[2].options).toHaveLength(0);
    expect(selectedTextSongs(rows)).toEqual([]);
    expect(localTextMatches([first], [different], 'kugou')[0].checked).toBe(false);
    const netease: Song = { ...song, hash: '', platform: 'netease' };
    expect(selectedTextSongs(localTextMatches([first], [song, netease], 'netease'))).toEqual([netease]);
  });

  it('queries only catalog metadata and keeps working after one lookup fails', async () => {
    vi.useFakeTimers();
    const rows = localTextMatches([first, second], [], 'kugou');
    const searchSongs = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ songs: [different, other, { ...song, platform: 'netease' }] });
    const pending = lookupTextMatches(rows, 'kugou', { searchSongs }, active, progress);
    await vi.advanceTimersByTimeAsync(180);
    expect(searchSongs).toHaveBeenCalledExactlyOnceWith('南风 南枝', 1, 10);
    await vi.advanceTimersByTimeAsync(100);
    await pending;
    expect(rows[0].failed).toBe(true);
    expect(rows[1].options).toEqual([other, different]);
    expect(selectedTextSongs(rows)).toEqual([other]);
  });

  it('ignores late results and stops further calls on cancellation or account change', async () => {
    vi.useFakeTimers();
    const rows = localTextMatches([first, second], [], 'kugou');
    const searchSongs = vi.fn().mockResolvedValue({ songs: [song] });
    let current = true;
    const pending = lookupTextMatches(rows, 'kugou', { searchSongs }, () => current, progress);
    current = false;
    await vi.runAllTimersAsync();
    await pending;
    expect(searchSongs).toHaveBeenCalledOnce();
    expect(rows[0].options).toEqual([]);
    expect(selectedTextSongs(rows)).toEqual([]);
  });

  it('asks for confirmation after a correction and never treats the new keyword as a selected recording', async () => {
    const rows = localTextMatches([first], [], 'kugou');
    const searchSongs = vi.fn().mockResolvedValue({ songs: [other] });
    await lookupTextMatches(rows, 'kugou', { searchSongs }, active, progress, '改为长街');
    expect(searchSongs).toHaveBeenCalledExactlyOnceWith('改为长街', 1, 10);
    expect(rows[0].options).toEqual([other]);
    expect(selectedTextSongs(rows)).toEqual([]);
  });

  it('retains a selected local recording if a corrected lookup returns no candidates', async () => {
    const rows = localTextMatches([first], [song], 'kugou');
    const searchSongs = vi.fn().mockResolvedValue({ songs: [] });
    await lookupTextMatches(rows, 'kugou', { searchSongs }, active, progress, '不存在的版本');
    expect(rows[0].failed).toBe(true);
    expect(selectedTextSongs(rows)).toEqual([song]);
  });
});
