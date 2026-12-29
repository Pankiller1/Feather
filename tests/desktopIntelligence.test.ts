import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import * as http from '@/native/echoHttp';
import { chat, defaults, normalizeBase } from '@/desktop/ai/client';
import { directorInput, directionId, parseDirection, sceneAt } from '@/desktop/ai/director';
import { parseReading, readingInput } from '@/desktop/ai/reading';
import { useIntelligence } from '@/desktop/ai/service';
import { useStatsStore } from '@/stores/stats';
import { addListenedTrack } from '@/utils/listeningHistory';
import { createEmptyMonthlyBucket } from '@/utils/monthlyReport';
import type { ParsedLyrics, Song } from '@/types/music';

const song: Song = {
  id: 'private-id', hash: 'private-hash', title: '南风', artist: '南枝', album: '小城', duration: 100,
  coverUrl: 'https://private-cover', resolvedUrl: 'file:///private-track', resolvedHeaders: { Authorization: 'private-token' },
};
const lyrics: ParsedLyrics = {
  source: 'kugou-lrc', hasWordTiming: false, hasTranslation: false,
  lines: [{ text: 'private-lyrics', startMs: 2000, endMs: 7000 }],
};
const now = new Date(2026, 11, 29, 23);
const entry = addListenedTrack(undefined, song, 1, now);
const refs = { 'private-hash': entry };
const report = { title: '封面', keywords: ['流行'], lead: '开头', body: '正文', closing: '结尾', picks: [0] };
const cue = { start: 0, label: 'intro', hue: 200, light: 30, x: 10, rain: 'light' };
const plan = { name: '雨夜', scenes: [cue, { ...cue, start: 40, x: 80, rain: 'heavy' }] };
const config = { ...defaults, enabled: true };
function response(content: string, status = 200): http.NativeHttpResponse {
  return { status, body: JSON.stringify({ choices: [{ message: { content } }] }), headers: {}, url: '', bodyEncoding: 'utf8', setCookies: [] };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('AI transport', () => {
  it('normalizes compatible endpoints and disallows insecure remote connections or embedded credentials', () => {
    expect(normalizeBase('http://127.0.0.1:11434/v1/chat/completions/')).toBe('http://127.0.0.1:11434/v1');
    for (const url of ['http://remote.test/v1', 'https://x:key@remote.test', 'file:///tmp', 'https://remote.test?key=x']) {
      expect(() => normalizeBase(url)).toThrow('address');
    }
  });

  it('sends the key only in the header and validates model output', async () => {
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('{"ok":true}'));
    expect(await chat(config, 'test-only', 'zh-CN', 'test', {})).toEqual({ ok: true });
    const params = request.mock.calls[0][0];
    expect(params.url).toBe('https://opencode.ai/inference/openai/v1/chat/completions');
    expect(params.followRedirects).toBe(false);
    expect(params.headers?.Authorization).toBe('Bearer test-only');
    expect(params.body).not.toContain('test-only');
    request.mockResolvedValueOnce(response('raw error with secrets', 401));
    await expect(chat(config, 'test-only', 'en', '', {})).rejects.toThrow('key');
    request.mockResolvedValueOnce(response('<html>oops'));
    await expect(chat(config, 'test-only', 'en', '', {})).rejects.toThrow('format');
  });
});

describe('Stage direction', () => {
  it('only includes lyric text with consent, never sends a raw player object or modifies the mode', () => {
    const input = directorInput(song, 'rain', 100, lyrics, false, 'blue');
    expect(input.phrases).toEqual([{ at: 2, length: 5 }]);
    expect(JSON.stringify(input)).not.toContain('private-');
    expect(directorInput(song, 'ktv', 100, lyrics, true, '').phrases[0].text).toBe('private-lyrics');
    expect(directionId(song, 'rain')).not.toBe(directionId(song, 'ktv'));
    const result = parseDirection({ ...plan, mode: 'ktv', css: 'untrusted' }, 100);
    expect(result).toEqual(plan);
    expect(sceneAt(result, 40000)?.rain).toBe('heavy');
    expect(sceneAt(result, 39999)?.rain).toBe('light');
  });
  it('rejects incomplete and invalid cues and caps intensity', () => {
    expect(() => parseDirection(plan, 20)).toThrow();
    expect(() => parseDirection({ ...plan, scenes: [{ ...cue, light: 'bad' }, cue] }, 100)).toThrow();
    const result = parseDirection({ ...plan, scenes: [...plan.scenes, { ...cue, start: 65, light: 900 }] }, 100);
    expect(result.scenes[2].light).toBe(100);
  });
});

describe('Replay writing', () => {
  it('counts seven calendar days, excludes older tracks and restricts model picks to the supplied list', () => {
    const context = readingInput('week', '', { ...refs, older: addListenedTrack(undefined, song, 1, new Date(2026, 11, 22)) }, {}, now);
    expect(context.input.plays).toBe(1);
    expect(context.input.tracks).toHaveLength(1);
    expect(JSON.stringify(context.input)).not.toContain('private-');
    expect(parseReading({ ...report, picks: [0, 0, 8, -1] }, context).picks.map(p => p.key)).toEqual(['private-hash']);
    expect(() => parseReading({ ...report, picks: [7] }, context)).toThrow('format');
  });
  it('grounds memories in device dates and builds monthly and yearly issues without double counting', () => {
    const bucket = createEmptyMonthlyBucket();
    bucket.plays = 1;
    bucket.songs['private-hash'] = { ...song, key: 'private-hash', count: 1, lastPlayedAt: now.getTime() };
    const months = { '2026-12': bucket, '2026-11': bucket };
    const echo = readingInput('echo', '', refs, months, now, '夜间');
    expect(echo.input.tracks[0]).toMatchObject({ last: '2026-12-29', nightPlays: 1 });
    expect(JSON.stringify(echo.input)).not.toContain('private-');
    expect(readingInput('month', '2026-12', refs, months, now).input).toMatchObject({
      plays: 1, comparisons: [{ month: '2026-12', priorMonth: '2026-11' }],
    });
    const year = readingInput('year', '2026', refs, { ...months, '2025-12': bucket, '2025-06': bucket }, now);
    expect(year.input).toMatchObject({
      tracks: [{ count: 2 }], comparisons: [{ month: '2026-12', priorMonth: '2025-12' }],
    });
  });
});

describe('Device-only AI settings and history', () => {
  const disk = new Map<string, unknown>();
  beforeEach(() => {
    setActivePinia(createPinia());
    disk.clear();
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(key: string, fallback: T) =>
      disk.has(key) ? disk.get(key) as T : fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { disk.set(key, structuredClone(value)); });
  });
  it('defaults off and does not reuse a saved credential after an endpoint change', async () => {
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('{"ok":true}'));
    await ai.generate('echo', 'en', '', {}, a => a);
    expect(request).not.toHaveBeenCalled();
    await ai.save(config, 'dummy-secret');
    expect(JSON.stringify(ai.$state)).not.toContain('dummy-secret');
    expect(JSON.stringify([...disk.values()])).not.toContain('dummy-secret');
    await ai.test({ ...config, base: 'https://new.test/v1' }, '');
    expect(request.mock.calls[0][0].headers?.Authorization).toBeUndefined();
  });
  it('restores prior creations, discards a late answer on account change and clears only one account', async () => {
    disk.set('desktop.ai.service.v1', config);
    const archived = { directions: { 'rain:x': plan }, issues: {} };
    disk.set('desktop.ai.archive.v1', archived);
    const ai = useIntelligence();
    const stats = useStatsStore();
    await vi.waitFor(() => expect(ai.cacheSize).toBe(1));
    await ai.save(config, 'test-only');
    let finish!: (value: http.NativeHttpResponse) => void;
    vi.spyOn(http, 'nativeHttpRequest').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const apply = vi.fn(a => a);
    const pending = ai.generate('director', 'en', '', {}, apply);
    stats.archiveScope = '.guest';
    finish(response(JSON.stringify(plan)));
    await pending;
    expect(ai.cacheSize).toBe(0);
    expect(apply).not.toHaveBeenCalled();
    await ai.clear();
    expect(disk.get('desktop.ai.archive.v1')).toEqual(archived);
  });
});
