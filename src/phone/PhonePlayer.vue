<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import list from '@iconify/icons-tabler/playlist';
import plus from '@iconify/icons-tabler/playlist-add';
import mic from '@iconify/icons-tabler/microphone-2';
import heart from '@iconify/icons-tabler/heart';
import filled from '@iconify/icons-tabler/heart-filled';
import play from '@iconify/icons-tabler/player-play-filled';
import pause from '@iconify/icons-tabler/player-pause-filled';
import prev from '@iconify/icons-tabler/player-track-prev-filled';
import next from '@iconify/icons-tabler/player-track-next-filled';
import repeat from '@iconify/icons-tabler/repeat';
import one from '@iconify/icons-tabler/repeat-once';
import shuffle from '@iconify/icons-tabler/arrows-shuffle';
import lyrics from '@iconify/icons-tabler/quote';
import album from '@iconify/icons-tabler/photo';
import dots from '@iconify/icons-tabler/dots';
import loud from '@iconify/icons-tabler/volume';
import low from '@iconify/icons-tabler/volume-2';
import silent from '@iconify/icons-tabler/volume-3';
import FluidCoverBackground from '@/components/FluidCoverBackground.vue';
import KrcLyricsView from '@/components/KrcLyricsView.vue';
import MarqueeText from '@/desktop/components/DesktopIpodMarquee.vue';
import mark from '../../design/feather-air/line/Feather.svg';
import redMark from '../../design/feather-air/line/Feather-white-red.svg';
import { useDecodedCover } from '@/composables/useDecodedCover';
import { echoPlayer } from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import { formatQualityShortName } from '@/services/playback/urlResolver';
import { useUiStore } from '@/stores/ui';
import { useSettingsStore } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import PhoneProgress from './PhoneProgress.vue';
import { moveCover, startPlayerPull } from './playerMotion';
import { playerGesture } from './playerGesture';
import { useLyricIdle } from './useLyricIdle';

const props = defineProps<{ singing: boolean; motion: boolean; covered: boolean; miniCover?: HTMLElement }>();
defineEmits<{ sing: []; queue: []; settings: []; more: [] }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const ui = useUiStore();
const song = computed(() => player.currentSong);
const words = computed(() => ui.nowPlayingMode === 'lyrics');
const idle = useLyricIdle(
  () => words.value && !!player.lyrics.lines.length && !player.lyricsLoading &&
    !props.covered && !ui.addToPlaylistSongs && !ui.loginModalOpen,
  () => song.value?.id,
);
const { hidden } = idle;
const hasRomanization = computed(() => player.lyrics.hasRomanization ?? player.lyrics.lines.some(line => !!line.romanization?.trim()));
const hasTranslation = computed(() => player.lyrics.hasTranslation);
const showLanguages = computed(() => words.value && (hasRomanization.value || hasTranslation.value));
const { displayedCoverUrl } = useDecodedCover(() => song.value?.coverUrl || '');
const art = ref<HTMLElement>();
const coverFailed = ref(false);
const mode = computed(() => player.playMode === 'shuffle' ? shuffle : player.playMode === 'repeat-one' ? one : repeat);
const badge = computed(() => {
  if (player.karaoke.status === 'active') return 'K 歌 · 双轨';
  if (player.karaoke.status === 'loading') return '正在准备伴奏';
  if (player.isResolving || player.isBuffering) return '加载中';
  return player.sourceTag || (player.activeStreamQuality ? formatQualityShortName(player.activeStreamQuality) : '');
});
watch(displayedCoverUrl, () => { coverFailed.value = false; });
watch(words, async () => {
  const before = art.value?.getBoundingClientRect();
  await nextTick();
  moveCover(art.value ?? null, before);
});
watch(() => player.isPlaying && (settings.keepScreenOnMode === 'both' ||
  (settings.keepScreenOnMode === 'lyrics' && words.value)), enabled => {
  void echoSystem.setKeepScreenOn(enabled);
}, { immediate: true });
onBeforeUnmount(() => { void echoSystem.setKeepScreenOn(false); });

const volume = ref(1);
let touched = false;
onMounted(() => {
  void echoPlayer.getState().then(state => {
    if (!touched && Number.isFinite(state.volume)) volume.value = state.volume;
  }).catch(() => {});
});
function setVolume(value: number) {
  touched = true;
  volume.value = value;
  void echoPlayer.setVolume(value);
}
function toggleLyrics() { ui.nowPlayingMode = words.value ? 'cover' : 'lyrics'; }
function toggleLanguage(key: 'showTranslation' | 'showRomanization') {
  settings[key] = !settings[key];
  echoSystem.haptic('selection');
}
function close() { ui.nowPlayingOpen = false; }

const sheet = ref<HTMLElement>();
let drag: ReturnType<typeof playerGesture> | undefined;
let pointer: number | undefined;
let suppressTap = false;
let pull: ReturnType<typeof startPlayerPull>;

function press(e: PointerEvent) {
  const target = e.target as HTMLElement;
  if (drag || !sheet.value || !e.isPrimary || e.button !== 0) return;
  // Keep native sliders, lyric seeking and action buttons independent.
  if (target.closest('.controls, .lyrics, .action')) return;
  const owner = target.closest('button') ?? target;
  owner.setPointerCapture(e.pointerId);
  pointer = e.pointerId;
  suppressTap = false;
  drag = playerGesture(e, owner === art.value && !words.value, sheet.value.offsetHeight);
}

function move(e: PointerEvent) {
  const surface = sheet.value;
  if (!drag || pointer !== e.pointerId || !surface) return;
  const delta = drag.update(e);
  if (!delta) return;
  if (!suppressTap) {
    suppressTap = true;
    // A second pull can catch a sheet that is still springing back.
    if (delta.axis === 'y') {
      pull = startPlayerPull(surface, props.miniCover);
    } else {
      art.value?.classList.add('swiping');
    }
  }
  if (delta.axis === 'x') {
    art.value?.style.setProperty('--x', delta.distance * .52 + 'px');
    return;
  }
  pull?.move(delta.distance);
}

function restore(e: PointerEvent) {
  if (pointer !== e.pointerId) return;
  pointer = undefined;
  drag = undefined;
  pull?.settle(false);
  pull = undefined;
  art.value?.classList.remove('swiping');
  art.value?.style.removeProperty('--x');
}

function release(e: PointerEvent) {
  if (pointer !== e.pointerId || !drag) return;
  move(e);
  const action = drag.action();
  if (action === 'close') {
    // The leave animation takes over this exact pose. Ignore the subsequent
    // lostpointercapture event so it cannot snap the surface back to zero.
    if (sheet.value) sheet.value.dataset.speed = String(drag.velocity);
    pointer = undefined;
    drag = undefined;
    close();
    return;
  }
  restore(e);
  if (action === 'next') void player.next();
  else if (action === 'previous') void player.previous(true);
}
function tap(e: MouseEvent, cover: boolean) {
  if (e.detail && suppressTap) return;
  if (cover) toggleLyrics();
  else close();
}
</script>

<template>
  <section v-if="song" class="player" :class="{ words, reading:hidden }" :inert="covered"
    @pointerdown.capture="idle.press($event.pointerId, !!($event.target as Element).closest('.lyrics'))"
    @pointerup.capture="idle.release($event.pointerId)" @pointercancel.capture="idle.release($event.pointerId)"
    @keydown.capture="idle.reveal" @wheel.passive="idle.reveal">
    <div ref="sheet" class="sheet" data-player-sheet @pointerdown="press" @pointermove="move"
      @pointerup="release" @pointercancel="restore" @lostpointercapture="restore">
      <FluidCoverBackground :palette="player.palette" :active="player.isPlaying && motion" />
      <div class="inside">
        <button class="handle" aria-label="收起播放器" @click="tap($event, false)"><i /></button>
        <div class="content">
          <button ref="art" data-player-cover class="art" :aria-label="words ? '显示封面' : '显示歌词'"
            @contextmenu.prevent @click="tap($event, true)">
            <span class="face" :class="{ paused: !player.isPlaying && !words }">
              <Transition name="change">
                <img :key="displayedCoverUrl" :src="!coverFailed && displayedCoverUrl || (settings.appIcon === 'white-red' ? redMark : mark)"
                  alt="" draggable="false" @error="coverFailed = true" />
              </Transition>
            </span>
          </button>
          <div class="meta">
            <button :key="song.id" class="title" @click="tap($event, true)">
              <strong><MarqueeText :text="song.title" /></strong>
              <small><MarqueeText :text="song.artist" /></small>
            </button>
            <button class="action" aria-label="喜欢" :aria-pressed="player.isCurrentFavorite" @click="player.toggleFavorite(song)">
              <Icon :icon="player.isCurrentFavorite ? filled : heart" />
            </button>
            <button class="action" aria-label="更多歌曲信息" aria-haspopup="dialog" @click="$emit('more')"><Icon :icon="dots" /></button>
          </div>
          <div v-if="words" class="lyrics">
            <KrcLyricsView v-if="player.lyrics.lines.length" :active="!covered" :motion="motion"
              :controls-hidden="hidden" @reveal-controls="idle.reveal" @tap-blank="toggleLyrics" />
            <button v-else class="empty" @click="toggleLyrics">{{ player.lyricsLoading ? '正在加载歌词…' : '暂无歌词，轻点返回封面' }}</button>
          </div>
        </div>
        <Transition name="controls">
          <div v-show="!hidden" class="controls" :inert="hidden" :class="{ bilingual: showLanguages }">
            <div v-if="showLanguages" class="languages" role="group" aria-label="辅助歌词">
              <button v-if="hasRomanization" :aria-pressed="settings.showRomanization"
                @click="toggleLanguage('showRomanization')">音译</button>
              <button v-if="hasTranslation" :aria-pressed="settings.showTranslation"
                @click="toggleLanguage('showTranslation')">翻译</button>
            </div>
            <PhoneProgress>
              <button v-if="badge" class="badge" @click="player.karaoke.status === 'active' ? $emit('sing') : $emit('settings')">{{ badge }}</button>
            </PhoneProgress>
            <div class="transport">
              <button aria-label="上一首" @click="player.previous(true)"><Icon :icon="prev" /></button>
              <button class="play" :aria-label="player.isPlaying ? '暂停' : '播放'" @click="player.togglePlay()">
                <Transition name="play"><Icon :key="String(player.isPlaying)" :icon="player.isPlaying ? pause : play" /></Transition>
              </button>
              <button aria-label="下一首" @click="player.next()"><Icon :icon="next" /></button>
            </div>
            <div class="volume">
              <Icon :icon="volume ? low : silent" />
              <input aria-label="播放器音量" type="range" min="0" max="1" step="0.01" :value="volume"
                :style="{ '--volume': volume * 100 + '%' }" @input="setVolume(($event.target as HTMLInputElement).valueAsNumber)" />
              <Icon :icon="loud" />
            </div>
            <footer>
              <button :aria-label="words ? '封面' : '歌词'" :aria-pressed="words" @click="toggleLyrics"><Icon :icon="words ? album : lyrics" /></button>
              <button aria-label="加入歌单" @click="ui.addToPlaylistSongs = [song]"><Icon :icon="plus" /></button>
              <button aria-label="切换播放顺序" @click="player.cyclePlayMode()"><Icon :icon="mode" /></button>
              <button aria-label="播放队列" @click="$emit('queue')"><Icon :icon="list" /></button>
              <button class="sing" :aria-pressed="singing" @click="$emit('sing')"><Icon :icon="mic" />K 歌</button>
            </footer>
          </div>
        </Transition>
      </div>
    </div>
  </section>
</template>

<style scoped>
.player { position:absolute; inset:0; z-index:3; color:white; }
.sheet { position:absolute; inset:0; background:#161327; isolation:isolate; overflow:hidden; transform-origin:50% 0; will-change:transform; transform:translate3d(0,0,0); transition:transform .32s cubic-bezier(.2,.82,.2,1); }
.sheet.dragging { transform-origin:0 0; transition:none; }
.dragging :deep(.orb) { animation-play-state:paused; }
.swiping .face { transition:none; }
.sheet::before { content:""; position:absolute; inset:0; z-index:1; background:linear-gradient(#ffffff19,#15122108 45%,#0907113b); }
.inside { position:relative; z-index:2; display:flex; flex-direction:column; width:min(100%,560px); margin:auto; height:100%; padding:var(--safe-top) 7vw calc(var(--safe-bottom) + 10px); }
button { display:flex; align-items:center; justify-content:center; touch-action:manipulation; min-height:44px; min-width:44px; font-size:24px; transition:transform .18s,background .2s; }
button:active:not(.art) { transform:scale(.92); }
button.handle,button.art,button.title,.player:not(.words) .content,.words .meta { touch-action:none; }
.handle,.title,.art { user-select:none; }
.handle { flex:none; height:clamp(44px,7.6vh,72px); width:100%; }
.handle i { width:50px; height:5px; border-radius:5px; background:#fffa; }
.content { min-height:0; flex:1; display:grid; grid-template: minmax(0,1fr) auto / minmax(0,1fr); align-items:center; gap:clamp(10px,3vh,32px); }
.art { --x:0px; position:relative; height:min(100%,86vw,475px); aspect-ratio:1; justify-self:center; padding:0; z-index:2; -webkit-touch-callout:none; }
@supports not (aspect-ratio:1) {
  .content .art { width:min(80vw,40vh); height:min(80vw,40vh); }
}
.face { position:absolute; inset:0; overflow:hidden; border-radius:6.5%; background:#ffffff16; box-shadow:0 15px 36px -7px #0d061958,0 0 0 1px #ffffff14; transform:translateX(var(--x)); transition:transform .48s cubic-bezier(.21,.8,.22,1); }
.face.paused { transform:translateX(var(--x)) scale(.905); }
.face img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; pointer-events:none; }
.meta { display:flex; align-items:center; gap:3px; margin-right:-5px; min-width:0; }
.title { display:block; text-align:left; flex:1; min-width:0; padding-right:6px; animation:reveal .32s ease-out; }
strong,small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
strong { font-size:clamp(20px,5.6vw,26px); font-weight:650; line-height:1.32; }
small { color:#fffb; margin-top:2px; font-size:17px; }
.action { position:relative; font-size:22px; }
.action::before { content:""; position:absolute; inset:5px; background:#ffffff21; border-radius:50%; }
.action[aria-pressed=true] { color:#ff859b; }
.words .content { grid-template:56px minmax(0,1fr) / 56px minmax(0,1fr); gap:12px; }
.words .art { width:56px; height:56px; }
.words .face { border-radius:17%; }
.words strong { font-size:16px; }
.words small { font-size:14px; }
.lyrics { height:100%; grid-column:1/-1; min-height:0; margin:0 -4vw; animation:reveal .36s ease-out; }
.empty { width:100%; height:100%; color:#fffa; font-size:15px; }
.controls { flex:none; padding-top:clamp(3px,1.5vh,16px); }
.controls-enter-active,.controls-leave-active { transition:opacity .18s,transform .23s var(--spring); }
.controls-enter-from,.controls-leave-to { opacity:0; transform:translateY(18px); }
.controls.bilingual { padding-top:0; }
.languages { display:flex; justify-content:center; gap:6px; }
.languages button { min-width:68px; position:relative; isolation:isolate; font-size:14px; font-weight:600; }
.languages button::before { content:''; position:absolute; inset:6px 1px; border-radius:18px; background:#ffffff1c; box-shadow:inset 0 0 0 1px #ffffff26; z-index:-1; transition:background .18s; }
.languages button[aria-pressed=true] { color:#1a1b26; }
.languages button[aria-pressed=true]::before { background:#fffffff2; }
.badge { max-width:60%; font-size:11px; font-weight:550; padding:0 9px; min-height:21px; border-radius:6px; background:#ffffff21; overflow:hidden; white-space:nowrap; }
.transport,.volume,footer { display:flex; justify-content:space-between; align-items:center; }
.transport { height:clamp(67px,12vh,118px); padding:0 7%; }
.transport button { font-size:38px; width:62px; height:62px; }
.transport .play { font-size:54px; position:relative; }
.play svg { position:absolute; }
.volume { gap:10px; color:#fffc; font-size:19px; height:clamp(36px,6vh,60px); }
.volume input { flex:1; min-width:0; appearance:none; height:36px; background:none; }
.volume input::-webkit-slider-runnable-track { height:5px; border-radius:8px; background:linear-gradient(to right,#fffe var(--volume),#fff4 var(--volume)); }
.volume input::-webkit-slider-thumb { appearance:none; width:6px; height:5px; background:#fff; border-radius:6px; }
.volume input:active::-webkit-slider-thumb { transform:scale(2); }
.words .volume { display:none; }
.words .transport { height:clamp(62px,9vh,84px); }
footer { height:clamp(48px,8.2vh,85px); margin:0 -7px; color:#ffffffca; }
footer button { border-radius:14px; }
.sing { font-size:14px; gap:4px; padding:0 11px; }
.sing svg { font-size:20px; }
footer button[aria-pressed=true] { background:#ffffff30; color:white; }
.change-enter-active,.change-leave-active { transition:opacity .4s; }
.change-enter-from,.change-leave-to,.play-enter-from,.play-leave-to { opacity:0; }
.play-enter-active,.play-leave-active { transition:opacity .14s,transform .22s; }
.play-enter-from,.play-leave-to { transform:scale(.64); }
@keyframes reveal { from { opacity:0; transform:translateY(10px); } }
@media (min-width:600px) { .inside { padding-inline:43px; } }
@media (orientation:landscape) {
  .inside { width:100%; display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); grid-template-rows:auto minmax(0,1fr); gap:0 32px; padding-inline:6vw; }
  .handle { grid-column:1/-1; height:44px; }
  .content { height:100%; gap:10px; }
  .reading .content { grid-column:1/-1; }
  .reading .controls { position:absolute; right:6vw; width:42vw; }
  .art { height:min(100%,38vw); }
  .transport { height:75px; }
  .volume,footer { height:44px; }
  .lyrics { margin:0; }
}
@media (prefers-reduced-motion:reduce) {
  .sheet,.face,.title,.lyrics,.change-enter-active,.change-leave-active,.play-enter-active,.play-leave-active { transition:none; animation:none; }
}
</style>
