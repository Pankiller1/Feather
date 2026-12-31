<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Icon } from '@iconify/vue';
import github from '@iconify/icons-tabler/brand-github-filled';
import arrow from '@iconify/icons-tabler/arrow-up-right';
import copy from '@iconify/icons-tabler/copy';
import loader from '@iconify/icons-tabler/loader-2';
import { appIcons } from '../appIcons';
import { useSettingsStore } from '@/stores/settings';
import { isDesktopRuntime, isMacDesktopRuntime } from '@/platform/runtime';
import { tauriSystemBridge, type DesktopBuildInfo } from '@/platform/tauriBridges';
import { echoSystem } from '@/native/echoSystem';
import { useUiStore } from '@/stores/ui';
import { APP_REPO_URL, FALLBACK_APP_VERSION } from '@/utils/appVersion';
import { useDesktopText } from '../desktopText';
import { checkFeatherUpdates, describeBuild, releasesUrl, type UpdateResult } from '../featherReleases';

const tr = useDesktopText();
const ui = useUiStore();
const settings = useSettingsStore();
const build = ref<DesktopBuildInfo>();
const checking = ref(false);
const result = ref<UpdateResult>();
const githubLabel = computed(() => tr('前往 GitHub Releases', '前往 GitHub Releases', 'Open GitHub Releases'));
const release = computed(() => result.value?.status === 'available' ? result.value.release : null);
const notes = computed(() => release.value?.notes
  .replace(/^#{1,6}\s+/gm, '').replace(/\*\*(.+?)\*\*/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^[-*] /gm, '• '));
const status = computed(() => {
  switch (result.value?.status) {
    case 'current': return tr('已是最新版本', '已是最新版本', 'You’re up to date');
    case 'limited': return tr('GitHub 请求次数已达上限，请稍后再试', 'GitHub 請求次數已達上限，請稍後再試', 'GitHub rate limit reached. Try later.');
    case 'unavailable': return tr('新版本暂未提供适用于此设备的安装包', '新版本暫未提供適用於此裝置的安裝檔', 'No new installer is available for this device yet.');
    case 'failed': return tr('检查失败，请稍后重试或点击下方图标查看发布页', '檢查失敗，請稍後重試或點擊下方圖示查看發佈頁', 'Check failed. Try again or open Releases below.');
    default: return '';
  }
});

onMounted(async () => {
  if (isDesktopRuntime()) {
    build.value = await tauriSystemBridge.getBuildInfo().catch(() => undefined);
  } else {
    // Browser preview mirrors the two shipping desktop builds.
    const mac = isMacDesktopRuntime();
    build.value = { version: FALLBACK_APP_VERSION, platform: mac ? 'macos' : 'windows',
      arch: mac ? 'aarch64' : 'x86_64', osVersion: '' };
  }
});

let lastCheck = -Infinity;
async function check() {
  if (checking.value || Date.now() - lastCheck < 1000) return;
  if (!build.value) {
    result.value = { status: 'failed' };
    return;
  }
  lastCheck = Date.now();
  checking.value = true;
  result.value = undefined;
  try {
    result.value = await checkFeatherUpdates(build.value);
  } finally {
    checking.value = false;
  }
}

async function open(url: string) {
  if (!await echoSystem.openExternalUrl(url)) {
    ui.showToast(tr('无法打开浏览器', '無法開啟瀏覽器', 'Could not open the browser'));
  }
}

async function copyInfo() {
  try {
    await navigator.clipboard.writeText(build.value ? describeBuild(build.value) : `Feather v${FALLBACK_APP_VERSION}`);
    ui.showToast(tr('已复制版本信息', '已複製版本資訊', 'Version info copied'));
  } catch {
    ui.showToast(tr('复制失败，请检查剪贴板权限', '複製失敗，請檢查剪貼簿權限', 'Could not copy. Check clipboard access.'));
  }
}
</script>

<template>
  <div class="about space-y-4" data-feather-about>
    <div class="dt-settings-group about-brand">
      <div class="mark"><img :src="appIcons[settings.appIcon]" alt="" width="112" height="112" draggable="false" /></div>
      <h2>Feather</h2>
      <p class="version">v{{ build?.version || FALLBACK_APP_VERSION }}</p>
      <p class="tagline" lang="en">Where Music Becomes Memory</p>
      <button type="button" class="dt-accent-btn dt-spring-press action" :disabled="checking" @click="check">
        <Icon v-if="checking" :icon="loader" class="animate-spin" />
        {{ checking ? tr('正在检查…', '正在檢查…', 'Checking…') : tr('检查更新', '檢查更新', 'Check for Updates') }}
      </button>
      <div aria-live="polite" role="status">
        <p v-if="status" class="status">{{ status }}</p>
        <div v-if="release" class="release">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-baseline gap-2 flex-wrap">
              <strong>{{ tr('发现新版本', '發現新版本', 'New version') }} v{{ release.version }}</strong>
              <time v-if="release.publishedAt" class="text-[var(--text-secondary)]">{{ release.publishedAt.slice(0, 10) }}</time>
            </div>
            <button type="button" class="dt-ghost-btn am-accent-text" @click="open(release.url)">
              {{ tr('前往下载', '前往下載', 'View download') }} <Icon :icon="arrow" />
            </button>
          </div>
          <p v-if="notes" class="notes dt-scroll">{{ notes }}</p>
        </div>
      </div>
      <button type="button" class="github dt-spring-press" :title="githubLabel" :aria-label="githubLabel" @click="open(releasesUrl)">
        <Icon :icon="github" width="23" height="23" />
      </button>
    </div>
    <div class="dt-settings-group">
      <button type="button" class="dt-settings-row" @click="open(APP_REPO_URL + '/issues')">
        {{ tr('问题反馈', '問題回報', 'Report an Issue') }} <Icon :icon="arrow" />
      </button>
      <button type="button" class="dt-settings-row" @click="copyInfo">
        {{ tr('复制版本信息', '複製版本資訊', 'Copy Version Info') }} <Icon :icon="copy" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.about { max-width: 640px; margin-inline: auto; color: var(--text-primary); }
.about-brand { text-align: center; padding: 21px 18px 15px; }
.mark { position: relative; width: 112px; margin: auto; isolation: isolate; }
.mark::before {
  content: ''; position: absolute; inset: -45% -100%; z-index: -1;
  background: radial-gradient(ellipse, var(--accent), transparent 70%); opacity: .22;
}
.mark img { display: block; transition: transform 240ms ease; }
@media (prefers-reduced-motion: no-preference) {
  .mark:hover img { transform: translateY(-3px) scale(1.035); }
}
h2 { margin: 3px 0 0; font-size: 29px; line-height: 1.2; font-weight: 700; letter-spacing: -.04em; }
p { margin: 0; }
.version, .tagline, .status { color: var(--text-secondary); font-size: 13px; }
.version { margin-top: 4px; font-variant-numeric: tabular-nums; }
.tagline { margin: 12px 0 20px; letter-spacing: .03em; }
button { cursor: pointer; font-size: 13px; }
.action, .github { display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 99px; }
.action { min-height: 35px; min-width: 116px; padding: 0 20px; gap: 6px; font-weight: 600; }
.action:disabled { opacity: .72; cursor: wait; }
.status { margin-top: 12px; }
.github { width: 38px; height: 38px; margin-top: 9px; color: var(--text-secondary); background: transparent; }
.dt-settings-row { width: 100%; border: 0; color: inherit; background: transparent; font-weight: 500; }
.dt-settings-row + .dt-settings-row { border-top: 1px solid var(--dt-hairline); }
.dt-settings-row :deep(svg) { font-size: 17px; color: var(--text-secondary); }
.github:hover, .dt-settings-row:hover { background: var(--dt-hover-row); color: var(--text-primary); }
.release { margin: 18px auto 0; text-align: left; font-size: 13px; border-top: 1px solid var(--dt-hairline); padding: 16px 6px 0; }
.notes { max-height: 180px; overflow: auto; margin-top: 10px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; user-select: text; }
</style>
