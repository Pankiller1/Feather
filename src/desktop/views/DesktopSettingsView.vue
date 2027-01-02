<script setup lang="ts">
import { canUseKugou } from '@/services/providers/context';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconSearch from '@iconify/icons-tabler/search';
import iconX from '@iconify/icons-tabler/x';
import iconPalette from '@iconify/icons-tabler/palette';
import iconAppWindow from '@iconify/icons-tabler/app-window';
import iconPlayerPlay from '@iconify/icons-tabler/player-play';
import iconAdjustments from '@iconify/icons-tabler/adjustments';
import iconMusic from '@iconify/icons-tabler/music';
import iconFeather from '@iconify/icons-tabler/feather';
import iconPuzzle from '@iconify/icons-tabler/puzzle';
import iconDatabase from '@iconify/icons-tabler/database';
import iconInfoCircle from '@iconify/icons-tabler/info-circle';
import DesktopAbout from '../components/DesktopAbout.vue';
import XiaoyuPreview from '../xiaoyu/XiaoyuPreview.vue';
import XiaoyuSettings from '../xiaoyu/XiaoyuSettings.vue';
import iconCheck from '@iconify/icons-tabler/check';
import iconChevronDown from '@iconify/icons-tabler/chevron-down';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconFolderOpen from '@iconify/icons-tabler/folder-open';
import iconTrash from '@iconify/icons-tabler/trash';
import iconDownload from '@iconify/icons-tabler/download';
import iconCopy from '@iconify/icons-tabler/copy';
import iconMinus from '@iconify/icons-tabler/minus';
import iconPlus from '@iconify/icons-tabler/plus';
import iconUpload from '@iconify/icons-tabler/upload';
import iconShieldCheck from '@iconify/icons-tabler/shield-check';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import IntelligenceSettings from '../ai/IntelligenceSettings.vue';
import iconPictureInPicture from '@iconify/icons-tabler/picture-in-picture';
import iconClipboardText from '@iconify/icons-tabler/clipboard-text';
import type { AudioQuality } from '@/types/music';
import {
  EQ_BAND_LABELS,
  EQ_PRESET_BANDS,
  type EqPresetId,
} from '@/constants/audioEq';
import { SONG_EFFECT_OPTIONS, type SongEffectId } from '@/constants/songEffects';
import {
  useSettingsStore,
  sanitizeAppIcon,
  type AccentThemeMode,
  type AppearanceMode,
  type AppLocale,
  type AudioCacheLimitMb,
  type DesktopFontPreset,
  type DesktopLyricsColorPreset,
  type LiquidGlassPreset,
} from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import { usePluginsStore } from '@/stores/plugins';
import { useStatsStore } from '@/stores/stats';
import { useUiStore } from '@/stores/ui';
import { useI18n } from '@/i18n';
import { echoPlayer, type AudioCacheStats } from '@/native/echoPlayer';
import { echoSystem, type SnapshotCacheStats } from '@/native/echoSystem';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import { isDesktopRuntime, isMacDesktopRuntime } from '@/platform/runtime';
import { useDesktopStore } from '@/desktop/desktopState';
import {
  exportLocalBackupJson,
  parsePureToneBackupJson,
  restoreLocalBackupJson,
} from '@/services/backup/backupService';
import { useDesktopNavItems } from '../useDesktopNavItems';
import DesktopSidebarLayout from '../components/DesktopSidebarLayout.vue';
import DesktopStageLayout from '../components/DesktopStageLayout.vue';
import { useDesktopText } from '../desktopText';
import { useDesktopQuality } from '../useDesktopQuality';
import DesktopSegmentedGlider from '../components/DesktopSegmentedGlider.vue';
import { appIcons } from '../appIcons';
import AudioSourcePriorityCard from '@/components/AudioSourcePriorityCard.vue';
import { getDesktopVisibleInstalledPlugins } from '../desktopPlugins';
import {
  DEFAULT_DESKTOP_SHORTCUTS,
  formatComboDisplay,
  formatKeyboardEventToCombo,
  type DesktopShortcutActionId,
} from '../useDesktopShortcuts';
import {
  buildSettingIndex,
  findSettingTargets,
  type SettingCategory as CategoryId,
  type SettingTarget,
} from '../desktopSettingSearch';

const VALID_CATEGORIES = new Set<CategoryId>([
  'appearance',
  'window',
  'playback',
  'eq',
  'lyrics',
  'personalization',
  'ai',
  'storage',
  'about',
]);

const LEGACY_CATEGORY_ALIASES: Record<string, CategoryId> = {
  typography: 'appearance',
  shortcuts: 'window',
  engine: 'playback',
};

const route = useRoute();
const router = useRouter();
const settings = useSettingsStore();
const player = usePlayerStore();
const pluginsStore = usePluginsStore();
const stats = useStatsStore();
const ui = useUiStore();
const desktop = useDesktopStore();
const { t, effectiveLocale } = useI18n();

const activeCategory = ref<CategoryId>('appearance');
const searchQuery = ref('');
const searchInput = ref<HTMLInputElement | null>(null);
const settingsRoot = ref<HTMLElement | null>(null);
const engineExpanded = ref(false);
const deviceMenuOpen = ref(false);
const importInputRef = ref<HTMLInputElement | null>(null);

const audioCacheStats = ref<AudioCacheStats>({
  usedBytes: 0,
  maxBytes: 2048 * 1024 * 1024,
  maxMb: 2048,
});
const snapshotStats = ref<SnapshotCacheStats>({
  usedBytes: 0,
  playlistCount: 0,
});
const cleaningAudio = ref(false);
const cleaningSnapshot = ref(false);

// Backup Center state
const exportingBackup = ref(false);
const restoringBackup = ref(false);
const pasteBackupJson = ref('');
const backupStatusNotice = ref<{ tone: 'success' | 'error'; text: string } | null>(null);

watch(
  () => route.query.cat,
  (rawCat) => {
    const val = String(rawCat || '').trim();
    if (!val) return;
    if (val === 'plugins' && canUseKugou()) {
      void router.replace('/desktop/plugins');
      return;
    }
    if (val === 'engine') engineExpanded.value = true;
    const mapped = LEGACY_CATEGORY_ALIASES[val] || (val as CategoryId);
    if (VALID_CATEGORIES.has(mapped)) {
      activeCategory.value = mapped;
      searchQuery.value = '';
    }
  },
  { immediate: true },
);

onMounted(() => {
  void refreshCacheStats();
  void desktop.refreshOutputDevices();
});

async function refreshCacheStats() {
  const [ac, sc] = await Promise.all([
    echoPlayer.getAudioCacheStats().catch(() => audioCacheStats.value),
    echoSystem.getSnapshotCacheStats().catch(() => snapshotStats.value),
  ]);
  audioCacheStats.value = ac;
  snapshotStats.value = sc;
}

// macOS Sequoia / Tahoe settings categories
const categories = computed<
  Array<{ id: CategoryId; label: string; icon: any; gradient: string; keywords: string }>
>(() => [
  {
    id: 'appearance',
    label: t('desktop.settings.catAppearance'),
    icon: iconPalette,
    gradient: 'linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%)',
    keywords:
      'theme dark light glass liquid frosted sidebar pin accent indigo red scale zoom language ambient hotwords font family pingfang source han harmony lxgw 主题 浅色 深色 液态玻璃 侧边栏 固定 强调色 语言 缩放 热搜 字体 排版 苹方 思源 鸿蒙',
  },
  {
    id: 'window',
    label: t('desktop.settings.catWindow'),
    icon: iconAppWindow,
    gradient: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
    keywords:
      'tray close minimize fullscreen titlebar mini shortcut hotkey keybind space ctrl locate zoom 托盘 窗口 全屏 迷你模式 快捷键 热键 定位 缩放',
  },
  {
    id: 'playback',
    label: t('desktop.settings.catPlayback'),
    icon: iconPlayerPlay,
    gradient: 'linear-gradient(135deg, #fa2d48 0%, #f97316 100%)',
    keywords:
      'quality flac 320 double click transition gapless fade loudness lufs gain spectrum rust symphonia cpal wasapi device output dac 音质 双击 过渡 淡入淡出 无缝 响度 增益 频谱 音频引擎 声卡 输出设备',
  },
  {
    id: 'eq',
    label: t('desktop.settings.catEq'),
    icon: iconAdjustments,
    gradient: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
    keywords: 'equalizer eq 10-band preset bass rock jazz song effect spatial 均衡器 预设 歌曲音效 空间音效',
  },
  {
    id: 'lyrics',
    label: t('desktop.settings.catLyrics'),
    icon: iconMusic,
    gradient: 'linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)',
    keywords: 'lyrics karaoke translation floating desktop window lock dual line color 歌词 逐字 翻译 桌面歌词 悬浮 双行',
  },
  {
    id: 'personalization',
    label: t('desktop.settings.catPersonalization'),
    icon: iconFeather,
    gradient: 'linear-gradient(135deg, #14b8a6, #0284c7)',
    keywords: 'personalization xiaoyu desktop pet immersive stage 个性化 個人化 小羽 桌宠 沉浸舞台 快捷切换',
  },
  {
    id: 'ai',
    label: layoutText('智能服务', '智慧服務', 'AI services'),
    icon: iconSparkles,
    gradient: 'linear-gradient(135deg, #476ef7, #6e32b8)',
    keywords: 'AI OpenCode API Key 智能服务 大模型 一句话听歌 歌单整理师 曲风 歌词翻译 歌詞翻譯 lyric translation 昨日回响 音乐杂志',
  },
  {
    id: 'storage',
    label: t('desktop.settings.catStorage'),
    icon: iconDatabase,
    gradient: 'linear-gradient(135deg, #f97316 0%, #d97706 100%)',
    keywords: 'cache folder clean snapshot backup export import restore json paste limit 缓存 上限 清理 备份 导出 导入 还原 粘贴',
  },
  {
    id: 'about',
    label: t('desktop.settings.catAbout'),
    icon: iconInfoCircle,
    gradient: 'linear-gradient(135deg, #68a4ff, #405bd7)',
    keywords: 'about feather',
  },
]);

const normalizedSearch = computed(() => searchQuery.value.trim().toLowerCase());

function shows(id: CategoryId): boolean {
  return !normalizedSearch.value && activeCategory.value === id;
}

const themeOptions = computed(() => [
  { id: 'system' as AppearanceMode, label: t('desktop.settings.themeSystem') },
  { id: 'light' as AppearanceMode, label: t('desktop.settings.themeLight') },
  { id: 'dark' as AppearanceMode, label: t('desktop.settings.themeDark') },
]);

const layoutText = useDesktopText();
const appIconOptions = computed(() => [
  { id: 'black-yellow', label: layoutText('黑黄', '黑黃', 'Black & Yellow'), image: appIcons['black-yellow'] },
  { id: 'white-red', label: layoutText('白红', '白紅', 'White & Red'), image: appIcons['white-red'] },
]);
const liquidGlassOptions = computed(() => [
  { id: 'off', label: t('settings.glassPresetOff') },
  { id: 'frosted', label: layoutText('柔和磨砂', '柔和磨砂', 'Soft Frost') },
  { id: 'liquid', label: layoutText('液态玻璃', '液態玻璃', 'Liquid Glass') },
]);

const navItems = useDesktopNavItems();
const sidebarCustomizableItems = computed(() => [
  ...navItems.value,
  { id: 'playlists', label: t('desktop.nav.playlists'), locked: false },
]);

const accentOptions = computed(() => [
  {
    id: 'dynamic' as AccentThemeMode,
    label: t('desktop.settings.accentDynamic'),
    dotStyle: 'background: conic-gradient(from 45deg, #3456be, #fa2d48, #34d399, #f59e0b, #3456be)',
  },
  {
    id: 'apple-music-red' as AccentThemeMode,
    label: t('desktop.settings.accentAppleRed'),
    dotStyle: 'background: #FA2D48',
  },
  {
    id: 'moonlit-indigo' as AccentThemeMode,
    label: t('desktop.settings.accentMoonlit'),
    dotStyle: 'background: #3456BE',
  },
]);

const localeOptions = computed(() => [
  { id: 'system' as AppLocale, label: t('settings.lang.system') },
  { id: 'zh-CN' as AppLocale, label: t('settings.lang.zhCN') },
  { id: 'zh-TW' as AppLocale, label: t('settings.lang.zhTW') },
  { id: 'en' as AppLocale, label: 'English' },
]);

const fontOptions = computed<Array<{ id: DesktopFontPreset; label: string; previewFont: string }>>(() => [
  { id: 'system', label: t('desktop.settings.fontSystem'), previewFont: 'system-ui, "Segoe UI", sans-serif' },
  { id: 'pingfang', label: t('desktop.settings.fontPingfang'), previewFont: '"PingFang SC", "SF Pro Display", sans-serif' },
  { id: 'source-han', label: t('desktop.settings.fontSourceHan'), previewFont: '"Source Han Sans SC", "Noto Sans SC", sans-serif' },
  { id: 'harmony', label: t('desktop.settings.fontHarmony'), previewFont: '"HarmonyOS Sans SC", sans-serif' },
  { id: 'lxgw', label: t('desktop.settings.fontLxgw'), previewFont: '"LXGW WenKai", serif' },
]);

const { preferenceLabel, qualityOptions: streamingQualities } = useDesktopQuality();
const qualityOptions = computed(() => [...streamingQualities.value].reverse());

function setPreferredQuality(quality: AudioQuality) {
  if (canUseKugou()) settings.quality = quality;
  else player.selectQualityForCurrentTrack(quality);
}

const eqPresetList = computed<Array<{ id: Exclude<EqPresetId, 'custom'>; label: string }>>(() =>
  (Object.keys(EQ_PRESET_BANDS) as Array<Exclude<EqPresetId, 'custom'>>).map((id) => ({
    id,
    label: t(`settings.eq.${id}` as any),
  })),
);

const lyricsColorOptions = computed<Array<{ id: DesktopLyricsColorPreset; label: string; dot: string }>>(() => [
  { id: 'dynamic', label: t('desktop.settings.lyricsColorDynamic'), dot: 'var(--accent)' },
  { id: 'white', label: t('desktop.settings.lyricsColorWhite'), dot: '#f8fafc' },
  { id: 'gold', label: t('desktop.settings.lyricsColorGold'), dot: '#fbbf24' },
  { id: 'cyan', label: t('desktop.settings.lyricsColorCyan'), dot: '#38bdf8' },
]);

const cacheCapOptions = computed<Array<{ mb: AudioCacheLimitMb; label: string }>>(() => [
  { mb: 500, label: '500 MB' },
  { mb: 1024, label: '1 GB' },
  { mb: 2048, label: '2 GB' },
  { mb: 4096, label: '4 GB' },
  { mb: 0, label: t('desktop.settings.unlimited') },
]);

// Visual storage bar metrics
function formatStorageBytes(bytes: number): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2).replace(/\.00$/, '.0')} GB`;
}

const totalUsedBytes = computed(() => Math.max(0, audioCacheStats.value.usedBytes + snapshotStats.value.usedBytes));
const cacheLimitLabel = computed(() => {
  if (settings.audioCacheMaxMb === 0) return t('desktop.settings.unlimited');
  return formatStorageBytes(settings.audioCacheMaxMb * 1024 * 1024);
});
const storageBarPct = computed(() => {
  const capBytes =
    settings.audioCacheMaxMb > 0
      ? settings.audioCacheMaxMb * 1024 * 1024
      : Math.max(totalUsedBytes.value * 1.5, 512 * 1024 * 1024);
  const audioPct = Math.min(100, (audioCacheStats.value.usedBytes / Math.max(1, capBytes)) * 100);
  const snapPct = Math.min(100 - audioPct, (snapshotStats.value.usedBytes / Math.max(1, capBytes)) * 100);
  return {
    audio: audioCacheStats.value.usedBytes > 0 ? Math.max(2, audioPct) : 0,
    snapshot: snapshotStats.value.usedBytes > 0 ? Math.max(1.5, snapPct) : 0,
  };
});

// Backup summary metrics & live JSON validation
const backupSummary = computed(() => ({
  totalPlays: stats.totalPlays || 0,
  totalMinutes: Math.max(0, Math.round((stats.totalSeconds || 0) / 60)),
  settingsKeys: Object.keys(settings.exportSnapshot()).length,
  trackedSongs: Object.keys(stats.exportSnapshot().songs || {}).length,
}));

const pasteBackupValidation = computed(() => {
  const raw = pasteBackupJson.value.trim();
  if (!raw) return null;
  try {
    const parsed = parsePureToneBackupJson(raw);
    return {
      valid: true as const,
      app: parsed.app,
      exportedAt: parsed.exportedAt ? parsed.exportedAt.slice(0, 19).replace('T', ' ') : '',
      plays: Number(parsed.stats.totalPlays || 0),
      pinnedCount: Object.keys(parsed.pinnedSources || {}).length,
    };
  } catch (err: any) {
    return {
      valid: false as const,
      error: err?.message || t('desktop.settings.backupInvalidJson'),
    };
  }
});

const selectedOutputDeviceLabel = computed(() => {
  const found = desktop.outputDevices.find((d) => d.isSelected);
  return found?.name || t('desktop.dock.outputDefault');
});

interface EditableShortcutRow {
  id: DesktopShortcutActionId;
  label: string;
  combo: string;
  displayKey: string;
  isCustom: boolean;
}

const recordingActionId = ref<DesktopShortcutActionId | null>(null);

const shortcutItems = computed<EditableShortcutRow[]>(() => {
  const rows: Array<{ id: DesktopShortcutActionId; label: string }> = [
    { id: 'togglePlay', label: t('desktop.settings.scSpace') },
    { id: 'seekBackward', label: `${t('desktop.settings.scSeek')} (-5s)` },
    { id: 'seekForward', label: `${t('desktop.settings.scSeek')} (+5s)` },
    { id: 'previous', label: t('desktop.dock.prev') },
    { id: 'next', label: t('desktop.dock.next') },
    { id: 'volumeUp', label: `${t('desktop.dock.volume')} +` },
    { id: 'volumeDown', label: `${t('desktop.dock.volume')} -` },
    { id: 'locateCurrent', label: t('desktop.settings.scLocate') },
    { id: 'toggleDesktopLyrics', label: t('desktop.settings.scLyrics') },
    { id: 'toggleMute', label: t('desktop.settings.scMute') },
    { id: 'focusSearch', label: t('desktop.settings.scSearch') },
    { id: 'focusPageFilter', label: t('desktop.hero.searchList') },
    { id: 'toggleFullscreen', label: t('desktop.settings.scFullscreen') },
  ];
  return rows.map((r) => {
    const customCombo = settings.desktopCustomShortcuts[r.id];
    const effective = customCombo || DEFAULT_DESKTOP_SHORTCUTS[r.id];
    return {
      id: r.id,
      label: r.label,
      combo: effective,
      displayKey: formatComboDisplay(effective, desktop.isMac),
      isCustom: Boolean(customCombo && customCombo !== DEFAULT_DESKTOP_SHORTCUTS[r.id]),
    };
  });
});

const settingIndex = computed(() => buildSettingIndex({
  locale: effectiveLocale.value,
  mac: isMacDesktopRuntime(),
  shortcuts: shortcutItems.value,
  options: {
    themeMode: themeOptions.value.map((option) => option.label),
    appIcon: appIconOptions.value.map((option) => option.label),
    accentColor: accentOptions.value.map((option) => option.label),
    language: localeOptions.value.map((option) => option.label),
    glass: liquidGlassOptions.value.map((option) => option.label),
    sidebar: [
      ...sidebarCustomizableItems.value.map(item => item.label),
      ...(canUseKugou() ? [t('desktop.nav.pinnedPlugins')] : []),
    ],
    fontFamily: fontOptions.value.map((option) => option.label),
    qualityTitle: [
      canUseKugou() ? t('desktop.settings.qualityTitle') : preferenceLabel.value,
      ...qualityOptions.value.map((option) => option.label),
    ],
    doubleClickAction: [t('desktop.settings.dblPlayAll'), t('desktop.settings.dblInsertSingle')],
    transitionMode: [t('desktop.settings.transOff'), t('desktop.settings.transGapless')],
    catEngine: [t('desktop.settings.engineCardTitle')],
    outputDevice: desktop.outputDevices.map((device) => device.name),
    eqPresetLabel: eqPresetList.value.map((option) => option.label),
    songEffectsQuick: SONG_EFFECT_OPTIONS.map((option) => option.label),
    lyricMode: [t('desktop.settings.lyricLine'), t('desktop.settings.lyricKaraoke')],
    floatingLyrics: [t('desktop.settings.lyricsResetPos'), t('desktop.settings.lockLyrics')],
    lyricsColor: lyricsColorOptions.value.map((option) => option.label),
    audioCache: [t('desktop.settings.openCacheDir'), t('desktop.settings.clean')],
    cacheLimit: cacheCapOptions.value.map((option) => option.label),
    backupCenterTitle: [t('desktop.settings.backupTitle')],
  },
}));

const searchResults = computed<SettingTarget[]>(() => {
  const q = normalizedSearch.value;
  if (!q) return [];
  const results = findSettingTargets(settingIndex.value, q)
    .filter(item => canUseKugou() ? item.id !== 'neteaseReporting' : !['sources', 'songEffectsQuick', 'autoKugouVip'].includes(item.id))
    .map(item => !canUseKugou() && item.id === 'qualityTitle' ? { ...item, label: preferenceLabel.value } : item);
  if (results.length) return results;
  return categories.value.filter((c) => c.label.toLowerCase().includes(q) || c.keywords.includes(q))
    .map((c) => ({ category: c.id, id: '', label: c.label, keywords: '' }));
});

async function toggleReporting() {
  try {
    await player.toggleNeteaseReporting();
  } catch {
    ui.showToast(layoutText('无法保存播放记录上报设置，请重试', '無法儲存播放紀錄回報設定，請重試', 'Could not save the reporting preference. Try again.'));
  }
}

async function revealSetting(result: SettingTarget) {
  searchQuery.value = '';
  activeCategory.value = result.category;
  deviceMenuOpen.value = false;
  if (result.id === 'catEngine' || result.id === 'outputDevice') engineExpanded.value = true;
  await nextTick();
  const root = settingsRoot.value;
  if (!root) return;
  if (!result.id) {
    root.scrollTop = 0;
    return;
  }

  // When leveling is off, take the user to its switch without changing their audio.
  const target = result.id === 'lufs' && !settings.volumeLeveling ? 'loudnessTitle' : result.id;
  const selector = target === 'sidebar' ? '[data-settings-sidebar-customizer]' : `[data-setting="${target}"]`;
  const row = root.querySelector<HTMLElement>(selector);
  if (!row) return;
  const motion = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  row.scrollIntoView({ block: 'center', behavior: motion ? 'smooth' : 'auto' });
  row.classList.add('dt-setting-found');
  // Focus the match itself. Some groups start with a reset or export action.
  if (!row.matches('button')) row.tabIndex = -1;
  row.focus({ preventScroll: true });
}

watch(() => route.query.xiaoyu, value => {
  if (!value) return;
  const pet = settingIndex.value.find(item => item.id === 'xiaoyu');
  if (pet) void revealSetting(pet);
}, { immediate: true });

function onResultKeydown(event: KeyboardEvent) {
  const button = event.currentTarget as HTMLButtonElement;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? button.nextElementSibling : button.previousElementSibling;
    if (next instanceof HTMLElement) next.focus();
    else if (event.key === 'ArrowUp') searchInput.value?.focus();
  } else if (event.key === 'Escape') {
    event.stopPropagation();
    searchInput.value?.focus();
  }
}

function onSearchKeydown(event: KeyboardEvent) {
  if (event.isComposing || !normalizedSearch.value) return;
  if (event.key === 'Escape') {
    event.stopPropagation();
    searchQuery.value = '';
  } else if (event.key === 'Enter' && searchResults.value.length) {
    event.preventDefault();
    void revealSetting(searchResults.value[0]);
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    settingsRoot.value?.querySelector<HTMLButtonElement>('[data-settings-result]')?.focus();
  }
}

watch(() => desktop.pageFilterFocusSeq, () => {
  searchInput.value?.focus();
  searchInput.value?.select();
});

const hasCustomShortcuts = computed(() => Object.keys(settings.desktopCustomShortcuts || {}).length > 0);
const desktopInstalledPlugins = computed(() => getDesktopVisibleInstalledPlugins(pluginsStore.installed));

function stopRecordingShortcut() {
  recordingActionId.value = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onRecordKeydown, true);
  }
}

function onRecordKeydown(e: KeyboardEvent) {
  const targetId = recordingActionId.value;
  if (!targetId) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') {
    stopRecordingShortcut();
    return;
  }
  const combo = formatKeyboardEventToCombo(e);
  if (!combo) return;

  const conflicting = shortcutItems.value.find(
    (item) => item.id !== targetId && item.combo.toLowerCase() === combo.toLowerCase(),
  );
  if (conflicting) {
    const prevCombo = shortcutItems.value.find((item) => item.id === targetId)?.combo || '';
    if (prevCombo && prevCombo !== combo) {
      settings.setDesktopShortcut(conflicting.id, prevCombo);
    } else {
      settings.setDesktopShortcut(conflicting.id, '');
    }
    ui.showToast(
      t('desktop.settings.shortcutConflict', {
        combo: formatComboDisplay(combo, desktop.isMac),
        action: conflicting.label,
      }),
    );
  } else {
    ui.showToast(t('desktop.settings.shortcutSaved', { combo: formatComboDisplay(combo, desktop.isMac) }));
  }

  settings.setDesktopShortcut(targetId, combo === DEFAULT_DESKTOP_SHORTCUTS[targetId] ? '' : combo);
  stopRecordingShortcut();
}

function startRecordingShortcut(id: DesktopShortcutActionId) {
  if (recordingActionId.value === id) {
    stopRecordingShortcut();
    return;
  }
  stopRecordingShortcut();
  recordingActionId.value = id;
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onRecordKeydown, true);
  }
}

function resetAllShortcuts() {
  stopRecordingShortcut();
  settings.resetDesktopShortcuts();
  ui.showToast(t('desktop.settings.shortcutResetToast'));
}

onUnmounted(() => {
  stopRecordingShortcut();
});

// Live Preview #2: Smooth Bezier SVG Frequency Curve across 10 EQ bands
const eqSvgCurve = computed(() => {
  const width = 560;
  const height = 84;
  const padX = 18;
  const bands = settings.eqBands || [];
  const count = Math.max(1, bands.length);
  const pts = bands.map((db, idx) => {
    const x = padX + ((width - padX * 2) * idx) / Math.max(1, count - 1);
    const clamped = Math.max(-12, Math.min(12, Number(db || 0)));
    const y = height / 2 - (clamped / 12) * (height / 2 - 10);
    return { x, y };
  });
  if (!pts.length) return { line: '', area: '', pts: [] as Array<{ x: number; y: number }> };
  let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    line += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  const area = `${line} L ${last.x.toFixed(1)} ${height} L ${pts[0].x.toFixed(1)} ${height} Z`;
  return { line, area, pts };
});

// Live Preview #3: Floating Desktop Lyrics Sample Text & Style
const liveLyricsPreviewText = computed(() => {
  if (player.currentSong?.title) {
    return `${player.currentSong.title} — ${player.currentSong.artist}`;
  }
  return t('app.slogan');
});

const liveLyricsPreviewColor = computed(() => {
  if (settings.desktopLyricsColor === 'gold') return '#fbbf24';
  if (settings.desktopLyricsColor === 'cyan') return '#38bdf8';
  if (settings.desktopLyricsColor === 'white') return '#f8fafc';
  return 'var(--accent)';
});

const liveLyricsFontClass = computed(() => {
  if (settings.lyricFontSize === 'xlarge') return 'text-[19px]';
  if (settings.lyricFontSize === 'large') return 'text-[16px]';
  return 'text-[14px]';
});

function onEqBandWheel(index: number, e: WheelEvent) {
  const cur = settings.eqBands[index] ?? 0;
  const delta = e.deltaY < 0 ? 1 : -1;
  settings.setEqBandGain(index, Math.max(-12, Math.min(12, cur + delta)));
}

function onEqBandClickOrDrag(index: number, e: PointerEvent) {
  const track = e.currentTarget as HTMLElement | null;
  if (!track) return;
  track.setPointerCapture?.(e.pointerId);
  const updateFromClientY = (clientY: number) => {
    const rect = track.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const db = Math.round((ratio * 24 - 12) * 2) / 2;
    settings.setEqBandGain(index, db);
  };
  updateFromClientY(e.clientY);
  const onMove = (ev: PointerEvent) => updateFromClientY(ev.clientY);
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp, { once: true });
}

async function onSelectCacheMax(mb: AudioCacheLimitMb) {
  settings.audioCacheMaxMb = mb;
  audioCacheStats.value = await echoPlayer.setAudioCacheMaxMb(mb).catch(() => audioCacheStats.value);
}

async function onCleanAudioCache() {
  cleaningAudio.value = true;
  try {
    await echoPlayer.clearAudioCache();
    await refreshCacheStats();
    ui.showToast(t('common.done'));
  } finally {
    cleaningAudio.value = false;
  }
}

async function onCleanSnapshotCache() {
  cleaningSnapshot.value = true;
  try {
    await echoSystem.clearSnapshotCache();
    await refreshCacheStats();
    ui.showToast(t('common.done'));
  } finally {
    cleaningSnapshot.value = false;
  }
}

async function onExportJsonFile() {
  if (exportingBackup.value) return;
  exportingBackup.value = true;
  backupStatusNotice.value = null;
  try {
    const raw = await exportLocalBackupJson(stats.exportSnapshot(), settings.exportSnapshot());
    const fileName = `Feather-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const res = await echoSystem.saveBackupJsonFile(fileName, raw);
    if (res.saved) {
      const msg = res.path
        ? t('desktop.settings.backupSavedPath', { path: res.path })
        : t('desktop.settings.backupExportSuccess');
      backupStatusNotice.value = { tone: 'success', text: msg };
      ui.showToast(t('desktop.settings.backupExportSuccess'));
    }
  } catch (err: any) {
    const msg = err?.message || t('playlist.actionFailed');
    backupStatusNotice.value = { tone: 'error', text: msg };
    ui.showToast(msg);
  } finally {
    exportingBackup.value = false;
  }
}

async function onCopyBackupJson() {
  backupStatusNotice.value = null;
  const raw = await exportLocalBackupJson(stats.exportSnapshot(), settings.exportSnapshot());
  try {
    await navigator.clipboard.writeText(raw);
    backupStatusNotice.value = { tone: 'success', text: t('desktop.settings.backupCopiedNotice') };
    ui.showToast(t('common.copied'));
  } catch {
    backupStatusNotice.value = { tone: 'error', text: t('playlist.actionFailed') };
    ui.showToast(t('playlist.actionFailed'));
  }
}

function triggerImportFile() {
  importInputRef.value?.click();
}

async function applyBackupRawJson(raw: string) {
  if (restoringBackup.value) return;
  restoringBackup.value = true;
  backupStatusNotice.value = null;
  try {
    const result = await restoreLocalBackupJson(raw, {
      applyStats: (s) => stats.importSnapshot(s),
      applySettings: (s) => settings.importSnapshot(s),
    });
    const msg = t('desktop.settings.backupRestoreSuccess', {
      plays: result.totalPlays,
      pinned: result.pinnedCount,
    });
    backupStatusNotice.value = { tone: 'success', text: msg };
    pasteBackupJson.value = '';
    ui.showToast(msg);
  } catch (err: any) {
    const msg = err?.message || t('playlist.actionFailed');
    backupStatusNotice.value = { tone: 'error', text: msg };
    ui.showToast(msg);
  } finally {
    restoringBackup.value = false;
  }
}

async function onImportFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const raw = await file.text();
  await applyBackupRawJson(raw);
}

async function onApplyPastedBackup() {
  if (!pasteBackupJson.value.trim()) return;
  await applyBackupRawJson(pasteBackupJson.value);
}

function bandHeightPct(db: number): number {
  return Math.max(4, Math.min(100, ((db + 12) / 24) * 100));
}
</script>

<template>
  <div
    class="h-full overflow-y-auto dt-scroll px-8 pt-6 pb-28 select-none dt-stage-pad relative"
    ref="settingsRoot"
    data-desktop-settings-view
  >
    <div class="dt-ambient-top-glow" aria-hidden="true" />
    <div class="dt-stage-container max-w-[1320px] mx-auto relative z-10">
      <!-- Unified Apple Editorial Settings Header -->
      <header class="dt-page-header mb-6">
        <div class="min-w-0">
          <h1 class="dt-apple-title">
            {{ t('desktop.settings.title') }}
          </h1>
          <p class="text-[13px] text-[var(--text-secondary)] mt-1.5 mb-0">
            {{ t('desktop.settings.subtitle') }}
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap shrink-0">
          <div class="h-8.5 px-3 rounded-full bg-[var(--dt-glass-pill-bg)] border border-[var(--dt-panel-border)] focus-within:border-[var(--accent)] flex items-center gap-2 min-w-[228px] transition-colors">
            <Icon :icon="iconSearch" class="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
            <input
              ref="searchInput"
              v-model="searchQuery"
              :aria-label="t('desktop.settings.searchPlaceholder')"
              @keydown="onSearchKeydown"
              type="text"
              class="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
              :placeholder="t('desktop.settings.searchPlaceholder')"
              data-settings-search-input
            />
            <button
              v-if="searchQuery"
              type="button"
              class="w-4 h-4 rounded-full border-0 bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer p-0"
              @click="searchQuery = ''"
            >
              <Icon :icon="iconX" class="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            v-if="canUseKugou()"
            type="button"
            class="dt-ghost-btn !rounded-full"
            @click="router.push('/desktop/plugins')"
          >
            <Icon :icon="iconPuzzle" class="w-4 h-4 am-accent-text" />
            <span>{{ t('desktop.settings.pluginsHub') }}</span>
            <span
              v-if="desktopInstalledPlugins.length > 0"
              class="px-1.5 py-[1px] rounded-full text-[10.5px] font-bold bg-[var(--accent)]/14 am-accent-text tabular-nums"
            >
              {{ desktopInstalledPlugins.length }}
            </span>
          </button>
        </div>
      </header>

      <!-- Apple macOS Dual-Pane Preferences Layout (Sticky Category Rail + 16px/12px Concentric Cards) -->
      <div class="dt-settings-layout flex gap-5 items-start">
        <aside
          class="dt-settings-rail shrink-0 bg-[var(--dt-glass-card-bg)] border border-[var(--dt-panel-border)] p-1.5 rounded-[16px] z-20"
          data-settings-vertical-rail
        >
          <nav class="dt-settings-nav flex flex-col gap-1">
            <button
              v-for="cat in categories"
              :key="cat.id"
              type="button"
              class="dt-settings-cat-btn group relative w-full py-2 rounded-[10px] border-0 text-[13px] font-medium flex items-center gap-2.5 text-left transition-all cursor-pointer dt-spring-press"
              :class="
                !normalizedSearch && activeCategory === cat.id
                  ? 'bg-[var(--accent)]/14 text-[var(--text-primary)] font-semibold ring-1 ring-[var(--accent)]/28'
                  : 'bg-transparent text-[var(--text-primary)]/85 hover:bg-[var(--dt-hover-row)]'
              "
              :aria-label="cat.label"
              :aria-pressed="!normalizedSearch && activeCategory === cat.id"
              :data-settings-cat="cat.id"
              @click="
                searchQuery = '';
                activeCategory = cat.id;
              "
            >
              <span class="dt-icon-badge" style="width: 24px; height: 24px; border-radius: 7px;" :style="{ background: cat.gradient }">
                <Icon :icon="cat.icon" class="w-3.5 h-3.5" />
              </span>
              <span class="dt-settings-cat-label truncate">{{ cat.label }}</span>
              <span class="dt-rail-tooltip dt-popover pointer-events-none">
                {{ cat.label }}
              </span>
            </button>
          </nav>
        </aside>

        <!-- Detail Inset Groups -->
        <div class="flex-1 min-w-0 w-full space-y-6">
          <div
            v-if="normalizedSearch && !searchResults.length"
            class="rounded-[16px] bg-[var(--dt-glass-card-bg)] border border-[var(--dt-panel-border)] p-10 text-center text-[13.5px] text-[var(--text-secondary)]"
          >
            {{ t('desktop.settings.searchEmpty') }}
          </div>

          <div v-else-if="normalizedSearch" class="dt-settings-group" data-settings-results>
            <button
              v-for="result in searchResults"
              :key="result.category + '-' + result.id"
              type="button"
              class="dt-settings-row w-full border-0 bg-transparent text-left text-[13px] font-medium text-[var(--text-primary)] cursor-pointer hover:bg-[var(--dt-hover-row)] focus-visible:bg-[var(--dt-selected-row)]"
              :data-settings-result="result.id || result.category"
              @click="revealSetting(result)"
              @keydown="onResultKeydown"
            >
              <span>{{ result.label }}</span>
              <span class="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                <span v-if="result.id">{{ categories.find((c) => c.id === result.category)?.label }}</span>
                <Icon :icon="iconChevronDown" class="w-3.5 h-3.5 -rotate-90" />
              </span>
            </button>
          </div>

          <!-- ==================== 1. APPEARANCE & TYPOGRAPHY ==================== -->
          <section v-if="shows('appearance')" class="space-y-4">
            <div class="space-y-2.5">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.catAppearance') }}</div>

              <!-- Live Preview #1: Miniature Concentric Floating-Dock Window -->
              <div
                class="rounded-[16px] bg-[var(--dt-glass-card-bg)] border border-[var(--dt-panel-border)] p-4 flex flex-wrap items-center justify-between gap-4"
                data-settings-appearance-preview
              >
                <div class="space-y-1 min-w-[200px]">
                  <div class="text-[13.5px] font-bold text-[var(--text-primary)]">
                    {{ t('desktop.settings.catAppearance') }} · {{ settings.desktopUiScale }}%
                  </div>
                  <div class="text-[11.5px] text-[var(--text-secondary)]">
                    {{ themeOptions.find((o) => o.id === settings.appearance)?.label }} ·
                    {{ accentOptions.find((o) => o.id === settings.accentMode)?.label }}
                  </div>
                </div>

                <div
                  class="w-[260px] h-[94px] rounded-[14px] border overflow-hidden p-2 flex flex-col justify-between relative shrink-0 transition-all"
                  :class="settings.isDark ? 'bg-[#0b0d14] border-white/14 text-white' : 'bg-[#f4f5f7] border-slate-900/10 text-slate-900'"
                >
                  <div
                    v-if="settings.desktopAmbientTint"
                    class="pointer-events-none absolute -top-6 -right-4 w-28 h-28 rounded-full opacity-40 blur-xl"
                    style="background: var(--accent);"
                  />
                  <div class="flex items-center justify-between px-1 relative z-10">
                    <div class="flex items-center gap-1">
                      <span class="w-2 h-2 rounded-full bg-[#ff5f57]" />
                      <span class="w-2 h-2 rounded-full bg-[#febc2e]" />
                      <span class="w-2 h-2 rounded-full bg-[#28c840]" />
                    </div>
                    <span
                      class="px-2 py-[1px] rounded-full text-[8.5px] font-bold text-[var(--accent-fg)]"
                      style="background: var(--accent);"
                    >
                      Feather
                    </span>
                  </div>
                  <!-- Concentric floating bottom player capsule preview -->
                  <div
                    class="relative z-10 rounded-[10px] border px-2 py-1.5 flex items-center justify-between gap-2"
                    :class="settings.isDark ? 'bg-white/8 border-white/12' : 'bg-white/92 border-slate-900/8'"
                  >
                    <div class="flex items-center gap-1.5 min-w-0">
                      <div class="w-5 h-5 rounded-[6px] opacity-90 shrink-0" style="background: var(--accent);" />
                      <div class="space-y-1">
                        <div class="h-1.5 w-14 rounded-full bg-current opacity-35" />
                        <div class="h-1 w-9 rounded-full" style="background: var(--accent);" />
                      </div>
                    </div>
                    <div class="flex items-center gap-1">
                      <span class="w-4 h-4 rounded-full bg-current opacity-15" />
                      <span class="w-4 h-4 rounded-full" style="background: var(--accent);" />
                    </div>
                  </div>
                </div>
              </div>

              <div class="dt-settings-group">
                <div class="dt-settings-row" data-setting="themeMode">
                  <span class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.themeMode') }}</span>
                  <DesktopSegmentedGlider
                    :model-value="settings.appearance"
                    :options="themeOptions"
                    @update:model-value="(val) => (settings.appearance = val as AppearanceMode)"
                  />
                </div>

                <div class="dt-settings-row" data-setting="accentColor">
                  <span class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.accentColor') }}</span>
                  <DesktopSegmentedGlider
                    :model-value="settings.accentMode"
                    :options="accentOptions"
                    @update:model-value="(val) => (settings.accentMode = val as AccentThemeMode)"
                  />
                </div>

                <div class="dt-settings-row" data-setting="appIcon">
                  <span class="text-[13.5px] font-medium">{{ t('desktop.settings.appIcon') }}</span>
                  <DesktopSegmentedGlider
                    role="group"
                    :aria-label="t('desktop.settings.appIcon')"
                    :model-value="settings.appIcon"
                    :options="appIconOptions"
                    @update:model-value="value => settings.appIcon = sanitizeAppIcon(value)"
                  />
                </div>

                <div class="dt-settings-row" data-setting="density">
                  <span class="text-[13.5px] font-medium">{{ layoutText('歌曲列表密度','歌曲列表密度','Song list density') }}</span>
                  <DesktopSegmentedGlider :model-value="settings.desktopRowDensity" :options="[
                    { id: 'compact', label: layoutText('紧凑','精簡','Compact') },
                    { id: 'standard', label: layoutText('标准','標準','Standard') },
                    { id: 'comfortable', label: layoutText('舒适','舒適','Comfortable') },
                  ]" @update:model-value="value => settings.desktopRowDensity = value === 'compact' || value === 'comfortable' ? value : 'standard'" />
                </div>

                <div class="dt-settings-row" data-setting="uiScale">
                  <div class="min-w-0 max-w-md">
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.uiScale') }}</div>
                    <div v-if="settings.desktopGlobalShortcuts" class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.uiScaleSub', { mod: formatComboDisplay('Mod', desktop.isMac) }) }}</div>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      class="dt-ghost-btn !w-8 !h-8 !p-0 !rounded-full justify-center"
                      @click="settings.stepDesktopUiScale(-5)"
                    >
                      <Icon :icon="iconMinus" class="w-3.5 h-3.5" />
                    </button>
                    <span class="w-12 text-center text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {{ settings.desktopUiScale }}%
                    </span>
                    <button
                      type="button"
                      class="dt-ghost-btn !w-8 !h-8 !p-0 !rounded-full justify-center"
                      @click="settings.stepDesktopUiScale(5)"
                    >
                      <Icon :icon="iconPlus" class="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px]"
                      @click="settings.resetDesktopUiScale()"
                    >
                      {{ t('desktop.settings.reset') }}
                    </button>
                  </div>
                </div>

                <div class="dt-settings-row" data-setting="language">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.language') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.languageSub') }}</div>
                  </div>
                  <DesktopSegmentedGlider
                    :model-value="settings.locale"
                    :options="localeOptions"
                    @update:model-value="(val) => (settings.locale = val as AppLocale)"
                  />
                </div>

                <div class="dt-settings-row" data-setting="ambientGlow">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.ambientGlow') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.ambientGlowSub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopAmbientTint"
                    class="dt-switch"
                    :class="settings.desktopAmbientTint ? 'is-on' : ''"
                    @click="settings.setDesktopAmbientTint(!settings.desktopAmbientTint)"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div class="dt-settings-row" data-setting="immersiveMotion">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.immersiveMotion') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.immersiveMotionDesc') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopImmersiveMotion"
                    class="dt-switch"
                    :class="settings.desktopImmersiveMotion ? 'is-on' : ''"
                    data-settings-immersive-motion-toggle
                    @click="settings.desktopImmersiveMotion = !settings.desktopImmersiveMotion"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div v-if="isMacDesktopRuntime()" class="dt-settings-row" data-setting="immersiveKeepAwake" data-settings-immersive-keep-awake-row>
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.immersiveKeepAwake') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.immersiveKeepAwakeDesc') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopImmersiveKeepScreenOn"
                    class="dt-switch"
                    :class="settings.desktopImmersiveKeepScreenOn ? 'is-on' : ''"
                    data-settings-immersive-keep-awake-toggle
                    @click="settings.desktopImmersiveKeepScreenOn = !settings.desktopImmersiveKeepScreenOn"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>


                <div class="dt-settings-row" data-setting="glass">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ layoutText('液态玻璃材质强度', '液態玻璃材質強度', 'Liquid Glass') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ layoutText('调整侧边栏、播放栏和卡片的透明度', '調整側邊欄、播放列和卡片的透明度', 'Adjust the transparency of the sidebar, player and cards') }}</div>
                  </div>
                  <DesktopSegmentedGlider
                    :model-value="settings.liquidGlassPreset"
                    :options="liquidGlassOptions"
                    :compact="true"
                    data-settings-liquid-glass-selector
                    @update:model-value="(val) => (settings.liquidGlassPreset = val as LiquidGlassPreset)"
                  />
                </div>

                <div class="dt-settings-row" data-setting="searchHotwords">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.searchHotwords') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.searchHotwordsSub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopShowSearchHotwords"
                    class="dt-switch"
                    :class="settings.desktopShowSearchHotwords ? 'is-on' : ''"
                    @click="settings.desktopShowSearchHotwords = !settings.desktopShowSearchHotwords"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Sidebar Visibility & Pinned Extensions Customizer -->
            <div class="space-y-2.5" data-settings-sidebar-customizer>
              <div class="flex items-center justify-between gap-2">
                <div class="dt-settings-outer-label">
                  {{ layoutText('侧边栏布局与置顶','側邊欄配置與置頂','Sidebar layout and pins') }}
                  · {{ t(canUseKugou() ? 'platforms.kugou' : 'platforms.netease') }}
                </div>
                <button
                  type="button"
                  class="dt-ghost-btn !h-7 !px-2.5 !rounded-full !text-[11.5px]"
                  @click="settings.resetDesktopSidebarItems()"
                >
                  {{ layoutText('恢复默认', '恢復預設', 'Restore defaults') }}
                </button>
              </div>
              <div class="dt-settings-group p-4 space-y-4">
                <DesktopSidebarLayout :items="sidebarCustomizableItems" />

                <div v-if="canUseKugou() && desktopInstalledPlugins.length" class="pt-3 border-t border-[var(--dt-hairline)] space-y-2">
                  <div class="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                    已安装桌面扩展（勾选后显示于侧边栏「扩展工具」区）
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div
                      v-for="ext in desktopInstalledPlugins"
                      :key="ext.manifest.id"
                      class="px-3 py-2.5 rounded-[12px] border border-[var(--dt-hairline)] bg-[var(--dt-glass-pill-bg)] flex items-center justify-between gap-3"
                    >
                      <div class="min-w-0">
                        <div class="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                          {{ ext.manifest.name }}
                        </div>
                        <div class="text-[10.5px] text-[var(--text-tertiary)] truncate">
                          v{{ ext.manifest.version }} · {{ ext.enabled ? '已启用' : '已停用' }}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        :aria-checked="settings.isDesktopPluginPinnedToSidebar(ext.manifest)"
                        class="dt-switch shrink-0"
                        :class="settings.isDesktopPluginPinnedToSidebar(ext.manifest) ? 'is-on' : ''"
                        @click="settings.toggleDesktopPluginSidebarPin(ext.manifest)"
                      >
                        <span class="dt-switch-thumb" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Merged Typography & Fonts Sub-Group -->
            <div class="space-y-2.5" data-setting="fontFamily">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.catTypography') }}</div>
              <div class="dt-settings-group p-5 space-y-3">
                <div>
                  <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.fontFamily') }}</div>
                  <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.fontFamilySub') }}</div>
                </div>
                <div class="grid grid-cols-[repeat(auto-fill,minmax(196px,1fr))] gap-2.5">
                  <button
                    v-for="f in fontOptions"
                    :key="f.id"
                    type="button"
                    class="p-3.5 rounded-[12px] border text-left cursor-pointer transition-all dt-spring-press"
                    :class="
                      settings.desktopFontFamily === f.id
                        ? 'border-[var(--accent)]/60 bg-[var(--accent)]/10 text-[var(--text-primary)]'
                        : 'border-[var(--dt-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--dt-hover-row)] text-[var(--text-primary)]'
                    "
                    @click="settings.desktopFontFamily = f.id"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[13px] font-semibold">{{ f.label }}</span>
                      <Icon v-if="settings.desktopFontFamily === f.id" :icon="iconCheck" class="w-4 h-4 am-accent-text" />
                    </div>
                    <div class="text-[12px] text-[var(--text-secondary)] mt-1 truncate" :style="{ fontFamily: f.previewFont }">
                      Feather Hi-Res 175Hz
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- ==================== 2. WINDOW, TRAY & SHORTCUTS ==================== -->
          <section v-if="shows('window')" class="space-y-4">
            <div class="space-y-2.5">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.catWindow') }}</div>
              <div class="dt-settings-group">
                <div class="dt-settings-row" data-setting="closeToTray">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.closeToTray') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.closeToTraySub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopCloseToTray"
                    class="dt-switch"
                    :class="settings.desktopCloseToTray ? 'is-on' : ''"
                    @click="settings.setDesktopCloseToTray(!settings.desktopCloseToTray)"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div v-if="isMacDesktopRuntime()" class="dt-settings-row" data-setting="menubar" data-macos-menubar-lyrics-row>
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">macOS 顶部菜单栏实时歌词</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                      在 macOS 顶部状态栏实时滚动显示当前歌词（暂停时自动隐藏）
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.macosMenuBarLyrics"
                    class="dt-switch"
                    :class="settings.macosMenuBarLyrics ? 'is-on' : ''"
                    data-macos-menubar-lyrics-toggle
                    @click="
                      settings.macosMenuBarLyrics = !settings.macosMenuBarLyrics;
                      if (isDesktopRuntime()) void tauriSystemBridge.setMenuBarLyricsEnabled(settings.macosMenuBarLyrics).catch(() => {});
                    "
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div class="dt-settings-row" data-setting="titlebarFullscreen">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.titlebarFullscreen') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.titlebarFullscreenSub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopShowTitlebarFullscreen"
                    class="dt-switch"
                    :class="settings.desktopShowTitlebarFullscreen ? 'is-on' : ''"
                    @click="settings.desktopShowTitlebarFullscreen = !settings.desktopShowTitlebarFullscreen"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div class="dt-settings-row" data-setting="ipodAlwaysOnTop">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.ipodAlwaysOnTop') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.ipodAlwaysOnTopSub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-label="t('desktop.settings.ipodAlwaysOnTop')"
                    :aria-checked="settings.desktopIpodAlwaysOnTop"
                    class="dt-switch"
                    :class="settings.desktopIpodAlwaysOnTop ? 'is-on' : ''"
                    @click="settings.desktopIpodAlwaysOnTop = !settings.desktopIpodAlwaysOnTop"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div class="dt-settings-row" data-setting="mini">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.titlebar.miniMode') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.mini.restore') }}</div>
                  </div>
                  <button
                    type="button"
                    class="dt-ghost-btn !h-8 !px-3.5 !rounded-full !text-[12px]"
                    @click="desktop.toggleMiniMode()"
                  >
                    <Icon :icon="iconPictureInPicture" class="w-3.5 h-3.5" />
                    <span>{{ desktop.miniPlayerMode ? t('desktop.mini.restore') : t('desktop.titlebar.miniMode') }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Merged Interactive Desktop Shortcuts Recorder -->
            <div class="space-y-2.5" data-settings-shortcuts-section>
              <div class="flex items-center justify-between gap-3">
                <div class="dt-settings-outer-label mb-0">{{ t('desktop.settings.catShortcuts') }}</div>
                <button
                  v-if="hasCustomShortcuts"
                  type="button"
                  class="dt-ghost-btn !h-7.5 !px-3 !rounded-full !text-[11.5px]"
                  data-settings-reset-shortcuts-btn
                  @click="resetAllShortcuts"
                >
                  <Icon :icon="iconRefresh" class="w-3.5 h-3.5" />
                  <span>{{ t('desktop.settings.shortcutResetAll') }}</span>
                </button>
              </div>
              <div class="dt-settings-group p-5 space-y-4">
                <div class="flex items-center justify-between gap-4" data-setting="globalShortcuts">
                  <p class="text-[12.5px] text-[var(--text-secondary)] m-0">{{ t('desktop.settings.globalShortcutsSub') }}</p>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopGlobalShortcuts"
                    class="dt-switch shrink-0"
                    :class="settings.desktopGlobalShortcuts ? 'is-on' : ''"
                    @click="settings.desktopGlobalShortcuts = !settings.desktopGlobalShortcuts"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div class="grid grid-cols-[repeat(auto-fill,minmax(238px,1fr))] gap-2.5">
                  <div
                    v-for="sc in shortcutItems"
                    :key="sc.id"
                    class="rounded-[12px] px-3.5 py-2.5 bg-[var(--bg-subtle)] border flex items-center justify-between gap-2 transition-all"
                    :class="
                      recordingActionId === sc.id
                        ? 'border-[var(--accent)] dt-shortcut-recording bg-[var(--dt-selected-row)]'
                        : 'border-[var(--dt-hairline)] hover:border-[var(--accent)]/40'
                    "
                    :data-shortcut-row="sc.id"
                    :data-setting="'shortcut-' + sc.id"
                  >
                    <span class="text-[12.5px] font-medium text-[var(--text-primary)] truncate">{{ sc.label }}</span>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button
                        v-if="sc.isCustom && recordingActionId !== sc.id"
                        type="button"
                        class="w-6 h-6 rounded-full border-0 bg-transparent hover:bg-[var(--dt-hover-row)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                        :title="t('desktop.settings.reset')"
                        @click.stop="settings.setDesktopShortcut(sc.id, '')"
                      >
                        <Icon :icon="iconRefresh" class="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        class="px-2.5 py-1 rounded-[8px] border text-[11px] font-mono font-semibold cursor-pointer transition-all"
                        :class="
                          recordingActionId === sc.id
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                            : sc.isCustom
                              ? 'border-[var(--accent)]/45 bg-[var(--dt-selected-row)] am-accent-text'
                              : 'border-[var(--dt-hairline)] bg-[var(--dt-hover-row)] text-[var(--text-primary)] hover:border-[var(--accent)]/50'
                        "
                        :title="t('desktop.settings.shortcutClickEdit')"
                        :data-shortcut-record-btn="sc.id"
                        @click="startRecordingShortcut(sc.id)"
                      >
                        {{ recordingActionId === sc.id ? t('desktop.settings.shortcutRecordHint') : sc.displayKey }}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- ==================== 3. PLAYBACK & RUST AUDIO ENGINE ==================== -->
          <section v-if="shows('playback')" class="space-y-4">
            <div class="space-y-2.5">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.catPlayback') }}</div>
              <div class="dt-settings-group">
                <div class="dt-settings-row" data-setting="qualityTitle">
                  <span class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ canUseKugou() ? t('desktop.settings.qualityTitle') : preferenceLabel }}</span>
                  <DesktopSegmentedGlider
                    :model-value="player.preferredQuality"
                    :options="qualityOptions"
                    @update:model-value="(val) => setPreferredQuality(val as AudioQuality)"
                  />
                </div>

                <div v-if="canUseKugou()" class="dt-settings-row" data-setting="autoKugouVip">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('vip.autoClaim') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('vip.autoClaimSub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.autoKugouVip"
                    class="dt-switch"
                    :class="settings.autoKugouVip ? 'is-on' : ''"
                    :aria-label="t('vip.autoClaim')"
                    @click="settings.autoKugouVip = !settings.autoKugouVip"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div v-if="!canUseKugou()" class="dt-settings-row" data-setting="neteaseReporting">
                  <div>
                    <div id="netease-report-label" class="text-[13.5px] font-medium text-[var(--text-primary)]">
                      {{ layoutText('上报播放记录到网易云', '回報播放紀錄到網易雲', 'Report plays to NetEase') }}
                    </div>
                    <div id="netease-report-description" class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                      {{ layoutText('仅对当前账号生效。开启后会发送歌曲 ID 和收听时长，更新网易云的最近播放和听歌排行。',
                        '僅對目前帳號生效。開啟後會傳送歌曲 ID 和收聽時長，更新網易雲的最近播放和聽歌排行。',
                        'For this account only. Sends track IDs and listening time to update your recent plays and top songs on NetEase.') }}
                    </div>
                  </div>
                  <button type="button" role="switch" aria-labelledby="netease-report-label" aria-describedby="netease-report-description"
                    :aria-checked="player.neteaseReporting" :disabled="player.neteaseReportingSaving"
                    class="dt-switch shrink-0" :class="{ 'is-on': player.neteaseReporting }" @click="toggleReporting">
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div v-if="canUseKugou()" data-setting="sources">
                  <AudioSourcePriorityCard variant="desktop" @open-plugins="router.push('/desktop/plugins')" />
                </div>

                <div class="dt-settings-row" data-setting="doubleClickAction">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.doubleClickAction') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.doubleClickSub') }}</div>
                  </div>
                  <DesktopSegmentedGlider
                    :model-value="settings.desktopDoubleClickMode"
                    :options="[
                      { id: 'play-all', label: t('desktop.settings.dblPlayAll') },
                      { id: 'insert-single', label: t('desktop.settings.dblInsertSingle') },
                    ]"
                    @update:model-value="(val) => (settings.desktopDoubleClickMode = val as any)"
                  />
                </div>

                <div class="dt-settings-row" data-setting="transitionMode">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.transitionMode') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.transitionSub') }}</div>
                  </div>
                  <DesktopSegmentedGlider
                    :model-value="settings.transitionMode === 'natural' ? 'rhythm' : settings.transitionMode"
                    :options="[
                      { id: 'off', label: t('desktop.settings.transOff') },
                      { id: 'gapless', label: t('desktop.settings.transGapless') },
                      { id: 'fade', label: '淡入淡出' },
                      { id: 'rhythm', label: '智能衔接' },
                    ]"
                    @update:model-value="
                      (val) => {
                        settings.transitionMode = val as any;
                        settings.pushTransitionConfigToNative();
                      }
                    "
                  />
                </div>

                <div class="dt-settings-row" data-setting="loudnessTitle">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.loudnessTitle') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.loudnessSub') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.volumeLeveling"
                    class="dt-switch"
                    :class="settings.volumeLeveling ? 'is-on' : ''"
                    @click="
                      settings.volumeLeveling = !settings.volumeLeveling;
                      settings.pushLoudnessConfigToNative();
                    "
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>

                <div v-if="settings.volumeLeveling" class="dt-settings-row" data-setting="lufs" data-desktop-lufs-target-row>
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">目标响度基准</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">控制 ReplayGain / EBU R128 目标响度（推荐 -14 LUFS）</div>
                  </div>
                  <DesktopSegmentedGlider
                    :model-value="String(settings.volumeTargetLufs)"
                    :options="[
                      { id: '-11', label: '-11 LUFS' },
                      { id: '-14', label: '-14 LUFS' },
                      { id: '-16', label: '-16 LUFS' },
                      { id: '-18', label: '-18 LUFS' },
                    ]"
                    @update:model-value="
                      (val) => {
                        settings.volumeTargetLufs = Number(val) as any;
                        settings.pushLoudnessConfigToNative();
                      }
                    "
                  />
                </div>

                <div class="dt-settings-row" data-setting="outputGain">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.outputGain') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.outputGainSub') }}</div>
                  </div>
                  <DesktopSegmentedGlider
                    :model-value="String(settings.outputGainDb)"
                    :options="[
                      { id: '0', label: '0 dB' },
                      { id: '2.5', label: '+2.5 dB' },
                      { id: '4.5', label: '+4.5 dB' },
                      { id: '6', label: '+6 dB' },
                    ]"
                    @update:model-value="
                      (val) => {
                        settings.outputGainDb = Number(val) as any;
                        void echoPlayer.setOutputGainDb?.(Number(val));
                      }
                    "
                  />
                </div>

                <div class="dt-settings-row" data-setting="spectrum">
                  <div>
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.spectrum') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.spectrumDesc') }}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="settings.desktopSpectrumEnabled"
                    class="dt-switch"
                    :class="settings.desktopSpectrumEnabled ? 'is-on' : ''"
                    data-settings-spectrum-toggle
                    @click="settings.desktopSpectrumEnabled = !settings.desktopSpectrumEnabled"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Merged Pure-Rust Audio Engine & Output Devices -->
            <div class="space-y-2.5">
              <button
                type="button"
                class="w-full flex items-center justify-between gap-2 py-3 px-4 rounded-[14px] border border-[var(--dt-panel-border)] bg-[var(--dt-glass-card-bg)] text-[13px] text-[var(--text-primary)] font-semibold cursor-pointer hover:bg-[var(--dt-hover-row)]"
                data-setting="catEngine"
                aria-controls="desktop-engine-details"
                :aria-expanded="engineExpanded"
                @click="engineExpanded = !engineExpanded; deviceMenuOpen = false"
              >
                <span>{{ t('desktop.settings.catEngine') }}</span>
                <span class="flex items-center gap-2 min-w-0 text-[12px] font-normal text-[var(--text-secondary)]">
                  <span class="truncate">{{ selectedOutputDeviceLabel }}</span>
                  <Icon :icon="iconChevronDown" class="w-4 h-4 transition-transform" :class="{ 'rotate-180': engineExpanded }" />
                </span>
              </button>
              <div v-show="engineExpanded" id="desktop-engine-details" class="dt-settings-group p-5 space-y-4 !overflow-visible">
                <div class="rounded-[12px] p-4 bg-[var(--bg-subtle)] border border-[var(--dt-hairline)] flex flex-wrap items-center justify-between gap-4">
                  <div class="min-w-0">
                    <div class="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Icon :icon="iconSparkles" class="w-4 h-4 text-emerald-500" />
                      <span>{{ t('desktop.settings.engineCardTitle') }}</span>
                    </div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-1">{{ t('desktop.settings.engineCardSub') }}</div>
                  </div>
                  <button
                    type="button"
                    class="dt-ghost-btn !h-8 !px-3.5 !rounded-full !text-[12px] shrink-0"
                    @click="tauriSystemBridge.openAudioCacheDir()"
                  >
                    <Icon :icon="iconFolderOpen" class="w-3.5 h-3.5" />
                    <span>{{ t('desktop.settings.openCacheDir') }}</span>
                  </button>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[var(--dt-hairline)] relative" data-setting="outputDevice">
                  <div class="min-w-0">
                    <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.outputDevice') }}</div>
                    <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.outputDeviceSub') }}</div>
                  </div>

                  <div class="flex items-center gap-2 relative">
                    <button
                      type="button"
                      class="dt-ghost-btn !h-9 !px-3.5 !rounded-full !text-[12.5px] max-w-[280px]"
                      @click="deviceMenuOpen = !deviceMenuOpen"
                    >
                      <span class="truncate">{{ selectedOutputDeviceLabel }}</span>
                      <Icon :icon="iconChevronDown" class="w-3.5 h-3.5 shrink-0 opacity-75" />
                    </button>

                    <button
                      type="button"
                      class="dt-ghost-btn !w-9 !h-9 !p-0 !rounded-full justify-center"
                      :title="t('desktop.sidebar.refreshPlaylists')"
                      @click="desktop.refreshOutputDevices()"
                    >
                      <Icon :icon="iconRefresh" class="w-4 h-4" />
                    </button>

                    <div
                      v-if="deviceMenuOpen"
                      class="dt-popover absolute right-0 bottom-11 z-40 w-[300px] max-h-[36vh] overflow-y-auto p-1.5 rounded-[14px] shadow-xl space-y-0.5"
                    >
                      <button
                        v-for="dev in desktop.outputDevices"
                        :key="dev.id"
                        type="button"
                        class="w-full px-3 py-2 rounded-[10px] border-0 text-left text-[12.5px] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        :class="
                          dev.isSelected
                            ? 'bg-[var(--accent)]/14 am-accent-text font-semibold'
                            : 'bg-transparent hover:bg-[var(--dt-hover-row)] text-[var(--text-primary)]'
                        "
                        @click="
                          deviceMenuOpen = false;
                          desktop.selectOutputDevice(dev.id);
                        "
                      >
                        <span class="truncate">{{ dev.name }}</span>
                        <Icon v-if="dev.isSelected" :icon="iconCheck" class="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- ==================== 4. 10-BAND EQ & SONG EFFECTS ==================== -->
          <section v-if="shows('eq')" class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="dt-settings-outer-label mb-0">{{ t('desktop.settings.catEq') }}</div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px]"
                  @click="settings.resetEq()"
                >
                  {{ t('desktop.settings.eqReset') }}
                </button>
                <button
                  type="button"
                  class="dt-spring-press h-8 px-3.5 rounded-full border-0 bg-[var(--accent)] text-[var(--accent-fg)] text-[12px] font-semibold cursor-pointer"
                  data-setting="openEq"
                  @click="desktop.toggleDockPopover('audioFx')"
                >
                  {{ t('desktop.settings.openEq') }}
                </button>
              </div>
            </div>

            <div class="dt-settings-group p-5 space-y-4">
              <!-- Presets -->
              <div data-setting="eqPresetLabel">
                <div class="text-[12px] font-medium text-[var(--text-secondary)] mb-2">{{ t('desktop.settings.eqPresetLabel') }}</div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="preset in eqPresetList"
                    :key="preset.id"
                    type="button"
                    class="h-7 px-3 rounded-full border text-[12px] font-medium cursor-pointer transition-all dt-spring-press"
                    :class="
                      settings.eqPreset === preset.id
                        ? 'border-transparent bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--dt-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--dt-hover-row)] text-[var(--text-primary)]'
                    "
                    @click="settings.applyEqPreset(preset.id)"
                  >
                    {{ preset.label }}
                  </button>
                </div>
              </div>

              <!-- Live Preview #2: Smooth Bezier Frequency Response SVG -->
              <div class="rounded-[12px] bg-[var(--bg-subtle)]/80 border border-[var(--dt-hairline)] p-3" data-settings-eq-curve>
                <svg viewBox="0 0 560 84" class="w-full h-[68px] overflow-visible">
                  <defs>
                    <linearGradient id="eqAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.34" />
                      <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02" />
                    </linearGradient>
                  </defs>
                  <line x1="12" y1="42" x2="548" y2="42" stroke="var(--hairline)" stroke-dasharray="4 4" />
                  <path :d="eqSvgCurve.area" fill="url(#eqAreaGrad)" />
                  <path :d="eqSvgCurve.line" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" />
                  <circle
                    v-for="(pt, i) in eqSvgCurve.pts"
                    :key="i"
                    :cx="pt.x"
                    :cy="pt.y"
                    r="3.2"
                    fill="var(--bg-card)"
                    stroke="var(--accent)"
                    stroke-width="2"
                  />
                </svg>
              </div>

              <!-- 10-Band Faders -->
              <div class="p-4 rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--dt-hairline)]">
                <div class="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  <div
                    v-for="(freqLabel, idx) in EQ_BAND_LABELS"
                    :key="freqLabel"
                    class="flex flex-col items-center gap-1.5"
                  >
                    <span class="text-[10.5px] font-mono tabular-nums text-[var(--text-secondary)]">
                      {{ (settings.eqBands[idx] ?? 0) > 0 ? `+${settings.eqBands[idx]}` : (settings.eqBands[idx] ?? 0) }}
                    </span>
                    <div
                      class="relative w-7 h-28 rounded-full bg-black/10 dark:bg-white/8 border border-[var(--dt-hairline)] cursor-ns-resize touch-none flex items-end justify-center p-1 overflow-hidden"
                      @pointerdown.prevent="onEqBandClickOrDrag(idx, $event)"
                      @wheel.prevent="onEqBandWheel(idx, $event)"
                    >
                      <div class="absolute inset-x-1.5 top-1/2 h-[1px] bg-[var(--text-secondary)]/25 pointer-events-none" />
                      <div
                        class="w-full rounded-full bg-gradient-to-t from-[var(--accent)]/70 to-[var(--accent)] transition-[height] duration-75 pointer-events-none"
                        :style="{ height: `${bandHeightPct(settings.eqBands[idx] ?? 0)}%` }"
                      />
                    </div>
                    <span class="text-[11px] font-medium text-[var(--text-primary)]">{{ freqLabel }}</span>
                  </div>
                </div>
              </div>

              <!-- Kugou Multi-Track Song Effects -->
              <div v-if="canUseKugou()" data-setting="songEffectsQuick" class="pt-3 border-t border-[var(--dt-hairline)]">
                <div class="text-[13px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.songEffectsQuick') }}</div>
                <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5 mb-2.5">{{ t('desktop.settings.songEffectsSub') }}</div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="fx in SONG_EFFECT_OPTIONS"
                    :key="fx.id"
                    type="button"
                    class="h-7 px-3 rounded-full border text-[12px] font-medium cursor-pointer transition-all dt-spring-press"
                    :class="
                      player.activeSongEffectId === fx.id || settings.songEffectId === fx.id
                        ? 'border-[var(--accent)]/50 bg-[var(--accent)]/14 am-accent-text font-semibold'
                        : 'border-[var(--dt-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--dt-hover-row)] text-[var(--text-primary)]'
                    "
                    @click="player.applySongEffect(fx.id as SongEffectId)"
                  >
                    {{ fx.label }}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- ==================== 5. LYRICS & FLOATING DESKTOP LYRICS ==================== -->
          <section v-if="shows('lyrics')" class="space-y-2.5">
            <div class="dt-settings-outer-label">{{ t('desktop.settings.catLyrics') }}</div>

            <!-- Live Preview #3: Floating Desktop Lyrics Sample Bar -->
            <div
              class="rounded-[16px] bg-[var(--dt-glass-card-bg)] border border-[var(--dt-panel-border)] p-4 flex flex-col items-center justify-center gap-1 text-center"
              data-settings-lyrics-preview
            >
              <div class="px-5 py-2.5 rounded-[12px] bg-black/76 border border-white/14 backdrop-blur-xl shadow-lg max-w-full">
                <div class="font-bold tracking-tight truncate" :class="liveLyricsFontClass" :style="{ color: liveLyricsPreviewColor }">
                  {{ liveLyricsPreviewText }}
                </div>
                <div v-if="settings.desktopLyricsDualLine" class="text-[11.5px] text-white/70 truncate mt-0.5">
                  Where Music Becomes Memory · Feather
                </div>
              </div>
            </div>

            <div class="dt-settings-group">
              <div class="dt-settings-row" data-setting="lyricMode">
                <span class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.lyricMode') }}</span>
                <DesktopSegmentedGlider
                  :model-value="settings.lyricRenderMode"
                  :options="[
                    { id: 'karaoke', label: t('desktop.settings.lyricKaraoke') },
                    { id: 'line', label: t('desktop.settings.lyricLine') },
                  ]"
                  @update:model-value="(val) => (settings.lyricRenderMode = val as any)"
                />
              </div>

              <div class="dt-settings-row" data-setting="lyricSize">
                <span class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.lyricSize') }}</span>
                <DesktopSegmentedGlider
                  :model-value="settings.lyricFontSize"
                  :options="[
                    { id: 'standard', label: t('desktop.settings.sizeStandard') },
                    { id: 'large', label: t('desktop.settings.sizeLarge') },
                    { id: 'xlarge', label: t('desktop.settings.sizeXLarge') },
                  ]"
                  @update:model-value="(val) => (settings.lyricFontSize = val as any)"
                />
              </div>

              <div class="dt-settings-row" data-setting="showTrans">
                <div>
                  <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.showTrans') }}</div>
                  <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.showTransSub') }}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="settings.showTranslation"
                  class="dt-switch"
                  :class="settings.showTranslation ? 'is-on' : ''"
                  @click="settings.showTranslation = !settings.showTranslation"
                >
                  <span class="dt-switch-thumb" />
                </button>
              </div>

              <div class="dt-settings-row" data-setting="romanization" data-dt-romanization-setting>
                <div>
                  <div class="text-[13.5px] font-medium text-[var(--text-primary)]">显示音译 / 罗马音</div>
                  <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">日韩等外语歌曲自动展示罗马音或音译（可独立开关）</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="settings.showRomanization"
                  class="dt-switch"
                  :class="settings.showRomanization ? 'is-on' : ''"
                  @click="settings.showRomanization = !settings.showRomanization"
                >
                  <span class="dt-switch-thumb" />
                </button>
              </div>

              <div class="dt-settings-row" data-setting="playlistSort" data-dt-default-playlist-sort-setting>
                <div>
                  <div class="text-[13.5px] font-medium text-[var(--text-primary)]">歌单默认排序</div>
                  <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">应用于未单独改过排序的自建与收藏歌单</div>
                </div>
                <DesktopSegmentedGlider
                  :model-value="settings.defaultPlaylistSort"
                  :options="[
                    { id: 'default', label: '默认' },
                    { id: 'newest', label: '最新' },
                    { id: 'oldest', label: '最早' },
                    { id: 'title', label: '歌名' },
                    { id: 'artist', label: '歌手' },
                  ]"
                  @update:model-value="(val) => (settings.defaultPlaylistSort = val as any)"
                />
              </div>

              <div class="dt-settings-row" data-setting="floatingLyrics">
                <div>
                  <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.floatingLyrics') }}</div>
                  <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.floatingLyricsSub') }}</div>
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px]"
                    @click="desktop.setDesktopLyricsLocked(!desktop.desktopLyricsState.locked)"
                  >
                    {{ desktop.desktopLyricsState.locked ? t('desktop.settings.unlockLyrics') : t('desktop.settings.lockLyrics') }}
                  </button>
                  <button
                    type="button"
                    class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px]"
                    @click="desktop.resetDesktopLyricsPosition()"
                  >
                    {{ t('desktop.settings.lyricsResetPos') }}
                  </button>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="desktop.desktopLyricsState.visible"
                    class="dt-switch"
                    :class="desktop.desktopLyricsState.visible ? 'is-on' : ''"
                    @click="desktop.setDesktopLyricsVisible(!desktop.desktopLyricsState.visible)"
                  >
                    <span class="dt-switch-thumb" />
                  </button>
                </div>
              </div>

              <div class="dt-settings-row" data-setting="lyricsDualLine">
                <div>
                  <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.lyricsDualLine') }}</div>
                  <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.lyricsDualLineSub') }}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="settings.desktopLyricsDualLine"
                  class="dt-switch"
                  :class="settings.desktopLyricsDualLine ? 'is-on' : ''"
                  @click="settings.desktopLyricsDualLine = !settings.desktopLyricsDualLine"
                >
                  <span class="dt-switch-thumb" />
                </button>
              </div>

              <div class="dt-settings-row" data-setting="lyricsColor">
                <span class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.lyricsColor') }}</span>
                <DesktopSegmentedGlider
                  :model-value="settings.desktopLyricsColor"
                  :options="lyricsColorOptions.map((c) => ({ id: c.id, label: c.label, dotStyle: `background:${c.dot}` }))"
                  @update:model-value="(val) => (settings.desktopLyricsColor = val as DesktopLyricsColorPreset)"
                />
              </div>
            </div>
          </section>

          <section v-if="shows('personalization')" class="space-y-4">
            <div class="space-y-2.5" data-setting="xiaoyu">
              <div class="dt-settings-outer-label">{{ layoutText('桌宠', '桌寵', 'Desktop pet') }}</div>
              <XiaoyuPreview :dark="settings.isDark" />
              <XiaoyuSettings v-if="isDesktopRuntime()" />
            </div>

            <div class="space-y-2.5" data-setting="stageLayout">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.stageLayout') }}</div>
              <div class="dt-settings-group p-3">
                <DesktopStageLayout />
              </div>
            </div>
          </section>

          <section v-if="shows('ai')" data-setting="intelligence">
            <IntelligenceSettings />
          </section>

          <!-- ==================== 8. APPLE STORAGE & BACKUP CENTER (REDESIGNED) ==================== -->
          <section v-if="shows('storage')" class="space-y-4">
            <!-- Sub-Group A: Apple Storage Overview Bar & Cache Controls -->
            <div class="space-y-2.5">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.catStorage') }}</div>

              <div class="rounded-[16px] bg-[var(--dt-glass-card-bg)] border border-[var(--dt-panel-border)] overflow-hidden">
                <!-- Visual Multi-Segment Storage Bar -->
                <div class="p-5 space-y-3 border-b border-[var(--dt-hairline)]" data-settings-storage-bar data-setting="storageOverviewTitle">
                  <div class="flex items-baseline justify-between gap-3">
                    <div class="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      {{ t('desktop.settings.storageOverviewTitle') }}
                    </div>
                    <div class="text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
                      {{ formatStorageBytes(totalUsedBytes) }} / {{ cacheLimitLabel }}
                    </div>
                  </div>

                  <div class="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden flex gap-[2px] p-[1px]">
                    <div
                      v-if="storageBarPct.audio > 0"
                      class="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      :style="{ width: `${storageBarPct.audio}%` }"
                    />
                    <div
                      v-if="storageBarPct.snapshot > 0"
                      class="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      :style="{ width: `${storageBarPct.snapshot}%` }"
                    />
                  </div>

                  <div class="flex flex-wrap items-center gap-4 text-[11.5px] text-[var(--text-secondary)]">
                    <span class="inline-flex items-center gap-1.5 tabular-nums">
                      <span class="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
                      {{ t('desktop.settings.audioCache') }}: {{ formatStorageBytes(audioCacheStats.usedBytes) }}
                    </span>
                    <span class="inline-flex items-center gap-1.5 tabular-nums">
                      <span class="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      {{ t('desktop.settings.snapshotCache') }}: {{ formatStorageBytes(snapshotStats.usedBytes) }} ({{ snapshotStats.playlistCount }})
                    </span>
                  </div>
                </div>

                <!-- Inset Cache Control Rows -->
                <div class="divide-y divide-[var(--dt-hairline)]">
                  <div class="dt-settings-row" data-setting="audioCache">
                    <div>
                      <div class="text-[13.5px] font-medium text-[var(--text-primary)]">
                        {{ t('desktop.settings.audioCache') }}
                      </div>
                      <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                        {{ t('desktop.settings.audioCacheSub', { used: formatStorageBytes(audioCacheStats.usedBytes) }) }}
                      </div>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px]"
                        @click="tauriSystemBridge.openAudioCacheDir()"
                      >
                        <Icon :icon="iconFolderOpen" class="w-3.5 h-3.5" />
                        <span>{{ t('desktop.settings.openCacheDir') }}</span>
                      </button>
                      <button
                        type="button"
                        class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px] !text-rose-500 disabled:opacity-50"
                        :disabled="cleaningAudio"
                        @click="onCleanAudioCache"
                      >
                        <Icon :icon="iconTrash" class="w-3.5 h-3.5" />
                        <span>{{ t('desktop.settings.clean') }}</span>
                      </button>
                    </div>
                  </div>

                  <div class="dt-settings-row" data-setting="cacheLimit">
                    <div>
                      <div class="text-[13.5px] font-medium text-[var(--text-primary)]">{{ t('desktop.settings.cacheLimit') }}</div>
                      <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{{ t('desktop.settings.cacheLimitSub') }}</div>
                    </div>
                    <DesktopSegmentedGlider
                      :model-value="String(settings.audioCacheMaxMb)"
                      :options="cacheCapOptions.map((c) => ({ id: String(c.mb), label: c.label }))"
                      @update:model-value="(val) => onSelectCacheMax(Number(val) as AudioCacheLimitMb)"
                    />
                  </div>

                  <div class="dt-settings-row" data-setting="snapshotCache">
                    <div>
                      <div class="text-[13.5px] font-medium text-[var(--text-primary)]">
                        {{ t('desktop.settings.snapshotCache') }}
                      </div>
                      <div class="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                        {{ t('desktop.settings.snapshotCacheSub', { count: snapshotStats.playlistCount, used: formatStorageBytes(snapshotStats.usedBytes) }) }}
                      </div>
                    </div>
                    <button
                      type="button"
                      class="dt-ghost-btn !h-8 !px-3.5 !rounded-full !text-[12px] !text-rose-500 disabled:opacity-50"
                      :disabled="cleaningSnapshot"
                      @click="onCleanSnapshotCache"
                    >
                      <Icon :icon="iconTrash" class="w-3.5 h-3.5" />
                      <span>{{ t('desktop.settings.clearSnapshot') }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Sub-Group B: Feather Data Backup & Restore Center -->
            <div class="space-y-2.5">
              <div class="dt-settings-outer-label">{{ t('desktop.settings.backupTitle') }}</div>

              <div
                class="rounded-[16px] bg-[var(--dt-glass-card-bg)] border border-[var(--dt-panel-border)] overflow-hidden"
                data-settings-backup-card data-setting="backupCenterTitle"
              >
                <!-- Header + Privacy Badge + Scope Summary -->
                <div class="p-5 space-y-4 border-b border-[var(--dt-hairline)]">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-[14.5px] font-semibold text-[var(--text-primary)]">
                        {{ t('desktop.settings.backupCenterTitle') }}
                      </div>
                      <p class="text-[12px] text-[var(--text-secondary)] mt-1 mb-0">
                        {{ t('desktop.settings.backupSub') }}
                      </p>
                    </div>
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/12 text-emerald-500 text-[11px] font-semibold shrink-0">
                      <Icon :icon="iconShieldCheck" class="w-3.5 h-3.5" />
                      <span>{{ t('desktop.settings.backupPrivacyBadge') }}</span>
                    </span>
                  </div>

                  <!-- 3-Column Scope Strip -->
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div class="px-3.5 py-2.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--dt-hairline)]">
                      <div class="text-[11px] text-[var(--text-tertiary)]">{{ t('desktop.settings.backupScopeStats') }}</div>
                      <div class="text-[14px] font-bold text-[var(--text-primary)] mt-0.5 tabular-nums">
                        {{ backupSummary.totalPlays }} · {{ backupSummary.totalMinutes }}m
                      </div>
                    </div>
                    <div class="px-3.5 py-2.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--dt-hairline)]">
                      <div class="text-[11px] text-[var(--text-tertiary)]">{{ t('desktop.settings.backupScopeSettings') }}</div>
                      <div class="text-[14px] font-bold text-[var(--text-primary)] mt-0.5 tabular-nums">
                        {{ backupSummary.settingsKeys }} {{ t('desktop.settings.backupItemsUnit') }}
                      </div>
                    </div>
                    <div class="px-3.5 py-2.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--dt-hairline)]">
                      <div class="text-[11px] text-[var(--text-tertiary)]">{{ t('desktop.settings.backupScopeTracks') }}</div>
                      <div class="text-[14px] font-bold text-[var(--text-primary)] mt-0.5 tabular-nums">
                        {{ backupSummary.trackedSongs }} {{ t('stats.songUnit') }}
                      </div>
                    </div>
                  </div>

                  <!-- Export Actions (Native Save File Dialog + Copy JSON) -->
                  <div class="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      class="dt-spring-press h-9 px-4 rounded-full border-0 bg-[var(--accent)] text-[var(--accent-fg)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      :disabled="exportingBackup"
                      data-backup-export-file-btn data-setting="exportFile"
                      @click="onExportJsonFile"
                    >
                      <Icon :icon="iconDownload" class="w-4 h-4" />
                      <span>{{ t('desktop.settings.exportFile') }}</span>
                    </button>

                    <button
                      type="button"
                      class="dt-ghost-btn !h-9 !px-4 !rounded-full !text-[12.5px]"
                      data-backup-copy-json-btn data-setting="copyJson"
                      @click="onCopyBackupJson"
                    >
                      <Icon :icon="iconCopy" class="w-4 h-4" />
                      <span>{{ t('desktop.settings.copyJson') }}</span>
                    </button>

                    <button
                      type="button"
                      class="dt-ghost-btn !h-9 !px-4 !rounded-full !text-[12.5px]"
                      data-backup-import-file-btn data-setting="importRestore"
                      @click="triggerImportFile"
                    >
                      <Icon :icon="iconUpload" class="w-4 h-4" />
                      <span>{{ t('desktop.settings.importRestore') }}</span>
                    </button>
                    <input ref="importInputRef" type="file" accept="application/json,.json" class="hidden" @change="onImportFileChange" />
                  </div>
                </div>

                <!-- Paste JSON Direct Restore Area -->
                <div class="p-5 space-y-3" data-setting="backupPasteTitle">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                      <Icon :icon="iconClipboardText" class="w-4 h-4 am-accent-text" />
                      <span>{{ t('desktop.settings.backupPasteTitle') }}</span>
                    </div>
                    <span
                      v-if="pasteBackupValidation?.valid"
                      class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/14 text-emerald-500 tabular-nums"
                    >
                      {{ pasteBackupValidation.app }} · {{ pasteBackupValidation.plays }} {{ t('stats.songUnit') }}
                    </span>
                    <span
                      v-else-if="pasteBackupValidation && !pasteBackupValidation.valid"
                      class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/14 text-rose-500"
                    >
                      {{ pasteBackupValidation.error }}
                    </span>
                  </div>

                  <textarea
                    v-model="pasteBackupJson"
                    rows="4"
                    class="w-full p-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--dt-hairline)] focus:border-[var(--accent)] outline-none text-[12px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] resize-y"
                    :placeholder="t('desktop.settings.backupPastePlaceholder')"
                    data-backup-paste-input
                  />

                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div
                      v-if="backupStatusNotice"
                      class="text-[12px] font-medium"
                      :class="backupStatusNotice.tone === 'success' ? 'text-emerald-500' : 'text-rose-500'"
                    >
                      {{ backupStatusNotice.text }}
                    </div>
                    <span v-else class="text-[11.5px] text-[var(--text-tertiary)]">
                      {{ t('desktop.settings.backupPasteHint') }}
                    </span>

                    <div class="flex items-center gap-2 ml-auto">
                      <button
                        v-if="pasteBackupJson.trim()"
                        type="button"
                        class="dt-ghost-btn !h-8 !px-3 !rounded-full !text-[12px]"
                        @click="pasteBackupJson = ''"
                      >
                        {{ t('common.clear') }}
                      </button>
                      <button
                        type="button"
                        :disabled="!pasteBackupValidation?.valid || restoringBackup"
                        class="dt-spring-press h-8 px-4 rounded-full border-0 bg-[var(--accent)] text-[var(--accent-fg)] text-[12px] font-semibold cursor-pointer disabled:opacity-40"
                        data-backup-paste-apply-btn
                        @click="onApplyPastedBackup"
                      >
                        {{ t('desktop.settings.backupApplyPasteBtn') }}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section v-if="shows('about')" data-setting="catAbout" :aria-label="t('desktop.settings.catAbout')">
            <DesktopAbout />
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dt-setting-found {
  animation: dt-setting-reveal 2.2s ease-out;
}

@keyframes dt-setting-reveal {
  0%, 40% { box-shadow: inset 0 0 0 2px var(--accent); background-color: var(--dt-selected-row); }
  100% { box-shadow: inset 0 0 0 2px transparent; }
}

@media (prefers-reduced-motion: reduce) {
  .dt-setting-found { animation-timing-function: step-end; }
}

.dt-settings-layout {
  flex-direction: row;
  align-items: flex-start;
}

.dt-settings-rail {
  width: 56px;
  position: sticky;
  top: 12px;
  transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.dt-settings-cat-btn {
  justify-content: center;
  padding-inline: 0;
}

.dt-settings-cat-label {
  display: none;
}

[data-settings-cat="about"] {
  margin-top: 9px;
}

[data-settings-cat="about"]::before {
  content: '';
  position: absolute;
  inset: -7px 6px auto;
  border-top: 1px solid var(--dt-hairline);
}

.dt-rail-tooltip {
  position: absolute;
  left: calc(100% + 10px);
  top: 50%;
  transform: translateY(-50%) translateX(-4px);
  padding: 5px 10px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  opacity: 0;
  transition: opacity 160ms ease, transform 160ms ease;
  z-index: 40;
}

.dt-settings-cat-btn:hover .dt-rail-tooltip {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}

@container dtstage (min-width: 780px) {
  .dt-settings-rail {
    width: 212px;
  }

  .dt-settings-cat-btn {
    justify-content: flex-start;
    padding-inline: 10px;
  }

  .dt-settings-cat-label {
    display: inline;
  }

  .dt-rail-tooltip {
    display: none;
  }
}
</style>
