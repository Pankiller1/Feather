import { phraseRange } from '@/utils/phraseLoop';
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, toRaw, watch } from 'vue';
import { isAndroidRuntime, isDesktopRuntime, isDesktopUiMode } from '@/platform/runtime';
import { useDesktopText } from '@/desktop/desktopText';
import { useNeteaseStore } from './netease';
import { createNeteaseReporter } from '@/services/netease/reporting';
import { radioBatch, validRadio, type NeteaseRadio, type RoamMode } from '@/services/netease/catalog';
import { canUseKugou, getMusicScope, getScopeRevision, scopedKey } from '@/services/providers/context';
import { readScopedValue } from '@/services/providers/storage';
import { buildShuffleOrder, movedQueueIndex } from '@/utils/queueOrder';
import type { AudioQuality, CoverPalette, ParsedLyrics, PlayMode, SleepTimerMode, Song, SongClimaxRange, UnblockCandidate } from '@/types/music';
import {
  echoPlayer,
  type AudioStreamSpecEvent,
  type LoudnessStatsEvent,
  type NativeCatalogTrackPayload,
  type UpcomingNativeTrack,
} from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import {
  cleanSongTitleAndArtist,
  getActiveKugouSessionSnapshot,
  kugouApi,
  type PersonalFmMode,
  type PersonalFmPoolId,
} from '@/services/kugou/kugouEngine';
import {
  clearCachedResolvedStream,
  buildAudioCacheKey,
  extractAvailableQualities,
  extractQualityHashesFromPrivilege,
  formatQualityShortName,
  isDirectAudioUri,
  isLanNasAudioUri,
  isLocalAudioUri,
  qualitiesUpTo,
  resolvePlayableStream,
} from '@/services/playback/urlResolver';
import {
  getSongEffectLabel,
  sanitizeSongEffectId,
  type SongEffectId,
} from '@/constants/songEffects';
import { decidePlaybackRecovery, MAX_STREAM_RECOVERY_ATTEMPTS } from '@/services/playback/playbackRecovery';
import { createDesktopKaraoke } from '@/services/playback/desktopKaraoke';
import { createVinylTransport } from '@/services/playback/vinyl';
import { fetchLyricsForSong, type FetchLyricsOptions } from '@/services/playback/krcParser';
import { preparePlaybackLyrics } from '@/services/playback/lyricPhrases';
import {
  DEFAULT_APPLE_PALETTE,
  extractPaletteFromCoverUrl,
  resolveAccentForeground,
} from '@/services/playback/coverPalette';
import { getTrackKey } from '@/services/playback/trackUtils';
import { createListeningClock, prependRecent } from '@/utils/listeningHistory';
import {
  createShuffleBagForQueue,
  removeIndexFromShuffleBag,
  shiftShuffleBagForInsert,
  shuffleBoundarySize,
} from '@/utils/shuffleBag';
import { pluginRuntime } from '@/services/plugins/pluginRuntime';
import {
  prependSongsToPlaylistSnapshot,
  readPlaylistSnapshot,
  removeSongsFromPlaylistSnapshot,
} from '@/services/playback/playlistSnapshotCache';
import { useSettingsStore } from './settings';
import { useStatsStore } from './stats';
import { useUiStore } from './ui';
import { useNetworkStore } from './network';
import { useAccountsStore } from './accounts';
import { useNeteaseLibraryStore } from './neteaseLibrary';

const RECENT_KEY = 'player.recent.v1';
const QUEUE_KEY = 'player.queue.v1';
const FM_CONFIG_KEY = 'player.fm.config.v1';
const LOCAL_FAVORITES_KEY = 'local.favorites.v1';

export function isLocalTrackSong(song?: Partial<Song> | null): boolean {
  if (!song) return false;
  if (isLocalAudioUri(song.resolvedUrl)) return true;
  if (song.localFilePath) return true;
  if (song.platform && song.platform !== 'kugou') return false;
  const rawHash = String(song.hash || '').trim().toLowerCase();
  const rawId = String(song.id || '').trim().toLowerCase();
  if (rawHash.startsWith('local_') || rawHash.startsWith('local:') || rawId.startsWith('local_') || rawId.startsWith('local:')) {
    return true;
  }
  return !rawHash && Boolean(song.resolvedUrl);
}

export function getLocalFavoriteKey(song?: Partial<Song> | null): string {
  if (!song) return '';
  const uri = String(song.resolvedUrl || '').trim();
  if (uri && isLocalAudioUri(uri)) return `uri:${uri}`;
  const path = String(song.localFilePath || '').trim();
  if (path) return `path:${path.toLowerCase()}`;
  const h = String(song.hash || '').trim().toLowerCase();
  if (h) return `hash:${h}`;
  const id = String(song.id || '').trim().toLowerCase();
  if (id) return `id:${id}`;
  return `meta:${String(song.artist || '').trim().toLowerCase()}::${String(song.title || '').trim().toLowerCase()}`;
}

export interface FmStationSelection {
  fmid: string;
  fmtype: number;
  name: string;
  coverUrl?: string;
}

export interface LastFmSongSummary {
  title: string;
  artist: string;
  coverUrl: string;
}

interface PersistedFmConfig {
  mode: PersonalFmMode;
  poolId: PersonalFmPoolId;
  station: FmStationSelection | null;
  lastSong?: LastFmSongSummary | null;
}

export interface PersistedQueue {
  radio?: NeteaseRadio;
  queue: Song[];
  currentIndex: number;
  playMode: PlayMode;
  currentTimeMs?: number;
  stopAfterCurrent?: boolean;
  shufflePending?: number[];
  pinnedIndices?: number[];
  history?: number[];
}

export function buildPersistedQueueSnapshot(
  fullQueue: readonly Song[],
  currentIdx: number,
  mode: PlayMode,
  positionMs = 0,
  trackDurationMs = 0,
  maxItems = 300,
): PersistedQueue {
  const safeDuration = Math.max(0, Math.round(trackDurationMs || 0));
  const rawPos = Math.max(0, Math.round(positionMs || 0));
  // Don't save < 2s or final 3s of a finished track so restarting at EOF cleanly starts from 0:00
  const savedTimeMs =
    rawPos >= 2000 && (safeDuration <= 0 || rawPos < safeDuration - 3000) ? rawPos : 0;

  const total = fullQueue.length;
  if (total <= maxItems) {
    return {
      queue: [...fullQueue],
      currentIndex: currentIdx >= 0 && currentIdx < total ? currentIdx : total > 0 ? 0 : -1,
      playMode: mode,
      currentTimeMs: savedTimeMs,
    };
  }
  const safeCur = Math.max(0, Math.min(total - 1, currentIdx));
  const lead = Math.min(100, Math.floor(maxItems / 3));
  const maxStart = Math.max(0, total - maxItems);
  const start = Math.max(0, Math.min(maxStart, safeCur - lead));
  const sliced = fullQueue.slice(start, start + maxItems);
  return {
    queue: sliced,
    currentIndex: Math.max(0, Math.min(sliced.length - 1, safeCur - start)),
    playMode: mode,
    currentTimeMs: savedTimeMs,
  };
}

export function reorderQueueWithCurrentIndex<T>(
  items: readonly T[],
  currentIdx: number,
  fromIndex: number,
  toIndex: number,
): { queue: T[]; currentIndex: number } {
  const nextQueue = [...items];
  if (
    fromIndex < 0 ||
    fromIndex >= nextQueue.length ||
    toIndex < 0 ||
    toIndex >= nextQueue.length ||
    fromIndex === toIndex
  ) {
    return { queue: nextQueue, currentIndex: currentIdx };
  }
  const [moved] = nextQueue.splice(fromIndex, 1);
  nextQueue.splice(toIndex, 0, moved);
  let nextCurrent = currentIdx;
  if (currentIdx === fromIndex) {
    nextCurrent = toIndex;
  } else if (fromIndex < currentIdx && toIndex >= currentIdx) {
    nextCurrent = currentIdx - 1;
  } else if (fromIndex > currentIdx && toIndex <= currentIdx) {
    nextCurrent = currentIdx + 1;
  }
  return { queue: nextQueue, currentIndex: nextCurrent };
}

export function buildCenteredNativeCatalogWindow<T>(
  items: readonly T[],
  currentIdx: number,
  maxSize = 1200,
): { tracks: T[]; mappedIndex: number; startOffset: number } {
  const cap = Math.max(1, Math.floor(maxSize));
  if (items.length <= cap) {
    const safeIdx = currentIdx >= 0 && currentIdx < items.length ? currentIdx : items.length > 0 ? 0 : -1;
    return { tracks: [...items], mappedIndex: safeIdx, startOffset: 0 };
  }
  const clampedCur = currentIdx >= 0 && currentIdx < items.length ? currentIdx : 0;
  const backSpan = Math.floor(cap * 0.25);
  const maxStart = Math.max(0, items.length - cap);
  const startOffset = Math.max(0, Math.min(maxStart, clampedCur - backSpan));
  const tracks = items.slice(startOffset, startOffset + cap);
  return {
    tracks,
    mappedIndex: clampedCur - startOffset,
    startOffset,
  };
}

export const usePlayerStore = defineStore('player', () => {
  const queue = ref<Song[]>([]);
  const currentIndex = ref<number>(-1);
  const playMode = ref<PlayMode>('sequence');
  const radioStation = shallowRef<NeteaseRadio | null>(null);
  const neteaseRadio = computed(() => !canUseKugou() && queue.value.length && playMode.value === 'fm' ? radioStation.value : null);
  const radioLoading = ref(false);
  const fmMode = ref<PersonalFmMode>('normal');
  const fmPoolId = ref<PersonalFmPoolId>(0);
  const fmStation = ref<FmStationSelection | null>(null);
  const lastFmSong = ref<LastFmSongSummary | null>(null);
  const activeFmMode = ref<PersonalFmMode | ''>('');
  const activeFmPoolId = ref<PersonalFmPoolId | -1>(-1);
  const activeFmStationId = ref<string>('');
  const isPlaying = ref(false);
  const isBuffering = ref(false);
  const isResolving = ref(false);
  const isResolvingSlow = ref(false);
  const isBufferingSlow = ref(false);
  const playbackStalledReason = ref<'offline' | 'timeout' | 'error' | ''>('');
  const currentTimeMs = ref(0);
  const durationMs = ref(0);
  const audioEnergy = ref(0);
  const audioSpectrum = ref<number[]>(Array.from({ length: 16 }, () => 0));
  const playbackSpeed = ref<number>(1);
  const sourceTag = ref('');
  const availableQualities = ref<AudioQuality[]>([]);
  const activeStreamQuality = ref<AudioQuality | null>(null);
  const qualityCapReason = ref('');
  const activeSongEffectId = ref<SongEffectId>('off');
  const activeSongEffectLabel = ref<string>('');
  const songEffectSwitching = ref<boolean>(false);
  const songEffectSlow = ref<boolean>(false);
  const songEffectFallbackForCurrent = ref<boolean>(false);
  const palette = ref<CoverPalette>(DEFAULT_APPLE_PALETTE);
  const paletteCoverUrl = ref('');

  const lyrics = ref<ParsedLyrics>({
    lines: [],
    hasWordTiming: false,
    hasTranslation: false,
    source: 'none',
  });
  const lyricsLoading = ref(false);

  const recentPlays = ref<Song[]>([]);
  const localFavorites = ref<Song[]>([]);
  const localFavoriteKeys = computed<Set<string>>(() => {
    const out = new Set<string>();
    for (const s of localFavorites.value) {
      const k = getLocalFavoriteKey(s);
      if (k) out.add(k);
    }
    return out;
  });
  const favoriteHashes = ref<Set<string>>(new Set());
  const cloudFavoriteSongs = shallowRef<Song[]>([]);
  const favoriteFileIds = ref<Map<string, number>>(new Map());
  const favoriteListId = ref<string>('');
  const favoriteGlobalId = ref<string>('');

  // Sleep timer & bedtime comfort state (wall-clock deadline + native Android service backup — zero drift in Doze/background)
  const sleepTimerMode = ref<SleepTimerMode>('off');
  const sleepRemainingSec = ref<number>(0);
  const sleepGuardActive = ref(false);
  let sleepDeadlineAtMs = 0;
  let sleepInterval: ReturnType<typeof setInterval> | null = null;
  let sleepVisibilityBound = false;

  // Real-time ITU-R BS.1770 loudness telemetry streamed from PureToneDspAudioProcessor / Rust DSP
  const loudnessTelemetry = ref<LoudnessStatsEvent>({
    measuredLufs: -11,
    targetLufs: -11,
    appliedGainDb: 0,
    integratedLufs: -70,
    levelingEnabled: false,
  });

  // Honest real-time Symphonia decoded audio stream specification (codec, sampleRate, bitDepth, bitrateKbps)
  const activeAudioSpec = ref<AudioStreamSpecEvent | null>(null);

  // High-frequency monotonic sub-millisecond interpolation anchor for 120Hz KRC karaoke
  const lastSampleTimeMs = ref(0);
  const lastSampleAt = ref(0);
  const monotonicNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  let trackSeq = 0;
  // Keep native sequence numbers monotonic across switches. An idle restored
  // queue has no corresponding decoder, even when trackSeq is nonzero.
  let idleSeq = 0;
  let sessionSuspended = false;
  let sessionVersion = 0;
  let playerScope = getMusicScope();

  function sessionKey(base: string) {
    return isDesktopUiMode() ? scopedKey(base, playerScope) : base;
  }

  function readSession<T>(base: string, fallback: T) {
    return isDesktopUiMode()
      ? readScopedValue(base, fallback, playerScope)
      : echoSystem.kvGetJson(base, fallback);
  }

  function acceptsTrack(song: Song) {
    if (sessionSuspended || !song) return false;
    if (isLocalAudioUri(song.resolvedUrl)) return true;
    return canUseKugou()
      ? !song.platform || song.platform === 'kugou'
      : song.platform === 'netease' && /^[1-9]\d*$/.test(song.id);
  }

  function acceptsQueue(songs: readonly Song[]) {
    return !sessionSuspended && songs.every(acceptsTrack);
  }

  function hasAudioResolvers() {
    return canUseKugou() && pluginRuntime.hasAudioResolvers();
  }

  function ignoreNativeEvent(seq: number) {
    return sessionSuspended || seq < trackSeq || (idleSeq > 0 && trackSeq === idleSeq);
  }

  let fmSwitchSeq = 0;
  let songEffectOpSeq = 0;
  let songEffectSlowTimer: ReturnType<typeof setTimeout> | null = null;
  let resolvingSlowTimer: ReturnType<typeof setTimeout> | null = null;
  let bufferingSlowTimer: ReturnType<typeof setTimeout> | null = null;
  let listenersBound = false;

  function clearSongEffectTimers() {
    if (songEffectSlowTimer !== null) {
      clearTimeout(songEffectSlowTimer);
      songEffectSlowTimer = null;
    }
  }

  function clearResolvingSlowTimer() {
    if (resolvingSlowTimer !== null) {
      clearTimeout(resolvingSlowTimer);
      resolvingSlowTimer = null;
    }
    isResolvingSlow.value = false;
  }

  function armResolvingSlowTimer(expectedSeq: number) {
    clearResolvingSlowTimer();
    resolvingSlowTimer = setTimeout(() => {
      resolvingSlowTimer = null;
      if (expectedSeq === trackSeq && isResolving.value) {
        isResolvingSlow.value = true;
      }
    }, 2500);
  }

  function clearBufferingSlowTimer() {
    if (bufferingSlowTimer !== null) {
      clearTimeout(bufferingSlowTimer);
      bufferingSlowTimer = null;
    }
    isBufferingSlow.value = false;
  }

  function armBufferingSlowTimer(expectedSeq: number) {
    clearBufferingSlowTimer();
    bufferingSlowTimer = setTimeout(() => {
      bufferingSlowTimer = null;
      if (expectedSeq === trackSeq && isBuffering.value && !isResolving.value) {
        isBufferingSlow.value = true;
      }
    }, 2500);
  }
  let notifPromptedThisSession = false;
  let prefetchVersion = 0;
  let prefetchTimer: ReturnType<typeof setTimeout> | null = null;
  // One pending order drives prefetch, the cover rail, the mini player and the queue.
  // Play Next inserts into that same order so subsequent drags take precedence.
  const shuffleBag = shallowRef<number[]>([]);
  const playbackHistory = shallowRef<number[]>([]);
  const pinnedQueueIndices = shallowRef<number[]>([]);
  const stopAfterCurrent = ref(false);
  let atQueueEnd = false;
  const shufflePlaybackOrder = computed(() =>
    playMode.value === 'shuffle'
      ? buildShuffleOrder(queue.value.length, currentIndex.value, playbackHistory.value, shuffleBag.value)
      : [],
  );
  const queueOrder = computed(() =>
    playMode.value === 'shuffle'
      ? shufflePlaybackOrder.value
      : Array.from({ length: queue.value.length }, (_, i) => i),
  );

  function buildShuffleBag(current: number) {
    // Account archives hydrate asynchronously after a desktop provider switch.
    const ready = !isDesktopUiMode() || (statsStore.tracksAccountId === playerScope.userId &&
      statsStore.archiveScope.startsWith('.netease.') === (playerScope.platform === 'netease'));
    return createShuffleBagForQueue(toRaw(queue.value), {
      currentIndex: current,
      history: playbackHistory.value,
      pinned: pinnedQueueIndices.value,
      stats: ready ? toRaw(statsStore.listenedTracks) : undefined,
    });
  }
  function ensureShuffleBag() {
    if (playMode.value === 'shuffle' && !shuffleBag.value.length && queue.value.length > 1) {
      shuffleBag.value = buildShuffleBag(currentIndex.value);
    }
  }
  function consumeShuffleIndex(index: number) {
    if (playMode.value === 'shuffle') shuffleBag.value = shuffleBag.value.filter((i) => i !== index);
  }
  function handleShuffleAfterQueueRemove(index: number) {
    playbackHistory.value = removeIndexFromShuffleBag(playbackHistory.value, index);
    pinnedQueueIndices.value = removeIndexFromShuffleBag(pinnedQueueIndices.value, index);
    shuffleBag.value = removeIndexFromShuffleBag(shuffleBag.value, index);
  }
  function handleShuffleAfterQueueInsert(index: number, pinned = false, count = 1) {
    playbackHistory.value = shiftShuffleBagForInsert(playbackHistory.value, index, count);
    const pins = shiftShuffleBagForInsert(pinnedQueueIndices.value, index, count);
    pinnedQueueIndices.value = pinned ? [index, ...pins] : pins;
    if (playMode.value === 'shuffle') {
      shuffleBag.value = shiftShuffleBagForInsert(shuffleBag.value, index, count);
      if (pinned) setShuffleNextIndex(index);
    }
  }
  function consumePinnedKeyAt(index: number) {
    pinnedQueueIndices.value = pinnedQueueIndices.value.filter((i) => i !== index);
  }
  function setShuffleNextIndex(index: number) {
    if (playMode.value !== 'shuffle') return;
    if (index < 0) {
      ensureShuffleBag();
    } else {
      shuffleBag.value = [index, ...shuffleBag.value.filter((i) => i !== index)];
    }
  }
  function historyLimit() {
    return Math.max(512, shuffleBoundarySize(queue.value.length));
  }
  function rememberDeparture(target: number) {
    if (target === currentIndex.value || currentIndex.value < 0) return;
    resetQueueUndo();
    // Failed loads and abandoned pending requests have never played.
    if (isResolving.value || playbackStalledReason.value) return;
    playbackHistory.value = [...playbackHistory.value.slice(1 - historyLimit()), currentIndex.value];
  }
  function resetQueueSession() {
    resetQueueUndo();
    stopAfterCurrent.value = false;
    atQueueEnd = false;
    playbackHistory.value = [];
    pinnedQueueIndices.value = [];
    shuffleBag.value = [];
  }
  let lastLiveLyricSent = '';
  let lastDesktopLyricKey = '';
  const listeningClock = createListeningClock();
  const neteaseReporter = createNeteaseReporter();
  let activeTrackCacheKey = '';
  let activeTrackIsUnblocked = false;
  let activeSongEffectUrl = '';
  let lastOriginalSourceTag = '';
  const upcomingTrackMeta = new Map<
    number,
    {
      sourceTag: string;
      quality: AudioQuality;
      availableQualities?: AudioQuality[];
      qualityCapReason?: string;
      effectId: SongEffectId;
      effectLabel: string;
      effectUrl: string;
      effectFallback: boolean;
    }
  >();
  let recoveryAttemptsForCurrentTrack = 0;
  let recoveryInFlight = false;
  let needsRecoveryResumeOnPlay = false;
  let pendingSeekTargetMs = -1;
  let pendingSeekGuardUntil = 0;
  let lastHandledEndedSeq = -1;
  let autoSkipStreak = 0;
  const MAX_AUTO_SKIP_STREAK = 5;
  let reconcileInFlight = false;
  let nativeCatalogSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let nativeCatalogOffset = 0;

  function toNativeCatalogIndex(fullIdx: number): number {
    if (fullIdx < 0) return -1;
    const rel = fullIdx - nativeCatalogOffset;
    return rel >= 0 ? rel : fullIdx;
  }

  function fromNativeCatalogIndex(nativeIdx: number): number {
    if (nativeIdx < 0) return -1;
    const full = nativeIdx + nativeCatalogOffset;
    return full >= 0 && full < queue.value.length ? full : -1;
  }

  const settingsStore = useSettingsStore();
  const neteaseQuality = ref<AudioQuality>('320');
  const preferredQuality = computed(() => canUseKugou() ? settingsStore.quality : neteaseQuality.value);
  let qualityRequest = 0;
  let qualityWrite = Promise.resolve();
  const statsStore = useStatsStore();
  const accountsStore = useAccountsStore();
  let favoriteAccountVersion = 0;
  function resetCloudFavorites() {
    favoriteAccountVersion++;
    cloudFavoriteSongs.value = [];
    favoriteHashes.value = new Set();
    favoriteFileIds.value = new Map();
    favoriteListId.value = '';
    favoriteGlobalId.value = '';
    cachedCloudFavoritesForCar = [];
  }
  watch(() => accountsStore.activeAccount?.userid, resetCloudFavorites, { flush: 'sync' });
  watch(() => statsStore.archiveScope, listeningClock.reset);

  const currentSong = computed<Song | null>(() => {
    if (currentIndex.value < 0 || currentIndex.value >= queue.value.length) return null;
    return queue.value[currentIndex.value] || null;
  });

  const { karaoke, ktvLyrics, enterKtvStage, prepareNextKaraoke, setKaraokeMix, holdKaraokeOriginal, exitKaraoke, karaokeFailed } =
    createDesktopKaraoke(
      () => currentSong.value,
      () => trackSeq,
      () => !isResolving.value && !isBuffering.value && !songEffectSwitching.value &&
        !playbackStalledReason.value && !sessionSuspended && trackSeq !== idleSeq && !activeTrackIsUnblocked,
      () => lyricsLoading.value ? null : lyrics.value,
    );

  /** Exact next track that `next()` will advance to (honors Shuffle cache, Repeat-One, and Sequence). */
  const upcomingNextSong = computed<Song | null>(() => {
    const len = queue.value.length;
    if (len <= 1 || currentIndex.value < 0) return null;
    if (playMode.value === 'repeat-one') {
      return queue.value[currentIndex.value] || null;
    }
    if (playMode.value === 'shuffle') {
      return queue.value[shuffleBag.value[0]] || null;
    }
    if (neteaseRadio.value) return queue.value[currentIndex.value + 1] || null;
    return queue.value[(currentIndex.value + 1) % len] || null;
  });

  // Manual skips leave repeat-one, and previous follows listening history even
  // after a queue edit. Keep cover previews in sync with those same targets.
  const previousIndex = computed(() => playbackHistory.value.at(-1)
    ?? (currentIndex.value - 1 + queue.value.length) % queue.value.length);
  const manualNeighbors = computed(() => {
    const items = queue.value;
    const i = currentIndex.value;
    if (items.length < 2 || i < 0) return { previous:null, next:null };
    const next = playMode.value === 'shuffle' ? items[shuffleBag.value[0]]
      : items[i + 1] ?? (playMode.value === 'fm' || neteaseRadio.value ? null : items[0]);
    return { previous:items[previousIndex.value], next };
  });

  const fmSummaryLabel = computed(() => {
    if (fmMode.value === 'radio') {
      return fmStation.value?.name || '风格电台';
    }
    const modeName =
      fmMode.value === 'small' ? '小众 Radio' : fmMode.value === 'peak' ? '速览 Radio' : '红心 Radio';
    const poolName = fmPoolId.value === 1 ? '风格' : fmPoolId.value === 2 ? '探索' : '口味';
    return `${modeName} · ${poolName}`;
  });

  async function persistFmConfig() {
    await echoSystem.kvSetJson(sessionKey(FM_CONFIG_KEY), {
      mode: fmMode.value,
      poolId: fmPoolId.value,
      station: fmStation.value,
      lastSong: lastFmSong.value,
    });
  }

  function recordLastFmSong(song: Song | null) {
    if (!song?.coverUrl) return;
    const prev = lastFmSong.value;
    if (prev && prev.coverUrl === song.coverUrl && prev.title === song.title && prev.artist === song.artist) {
      return;
    }
    lastFmSong.value = {
      title: song.title || '',
      artist: song.artist || '',
      coverUrl: song.coverUrl,
    };
    void persistFmConfig();
  }

  function setPersonalFmPreferences(partial: {
    mode?: PersonalFmMode;
    poolId?: PersonalFmPoolId;
    station?: PersistedFmConfig['station'];
  }) {
    if (partial.mode) fmMode.value = partial.mode;
    if (partial.poolId !== undefined) fmPoolId.value = partial.poolId;
    if (partial.station !== undefined) fmStation.value = partial.station;
    void persistFmConfig();
  }

  const radioText = useDesktopText();

  async function startNeteaseRadio(input: { kind: 'roam'; mode: RoamMode } |
    { kind: 'heartbeat'; seed: Song; favoriteId?: string }) {
    if (sessionSuspended || canUseKugou()) return;
    const account = useNeteaseStore();
    if (!account.loggedIn || !getMusicScope().userId) return account.openLogin();
    const ui = useUiStore();
    const revision = getScopeRevision();
    const seq = trackSeq;
    const token = ++fmSwitchSeq;
    const current = () => revision === getScopeRevision() && seq === trackSeq && token === fmSwitchSeq && !sessionSuspended;
    radioLoading.value = true;
    try {
      let station: NeteaseRadio;
      const initial: Song[] = [];
      if (input.kind === 'heartbeat') {
        if (!acceptsTrack(input.seed) || isLocalTrackSong(input.seed) || input.seed.isGray) return;
        // Intelligence requires a supported source collection even when the
        // listener chose the seed from search or a different playlist.
        const playlist = input.favoriteId ||
          (await useNeteaseLibraryStore().loadPlaylists()).find(list => list.isFavorite)?.id;
        if (!current()) return;
        if (!playlist) {
          ui.showToast(radioText('未找到「我喜欢的音乐」，暂时无法开启心动模式', '找不到「我喜歡的音樂」，暫時無法開啟心動模式', 'Liked Songs is required for Heartbeat.'));
          return;
        }
        station = { kind: 'heartbeat', playlist };
        initial.push(input.seed);
      } else {
        station = { kind: 'roam', mode: input.mode };
      }
      const batch = await radioBatch(station, initial);
      if (!current() || !account.loggedIn) return;
      if (!batch.length) {
        ui.showToast(radioText('暂无可播放的推荐，请稍后重试', '暫無可播放的推薦，請稍後重試', 'No playable recommendations. Try again later.'));
        return;
      }
      radioStation.value = station;
      await playQueue([...initial, ...batch], 0, 'fm');
      if (station.kind === 'heartbeat' && neteaseRadio.value === station && isPlaying.value) {
        ui.showToast(radioText('已开启心动模式', '已開啟心動模式', 'Heartbeat is on'));
      }
    } catch {
      if (current()) {
        if (account.expired) account.openLogin();
        else ui.showToast(radioText('加载网易云推荐失败，请重试', '載入網易雲推薦失敗，請重試', 'Couldn’t load recommendations. Try again.'));
      }
    } finally {
      if (token === fmSwitchSeq) radioLoading.value = false;
    }
  }

  // A manual skip at the boundary and gapless prefetch can need the same batch.
  let refill: { station: NeteaseRadio; queue: Song[]; done: Promise<void> } | undefined;
  function extendNeteaseRadio() {
    const station = neteaseRadio.value;
    const target = queue.value;
    if (!station || sessionSuspended || !useNeteaseStore().loggedIn) return;
    if (refill?.station === station && refill.queue === target) return refill.done;
    const revision = getScopeRevision();
    const done = radioBatch(station, target.slice(-100)).then(batch => {
      if (revision !== getScopeRevision() || sessionSuspended || queue.value !== target ||
          neteaseRadio.value !== station || stopAfterCurrent.value || !useNeteaseStore().loggedIn) return;
      const seen = new Set(target.slice(-100).map(item => item.id));
      const more = batch.filter(item => !seen.has(item.id));
      if (more.length) {
        target.push(...more);
        void persistQueue();
      }
    }).catch(() => {
      // A background miss is retried at the boundary, without interrupting audio.
    }).finally(() => {
      if (refill?.done === done) refill = undefined;
    });
    refill = { station, queue: target, done };
    return done;
  }

  async function fetchFmBatch(action: 'play' | 'garbage' = 'play'): Promise<Song[]> {
    if (sessionSuspended || !canUseKugou()) return [];
    if (fmMode.value === 'radio' && fmStation.value?.fmid) {
      return kugouApi.getFmStationSongs(fmStation.value.fmid, fmStation.value.fmtype || 2, 20);
    }
    const apiMode: 'normal' | 'small' | 'peak' =
      fmMode.value === 'small' ? 'small' : fmMode.value === 'peak' ? 'peak' : 'normal';
    const cur = currentSong.value;
    return kugouApi.getPersonalFm({
      mode: apiMode,
      songPoolId: fmPoolId.value,
      action,
      hash: action === 'garbage' ? cur?.hash : undefined,
      songid: action === 'garbage' && cur?.mixSongId ? String(cur.mixSongId) : undefined,
    });
  }

  async function fetchFmBatchResilient(action: 'play' | 'garbage' = 'play', maxRetries = 2): Promise<Song[]> {
    const version = sessionVersion;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (version !== sessionVersion) return [];
      try {
        const list = await fetchFmBatch(action);
        if (list.length > 0) return list;
      } catch {
        // retry with backoff below
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
    return [];
  }

  function songToNativeCatalogTrack(song: Song): NativeCatalogTrackPayload {
    return {
      id: song.id,
      hash: song.hash || '',
      hash320: song.hash320 || '',
      hashFlac: song.hashFlac || '',
      hashHigh: song.hashHigh || '',
      title: song.title || '未知歌曲',
      artist: song.artist || '未知歌手',
      album: song.album || '',
      coverUrl: song.coverUrl || '',
      durationMs: Math.max(0, Math.round((song.duration || 0) * 1000)),
      albumId: song.albumId || '',
      mixSongId: song.mixSongId || 0,
      resolvedUrl: song.resolvedUrl || '',
    };
  }

  function nativeCatalogTrackToSong(raw: NativeCatalogTrackPayload): Song {
    const cleaned = cleanSongTitleAndArtist(raw.title || '未知歌曲', raw.artist || '未知歌手');
    return {
      id: raw.id || raw.hash,
      hash: raw.hash || '',
      hash320: raw.hash320 || undefined,
      hashFlac: raw.hashFlac || undefined,
      hashHigh: raw.hashHigh || undefined,
      title: cleaned.title,
      artist: cleaned.artist,
      album: raw.album || '',
      coverUrl: raw.coverUrl || '',
      duration: Math.max(0, Math.round((raw.durationMs || 0) / 1000)),
      albumId: raw.albumId || undefined,
      mixSongId: raw.mixSongId || undefined,
    };
  }

  let cachedCloudFavoritesForCar: Song[] = [];
  let cachedLocalTracksForCar: Song[] = [];

  function syncCarBrowseCollections(favoritesOverride?: Song[], localOverride?: Song[]) {
    if (Array.isArray(favoritesOverride)) {
      cachedCloudFavoritesForCar = favoritesOverride.slice(0, 260);
    }
    if (Array.isArray(localOverride)) {
      cachedLocalTracksForCar = localOverride.slice(0, 260);
    }
    const mergedFavs: Song[] = [];
    const seen = new Set<string>();
    for (const s of [...localFavorites.value, ...cachedCloudFavoritesForCar]) {
      const key = (s.hash || s.id || `${s.title}|${s.artist}`).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      mergedFavs.push(s);
      if (mergedFavs.length >= 260) break;
    }
    const favPayload = mergedFavs.map(songToNativeCatalogTrack);
    const localPayload = cachedLocalTracksForCar.map(songToNativeCatalogTrack);
    void echoPlayer.syncCarBrowseCollections?.(favPayload, localPayload);
  }

  function syncNativeContextAndCatalog(immediate = false) {
    const pushNow = () => {
      nativeCatalogSyncTimer = null;
      // The desktop engine receives direct queue indices.
      if (isDesktopRuntime() || !canUseKugou()) return;
      const sess = getActiveKugouSessionSnapshot();
      const activeAcc = accountsStore.activeAccount;
      const effectiveFmMode = activeFmMode.value || fmMode.value;
      const effectiveFmPoolId = activeFmPoolId.value >= 0 ? activeFmPoolId.value : fmPoolId.value;
      const effectiveFmStationId =
        effectiveFmMode === 'radio' ? activeFmStationId.value || fmStation.value?.fmid || '' : fmStation.value?.fmid || '';
      void echoPlayer.syncNativePlaybackContext({
        archiveAccount: getMusicScope().userId,
        dfid: sess.dfid,
        mid: sess.mid,
        userid: sess.userid || activeAcc?.userid || '',
        token: sess.token || activeAcc?.token || '',
        vipToken: sess.vipToken || activeAcc?.vipToken || '',
        vipType: activeAcc?.vipType || 0,
        quality: settingsStore.quality,
        fmMode: effectiveFmMode,
        fmPoolId: effectiveFmPoolId,
        fmStationId: effectiveFmStationId,
        fmStationType: fmStation.value?.fmtype || 2,
      });
      const win = buildCenteredNativeCatalogWindow(queue.value, currentIndex.value, 1200);
      nativeCatalogOffset = win.startOffset;
      const catalog = win.tracks.map(songToNativeCatalogTrack);
      const pending = playMode.value === 'shuffle'
        ? shuffleBag.value.map(i => i - win.startOffset).filter(i => i >= 0 && i < catalog.length)
        : [];
      void echoPlayer.syncFullQueueCatalog(catalog, win.mappedIndex, stopAfterCurrent.value, pending);
    };
    if (nativeCatalogSyncTimer !== null) {
      clearTimeout(nativeCatalogSyncTimer);
      nativeCatalogSyncTimer = null;
    }
    if (immediate) {
      pushNow();
    } else {
      nativeCatalogSyncTimer = setTimeout(pushNow, 150);
    }
  }

  async function reconcileNativeStateFromService(forcePrefetch = false) {
    if (reconcileInFlight || sessionSuspended || (idleSeq > 0 && trackSeq === idleSeq)) return;
    const version = sessionVersion;
    reconcileInFlight = true;
    try {
      const snap = await echoPlayer.getState().catch(() => null);
      if (!snap || version !== sessionVersion) return;

      if (snap.hasNativeAppendedFmTracks) {
        const appended = await echoPlayer.drainNativeAppendedFmTracks();
        if (version !== sessionVersion) return;
        if (appended.length > 0) {
          const existingIds = new Set(queue.value.map((s) => s.id));
          const freshSongs = appended
            .map(nativeCatalogTrackToSong)
            .filter((s) => s.id && !existingIds.has(s.id));
          if (freshSongs.length > 0) {
            queue.value.push(...freshSongs);
            void persistQueue();
          }
        }
      }

      if (snap.trackSeq > trackSeq) {
        void exitKaraoke();
        trackSeq = snap.trackSeq;
        let matchedIdx = -1;
        if (snap.currentSongId) {
          matchedIdx = queue.value.findIndex((s) => s.id === snap.currentSongId);
        }
        if (
          matchedIdx < 0 &&
          typeof snap.currentQueueIndex === 'number' &&
          snap.currentQueueIndex >= 0
        ) {
          matchedIdx = fromNativeCatalogIndex(snap.currentQueueIndex);
        }
        if (matchedIdx >= 0 && matchedIdx !== currentIndex.value) {
          rememberDeparture(matchedIdx);
          consumePinnedKeyAt(matchedIdx);
          consumeShuffleIndex(matchedIdx);
          currentIndex.value = matchedIdx;
          ensureShuffleBag();
        }
        isPlaying.value = snap.isPlaying;
        isBuffering.value = snap.isBuffering;
        currentTimeMs.value = snap.currentTimeMs;
        if (snap.durationMs > 0) durationMs.value = snap.durationMs;
        lastSampleTimeMs.value = snap.currentTimeMs;
        lastSampleAt.value = monotonicNow();
        recoveryAttemptsForCurrentTrack = 0;
        needsRecoveryResumeOnPlay = false;
        playbackStalledReason.value = '';
        autoSkipStreak = 0;

        const song = currentSong.value;
        if (song) {
          if (!snap.durationMs) durationMs.value = (song.duration || 0) * 1000;
          void refreshCoverPalette(song.coverUrl);
          void loadLyrics(song);
          listeningClock.reset();
          void persistQueue();
          void echoPlayer.setFavoriteState(isCurrentFavorite.value);
        }
        syncNativeContextAndCatalog(true);
        if (snap.isPlaying) {
          scheduleNextTrackPrefetch(trackSeq, 0);
        }
        return;
      }

      isPlaying.value = snap.isPlaying;
      isBuffering.value = snap.isBuffering;
      if (snap.currentTimeMs > 0) {
        currentTimeMs.value = snap.currentTimeMs;
        lastSampleTimeMs.value = snap.currentTimeMs;
        lastSampleAt.value = monotonicNow();
      }
      if (snap.durationMs > 0) durationMs.value = snap.durationMs;
      if (forcePrefetch && snap.isPlaying && currentSong.value && trackSeq > 0) {
        scheduleNextTrackPrefetch(trackSeq, 0);
      }
    } finally {
      reconcileInFlight = false;
    }
  }

  function isSongFavorite(song?: Partial<Song> | null): boolean {
    if (!song) return false;
    if (isLocalTrackSong(song)) {
      const lk = getLocalFavoriteKey(song);
      return Boolean(lk && localFavoriteKeys.value.has(lk));
    }
    // The owning catalog determines likes, even if another audio source
    // provided playback. A NetEase ID must never match a KuGou hash.
    if (song.platform === 'netease') return !canUseKugou() && useNeteaseLibraryStore().isLiked(song);
    if (!canUseKugou()) return false;
    const h = song.hash?.toLowerCase();
    return Boolean(h && favoriteHashes.value.has(h));
  }

  function isFavoriteBusy(song?: Partial<Song> | null): boolean {
    return song?.platform === 'netease' && !canUseKugou() && !isLocalTrackSong(song) && useNeteaseLibraryStore().busy;
  }

  const isCurrentFavorite = computed(() => isSongFavorite(currentSong.value));

  const sleepTimerBadge = computed(() => {
    if (sleepTimerMode.value === 'off') return '';
    if (sleepTimerMode.value === 'track') return '本曲后停';
    const sec = Math.max(0, sleepRemainingSec.value);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  });

  function applyPaletteToCss(p: CoverPalette) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const mode = settingsStore.accentMode;
    let lightHex = p.accentLight;
    let darkHex = p.accentDark;
    if (mode === 'apple-music-red') {
      lightHex = '#fa2d48';
      darkHex = '#ff4d6d';
    } else if (mode === 'moonlit-indigo') {
      lightHex = DEFAULT_APPLE_PALETTE.accentLight;
      darkHex = DEFAULT_APPLE_PALETTE.accentDark;
    }
    const hexToRgbTuple = (hex: string, fallback: string) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
      if (!m) return fallback;
      const n = parseInt(m[1], 16);
      return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    };
    root.style.setProperty('--accent-light', lightHex);
    root.style.setProperty('--accent-dark', darkHex);
    root.style.setProperty('--accent-light-rgb', hexToRgbTuple(lightHex, '52, 86, 190'));
    root.style.setProperty('--accent-dark-rgb', hexToRgbTuple(darkHex, '107, 150, 255'));
    root.style.setProperty('--accent-fg-light', resolveAccentForeground(lightHex));
    root.style.setProperty('--accent-fg-dark', resolveAccentForeground(darkHex));
    root.style.setProperty('--fluid-1', p.fluidColors[0]);
    root.style.setProperty('--fluid-2', p.fluidColors[1]);
    root.style.setProperty('--fluid-3', p.fluidColors[2]);
    root.style.setProperty('--fluid-4', p.fluidColors[3]);
  }

  // Shared Chorus / Climax range for both Desktop & Mobile scrubbers
  const climaxRange = ref<SongClimaxRange | null>(null);
  let climaxSeq = 0;
  let climaxRetryTimer: ReturnType<typeof setTimeout> | null = null;

  function clearClimaxTimer() {
    if (climaxRetryTimer) {
      clearTimeout(climaxRetryTimer);
      climaxRetryTimer = null;
    }
  }

  async function tryAcousticClimaxFallback(seq: number): Promise<boolean> {
    if (typeof echoPlayer?.getTrackAcousticProfile !== 'function') return false;
    const profile = await echoPlayer.getTrackAcousticProfile().catch(() => null);
    if (seq !== climaxSeq) return true;
    if (
      profile?.found &&
      Number.isFinite(profile.climaxStartMs) &&
      Number.isFinite(profile.climaxEndMs) &&
      Number(profile.climaxEndMs) > Number(profile.climaxStartMs) + 5000
    ) {
      climaxRange.value = {
        startMs: Number(profile.climaxStartMs),
        endMs: Number(profile.climaxEndMs),
      };
      return true;
    }
    return false;
  }

  function estimateChorusRangeFromLyrics(
    lines: Array<{ startMs: number; text: string }>,
    durMs: number,
  ): SongClimaxRange | null {
    const safeDur = Math.max(0, Math.round(durMs));
    if (safeDur < 45_000) return null;

    // 1. Detect repeated chorus hook lines inside 18%..82% of the song
    if (Array.isArray(lines) && lines.length >= 6) {
      const normalizeLine = (txt: string) =>
        String(txt || '')
          .toLowerCase()
          .replace(/[\s\-_.,!?;:'"()[\]{}【】（）《》「」『』、，。！？；：·•~`@#$%^&*+=|\\/<>]+/g, '')
          .trim();
      const seen = new Map<string, number[]>();
      const minStart = Math.round(safeDur * 0.16);
      const maxStart = Math.round(safeDur * 0.84);
      for (const ln of lines) {
        if (!Number.isFinite(ln.startMs) || ln.startMs < minStart || ln.startMs > maxStart) continue;
        const norm = normalizeLine(ln.text);
        if (norm.length < 4) continue;
        const list = seen.get(norm) || [];
        list.push(ln.startMs);
        seen.set(norm, list);
      }
      let bestStart = -1;
      for (const timestamps of seen.values()) {
        if (timestamps.length >= 2 && timestamps[timestamps.length - 1] - timestamps[0] >= 18_000) {
          const candidate = timestamps[0];
          if (bestStart < 0 || candidate < bestStart) {
            bestStart = candidate;
          }
        }
      }
      if (bestStart >= minStart) {
        const span = Math.min(40_000, Math.max(22_000, Math.round(safeDur * 0.18)));
        const endMs = Math.min(safeDur - 4000, bestStart + span);
        if (endMs > bestStart + 8000) {
          return { startMs: bestStart, endMs };
        }
      }
    }

    // 2. Golden chorus window fallback (30%–48%) for classic/foreign tracks >= 90s
    if (safeDur >= 90_000) {
      const startMs = Math.round(safeDur * 0.30);
      const endMs = Math.min(safeDur - 5000, Math.round(safeDur * 0.48));
      if (endMs > startMs + 10_000) {
        return { startMs, endMs, durationOnly: true };
      }
    }
    return null;
  }

  function applyLyricOrGoldenClimaxFallback(song: Song | null, seq: number): boolean {
    if (!song || seq !== climaxSeq || (climaxRange.value && !climaxRange.value.durationOnly)) return false;
    const durMs = durationMs.value || (song.duration ? song.duration * 1000 : 0);
    const est = estimateChorusRangeFromLyrics(lyrics.value.lines, durMs);
    if (est) {
      climaxRange.value = est;
      return true;
    }
    return false;
  }

  async function refreshSongClimax(song: Song | null) {
    clearClimaxTimer();
    const seq = ++climaxSeq;
    climaxRange.value = null;
    if (!song) return;
    const durMs = durationMs.value || (song.duration ? song.duration * 1000 : 0);
    const hash = song.hash ? String(song.hash) : '';
    const clx = hash && canUseKugou() ? await kugouApi.getSongClimax(hash, durMs).catch(() => null) : null;
    if (seq !== climaxSeq) return;
    if (clx && clx.endMs > clx.startMs + 2000) {
      climaxRange.value = clx;
      return;
    }
    const foundNative = await tryAcousticClimaxFallback(seq);
    if (!foundNative && seq === climaxSeq) {
      applyLyricOrGoldenClimaxFallback(song, seq);
      climaxRetryTimer = setTimeout(() => {
        climaxRetryTimer = null;
        if (seq === climaxSeq) {
          void tryAcousticClimaxFallback(seq).then((ok) => {
            if (!ok) applyLyricOrGoldenClimaxFallback(song, seq);
          });
        }
      }, 1800);
    }
  }

  function jumpToClimax(): boolean {
    let clx = climaxRange.value;
    if (!clx && currentSong.value) {
      applyLyricOrGoldenClimaxFallback(currentSong.value, climaxSeq);
      clx = climaxRange.value;
    }
    if (!clx) return false;
    echoSystem.haptic('medium');
    void seek(clx.startMs, { autoResume: true });
    return true;
  }

  watch(
    () => [currentSong.value?.id, currentSong.value?.hash] as const,
    () => {
      void refreshSongClimax(currentSong.value);
    },
    { immediate: true },
  );

  watch(
    () => lyrics.value.lines.length,
    () => {
      if (currentSong.value && (!climaxRange.value || climaxRange.value.durationOnly)) {
        applyLyricOrGoldenClimaxFallback(currentSong.value, climaxSeq);
      }
    },
  );

  watch([palette, () => settingsStore.accentMode], ([p]) => applyPaletteToCss(p), { immediate: true });
  watch(isCurrentFavorite, (fav) => {
    void echoPlayer.setFavoriteState(fav);
  });
  watch(playMode, (mode) => {
    if (mode === 'shuffle') ensureShuffleBag();
    else shuffleBag.value = [];
    void echoPlayer.setPlayModeState(mode);
    syncNativeContextAndCatalog();
  }, { flush: 'sync' });
  watch([fmMode, fmPoolId, fmStation, () => settingsStore.quality], () => {
    syncNativeContextAndCatalog();
  });

  const QUALITY_RANK_MAP: Record<AudioQuality, number> = {
    '128': 1,
    '320': 2,
    flac: 3,
    high: 4,
  };

  function inferQualityFromAudioSpec(spec: AudioStreamSpecEvent): { quality: AudioQuality; label: string } | null {
    const codec = String(spec?.codec || '').trim().toUpperCase();
    if (!codec) return null;
    if (codec.startsWith('DSD')) {
      return { quality: 'high', label: codec };
    }
    const isLossless = codec === 'FLAC' || codec === 'ALAC' || codec === 'WAV' || codec === 'PCM';
    if (isLossless) {
      if ((spec.bitDepth || 0) >= 24 || (spec.sampleRate || 0) >= 88200 || (spec.bitrateKbps || 0) >= 1100) {
        return { quality: 'high', label: 'Hi-Res' };
      }
      return { quality: 'flac', label: codec === 'FLAC' ? '无损 FLAC' : `无损 ${codec}` };
    }
    if ((spec.bitrateKbps || 0) >= 256) {
      return { quality: '320', label: codec === 'OGG' || codec === 'OPUS' ? `${codec} 320k` : '高品 320k' };
    }
    if ((spec.bitrateKbps || 0) > 0) {
      return { quality: '128', label: codec === 'OGG' || codec === 'OPUS' ? `${codec} 128k` : '标准 128k' };
    }
    return null;
  }

  function isPlainOfficialQualityTag(tag: string): boolean {
    const clean = String(tag || '').trim();
    return (
      !clean ||
      /^(?:Hi-Res|无损\s*(?:FLAC|WAV|ALAC|PCM)|高品\s*320k|标准\s*128k|OGG\s*(?:128|320)k|OPUS\s*(?:128|320)k)$/i.test(
        clean,
      )
    );
  }

  let qualitySwitchSuppressWatch = false;

  function triggerLiveQualityReload(nextQ: AudioQuality) {
    const song = currentSong.value;
    if (!song || trackSeq === idleSeq || isResolving.value) return;
    if (activeSongEffectId.value !== 'off') {
      useUiStore().showToast(`已设为优先${formatQualityShortName(nextQ)}（切回原声后生效）`);
      return;
    }
    clearCachedResolvedStream(song);
    if (isAndroidRuntime()) {
      void changeStreamQuality(song, nextQ, ++qualityRequest);
      return;
    }
    const resumePos = currentTimeMs.value;
    const keepPlaying = isPlaying.value;
    void loadAndPlayCurrent(keepPlaying, undefined, {
      startPositionMs: resumePos,
      bypassCache: true,
      overrideQuality: nextQ,
      isRecovery: true,
    }).then((ok) => {
      if (!ok) return;
      const actualQ = activeStreamQuality.value || nextQ;
      const actualRank = QUALITY_RANK_MAP[actualQ] || 1;
      const targetRank = QUALITY_RANK_MAP[nextQ] || 1;
      if (actualRank < targetRank) {
        useUiStore().showToast(
          qualityCapReason.value ||
            `偏好已设为${formatQualityShortName(nextQ)}，当前实播${sourceTag.value || formatQualityShortName(actualQ)}`,
          3400,
        );
      } else {
        useUiStore().showToast(`已切换音质：${sourceTag.value || formatQualityShortName(nextQ)}`);
      }
    });
  }

  // Resolve before replacing the decoder so a failed upgrade leaves the
  // original stream playing. Only the latest request may replace the track.
  async function changeStreamQuality(song: Song, quality: AudioQuality, request: number) {
    const seq = trackSeq;
    const current = () => request === qualityRequest && trackSeq === seq && !sessionSuspended;
    try {
      const netease = song.platform === 'netease';
      const stream = await resolvePlayableStream(song, quality, netease ? { bypassCache: true } : {
        bypassCache: true, enableUnblock: hasAudioResolvers(), sourcePriority: settingsStore.audioSourcePriority,
      });
      if (!current() || song !== currentSong.value) return;
      const ok = await loadAndPlayCurrent(isPlaying.value, netease ? stream : undefined, {
        startPositionMs: currentTimeMs.value, overrideQuality: quality, isRecovery: true,
        resolvedStream: netease ? undefined : stream,
      });
      if (ok && request === qualityRequest) {
        useUiStore().showToast(stream.qualityCapReason || '已切换音质：' + stream.sourceTag);
      }
    } catch (error) {
      if (current()) useUiStore().showToast(error instanceof Error ? error.message : '音质切换失败');
    }
  }

  function applyNeteaseQuality(song: Song) {
    const quality = neteaseQuality.value;
    // NetEase's intermediate 192k stream shares the lowest internal tier with 128k.
    if (activeStreamQuality.value === quality && !(quality === '128' && sourceTag.value.includes('192k'))) {
      qualityCapReason.value = '';
      refreshQueuePrefetch();
      return;
    }
    void changeStreamQuality(song, quality, qualityRequest);
  }

  function selectQualityForCurrentTrack(nextQ: AudioQuality) {
    if (sessionSuspended) return false;
    if (!canUseKugou()) {
      const request = ++qualityRequest;
      const key = sessionKey('player.quality.v1');
      neteaseQuality.value = nextQ;
      qualityWrite = qualityWrite.then(() => echoSystem.kvSetJson(key, nextQ)).catch(() => {
        if (request === qualityRequest && !canUseKugou()) useUiStore().showToast('网易云音质偏好未能保存');
      });
      const song = currentSong.value;
      if (song?.platform === 'netease' && !isLocalTrackSong(song) && trackSeq !== idleSeq &&
          !isResolving.value && !playbackStalledReason.value) {
        applyNeteaseQuality(song);
      }
      return true;
    }
    const avail = availableQualities.value;
    if (currentSong.value && avail.length > 0 && !avail.includes(nextQ)) {
      useUiStore().showToast(
        qualityCapReason.value || `当前曲目/音源不支持${formatQualityShortName(nextQ)}`,
        2600,
      );
      return false;
    }
    const prevQ = settingsStore.quality;
    if (prevQ !== nextQ) {
      qualitySwitchSuppressWatch = true;
      settingsStore.quality = nextQ;
      qualitySwitchSuppressWatch = false;
      triggerLiveQualityReload(nextQ);
      return true;
    }
    // Same preference tapped while actual stream is lower -> force re-resolve for current track!
    if (currentSong.value && activeStreamQuality.value && activeStreamQuality.value !== nextQ) {
      triggerLiveQualityReload(nextQ);
      return true;
    }
    return true;
  }

  // Live quality switching: reload active track in-place at exact playback position
  watch(
    () => settingsStore.quality,
    (nextQ, prevQ) => {
      if (!canUseKugou() || qualitySwitchSuppressWatch || !prevQ || nextQ === prevQ) return;
      triggerLiveQualityReload(nextQ);
    },
    { flush: 'sync' },
  );

  let persistQueueTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingQueueWrite: Promise<void> | null = null;
  let lastPositionPersistedAt = 0;

  async function flushPersistQueueNow(fullQueue = false) {
    if (sessionSuspended && !fullQueue) return;
    const snapshot = buildPersistedQueueSnapshot(
      queue.value,
      currentIndex.value,
      playMode.value,
      currentTimeMs.value,
      durationMs.value || (currentSong.value?.duration || 0) * 1000,
      fullQueue ? queue.value.length : undefined,
    );
    // Early playback positions are useful on an explicit switch even though
    // normal checkpoints discard the first two seconds.
    if (fullQueue && currentTimeMs.value > 0 && currentTimeMs.value < 2000) {
      snapshot.currentTimeMs = Math.round(currentTimeMs.value);
    }
    // Queue snapshots may be a window of a much larger library. Save indices
    // relative to the window so restored pins and edits still reference its rows.
    const start = currentIndex.value - snapshot.currentIndex;
    const withinWindow = (indices: number[]) => indices
      .filter(i => i >= start && i < start + snapshot.queue.length)
      .map(i => i - start);
    if (neteaseRadio.value) snapshot.radio = { ...neteaseRadio.value };
    if (stopAfterCurrent.value) snapshot.stopAfterCurrent = true;
    if (playMode.value === 'shuffle') snapshot.shufflePending = withinWindow(shuffleBag.value);
    if (pinnedQueueIndices.value.length) snapshot.pinnedIndices = withinWindow(pinnedQueueIndices.value);
    if (playbackHistory.value.length) snapshot.history = withinWindow(playbackHistory.value);
    lastPositionPersistedAt = Date.now();
    // Older checkpoints must finish before the switch snapshot, even if the
    // native storage bridge completes concurrent writes out of order.
    const key = sessionKey(QUEUE_KEY);
    const write = () => echoSystem.kvSetJson(key, snapshot);
    const pending = pendingQueueWrite ? pendingQueueWrite.then(write, write) : write();
    pendingQueueWrite = pending;
    try {
      await pending;
    } finally {
      if (pendingQueueWrite === pending) pendingQueueWrite = null;
    }
  }

  function persistQueue(): Promise<void> {
    if (sessionSuspended) return Promise.resolve();
    if (persistQueueTimer) {
      clearTimeout(persistQueueTimer);
    }
    persistQueueTimer = setTimeout(() => {
      persistQueueTimer = null;
      void flushPersistQueueNow();
    }, 320);
    return Promise.resolve();
  }

  function pushRecent(song: Song) {
    const cleaned = cleanSongTitleAndArtist(song.title, song.artist);
    const clean: Song = {
      ...song,
      title: cleaned.title,
      artist: cleaned.artist,
    };
    recentPlays.value = prependRecent(recentPlays.value, clean);
    void echoSystem.kvSetJson(sessionKey(RECENT_KEY), recentPlays.value);
  }

  function clearRecentPlays() {
    recentPlays.value = [];
    void echoSystem.kvSetJson(sessionKey(RECENT_KEY), []);
  }

  function syncLiveLyricLine(posMs: number) {
    // Android derives each line from its own decoder position, including when locked.
    if (!isPlaying.value || isAndroidRuntime()) return;
    const needsNativeLive = Boolean(settingsStore.showLockScreenLyrics || settingsStore.bluetoothCarLyrics);
    if (!needsNativeLive && !settingsStore.desktopLyricsEnabled) return;
    const lines = lyrics.value.lines;
    if (!lines.length) {
      if (lastLiveLyricSent !== '') {
        lastLiveLyricSent = '';
        void echoPlayer.setLiveLyric('');
      }
      if (lastDesktopLyricKey !== '') {
        lastDesktopLyricKey = '';
        void echoPlayer.setDesktopLyricsLines?.('', '', '');
      }
      return;
    }
    let lo = 0;
    let hi = lines.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].startMs <= posMs + 120) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const activeLine = ans >= 0 ? lines[ans] : lines[0];
    const currentText = activeLine?.text.trim() || '';
    const nextText = ans >= 0 ? lines[ans + 1]?.text.trim() || '' : lines[1]?.text.trim() || '';
    const translationText = settingsStore.showTranslation ? activeLine?.translation?.trim() || '' : '';
    if (settingsStore.desktopLyricsEnabled) {
      const pairKey = `${currentText}\n${nextText}\n${translationText}`;
      if (pairKey !== lastDesktopLyricKey) {
        lastDesktopLyricKey = pairKey;
        void echoPlayer.setDesktopLyricsLines?.(currentText, nextText, translationText);
      }
    }
    if (needsNativeLive && currentText && currentText !== lastLiveLyricSent) {
      lastLiveLyricSent = currentText;
      void echoPlayer.setLiveLyric(currentText);
    }
  }

  function clearSleepTimer(restoreAudio = true, syncNative = true) {
    if (sleepInterval) {
      clearInterval(sleepInterval);
      sleepInterval = null;
    }
    sleepDeadlineAtMs = 0;
    sleepTimerMode.value = 'off';
    sleepRemainingSec.value = 0;
    if (syncNative) {
      void echoPlayer.clearSleepTimer?.();
    }
    if (sleepGuardActive.value) {
      sleepGuardActive.value = false;
      if (restoreAudio) {
        settingsStore.pushLoudnessConfigToNative();
        settingsStore.pushTransitionConfigToNative();
      }
    }
  }

  function tickSleepTimerFromWallClock() {
    if (sleepTimerMode.value === 'off' || sleepTimerMode.value === 'track' || sleepDeadlineAtMs <= 0) {
      return;
    }
    const remainingMs = sleepDeadlineAtMs - Date.now();
    if (remainingMs <= 0) {
      if (isPlaying.value) {
        void echoPlayer.fadeOutAndPause(3000);
        isPlaying.value = false;
      }
      clearSleepTimer(true);
      useUiStore().showToast('睡眠定时已到，晚安');
      return;
    }
    sleepRemainingSec.value = Math.max(1, Math.ceil(remainingMs / 1000));
  }

  function applySleepComfortIfNeeded() {
    if (!settingsStore.sleepComfortEnabled) return;
    sleepGuardActive.value = true;
    const nightTargetLufs = Math.min(settingsStore.volumeTargetLufs, -18);
    if (typeof echoPlayer.setLoudnessConfig === 'function') {
      void echoPlayer.setLoudnessConfig({
        enabled: true,
        targetLufs: nightTargetLufs,
      }).then((stats) => {
        loudnessTelemetry.value = stats;
      });
    } else {
      void echoPlayer.setVolumeLeveling?.(true);
    }
    if (typeof echoPlayer.setTransitionConfig === 'function') {
      void echoPlayer.setTransitionConfig({
        mode: settingsStore.transitionMode,
        durationMs: settingsStore.transitionDurationMs,
        beatSync: settingsStore.transitionBeatSync,
        fadeInEnabled: true,
        fadeInMs: Math.max(settingsStore.playbackFadeInMs, 1000),
      });
    }
  }

  function setSleepTimer(mode: SleepTimerMode) {
    if (mode !== 'off' && mode !== 'track' && (!Number.isInteger(Number(mode)) || +mode < 1 || +mode > 720)) return;
    clearSleepTimer(mode === 'off', mode === 'off');
    sleepTimerMode.value = mode;
    echoSystem.haptic('selection');
    const ui = useUiStore();
    if (mode === 'off') {
      ui.showToast('已关闭睡眠定时');
      return;
    }
    applySleepComfortIfNeeded();
    if (mode === 'track') {
      void echoPlayer.setSleepTimer?.('track', 0);
      ui.showToast(
        settingsStore.sleepComfortEnabled
          ? '已设定：本曲后停止 · 夜间 -18 LUFS 护耳已开启'
          : '已设定：播完当前曲目后柔和停止',
      );
      return;
    }
    const mins = Number(mode);
    const durationMs = Math.max(1, mins) * 60 * 1000;
    sleepDeadlineAtMs = Date.now() + durationMs;
    sleepRemainingSec.value = Math.ceil(durationMs / 1000);
    void echoPlayer.setSleepTimer?.('countdown', durationMs);
    ui.showToast(
      settingsStore.sleepComfortEnabled
        ? `睡眠定时 ${mins} 分钟 · 已开启 -18 LUFS 柔和防炸耳`
        : `睡眠定时已开启：${mins} 分钟后柔和淡出暂停`,
    );
    if (!sleepVisibilityBound && typeof document !== 'undefined') {
      sleepVisibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          tickSleepTimerFromWallClock();
        }
      });
    }
    sleepInterval = setInterval(tickSleepTimerFromWallClock, 1000);
  }

  async function ensureNotificationReadyForMedia() {
    if (notifPromptedThisSession) return;
    notifPromptedThisSession = true;
    try {
      const check = await echoSystem.checkNotificationPermission();
      if (!check.granted) {
        await echoSystem.requestNotificationPermission();
      }
    } catch {
      // non-fatal
    }
  }

  function pickUpcomingIndex(): number {
    ensureShuffleBag();
    return shuffleBag.value[0] ?? -1;
  }

  function pickUpcomingIndices(count = 3): number[] {
    if (queue.value.length <= 1 || playMode.value === 'repeat-one') return [];
    if (neteaseRadio.value) {
      const remaining = Math.max(0, queue.value.length - currentIndex.value - 1);
      return Array.from({ length: Math.min(count, remaining) }, (_, i) => currentIndex.value + i + 1);
    }
    const maxItems = Math.min(count, queue.value.length - 1);
    if (playMode.value === 'shuffle') {
      ensureShuffleBag();
      return shuffleBag.value.slice(0, maxItems);
    }
    return Array.from({ length: maxItems }, (_, i) => (currentIndex.value + i + 1) % queue.value.length);
  }

  /**
   * Resolves a fresh 4-track sliding window and pushes it into ExoPlayer's NATIVE playlist queue.
   * Keeping the window at 4 songs prevents resolving URLs 25-40 minutes before they play
   * (avoiding KuGou CDN 15-min token expiration), while NativeTrackResolver + 4-min freshness
   * heartbeat guarantees infinite continuation even if WebView freezes completely.
   */
  async function runUpcomingPrefetch(expectedSeq: number, options?: { bypassCache?: boolean }) {
    if (expectedSeq !== trackSeq || sessionSuspended || trackSeq === idleSeq) return;
    const version = ++prefetchVersion;
    const isCurrent = () => expectedSeq === trackSeq && version === prefetchVersion;
    if (playMode.value === 'repeat-one') {
      await echoPlayer.clearNext();
      return;
    }

    // If FM queue is near the end, fetch more tracks proactively (<= 6 remaining) with resilient backoff
    if (neteaseRadio.value && queue.value.length - currentIndex.value <= 3) {
      // Do not delay staging an existing next track on a slow recommendation request.
      const pending = extendNeteaseRadio();
      if (currentIndex.value + 1 >= queue.value.length) await pending;
      if (!isCurrent()) return;
    } else if (canUseKugou() && playMode.value === 'fm' && queue.value.length - currentIndex.value <= 6) {
      const more = await fetchFmBatchResilient('play', 2);
      if (!isCurrent()) return;
      if (more.length > 0) {
        const existingIds = new Set(queue.value.map((s) => s.id));
        const deduped = more.filter((s) => s.id && !existingIds.has(s.id));
        if (deduped.length > 0) {
          queue.value.push(...deduped);
          syncNativeContextAndCatalog();
        }
      }
    }

    // NetEase grants expiring URLs. Stage just the next track for gapless playback.
    const upcomingIndices = pickUpcomingIndices(canUseKugou() ? 4 : 1);
    if (!upcomingIndices.length) {
      upcomingTrackMeta.clear();
      await echoPlayer.clearNext();
      return;
    }

    const desiredEffect = canUseKugou() ? sanitizeSongEffectId(settingsStore.songEffectId) : 'off';
    upcomingTrackMeta.clear();

    const resolvedTracks: UpcomingNativeTrack[] = [];
    let pushedInitialCount = 0;
    for (const qIdx of upcomingIndices) {
      if (!isCurrent()) return;
      const nextSong = queue.value[qIdx];
      if (!nextSong || !acceptsTrack(nextSong)) continue;
      try {
        let upUrl = '';
        let upHeaders: Record<string, string> | undefined;
        let upCacheKey: string | undefined;
        let upVariantId = '';
        let upAudioTrackIndex = -1;
        let upSourceTag = '';
        let upQuality: AudioQuality = preferredQuality.value;
        let upAvail: AudioQuality[] | undefined;
        let upCapReason: string | undefined;
        let upEffectId: SongEffectId = 'off';
        let upEffectLabel = '';
        let upEffectFallback = false;

        if (desiredEffect !== 'off' && nextSong.hash && !isDirectAudioUri(nextSong.resolvedUrl)) {
          const fx = await kugouApi.resolveSongEffectUrl(nextSong, desiredEffect).catch(() => null);
          if (!isCurrent()) return;
          if (fx?.url) {
            upUrl = fx.url;
            upVariantId = desiredEffect;
            upAudioTrackIndex = fx.audioTrackIndex;
            upSourceTag = `歌曲音效 · ${fx.label}`;
            upEffectId = desiredEffect;
            upEffectLabel = fx.label;
          } else {
            upEffectFallback = true;
          }
        }

        if (!upUrl) {
          const resolved = await resolvePlayableStream(nextSong, preferredQuality.value, {
            enableUnblock: hasAudioResolvers(),
            bypassCache: Boolean(options?.bypassCache),
            sourcePriority: settingsStore.audioSourcePriority,
          });
          if (!isCurrent()) return;
          upUrl = resolved.url;
          upHeaders = resolved.headers;
          upSourceTag = resolved.sourceTag;
          upQuality = resolved.quality;
          upAvail = resolved.availableQualities;
          upCapReason = resolved.qualityCapReason;
          upCacheKey =
            resolved.cacheKey ?? buildAudioCacheKey(nextSong, resolved.quality, resolved.sourceTag, resolved.isUnblocked);
        }

        upcomingTrackMeta.set(qIdx, {
          sourceTag: upSourceTag,
          quality: upQuality,
          availableQualities: upAvail,
          qualityCapReason: upCapReason,
          effectId: upEffectId,
          effectLabel: upEffectLabel,
          effectUrl: upEffectId !== 'off' ? upUrl : '',
          effectFallback: upEffectFallback,
        });

        resolvedTracks.push({
          mediaId: `pt_${expectedSeq}_${qIdx}_${nextSong.id}`,
          queueIndex: toNativeCatalogIndex(qIdx),
          url: upUrl,
          headers: upHeaders,
          metadata: {
            title: nextSong.title,
            artist: nextSong.artist,
            album: nextSong.album,
            coverUrl: nextSong.coverUrl,
            durationMs: (nextSong.duration || 0) * 1000,
            requireFullTrack: nextSong.platform === 'netease' || undefined,
          },
          cacheKey: upCacheKey,
          variantId: upVariantId || undefined,
          audioTrackIndex: upVariantId ? upAudioTrackIndex : undefined,
          resolvedAtMs: Date.now(),
          songId: nextSong.id,
          hash: nextSong.hash || '',
          albumId: nextSong.albumId || '',
          mixSongId: nextSong.mixSongId || 0,
        });
        // Push incrementally on first track so immediate EOF/skip works with 0ms delay
        if (resolvedTracks.length === 1) {
          pushedInitialCount = 1;
          await echoPlayer.syncUpcomingTracks([...resolvedTracks]);
        }
      } catch {
        // Skip unresolvable track gracefully so remaining lookahead still loads
      }
    }

    if (isCurrent() && resolvedTracks.length > pushedInitialCount) {
      await echoPlayer.syncUpcomingTracks(resolvedTracks);
    }
  }

  function scheduleNextTrackPrefetch(expectedSeq: number, delayMs = 0) {
    if (prefetchTimer) {
      clearTimeout(prefetchTimer);
      prefetchTimer = null;
    }
    if (delayMs <= 0) {
      void runUpcomingPrefetch(expectedSeq);
      return;
    }
    prefetchTimer = setTimeout(() => {
      prefetchTimer = null;
      void runUpcomingPrefetch(expectedSeq);
    }, delayMs);
  }

  async function bindNativeListeners() {
    if (listenersBound) return;
    listenersBound = true;

    await echoPlayer.onTimeUpdate((ev) => {
      if (ignoreNativeEvent(ev.trackSeq)) return;
      if (ev.trackSeq > trackSeq) {
        void reconcileNativeStateFromService(true);
        return;
      }
      const wallNow = ev.sampledAt || Date.now();
      const perfNow = monotonicNow();
      // Ignore stale pre-seek ticks still in flight across the native bridge while ExoPlayer seeks/buffers
      if (pendingSeekTargetMs >= 0 && wallNow < pendingSeekGuardUntil) {
        if (Math.abs(ev.currentTimeMs - pendingSeekTargetMs) > 1500) {
          return;
        }
        pendingSeekTargetMs = -1;
      }
      currentTimeMs.value = ev.currentTimeMs;
      if (ev.durationMs > 0) durationMs.value = ev.durationMs;
      if (typeof ev.energy === 'number' && Number.isFinite(ev.energy)) {
        audioEnergy.value = Math.max(0, Math.min(1, ev.energy));
      } else {
        audioEnergy.value = ev.isPlaying ? 0.35 : 0;
      }
      if (Array.isArray(ev.spectrum) && ev.spectrum.length === 16) {
        audioSpectrum.value = ev.spectrum.map((v) => Math.max(0, Math.min(1, Number(v || 0) / 255)));
      } else if (!ev.isPlaying) {
        audioSpectrum.value = Array.from({ length: 16 }, () => 0);
      }
      lastSampleTimeMs.value = ev.currentTimeMs;
      lastSampleAt.value = perfNow;

      if (ev.isPlaying) {
        const song = currentSong.value;
        const sample = listeningClock.sample(
          wallNow, ev.currentTimeMs, durationMs.value, playbackSpeed.value, playMode.value === 'repeat-one',
        );
        if (sample && song) {
          if (sample.started) pushRecent(song);
          if (sample.qualified && !isAndroidRuntime()) statsStore.recordSongPlay(song);
          if (song.platform === 'netease' && karaoke.value.status !== 'active') neteaseReporter.sample(song, sample);
          if (!isAndroidRuntime()) statsStore.addListeningDeltaSec(sample.seconds);
          if (playMode.value === 'repeat-one') lastHandledEndedSeq = -1;
        }
        syncLiveLyricLine(ev.currentTimeMs);
        if (wallNow - lastPositionPersistedAt >= 8000 && ev.currentTimeMs >= 2000) {
          lastPositionPersistedAt = wallNow;
          void persistQueue();
        }
      } else {
        listeningClock.interrupt();
      }
    });

    await echoPlayer.onStateChange((ev) => {
      if (ignoreNativeEvent(ev.trackSeq)) return;
      if (ev.trackSeq > trackSeq) {
        void reconcileNativeStateFromService(true);
        return;
      }
      isPlaying.value = ev.isPlaying;
      isBuffering.value = ev.isBuffering;
      if (!ev.isPlaying || ev.isBuffering) listeningClock.interrupt();
      if (!ev.isPlaying) {
        audioEnergy.value = 0;
        audioSpectrum.value = Array.from({ length: 16 }, () => 0);
      }
      if (ev.isBuffering) {
        armBufferingSlowTimer(ev.trackSeq);
      } else {
        clearBufferingSlowTimer();
        if (ev.isPlaying) {
          playbackStalledReason.value = '';
        }
      }
      if (ev.ended) {
        void handleTrackEnded();
      }
    });

    await echoPlayer.onError((ev) => {
      if (ignoreNativeEvent(ev.trackSeq)) return;
      if (ev.trackSeq > trackSeq) {
        void reconcileNativeStateFromService(true);
        return;
      }
      if (ev.code === 'KARAOKE_DECODE_ERROR') {
        void karaokeFailed(ev.sessionId);
        return;
      }
      isPlaying.value = false;
      isBuffering.value = false;
      clearBufferingSlowTimer();
      const ui = useUiStore();
      const network = useNetworkStore();
      if (currentSong.value) {
        clearCachedResolvedStream(currentSong.value);
      }
      if (activeTrackCacheKey) {
        void echoPlayer.removeCachedTrack(activeTrackCacheKey);
      }
      const decision = decidePlaybackRecovery({
        reason: 'stream_error',
        positionMs: currentTimeMs.value,
        attemptsSoFar: MAX_STREAM_RECOVERY_ATTEMPTS,
        enableUnblock: hasAudioResolvers(),
        alreadyUnblocked: activeTrackIsUnblocked,
        songTitle: currentSong.value?.title || '当前歌曲',
        errorMessage: ev.message,
      });
      if (decision.action === 'stop_with_notice') {
        needsRecoveryResumeOnPlay = true;
        playbackStalledReason.value = !network.isOnline ? 'offline' : 'error';
        ui.showToast(currentSong.value?.platform === 'netease' ? '网易云播放中断，请点击播放重试' : decision.toastMessage);
      }
    });

    await echoPlayer.onPlaybackRecovery(async (ev) => {
      if (ignoreNativeEvent(ev.trackSeq)) return;
      if (ev.trackSeq > trackSeq) {
        await reconcileNativeStateFromService(true);
        return;
      }
      const song = currentSong.value;
      if (!song) return;

      if (ev.reason === 'upcoming_dropped' || ev.reason === 'upcoming_refresh') {
        // Upcoming lookahead item failed pre-buffering or neared URL expiration.
        // Quietly invalidate cached URLs and push fresh URLs to native without interrupting active playback.
        for (const qIdx of pickUpcomingIndices(4)) {
          const upSong = queue.value[qIdx];
          if (upSong) clearCachedResolvedStream(upSong);
        }
        if (ev.reason === 'upcoming_refresh') {
          void runUpcomingPrefetch(trackSeq, { bypassCache: true });
        } else {
          scheduleNextTrackPrefetch(trackSeq, 900);
        }
        return;
      }

      if (recoveryInFlight) return;
      recoveryInFlight = true;
      const version = sessionVersion;
      const ui = useUiStore();
      const targetPosMs = ev.positionMs || currentTimeMs.value;
      try {
        // Dedicated fast-fail / token-heal branch for PC Lossless NAS LAN streams
        if (isLanNasAudioUri(song.resolvedUrl)) {
          const rawErr = `${ev.errorCode || ''} ${ev.message || ''}`;
          const isAuthFail = /401|unauthorized/i.test(rawErr);
          if (isAuthFail && recoveryAttemptsForCurrentTrack === 0) {
            recoveryAttemptsForCurrentTrack = 1;
            const { useConnectStore } = await import('@/services/sync/meluneConnectService');
            const { useAccountsStore } = await import('@/stores/accounts');
            if (version !== sessionVersion) return;
            const connectStore = useConnectStore();
            const accountsStore = useAccountsStore();
            const reconnected = await connectStore.verifyOrReconnectActiveHost(accountsStore.activeAccount?.userid);
            if (version !== sessionVersion) return;
            const freshToken = connectStore.activeRemoteHost?.token;
            if (reconnected && freshToken && song.resolvedUrl) {
              try {
                const parsed = new URL(song.resolvedUrl);
                parsed.searchParams.set('token', freshToken);
                song.resolvedUrl = parsed.toString();
                const ok = await loadAndPlayCurrent(true, undefined, {
                  startPositionMs: targetPosMs,
                  bypassCache: true,
                  isRecovery: true,
                });
                if (ok) return;
              } catch {
                // fall through to clean notice
              }
            }
          }
          if (version !== sessionVersion) return;
          isPlaying.value = false;
          isBuffering.value = false;
          isResolving.value = false;
          clearBufferingSlowTimer();
          clearResolvingSlowTimer();
          needsRecoveryResumeOnPlay = true;
          playbackStalledReason.value = 'error';
          const nasMsg = /401|unauthorized/i.test(rawErr)
            ? '电脑配对令牌已失效，请在「Feather接力」重新扫码配对'
            : /503/i.test(rawErr)
              ? '电脑端已关闭「Feather接力」插件，请重新开启'
              : /404/i.test(rawErr)
                ? '电脑本地文件已移动或尚未同步索引，请在电脑端刷新本地曲库'
                : '电脑无损 NAS 连接中断，请确认与电脑处于同一 Wi-Fi';
          ui.showToast(nasMsg, 3600);
          return;
        }

        while (version === sessionVersion && currentSong.value?.id === song.id) {
          const canAutoSkip =
            queue.value.length > 1 && autoSkipStreak < Math.min(MAX_AUTO_SKIP_STREAK, queue.value.length - 1);
          const decision = decidePlaybackRecovery({
            reason: ev.reason,
            positionMs: targetPosMs,
            attemptsSoFar: recoveryAttemptsForCurrentTrack,
            enableUnblock: hasAudioResolvers(),
            alreadyUnblocked: activeTrackIsUnblocked,
            songTitle: song.title,
            errorMessage: ev.message,
            canAutoSkip,
          });

          if (
            decision.action === 'reload_same_source' ||
            decision.action === 'reload_force_unblock' ||
            decision.action === 'reload_stable_quality'
          ) {
            recoveryAttemptsForCurrentTrack = decision.attempt;
            clearCachedResolvedStream(song);
            if (activeTrackCacheKey) {
              await echoPlayer.removeCachedTrack(activeTrackCacheKey).catch(() => {});
              if (version !== sessionVersion) return;
            }
            const ok = await loadAndPlayCurrent(true, undefined, {
              startPositionMs: decision.positionMs,
              bypassCache: true,
              forceUnblock: decision.action === 'reload_force_unblock',
              overrideQuality: decision.action === 'reload_stable_quality' ? '128' : undefined,
              isRecovery: true,
            });
            if (ok || version !== sessionVersion) return;
            if (decision.action === 'reload_force_unblock') {
              activeTrackIsUnblocked = true;
            }
            continue;
          }

          if (decision.action === 'skip_next') {
            autoSkipStreak += 1;
            ui.showToast(decision.toastMessage);
            await next({ autoAdvance: true });
            return;
          }

          if (decision.action === 'stop_with_notice') {
            isPlaying.value = false;
            isBuffering.value = false;
            clearBufferingSlowTimer();
            needsRecoveryResumeOnPlay = true;
            playbackStalledReason.value = !useNetworkStore().isOnline ? 'offline' : 'error';
            ui.showToast(song.platform === 'netease' ? '网易云播放中断，请点击播放重试' : decision.toastMessage);
          }
          return;
        }
      } finally {
        if (version === sessionVersion) recoveryInFlight = false;
      }
    });

    await echoPlayer.onMediaCommand((ev) => {
      if (sessionSuspended) return;
      const version = sessionVersion;
      if (ev.command === 'next') void next();
      else if (ev.command === 'previous') void previous(true);
      else if (ev.command === 'play') void togglePlay(true);
      else if (ev.command === 'pause') void togglePlay(false);
      else if (ev.command === 'seek' && typeof ev.positionMs === 'number') void seek(ev.positionMs);
      else if (ev.command === 'toggleFavorite' && currentSong.value) void toggleFavorite(currentSong.value);
      else if (ev.command === 'cyclePlayMode') cyclePlayMode();
      else if (ev.command === 'startPersonalFm') void playPersonalFm();
      else if (ev.command === 'playDailyRecommend' && canUseKugou()) {
        void kugouApi
          .getEverydayRecommend()
          .then((list) => {
            if (version === sessionVersion && list.length) void playQueue(list, 0);
          })
          .catch(() => {});
      } else if (ev.command === 'playCloudDisk' && canUseKugou()) {
        void kugouApi
          .getCloudSongs(1, 50)
          .then((res) => {
            if (version === sessionVersion && res.songs.length) void playQueue(res.songs, 0);
          })
          .catch(() => {});
      }
      else if (typeof ev.command === 'string' && ev.command.startsWith('playIndex:')) {
        const rawIdx = Number(ev.command.slice('playIndex:'.length));
        const idx = Number.isInteger(rawIdx) ? fromNativeCatalogIndex(rawIdx) : -1;
        if (idx >= 0 && idx < queue.value.length) {
          void playQueueIndex(idx);
        }
      }
    });

    if (typeof echoPlayer.onLoudnessStats === 'function') {
      await echoPlayer.onLoudnessStats((ev) => {
        loudnessTelemetry.value = ev;
      });
    }

    if (isAndroidRuntime() && echoPlayer.onPhraseLoopEnded) {
      await echoPlayer.onPhraseLoopEnded(({ id }) => {
        if (phraseLoop.value?.id === id) stopPhraseLoop(false);
      });
    }
    if (typeof echoPlayer.onSleepTimerEnded === 'function') {
      await echoPlayer.onSleepTimerEnded(() => {
        isPlaying.value = false;
        clearSleepTimer(true, false);
        useUiStore().showToast('睡眠定时已到，晚安');
      });
    }

    if (typeof echoPlayer.onAudioSpec === 'function') {
      await echoPlayer.onAudioSpec((spec) => {
        if (!spec || ignoreNativeEvent(spec.trackSeq)) return;
        activeAudioSpec.value = spec;
        if (karaoke.value.status === 'loading' || karaoke.value.status === 'active') return;
        // Reconcile official stream label with real hardware decoded codec/sampleRate/bitDepth/bitrate (Issue #22)
        const inferred = inferQualityFromAudioSpec(spec);
        if (inferred && currentSong.value?.platform !== 'netease') {
          activeStreamQuality.value = inferred.quality;
          if (activeSongEffectId.value === 'off' && isPlainOfficialQualityTag(sourceTag.value)) {
            sourceTag.value = inferred.label;
            lastOriginalSourceTag = inferred.label;
          }
        }
      });
    }

    await echoPlayer.onTrackAutoAdvanced((ev) => {
      if (ignoreNativeEvent(ev.trackSeq)) return;
      void exitKaraoke();
      trackSeq = ev.trackSeq;
      // A transition may have fired just before the native queue was cleared.
      if (!queue.value.length || stopAfterCurrent.value) {
        void echoPlayer.stop();
        if (stopAfterCurrent.value) void handleTrackEnded();
        return;
      }
      const realIdx = fromNativeCatalogIndex(ev.queueIndex);
      if (realIdx >= 0 && realIdx < queue.value.length) {
        rememberDeparture(realIdx);
        consumePinnedKeyAt(realIdx);
        consumeShuffleIndex(realIdx);
        currentIndex.value = realIdx;
      }
      setShuffleNextIndex(-1);
      lastLiveLyricSent = '';
      lastDesktopLyricKey = '';
      listeningClock.reset();
      recoveryAttemptsForCurrentTrack = 0;
      recoveryInFlight = false;
      needsRecoveryResumeOnPlay = false;
      activeTrackCacheKey = '';
      activeTrackIsUnblocked = false;
      currentTimeMs.value = 0;
      isPlaying.value = true;
      isBuffering.value = false;
      clearBufferingSlowTimer();
      clearResolvingSlowTimer();
      playbackStalledReason.value = '';
      // Invalidate any stale in-flight song-effect switch from the previous track
      songEffectOpSeq += 1;
      clearSongEffectTimers();
      songEffectSwitching.value = false;
      songEffectSlow.value = false;

      const song = currentSong.value;
      const advancedMeta = upcomingTrackMeta.get(realIdx >= 0 ? realIdx : ev.queueIndex);
      if (advancedMeta) {
        sourceTag.value = advancedMeta.sourceTag;
        activeStreamQuality.value = advancedMeta.quality;
        availableQualities.value = advancedMeta.availableQualities ?? [];
        qualityCapReason.value = advancedMeta.qualityCapReason ?? '';
        activeAudioSpec.value = null;
        activeSongEffectId.value = advancedMeta.effectId;
        activeSongEffectLabel.value = advancedMeta.effectLabel;
        activeSongEffectUrl = advancedMeta.effectUrl;
        songEffectFallbackForCurrent.value = advancedMeta.effectFallback;
        if (advancedMeta.effectId === 'off') {
          lastOriginalSourceTag = advancedMeta.sourceTag;
        }
      } else {
        activeSongEffectId.value = 'off';
        activeSongEffectLabel.value = '';
        activeSongEffectUrl = '';
        songEffectFallbackForCurrent.value = false;
        availableQualities.value = [];
        qualityCapReason.value = '';
        activeAudioSpec.value = null;
      }
      if (song) {
        durationMs.value = (song.duration || 0) * 1000;
        void refreshCoverPalette(song.coverUrl);
        void loadLyrics(song);
        if (availableQualities.value.length === 0 && song.hash && !isDirectAudioUri(song.resolvedUrl)) {
          void refreshSongAvailableQualities(song, trackSeq);
        }
        void persistQueue();
        void echoPlayer.setFavoriteState(isCurrentFavorite.value);
      }

      if (sleepTimerMode.value === 'track') {
        clearSleepTimer();
        void echoPlayer.pause();
        isPlaying.value = false;
        return;
      }

      // Immediately top up the next 4 fresh upcoming tracks in ExoPlayer + sync catalog
      autoSkipStreak = 0;
      syncNativeContextAndCatalog();
      scheduleNextTrackPrefetch(trackSeq, 0);
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void reconcileNativeStateFromService(true);
        } else if (document.visibilityState === 'hidden') {
          if (currentSong.value) {
            void flushPersistQueueNow();
          }
          if (isPlaying.value && currentSong.value) {
            // Proactively top up upcoming tracks (including NetEase / QQ / Qishui / Unblock / Cloud URLs)
            // into native Media3 right before WebView freezes under screen-off Doze!
            syncNativeContextAndCatalog(true);
            scheduleNextTrackPrefetch(trackSeq, 0);
          }
        }
      });
    }
    if (typeof window !== 'undefined') {
      const flushOnUnload = () => {
        if (currentSong.value) void flushPersistQueueNow();
      };
      window.addEventListener('pagehide', flushOnUnload);
      window.addEventListener('beforeunload', flushOnUnload);
    }
  }

  async function hydrate() {
    await bindNativeListeners();
    await resumePlatformSession();
  }

  async function suspendPlatformSession() {
    if (sessionSuspended) return;
    void exitKaraoke();
    sessionSuspended = true;
    sessionVersion++;
    fmSwitchSeq++;
    radioLoading.value = false;
    refill = undefined;
    songEffectOpSeq++;
    climaxSeq++;
    if (persistQueueTimer) clearTimeout(persistQueueTimer);
    persistQueueTimer = null;
    clearSongEffectTimers();
    clearClimaxTimer();
    idleSeq = ++trackSeq;
    isPlaying.value = false;
    isBuffering.value = false;
    isResolving.value = false;
    clearResolvingSlowTimer();
    clearBufferingSlowTimer();
    listeningClock.reset();
    songEffectSwitching.value = false;
    songEffectSlow.value = false;
    recoveryInFlight = false;
    needsRecoveryResumeOnPlay = false;
    lyricsLoading.value = false;
    try {
      // Keep complete queues on explicit switches, bounded windows for checkpoints.
      await Promise.all([flushPersistQueueNow(true), echoPlayer.stop(), qualityWrite, neteaseReporter.flush()]);
    } catch (error) {
      // Keep the old in-memory queue and position available for manual resume.
      sessionSuspended = false;
      throw error;
    }

    if (playerScope.platform === 'netease') clearCachedResolvedStream();
    queue.value = [];
    resetQueueSession();
    resetPlaybackState();
    clearSleepTimer();
    resetCloudFavorites();
    recentPlays.value = [];
    playMode.value = 'sequence';
    radioStation.value = null;
    fmMode.value = 'normal';
    fmPoolId.value = 0;
    fmStation.value = null;
    lastFmSong.value = null;
    activeTrackCacheKey = '';
    activeTrackIsUnblocked = false;
    activeSongEffectId.value = 'off';
    activeSongEffectLabel.value = '';
    activeSongEffectUrl = '';
    lastOriginalSourceTag = '';
    songEffectFallbackForCurrent.value = false;
    availableQualities.value = [];
    qualityCapReason.value = '';
    autoSkipStreak = 0;
    palette.value = DEFAULT_APPLE_PALETTE;
    paletteCoverUrl.value = '';
    climaxRange.value = null;
    if (lastDesktopLyricKey) void echoPlayer.setDesktopLyricsLines?.('', '', '');
    lastDesktopLyricKey = '';
  }

  async function resumePlatformSession() {
    const version = ++sessionVersion;
    playerScope = getMusicScope();
    const [savedRecent, storedQueue, savedFm, savedLocalFavs, savedQuality] = await Promise.all([
      readSession<Song[]>(RECENT_KEY, []),
      readSession<PersistedQueue>(QUEUE_KEY, { queue: [], currentIndex: -1, playMode: 'sequence' }),
      readSession<PersistedFmConfig | null>(FM_CONFIG_KEY, null),
      echoSystem.kvGetJson<Song[]>(LOCAL_FAVORITES_KEY, []),
      canUseKugou() ? null : readSession<AudioQuality>('player.quality.v1', '320'),
      neteaseReporter.restore(),
    ]);
    if (version !== sessionVersion) return;
    sessionSuspended = false;
    neteaseQuality.value = savedQuality && Object.hasOwn(QUALITY_RANK_MAP, savedQuality) ? savedQuality : '320';
    if (Array.isArray(savedLocalFavs)) {
      localFavorites.value = savedLocalFavs.filter((s) => Boolean(s && s.title));
    }
    if (savedFm && typeof savedFm === 'object') {
      if (savedFm.mode === 'normal' || savedFm.mode === 'small' || savedFm.mode === 'peak' || savedFm.mode === 'radio') {
        fmMode.value = savedFm.mode;
      }
      if (savedFm.poolId === 0 || savedFm.poolId === 1 || savedFm.poolId === 2) {
        fmPoolId.value = savedFm.poolId;
      }
      if (savedFm.station && savedFm.station.fmid) {
        fmStation.value = savedFm.station;
      }
      if (savedFm.lastSong && savedFm.lastSong.coverUrl) {
        lastFmSong.value = savedFm.lastSong;
      }
    }
    const cleanSong = (s: Song): Song => {
      const cleaned = cleanSongTitleAndArtist(s.title, s.artist);
      return {
        ...s,
        title: cleaned.title,
        artist: cleaned.artist,
      };
    };
    recentPlays.value = Array.isArray(savedRecent) ? savedRecent.filter(acceptsTrack).map(cleanSong) : [];
    resetQueueSession();
    // Position, history and shuffle order are indices into the same queue.
    // Never apply them to a partially filtered, out-of-scope snapshot.
    const savedQueue: PersistedQueue = Array.isArray(storedQueue?.queue) && acceptsQueue(storedQueue.queue)
      ? storedQueue : { queue: [], currentIndex: -1, playMode: 'sequence' };
    stopAfterCurrent.value = Boolean(savedQueue.stopAfterCurrent && savedQueue.queue?.length === 1);
    queue.value = Array.isArray(savedQueue.queue) ? savedQueue.queue.map(cleanSong) : [];
    currentIndex.value =
      savedQueue.currentIndex >= 0 && savedQueue.currentIndex < queue.value.length
        ? savedQueue.currentIndex
        : queue.value.length > 0
          ? 0
          : -1;
    const valid = (indices?: number[]) => Array.isArray(indices)
      ? indices.filter(i => Number.isInteger(i) && i >= 0 && i < queue.value.length)
      : [];
    const pending = (indices?: number[]) => [...new Set(valid(indices).filter(i => i !== currentIndex.value))];
    playbackHistory.value = valid(savedQueue.history).slice(-historyLimit());
    pinnedQueueIndices.value = pending(savedQueue.pinnedIndices);
    shuffleBag.value = savedQueue.playMode === 'shuffle' ? pending(savedQueue.shufflePending) : [];
    playMode.value = savedQueue.playMode || 'sequence';
    ensureShuffleBag();
    radioStation.value = !canUseKugou() && playMode.value === 'fm' && validRadio(savedQueue.radio)
      ? savedQueue.radio : null;
    if (!canUseKugou() && playMode.value === 'fm' && !radioStation.value) playMode.value = 'sequence';
    if (canUseKugou() && playMode.value === 'fm' && queue.value.length > 0) {
      activeFmMode.value = fmMode.value;
      activeFmPoolId.value = fmPoolId.value;
      activeFmStationId.value = fmMode.value === 'radio' ? fmStation.value?.fmid || '' : '';
    }

    if (currentSong.value) {
      durationMs.value = (currentSong.value.duration || 0) * 1000;
      const savedPos = Math.max(0, Math.round(Number(savedQueue.currentTimeMs) || 0));
      const clampedPos =
        durationMs.value > 3000 && savedPos >= durationMs.value - 2500 ? 0 : savedPos;
      currentTimeMs.value = clampedPos;
      lastSampleTimeMs.value = clampedPos;
      lastSampleAt.value = monotonicNow();
      if (currentSong.value.platform !== 'netease') {
        void refreshCoverPalette(currentSong.value.coverUrl);
        void loadLyrics(currentSong.value);
      }
    }
    if (queue.value.length > 0) {
      syncNativeContextAndCatalog(true);
    }
    syncCarBrowseCollections();
  }

  watch(
    () => [currentSong.value?.id || '', currentSong.value?.coverUrl || '', playMode.value] as const,
    ([nextId, , mode], prev) => {
      const prevId = prev?.[0] ?? '';
      if (nextId !== prevId) {
        pluginRuntime.notifyTrackChange(currentSong.value);
      }
      if (canUseKugou() && mode === 'fm' && currentSong.value?.coverUrl) {
        recordLastFmSong(currentSong.value);
      }
    },
    { immediate: true },
  );

  function pushDesktopLyricsTimeline() {
    const song = currentSong.value;
    const offsetKey = song ? (song.hash ? song.hash.toLowerCase() : song.id) : '';
    const offsetMs = offsetKey ? settingsStore.getLyricOffset(offsetKey) : 0;
    const timeline = lyrics.value.lines.map((l) => ({
      startMs: Math.round(l.startMs),
      endMs: l.endMs > l.startMs ? Math.round(l.endMs) : 0,
      text: l.text,
      translation: l.translation || '',
      phonetic: l.romanization || '',
      words:
        l.words && l.words.length > 0
          ? l.words.map((w) => {
              const wStart = Math.round(w.startMs);
              const wEnd = Math.round(w.startMs + Math.max(0, w.durationMs || 0));
              return { startMs: wStart, endMs: wEnd, text: w.text };
            })
          : undefined,
    }));
    void echoPlayer.setDesktopLyricsTimeline?.(timeline, offsetMs, settingsStore.showTranslation, isAndroidRuntime() ? trackSeq : undefined);
  }

  watch(
    [
      () => lyrics.value,
      () => currentSong.value?.id || '',
      () => settingsStore.desktopLyricsEnabled,
      () => settingsStore.showTranslation,
      () => {
        const s = currentSong.value;
        const k = s ? (s.hash ? s.hash.toLowerCase() : s.id) : '';
        return k ? settingsStore.getLyricOffset(k) : 0;
      },
    ],
    () => {
      pushDesktopLyricsTimeline();
      syncLiveLyricLine(currentTimeMs.value);
    },
  );

  async function refreshCoverPalette(coverUrl: string) {
    const version = sessionVersion;
    const p = await extractPaletteFromCoverUrl(coverUrl);
    if (version !== sessionVersion || currentSong.value?.coverUrl !== coverUrl) return;
    palette.value = p;
    paletteCoverUrl.value = coverUrl;
  }

  // On cold launch the queue is restored before the online services can start.
  function warmRestoredNeteaseTrack() {
    const song = currentSong.value;
    if (sessionSuspended || trackSeq !== idleSeq || song?.platform !== 'netease' || lyricsLoading.value) return;
    void refreshCoverPalette(song.coverUrl);
    void loadLyrics(song);
  }

  let activeLyricSourceKey = '';
  let lyricRequest = 0;

  async function loadLyrics(song: Song, options?: FetchLyricsOptions) {
    const request = ++lyricRequest;
    const scopeKey = `${options?.resolvedSourcePlatform || ''}:${options?.resolvedExternalId || ''}`;
    activeLyricSourceKey = scopeKey;
    lyricsLoading.value = true;
    lyrics.value = { lines: [], hasWordTiming: false, hasTranslation: false, source: 'none' };
    if (!canUseKugou() && (song.platform !== 'netease' || isLocalTrackSong(song))) {
      lyricsLoading.value = false;
      return;
    }
    const reqSeq = trackSeq;
    const version = sessionVersion;
    // A quality change replaces the decoder but keeps the same NetEase lyrics.
    const current = () => request === lyricRequest && version === sessionVersion &&
      (song.platform === 'netease' ? currentSong.value?.id === song.id : reqSeq === trackSeq);
    try {
      const parsed = await fetchLyricsForSong(song, options);
      if (current()) lyrics.value = preparePlaybackLyrics(parsed);
    } finally {
      if (current()) lyricsLoading.value = false;
    }
  }

  async function refreshSongAvailableQualities(song: Song, expectedSeq: number) {
    if (!canUseKugou() || !song.hash || isDirectAudioUri(song.resolvedUrl)) return;
    try {
      const priv = await kugouApi.getSongPrivilegeLite(song.hash, song.albumId);
      if (expectedSeq !== trackSeq) return;
      const hashes = extractQualityHashesFromPrivilege(priv?.body, song);
      availableQualities.value = extractAvailableQualities(hashes);
    } catch {
      // non-fatal
    }
  }

  async function loadAndPlayCurrent(
    autoPlay = true,
    customStream?: {
      url: string;
      sourceTag: string;
      headers?: Record<string, string>;
      quality?: AudioQuality;
      availableQualities?: AudioQuality[];
      qualityCapReason?: string;
    },
    resumeOptions?: {
      startPositionMs?: number;
      bypassCache?: boolean;
      forceUnblock?: boolean;
      overrideQuality?: AudioQuality;
      isRecovery?: boolean;
      manualCrossfade?: boolean;
      autoAdvance?: boolean;
      ignoreSongEffect?: boolean;
      resolvedStream?: Awaited<ReturnType<typeof resolvePlayableStream>>;
    },
  ): Promise<boolean> {
    const song = currentSong.value;
    if (!song || !acceptsTrack(song)) return false;
    atQueueEnd = false;
    if (prefetchTimer) clearTimeout(prefetchTimer);
    ensureShuffleBag();

    const isRecovery = Boolean(resumeOptions?.isRecovery);
    const resumePosMs = Math.max(0, Math.round(resumeOptions?.startPositionMs || 0));

    void exitKaraoke();
    stopPhraseLoop();
    const seq = ++trackSeq;
    const initialQualityRequest = qualityRequest;
    if (isRecovery) listeningClock.interrupt();
    else listeningClock.reset();
    needsRecoveryResumeOnPlay = false;
    playbackStalledReason.value = '';
    isResolving.value = true;
    isBuffering.value = true;
    clearBufferingSlowTimer();
    armResolvingSlowTimer(seq);

    if (!isRecovery) {
      // Unconditionally release any stale song-effect switching lock from the previous track
      songEffectOpSeq += 1;
      clearSongEffectTimers();
      songEffectSwitching.value = false;
      songEffectSlow.value = false;
      recoveryAttemptsForCurrentTrack = 0;
      recoveryInFlight = false;
      lastLiveLyricSent = '';
      lastDesktopLyricKey = '';
      currentTimeMs.value = resumePosMs;
      lastSampleTimeMs.value = resumePosMs;
      lastSampleAt.value = monotonicNow();
      durationMs.value = (song.duration || 0) * 1000;
      sourceTag.value = customStream?.sourceTag || '';
      availableQualities.value = customStream?.availableQualities ?? [];
      activeStreamQuality.value = customStream?.quality ?? null;
      qualityCapReason.value = customStream?.qualityCapReason ?? '';
      activeAudioSpec.value = null;
      songEffectFallbackForCurrent.value = false;

      void ensureNotificationReadyForMedia();
      void refreshCoverPalette(song.coverUrl);
      void loadLyrics(song);
      void persistQueue();
      void echoPlayer.setFavoriteState(isCurrentFavorite.value);
      void echoPlayer.setPlayModeState(playMode.value);
      settingsStore.syncEqToNative?.();
    } else {
      currentTimeMs.value = resumePosMs;
      lastSampleTimeMs.value = resumePosMs;
      lastSampleAt.value = monotonicNow();
    }

    const ui = useUiStore();
    try {
      let playUrl = customStream?.url || '';
      let tag = customStream?.sourceTag || '';
      let headers = customStream?.headers;
      let resolvedQuality = resumeOptions?.overrideQuality || preferredQuality.value;
      let resolvedUnblocked = Boolean(customStream && /解灰|酷狗异版/i.test(customStream.sourceTag || ''));
      let cacheKey: string | undefined;
      let resolvedVariantId = '';
      let resolvedAudioTrackIndex = -1;
      let resolvedEffectId: SongEffectId = 'off';
      let resolvedEffectLabel = '';
      let effectFallback = false;

      const desiredEffect = !canUseKugou() || resumeOptions?.ignoreSongEffect
        ? 'off'
        : sanitizeSongEffectId(settingsStore.songEffectId);

      if (!playUrl && desiredEffect !== 'off' && !resumeOptions?.forceUnblock && song.hash && !isDirectAudioUri(song.resolvedUrl)) {
        const fx = await kugouApi.resolveSongEffectUrl(song, desiredEffect).catch(() => null);
        if (seq !== trackSeq) return false;
        if (fx?.url) {
          playUrl = fx.url;
          tag = `歌曲音效 · ${fx.label}`;
          resolvedVariantId = desiredEffect;
          resolvedAudioTrackIndex = fx.audioTrackIndex;
          resolvedEffectId = desiredEffect;
          resolvedEffectLabel = fx.label;
          resolvedUnblocked = false;
          cacheKey = undefined;
          void refreshSongAvailableQualities(song, seq);
        } else {
          effectFallback = true;
        }
      }

      if (!playUrl) {
        const resolved = resumeOptions?.resolvedStream ?? await resolvePlayableStream(song, resolvedQuality, {
          enableUnblock: hasAudioResolvers(),
          bypassCache: resumeOptions?.bypassCache,
          forceUnblock: resumeOptions?.forceUnblock,
          sourcePriority: settingsStore.audioSourcePriority,
        });
        if (seq !== trackSeq) return false;
        playUrl = resolved.url;
        tag = resolved.sourceTag;
        headers = resolved.headers;
        resolvedQuality = resolved.quality;
        resolvedUnblocked = resolved.isUnblocked;
        cacheKey = resolved.cacheKey;
        availableQualities.value = resolved.availableQualities ?? [];
        activeStreamQuality.value = resolved.quality;
        qualityCapReason.value = resolved.qualityCapReason ?? '';
        lastOriginalSourceTag = resolved.sourceTag;

        // Re-align lyrics strictly to NetEase master whenever audio resolves from NetEase (eliminates cross-source desync!)
        const isNeteaseStream =
          resolved.sourcePlatform === 'netease' || /网易云|netease|ncm/i.test(resolved.sourceTag || '');
        const alreadyNeteaseTrack = String(song.id || '').startsWith('ncm_') && !resolved.externalId;
        if (canUseKugou() && isNeteaseStream && !alreadyNeteaseTrack) {
          const desiredKey = `netease:${resolved.externalId || ''}`;
          if (activeLyricSourceKey !== desiredKey) {
            void loadLyrics(song, {
              resolvedSourcePlatform: 'netease',
              resolvedExternalId: resolved.externalId,
              sourceTag: resolved.sourceTag,
            });
          }
        }
      } else if (customStream) {
        if (song.platform === 'netease') activeAudioSpec.value = null;
        if (customStream.quality) {
          resolvedQuality = customStream.quality;
          activeStreamQuality.value = customStream.quality;
        }
        if (customStream.availableQualities) {
          availableQualities.value = customStream.availableQualities;
        }
        if (customStream.qualityCapReason !== undefined) {
          qualityCapReason.value = customStream.qualityCapReason;
        }
      }

      if (!cacheKey && !resolvedVariantId) {
        cacheKey = buildAudioCacheKey(song, resolvedQuality, tag, resolvedUnblocked);
      }
      activeTrackCacheKey = cacheKey || '';
      activeTrackIsUnblocked = resolvedUnblocked;
      activeSongEffectId.value = resolvedEffectId;
      activeSongEffectLabel.value = resolvedEffectLabel;
      activeSongEffectUrl = resolvedEffectId !== 'off' ? playUrl : '';
      songEffectFallbackForCurrent.value = effectFallback;
      sourceTag.value = tag;

      // Sync native session + centered 1200-track catalog IMMEDIATELY before starting ExoPlayer
      // so turning off the screen right after tapping Play NEVER leaves native blind (eliminates 1-song stop).
      syncNativeContextAndCatalog(true);
      const nativeQueueIndex = toNativeCatalogIndex(currentIndex.value);

      await echoPlayer.setRepeatOne(playMode.value === 'repeat-one');
      if (seq !== trackSeq) return false;
      const useCrossfade =
        Boolean(resumeOptions?.manualCrossfade) &&
        autoPlay &&
        isPlaying.value &&
        !isRecovery &&
        resumePosMs === 0 &&
        settingsStore.transitionMode !== 'off' &&
        typeof echoPlayer.crossfadeToTrack === 'function';
      if (useCrossfade) {
        await echoPlayer.crossfadeToTrack({
          url: playUrl,
          headers,
          metadata: {
            title: song.title,
            artist: song.artist,
            album: song.album,
            coverUrl: song.coverUrl,
            durationMs: (song.duration || 0) * 1000,
            requireFullTrack: song.platform === 'netease' || undefined,
          },
          autoPlay,
          trackSeq: seq,
          cacheKey,
          queueIndex: nativeQueueIndex,
          variantId: resolvedVariantId || undefined,
          audioTrackIndex: resolvedVariantId ? resolvedAudioTrackIndex : undefined,
          resolvedAtMs: Date.now(),
          songId: song.id,
          hash: song.hash || '',
          albumId: song.albumId || '',
          mixSongId: song.mixSongId || 0,
        });
      } else {
        await echoPlayer.load({
          url: playUrl,
          headers,
          metadata: {
            title: song.title,
            artist: song.artist,
            album: song.album,
            coverUrl: song.coverUrl,
            durationMs: (song.duration || 0) * 1000,
            requireFullTrack: song.platform === 'netease' || undefined,
          },
          autoPlay,
          trackSeq: seq,
          cacheKey,
          queueIndex: nativeQueueIndex,
          startPositionMs: resumePosMs,
          isRecovery,
          variantId: resolvedVariantId || undefined,
          audioTrackIndex: resolvedVariantId ? resolvedAudioTrackIndex : undefined,
          resolvedAtMs: Date.now(),
          songId: song.id,
          hash: song.hash || '',
          albumId: song.albumId || '',
          mixSongId: song.mixSongId || 0,
        });
      }
      if (seq === trackSeq) {
        // Native load replaces metadata, even for same-track quality changes.
        if (isAndroidRuntime()) {
          void echoPlayer.setNativeLiveLyricSyncEnabled(settingsStore.showLockScreenLyrics, settingsStore.colorOsLyrics);
          pushDesktopLyricsTimeline();
        }
        if (playbackSpeed.value !== 1) {
          void echoPlayer.setSpeed(playbackSpeed.value);
        }
        autoSkipStreak = 0;
        isPlaying.value = autoPlay;
        scheduleNextTrackPrefetch(seq, 0);
      }
      return seq === trackSeq;
    } catch (err: any) {
      if (seq !== trackSeq) return false;
      if (!isRecovery || song.platform === 'netease' || (isAndroidRuntime() && !recoveryInFlight)) {
        if (song.platform === 'netease' || isAndroidRuntime()) {
          // A failed resolution must not leave the previous recording audible.
          await echoPlayer.stop().catch(() => {});
          if (seq !== trackSeq) return false;
        }
        const canAutoSkip =
          Boolean(resumeOptions?.autoAdvance) &&
          queue.value.length > 1 &&
          autoSkipStreak < Math.min(MAX_AUTO_SKIP_STREAK, queue.value.length - 1);
        if (canAutoSkip) {
          autoSkipStreak += 1;
          ui.showToast(`「${song.title}」暂无可用音源，已自动切下一首`);
          await next({ autoAdvance: true });
          return false;
        }
        autoSkipStreak = 0;
        isPlaying.value = false;
        isBuffering.value = false;
        clearBufferingSlowTimer();
        needsRecoveryResumeOnPlay = true;
        const msg = String(err?.message || (song.platform === 'netease' && typeof err === 'string' ? err : ''));
        const isTimeout = /超时|timeout|abort/i.test(msg);
        playbackStalledReason.value = !useNetworkStore().isOnline ? 'offline' : isTimeout ? 'timeout' : 'error';
        if (hasAudioResolvers() && !isTimeout && useNetworkStore().isOnline) {
          if (song.isGray && accountsStore.isLoggedIn && !isSongFavorite(song)) {
            ui.showToast('无版权曲目，点击 ❤️ 收藏后可尝试酷狗官方解锁，或使用换源', 3200);
          } else {
            ui.showToast(msg || '暂无官方直链，已为你打开扩展音源面板');
          }
          ui.unblockModalSong = song;
        } else if (canUseKugou() && song.isGray && accountsStore.isLoggedIn && !isSongFavorite(song) && useNetworkStore().isOnline) {
          ui.showToast('无版权曲目，点击 ❤️ 收藏后可尝试酷狗官方解锁播放', 3200);
        } else {
          ui.showToast(
            !useNetworkStore().isOnline
              ? '当前无网络连接，联网后可一键重试'
              : isTimeout
                ? '网络加载超时，请点击播放条重试'
                : msg || '当前曲目暂无可用官方音源',
          );
        }
      }
      return false;
    } finally {
      if (seq === trackSeq) {
        isResolving.value = false;
        clearResolvingSlowTimer();
        // Coalesce selections made while the initial stream or a replacement was loading.
        if (initialQualityRequest !== qualityRequest && song.platform === 'netease' &&
            !isLocalTrackSong(song) && !playbackStalledReason.value) applyNeteaseQuality(song);
      }
    }
  }

  async function playSong(song: Song, newQueue?: Song[]) {
    if (!acceptsTrack(song) || (newQueue && !acceptsQueue(newQueue))) return;
    echoSystem.haptic('light');
    resetQueueUndo();
    if (newQueue && newQueue.length > 0) {
      resetQueueSession();
      queue.value = [...newQueue];
      const idx = queue.value.findIndex((s) => s.id === song.id && s.hash === song.hash);
      currentIndex.value = idx >= 0 ? idx : 0;
    } else {
      const existingIdx = queue.value.findIndex((s) => s.id === song.id && s.hash === song.hash);
      if (existingIdx >= 0) {
        rememberDeparture(existingIdx);
        consumePinnedKeyAt(existingIdx);
        consumeShuffleIndex(existingIdx);
        currentIndex.value = existingIdx;
      } else {
        const insertAt = currentIndex.value >= 0 ? currentIndex.value + 1 : 0;
        queue.value.splice(insertAt, 0, song);
        stopAfterCurrent.value = false;
        handleShuffleAfterQueueInsert(insertAt);
        rememberDeparture(insertAt);
        currentIndex.value = insertAt;
      }
    }
    if (playMode.value === 'fm') {
      playMode.value = 'sequence';
      activeFmMode.value = '';
      activeFmPoolId.value = -1;
      activeFmStationId.value = '';
    }
    ensureShuffleBag();
    await loadAndPlayCurrent(true, undefined, { manualCrossfade: true });
  }

  async function playQueue(
    songs: Song[],
    startIndex?: number,
    mode?: PlayMode,
    options?: {
      startPositionMs?: number;
      autoPlay?: boolean;
      skipCrossfade?: boolean;
    },
  ) {
    if (!songs.length || !acceptsQueue(songs)) return;
    echoSystem.haptic('light');
    resetQueueSession();
    queue.value = [...songs];
    // Shuffle All includes the first track in the draw. Explicit selections and
    // handoffs always keep their requested start, even in shuffle mode.
    if (mode === 'shuffle' && startIndex === undefined) {
      const [first, ...rest] = buildShuffleBag(-1);
      currentIndex.value = first;
      shuffleBag.value = rest;
    } else {
      currentIndex.value = Math.max(0, Math.min(startIndex ?? 0, songs.length - 1));
    }
    if (mode) playMode.value = mode;
    else if (playMode.value === 'fm') playMode.value = 'sequence';
    if (playMode.value !== 'fm') {
      activeFmMode.value = '';
      activeFmPoolId.value = -1;
      activeFmStationId.value = '';
    }
    ensureShuffleBag();
    const startPositionMs = Math.max(0, Math.round(options?.startPositionMs || 0));
    const autoPlay = options?.autoPlay !== false;
    const skipCrossfade = Boolean(options?.skipCrossfade || startPositionMs > 0);
    await loadAndPlayCurrent(autoPlay, undefined, {
      startPositionMs,
      manualCrossfade: !skipCrossfade,
    });
  }

  /**
   * Switch the active track within the EXISTING queue without replacing queue
   * order or changing playMode (used by the desktop Cover Gallery rail: visual
   * cards always follow queue order even in shuffle mode).
   */
  async function playQueueIndex(
    index: number,
    options?: { autoPlay?: boolean; manualCrossfade?: boolean },
  ) {
    if (!queue.value.length) return;
    const target = Math.max(0, Math.min(queue.value.length - 1, Math.round(Number(index) || 0)));
    const autoPlay = options?.autoPlay !== false;
    const manualCrossfade = options?.manualCrossfade !== false;
    if (target === currentIndex.value) {
      if (autoPlay && !isPlaying.value && !isResolving.value) await togglePlay(true);
      return;
    }
    rememberDeparture(target);
    consumeShuffleIndex(target);
    currentIndex.value = target;
    consumePinnedKeyAt(target);
    setShuffleNextIndex(-1);
    await loadAndPlayCurrent(autoPlay, undefined, { manualCrossfade });
  }

  /**
   * Millisecond-accurate cross-device handoff receiver (zero blind setTimeout seek!).
   * - Freezes precisely at the pushed/pulled millisecond so zero lyrics are skipped.
   * - Reuses the currently loaded stream (0ms seek) when both devices are already on the exact same song.
   * - Strips stale/device-local resolvedUrl from remote queue items while preserving valid PC NAS LAN URLs.
   */
  async function applyHandoffState(payload: {
    queue: Song[];
    currentIndex: number;
    positionMs: number;
    isPlaying: boolean;
    playMode?: PlayMode;
  }): Promise<boolean> {
    if (!Array.isArray(payload.queue) || payload.queue.length === 0 || sessionSuspended || !canUseKugou()) return false;
    const version = sessionVersion;
    const sanitizedQueue: Song[] = payload.queue.map((item) => {
      if (item.resolvedUrl && isLanNasAudioUri(item.resolvedUrl)) {
        return { ...item };
      }
      const copy: Song = { ...item };
      delete copy.resolvedUrl;
      return copy;
    });
    const safeIdx = Math.max(0, Math.min(Math.round(payload.currentIndex || 0), sanitizedQueue.length - 1));
    const targetSong = sanitizedQueue[safeIdx];
    const rawPos = Math.max(0, Math.round(payload.positionMs || 0));
    const targetDurationMs = Math.max(0, (targetSong?.duration || 0) * 1000);
    const targetPosMs = targetDurationMs > 2000 ? Math.min(rawPos, targetDurationMs - 500) : rawPos;
    const shouldPlay = payload.isPlaying !== false;
    const nextMode = payload.playMode || 'sequence';

    const cur = currentSong.value;
    const sameTrackLoaded =
      Boolean(cur && targetSong) &&
      trackSeq !== idleSeq &&
      !playbackStalledReason.value &&
      getTrackKey(cur!) === getTrackKey(targetSong);

    if (sameTrackLoaded) {
      resetQueueSession();
      queue.value = sanitizedQueue;
      currentIndex.value = safeIdx;
      playMode.value = nextMode;
      ensureShuffleBag();
      await seek(targetPosMs, { autoResume: shouldPlay });
      if (version !== sessionVersion) return false;
      if (!shouldPlay && isPlaying.value) {
        await togglePlay(false);
      } else if (shouldPlay && !isPlaying.value) {
        await togglePlay(true);
      }
      void persistQueue();
      return true;
    }

    await playQueue(sanitizedQueue, safeIdx, nextMode, {
      startPositionMs: targetPosMs,
      autoPlay: shouldPlay,
      skipCrossfade: true,
    });
    return true;
  }

  async function playPersonalFm(override?: {
    mode?: PersonalFmMode;
    poolId?: PersonalFmPoolId;
    station?: FmStationSelection | null;
    preview?: { tracks: Song[]; index: number };
  }) {
    if (sessionSuspended || !canUseKugou()) return;
    echoSystem.haptic('medium');
    const ui = useUiStore();
    const opSeq = ++fmSwitchSeq;
    if (override) {
      if (override.mode) fmMode.value = override.mode;
      if (override.poolId !== undefined) fmPoolId.value = override.poolId;
      if (override.station !== undefined) fmStation.value = override.station;
      void persistFmConfig();
    }
    try {
      const tracks = override?.preview?.tracks ?? await fetchFmBatch('play');
      if (opSeq !== fmSwitchSeq) return;
      if (!tracks.length) {
        ui.showToast('私人 FM 暂无推荐歌曲，请稍后重试');
        return;
      }
      activeFmMode.value = fmMode.value;
      activeFmPoolId.value = fmPoolId.value;
      activeFmStationId.value = fmMode.value === 'radio' ? fmStation.value?.fmid || '' : '';
      await playQueue(tracks, override?.preview?.index ?? 0, 'fm');
      if (opSeq === fmSwitchSeq) {
        ui.showToast(`已切换：${fmSummaryLabel.value}`);
      }
    } catch {
      if (opSeq === fmSwitchSeq) {
        ui.showToast('加载私人 FM 失败');
      }
    }
  }

  async function dislikeCurrentFmTrack() {
    if (playMode.value !== 'fm') {
      await next();
      return;
    }
    echoSystem.haptic('light');
    const seq = trackSeq;
    try {
      const more = await fetchFmBatch('garbage');
      if (seq !== trackSeq) return;
      if (more.length > 0) {
        queue.value.splice(currentIndex.value + 1, 0, ...more);
        handleShuffleAfterQueueInsert(currentIndex.value + 1, false, more.length);
      }
    } catch {
      // non-fatal, still skip current track
    }
    if (seq === trackSeq) await next();
  }

  async function togglePlay(forceState?: boolean) {
    if (!currentSong.value || sessionSuspended) return;
    const seq = trackSeq;
    echoSystem.haptic('light');
    const target = forceState !== undefined ? forceState : !isPlaying.value;
    if (target) {
      if (trackSeq === idleSeq || atQueueEnd) {
        await loadAndPlayCurrent(true, undefined, {
          startPositionMs: currentTimeMs.value > 0 ? currentTimeMs.value : 0,
        });
        return;
      }
      if (needsRecoveryResumeOnPlay) {
        needsRecoveryResumeOnPlay = false;
        recoveryAttemptsForCurrentTrack = 0;
        await loadAndPlayCurrent(true, undefined, {
          startPositionMs: currentTimeMs.value,
          bypassCache: true,
          isRecovery: true,
        });
        return;
      }
      await echoPlayer.play();
      if (seq !== trackSeq) return;
      isPlaying.value = true;
    } else {
      await echoPlayer.pause();
      if (seq !== trackSeq) return;
      isPlaying.value = false;
      void flushPersistQueueNow();
    }
  }

  async function handleTrackEnded() {
    if (lastHandledEndedSeq === trackSeq) return;
    lastHandledEndedSeq = trackSeq;
    if (sleepTimerMode.value === 'track') {
      clearSleepTimer();
      isPlaying.value = false;
      useUiStore().showToast('当前曲目已播完，晚安');
      return;
    }
    if (stopAfterCurrent.value) {
      atQueueEnd = true;
      isPlaying.value = false;
      currentTimeMs.value = 0;
      lastSampleTimeMs.value = 0;
      void persistQueue();
      return;
    }
    if (playMode.value === 'repeat-one') {
      listeningClock.reset();
      const seq = trackSeq;
      await seek(0);
      if (seq !== trackSeq) return;
      await echoPlayer.play();
      return;
    }
    await next({ autoAdvance: true });
  }

  async function next(options?: { autoAdvance?: boolean }) {
    if (!queue.value.length) return;
    const isAutoAdvance = Boolean(options?.autoAdvance);
    if (!isAutoAdvance) {
      autoSkipStreak = 0;
      echoSystem.haptic('light');
    }
    if (playMode.value === 'shuffle' && queue.value.length > 1) {
      const nextIdx = pickUpcomingIndex();
      const target = nextIdx >= 0 ? nextIdx : 0;
      rememberDeparture(target);
      consumePinnedKeyAt(target);
      consumeShuffleIndex(target);
      currentIndex.value = target;
      setShuffleNextIndex(-1);
      await loadAndPlayCurrent(true, undefined, {
        manualCrossfade: !isAutoAdvance,
        autoAdvance: isAutoAdvance,
      });
      return;
    }

    if (neteaseRadio.value && currentIndex.value + 1 >= queue.value.length) {
      const seq = trackSeq;
      const station = neteaseRadio.value;
      await extendNeteaseRadio();
      if (seq !== trackSeq || station !== neteaseRadio.value || stopAfterCurrent.value) return;
      if (currentIndex.value + 1 >= queue.value.length) {
        if (isAutoAdvance) {
          atQueueEnd = true;
          isPlaying.value = false;
          currentTimeMs.value = 0;
        }
        if (useNeteaseStore().expired) useNeteaseStore().openLogin();
        else useUiStore().showToast(radioText('暂无新推荐，请稍后再试', '暫無新推薦，請稍後再試', 'No new tracks. Try again later.'));
        return;
      }
    }
    if (currentIndex.value + 1 < queue.value.length) {
      rememberDeparture(currentIndex.value + 1);
      currentIndex.value += 1;
      consumePinnedKeyAt(currentIndex.value);
      await loadAndPlayCurrent(true, undefined, {
        manualCrossfade: !isAutoAdvance,
        autoAdvance: isAutoAdvance,
      });
    } else if (playMode.value === 'fm') {
      const seq = trackSeq;
      const more = await fetchFmBatchResilient('play', 2);
      if (seq !== trackSeq || playMode.value !== 'fm' || stopAfterCurrent.value) return;
      if (more.length > 0) {
        const nextIdx = queue.value.length;
        queue.value.push(...more);
        rememberDeparture(nextIdx);
        currentIndex.value = nextIdx;
        syncNativeContextAndCatalog();
        await loadAndPlayCurrent(true, undefined, {
          manualCrossfade: !isAutoAdvance,
          autoAdvance: isAutoAdvance,
        });
      }
    } else {
      rememberDeparture(0);
      consumePinnedKeyAt(0);
      currentIndex.value = 0;
      await loadAndPlayCurrent(true, undefined, {
        manualCrossfade: !isAutoAdvance,
        autoAdvance: isAutoAdvance,
      });
    }
  }

  async function previous(_forcePrevTrack = true) {
    if (!queue.value.length) return;
    echoSystem.haptic('light');
    resetQueueUndo();
    const departed = currentIndex.value;
    const target = previousIndex.value;
    playbackHistory.value = playbackHistory.value.slice(0, -1);
    currentIndex.value = target;
    consumePinnedKeyAt(target);
    consumeShuffleIndex(target);
    if (departed !== target) setShuffleNextIndex(departed);
    await loadAndPlayCurrent(true, undefined, { manualCrossfade: true });
  }

  let phraseId = 0;
  const phraseLoop = shallowRef<(NonNullable<ReturnType<typeof phraseRange>> & {
    seq: number; id: number; speed: number;
  }) | null>(null);
  const songOffsetKey = computed(() => currentSong.value?.hash?.toLowerCase() || currentSong.value?.id || '');
  const songOffset = computed(() => settingsStore.getLyricOffset(songOffsetKey.value));

  function stopPhraseLoop(notify = true) {
    const loop = phraseLoop.value;
    if (!loop) return;
    phraseLoop.value = null;
    playbackSpeed.value = loop.speed;
    if (isAndroidRuntime()) {
      if (notify) void echoPlayer.setPhraseLoop(loop.seq, loop.id).catch(() => {});
    } else void echoPlayer.setSpeed(loop.speed);
  }

  async function startPhraseLoop(first: number, last: number, restart = true) {
    const range = phraseRange(lyrics.value.lines, first, last, songOffset.value, durationMs.value);
    if (!range) {
      if (!restart) stopPhraseLoop();
      useUiStore().showToast('这段歌词没有可用的时间范围');
      return;
    }
    const previous = phraseLoop.value;
    if (!restart && !previous) return;
    const loop = { ...range, seq: trackSeq, id: restart || !previous ? ++phraseId : previous.id,
      speed: previous?.speed ?? playbackSpeed.value };
    phraseLoop.value = loop;
    pendingSeekTargetMs = -1;
    try {
      if (isAndroidRuntime()) {
        await echoPlayer.setPhraseLoop(loop.seq, loop.id, loop.startMs, loop.endMs, restart);
        if (phraseLoop.value === loop && restart && !isPlaying.value) await togglePlay(true);
      } else if (restart || currentTimeMs.value < loop.startMs || currentTimeMs.value >= loop.endMs) {
        await seek(loop.startMs, { autoResume: restart });
      }
    } catch {
      if (phraseLoop.value !== loop) return;
      if (previous) phraseLoop.value = previous;
      stopPhraseLoop();
      useUiStore().showToast('当前音源暂时无法循环这几句');
    }
  }

  watch(songOffset, () => {
    const loop = phraseLoop.value;
    if (loop && loop.seq === trackSeq) void startPhraseLoop(loop.first, loop.last, false);
  });
  watch(() => currentSong.value?.id, () => stopPhraseLoop(), { flush: 'sync' });
  if (!isAndroidRuntime()) watch(currentTimeMs, position => {
    const loop = phraseLoop.value;
    if (loop && isPlaying.value && position >= loop.endMs) void seek(loop.startMs);
  });

  async function seek(positionMs: number, options?: { autoResume?: boolean }) {
    if (sessionSuspended) return;
    const seq = trackSeq;
    listeningClock.interrupt();
    const knownDurMs = durationMs.value || (currentSong.value?.duration ? currentSong.value.duration * 1000 : 0);
    const clamped = Math.max(0, knownDurMs > 0 ? Math.min(knownDurMs, positionMs) : positionMs);
    const loop = phraseLoop.value;
    if (loop && (clamped < loop.startMs || clamped >= loop.endMs)) stopPhraseLoop();
    pendingSeekTargetMs = clamped;
    pendingSeekGuardUntil = Date.now() + 1800;
    currentTimeMs.value = clamped;
    lastSampleTimeMs.value = clamped;
    lastSampleAt.value = monotonicNow();
    if ((trackSeq === idleSeq || atQueueEnd) && currentSong.value) {
      await loadAndPlayCurrent(Boolean(options?.autoResume), undefined, {
        startPositionMs: clamped,
      });
      return;
    }
    await echoPlayer.seek(clamped);
    if (seq !== trackSeq) return;
    void persistQueue();
    if (options?.autoResume && !isPlaying.value) {
      await togglePlay(true);
    }
  }

  async function setPlaybackSpeed(speed: number) {
    const clamped = Math.max(0.5, Math.min(2.0, Number(speed) || 1));
    playbackSpeed.value = clamped;
    echoSystem.haptic('selection');
    await echoPlayer.setSpeed(clamped);
    useUiStore().showToast(`播放倍速：${clamped}x`);
  }

  function cyclePlayMode(direction: 'forward' | 'reverse' = 'forward') {
    resetQueueUndo();
    stopAfterCurrent.value = false;
    echoSystem.haptic('selection');
    const order: PlayMode[] = ['sequence', 'shuffle', 'repeat-one'];
    const idx = order.indexOf(playMode.value === 'fm' ? 'sequence' : playMode.value);
    if (playMode.value === 'fm') {
      activeFmMode.value = '';
      activeFmPoolId.value = -1;
      activeFmStationId.value = '';
    }
    const step = direction === 'reverse' ? -1 : 1;
    playMode.value = neteaseRadio.value ? 'sequence' : order[(idx + step + order.length) % order.length];
    setShuffleNextIndex(-1);
    void echoPlayer.setRepeatOne(playMode.value === 'repeat-one');
    void persistQueue();
    refreshQueuePrefetch();
  }

  function refreshQueuePrefetch() {
    ++prefetchVersion;
    if (prefetchTimer) clearTimeout(prefetchTimer);
    prefetchTimer = null;
    upcomingTrackMeta.clear();
    // Cancel even a gapless deck already staged near the end of a song.
    if (trackSeq > 0) void echoPlayer.clearNext();
    syncNativeContextAndCatalog(true);
    if (trackSeq > 0 && queue.value.length > 1) scheduleNextTrackPrefetch(trackSeq, 90);
  }

  function queueEditSnapshot(removedIndex?: number) {
    return {
      removedCurrent: removedIndex === currentIndex.value,
      songs: queue.value.slice(),
      current: currentIndex.value,
      position: currentTimeMs.value,
      playing: isPlaying.value,
      mode: playMode.value,
      bag: shuffleBag.value,
      history: playbackHistory.value,
      pins: pinnedQueueIndices.value,
      stop: stopAfterCurrent.value,
    };
  }

  const queueUndo = shallowRef<ReturnType<typeof queueEditSnapshot> | null>(null);
  const canUndoQueueEdit = computed(() => !!queueUndo.value);
  function resetQueueUndo() {
    queueUndo.value = null;
  }

  async function undoQueueEdit() {
    const snapshot = queueUndo.value;
    if (!snapshot) return;
    resetQueueUndo();
    const changedTrack = snapshot.removedCurrent || currentSong.value !== snapshot.songs[snapshot.current];
    queue.value = snapshot.songs;
    currentIndex.value = snapshot.current;
    playMode.value = snapshot.mode;
    shuffleBag.value = snapshot.bag;
    playbackHistory.value = snapshot.history;
    pinnedQueueIndices.value = snapshot.pins;
    stopAfterCurrent.value = snapshot.stop;
    if (changedTrack) {
      await loadAndPlayCurrent(snapshot.playing, undefined, { startPositionMs: snapshot.position });
    } else {
      if (trackSeq > 0) void echoPlayer.setRepeatOne(playMode.value === 'repeat-one');
      refreshQueuePrefetch();
      void persistQueue();
    }
  }

  function insertNext(song: Song, existing: number) {
    if (existing === currentIndex.value) return;
    resetQueueUndo();
    stopAfterCurrent.value = false;
    const history = playbackHistory.value;
    if (existing >= 0) {
      handleShuffleAfterQueueRemove(existing);
      queue.value.splice(existing, 1);
      if (existing < currentIndex.value) currentIndex.value -= 1;
    }
    const insertAt = currentIndex.value + 1;
    queue.value.splice(insertAt, 0, song);
    handleShuffleAfterQueueInsert(insertAt, true);
    if (existing >= 0) {
      playbackHistory.value = history.map(i => movedQueueIndex(i, existing, insertAt));
    }
    refreshQueuePrefetch();
    void persistQueue();
  }

  function addToQueueNext(song: Song, onQueued?: () => void) {
    const ui = useUiStore();
    if (!acceptsTrack(song)) {
      if (onQueued) ui.showToast('添加失败，请重试');
      return;
    }
    echoSystem.haptic(onQueued ? 'selection' : 'light');
    if (!queue.value.length) {
      if (onQueued) ui.showToast('队列为空，直接播放', 1500);
      void playSong(song);
      return;
    }
    const existing = queue.value.findIndex((s) => s.id === song.id && s.hash === song.hash);
    if (existing === currentIndex.value) {
      if (onQueued) ui.showToast('正在播放这首歌', 1500);
      return;
    }
    const alreadyNext = existing >= 0 && queue.value[existing] === upcomingNextSong.value;
    insertNext(song, existing);
    if (onQueued) {
      onQueued();
      ui.showToast(alreadyNext ? '已在下一首' : existing >= 0 ? '已移至下一首' : '已设为下一首播放', 1500);
    } else ui.showToast('已添加到下一首播放');
  }

  function appendToQueue(song: Song) {
    if (!acceptsTrack(song)) return;
    if (!queue.value.length) {
      resetQueueSession();
      idleSeq = ++trackSeq;
      queue.value = [song];
      playMode.value = 'sequence';
      currentIndex.value = 0;
      durationMs.value = (song.duration || 0) * 1000;
      void persistQueue();
      useUiStore().showToast('已添加到播放队列');
      return;
    }
    if (queue.value.some(s => s.id === song.id && s.hash === song.hash)) {
      useUiStore().showToast('歌曲已在播放队列中');
      return;
    }
    resetQueueUndo();
    stopAfterCurrent.value = false;
    const index = queue.value.length;
    queue.value.push(song);
    if (playMode.value === 'shuffle') shuffleBag.value = [...shuffleBag.value, index];
    refreshQueuePrefetch();
    void persistQueue();
    useUiStore().showToast('已添加到播放队列');
  }

  function moveQueueItemNext(index: number) {
    if (index < 0 || index >= queue.value.length || index === currentIndex.value) return;
    echoSystem.haptic('selection');
    const item = queue.value[index];
    insertNext(item, index);
    useUiStore().showToast(`已置顶「${item.title}」为下一首`);
  }

  function reorderQueueItem(fromIndex: number, toIndex: number) {
    if (
      fromIndex < 0 || fromIndex >= queue.value.length ||
      toIndex < 0 || toIndex >= queue.value.length || fromIndex === toIndex
    ) return;
    resetQueueUndo();
    const reordered = reorderQueueWithCurrentIndex(queue.value, currentIndex.value, fromIndex, toIndex);
    queue.value = reordered.queue;
    currentIndex.value = reordered.currentIndex;
    const remap = (idx: number) => movedQueueIndex(idx, fromIndex, toIndex);
    playbackHistory.value = playbackHistory.value.map(remap);
    pinnedQueueIndices.value = pinnedQueueIndices.value.map(remap);
    shuffleBag.value = shuffleBag.value.map(remap);
    refreshQueuePrefetch();
    void persistQueue();
  }

  /** The inspector uses visible positions; in shuffle only the pending order changes. */
  function reorderPlaybackItem(from: number, to: number) {
    if (playMode.value !== 'shuffle') return reorderQueueItem(from, to);
    const first = queueOrder.value.indexOf(currentIndex.value) + 1;
    if (from < first || to < first || from === to || from >= queue.value.length || to >= queue.value.length) return;
    resetQueueUndo();
    const next = shuffleBag.value.slice();
    const [entry] = next.splice(from - first, 1);
    next.splice(to - first, 0, entry);
    shuffleBag.value = next;
    refreshQueuePrefetch();
    void persistQueue();
  }

  /** Keep the current decoder and position intact, but do not wrap at EOF. */
  function clearUpcoming() {
    const song = currentSong.value;
    if (!song || stopAfterCurrent.value) return;
    queueUndo.value = queueEditSnapshot();
    stopAfterCurrent.value = true;
    queue.value = [song];
    currentIndex.value = 0;
    playbackHistory.value = [];
    pinnedQueueIndices.value = [];
    shuffleBag.value = [];
    if (playMode.value === 'fm' || playMode.value === 'repeat-one') {
      playMode.value = 'sequence';
      if (trackSeq > 0) void echoPlayer.setRepeatOne(false);
    }
    refreshQueuePrefetch();
    void persistQueue();
  }

  // Invalidating the request prevents its completion handlers from clearing
  // pending state. Reset it here, keeping a last-row removal undoable.
  function resetPlaybackState() {
    currentIndex.value = -1;
    shuffleBag.value = [];
    stopAfterCurrent.value = false;
    atQueueEnd = false;
    isPlaying.value = false;
    isResolving.value = false;
    isBuffering.value = false;
    clearResolvingSlowTimer();
    clearBufferingSlowTimer();
    playbackStalledReason.value = '';
    currentTimeMs.value = 0;
    durationMs.value = 0;
    lastSampleTimeMs.value = 0;
    pendingSeekTargetMs = -1;
    audioEnergy.value = 0;
    audioSpectrum.value = Array(16).fill(0);
    lyricsLoading.value = false;
    lyrics.value = { lines: [], hasWordTiming: false, hasTranslation: false, source: 'none' };
    activeAudioSpec.value = null;
    activeStreamQuality.value = null;
    sourceTag.value = '';
    activeFmMode.value = '';
    activeFmPoolId.value = -1;
    activeFmStationId.value = '';
    nativeCatalogOffset = 0;
    refreshQueuePrefetch();
  }

  function stopEmptyQueue() {
    void exitKaraoke();
    ++trackSeq;
    resetPlaybackState();
    void echoPlayer.stop();
    void persistQueue();
  }

  function clearQueue() {
    echoSystem.haptic('medium');
    resetQueueSession();
    queue.value = [];
    stopEmptyQueue();
  }

  function removeFromQueue(index: number) {
    if (index < 0 || index >= queue.value.length) return;
    echoSystem.haptic('selection');
    queueUndo.value = queueEditSnapshot(index);
    const removingCurrent = index === currentIndex.value;
    queue.value.splice(index, 1);
    handleShuffleAfterQueueRemove(index);
    if (queue.value.length === 0) return stopEmptyQueue();
    if (removingCurrent) {
      currentIndex.value = playMode.value === 'sequence'
        ? index % queue.value.length
        : shuffleBag.value[0] ?? Math.min(index, queue.value.length - 1);
      consumeShuffleIndex(currentIndex.value);
      consumePinnedKeyAt(currentIndex.value);
      ensureShuffleBag();
      void loadAndPlayCurrent(isPlaying.value);
    } else {
      if (index < currentIndex.value) currentIndex.value -= 1;
      ensureShuffleBag();
    }
    refreshQueuePrefetch();
    void persistQueue();
  }

  async function applyUnblockCandidate(song: Song, candidate: UnblockCandidate, pin: boolean) {
    if (sessionSuspended || !canUseKugou()) return false;
    const version = sessionVersion;
    const ui = useUiStore();
    const resolved = await pluginRuntime.resolveAudioCandidate(candidate, settingsStore.quality, song.duration);
    if (version !== sessionVersion) return false;
    if (!resolved?.url) {
      ui.showToast('该候选音源解析失败，请换一个试试');
      return false;
    }
    clearCachedResolvedStream(song);
    if (pin) {
      await pluginRuntime.pinAudioSource(song, candidate, resolved.url, resolved.headers);
      if (version !== sessionVersion) return false;
    }
    const tag =
      resolved.sourceTag ||
      candidate.channelLabel ||
      (candidate.channel === 'kugou-alt'
        ? '酷狗异版'
        : `扩展 · ${(candidate.sourcePlatform || 'EXT').toUpperCase()}`);

    const isCurrent = currentSong.value && currentSong.value.hash === song.hash && currentSong.value.id === song.id;
    if (isCurrent) {
      const capQ = resolved.quality || '128';
      await loadAndPlayCurrent(true, {
        url: resolved.url,
        sourceTag: tag,
        headers: resolved.headers,
        quality: capQ,
        availableQualities: qualitiesUpTo(capQ),
        qualityCapReason: `当前为手动切源「${tag}」 · 最高支持 ${formatQualityShortName(capQ)}`,
      });
    } else {
      await playSong(song);
    }
    echoSystem.haptic('success');
    ui.showToast(pin ? `已切换并锁定：${tag}` : `正在试听：${tag}`);
    return true;
  }

  async function syncFavoritesFromPlaylist(listId: string, tracks: Song[], globalId?: string) {
    if (sessionSuspended || !canUseKugou()) return;
    favoriteListId.value = listId;
    if (globalId) favoriteGlobalId.value = globalId;
    const set = new Set<string>();
    const fidMap = new Map<string, number>();
    for (const s of tracks) {
      if (s.hash) {
        const key = s.hash.toLowerCase();
        set.add(key);
        if (s.fileId) fidMap.set(key, s.fileId);
      }
    }
    favoriteHashes.value = set;
    favoriteFileIds.value = fidMap;
    cloudFavoriteSongs.value = tracks;
    syncCarBrowseCollections(tracks);
  }

  async function refreshFavoriteFileId(targetHashLower: string) {
    if (!favoriteListId.value) return;
    const account = favoriteAccountVersion;
    try {
      const page = await kugouApi.getPlaylistTracksPaged({
        listId: favoriteListId.value,
        globalCollectionId: favoriteGlobalId.value,
        page: 1,
        pagesize: 30,
      });
      if (account !== favoriteAccountVersion) return;
      for (const s of page.songs) {
        if (s.hash && s.hash.toLowerCase() === targetHashLower && s.fileId) {
          favoriteFileIds.value.set(targetHashLower, s.fileId);
          break;
        }
      }
    } catch {
      // non-fatal
    }
  }

  async function recordFavoriteChange(delta: 1 | -1) {
    const account = favoriteAccountVersion;
    const { usePlaylistsStore } = await import('./playlists');
    if (account === favoriteAccountVersion) usePlaylistsStore().recordFavoriteChange(favoriteListId.value, delta);
  }

  async function ensureFavoriteListReady(): Promise<boolean> {
    if (sessionSuspended || !canUseKugou()) return false;
    if (favoriteListId.value) return true;
    const accounts = useAccountsStore();
    if (!accounts.isLoggedIn) return false;
    const account = favoriteAccountVersion;
    try {
      const { usePlaylistsStore } = await import('./playlists');
      if (account !== favoriteAccountVersion) return false;
      const playlistsStore = usePlaylistsStore();
      let fav = playlistsStore.favoritePlaylist;
      if (!fav?.listId) {
        const list = await playlistsStore.fetchPlaylists(true);
        if (account !== favoriteAccountVersion) return false;
        fav = list.find((p) => p.isFavorite) || playlistsStore.favoritePlaylist;
      }
      if (fav?.listId) {
        favoriteListId.value = fav.listId;
        if (fav.globalCollectionId) favoriteGlobalId.value = fav.globalCollectionId;
        const favKey = fav.globalCollectionId || fav.listId;
        const snap = await readPlaylistSnapshot(favKey).catch(() => null);
        if (account !== favoriteAccountVersion) return false;
        if (snap?.songs?.length && favoriteHashes.value.size === 0) {
          await syncFavoritesFromPlaylist(fav.listId, snap.songs, fav.globalCollectionId);
        }
        return true;
      }
    } catch {
      // non-fatal
    }
    return account === favoriteAccountVersion && Boolean(favoriteListId.value);
  }

  async function toggleFavorite(song: Song) {
    if (!acceptsTrack(song)) return;
    const ui = useUiStore();

    // 1. Local scanned device tracks: persist cleanly in dedicated local favorites (no KuGou cloud login needed!)
    if (isLocalTrackSong(song)) {
      const lk = getLocalFavoriteKey(song);
      if (!lk) return;
      const existingIdx = localFavorites.value.findIndex((s) => getLocalFavoriteKey(s) === lk);
      if (existingIdx >= 0) {
        echoSystem.haptic('selection');
        localFavorites.value = localFavorites.value.filter((_, idx) => idx !== existingIdx);
        void echoSystem.kvSetJson(LOCAL_FAVORITES_KEY, localFavorites.value);
        syncCarBrowseCollections();
        ui.showToast('已从“我喜欢”移除本地歌曲');
      } else {
        echoSystem.haptic('success');
        localFavorites.value = [{ ...song, addedAt: Date.now() }, ...localFavorites.value];
        void echoSystem.kvSetJson(LOCAL_FAVORITES_KEY, localFavorites.value);
        syncCarBrowseCollections();
        ui.showToast('已加入本地“我喜欢”');
      }
      return;
    }

    if (!canUseKugou()) {
      if (song.platform === 'netease' && !isFavoriteBusy(song)) await useNeteaseLibraryStore().toggleLike(song);
      return;
    }
    const key = song.hash?.toLowerCase();
    if (!key) return;
    const accounts = useAccountsStore();
    if (accounts.sessionExpired) {
      ui.showToast('登录状态已过期，请重新登录后再收藏', 2600);
      ui.loginModalOpen = true;
      return;
    }
    if (!accounts.isLoggedIn) {
      ui.showToast('请先登录账号后再收藏歌曲');
      ui.loginModalOpen = true;
      return;
    }
    const account = favoriteAccountVersion;
    if (!favoriteListId.value) {
      await ensureFavoriteListReady();
      if (account !== favoriteAccountVersion) return;
    }
    if (accounts.sessionExpired) {
      ui.showToast('登录状态已过期，请重新登录后再收藏', 2600);
      ui.loginModalOpen = true;
      return;
    }
    if (!favoriteListId.value) {
      ui.showToast('“我喜欢”歌单暂未同步成功，请稍后重试');
      return;
    }
    const favSnapKey = favoriteGlobalId.value || favoriteListId.value;

    if (favoriteHashes.value.has(key)) {
      echoSystem.haptic('selection');
      let fileId = song.fileId || favoriteFileIds.value.get(key);
      if (!fileId) {
        await refreshFavoriteFileId(key);
        if (account !== favoriteAccountVersion) return;
        fileId = favoriteFileIds.value.get(key);
      }
      try {
        if (fileId) {
          const res = await kugouApi.removeTracksFromPlaylist(favoriteListId.value, [fileId]);
          if (account !== favoriteAccountVersion) return;
          if (accounts.sessionExpired || Number(res?.body?.status ?? 1) === 0) {
            ui.showToast(accounts.sessionExpired ? '登录状态已过期，请重新登录' : '取消收藏失败，请稍后重试');
            if (accounts.sessionExpired) ui.loginModalOpen = true;
            return;
          }
        }
        favoriteHashes.value.delete(key);
        favoriteFileIds.value.delete(key);
        favoriteHashes.value = new Set(favoriteHashes.value);
        cloudFavoriteSongs.value = cloudFavoriteSongs.value.filter(s => s.hash?.toLowerCase() !== key);
        await removeSongsFromPlaylistSnapshot(favSnapKey, [{ ...song, fileId }]);
        if (account !== favoriteAccountVersion) return;
        if (fileId) await recordFavoriteChange(-1);
        ui.showToast(fileId ? '已从“我喜欢”移除' : '已取消红心标记');
      } catch {
        ui.showToast('取消收藏失败，请检查网络');
      }
      return;
    }

    echoSystem.haptic('success');
    try {
      const res = await kugouApi.addTracksToPlaylist(favoriteListId.value, [song]);
      if (account !== favoriteAccountVersion) return;
      if (accounts.sessionExpired) {
        ui.showToast('登录状态已过期，请重新登录后再收藏', 2600);
        ui.loginModalOpen = true;
        return;
      }
      const b = res?.body;
      if (b && Number(b.status ?? 1) === 0 && Number(b.error_code ?? b.errcode ?? 0) !== 0) {
        ui.showToast(String(b.error || b.errmsg || '收藏失败，请检查登录状态'));
        return;
      }
      favoriteHashes.value.add(key);
      favoriteHashes.value = new Set(favoriteHashes.value);
      // Both fields describe membership in a particular playlist, not the recording.
      const favorite = { ...song, fileId: undefined, addedAt: Math.floor(Date.now() / 1000) };
      cloudFavoriteSongs.value = [favorite, ...cloudFavoriteSongs.value];
      await prependSongsToPlaylistSnapshot(favSnapKey, [favorite]);
      if (account !== favoriteAccountVersion) return;
      clearCachedResolvedStream(song);
      void refreshFavoriteFileId(key);
      await recordFavoriteChange(1);

      // Respectful KuGou Concept Favorite-to-Unlock: if this gray/trial/stalled track is active, immediately re-resolve!
      const isCurrentTarget =
        currentSong.value &&
        ((currentSong.value.hash && currentSong.value.hash.toLowerCase() === key) ||
          currentSong.value.id === song.id);
      const shouldRetryUnlock =
        isCurrentTarget &&
        (Boolean(song.isGray) ||
          sourceTag.value === '试听片段' ||
          playbackStalledReason.value === 'error' ||
          needsRecoveryResumeOnPlay);
      if (shouldRetryUnlock) {
        ui.showToast('已收藏到“我喜欢”，正在尝试酷狗官方解锁播放…');
        void loadAndPlayCurrent(true, undefined, { bypassCache: true });
      } else {
        ui.showToast('已收藏到“我喜欢”');
      }
    } catch {
      ui.showToast('收藏失败，请检查网络或登录状态');
    }
  }

  function cancelSongEffectSwitch() {
    songEffectOpSeq += 1;
    clearSongEffectTimers();
    songEffectSwitching.value = false;
    songEffectSlow.value = false;
    settingsStore.songEffectId = activeSongEffectId.value;
  }

  async function retryCurrentPlayback(): Promise<boolean> {
    if (!currentSong.value) return false;
    needsRecoveryResumeOnPlay = false;
    playbackStalledReason.value = '';
    recoveryAttemptsForCurrentTrack = 0;
    return loadAndPlayCurrent(true, undefined, {
      startPositionMs: currentTimeMs.value,
      bypassCache: true,
      isRecovery: currentTimeMs.value > 0,
    });
  }

  function recoverOnNetworkRestored() {
    // Release any stuck slow/switching states immediately when network returns
    if (songEffectSwitching.value && songEffectSlow.value) {
      cancelSongEffectSwitch();
    }
    if (isResolvingSlow.value) {
      clearResolvingSlowTimer();
    }
    if (isBufferingSlow.value && !isPlaying.value) {
      clearBufferingSlowTimer();
    }
    // If playback had stopped specifically due to offline/timeout while waiting to resume, auto-retry cleanly
    if (currentSong.value && needsRecoveryResumeOnPlay && (playbackStalledReason.value === 'offline' || playbackStalledReason.value === 'timeout')) {
      void retryCurrentPlayback();
    }
  }

  async function applySongEffect(rawEffectId: SongEffectId): Promise<boolean> {
    if (!canUseKugou()) return false;
    void exitKaraoke();
    const effectId = sanitizeSongEffectId(rawEffectId);
    const ui = useUiStore();
    settingsStore.songEffectId = effectId;
    echoSystem.haptic('selection');

    const song = currentSong.value;
    if (!song || trackSeq === idleSeq) {
      songEffectOpSeq += 1;
      clearSongEffectTimers();
      songEffectSwitching.value = false;
      songEffectSlow.value = false;
      activeSongEffectId.value = 'off';
      activeSongEffectLabel.value = '';
      activeSongEffectUrl = '';
      songEffectFallbackForCurrent.value = false;
      return true;
    }

    if (effectId !== 'off' && (!song.hash || isDirectAudioUri(song.resolvedUrl))) {
      songEffectOpSeq += 1;
      clearSongEffectTimers();
      songEffectSwitching.value = false;
      songEffectSlow.value = false;
      activeSongEffectId.value = 'off';
      activeSongEffectLabel.value = '';
      activeSongEffectUrl = '';
      songEffectFallbackForCurrent.value = true;
      ui.showToast('本地音频暂不支持云端歌曲音效');
      return false;
    }

    // Independent monotonic opSeq (decoupled from trackSeq!) so inner loadAndPlayCurrent()
    // or preemption by a newer user tap can NEVER leave songEffectSwitching stuck at true.
    const opSeq = ++songEffectOpSeq;
    const reqSongKey = song.hash || song.id;
    clearSongEffectTimers();
    songEffectSwitching.value = true;
    songEffectSlow.value = false;
    songEffectSlowTimer = setTimeout(() => {
      songEffectSlowTimer = null;
      if (opSeq === songEffectOpSeq && songEffectSwitching.value) {
        songEffectSlow.value = true;
      }
    }, 2500);

    const isStale = () => opSeq !== songEffectOpSeq || (currentSong.value?.hash || currentSong.value?.id) !== reqSongKey;
    const runWithEffectTimeout = <T>(p: Promise<T>, timeoutMs = 12000): Promise<T | null> => {
      let t: ReturnType<typeof setTimeout> | null = null;
      return Promise.race<T | null>([
        p,
        new Promise<null>((resolve) => {
          t = setTimeout(() => resolve(null), timeoutMs);
        }),
      ]).finally(() => {
        if (t !== null) clearTimeout(t);
      });
    };

    try {
      if (effectId === 'off') {
        const hadVariant = activeSongEffectId.value !== 'off';
        const restored = hadVariant
          ? Boolean(await runWithEffectTimeout(echoPlayer.restoreOriginalTrackStream(), 8000))
          : true;
        if (isStale()) return false;
        if (restored) {
          activeSongEffectId.value = 'off';
          activeSongEffectLabel.value = '';
          activeSongEffectUrl = '';
          songEffectFallbackForCurrent.value = false;
          if (lastOriginalSourceTag) sourceTag.value = lastOriginalSourceTag;
          scheduleNextTrackPrefetch(trackSeq, 0);
          return true;
        }
        // Track was loaded directly as a variant stream (e.g. after track switch) — reload original in-place
        const reloaded = await runWithEffectTimeout(
          loadAndPlayCurrent(isPlaying.value, undefined, {
            startPositionMs: currentTimeMs.value,
            isRecovery: true,
            ignoreSongEffect: true,
          }),
          12000,
        );
        return Boolean(reloaded);
      }

      // Fast 0ms in-place MKV track switch between 伴奏 (Track 0) <-> 人声 (Track 1)
      if (
        (effectId === 'accompany' || effectId === 'vocal') &&
        (activeSongEffectId.value === 'accompany' || activeSongEffectId.value === 'vocal') &&
        activeSongEffectUrl
      ) {
        const nextIdx = effectId === 'accompany' ? 0 : 1;
        const ok = Boolean(
          await runWithEffectTimeout(
            echoPlayer.selectVariantAudioTrack({ audioTrackIndex: nextIdx, variantId: effectId }),
            6000,
          ),
        );
        if (isStale()) return false;
        if (ok) {
          const label = getSongEffectLabel(effectId);
          activeSongEffectId.value = effectId;
          activeSongEffectLabel.value = label;
          songEffectFallbackForCurrent.value = false;
          sourceTag.value = `歌曲音效 · ${label}`;
          scheduleNextTrackPrefetch(trackSeq, 0);
          return true;
        }
      }

      const fx = await runWithEffectTimeout(kugouApi.resolveSongEffectUrl(song, effectId).catch(() => null), 12000);
      if (isStale()) return false;
      if (!fx?.url) {
        const isOffline = !useNetworkStore().isOnline;
        if (isOffline) {
          settingsStore.songEffectId = activeSongEffectId.value;
          ui.showToast('当前无网络连接，请联网后重试切换音效');
          return false;
        }
        songEffectFallbackForCurrent.value = true;
        const label = getSongEffectLabel(effectId);
        if (activeSongEffectId.value !== 'off') {
          const restored = Boolean(await runWithEffectTimeout(echoPlayer.restoreOriginalTrackStream(), 8000));
          if (isStale()) return false;
          if (!restored) {
            await runWithEffectTimeout(
              loadAndPlayCurrent(isPlaying.value, undefined, {
                startPositionMs: currentTimeMs.value,
                isRecovery: true,
                ignoreSongEffect: true,
              }),
              12000,
            );
          } else {
            activeSongEffectId.value = 'off';
            activeSongEffectLabel.value = '';
            activeSongEffectUrl = '';
            if (lastOriginalSourceTag) sourceTag.value = lastOriginalSourceTag;
          }
        }
        scheduleNextTrackPrefetch(trackSeq, 0);
        ui.showToast(`当前歌曲暂不支持「${label}」或网络超时，已保留原声`);
        return false;
      }

      const swapped = await runWithEffectTimeout(
        echoPlayer.swapTrackVariantStream({
          url: fx.url,
          variantId: effectId,
          audioTrackIndex: fx.audioTrackIndex,
        }),
        12000,
      );
      if (isStale()) return false;
      if (swapped?.ok) {
        activeSongEffectId.value = effectId;
        activeSongEffectLabel.value = fx.label;
        activeSongEffectUrl = fx.url;
        songEffectFallbackForCurrent.value = false;
        sourceTag.value = `歌曲音效 · ${fx.label}`;
        scheduleNextTrackPrefetch(trackSeq, 0);
        return true;
      }

      // Fallback for non-native preview or unavailable swap
      const fallbackOk = await runWithEffectTimeout(
        loadAndPlayCurrent(isPlaying.value, undefined, {
          startPositionMs: currentTimeMs.value,
          isRecovery: true,
        }),
        12000,
      );
      return Boolean(fallbackOk);
    } finally {
      if (opSeq === songEffectOpSeq) {
        clearSongEffectTimers();
        songEffectSwitching.value = false;
        songEffectSlow.value = false;
      }
    }
  }

  async function resetAllAudioEffects(): Promise<void> {
    void exitKaraoke();
    echoSystem.haptic('selection');
    settingsStore.resetEq();
    settingsStore.clearSpatialEffectState();
    if (settingsStore.songEffectId !== 'off' || activeSongEffectId.value !== 'off') {
      await applySongEffect('off');
    }
    useUiStore().showToast('已恢复纯音原声');
  }

  const holdVinyl = createVinylTransport({
    sequence: () => trackSeq,
    ready: () => isDesktopRuntime() && !sessionSuspended && trackSeq !== idleSeq && !atQueueEnd
      && karaoke.value.status !== 'active',
    playing: () => isPlaying.value,
    toggle: togglePlay,
    seek,
  });

  function getInterpolatedTimeMs(): number {
    if (!isPlaying.value || isBuffering.value) return currentTimeMs.value;
    if (lastSampleAt.value <= 0) return currentTimeMs.value;
    const elapsed = Math.max(0, Math.min(450, monotonicNow() - lastSampleAt.value));
    return currentTimeMs.value + elapsed * (playbackSpeed.value || 1);
  }

  return {
    holdVinyl,
    queue,
    currentIndex,
    currentSong,
    upcomingNextSong,
    manualNeighbors,
    playMode,
    shufflePlaybackOrder,
    queueOrder,
    pinnedQueueIndices,
    stopAfterCurrent,
    canUndoQueueEdit,
    undoQueueEdit,
    reorderPlaybackItem,
    clearUpcoming,
    fmMode,
    fmPoolId,
    fmStation,
    lastFmSong,
    activeFmMode,
    activeFmPoolId,
    activeFmStationId,
    fmSummaryLabel,
    isPlaying,
    isBuffering,
    isResolving,
    isResolvingSlow,
    isBufferingSlow,
    playbackStalledReason,
    currentTimeMs,
    durationMs,
    audioEnergy,
    audioSpectrum,
    playbackSpeed,
    sourceTag,
    availableQualities,
    activeStreamQuality,
    preferredQuality,
    neteaseReporting: neteaseReporter.enabled,
    neteaseReportingSaving: neteaseReporter.saving,
    toggleNeteaseReporting: neteaseReporter.toggle,
    qualityCapReason,
    selectQualityForCurrentTrack,
    activeSongEffectId,
    activeSongEffectLabel,
    karaoke,
    ktvLyrics,
    enterKtvStage,
    prepareNextKaraoke,
    setKaraokeMix,
    holdKaraokeOriginal,
    exitKaraoke,
    songEffectSwitching,
    songEffectSlow,
    songEffectFallbackForCurrent,
    palette,
    paletteCoverUrl,
    climaxRange,
    lyrics,
    lyricsLoading,
    recentPlays,
    localFavorites,
    localFavoriteKeys,
    favoriteHashes,
    cloudFavoriteSongs,
    isSongFavorite,
    isFavoriteBusy,
    isCurrentFavorite,
    sleepTimerMode,
    sleepRemainingSec,
    sleepTimerBadge,
    sleepGuardActive,
    loudnessTelemetry,
    activeAudioSpec,
    hydrate,
    suspendPlatformSession,
    resumePlatformSession,
    warmRestoredNeteaseTrack,
    playSong,
    playQueue,
    playQueueIndex,
    applyHandoffState,
    neteaseRadio,
    radioLoading,
    startNeteaseRadio,
    playPersonalFm,
    setPersonalFmPreferences,
    dislikeCurrentFmTrack,
    togglePlay,
    next,
    previous,
    seek,
    jumpToClimax,
    phraseLoop, startPhraseLoop, stopPhraseLoop, songOffset, songOffsetKey,
    setPlaybackSpeed,
    cyclePlayMode,
    addToQueueNext,
    appendToQueue,
    moveQueueItemNext,
    reorderQueueItem,
    clearQueue,
    removeFromQueue,
    applyUnblockCandidate,
    syncFavoritesFromPlaylist,
    ensureFavoriteListReady,
    toggleFavorite,
    setSleepTimer,
    clearSleepTimer,
    clearRecentPlays,
    applySongEffect,
    cancelSongEffectSwitch,
    retryCurrentPlayback,
    recoverOnNetworkRestored,
    resetAllAudioEffects,
    syncNativeContextAndCatalog,
    syncCarBrowseCollections,
    reconcileNativeStateFromService,
    getInterpolatedTimeMs,
  };
});
