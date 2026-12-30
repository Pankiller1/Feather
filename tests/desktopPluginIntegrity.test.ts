import { createHash } from 'node:crypto';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DESKTOP_PLUGIN_REGISTRY_URL as url, ensureDesktopRegistryLoaded } from '@/desktop/desktopPlugins';
import { echoSystem } from '@/native/echoSystem';
import * as http from '@/native/echoHttp';
import {
  downloadAndVerifyPluginBundle, fetchPluginRegistry, PluginIntegrityError, validatePluginManifest,
} from '@/services/plugins/registryClient';
import { REGISTRY_STALE_TTL_MS } from '@/services/plugins/types';
import { usePluginsStore } from '@/stores/plugins';

const code = '// 新版本\n';
const hash = (source: string) => createHash('sha256').update(source).digest('hex');
const manifest = validatePluginManifest({
  protocol: 'melune-ext/v1', id: 'demo', version: '1.1.0', name: 'Example',
  author: 'Demo', permissions: ['storage'], sha256: hash(code),
});
const registry = { protocol: 'melune-registry/v1', id: 'demo-registry', name: 'Demo', plugins: [manifest] };
const response = (body: string, status = 200): http.NativeHttpResponse => ({
  body, status, url, headers: {}, setCookies: [], bodyEncoding: 'utf8',
});

describe('desktop plugin registry and install integrity', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue();
    vi.spyOn(http, 'nativeHttpRequest').mockResolvedValue(response('', 503));
  });
  afterEach(() => vi.restoreAllMocks());

  it('refreshes a populated but stale desktop registry and keeps it usable offline', async () => {
    const store = usePluginsStore();
    store.registries.push({ ...registry, url, addedAt: 1, lastSyncedAt: Date.now() - REGISTRY_STALE_TTL_MS });
    await ensureDesktopRegistryLoaded(store);
    expect(http.nativeHttpRequest).toHaveBeenCalled();
    expect(store.registries[0].plugins[0]).toEqual(manifest);
    const request = vi.mocked(http.nativeHttpRequest).mockClear()
      .mockResolvedValueOnce(response(JSON.stringify(registry)));
    await ensureDesktopRegistryLoaded(store);
    await ensureDesktopRegistryLoaded(store);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('ignores HTTP 200 error pages and only accepts the reviewed bytes from a mirror', async () => {
    const request = vi.mocked(http.nativeHttpRequest)
      .mockResolvedValueOnce(response('<html>unavailable</html>'))
      .mockResolvedValueOnce(response(JSON.stringify(registry)))
      .mockResolvedValueOnce(response('// stale'))
      .mockResolvedValueOnce(response(code));
    const result = await fetchPluginRegistry(url);
    const bundle = await downloadAndVerifyPluginBundle(result.registry.plugins[0], url);
    expect(bundle.code).toBe(code);
    expect(bundle.sha256).toBe(hash(code));
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('preserves the integrity error when the remaining mirrors are offline', async () => {
    vi.mocked(http.nativeHttpRequest).mockResolvedValueOnce(response(code + '\n'));
    await expect(downloadAndVerifyPluginBundle(manifest, url)).rejects.toBeInstanceOf(PluginIntegrityError);
  });

  it('requires new approval if the published file changed after review, even at the same version', async () => {
    const store = usePluginsStore();
    store.safeMode = true;
    const previous = { ...manifest, sha256: hash('// old'), permissions: [] };
    store.registries.push({ ...registry, url, addedAt: 1, plugins: [previous] });
    vi.mocked(http.nativeHttpRequest).mockImplementation(async opts =>
      response(opts.url.includes('registry.json') ? JSON.stringify(registry) : code));
    store.requestInstallReview(previous, url);
    expect(await store.confirmPendingInstall()).toBe(false);
    expect(store.installed).toHaveLength(0);
    expect(store.pendingReview).toBeNull();
    expect(store.registries[0].plugins[0].sha256).toBe(hash(code));
    store.requestInstallReview(store.registries[0].plugins[0], url);
    expect(await store.confirmPendingInstall()).toBe(true);
    expect(store.installed[0].grantedPermissions).toEqual(['storage']);
  });
});
