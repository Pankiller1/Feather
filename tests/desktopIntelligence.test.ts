import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import * as http from '@/native/echoHttp';
import { aiError, chat, cleanSettings, defaults, normalizeBase, OPENCODE_GO_MODEL, OPENCODE_GO_URL, providerFor } from '@/desktop/ai/client';
import { translationKey, translationRows, parseTranslations, withTranslations } from '@/desktop/ai/translation';
import { parseReading, readingInput } from '@/desktop/ai/reading';
import { useIntelligence } from '@/desktop/ai/service';
import IntelligenceSettings from '@/desktop/ai/IntelligenceSettings.vue';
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
const config = { ...defaults, enabled: true, base: 'https://other.test/v1' };
const go = { ...config, base: OPENCODE_GO_URL, model: OPENCODE_GO_MODEL };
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
    expect(params.url).toBe('https://other.test/v1/chat/completions');
    expect(params.followRedirects).toBe(false);
    expect(params.headers?.Authorization).toBe('Bearer test-only');
    expect(params.headers?.['x-opencode-session']).toBeUndefined();
    expect(params.body).not.toContain('test-only');
    request.mockResolvedValueOnce(response('raw error with secrets', 401));
    await expect(chat(config, 'test-only', 'en', '', {})).rejects.toThrow('key');
    request.mockResolvedValueOnce(response('<html>oops'));
    await expect(chat(config, 'test-only', 'en', '', {})).rejects.toThrow('format');
  });

  it.each(['https://opencode.ai/inference/go/openai/v1', 'https://opencode.ai/zen/go/v1', 'https://opencode.ai/inference/go/v1'])(
    'uses Go session headers and a bare model ID without changing the saved endpoint %s', async base => {
      const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('{"ok":true}'));
      const saved = cleanSettings({ ...go, base: base + '/chat/completions/', model: 'opencode-go/glm-5.3-flash' });
      expect(providerFor(saved.base)).toBe('go');
      expect(saved.model).toBe('glm-5.3-flash');
      await chat(saved, 'test-only', 'en', 'test', {});
      const params = request.mock.calls[0][0];
      expect(params.url).toBe(base + '/chat/completions');
      expect(params.headers).toMatchObject({
        'User-Agent': expect.stringMatching(/^Feather\/\d+\.\d+\.\d+/),
        'x-opencode-session': expect.stringMatching(/^ses_[a-f0-9]{32}$/),
        Authorization: 'Bearer test-only',
      });
      expect(JSON.parse(params.body!)).toMatchObject({ model: 'glm-5.3-flash', stream: false });
    },
  );

  it.each([
    [400, 'MissingSessionID', 'x-opencode-session'],
    [403, 'EntitlementError', '订阅'],
    [400, 'ModelNotFound', '模型 ID'],
    [400, 'RegionError', '地区'],
    [400, 'UnknownError', 'OpenCode Go'],
  ] as const)('maps HTTP %s %s to a safe message without retrying a paid endpoint', async (status, type, expected) => {
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue({
      ...response('', status), body: JSON.stringify({ type: 'error', error: { type, message: 'private-value' } }),
    });
    const failure = await chat(go, 'test-only', 'en', 'test', {}).catch(err => err);
    const message = aiError(failure, cn => cn);
    expect(message).toContain(expected);
    expect(message).toContain('HTTP ' + status);
    expect(message).not.toContain('private-value');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0].url).toBe('https://opencode.ai/inference/go/openai/v1/chat/completions');
  });

  it('keeps Go routing, model normalization and headers out of other providers', async () => {
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('{"ok":true}'));
    const other = { ...config, base: 'https://other.test/inference/go/openai/v1', model: 'opencode-go/custom' };
    await chat(other, 'test-only', 'en', 'test', {});
    const params = request.mock.calls[0][0];
    expect(params.headers?.['x-opencode-session']).toBeUndefined();
    expect(JSON.parse(params.body!).model).toBe('opencode-go/custom');
    expect(providerFor('https://opencode.ai/inference/openai/v1')).toBe('custom');
    expect(defaults.base).toBe(OPENCODE_GO_URL);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('Lyric translation', () => {
  it('only requests missing lyrics and preserves platform translations, timestamps and source objects', () => {
    const line = lyrics.lines[0];
    const source = { ...lyrics, lines: [line, { ...line, text: 'hello', translation: '你好' },
      { ...line, text: '原文' }, { ...line, text: 'Lyrics by: Author' }] };
    expect(translationRows(source, 'zh-CN')).toEqual([{ id: 0, text: line.text }]);
    const applied = withTranslations(source, { 0: '译文', 1: '错误' });
    expect(applied.lines[0]).toMatchObject({ ...line, aiTranslated: true, translation: '译文' });
    expect(applied.lines[1]).toBe(source.lines[1]);
    expect(line.translation).toBeUndefined();
    expect(withTranslations(applied).lines[0].translation).toBeUndefined();
    expect(translationKey(song, 'en', source)).not.toEqual(translationKey(song, 'zh-CN', source));
    expect(translationKey(song, 'en', source)).not.toEqual(translationKey(song, 'en', lyrics));
  });
  it('rejects incomplete, duplicated and unrelated line ids', () => {
    const rows = translationRows(lyrics, 'zh-CN');
    const valid = { id: 0, translation: '译文' };
    expect(parseTranslations({ lines: [valid] }, rows)).toEqual({ 0: '译文' });
    for (const lines of [[], [valid, valid], [{ ...valid, id: 2 }], [{ ...valid, translation: '' }]]) {
      expect(() => parseTranslations({ lines }, rows)).toThrow('format');
    }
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
  async function preferences() {
    const pinia = createPinia();
    const ai = useIntelligence(pinia);
    vi.spyOn(ai, 'listModels').mockResolvedValue({ models: [], stale: false });
    const renderer = createRenderer({
      createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
      insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
      parentNode: () => null, nextSibling: () => null,
    });
    const app = renderer.createApp({ ...IntelligenceSettings, render: () => null }).use(pinia).provide(ssrContextKey, {});
    const vm = app.mount({});
    const view = (vm.$ as unknown as { setupState: {
      form: typeof defaults; entered: string; failed: boolean;
      saveSwitch: (field: Exclude<keyof typeof defaults, 'base' | 'model'>) => Promise<void>;
    } }).setupState;
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    return { ai, view, app };
  }
  it('remembers all switches across relaunch without committing or discarding connection edits', async () => {
    disk.set('desktop.ai.service.v1', config);
    const { app, ai, view } = await preferences();
    view.form.base = 'unfinished';
    view.form.model = '';
    view.entered = 'unsaved-key';
    for (const field of ['enabled', 'listen', 'organizer', 'translation', 'echo', 'magazine'] as const) {
      view.form[field] = !config[field];
      await view.saveSwitch(field);
      expect(ai.settings[field]).toBe(!config[field]);
    }
    expect(view.form).toMatchObject({ base: 'unfinished', model: '' });
    expect(view.entered).toBe('unsaved-key');
    app.unmount();
    const reopened = await preferences();
    expect(reopened.view.form).toEqual({
      ...config, enabled: false, listen: false, organizer: false, translation: false, echo: false, magazine: false,
    });
    reopened.view.form.enabled = true;
    await reopened.view.saveSwitch('enabled');
    expect(reopened.ai.settings.enabled).toBe(true);
    reopened.app.unmount();
  });
  it('keeps initial activation pending and rolls back failed switch writes', async () => {
    const { app, ai, view } = await preferences();
    view.form.enabled = true;
    await view.saveSwitch('enabled');
    expect(view.form.enabled).toBe(true);
    expect(ai.settings.enabled).toBe(false);
    expect(disk.size).toBe(0);
    vi.mocked(echoSystem.kvSetJson).mockRejectedValueOnce(new Error('disk full'));
    view.form.organizer = false;
    await view.saveSwitch('organizer');
    expect(view.failed).toBe(true);
    expect(view.form.organizer).toBe(true);
    expect(ai.settings).toEqual(defaults);
    app.unmount();
  });
  it('can revoke permissions after a browser restart without re-entering a key', async () => {
    disk.set('desktop.ai.service.v1', go);
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    await ai.setSwitch('translation', false);
    await ai.setSwitch('enabled', false);
    await expect(ai.setSwitch('enabled', true)).rejects.toThrow('key');
    expect(disk.get('desktop.ai.service.v1')).toEqual({ ...go, enabled: false, translation: false });
  });
  it('defaults off and does not reuse a saved credential after an endpoint change', async () => {
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('{"ok":true}'));
    await ai.generate('echo', 'en', '', {}, a => a);
    expect(request).not.toHaveBeenCalled();
    await ai.save(config, 'dummy-secret');
    await expect(ai.test(go, '')).rejects.toThrow('key');
    expect(request).not.toHaveBeenCalled();
    expect(JSON.stringify(ai.$state)).not.toContain('dummy-secret');
    expect(JSON.stringify([...disk.values()])).not.toContain('dummy-secret');
    await ai.test({ ...config, base: 'https://new.test/v1' }, '');
    expect(request.mock.calls[0][0].headers?.Authorization).toBeUndefined();
  });
  it('batches approved lines, excludes track metadata and removes a saved translation', async () => {
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    const rows = Array.from({ length: 41 }, (_, id) => ({ id, text: `row ${id}` }));
    const request = vi.spyOn(http, 'nativeHttpRequest').mockImplementation(async options => {
      const input = JSON.parse(JSON.parse(options.body!).messages[1].content);
      expect(input).toEqual({ lines: rows.slice(input.lines[0].id, input.lines[0].id + 40) });
      return response(JSON.stringify({ lines: input.lines.map(({ id }: { id: number }) => ({ id, translation: `译文${id}` })) }));
    });
    await ai.translateLyrics('private-track', 'zh-CN', rows);
    expect(request).not.toHaveBeenCalled();
    await ai.save(config, 'test-only');
    await ai.translateLyrics('private-track', 'zh-CN', rows);
    expect(request).toHaveBeenCalledTimes(2);
    expect(ai.archive.translations['private-track'][40]).toBe('译文40');
    expect(ai.cacheSize).toBe(1);
    await ai.removeTranslation('private-track');
    expect(ai.cacheSize).toBe(0);
  });
  it('reuses Go sessions for retries and isolates tests, tracks, features and accounts', async () => {
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    await ai.save(go, 'test-only');
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('{"ok":true}'));
    await ai.test(go, '');
    await ai.test(go, '');
    for (const track of ['private-track', 'private-track', 'other-track']) {
      request.mockResolvedValueOnce(response('{"lines":[{"id":0,"translation":"译文"}]}'));
      await ai.translateLyrics(track, 'zh-CN', translationRows(lyrics, 'zh-CN'));
    }
    await ai.generate('echo', 'en', '', {}, a => a, 'this-month');
    await ai.generate('magazine', 'en', '', {}, a => a, 'this-month');
    useStatsStore().archiveScope = '.guest';
    await ai.generate('magazine', 'en', '', {}, a => a, 'this-month');
    const ids = request.mock.calls.map(([options]) => options.headers?.['x-opencode-session']);
    expect(ids).toHaveLength(8);
    expect(ids.every(id => id?.match(/^ses_[a-f0-9]{32}$/))).toBe(true);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).toBe(ids[3]);
    expect(new Set(ids).size).toBe(6);
  });
  it('restores prior creations, discards a late answer on account change and clears only one account', async () => {
    disk.set('desktop.ai.service.v1', config);
    const archived = { translations: { track: { 0: '译文' } }, issues: {} };
    disk.set('desktop.ai.archive.v1', archived);
    const ai = useIntelligence();
    const stats = useStatsStore();
    await vi.waitFor(() => expect(ai.cacheSize).toBe(1));
    await ai.save(config, 'test-only');
    let finish!: (value: http.NativeHttpResponse) => void;
    vi.spyOn(http, 'nativeHttpRequest').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const pending = ai.translateLyrics('track', 'zh-CN', translationRows(lyrics, 'zh-CN'));
    await vi.waitFor(() => expect(finish).toBeDefined());
    stats.archiveScope = '.guest';
    finish(response('{"ok":true}'));
    await pending;
    expect(ai.cacheSize).toBe(0);
    expect(ai.archive.translations).toEqual({});
    await ai.clear();
    expect(disk.get('desktop.ai.archive.v1')).toEqual(archived);
  });
});
