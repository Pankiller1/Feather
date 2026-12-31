import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useSettingsStore } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { isDesktopRuntime, tauriInvoke } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import { useI18n } from '@/i18n';
import { useDesktopStore } from '../desktopState';
import { useDesktopText } from '../desktopText';
import { commandEvent, sizes, statusEvent, vocalAt, type CompanionStatus, type PetCommand } from './companion';

// The main shell owns playback and persistent preferences. The pet webview
// subscribes to native metering directly, including while the shell is hidden.
export function useXiaoyu() {
  if (!isDesktopRuntime()) return;
  const settings = useSettingsStore();
  const player = usePlayerStore();
  const desktop = useDesktopStore();
  const router = useRouter();
  const ui = useUiStore();
  const { effectiveLocale } = useI18n();
  const tr = useDesktopText();
  const started = ref(false);
  const fullscreen = ref(false);
  const shellVisible = ref(true);
  const syncVisibility = () => { shellVisible.value = !document.hidden; };
  const stageVisible = computed(() => shellVisible.value && (desktop.immersiveOpen || desktop.windowState.fullscreen));
  const hidden = computed(() => settings.xiaoyu.autoHide &&
    (stageVisible.value || fullscreen.value));
  const enabled = computed(() => started.value && settings.xiaoyu.enabled);
  const singing = computed(() => {
    const song = player.currentSong;
    if (!enabled.value || hidden.value || !song || !player.isPlaying || settings.xiaoyu.quiet) return false;
    const offset = settings.getLyricOffset(song.hash?.toLowerCase() || song.id);
    return vocalAt(player.lyrics.lines, player.climaxRange, player.currentTimeMs + offset);
  });
  const status = computed<CompanionStatus>(() => ({
    settings: { ...settings.xiaoyu }, locale: effectiveLocale.value,
    playing: player.isPlaying && !player.isBuffering, volume: desktop.volume,
    hidden: hidden.value, singing: singing.value,
  }));

  let disposed = false;
  let unlisten: (() => void) | undefined;
  let send: ((snapshot: CompanionStatus) => Promise<void>) | undefined;
  function publish() {
    if (enabled.value) void send?.(status.value).catch(() => {});
  }
  async function command(action: PetCommand) {
    if (!enabled.value) return;
    const prefs = settings.xiaoyu;
    if (action === 'ready') publish();
    else if (action === 'hide') prefs.enabled = false;
    else if (action === 'toggle') await player.togglePlay();
    else if (action === 'previous') await player.previous();
    else if (action === 'next') await player.next();
    else if (action === 'quiet' || action === 'alwaysOnTop' || action === 'clickThrough') prefs[action] = !prefs[action];
    else if (action === 'settings') {
      if (desktop.miniPlayerMode) await desktop.setMiniMode(null);
      desktop.closeImmersive();
      await tauriSystemBridge.trayAction('show_main');
      await router.push({ name: 'desktop-settings', query: { cat: 'appearance', xiaoyu: Date.now().toString() } });
    } else if (action && typeof action === 'object') {
      if ('size' in action && sizes.includes(action.size)) prefs.size = action.size;
      if ('volumeDelta' in action && Number.isFinite(action.volumeDelta)) {
        desktop.setVolume(desktop.volume + Math.max(-.1, Math.min(.1, action.volumeDelta)));
        publish();
      }
    }
  }
  function failed() {
    if (disposed || !settings.xiaoyu.enabled) return;
    settings.xiaoyu.enabled = false;
    ui.showToast(tr('无法打开小羽，请重试', '無法開啟小羽，請重試', 'Could not open Xiaoyu. Try again.'));
  }

  watch(() => enabled.value && settings.xiaoyu.autoHide && !stageVisible.value,
    (monitor, _, cleanup) => {
      if (!monitor) { fullscreen.value = false; return; }
      let active = true;
      async function check() {
        const value = await tauriInvoke<boolean>('echo_sys_xiaoyu_fullscreen').catch(() => false);
        if (active) fullscreen.value = value;
      }
      void check();
      const id = setInterval(check, 1250);
      cleanup(() => { active = false; clearInterval(id); });
    });

  // Serialize native creation/teardown so a fast off/on cannot race a build.
  let pending = Promise.resolve();
  watch(() => enabled.value && {
    enabled: true, hidden: hidden.value, size: settings.xiaoyu.size,
    clickThrough: settings.xiaoyu.clickThrough, alwaysOnTop: settings.xiaoyu.alwaysOnTop,
  }, (next) => {
    const config = next || { ...settings.xiaoyu, enabled: false, hidden: true };
    pending = pending.then(async () => {
      await tauriInvoke('echo_sys_xiaoyu_configure', { config });
      publish();
    }).catch(failed);
  });
  watch(() => enabled.value && status.value, publish);

  onMounted(async () => {
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    try {
      const { emitTo, listen } = await import('@tauri-apps/api/event');
      if (disposed) return;
      send = snapshot => emitTo('xiaoyu', statusEvent, snapshot);
      unlisten = await listen<PetCommand>(commandEvent, event => void command(event.payload), { target: 'main' });
      if (disposed) unlisten();
      else started.value = true;
    } catch { failed(); }
  });
  onBeforeUnmount(() => {
    disposed = true;
    document.removeEventListener('visibilitychange', syncVisibility);
    unlisten?.();
    if (enabled.value) {
      const config = { ...settings.xiaoyu, enabled: false, hidden: true };
      void pending.then(() => tauriInvoke('echo_sys_xiaoyu_configure', { config })).catch(() => {});
    }
  });
}
