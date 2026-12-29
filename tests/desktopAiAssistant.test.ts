import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaults } from '@/desktop/ai/client';
import { useIntelligence } from '@/desktop/ai/service';
import { useDesktopMixesStore } from '@/desktop/desktopMixesStore';
import * as http from '@/native/echoHttp';
import { echoSystem } from '@/native/echoSystem';
import { activateMusicScope, scopedKey } from '@/services/providers/context';
import { useStatsStore } from '@/stores/stats';
import { durableReference } from '@/utils/listeningHistory';
import type { Song } from '@/types/music';

const config = { ...defaults, enabled: true };
const token = 'demo-credential';
const song: Song = {
  id: '123', platform: 'netease', hash: '', title: '半山', artist: '越溪',
  album: '测试专辑', duration: 234, coverUrl: 'data:image/png;base64,private-cover',
  resolvedUrl: 'https://example.test/audio?token=temporary', resolvedHeaders: { Authorization: 'temporary' },
};
const source = { name: '原始歌单', playlistId: 'source-1', songs: [song] };
const groups = [
  { name: '  晴天  ', songs: [song] },
  { name: '夜色', songs: [{ ...song, id: '456', title: '路灯' }, song] },
];

function response(data: object): http.NativeHttpResponse {
  return {
    status: 200, headers: {}, bodyEncoding: 'utf8', setCookies: [], url: '',
    body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(data) } }] }),
  };
}

function deferred<T>() {
  let resolve!: (result: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const disk = new Map<string, unknown>();
let pinia: Pinia;
beforeEach(() => {
  activateMusicScope('kugou', '');
  pinia = createPinia();
  setActivePinia(pinia);
  disk.clear();
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(key: string, fallback: T) =>
    disk.has(key) ? structuredClone(disk.get(key)) as T : fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => {
    disk.set(key, JSON.parse(JSON.stringify(value)));
  });
  vi.spyOn(http, 'nativeHttpCancel').mockResolvedValue(undefined);
  vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response({ picks: [0] }));
});
afterEach(() => {
  disposePinia(pinia);
  activateMusicScope('kugou', '');
  vi.restoreAllMocks();
});

async function enabledAssistant() {
  const ai = useIntelligence();
  await vi.waitFor(() => expect(ai.ready).toBe(true), { interval: 1 });
  await ai.save(config, token);
  return ai;
}

describe('Interactive listening and organization', () => {
  it('respects both the master switch and the individual feature switches', async () => {
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true), { interval: 1 });
    ai.openAssistant('listen');
    expect(ai.assistant).toBeUndefined();
    await expect(ai.ask('listen', 'zh-CN', 'task', {})).rejects.toThrow('unavailable');
    await ai.save({ ...config, organizer: false }, token);
    ai.openAssistant('organizer', '', source);
    expect(ai.assistant).toBeUndefined();
    await expect(ai.ask('organizer', 'zh-CN', 'task', {})).rejects.toThrow('unavailable');
    ai.openAssistant('listen', '雨天');
    expect(ai.assistant?.feature).toBe('listen');
    expect(http.nativeHttpRequest).not.toHaveBeenCalled();
  });

  it('keeps prompts, personal text and replies out of storage, with one Go session per conversation', async () => {
    const ai = await enabledAssistant();
    ai.openAssistant('listen', 'private-request');
    expect(await ai.ask('listen', 'zh-CN', 'task', { request: 'private-request' })).toEqual({ picks: [0] });
    await ai.ask('listen', 'zh-CN', 'task', { request: 'follow-up' });
    ai.openAssistant('organizer', '', source);
    expect(ai.assistant?.source).toEqual(source);
    await ai.ask('organizer', 'zh-CN', 'task', { text: 'private-message' });
    ai.closeAssistant();
    expect(ai.assistant).toBeUndefined();
    expect(ai.cacheSize).toBe(0);
    const calls = vi.mocked(http.nativeHttpRequest).mock.calls.map(([request]) => request);
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map(c => c.requestId)).size).toBe(3);
    const sessions = calls.map(c => c.headers?.['x-opencode-session']);
    expect(sessions[0]).toBeTruthy();
    expect(sessions[1]).toBe(sessions[0]);
    expect(sessions[2]).not.toBe(sessions[0]);
    for (const request of calls) {
      expect(request.headers?.Authorization).toBe('Bearer ' + token);
      expect(request.body).not.toMatch(/demo-credential|temporary|private-cover/);
    }
    // The browser uses memory-only credentials. Desktop uses a separate encrypted KV store.
    expect(JSON.stringify([ai.$state, [...disk]])).not.toMatch(/private-|follow-up|picks|demo-credential|temporary/);
    expect(echoSystem.kvSetJson).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate submissions and keeps a newer request busy when an older response arrives', async () => {
    const ai = await enabledAssistant();
    const first = deferred<http.NativeHttpResponse>();
    const second = deferred<http.NativeHttpResponse>();
    const requests = vi.mocked(http.nativeHttpRequest).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    ai.openAssistant('listen', 'old');
    const pending = ai.ask('listen', 'en', '', {});
    await expect(ai.ask('listen', 'en', '', {})).rejects.toThrow('unavailable');
    expect(requests).toHaveBeenCalledTimes(1);
    ai.openAssistant('listen', 'new');
    expect(http.nativeHttpCancel).toHaveBeenCalledWith(requests.mock.calls[0][0].requestId);
    expect(ai.busy.listen).toBe(false);
    const replacement = ai.ask('listen', 'en', '', {});
    expect(requests.mock.calls[0][0].headers?.['x-opencode-session'])
      .not.toBe(requests.mock.calls[1][0].headers?.['x-opencode-session']);
    first.resolve(response({ name: 'old' }));
    await expect(pending).rejects.toThrow('cancelled');
    expect(ai.busy.listen).toBe(true);
    expect(ai.assistant?.prompt).toBe('new');
    second.resolve(response({ name: 'new' }));
    await expect(replacement).resolves.toEqual({ name: 'new' });
    expect(ai.busy.listen).toBe(false);
  });

  it('distinguishes transport cancellation from a genuine connection failure', async () => {
    const ai = await enabledAssistant();
    const pending = deferred<http.NativeHttpResponse>();
    vi.mocked(http.nativeHttpRequest).mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error('offline'));
    ai.openAssistant('organizer', '', source);
    const answer = ai.ask('organizer', 'en', '', {});
    ai.cancelTool('organizer');
    pending.reject(new Error('request aborted'));
    await expect(answer).rejects.toThrow('cancelled');
    expect(ai.assistant?.source).toEqual(source);
    await expect(ai.ask('organizer', 'en', '', {})).rejects.toThrow('network');
    expect(ai.busy.organizer).toBe(false);
    await expect(ai.ask('organizer', 'en', '', {})).resolves.toEqual({ picks: [0] });
  });

  it('drops stale responses when switching tools even if native cancellation fails', async () => {
    const ai = await enabledAssistant();
    const pending = deferred<http.NativeHttpResponse>();
    vi.mocked(http.nativeHttpRequest).mockReturnValueOnce(pending.promise);
    vi.mocked(http.nativeHttpCancel).mockRejectedValueOnce(new Error('already finished'));
    ai.openAssistant('organizer', '', source);
    const answer = ai.ask('organizer', 'en', '', {});
    ai.openAssistant('listen', 'rain');
    pending.resolve(response({ groups: [] }));
    await expect(answer).rejects.toThrow('cancelled');
    expect(ai.assistant).toEqual({ feature: 'listen', prompt: 'rain' });
    expect(ai.busy.organizer).toBe(false);
    await expect(ai.ask('listen', 'en', '', {})).resolves.toEqual({ picks: [0] });
  });

  it.each(['config', 'archive', 'platform', 'renewal', 'clear', 'close'])(
    'closes a preview and cancels the pending request on %s', async change => {
      const ai = await enabledAssistant();
      const pending = deferred<http.NativeHttpResponse>();
      const requests = vi.mocked(http.nativeHttpRequest).mockReturnValueOnce(pending.promise);
      ai.openAssistant('organizer', '', source);
      const answer = ai.ask('organizer', 'en', '', { text: 'sensitive' });
      const id = requests.mock.calls[0][0].requestId;
      expect(id).toBeTruthy();
      switch (change) {
        case 'config': await ai.save({ ...config, base: 'https://new.test/v1' }, ''); break;
        case 'archive': useStatsStore().archiveScope = '.other-user'; break;
        case 'platform':
          activateMusicScope('netease', 'alice');
          activateMusicScope('kugou', '');
          break;
        case 'renewal': activateMusicScope('kugou', '', true); break;
        case 'clear': await ai.clear(); break;
        case 'close': ai.closeAssistant(); break;
      }
      expect(http.nativeHttpCancel).toHaveBeenCalledTimes(1);
      expect(http.nativeHttpCancel).toHaveBeenCalledWith(id);
      expect(ai.assistant).toBeUndefined();
      expect(ai.busy.organizer).toBeFalsy();
      pending.resolve(response({ name: 'wrong account or endpoint' }));
      await expect(answer).rejects.toThrow('cancelled');
      if (change === 'config') {
        await ai.ask('organizer', 'en', '', {});
        expect(requests.mock.calls[1][0].headers?.Authorization).toBeUndefined();
      }
    },
  );
});

describe('Grouped playlist saves', () => {
  it('validates every group before starting a write', async () => {
    const mixes = useDesktopMixesStore();
    await expect(mixes.savePlaylists([])).rejects.toThrow('Empty playlist');
    await expect(mixes.savePlaylists([groups[0], { name: 'Empty', songs: [] }])).rejects.toThrow('Empty playlist');
    await expect(mixes.savePlaylists([groups[0], { name: '   ', songs: [song] }])).rejects.toThrow('Missing playlist name');
    expect(mixes.items).toEqual([]);
    expect(echoSystem.kvSetJson).not.toHaveBeenCalled();
  });

  it('writes once, retaining group and track order, platform identity and local file references only', async () => {
    activateMusicScope('netease', 'alice');
    const mixes = useDesktopMixesStore();
    const ids = await mixes.savePlaylists(groups);
    expect(new Set(ids).size).toBe(2);
    expect(mixes.items.map(m => m.id)).toEqual(ids);
    expect(mixes.items.map(m => m.name)).toEqual(['晴天', '夜色']);
    expect(echoSystem.kvSetJson).toHaveBeenCalledTimes(1);
    const stored = disk.get(scopedKey('desktop.mixes.v1'));
    expect(stored).toMatchObject([
      { kind: 'saved', songs: [{ platform: 'netease', id: song.id }] },
      { kind: 'saved', songs: [{ platform: 'netease', id: '456' }, { platform: 'netease', id: song.id }] },
    ]);
    expect(JSON.stringify(stored)).not.toMatch(/resolvedUrl|resolvedHeaders|temporary|private-cover/);
    expect(durableReference(song)).toMatchObject({ platform: 'netease', id: song.id, coverUrl: '' });
    const local = { ...song, platform: undefined, resolvedUrl: 'file:///music/sample.flac' };
    expect(durableReference(local)).toMatchObject({ resolvedUrl: local.resolvedUrl, localFilePath: local.resolvedUrl });
    expect(durableReference(local)).not.toHaveProperty('resolvedHeaders');
  });

  it('rolls back an entire failed batch without poisoning subsequent writes or mutating existing playlists', async () => {
    const mixes = useDesktopMixesStore();
    const earlier = await mixes.savePlaylist('Keep', [song]);
    const before = structuredClone([...disk]);
    const write = deferred<void>();
    vi.mocked(echoSystem.kvSetJson).mockReturnValueOnce(write.promise);
    const pending = mixes.savePlaylists(groups);
    await vi.waitFor(() => expect(echoSystem.kvSetJson).toHaveBeenCalledTimes(2), { interval: 1 });
    expect(mixes.items.map(m => m.id)).toEqual([earlier]);
    write.reject(new Error('disk full'));
    await expect(pending).rejects.toThrow('disk full');
    expect([...disk]).toEqual(before);
    expect(mixes.items.map(m => m.id)).toEqual([earlier]);
    const retry = await mixes.savePlaylists(groups);
    expect(mixes.items.map(m => m.id)).toEqual([...retry, earlier]);
  });

  it('rejects a queued batch on account switch and keeps the new account empty', async () => {
    activateMusicScope('netease', 'alice');
    const mixes = useDesktopMixesStore();
    const pending = mixes.savePlaylists(groups);
    activateMusicScope('netease', 'bob');
    await expect(pending).rejects.toThrow('Account changed');
    await vi.waitFor(() => expect(mixes.loaded).toBe(true), { interval: 1 });
    expect(echoSystem.kvSetJson).not.toHaveBeenCalled();
    expect(mixes.items).toEqual([]);
  });

  it('keeps an in-flight write scoped to the account that submitted the group', async () => {
    activateMusicScope('netease', 'alice');
    const aliceKey = scopedKey('desktop.mixes.v1');
    const mixes = useDesktopMixesStore();
    const write = deferred<void>();
    vi.mocked(echoSystem.kvSetJson).mockImplementationOnce(async (key, value) => {
      await write.promise;
      disk.set(key, structuredClone(value));
    });
    const pending = mixes.savePlaylists(groups);
    await vi.waitFor(() => expect(echoSystem.kvSetJson).toHaveBeenCalledOnce(), { interval: 1 });
    activateMusicScope('netease', 'bob');
    write.resolve();
    const ids = await pending;
    await vi.waitFor(() => expect(mixes.loaded).toBe(true), { interval: 1 });
    expect(mixes.items).toEqual([]);
    expect([...disk.keys()]).toEqual([aliceKey]);
    activateMusicScope('netease', 'alice');
    await vi.waitFor(() => expect(mixes.loaded).toBe(true), { interval: 1 });
    expect(mixes.items.map(m => m.id)).toEqual(ids);
  });
});
