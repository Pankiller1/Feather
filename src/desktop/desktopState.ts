import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import type { PlaylistActionContext, Song } from '@/types/music';
import { echoPlayer, type DesktopAudioOutputDevice } from '@/native/echoPlayer';
import { isDesktopRuntime, isMacDesktopRuntime } from '@/platform/runtime';
import {
  tauriSystemBridge,
  type DesktopLyricsWindowState,
  type DesktopMiniMode,
  type DesktopWindowAction,
  type DesktopWindowState,
} from '@/platform/tauriBridges';

import type { BoxRect } from '@/utils/heroMorph';
import { clampMiniWidth, MINI_SIZE } from './miniSize';
import { isStageMode, type DesktopImmersiveMode } from './stageLayout';

const VOLUME_KEY = 'desktop.volume.v1';
const DEFAULT_VOLUME = 0.85;

function readVolume() {
  try {
    const saved = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? 'null');
    if (Number.isFinite(saved?.level) && saved.level > 0 && saved.level <= 1) {
      return { level: saved.level as number, muted: saved.muted === true };
    }
  } catch {
    // A damaged or unavailable local store must not prevent playback.
  }
  return { level: DEFAULT_VOLUME, muted: false };
}

export type DesktopInspectorTab = 'lyrics' | 'queue' | 'comments' | 'similar';
export type { DesktopImmersiveMode };
export type DesktopDockPopover = 'none' | 'audioFx' | 'playbackOptions' | 'connect' | 'more';

export function sanitizeDesktopImmersiveMode(mode: unknown): DesktopImmersiveMode {
  return isStageMode(mode) ? mode : 'studio';
}

export interface ExpandOriginRect extends BoxRect {
  borderRadiusPx?: number;
  metaRect?: BoxRect | null;
}

export interface DesktopContextMenuState {
  open: boolean;
  x: number;
  y: number;
  song: Song | null;
  songs: Song[];
  playlistContext: PlaylistActionContext | null;
  onDailyDislike?: (song: Song) => void;
}

export const useDesktopStore = defineStore('desktop', () => {
  const sidebarCollapsed = ref(false);
  const inspectorTab = ref<DesktopInspectorTab>('lyrics');
  const immersiveOpen = ref(false);
  const immersiveMode = ref<DesktopImmersiveMode>('studio');
  const expandOrigin = ref<ExpandOriginRect | null>(null);
  const similarSeedSong = ref<Song | null>(null);
  const commentsTargetSong = ref<Song | null>(null);
  const commandPaletteOpen = ref(false);
  const importModalOpen = ref(false);
  const diagnosticsModalOpen = ref(false);
  const activeDockPopover = ref<DesktopDockPopover>('none');
  const searchInputFocusedSeq = ref(0);
  const searchOpen = ref(false);
  const locateCurrentSeq = ref(0);
  const pageFilterFocusSeq = ref(0);
  const trayHintVisible = ref(false);
  const savedVolume = readVolume();
  const volume = ref(savedVolume.muted ? 0 : savedVolume.level);
  const muted = computed(() => volume.value === 0);
  let volumeBeforeMute = savedVolume.level;

  const windowState = ref<DesktopWindowState>({
    maximized: false,
    fullscreen: false,
    miniMode: null,
    platform: 'windows',
  });

  const isMac = computed(() => windowState.value.platform === 'macos' || isMacDesktopRuntime());
  // Search can borrow the full rail without changing the user's collapsed preference.
  const sidebarCompact = computed(() => sidebarCollapsed.value && !(isMac.value && searchOpen.value));
  // On macOS the library opens at full width. Lyrics and queue are available from the toolbar.
  const inspectorOpen = ref(!isMac.value && typeof window !== 'undefined' && window.innerWidth >= 1220);

  const miniPlayerMode = computed(() => Boolean(windowState.value.miniMode));
  const miniWidths = ref<Record<DesktopMiniMode, number>>({
    ipod: MINI_SIZE.ipod.initial, compact: MINI_SIZE.compact.initial,
  });
  const desktopLyricsState = ref<DesktopLyricsWindowState>({
    visible: false,
    locked: false,
  });

  const outputDevices = ref<DesktopAudioOutputDevice[]>([]);
  const loadingDevices = ref(false);

  const contextMenu = ref<DesktopContextMenuState>({
    open: false,
    x: 0,
    y: 0,
    song: null,
    songs: [],
    playlistContext: null,
  });

  // Drag-to-playlist state shared between DesktopSongTable and DesktopSidebar
  const draggingSongs = ref<Song[]>([]);
  const dragHoverPlaylistId = ref('');

  function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCompact.value;
    searchOpen.value = false;
  }

  function toggleInspector(tab: DesktopInspectorTab) {
    if (inspectorOpen.value && inspectorTab.value === tab) {
      inspectorOpen.value = false;
    } else {
      inspectorTab.value = tab;
      inspectorOpen.value = true;
    }
  }

  function openInspector(tab: DesktopInspectorTab) {
    inspectorTab.value = tab;
    inspectorOpen.value = true;
  }

  function closeInspector() {
    inspectorOpen.value = false;
  }

  function measureExpandOrigin(sourceEl?: HTMLElement | null, metaEl?: HTMLElement | null): ExpandOriginRect | null {
    if (typeof document === 'undefined') return null;
    const artEl = sourceEl || (document.querySelector('.dt-dock-art') as HTMLElement | null);
    if (!artEl) return null;
    const ar = artEl.getBoundingClientRect();
    if (ar.width < 8 || ar.height < 8) return null;
    const mEl = metaEl || (document.querySelector('.dt-dock-meta') as HTMLElement | null);
    let metaRect: BoxRect | null = null;
    if (mEl) {
      const mr = mEl.getBoundingClientRect();
      if (mr.width > 8 && mr.height > 8) {
        metaRect = { left: mr.left, top: mr.top, width: mr.width, height: mr.height };
      }
    }
    return {
      left: ar.left,
      top: ar.top,
      width: ar.width,
      height: ar.height,
      borderRadiusPx: 12,
      metaRect,
    };
  }

  function openSimilarForSong(song: Song | null) {
    if (song) {
      similarSeedSong.value = song;
    }
    inspectorTab.value = 'similar';
    inspectorOpen.value = true;
  }

  function openCommentsForSong(song: Song | null) {
    commentsTargetSong.value = song || null;
    inspectorTab.value = 'comments';
    inspectorOpen.value = true;
  }

  function resetCommentsTarget() {
    commentsTargetSong.value = null;
  }

  function openImmersive(
    mode?: DesktopImmersiveMode | string,
    sourceEl?: HTMLElement | null,
    metaEl?: HTMLElement | null,
  ) {
    if (mode !== undefined) {
      immersiveMode.value = sanitizeDesktopImmersiveMode(mode);
    }
    expandOrigin.value = measureExpandOrigin(sourceEl, metaEl);
    immersiveOpen.value = true;
  }

  function closeImmersive() {
    immersiveOpen.value = false;
  }

  function openCommandPalette() {
    commandPaletteOpen.value = true;
  }

  function closeCommandPalette() {
    commandPaletteOpen.value = false;
  }

  function toggleCommandPalette() {
    commandPaletteOpen.value = !commandPaletteOpen.value;
  }

  function openImportModal() {
    importModalOpen.value = true;
  }

  function closeImportModal() {
    importModalOpen.value = false;
  }

  function openDiagnosticsModal() {
    closeDockPopover();
    diagnosticsModalOpen.value = true;
  }

  function closeDiagnosticsModal() {
    diagnosticsModalOpen.value = false;
  }

  function toggleDockPopover(kind: Exclude<DesktopDockPopover, 'none'>) {
    activeDockPopover.value = activeDockPopover.value === kind ? 'none' : kind;
  }

  function closeDockPopover() {
    activeDockPopover.value = 'none';
  }

  function requestFocusSearch() {
    searchInputFocusedSeq.value += 1;
  }

  function requestLocateCurrentSong() {
    locateCurrentSeq.value += 1;
  }

  function requestFocusPageFilter() {
    pageFilterFocusSeq.value += 1;
  }

  async function resetDesktopLyricsPosition() {
    if (!isDesktopRuntime()) return;
    desktopLyricsState.value = await tauriSystemBridge
      .resetDesktopLyricsPosition()
      .catch(() => desktopLyricsState.value);
  }

  function openContextMenu(payload: {
    x: number;
    y: number;
    song: Song;
    songs?: Song[];
    playlistContext?: PlaylistActionContext | null;
    onDailyDislike?: (song: Song) => void;
  }) {
    const songs = payload.songs && payload.songs.length > 0 ? payload.songs : [payload.song];
    contextMenu.value = {
      open: true,
      x: payload.x,
      y: payload.y,
      song: payload.song,
      songs,
      playlistContext: payload.playlistContext ?? null,
      onDailyDislike: payload.onDailyDislike,
    };
  }

  function closeContextMenu() {
    if (contextMenu.value.open) {
      contextMenu.value = {
        ...contextMenu.value,
        onDailyDislike: undefined,
        open: false,
      };
    }
  }

  function beginDragSongs(songs: Song[]) {
    draggingSongs.value = songs;
    dragHoverPlaylistId.value = '';
  }

  function endDragSongs() {
    draggingSongs.value = [];
    dragHoverPlaylistId.value = '';
  }

  function setVolume(next: number) {
    if (!Number.isFinite(next)) return;
    volume.value = next <= 0.001 ? 0 : Math.min(1, next);
    if (!muted.value) volumeBeforeMute = volume.value;
    try {
      localStorage.setItem(VOLUME_KEY, JSON.stringify({ level: volumeBeforeMute, muted: muted.value }));
    } catch {
      // Keep the in-session controls working even when storage is unavailable.
    }
    void echoPlayer.setVolume(volume.value);
  }

  function adjustVolume(delta: number) {
    setVolume(volume.value + delta);
  }

  function toggleMute() {
    setVolume(muted.value ? volumeBeforeMute : 0);
  }

  async function refreshOutputDevices() {
    if (!isDesktopRuntime()) return;
    loadingDevices.value = true;
    try {
      outputDevices.value = await echoPlayer.listAudioOutputDevices();
    } finally {
      loadingDevices.value = false;
    }
  }

  async function selectOutputDevice(deviceId: string): Promise<boolean> {
    if (!isDesktopRuntime()) return false;
    const ok = await echoPlayer.setAudioOutputDevice(deviceId);
    if (ok) {
      await refreshOutputDevices();
    }
    return ok;
  }

  async function runWindowAction(action: DesktopWindowAction) {
    if (!isDesktopRuntime()) return;
    windowState.value = await tauriSystemBridge.windowAction(action).catch(() => windowState.value);
  }

  async function syncWindowState() {
    if (!isDesktopRuntime()) return;
    windowState.value = await tauriSystemBridge.getWindowState().catch(() => windowState.value);
    desktopLyricsState.value = await tauriSystemBridge.getDesktopLyricsState().catch(() => desktopLyricsState.value);
  }

  let switchingMiniMode = false;
  async function setMiniMode(mode: DesktopMiniMode | null) {
    if (switchingMiniMode || windowState.value.miniMode === mode) return;
    if (mode) {
      immersiveOpen.value = false;
      inspectorOpen.value = false;
    }
    if (!isDesktopRuntime()) {
      windowState.value.miniMode = mode;
      return;
    }
    switchingMiniMode = true;
    try {
      const alwaysOnTop = mode === 'compact' || (mode === 'ipod' && useSettingsStore().desktopIpodAlwaysOnTop);
      windowState.value = await tauriSystemBridge.setMiniMode(mode, alwaysOnTop).catch(() => windowState.value);
    } finally {
      switchingMiniMode = false;
    }
  }

  async function toggleMiniMode() {
    await setMiniMode(miniPlayerMode.value ? null : 'compact');
  }

  function resizeMini(mode: DesktopMiniMode, width: number, finished = true) {
    if (windowState.value.miniMode !== mode) return;
    const next = clampMiniWidth(mode, width);
    if (!isDesktopRuntime()) {
      miniWidths.value[mode] = next;
      return;
    }
    // The webview resize event supplies the actual size, including DPI rounding.
    void tauriSystemBridge.resizeMini(mode, next, finished).catch(() => {});
  }

  function zoomMini(step: -1 | 0 | 1) {
    const mode = windowState.value.miniMode;
    if (!mode) return;
    const size = MINI_SIZE[mode];
    resizeMini(mode, step === 0 ? size.initial : miniWidths.value[mode] + step * size.step);
  }

  async function setDesktopLyricsVisible(visible: boolean) {
    if (!isDesktopRuntime()) {
      desktopLyricsState.value = { ...desktopLyricsState.value, visible };
      return;
    }
    desktopLyricsState.value = await tauriSystemBridge
      .toggleDesktopLyrics(visible)
      .catch(() => desktopLyricsState.value);
  }

  async function toggleDesktopLyrics() {
    await setDesktopLyricsVisible(!desktopLyricsState.value.visible);
  }

  async function setDesktopLyricsLocked(locked: boolean) {
    if (!isDesktopRuntime()) {
      desktopLyricsState.value = { ...desktopLyricsState.value, locked };
      return;
    }
    desktopLyricsState.value = await tauriSystemBridge
      .setDesktopLyricsLocked(locked)
      .catch(() => desktopLyricsState.value);
  }

  return {
    isMac,
    sidebarCollapsed,
    sidebarCompact,
    inspectorOpen,
    inspectorTab,
    immersiveOpen,
    immersiveMode,
    expandOrigin,
    similarSeedSong,
    commentsTargetSong,
    commandPaletteOpen,
    importModalOpen,
    diagnosticsModalOpen,
    activeDockPopover,
    searchInputFocusedSeq,
    searchOpen,
    locateCurrentSeq,
    pageFilterFocusSeq,
    trayHintVisible,
    volume,
    muted,
    windowState,
    miniPlayerMode,
    miniWidths,
    resizeMini,
    zoomMini,
    desktopLyricsState,
    outputDevices,
    loadingDevices,
    contextMenu,
    draggingSongs,
    dragHoverPlaylistId,
    toggleSidebar,
    toggleInspector,
    openInspector,
    closeInspector,
    openSimilarForSong,
    openCommentsForSong,
    resetCommentsTarget,
    openCommandPalette,
    closeCommandPalette,
    toggleCommandPalette,
    openImmersive,
    closeImmersive,
    openImportModal,
    closeImportModal,
    openDiagnosticsModal,
    closeDiagnosticsModal,
    toggleDockPopover,
    closeDockPopover,
    requestFocusSearch,
    requestLocateCurrentSong,
    requestFocusPageFilter,
    resetDesktopLyricsPosition,
    openContextMenu,
    closeContextMenu,
    beginDragSongs,
    endDragSongs,
    setVolume,
    adjustVolume,
    toggleMute,
    refreshOutputDevices,
    selectOutputDevice,
    runWindowAction,
    syncWindowState,
    setMiniMode,
    toggleMiniMode,
    setDesktopLyricsVisible,
    toggleDesktopLyrics,
    setDesktopLyricsLocked,
  };
});
