import { nativeHttpRequest } from '@/native/echoHttp';
import type { DesktopBuildInfo } from '@/platform/tauriBridges';
import { APP_REPO, APP_REPO_URL, compareSemver } from '@/utils/appVersion';

export const releasesUrl = `${APP_REPO_URL}/releases`;

export interface FeatherRelease {
  version: string;
  url: string;
  publishedAt: string;
  notes: string;
}

export type UpdateResult =
  | { status: 'current' | 'unavailable' | 'limited' | 'failed' }
  | { status: 'available'; release: FeatherRelease };

export function describeBuild(build: DesktopBuildInfo) {
  const os = build.platform === 'macos' ? 'macOS' : build.platform === 'windows' ? 'Windows' : build.platform;
  const arch = build.arch === 'aarch64' ? 'arm64' : build.arch === 'x86_64' ? 'x64' : build.arch;
  return [`Feather v${build.version}`, [os, build.osVersion].filter(Boolean).join(' '), arch].filter(Boolean).join('\n');
}

export function selectRelease(data: unknown, build: DesktopBuildInfo): UpdateResult {
  if (!Array.isArray(data)) return { status: 'failed' };
  let latest: FeatherRelease | undefined;
  let compatible: FeatherRelease | undefined;
  for (const item of data) {
    if (item?.draft !== false || item.prerelease !== false || typeof item.tag_name !== 'string') continue;
    const version = /^feather-v(\d+\.\d+\.\d+)$/.exec(item.tag_name)?.[1];
    if (!version || !Array.isArray(item.assets)) continue;
    // Construct the destination from a validated tag. Never open URLs from release notes.
    const release = {
      version, url: `${releasesUrl}/tag/${item.tag_name}`,
      publishedAt: typeof item.published_at === 'string' ? item.published_at : '',
      notes: typeof item.body === 'string' ? item.body.trim() : '',
    };
    if (!latest || compareSemver(version, latest.version) > 0) latest = release;
    const arch = build.arch === 'x86_64' ? 'x64' : build.arch;
    const installer = build.platform === 'macos' ? `Feather_${version}_${arch}.dmg`
      : build.platform === 'windows' ? `Feather_${version}_${arch}-setup.exe` : '';
    if (installer && item.assets.some((a: { name?: string; state?: string }) =>
      a?.name === installer && a.state === 'uploaded') &&
      (!compatible || compareSemver(version, compatible.version) > 0)) compatible = release;
  }
  if (!latest) return { status: 'failed' };
  if (compareSemver(latest.version, build.version) <= 0) return { status: 'current' };
  if (!compatible || compareSemver(compatible.version, build.version) <= 0) return { status: 'unavailable' };
  return { status: 'available', release: compatible };
}

export async function checkFeatherUpdates(build: DesktopBuildInfo): Promise<UpdateResult> {
  const deadline = Date.now() + 8000;
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) break; // The native HTTP bridge has a 3s minimum request timeout.
    let response;
    try {
      response = await nativeHttpRequest({
        method: 'GET',
        url: `https://api.github.com/repos/${APP_REPO}/releases?per_page=10`,
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': `Feather/${build.version}` },
        callTimeoutMs: attempt === 0 ? 4000 : remaining,
      });
    } catch {
      // Only a transport error or a temporary HTTP failure gets a second attempt.
    }
    if (response?.status === 200) {
      try {
        return selectRelease(JSON.parse(response.body), build);
      } catch {
        return { status: 'failed' };
      }
    }
    if (response?.status === 429 || response?.headers['retry-after'] ||
        (response?.status === 403 && response.headers['x-ratelimit-remaining'] === '0')) {
      return { status: 'limited' };
    }
    if (response && ![408, 500, 502, 503, 504].includes(response.status)) break;
    if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 350));
  }
  return { status: 'failed' };
}
