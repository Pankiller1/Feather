import { nativeHttpRequest } from '@/native/echoHttp';
import { echoSystem } from '@/native/echoSystem';
import { normalizeBase, providerFor } from './client';

export interface ModelOption { id: string; name: string }
export interface Catalog { models: ModelOption[]; stale: boolean }

type Provider = ReturnType<typeof providerFor>;
const cacheLifetime = 6 * 60 * 60 * 1000;
const goModelsUrl = 'https://opencode.ai/inference/go/v1/models';

export function parseModels(payload: unknown, provider: Provider): ModelOption[] {
  const rows = Array.isArray(payload) ? payload : (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new Error('catalog');
  const models = new Map<string, ModelOption>();
  for (const row of rows) {
    const raw = typeof row === 'string' ? row : row?.id;
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || id.length > 180 || /\s/.test(id) || models.has(id)) continue;
    // OpenCode translates other text protocols to Chat Completions. Minimal
    // OpenAI-compatible catalogs may only contain an id and object field.
    if (provider === 'go' && row.type && row.type !== 'chat') continue;
    if (provider === 'custom' && /^(embeddings?|rerank|image|video|transcription|speech|decision)$/i.test(row.type)) continue;
    const name = [row.name, row.display_name, row.displayName].find(v => typeof v === 'string' && v.trim());
    models.set(id, { id, name: name?.trim().slice(0, 200) || id });
  }
  return [...models.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

export function searchModels(models: ModelOption[], text: string) {
  const parts = text.trim().toLowerCase().split(/[\s._/-]+/).filter(Boolean);
  if (!parts.length) return models;
  return models.filter(({ name, id }) => {
    const haystack = (name + ' ' + id).toLowerCase();
    return parts.every(part => haystack.includes(part));
  });
}

export function resolveModelId(models: ModelOption[], text: string) {
  const value = text.trim();
  if (models.some(m => m.id === value)) return value;
  const exact = models.filter(m => m.name.toLowerCase() === value.toLowerCase());
  // Never guess which of two identically named models should receive a request.
  return exact.length === 1 ? exact[0].id : value;
}

async function requestModels(url: string, provider: Provider, key: string) {
  const response = await nativeHttpRequest({
    url, method: 'GET', followRedirects: false,
    headers: { Accept: 'application/json', ...(key && { Authorization: 'Bearer ' + key }) },
    readTimeoutMs: 10000, callTimeoutMs: 12000,
  });
  if (response.status === 401 || response.status === 403) throw new Error('catalog-key');
  if (response.status < 200 || response.status >= 300) throw new Error('catalog');
  return parseModels(JSON.parse(response.body), provider);
}

// Only public lists are persisted. Private model names and service URLs stay
// in memory and are discarded when the custom credentials change.
export async function loadCatalog(input: string, key = '', refresh = false): Promise<Catalog> {
  const base = normalizeBase(input);
  const provider = providerFor(base);
  if (provider === 'custom') {
    const models = await requestModels(base + '/models', provider, key);
    return { models, stale: false };
  }
  const cacheKey = 'desktop.ai.models.v1.go';
  const cached = await echoSystem.kvGetJson<{ at: number; models: ModelOption[] } | null>(cacheKey, null);
  const models = Array.isArray(cached?.models) ? parseModels(cached.models, provider) : [];
  const age = Date.now() - (cached?.at ?? 0);
  if (!refresh && models.length && age >= 0 && age < cacheLifetime) return { models, stale: false };
  try {
    const fresh = await requestModels(goModelsUrl, provider, '');
    if (!fresh.length) throw new Error('catalog');
    await echoSystem.kvSetJson(cacheKey, { at: Date.now(), models: fresh }).catch(() => {});
    return { models: fresh, stale: false };
  } catch (error) {
    if (models.length) return { models, stale: true };
    throw error;
  }
}
