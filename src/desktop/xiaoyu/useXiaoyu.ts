import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useSettingsStore } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { isDesktopRuntime, tauriInvoke } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import { useI18n } from '@/i18n';
import { prepareStageCues } from '@/utils/stageCues';
import { useDesktopStore } from '../desktopState';
import { useDesktopText } from '../desktopText';
import { provideScrubPreview } from '../useScrubPreview';
import {
  announcementEvent, bedtimeAt, commandEvent, coverTint, daylightAt, isVocalLine, reactionEvent, sizes,
  songPartAt, statusEvent, type CompanionStatus, type PetCommand,
} from './companion';
import { useSongReactions } from './useSongReactions';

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
  const active = computed(() => enabled.value && !hidden.value && !settings.xiaoyu.quiet);
  const scrub = provideScrubPreview();
  const daylight = ref(daylightAt(new Date().getHours()));
  watch(enabled, (on, _, cleanup) => {
    if (!on) return;
    const update = () => { daylight.value = daylightAt(new Date().getHours()); };
    update();
    const timer = setInterval(update, 60_000);
    cleanup(() => clearInterval(timer));
  });
  const duration = computed(() => player.durationMs || (player.currentSong?.duration || 0) * 1000);
  const vocals = computed(() => prepareStageCues(player.lyrics.lines, player.currentSong?.title,
    player.currentSong?.artist).filter(isVocalLine));
  // Keep the playback clock in this window. Publish only part changes and
  // countdown milestones, even while receiving frequent position updates.
  const part = computed(() => {
    const song = player.currentSong;
    if (!active.value || !song || !player.isPlaying || player.isBuffering) return 'music';
    const offset = settings.getLyricOffset(song.hash?.toLowerCase() || song.id);
    return songPartAt(vocals.value, player.climaxRange, player.currentTimeMs, duration.value, offset);
  });
  const bedtime = computed(() => player.sleepTimerMode === 'off' ? 'off' :
    bedtimeAt(player.sleepTimerMode, player.sleepRemainingSec, duration.value, player.currentTimeMs));
  const tint = computed(() => coverTint(player.currentSong?.coverUrl, player.paletteCoverUrl, player.palette));
  const status = computed<CompanionStatus>(() => ({
    settings: { ...settings.xiaoyu }, locale: effectiveLocale.value,
    playing: player.isPlaying && !player.isBuffering, volume: desktop.volume,
    hidden: hidden.value, part: part.value, scrub: active.value ? scrub.value : null,
    bedtime: bedtime.value, daylight: daylight.value, tint: tint.value,
  }));

  let disposed = false;
  let unlisten: (() => void) | undefined;
  let send: typeof import('@tauri-apps/api/event').emitTo | undefined;
  function publish() {
    if (enabled.value) void send?.('xiaoyu', statusEvent, status.value).catch(() => {});
  }
  function announceCurrent() {
    const song = player.currentSong;
    if (active.value && settings.xiaoyu.announce && song?.title) {
      void send?.('xiaoyu', announcementEvent, { title: song.title, artist: song.artist }).catch(() => {});
      return true;
    }
    return false;
  }
  // An explicit first selection has no previous track. Restoring a queue
  // or turning on the pet during playback must remain silent.
  player.$onAction(({ name, args }) => {
    if (name === 'playQueue' && args[3]?.autoPlay === false) return;
    if ((name === 'playSong' || name === 'playQueue') && !player.currentSong && active.value) {
      queueMicrotask(() => { if (!disposed) announceCurrent(); });
    }
  });
  useSongReactions(() => active.value, kind => {
    if (kind === 'switch' && announceCurrent()) return;
    void send?.('xiaoyu', reactionEvent, kind).catch(() => {});
  });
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
      await router.push({ name: 'desktop-settings', query: { cat: 'personalization', xiaoyu: Date.now().toString() } });
    } else if (action && typeof action === 'object') {
      if ('size' in action && sizes.includes(action.size)) prefs.size = action.size;
      if ('volumeDelta' in action && Number.isFinite(action.volumeDelta)) {
        const previous = desktop.volume;
        desktop.setVolume(previous + Math.max(-.1, Math.min(.1, action.volumeDelta)));
        // The status watcher handles changes. Echo a clamped value only
        // when the wheel is already at the upper or lower limit.
        if (desktop.volume === previous) publish();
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
    announce: settings.xiaoyu.announce && !settings.xiaoyu.quiet,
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
      send = emitTo;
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
