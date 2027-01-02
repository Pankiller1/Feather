<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, provide, reactive, ref, shallowRef, watch } from 'vue';
import { warmHomeFavorites } from '@/services/playback/homeFavorites';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { useStatsStore } from '@/stores/stats';
import { isAndroidRuntime } from '@/platform/runtime';
import { echoLocale } from '@/desktop/echo/presentation';
import { usePhoneEchoArchive } from '@/desktop/echo/archive';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { usePhoneReplay } from '@/stores/phoneReplay';
import { Icon } from '@iconify/vue';
import { home, homeSelected, user, userSelected } from './symbols';
import PhoneOutput from './PhoneOutput.vue';
import PhoneHome from './PhoneHome.vue';
import PhoneMine from './PhoneMine.vue';
import PhoneDetail from './PhoneDetail.vue';
import PhoneCollections from './PhoneCollections.vue';
import { useDiscoveryStore } from './discovery';
import mic from '@iconify/icons-tabler/microphone-2';
import left from '@iconify/icons-tabler/chevron-left';
import refresh from '@iconify/icons-tabler/refresh';
import { computeLiquidGlassVars } from '@/utils/liquidGlassTheme';
import { echoSystem } from '@/native/echoSystem';
import { playerGesture } from './playerGesture';
import { usePlaybackStatus } from './usePlaybackStatus';
import play from '@iconify/icons-tabler/player-play-filled';
import pause from '@iconify/icons-tabler/player-pause-filled';
import next from '@iconify/icons-tabler/player-track-next-filled';
import PhoneSheet from './PhoneSheet.vue';
import PureToneMark from '@/components/PureToneMark.vue';
import { useContinuousKaraoke } from './useContinuousKaraoke';
import { dismissPlayer, moveCover, startPlayerPull } from './playerMotion';
import { usePlayerStore } from '@/stores/player';
import { useAccountsStore } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import type { ArtistSummary, PlaylistSummary } from '@/types/music';
import PhoneQueue from './PhoneQueue.vue';
import PhoneSearch from './PhoneSearch.vue';
import PhonePlayer from './PhonePlayer.vue';
import moon from '@iconify/icons-tabler/moon';
import timing from '@iconify/icons-tabler/clock-edit';
import PhonePlaybackTools from './PhonePlaybackTools.vue';
import { offsetLabel } from '@/utils/phraseLoop';
import PhoneQuality from './PhoneQuality.vue';
import PhoneKaraoke from './PhoneKaraoke.vue';
import { activeChoice, phoneMotion } from './choice';
import PhoneSettings from './PhoneSettings.vue';
import PhoneSongInfo from './PhoneSongInfo.vue';
import { openSongPage, type SongPage } from './songActions';
import SongPicture from './SongPicture.vue';
import { artistArtwork, albumArtwork, songArtwork, type SongArtwork } from './songArtwork';
import right from '@iconify/icons-tabler/chevron-right';

const props = defineProps<{ version: string; statsReady: boolean }>();
const accounts = useAccountsStore();
const lists = usePlaylistsStore();
const player = usePlayerStore();
const { message, retry, play: playOrRetry, label: playLabel } = usePlaybackStatus();
const ui = useUiStore();
const settings = useSettingsStore();
const current = computed(() => player.currentSong);
const discovery = useDiscoveryStore();
const { featured } = discovery;
const tab = ref<'home' | 'mine'>('home');
const page = ref<'search' | 'featured' | 'echo'>();
const PhoneEchoCards = defineAsyncComponent(() => import('./PhoneEchoCards.vue'));
const echoCards = ref<InstanceType<typeof PhoneEchoCards>>();
const active = shallowRef<PlaylistSummary | 'daily'>();
const preferences = ref<InstanceType<typeof PhoneSettings>>();
const library = ref<InstanceType<typeof PhoneMine>>();
const shell = ref<HTMLElement>();
const compact = ref(false);
const motion = ref(localStorage.getItem('feather.phone.motion') !== 'off');
const dismissChoice = shallowRef<() => void>();
provide(activeChoice, dismissChoice);
provide(phoneMotion, motion);
provide(echoLocale, 'zh-CN');
watch(motion, enabled => localStorage.setItem('feather.phone.motion', enabled ? 'on' : 'off'));
const panel = ref<'queue' | 'output' | 'quality' | 'order' | 'settings' | 'karaoke' | 'timer' | 'offset' | 'more' | 'artist' | 'album'>();
const liveLyrics = computed(() => (panel.value === 'karaoke' || panel.value === 'offset') && ui.nowPlayingOpen &&
  ui.nowPlayingMode === 'lyrics' && !ui.addToPlaylistSongs && !ui.loginModalOpen);
const mixHeight = ref(0);
const drawerTitles = {
  output:'音频输出', quality:'音质与听感', timer:'定时停止', offset:'本曲歌词时间', order:'点歌', karaoke:'K 歌', queue:'播放队列',
};
const drawer = computed(() => {
  const key = panel.value;
  return key && key in drawerTitles ? key as keyof typeof drawerTitles : undefined;
});
const info = ref<InstanceType<typeof PhoneSongInfo>>();
const artwork = shallowRef<SongArtwork>();
// Keep each artist/album mounted while browsing deeper, including above the song picker.
type InfoPage = { key:number; kind:SongPage; artwork:SongArtwork };
const pages = shallowRef<InfoPage[]>([]);
const profiles = new Map<number, InstanceType<typeof PhoneSongInfo>>();
function profileRef(key:number, el:unknown) {
  if (el) profiles.set(key, el as InstanceType<typeof PhoneSongInfo>);
  else profiles.delete(key);
}
const topPage = computed(() => pages.value.at(-1));
let pageKey = 0;
function pushInfo(kind:SongPage, data:SongArtwork) {
  pages.value = [...pages.value, { kind, artwork:data, key:++pageKey }];
}
function popInfo(key:number) {
  if (topPage.value?.key === key) pages.value = pages.value.slice(0,-1);
}
provide(openSongPage, (song, kind) => {
  if (panel.value) pushInfo(kind, songArtwork(song));
  else {
    artwork.value = songArtwork(song);
    panel.value = kind;
  }
});
function openArtist(row: ArtistSummary) {
  artwork.value = artistArtwork(row);
  panel.value = 'artist';
}
function openSavedAlbum(row: PlaylistSummary) {
  if (!row.collectedAlbumId) return;
  artwork.value = albumArtwork({ id:row.collectedAlbumId, name:row.name, artist:row.creator || '', coverUrl:row.coverUrl });
  panel.value = 'album';
}
watch(panel, () => { pages.value = []; });
const menuAnchor = shallowRef<HTMLElement>();
const menu = ref<HTMLElement>();
function openSongInfo(button: HTMLElement) {
  menuAnchor.value = button;
  if (!current.value) return;
  artwork.value = songArtwork(current.value);
  panel.value = 'more';
}
function placeMenu() {
  const anchor = menuAnchor.value?.getBoundingClientRect();
  const box = menu.value;
  if (!anchor || !box) return;
  const root = box.parentElement!;
  const safe = getComputedStyle(root);
  const top = parseFloat(safe.paddingTop) + 8;
  const bottom = root.clientHeight - parseFloat(safe.paddingBottom) - 8;
  const left = Math.max(12, Math.min(root.clientWidth - box.offsetWidth - 12, anchor.right - box.offsetWidth));
  const above = anchor.bottom + 6 + box.offsetHeight > bottom && anchor.top - box.offsetHeight - 6 >= top;
  const y = above ? anchor.top - box.offsetHeight - 6 : Math.min(anchor.bottom + 6, bottom - box.offsetHeight);
  box.style.left = left + 'px';
  box.style.top = Math.max(top, y) + 'px';
  box.style.transformOrigin = (anchor.left + anchor.width / 2 - left) + 'px ' + (above ? 'bottom' : 'top');
}
watch(menu, (box, _, cleanup) => {
  if (!box) return;
  placeMenu();
  const observer = new ResizeObserver(placeMenu);
  observer.observe(box.parentElement!);
  observer.observe(box);
  cleanup(() => observer.disconnect());
  // Focus the dialog itself so touch activation never preselects the artist row.
  box.focus({ preventScroll:true });
}, { flush:'post' });
const lead = computed(() => artwork.value?.artists[0]);
const detail = ref<InstanceType<typeof PhoneDetail>>();
const fullPlayer = ref<InstanceType<typeof PhonePlayer>>();
const darkBar = computed(() => {
  if (topPage.value) return true;
  if (panel.value === 'artist' || panel.value === 'album') return !info.value?.picking || !!info.value?.palette?.dark;
  if (panel.value === 'settings') return false;
  if (ui.nowPlayingOpen && fullPlayer.value?.ipod) return settings.isDark;
  return !!echoCards.value?.reading || ui.nowPlayingOpen || !!(active.value && detail.value?.palette?.dark);
});
watch([darkBar, () => settings.isDark], ([dark]) => settings.applyThemeClass(dark), { immediate: true, flush: 'post' });
const mix = reactive(useContinuousKaraoke(player));
const miniCover = ref<HTMLElement>();
const miniProgress = computed(() => Math.min(1, Math.max(0, player.currentTimeMs / (player.durationMs || Infinity))));
const miniature = ref<HTMLElement>();
const glass = computed(() => computeLiquidGlassVars(
  settings.liquidGlassPreset === 'frosted' ? 'frosted' : 'liquid', settings.isDark,
));
let swipe: ReturnType<typeof playerGesture> | undefined;
let pointer: number | undefined;
let hold: ReturnType<typeof setTimeout> | undefined;
let blockTap = false;
function resetMini() {
  clearTimeout(hold);
  swipe = undefined;
  pointer = undefined;
  miniature.value?.classList.remove('tracking');
  miniature.value?.style.removeProperty('--dx');
  miniature.value?.style.removeProperty('--dy');
}
function pressMini(e: PointerEvent) {
  if (pointer !== undefined || !e.isPrimary || e.button !== 0) return;
  const target = e.target as Element;
  const owner = target.closest('button') || miniature.value;
  if (!owner) return;
  blockTap = false;
  owner.setPointerCapture(e.pointerId);
  pointer = e.pointerId;
  swipe = playerGesture(e, true, 0);
  if (target.closest('.mini-cover')) {
    hold = setTimeout(() => {
      blockTap = true;
      resetMini();
      echoSystem.haptic('medium');
      panel.value = 'queue';
    }, 420);
  }
}
function moveMini(e: PointerEvent) {
  if (!swipe || pointer !== e.pointerId) return;
  const delta = swipe.update(e);
  if (!delta) return;
  clearTimeout(hold);
  blockTap = true;
  if (!motion.value) return;
  miniature.value?.classList.add('tracking');
  const shift = delta.axis === 'x' ? Math.tanh(delta.distance / 115) * 44 : Math.max(-25, Math.min(0, delta.distance * .18));
  miniature.value?.style.setProperty(delta.axis === 'x' ? '--dx' : '--dy', shift + 'px');
}
function finishMini(e: PointerEvent) {
  if (!swipe || pointer !== e.pointerId) return;
  moveMini(e);
  const action = swipe.miniAction();
  resetMini();
  if (action === 'next') void player.next();
  if (action === 'previous') void player.previous(true);
  if (action === 'expand') ui.openNowPlaying();
}
// On Android the synthetic click after a long press can land on the newly
// opened queue. Intercept it above both the dock and the drawer.
function guardMini(e: MouseEvent) {
  if (blockTap && e.detail) { e.preventDefault(); e.stopPropagation(); }
  blockTap = false;
}
watch([current, panel, () => ui.nowPlayingOpen], resetMini);
// WebView can keep :focus-visible after a tap. Include menus teleported to body.
function usePointerFocus() {
  document.documentElement.classList.remove('phone-keyboard');
}
function useKeyboardFocus() {
  document.documentElement.classList.add('phone-keyboard');
}
document.addEventListener('pointerdown', usePointerFocus, true);
document.addEventListener('keydown', useKeyboardFocus, true);
window.addEventListener('blur', resetMini);
onBeforeUnmount(() => {
  resetMini();
  document.removeEventListener('pointerdown', usePointerFocus, true);
  document.removeEventListener('keydown', useKeyboardFocus, true);
  usePointerFocus();
  window.removeEventListener('blur', resetMini);
});
function enterPlayer(el: Element) {
  const sheet = el.querySelector<HTMLElement>('[data-player-sheet]');
  if (sheet) startPlayerPull(sheet, miniCover.value)?.open();
}
function leavePlayer(el: Element, done: () => void) {
  dismissPlayer(el, miniCover.value, done);
}

const uid = computed(() => accounts.isLoggedIn ? accounts.activeAccount?.userid || '' : '');
const replay = usePhoneReplay();
const archive = usePhoneEchoArchive();
const clock = useMonthlyReplayStore();
let rollover: ReturnType<typeof setTimeout>;
function refreshMonth() {
  clearTimeout(rollover);
  clock.refresh();
  const now = clock.now;
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  rollover = setTimeout(refreshMonth, midnight.getTime() - now.getTime());
}
refreshMonth();
watch(() => props.statsReady, ready => {
  if (ready) void archive.hydrate();
}, { immediate:true });
const stats = useStatsStore();
async function collectListening() {
  if (props.statsReady && isAndroidRuntime()) {
    await stats.collectAndroidListening().catch(() => { /* retry on next visible tick */ });
  }
}
const collectTimer = setInterval(() => {
  if (!document.hidden && player.isPlaying) void collectListening();
}, 15000);
watch(() => player.isPlaying, playing => { if (!playing) void collectListening(); });
watch(() => props.statsReady, ready => { if (ready) void collectListening(); }, { immediate: true });
watch(page, value => { if (value === 'echo') void collectListening(); });
watch(() => props.statsReady && uid.value, user => {
  if (user) void replay.start();
  else replay.stop();
}, { immediate: true });
function resumeSync() {
  if (document.hidden) return;
  refreshMonth();
  void collectListening().then(() => replay.sync());
}
document.addEventListener('visibilitychange', resumeSync);
onBeforeUnmount(() => {
  clearInterval(collectTimer);
  clearTimeout(rollover);
  document.removeEventListener('visibilitychange', resumeSync);
  replay.stop();
});
watch(uid, (id, _, cleanup) => {
  if (panel.value === 'artist' || panel.value === 'album' || panel.value === 'order') panel.value = undefined;
  active.value = undefined;
  page.value = undefined;
  discovery.start(id);
  if (!id) return;
  let activeAccount = true;
  cleanup(() => { activeAccount = false; });
  const initial = player.cloudFavoriteSongs;
  void lists.fetchPlaylists(true).then(rows =>
    warmHomeFavorites(rows, kugouApi, player, initial, () => activeAccount && uid.value === id));
}, { immediate: true });

let anchor: HTMLElement | null;
function open(list: PlaylistSummary | 'daily', source: HTMLElement | null) {
  anchor = source;
  active.value = list;
}
function moveList(el: Element, closing = false) {
  const rect = anchor?.isConnected && anchor.getBoundingClientRect();
  const cover = el.querySelector<HTMLElement>('[data-list-cover]');
  if (!rect || rect.left < 0 || rect.right > window.innerWidth || !cover || cover.getBoundingClientRect().bottom < 0) return;
  moveCover(cover, rect, closing);
}
function navigate(nextTab: 'home' | 'mine') {
  active.value = undefined;
  page.value = undefined;
  tab.value = nextTab;
}
// The dock belongs to the visible scroll position. Player state changes and
// idle time shouldn't move the play button out from under the user's finger.
function visiblePage() {
  const selector = active.value ? '.detail .phone-page' : page.value ? '.subpage'
    : tab.value === 'home' ? '.home' : '.mine';
  return shell.value?.querySelector<HTMLElement>(selector);
}
function updateDock(el = visiblePage()) {
  compact.value = (el?.scrollTop ?? 0) > 8;
}
function scroll(event: Event) {
  const el = event.target;
  if (!(el instanceof HTMLElement) || !el.classList.contains('phone-page')) return;
  if (el === visiblePage()) updateDock(el);
}
watch([tab, page, active], () => updateDock(), { flush: 'post' });
watch(current, (song, previous) => {
  if (song?.id !== previous?.id && (panel.value === 'more' || panel.value === 'offset')) panel.value = undefined;
  if (!song) {
    if (panel.value !== 'settings') panel.value = undefined;
    ui.nowPlayingOpen = false;
  }
});


const queuePanel = ref<InstanceType<typeof PhoneQueue>>();
function selectQueue(i: number) {
  void player.playQueueIndex(i, { manualCrossfade: !mix.enabled });
  panel.value = undefined;
}
function back() {
  if (accounts.pendingChallenge) { accounts.resolveVerification(false); return true; }
  if (ui.addToPlaylistSongs || ui.loginModalOpen) return false;
  if (dismissChoice.value) { dismissChoice.value(); return true; }
  if (topPage.value) {
    const key = topPage.value.key;
    if (!profiles.get(key)?.back()) popInfo(key);
    return true;
  }
  if (panel.value === 'queue' && queuePanel.value?.back()) return true;
  if (panel.value === 'order') panel.value = 'queue';
  else if (panel.value === 'artist' && info.value?.back()) return true;
  else if (panel.value === 'settings' && preferences.value?.back()) return true;
  else if (panel.value) panel.value = undefined;
  else if (ui.nowPlayingOpen) {
    if (fullPlayer.value?.ipod) fullPlayer.value.switchIpod(false);
    else if (ui.nowPlayingMode === 'lyrics') ui.nowPlayingMode = 'cover';
    else if (fullPlayer.value) fullPlayer.value.close();
    else ui.nowPlayingOpen = false;
  } else if (active.value) { if (!detail.value?.back()) active.value = undefined; }
  else if (page.value === 'echo' && echoCards.value?.back()) return true;
  else if (page.value) page.value = undefined;
  else if (tab.value === 'mine') {
    if (!library.value?.back()) tab.value = 'home';
  } else return false;
  return true;
}
defineExpose({ back });
</script>

<template>
  <main ref="shell" :inert="!!dismissChoice || !!ui.addToPlaylistSongs || ui.loginModalOpen || !!accounts.pendingChallenge" class="phone" :style="{ ...glass, '--foot': active && detail?.palette?.style['--bg-canvas'] || undefined }" :class="{ populated: current, reduce: !motion, frost: settings.liquidGlassPreset === 'frosted' }" @scroll.capture="scroll"
    @pointerdown.capture="blockTap = false" @click.capture="guardMini">
    <div class="base" :inert="!!(active || page || panel || ui.nowPlayingOpen)">
      <PhoneHome v-show="tab === 'home'" @search="page = 'search'"
        @featured="page = 'featured'" @daily="source => open('daily',source)" @open="open" />
      <PhoneMine @album="openSavedAlbum" v-show="tab === 'mine'" ref="library" :key="uid" :visible="tab === 'mine'" @artist="openArtist"
        @open="open" @echo="page = 'echo'" @settings="panel = 'settings'" />
    </div>
    <Transition name="push">
      <PhoneEchoCards v-if="page === 'echo'" ref="echoCards" :ready="statsReady && archive.ready" :motion="motion" :inert="!!(panel || ui.nowPlayingOpen)"
        @close="page = undefined" />
      <section v-else-if="page" class="phone-page subpage" :inert="!!(active || panel || ui.nowPlayingOpen)">
        <PhoneSearch v-if="page === 'search'" @close="page = undefined" @open="open" />
        <template v-else>
          <header>
            <button aria-label="返回" @click="page = undefined"><Icon :icon="left" /></button>
            <h2>精选歌单</h2>
          </header>
          <PhoneCollections layout="grid" :lists="featured.rows" @open="open" />
          <button v-if="featured.pending || featured.failed || featured.more" class="phone-note"
            :disabled="featured.pending" @click="featured.load(!!featured.rows.length && featured.more)">
            {{ featured.pending ? '加载中…' : featured.failed ? '加载失败，点击重试' : '加载更多' }}
          </button>
        </template>
      </section>
    </Transition>
    <Transition name="expand" @enter="el => moveList(el)" @leave="el => moveList(el,true)">
      <PhoneDetail ref="detail" v-if="active" :playlist="active" @close="active = undefined" :inert="!!(panel || ui.nowPlayingOpen)" />
    </Transition>
    <div class="dock" :class="{ compact, frosted: settings.liquidGlassPreset === 'frosted' }" :inert="!!(ui.nowPlayingOpen || panel || page === 'echo')">
      <div v-if="current" ref="miniature" class="mini" @pointerdown="pressMini" @pointermove="moveMini"
        @pointerup="finishMini" @pointercancel="resetMini" @lostpointercapture="e => { if (pointer === e.pointerId) resetMini(); }"
        @contextmenu.prevent>
        <span class="mini-meter" aria-hidden="true"><i :style="{ transform:'scaleX(' + miniProgress + ')' }" /></span>
        <button class="mini-song" @click="ui.openNowPlaying()">
          <span ref="miniCover" class="mini-cover">
            <img v-if="current.coverUrl" :src="current.coverUrl" alt="" draggable="false" /><PureToneMark v-else :size="44" />
          </span>
          <span class="name"><b>{{ current.title }}</b><small aria-live="polite"><span v-if="player.isPlaying && !message" class="pulse" aria-hidden="true"><i/><i/><i/><i/></span>{{ message || current.artist }}</small></span>
        </button>
        <button class="mini-play" :aria-label="playLabel" :disabled="player.isResolving" @click="playOrRetry"><Icon :icon="retry ? refresh : player.isPlaying ? pause : play" /></button>
        <button class="extra" aria-label="下一首" @click="player.next()"><Icon :icon="next" /></button>
        <button class="mini-mic" aria-label="K 歌" :aria-pressed="mix.enabled" @click="panel = 'karaoke'"><Icon :icon="mic" /></button>
      </div>
      <nav aria-label="主导航" :class="{ 'mine-active':tab === 'mine' }">
        <button aria-label="首页" :aria-pressed="tab === 'home'" @click="navigate('home')"><Icon :icon="tab === 'home' ? homeSelected : home" /><span>首页</span></button>
        <button aria-label="我的" :aria-pressed="tab === 'mine'" @click="navigate('mine')"><Icon :icon="tab === 'mine' ? userSelected : user" /><span>我的</span></button>
      </nav>
    </div>
    <Transition :css="false" @enter="enterPlayer" @leave="leavePlayer">
      <PhonePlayer ref="fullPlayer" v-if="current && ui.nowPlayingOpen" :singing="mix.enabled" :motion="motion" :covered="!!panel || !!ui.addToPlaylistSongs" @more="openSongInfo" @output="panel = 'output'"
        :live-lyrics="liveLyrics" :mix-height="mixHeight" :mini-cover="miniCover" @sing="panel = 'karaoke'" @queue="panel = 'queue'" @quality="panel = 'quality'" />
    </Transition>
    <Transition name="panel">
      <PhoneSettings :version="version" ref="preferences" v-model:motion="motion" v-if="panel === 'settings'" @close="panel = undefined" />
      <PhoneSongInfo v-else-if="artwork && (panel === 'artist' || panel === 'album')" ref="info"
        :kind="panel" :artwork="artwork" @follow="library?.follow($event)" @close="panel = undefined" :inert="!!topPage"
        @album="pushInfo('album', albumArtwork($event))" />
      <div v-else-if="panel === 'more' && artwork" class="menu-layer" @click.self="panel = undefined" @keydown.esc="panel = undefined">
        <div ref="menu" role="dialog" tabindex="-1" aria-label="歌曲信息与播放工具" class="song-links"
          :class="{ frosted:settings.liquidGlassPreset === 'frosted' }">
            <button @click="panel = 'artist'">
              <SongPicture class="portrait" :image="lead?.entry.avatar" :alternative="lead?.entry.alternative"
                :name="artwork.song.artist" @missing="lead?.lookup()" />
              <span class="name"><b>查看歌手</b><small>{{ artwork.song.artist }}</small></span><Icon :icon="right" />
            </button>
            <button @click="panel = 'album'">
              <SongPicture :image="artwork.album.image" :alternative="artwork.song.coverUrl" :name="artwork.album.name" />
              <span class="name"><b>查看专辑</b><small>{{ artwork.album.name }}</small></span><Icon :icon="right" />
            </button>
            <button class="tool" @click="panel = 'timer'">
              <Icon :icon="moon" />定时停止<small>{{ player.sleepTimerBadge || '未开启' }}</small><Icon :icon="right" />
            </button>
            <button class="tool" :disabled="!player.songOffsetKey" @click="ui.nowPlayingMode = 'lyrics'; panel = 'offset'">
              <Icon :icon="timing" />歌词时间<small>{{ offsetLabel(player.songOffset) }}</small><Icon :icon="right" />
            </button>
        </div>
      </div>
    </Transition>
    <Transition name="lg-modal" appear>
      <PhoneSheet v-if="drawer" :inert="!!topPage" :live-lyrics="liveLyrics" @height="mixHeight = $event" :title="drawerTitles[drawer]" :queue="drawer === 'queue'" :order="drawer === 'order'"
        class="shade" @close="panel = undefined">
        <template #action>
          <button v-if="panel === 'queue'" class="order" @click="panel = 'order'">点歌</button>
        </template>
        <PhoneOutput v-if="panel === 'output'" />
        <PhonePlaybackTools v-else-if="panel === 'timer' || panel === 'offset'" :tool="panel" @close="panel = undefined" />
        <PhoneQuality v-else-if="panel === 'quality'" @close="panel = undefined" />
        <PhoneKaraoke v-else-if="panel === 'karaoke'" :mix="mix" />
        <PhoneSearch v-else-if="panel === 'order'" picker @close="panel = 'queue'" />
        <PhoneQueue v-else ref="queuePanel" @select="selectQueue" />
      </PhoneSheet>
    </Transition>
    <TransitionGroup name="panel">
      <PhoneSongInfo v-for="entry in pages" :key="entry.key" :kind="entry.kind" :artwork="entry.artwork"
        :ref="el => profileRef(entry.key, el)"
        :inert="entry !== topPage" @follow="library?.follow($event)" @album="pushInfo('album', albumArtwork($event))"
        @close="popInfo(entry.key)" @playing="panel = undefined" />
    </TransitionGroup>
  </main>
</template>

<style scoped>
.phone { position:absolute; inset:0; background:var(--bg-canvas); color:var(--text-primary); overflow:hidden; touch-action:manipulation; }
.phone :deep(button) { cursor:pointer; -webkit-tap-highlight-color:transparent; }
.phone :deep(button:active:not([data-player-cover])) { opacity:.68; }
.expand-enter-active { transition:opacity .32s ease-out; }
.expand-leave-active { transition:opacity .28s ease-in; }
.expand-enter-from,.expand-leave-to { opacity:0; }

.phone { --edge:clamp(16px,5vw,26px); --dock-height:96px; --spring:cubic-bezier(.2,.82,.25,1); }
.phone.populated { --dock-height:166px; }
.base,.subpage { position:absolute; inset:0; }
.phone :deep(.phone-page) { margin:auto; height:100%; overflow:auto; overflow-x:hidden; overscroll-behavior:contain; max-width:680px; padding:calc(var(--safe-top) + var(--page-start,10px)) var(--edge) calc(var(--dock-height) + var(--safe-bottom)); }
.phone :deep(.section-title) { display:flex; align-items:center; gap:3px; font-size:21px; font-weight:680; letter-spacing:-.5px; min-height:44px; margin:17px 0 4px; }
.phone :deep(button.section-title) { width:100%; }
.phone :deep(.section-title > svg) { color:var(--text-secondary); font-size:18px; }
.phone :deep(.phone-note) { display:block; text-align:center; font-size:14px; width:100%; padding:20px 0; color:var(--text-secondary); }
.phone :deep(.phone-page *::-webkit-scrollbar),.phone :deep(.phone-page::-webkit-scrollbar) { display:none; }
.subpage { isolation:isolate; background:var(--bg-canvas); box-shadow:0 0 0 100vw var(--bg-canvas); }
.phone::after,.base::before { content:''; position:absolute; inset:auto 0 0; height:calc(var(--safe-bottom) + 28px); background:linear-gradient(to top,var(--foot,var(--bg-canvas)) var(--safe-bottom),transparent); pointer-events:none; z-index:1; }
.base::before { inset:0 0 auto; height:var(--safe-top); background:var(--bg-canvas); }
@supports (backdrop-filter:blur(1px)) {
  .base::before { background:transparent; backdrop-filter:blur(12px); }
}
.base { isolation:isolate; }
.phone { --ink:var(--accent); }
@supports (color:color-mix(in srgb,red,blue)) {
  .phone { --ink:color-mix(in srgb, var(--accent) 68%, var(--text-primary)); }
}
.subpage { --page-start:0px; }
.subpage::before { content:''; position:fixed; inset:0 0 auto; height:var(--safe-top); background:var(--bg-canvas); pointer-events:none; z-index:1; }
.subpage header { position:sticky; top:0; z-index:1; padding-block:7px; background:var(--bg-canvas); }
.subpage header { margin:0 0 10px -10px; justify-content:flex-start; gap:4px; }
.push-enter-active,.push-leave-active { transition:opacity .21s, transform .32s var(--spring); }
.push-enter-from,.push-leave-to { opacity:0; transform:translateX(36px); }
header,.mini,.mini-song,nav,nav button { display:flex; align-items:center; }
header { justify-content:space-between; min-height:44px; }
header button,.mini button:not(.mini-song) { width:44px; height:44px; display:grid; place-items:center; font-size:22px; flex:none; }

h2 { font-weight:680; font-size:20px; letter-spacing:-.6px; }
.mini-cover { display:block; width:44px; height:44px; flex:none; }
.mini-mic[aria-pressed=true] { background:var(--accent); color:var(--accent-fg); }
.order { color:var(--ink); font-size:15px; font-weight:600; min-width:44px; height:44px; }
.panel-enter-active,.panel-leave-active { transition:opacity .2s ease; }
.panel-enter-from,.panel-leave-to { opacity:0; }
.name { min-width:0; flex:1; }
.name b,.name small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.name b { font-weight:570; font-size:16px; }
.name small { font-size:13px; margin-top:4px; color:var(--text-secondary); }

.dock { position:absolute; left:50%; transform:translateX(-50%); bottom:calc(var(--safe-bottom) + 11px); width:calc(100% - 28px); max-width:520px; height:0; z-index:2; transition:opacity .2s; }
.phone:has(.phone-page input:focus,.detail header input:focus) .dock { opacity:0; visibility:hidden; }
.dock { --side:56px; --gap:8px; --space:calc(var(--side) + var(--gap)); }
.mini,nav::before { position:absolute; border:1px solid var(--hairline); background:var(--bg-card); background:color-mix(in srgb, var(--bg-canvas) 95%, transparent); box-shadow:var(--pill-shadow),0 2px 12px #1412230a; border-radius:36px; }
.mini,.mini button { touch-action:none; user-select:none; -webkit-touch-callout:none; }
.dock .mini,.dock nav::before {
  border-color:var(--glass-border); background:var(--lg-capsule-bg,var(--bg-card));
  box-shadow:var(--lg-specular),var(--lg-outer-ring),0 8px 30px #0c172221;
  backdrop-filter:blur(19px) saturate(175%);
}
.dock:not(.frosted) .mini,.dock:not(.frosted) nav::before {
  background:linear-gradient(118deg,#ffffff35,transparent 22%,transparent 76%,#ffffff21),var(--lg-refract-bg,var(--bg-card));
  box-shadow:var(--lg-refract-shadow),var(--lg-prism-rim),inset 0 0 10px #ffffff30;
}
.dock.frosted .mini,.dock.frosted nav::before {
  background:var(--glass-bg); border-color:var(--hairline); backdrop-filter:blur(27px) saturate(115%); box-shadow:var(--pill-shadow);
}
@supports not (backdrop-filter:blur(1px)) {
  .phone .dock .mini,.phone .dock nav::before { background:var(--bg-card); }
}
.mini-meter { position:absolute; inset:auto 31px 0; height:2px; background:rgba(var(--accent-rgb),.09); pointer-events:none; }
.mini-meter i { display:block; height:100%; background:var(--accent); transform-origin:left; transition:transform .22s linear,background .55s; }
.pulse { display:inline-flex; align-items:center; gap:2px; height:11px; margin-right:6px; vertical-align:-1px; }
.pulse i { background:var(--accent); border-radius:2px; height:100%; width:2px; animation:meter .52s ease-in-out infinite alternate; }
.pulse i:nth-child(2) { animation-delay:-.3s; height:75%; }
.pulse i:nth-child(3) { animation-delay:-.13s; }
.pulse i:nth-child(4) { animation-delay:-.44s; height:62%; }
@keyframes meter { from { transform:scaleY(.25); } to { transform:scaleY(1); } }
.mini .mini-song { transform:translate3d(var(--dx,0px),var(--dy,0px),0); transition:transform .25s var(--spring); }
.mini.tracking .mini-song { transition:none; }
.mini { bottom:0; inset-inline:0; padding:9px; transform:translateY(-67px); transition:transform .35s var(--spring),left .35s var(--spring),right .35s var(--spring),padding .3s; overflow:hidden; }
nav { position:absolute; bottom:0; left:50%; transform:translateX(-50%); justify-content:space-between; width:212px; height:var(--side); pointer-events:none; transition:width .35s var(--spring); }
nav::before,nav::after { content:''; inset:0; transition:opacity .18s; }
nav::after { position:absolute; z-index:-1; inset:5px auto 5px 5px; border-radius:28px; width:calc(50% - 5px); background:rgba(var(--accent-rgb),.15); transition:transform .34s var(--spring),opacity .18s; }
nav::before { z-index:-2; }
nav.mine-active::after { transform:translateX(100%); }
nav button { pointer-events:auto; position:relative; width:50%; justify-content:center; height:100%; border-radius:28px; font-size:21px; color:var(--text-secondary); transition:color .24s,width .35s var(--spring),background-color .21s; }
nav button[aria-pressed=true] { color:var(--ink); }
nav span { font-size:14px; font-weight:620; width:36px; white-space:nowrap; text-align:right; overflow:hidden; transition:opacity .2s,width .31s var(--spring); }
.compact nav { width:112px; }
.populated .compact nav { width:100%; }
.populated .compact nav::before,.populated .compact nav::after { opacity:0; }
.populated .compact nav button { width:var(--side); background:var(--bg-canvas); box-shadow:var(--pill-shadow),inset 0 0 0 1px var(--hairline); }
.populated .compact nav button[aria-pressed=true] { background:var(--accent); color:var(--accent-fg); }
.compact nav span { width:0; opacity:0; }
.compact .mini { inset-inline:var(--space); transform:none; padding:5px; }
.mini .extra,.mini .mini-mic { border-radius:50%; overflow:hidden; transition:width .32s var(--spring),opacity .18s; }
.compact .mini button.extra,.compact .mini button.mini-mic { width:0; opacity:0; visibility:hidden; }
.mini-song { min-width:0; flex:1; gap:11px; text-align:left; }
.compact .mini-song { gap:8px; }
@media (max-width:359px) {
  .dock { --side:48px; --gap:5px; }
  .compact .mini { bottom:-4px; }
}
.mini-song img { width:44px; height:44px; border-radius:14px; object-fit:cover; }
.mini-song b { font-size:14px; }
.mini-song small { margin-top:2px; font-size:12px; }
.mini-mic { color:var(--ink); background:rgba(var(--accent-rgb),.12); border-radius:15px; }
.shade { z-index:6; }
.menu-layer { position:absolute; inset:0; z-index:6; padding:var(--safe-top) 0 var(--safe-bottom); background:#0806151f; }
.song-links { outline:none; position:absolute; width:min(278px,calc(100% - 24px)); max-height:calc(100% - var(--safe-top) - var(--safe-bottom) - 16px);
  overflow:auto; padding:2px 14px; border-radius:23px; border:1px solid var(--glass-border); background:var(--bg-card);
  box-shadow:var(--lg-refract-shadow),var(--lg-prism-rim); transition:transform .23s var(--spring),opacity .16s; }
@supports (backdrop-filter:blur(1px)) {
  .song-links { background:linear-gradient(125deg,#ffffff28,transparent 48%,#ffffff14),var(--lg-capsule-bg); backdrop-filter:blur(22px) saturate(175%); }
  .song-links.frosted { background:var(--glass-bg); border-color:var(--hairline); backdrop-filter:blur(28px) saturate(115%); box-shadow:var(--pill-shadow); }
}
.panel-enter-from .song-links,.panel-leave-to .song-links { transform:scale(.74); opacity:0; }
.song-links button:focus-visible { outline:none; background:rgba(var(--accent-rgb),.14); border-radius:16px; }
.song-links button { display:flex; align-items:center; width:100%; height:72px; gap:14px; text-align:left; }
.song-links button + button { border-top:1px solid var(--hairline); }
.song-links .tool { height:55px; gap:8px; font-size:15px; font-weight:550; }
.tool svg:first-child { width:40px; font-size:21px; }
.tool small { margin-left:auto; color:var(--text-secondary); font-size:13px; font-weight:450; font-variant-numeric:tabular-nums; }
.song-links .picture { flex:none; width:48px; height:48px; font-size:19px; border-radius:10px; }
.song-links .portrait { border-radius:50%; }
.song-links svg:last-child { font-size:17px; color:var(--text-tertiary); }
.phone.reduce :deep(*) { animation:none !important; transition:none !important; }
@media (prefers-reduced-motion:reduce) {
  .phone :deep(*) { animation:none !important; transition:none !important; }
}
</style>
