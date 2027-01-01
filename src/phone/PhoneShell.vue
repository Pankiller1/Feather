<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import { usePhoneReplay } from '@/stores/phoneReplay';
import { Icon } from '@iconify/vue';
import home from '@iconify/icons-tabler/home-2';
import user from '@iconify/icons-tabler/user';
import PhoneHome from './PhoneHome.vue';
import PhoneMine from './PhoneMine.vue';
import PhoneDetail from './PhoneDetail.vue';
import PhoneCollections from './PhoneCollections.vue';
import { useDiscoveryStore } from './discovery';
import mic from '@iconify/icons-tabler/microphone-2';
import left from '@iconify/icons-tabler/chevron-left';
import play from '@iconify/icons-tabler/player-play-filled';
import pause from '@iconify/icons-tabler/player-pause-filled';
import next from '@iconify/icons-tabler/player-track-next-filled';
import dismiss from '@iconify/icons-tabler/x';
import PureToneMark from '@/components/PureToneMark.vue';
import { useContinuousKaraoke } from './useContinuousKaraoke';
import { dismissPlayer, moveCover } from './playerMotion';
import { usePlayerStore } from '@/stores/player';
import { useAccountsStore } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary, Song } from '@/types/music';
import PhoneSongs from './PhoneSongs.vue';
import PhoneSearch from './PhoneSearch.vue';
import PhonePlayer from './PhonePlayer.vue';
import PhoneKaraoke from './PhoneKaraoke.vue';
import PhoneSettings from './PhoneSettings.vue';
import PhoneSongInfo from './PhoneSongInfo.vue';
import albumIcon from '@iconify/icons-tabler/disc';
import right from '@iconify/icons-tabler/chevron-right';

const props = defineProps<{ version: string; statsReady: boolean }>();
const accounts = useAccountsStore();
const lists = usePlaylistsStore();
const player = usePlayerStore();
const ui = useUiStore();
const settings = useSettingsStore();
const current = computed(() => player.currentSong);
const discovery = useDiscoveryStore();
const { featured } = discovery;
const tab = ref<'home' | 'mine'>('home');
const page = ref<'search' | 'featured'>();
const active = shallowRef<PlaylistSummary | 'daily'>();
const preferences = ref<InstanceType<typeof PhoneSettings>>();
const library = ref<InstanceType<typeof PhoneMine>>();
const shell = ref<HTMLElement>();
const compact = ref(false);
const motion = ref(localStorage.getItem('feather.phone.motion') !== 'off');
watch(motion, enabled => localStorage.setItem('feather.phone.motion', enabled ? 'on' : 'off'));
const panel = ref<'queue' | 'order' | 'account' | 'settings' | 'karaoke' | 'more' | 'artist' | 'album'>();
const info = ref<InstanceType<typeof PhoneSongInfo>>();
const detail = ref<InstanceType<typeof PhoneDetail>>();
const darkBar = computed(() => {
  if (panel.value === 'artist' || panel.value === 'album') return !!info.value?.palette?.dark;
  if (panel.value === 'settings') return false;
  return ui.nowPlayingOpen || !!(active.value && detail.value?.palette?.dark);
});
watch([darkBar, () => settings.isDark], ([dark]) => settings.applyThemeClass(dark), { immediate: true, flush: 'post' });
const mix = reactive(useContinuousKaraoke(player));
const miniCover = ref<HTMLElement>();
function enterPlayer(el: Element) {
  moveCover(el.querySelector('[data-player-cover]'), miniCover.value?.getBoundingClientRect());
}
function leavePlayer(el: Element, done: () => void) {
  dismissPlayer(el, miniCover.value, done);
}

const uid = computed(() => accounts.isLoggedIn ? accounts.activeAccount?.userid || '' : '');
const replay = usePhoneReplay();
watch(() => props.statsReady && uid.value, user => {
  if (user) void replay.start();
  else replay.stop();
}, { immediate: true });
function resumeSync() {
  if (!document.hidden) void replay.sync();
}
document.addEventListener('visibilitychange', resumeSync);
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', resumeSync);
  replay.stop();
});
watch(uid, id => {
  active.value = undefined;
  page.value = undefined;
  discovery.start(id);
  if (id) void lists.fetchPlaylists(true);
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
watch(current, song => {
  if (!song) {
    if (panel.value !== 'account' && panel.value !== 'settings') panel.value = undefined;
    ui.nowPlayingOpen = false;
  }
});


function selectQueue(_: Song, i: number) {
  void player.playQueueIndex(i, { manualCrossfade: !mix.enabled });
  panel.value = undefined;
}
function back() {
  if (ui.addToPlaylistSongs || ui.loginModalOpen || accounts.pendingChallenge) return false;
  if (panel.value === 'order') panel.value = 'queue';
  else if (panel.value === 'artist' && info.value?.back()) return true;
  else if (panel.value === 'settings' && preferences.value?.back()) return true;
  else if (panel.value) panel.value = undefined;
  else if (ui.nowPlayingOpen) {
    if (ui.nowPlayingMode === 'lyrics') ui.nowPlayingMode = 'cover';
    else ui.nowPlayingOpen = false;
  } else if (active.value) active.value = undefined;
  else if (page.value) page.value = undefined;
  else if (tab.value === 'mine') {
    if (!library.value?.back()) tab.value = 'home';
  } else return false;
  return true;
}
defineExpose({ back });
</script>

<template>
  <main ref="shell" class="phone" :style="{ '--foot': active && detail?.palette?.style['--bg-canvas'] || undefined }" :class="{ populated: current, reduce: !motion }" @scroll.capture="scroll">
    <div class="base" :inert="!!(active || page || panel || ui.nowPlayingOpen)">
      <PhoneHome v-show="tab === 'home'" @search="page = 'search'" @mine="navigate('mine')"
        @featured="page = 'featured'" @daily="source => open('daily',source)" @open="open" />
      <PhoneMine v-show="tab === 'mine'" ref="library" :key="uid" @account="panel = 'account'"
        @open="open" @settings="panel = 'settings'" />
    </div>
    <Transition name="push">
      <section v-if="page" class="phone-page subpage" :inert="!!(active || panel || ui.nowPlayingOpen)">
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
    <div class="dock" :class="{ compact }" :inert="!!(ui.nowPlayingOpen || panel)">
      <div v-if="current" class="mini">
        <button class="mini-song" @click="ui.openNowPlaying()">
          <span ref="miniCover" class="mini-cover">
            <img v-if="current.coverUrl" :src="current.coverUrl" alt="" /><PureToneMark v-else :size="44" />
          </span>
          <span class="name"><b>{{ current.title }}</b><small>{{ current.artist }}</small></span>
        </button>
        <button class="mini-play" :aria-label="player.isPlaying ? '暂停' : '播放'" @click="player.togglePlay()"><Icon :icon="player.isPlaying ? pause : play" /></button>
        <button class="extra" aria-label="下一首" @click="player.next()"><Icon :icon="next" /></button>
        <button class="mini-mic" aria-label="K 歌" :aria-pressed="mix.enabled" @click="panel = 'karaoke'"><Icon :icon="mic" /></button>
      </div>
      <nav aria-label="主导航" :class="{ 'mine-active':tab === 'mine' }">
        <button aria-label="首页" :aria-pressed="tab === 'home'" @click="navigate('home')"><Icon :icon="home" /><span>首页</span></button>
        <button aria-label="我的" :aria-pressed="tab === 'mine'" @click="navigate('mine')"><Icon :icon="user" /><span>我的</span></button>
      </nav>
    </div>
    <Transition name="present" @enter="enterPlayer" @leave="leavePlayer">
      <PhonePlayer v-if="current && ui.nowPlayingOpen" :singing="mix.enabled" :motion="motion" :covered="!!panel" @more="panel = 'more'"
        :mini-cover="miniCover" @sing="panel = 'karaoke'" @queue="panel = 'queue'" @settings="panel = 'settings'" />
    </Transition>
    <Transition name="panel">
      <PhoneSettings :version="version" ref="preferences" v-model:motion="motion" v-if="panel === 'settings'" @close="panel = undefined" />
      <PhoneSongInfo v-else-if="current && (panel === 'artist' || panel === 'album')" ref="info"
        :kind="panel" :song="current" @close="panel = undefined" />
      <div v-else-if="panel" class="shade" @click.self="panel = undefined">
        <section class="drawer" role="dialog" aria-modal="true">
          <header>
            <h2>{{ panel === 'more' ? '歌曲信息' : panel === 'account' ? '酷狗音乐' : panel === 'order' ? '点歌' : panel === 'karaoke' ? 'K 歌' : '播放队列' }}</h2>
            <button v-if="panel === 'queue'" class="order" @click="panel = 'order'">点歌</button>
            <button aria-label="关闭" @click="panel = undefined"><Icon :icon="dismiss" /></button>
          </header>
          <PhoneKaraoke v-if="panel === 'karaoke'" :mix="mix" />
          <div v-else-if="panel === 'more'" class="song-links">
            <button @click="panel = 'artist'">
              <Icon :icon="user" />
              <span class="name"><b>查看歌手</b><small>{{ current?.artist }}</small></span><Icon :icon="right" />
            </button>
            <button @click="panel = 'album'">
              <Icon :icon="albumIcon" />
              <span class="name"><b>查看专辑</b><small>{{ current?.album }}</small></span><Icon :icon="right" />
            </button>
          </div>
          <div v-else-if="panel === 'account'" class="profile">
            <b>{{ accounts.activeAccount?.nickname }}</b>
            <button @click="panel = undefined; ui.loginModalOpen = true">登录其他账号</button>
            <button v-if="accounts.activeAccount" @click="accounts.removeAccount(accounts.activeAccount.userid); panel = undefined">退出当前账号</button>
          </div>
          <PhoneSearch v-else-if="panel === 'order'" picker @close="panel = 'queue'" />
          <PhoneSongs v-else :songs="player.queue" queue @select="selectQueue" />
        </section>
      </div>
    </Transition>
  </main>
</template>

<style scoped>
.phone { position:absolute; inset:0; background:var(--bg-canvas); color:var(--text-primary); overflow:hidden; touch-action:manipulation; }
.phone :deep(button) { cursor:pointer; -webkit-tap-highlight-color:transparent; }
.phone :deep(button:active:not([data-player-cover])) { opacity:.68; }
.expand-enter-active { transition:opacity .32s ease-out; }
.expand-leave-active { transition:opacity .28s ease-in; }
.expand-enter-from,.expand-leave-to { opacity:0; }
.present-enter-active { transition:opacity .26s ease-out; }
.present-enter-from { opacity:0; }

.phone { --edge:clamp(16px,5vw,26px); --dock-height:96px; --spring:cubic-bezier(.2,.82,.25,1); }
.phone.populated { --dock-height:166px; }
.base,.subpage { position:absolute; inset:0; }
.phone :deep(.phone-page) { margin:auto; height:100%; overflow:auto; overflow-x:hidden; overscroll-behavior:contain; max-width:680px; padding:calc(var(--safe-top) + var(--page-start,10px)) var(--edge) calc(var(--dock-height) + var(--safe-bottom)); }
.phone :deep(.section-title) { display:flex; align-items:center; gap:3px; font-size:21px; font-weight:680; letter-spacing:-.5px; min-height:44px; margin:17px 0 4px; }
.phone :deep(button.section-title) { width:100%; }
.phone :deep(.section-title > svg) { color:var(--text-secondary); font-size:18px; }
.phone :deep(.phone-note) { display:block; text-align:center; font-size:14px; width:100%; padding:20px 0; color:var(--text-secondary); }
.phone :deep(.phone-page *::-webkit-scrollbar),.phone :deep(.phone-page::-webkit-scrollbar) { display:none; }
.subpage { background:var(--bg-canvas); box-shadow:0 0 0 100vw var(--bg-canvas); }
.phone::after,.base::before { content:''; position:absolute; inset:auto 0 0; height:calc(var(--safe-bottom) + 28px); background:linear-gradient(to top,var(--foot,var(--bg-canvas)) var(--safe-bottom),transparent); pointer-events:none; z-index:1; }
.base::before { inset:0 0 auto; height:var(--safe-top); background:var(--bg-canvas); }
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
.drawer .order { margin-left:auto; color:var(--accent); font-size:15px; width:60px; }
.panel-enter-active,.panel-leave-active { transition:opacity .2s ease; }
.panel-enter-active .drawer,.panel-leave-active .drawer { transition:transform .24s cubic-bezier(.2,.85,.3,1); }
.panel-enter-from,.panel-leave-to { opacity:0; }
.panel-enter-from .drawer,.panel-leave-to .drawer { transform:translateY(22%); }
.name { min-width:0; flex:1; }
.name b,.name small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.name b { font-weight:570; font-size:16px; }
.name small { font-size:13px; margin-top:4px; color:var(--text-secondary); }

.dock { position:absolute; left:50%; transform:translateX(-50%); bottom:calc(var(--safe-bottom) + 11px); width:calc(100% - 28px); max-width:520px; height:0; z-index:2; transition:opacity .2s; }
.phone:has(.phone-page input:focus) .dock { opacity:0; visibility:hidden; }
.dock { --side:56px; --gap:8px; --space:calc(var(--side) + var(--gap)); }
.mini,nav::before { position:absolute; border:1px solid var(--hairline); background:var(--bg-card); background:color-mix(in srgb, var(--bg-canvas) 95%, transparent); box-shadow:var(--pill-shadow),0 2px 12px #1412230a; border-radius:36px; }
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
.shade { position:absolute; inset:0; background:#08061873; display:flex; align-items:flex-end; justify-content:center; z-index:6; }
.drawer { background:var(--bg-canvas); padding:6px 20px calc(var(--safe-bottom) + 20px); width:100%; max-width:580px; border-radius:25px 25px 0 0; max-height:90%; overscroll-behavior:contain; overflow-y:auto; }
.drawer header { margin-bottom:10px; }
.song-links { background:var(--bg-subtle); border-radius:18px; padding-inline:16px; }
.song-links button { display:flex; align-items:center; width:100%; height:72px; gap:14px; text-align:left; }
.song-links button + button { border-top:1px solid var(--hairline); }
.song-links svg { font-size:23px; color:var(--ink); }
.song-links svg:last-child { font-size:17px; color:var(--text-tertiary); }
.profile { display:grid; gap:18px; padding-bottom:14px; }
.profile button { height:43px; border-radius:14px; background:var(--bg-subtle); }
@media (orientation:landscape) {
  .shade { justify-content:flex-end; }
  .drawer { width:min(70vw,530px); border-radius:22px 0 0 22px; height:100%; max-height:100%; padding-right:calc(18px + var(--safe-right)); padding-top:var(--safe-top); }
}
.phone.reduce :deep(*) { animation:none !important; transition:none !important; }
@media (prefers-reduced-motion:reduce) {
  .phone :deep(*) { animation:none !important; transition:none !important; }
}
</style>
