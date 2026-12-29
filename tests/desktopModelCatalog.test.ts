import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as http from '@/native/echoHttp';
import { echoSystem } from '@/native/echoSystem';
import { defaults, OPENCODE_GO_URL } from '@/desktop/ai/client';
import { loadCatalog, parseModels, resolveModelId, searchModels } from '@/desktop/ai/modelCatalog';
import { useIntelligence } from '@/desktop/ai/service';

const deepseek = { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1214' };
const entries = [
  { ...deepseek, type: 'chat', description: 'unneeded' },
  { id: 'deepseek-v4.1-flash-fast', name: 'DeepSeek V4.1 Flash 1214 Fast', type: 'chat' },
  { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', type: 'chat', api: { messages: {} } },
  { id: 'vectors', type: 'embedding' }, { id: 'image', type: 'image' }, { id: 'd', type: 'decision' },
];
function response(data: unknown, status = 200): http.NativeHttpResponse {
  return { status, body: JSON.stringify({ data }), headers: {}, url: '', bodyEncoding: 'utf8', setCookies: [] };
}
const disk = new Map<string, unknown>();
beforeEach(() => {
  setActivePinia(createPinia());
  disk.clear();
  vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async <T>(key: string, fallback: T) =>
    disk.has(key) ? disk.get(key) as T : fallback);
  vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { disk.set(key, structuredClone(value)); });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Model picker', () => {
  it('lists all Go chat protocols and resolves display names, ID and date searches', () => {
    const models = parseModels({ data: [...entries, deepseek, null, { id: 'bad id' }] }, 'go');
    expect(models).toHaveLength(3);
    expect(searchModels(models, '1214')).toHaveLength(2);
    expect(searchModels(models, 'flash deepseek 1214 FAST')).toHaveLength(1);
    expect(searchModels(models, 'v4.1-flash')[0]).toEqual(deepseek);
    expect(resolveModelId(models, ' deepseek V4.1 FLASH 1214 ')).toBe(deepseek.id);
    expect(resolveModelId(models, 'foo/bar')).toBe('foo/bar');
    expect(resolveModelId(models, '1214')).toBe('1214');
    expect(resolveModelId([deepseek, { ...deepseek, id: 'other' }], deepseek.name)).toBe(deepseek.name);
  });

  it('accepts minimal lists and retains manual custom IDs', () => {
    expect(parseModels({ data: [{ id: 'local-model', object: 'model' }] }, 'go')).toEqual([{ id: 'local-model', name: 'local-model' }]);
    expect(parseModels(['aa', { id: 'b', display_name: 'Bee' }, { id: 'embedding', type: 'embedding' }], 'custom'))
      .toEqual([{ id: 'aa', name: 'aa' }, { id: 'b', name: 'Bee' }]);
    expect(() => parseModels({ error: 'bad response' }, 'custom')).toThrow('catalog');
  });

  it('loads the public Go catalog without credentials and only caches names and IDs', async () => {
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response(entries));
    const result = await loadCatalog(OPENCODE_GO_URL, 'test-only');
    expect(result.models[0]).toEqual(deepseek);
    const options = request.mock.calls[0][0];
    expect(options).toMatchObject({ url: 'https://opencode.ai/inference/go/v1/models', method: 'GET', followRedirects: false });
    expect(options.headers?.Authorization).toBeUndefined();
    expect(options.body).toBeUndefined();
    expect(JSON.stringify([...disk])).not.toMatch(/unneeded|test-only/);
    await loadCatalog(OPENCODE_GO_URL);
    expect(request).toHaveBeenCalledTimes(1);
    request.mockResolvedValueOnce(response([{ id: 'new' }]));
    expect((await loadCatalog(OPENCODE_GO_URL, '', true)).models[0].id).toBe('new');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('retains stale data after offline or empty refresh, and retries when expired', async () => {
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValueOnce(response(entries));
    await loadCatalog(OPENCODE_GO_URL);
    request.mockResolvedValueOnce(response([]));
    expect((await loadCatalog(OPENCODE_GO_URL, '', true)).stale).toBe(true);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 24 * 3600000);
    request.mockRejectedValueOnce(new Error('offline'));
    const saved = await loadCatalog(OPENCODE_GO_URL);
    expect(saved.stale).toBe(true);
    expect(saved.models[0]).toEqual(deepseek);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('lists custom models before choosing a model, with credentials scoped to the exact base', async () => {
    const ai = useIntelligence();
    await vi.waitFor(() => expect(ai.ready).toBe(true));
    const base = 'https://private.test/v1';
    await ai.save({ ...defaults, base, enabled: true }, 'test-only');
    const request = vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response(['private-model']));
    await ai.listModels(base + '/chat/completions/', '', false);
    await ai.listModels(base + '/other', '', false);
    await ai.listModels(base, '', true);
    await ai.listModels(base, 'replacement', false);
    expect(request.mock.calls[0][0].url).toBe(base + '/models');
    expect(request.mock.calls.map(([args]) => args.headers?.Authorization))
      .toEqual(['Bearer test-only', undefined, undefined, 'Bearer replacement']);
    expect(JSON.stringify([...disk])).not.toContain('private-model');
    request.mockResolvedValueOnce(response([], 401));
    await expect(ai.listModels(base, '', false)).rejects.toThrow('catalog-key');
    await expect(ai.listModels('http://unsafe.test/v1', 'test-only', false)).rejects.toThrow('address');
    expect(request).toHaveBeenCalledTimes(5);
  });
});
