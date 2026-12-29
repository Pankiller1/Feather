import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesktopDownloadStore } from '@/desktop/desktopDownloadStore';
import { echoSystem, type AudioDownloadProgressEvent, type DownloadAudioFileResult } from '@/native/echoSystem';
import { __setMeluneRuntimeForTest } from '@/platform/runtime';
import * as streams from '@/services/playback/urlResolver';
import { activateMusicScope, scopedKey } from '@/services/providers/context';
import { claimLegacyMusicData } from '@/services/providers/storage';
import type { Song } from '@/types/music';

const song: Song = {
  id: 'track', hash: 'hash', title: 'Song', artist: 'Artist',
  album: 'Album', duration: 180, coverUrl: '',
};
const key = 'desktop.downloads.v1';
const saved = new Map<string, unknown>();
let onProgress: (event: AudioDownloadProgressEvent) => void;

beforeEach(async () => {
  saved.clear();
  setActivePinia(createPinia());
  __setMeluneRuntimeForTest('tauri');
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (k, fallback) => saved.get(k) ?? fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (k, v) => { saved.set(k, JSON.parse(JSON.stringify(v))); });
  vi.spyOn(echoSystem, 'onAudioDownloadProgress').mockImplementation(async cb => {
    onProgress = cb;
    return () => {};
  });
  vi.spyOn(echoSystem, 'cancelAudioDownload').mockResolvedValue({ cancelled: true });
  vi.spyOn(streams, 'resolvePlayableStream').mockResolvedValue({
    url: 'https://example.invalid/test', quality: '320', sourceTag: 'test', isUnblocked: false,
  });
  activateMusicScope('kugou', 'a');
  await claimLegacyMusicData('a');
});

afterEach(() => {
  activateMusicScope('kugou', '');
  __setMeluneRuntimeForTest(null);
  vi.restoreAllMocks();
});

describe('Desktop download session', () => {
  it('migrates the old history only for its original KuGou account', async () => {
    saved.set(key, { downloadDir: '/Music', preferredQuality: '320', history: [{ id: 'legacy', song, status: 'done' }] });
    const dl = useDesktopDownloadStore();
    await dl.ensureInitialized();
    expect(dl.isSongAlreadyDownloaded(song)).toBe(true);
    expect(dl.preferredQuality).toBe('320');
    expect(saved.has(scopedKey(key))).toBe(true);
    await dl.suspendPlatformDownloads();
    activateMusicScope('netease', 'a');
    expect(dl.tasks).toHaveLength(0);
    await dl.ensureInitialized();
    expect(dl.completedTasks).toEqual([]);
    expect(await dl.enqueueSongs([song], { startPaused: true })).toBe(0);
    activateMusicScope('kugou', 'b');
    await dl.ensureInitialized();
    expect(dl.isSongAlreadyDownloaded(song)).toBe(false);
    expect(await dl.enqueueSongs([song], { startPaused: true })).toBe(1);
    await dl.suspendPlatformDownloads();
    activateMusicScope('kugou', 'a');
    await dl.ensureInitialized();
    expect(dl.pausedCount).toBe(0);
    expect(dl.completedTasks[0].id).toBe('legacy');
    expect(dl.downloadDir).toBe('/Music');
  });

  it('suspends the whole queue, waits for manual resume, and ignores stale native progress and completion', async () => {
    const dl = useDesktopDownloadStore();
    await dl.ensureInitialized();
    dl.setWriteLrc(false);
    dl.setEmbedTags(false);
    dl.setMaxConcurrency(1);
    let finish!: (value: DownloadAudioFileResult) => void;
    const native = vi.spyOn(echoSystem, 'downloadAudioFile')
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockImplementation(() => new Promise(() => {}));
    const songs = Array.from({ length: 205 }, (_, i) => ({ ...song, hash: String(i) }));
    expect(await dl.enqueueSongs(songs)).toBe(205);
    await vi.waitFor(() => expect(native).toHaveBeenCalledTimes(1));
    const oldId = native.mock.calls[0][0].taskId;
    const id = dl.tasks[0].id;
    await dl.suspendPlatformDownloads();
    expect(echoSystem.cancelAudioDownload).toHaveBeenCalledWith(oldId);
    activateMusicScope('netease', '');
    await dl.ensureInitialized();
    expect(dl.tasks).toHaveLength(0);
    activateMusicScope('kugou', 'a');
    await dl.ensureInitialized();
    expect(dl.pausedCount).toBe(205);
    expect(dl.activeCount).toBe(0);
    expect(native).toHaveBeenCalledTimes(1);
    dl.resumeTask(id);
    await vi.waitFor(() => expect(native).toHaveBeenCalledTimes(2));
    const newId = native.mock.calls[1][0].taskId;
    expect(newId).not.toBe(oldId);
    const progress = { receivedBytes: 25, totalBytes: 100, speedBytesPerSec: 10, stage: 'downloading' } as const;
    onProgress({ ...progress, taskId: oldId });
    finish({ savedPath: '/old', contentUri: '', bytesWritten: 100, skipped: false, tagged: false, lrcWritten: false });
    await Promise.resolve();
    expect(dl.tasks[0].receivedBytes).toBe(0);
    expect(dl.tasks[0].status).toBe('downloading');
    onProgress({ ...progress, taskId: newId });
    expect(dl.tasks[0].receivedBytes).toBe(25);
  });

  it('retains paused tasks in memory when saving fails', async () => {
    const dl = useDesktopDownloadStore();
    await dl.enqueueSongs([song], { startPaused: true });
    vi.mocked(echoSystem.kvSetJson).mockRejectedValue(new Error('disk full'));
    await expect(dl.suspendPlatformDownloads()).rejects.toThrow('disk full');
    expect(dl.pausedCount).toBe(1);
  });
});
