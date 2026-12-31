import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeHttpRequest, type NativeHttpResponse } from '@/native/echoHttp';
import { checkFeatherUpdates, describeBuild, releasesUrl, selectRelease } from '@/desktop/featherReleases';

vi.mock('@/native/echoHttp', () => ({ nativeHttpRequest: vi.fn() }));
const get = vi.mocked(nativeHttpRequest);
const mac = { platform: 'macos', osVersion: '26.2.0', version: '1.2.6', arch: 'aarch64' };
const win = { ...mac, platform: 'windows', arch: 'x86_64', osVersion: '10.0.26100' };
const release = (version: string, suffix = 'aarch64.dmg') => ({
  tag_name: 'feather-v' + version, prerelease: false, draft: false,
  assets: [{ state: 'uploaded', name: 'Feather_' + version + '_' + suffix }],
  body: 'New features', published_at: '2027-01-01T12:00:00Z', html_url: 'https://example.invalid',
});
const response = (status: number, body = '', headers = {}): NativeHttpResponse =>
  ({ status, body, headers, url: '', bodyEncoding: 'utf8', setCookies: [] });

afterEach(() => {
  vi.useRealTimers();
  get.mockReset();
});

describe('Feather desktop releases', () => {
  it('uses version order and only links to verified stable tags with an uploaded installer for this build', () => {
    const list = [
      release('1.2.10'), release('1.2.9'), release('1.3.0', 'x64-setup.exe'),
      { ...release('1.4.0'), draft: true }, { ...release('1.5.0'), prerelease: true },
      release('3.0.0-beta.1'), { ...release('4.0.0'), tag_name: 'desktop-v4.0.0' },
      { ...release('5.0.0'), assets: [{ name: 'Feather_5.0.0_aarch64.dmg', state: 'starter' }] },
    ];
    expect(selectRelease(list, mac)).toMatchObject({
      status: 'available', release: { url: releasesUrl + '/tag/feather-v1.2.10', notes: 'New features' },
    });
    expect(selectRelease(list, win)).toMatchObject({ status: 'available', release: { version: '1.3.0' } });
    expect(selectRelease(list, { ...mac, arch: 'x86_64' }).status).toBe('unavailable');
  });

  it('distinguishes an unrecognized response, a missing platform build and an up-to-date install', () => {
    for (const data of [null, {}, [], [null], [release('2.0.0/other')]]) {
      expect(selectRelease(data, mac).status).toBe('failed');
    }
    expect(selectRelease([release('1.2.7')], win).status).toBe('unavailable');
    expect(selectRelease([release('1.2.6')], mac).status).toBe('current');
    expect(selectRelease([release('1.2.5')], mac).status).toBe('current');
  });

  it('copies only the build and operating system details', () => {
    expect(describeBuild(mac)).toBe('Feather v1.2.6\nmacOS 26.2.0\narm64');
    expect(describeBuild(win)).toBe('Feather v1.2.6\nWindows 10.0.26100\nx64');
  });

  it('retries a transient failure once and uses the public release list without credentials', async () => {
    vi.useFakeTimers();
    get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response(200, JSON.stringify([release('1.2.7')])));
    const pending = checkFeatherUpdates(mac);
    await vi.advanceTimersByTimeAsync(350);
    expect((await pending).status).toBe('available');
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0][0]).toMatchObject({
      url: 'https://api.github.com/repos/Pankiller1/Feather/releases?per_page=10',
      method: 'GET', headers: { 'User-Agent': 'Feather/1.2.6' },
    });
    expect(get.mock.calls[0][0].headers).not.toHaveProperty('Authorization');
  });

  it('does not present a failed check as current or retry a rate limit', async () => {
    get.mockResolvedValueOnce(response(429)).mockResolvedValueOnce(response(403, '', { 'x-ratelimit-remaining': '0' }))
      .mockResolvedValueOnce(response(200, 'not JSON')).mockResolvedValueOnce(response(404));
    for (const status of ['limited', 'limited', 'failed', 'failed']) {
      expect((await checkFeatherUpdates(mac)).status).toBe(status);
    }
    expect(get).toHaveBeenCalledTimes(4);
  });
});
