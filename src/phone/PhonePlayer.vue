<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import list from '@iconify/icons-tabler/playlist';
import plus from '@iconify/icons-tabler/playlist-add';
import mic from '@iconify/icons-tabler/microphone-2';
import heart from '@iconify/icons-tabler/heart';
import filled from '@iconify/icons-tabler/heart-filled';
import refresh from '@iconify/icons-tabler/refresh';
import { usePlaybackStatus } from './usePlaybackStatus';
import play from '@iconify/icons-tabler/player-play-filled';
import pause from '@iconify/icons-tabler/player-pause-filled';
import prev from '@iconify/icons-tabler/player-track-prev-filled';
import next from '@iconify/icons-tabler/player-track-next-filled';
import repeat from '@iconify/icons-tabler/repeat';
import one from '@iconify/icons-tabler/repeat-once';
import shuffle from '@iconify/icons-tabler/arrows-shuffle';
import IpodPlayer from '@/components/IpodPlayer.vue';
import moon from '@iconify/icons-tabler/moon-filled';
import closeIcon from '@iconify/icons-tabler/x';
import dots from '@iconify/icons-tabler/dots';
import outputIcon from '@iconify/icons-tabler/devices';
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
import PhoneOriginal from './PhoneOriginal.vue';
import PhoneProgress from './PhoneProgress.vue';
import { captureLayout, startPlayerPull } from './playerMotion';
import { useCoverSwipe } from './useCoverSwipe';
import { playerGesture } from './playerGesture';
import { useLyricIdle } from './useLyricIdle';

const props = defineProps<{ singing: boolean; motion: boolean; covered: boolean; liveLyrics?: boolean; mixHeight?: number; miniCover?: HTMLElement }>();
defineEmits<{ sing: []; queue: []; quality: []; output: []; more: [anchor: HTMLElement] }>();
const player = usePlayerStore();
const { message, retry, play: playOrRetry, label: playLabel } = usePlaybackStatus();
const settings = useSettingsStore();
const ui = useUiStore();
const song = computed(() => player.currentSong);
const ipod = ref(false);
try { ipod.value = localStorage.getItem('feather.phone.ipod') === '1'; } catch { /* Storage unavailable */ }
function switchIpod(enabled: boolean) {
  ipod.value = enabled;
  echoSystem.haptic('selection');
  try { localStorage.setItem('feather.phone.ipod', enabled ? '1' : '0'); } catch { /* Session only */ }
}
// Keep the regular artwork slot measurable while iPod covers the player,
// including when the user entered from lyrics. Preserve the return mode.
const words = computed(() => !ipod.value && ui.nowPlayingMode === 'lyrics');
const idle = useLyricIdle(
  () => !ipod.value && words.value && !player.phraseLoop && player.isPlaying && !message.value && !!player.lyrics.lines.length && !player.lyricsLoading &&
    !props.covered && !ui.addToPlaylistSongs && !ui.loginModalOpen,
  () => song.value?.id,
  () => settings.phoneLyricIdleSeconds * 1000,
);
const { hidden } = idle;
const hasRomanization = computed(() => player.lyrics.hasRomanization ?? player.lyrics.lines.some(line => !!line.romanization?.trim()));
const hasTranslation = computed(() => player.lyrics.hasTranslation);
const showLanguages = computed(() => words.value && (hasTranslation.value || hasRomanization.value || player.karaoke.status === 'active'));
const { displayedCoverUrl } = useDecodedCover(() => song.value?.coverUrl || '');
const art = ref<HTMLElement>();
const pausedScale = .905;
const ipodCoverSize = ref<number>();
watch([ipod, art], ([enabled, element], _, cleanup) => {
  if (!enabled || !element) return;
  // Layout bounds are stable during playback, unlike the animated image.
  ipodCoverSize.value = element.offsetWidth * pausedScale;
  const observer = new ResizeObserver(([entry]) => {
    ipodCoverSize.value = entry.contentRect.width * pausedScale;
  });
  observer.observe(element);
  cleanup(() => observer.disconnect());
}, { flush: 'post' });
const coverFailed = ref(false);
const fallback = computed(() => settings.appIcon === 'white-red' ? redMark : mark);
const cover = computed(() => !coverFailed.value && displayedCoverUrl.value || fallback.value);
const swipe = useCoverSwipe(() => props.motion && !words.value && !props.covered, () => cover.value, () => fallback.value);
const { rail, slides } = swipe;
function fallbackImage(e: Event) {
  const image = e.target as HTMLImageElement;
  if (image.getAttribute('src') !== fallback.value) image.src = fallback.value;
}
const brightCover = computed(() => player.palette.artworkColors?.some(color => {
  const rgb = parseInt(color.slice(1), 16);
  return (rgb >> 16) * .21 + (rgb >> 8 & 255) * .72 + (rgb & 255) * .07 > 195;
}));
const mode = computed(() => player.playMode === 'shuffle' ? shuffle : player.playMode === 'repeat-one' ? one : repeat);
const badge = computed(() => {
  if (message.value) return message.value;
  if (player.karaoke.status === 'active') return '双轨 · 听感';
  if (player.karaoke.status === 'loading') return '正在准备伴奏';
  return player.sourceTag || (player.activeStreamQuality ? formatQualityShortName(player.activeStreamQuality) : '音质');
});
watch(displayedCoverUrl, () => { coverFailed.value = false; });
watch(() => player.isPlaying, (playing) => {
  const face = art.value?.querySelector<HTMLElement>('.main-face');
  if (ipod.value || words.value || !face?.animate || !props.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const scale = face.getBoundingClientRect().width / face.offsetWidth;
  if (!Number.isFinite(scale)) return;
  face.animate([{ transform:'scale(' + scale + ')' }, { transform:playing ? 'scale(1)' : 'scale(' + pausedScale + ')' }],
    { duration:360, easing:'cubic-bezier(.21,.8,.22,1)' });
});
watch(() => ui.nowPlayingMode, async () => {
  if (ipod.value) return;
  const animate = captureLayout(sheet.value);
  await nextTick();
  animate?.();
});
watch(() => player.isPlaying && (settings.keepScreenOnMode === 'both' ||
  (settings.keepScreenOnMode === 'lyrics' && words.value && !ipod.value)), enabled => {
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
function close() {
  const surface = sheet.value;
  const motion = pull ?? (surface && startPlayerPull(surface, props.miniCover));
  pull = undefined;
  if (!motion || !surface) { ui.nowPlayingOpen = false; return; }
  motion.settle(true, () => {
    surface.dataset.docked = 'true';
    ui.nowPlayingOpen = false;
  });
}

defineExpose({ close, ipod, switchIpod });
const sheet = ref<HTMLElement>();
let drag: ReturnType<typeof playerGesture> | undefined;
let pointer: number | undefined;
let suppressTap = false;
let pull: ReturnType<typeof startPlayerPull>;

function press(e: PointerEvent) {
  const target = e.target as HTMLElement;
  if (ipod.value) return;
  if (drag || !sheet.value || !e.isPrimary || e.button !== 0) return;
  // Keep native sliders, lyric seeking and action buttons independent.
  const catching = sheet.value.classList.contains('dragging');
  if (!catching && target.closest('.controls, .lyrics, .action')) return;
  if (catching) pull = startPlayerPull(sheet.value, props.miniCover);
  delete sheet.value.dataset.speed;
  swipe.clear();
  const owner = target.closest('button') ?? target;
  owner.setPointerCapture(e.pointerId);
  pointer = e.pointerId;
  suppressTap = false;
  drag = playerGesture(e, !catching && owner === art.value && !words.value, sheet.value.offsetHeight);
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
    }
  }
  if (delta.axis === 'x') {
    swipe.move(delta.distance);
    return;
  }
  // WebView can report a pointerup behind the last displayed move. Use it
  // for gesture intent and velocity, but settle from the pose already drawn.
  if (e.type !== 'pointerup') pull?.move(delta.distance);
}

function restore(e: PointerEvent, direction = 0) {
  if (pointer !== e.pointerId) return;
  pointer = undefined;
  swipe.finish(direction, drag?.velocity);
  drag = undefined;
  pull?.settle(false);
  pull = undefined;
}

function release(e: PointerEvent) {
  if (pointer !== e.pointerId || !drag) return;
  move(e);
  const action = drag.action();
  if (action === 'close') {
    // Keep the sheet mounted until docking finishes so another drag can reverse it.
    if (sheet.value) sheet.value.dataset.speed = String(drag.velocity);
    pointer = undefined;
    drag = undefined;
    close();
    return;
  }
  restore(e, action === 'next' ? -1 : action === 'previous' ? 1 : 0);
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
  <section v-if="song" class="player" :class="{ words, reading:hidden, bright:brightCover, mixing:liveLyrics }"
    :style="liveLyrics && mixHeight ? { '--mix-height':mixHeight + 'px' } : undefined" :inert="covered"
    @pointerdown.capture="idle.press($event.pointerId, !!($event.target as Element).closest('.lyrics'))"
    @pointerup.capture="idle.release($event.pointerId)" @pointercancel.capture="idle.release($event.pointerId)"
    @pointerdown="press" @pointermove="move" @pointerup="release" @pointercancel="restore" @lostpointercapture="restore"
    @keydown.capture="idle.reveal" @wheel.passive="idle.reveal">
    <div ref="sheet" class="sheet" :class="{ 'ipod-open':ipod }" data-player-sheet>
      <FluidCoverBackground :palette="player.palette" :active="player.isPlaying && motion && !covered && !ipod" :static-mode="!motion" />
      <div class="inside" :inert="ipod" :aria-hidden="ipod">
        <button class="handle" aria-label="收起播放器" @click="tap($event, false)"><i /></button>
        <div class="content">
          <button ref="art" data-player-cover class="art" :aria-label="words ? '显示封面' : '显示歌词'"
            @contextmenu.prevent @click="tap($event, true)">
            <!-- The enter hook measures the cover before Vue installs CSS v-bind variables. -->
            <span ref="rail" class="rail" :style="{ '--paused-scale': pausedScale }"
              :class="{ paused: !player.isPlaying && !words, sliding: slides }">
              <span class="face main-face">
                <Transition name="change">
                  <img :key="displayedCoverUrl" :src="cover" alt="" draggable="false" @error="coverFailed = true" />
                </Transition>
              </span>
              <template v-if="slides">
                <span v-for="(url, side) in slides" :key="side" class="face adjacent" :class="side">
                  <img v-if="url" :src="url" alt="" draggable="false" @error="fallbackImage" />
                </span>
              </template>
            </span>
          </button>
          <div class="meta">
            <button :key="song.id" class="title" @click="tap($event, true)">
              <strong :data-label="song.title"><MarqueeText :text="song.title" /></strong>
              <small :data-label="song.artist"><MarqueeText :text="song.artist" /></small>
            </button>
            <button class="action" aria-label="喜欢" :aria-pressed="player.isCurrentFavorite" @click="player.toggleFavorite(song)">
              <Icon :icon="player.isCurrentFavorite ? filled : heart" />
            </button>
            <button class="action" aria-label="更多歌曲信息与播放工具" aria-haspopup="dialog" @click="$emit('more', $event.currentTarget as HTMLElement)"><Icon :icon="dots" /><Icon v-if="player.sleepTimerBadge" class="timer-mark" :icon="moon" /></button>
          </div>
          <div v-if="words" class="lyrics">
            <KrcLyricsView hide-hover v-if="player.lyrics.lines.length" :active="!ipod && (!covered || !!liveLyrics)" :motion="motion"
              :allow-phrase-loop="!covered" :browse-controls="!liveLyrics" :controls-hidden="hidden" @reveal-controls="idle.reveal" @tap-blank="toggleLyrics" />
            <button v-else class="empty" @click="toggleLyrics">{{ player.lyricsLoading ? '正在加载歌词…' : '暂无歌词，轻点返回封面' }}</button>
          </div>
        </div>
        <Transition name="controls">
          <div v-show="!hidden" class="controls" :inert="hidden" :class="{ bilingual: showLanguages }">
            <div v-if="showLanguages" class="languages" role="group" aria-label="歌词工具">
              <PhoneOriginal v-if="singing && !covered && player.karaoke.status === 'active'" />
              <button v-if="hasRomanization" :aria-pressed="settings.showRomanization"
                @click="toggleLanguage('showRomanization')">音译</button>
              <button v-if="hasTranslation" :aria-pressed="settings.showTranslation"
                @click="toggleLanguage('showTranslation')">翻译</button>
            </div>
            <div v-if="player.phraseLoop" class="practice" role="group" aria-label="选句循环">
              <span><Icon :icon="repeat" />{{ player.phraseLoop.last - player.phraseLoop.first + 1 }} 句循环</span>
              <button v-for="speed in [0.5, 0.75, 1]" :key="speed" :aria-pressed="player.playbackSpeed === speed"
                @click="player.setPlaybackSpeed(speed)">{{ speed }}×</button>
              <button aria-label="退出选句循环" @click="player.stopPhraseLoop()"><Icon :icon="closeIcon" /></button>
            </div>
            <PhoneProgress>
              <button class="badge" aria-live="polite" :class="{ retry }" :disabled="!retry && !!message"
                @click="retry ? playOrRetry() : player.karaoke.status === 'loading' ? $emit('sing') : $emit('quality')">{{ badge }}</button>
            </PhoneProgress>
            <div class="transport">
              <button aria-label="上一首" @click="player.previous(true)"><Icon :icon="prev" /></button>
              <button class="play" :aria-label="playLabel" :disabled="player.isResolving" @click="playOrRetry">
                <Transition name="play"><Icon :key="String(player.isPlaying)" :icon="retry ? refresh : player.isPlaying ? pause : play" /></Transition>
              </button>
              <button aria-label="下一首" @click="player.next()"><Icon :icon="next" /></button>
            </div>
            <div class="volume">
              <Icon :icon="volume ? low : silent" />
              <input aria-label="播放器音量" type="range" min="0" max="1" step="0.01" :value="volume"
                :style="{ '--volume': volume * 100 + '%' }" @input="setVolume(($event.target as HTMLInputElement).valueAsNumber)" />
              <button aria-label="音频输出" class="output" @click="$emit('output')"><Icon :icon="outputIcon" /></button>
            </div>
            <footer>
              <button aria-label="切换到 iPod" @click="switchIpod(true)">
                <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                  <rect x="5" y="1.5" width="14" height="21" rx="3" />
                  <rect x="8" y="4.5" width="8" height="6" rx="1" fill="currentColor" stroke="none" />
                  <circle cx="12" cy="16.3" r="2.8" />
                </svg>
              </button>
              <button aria-label="加入歌单" @click="ui.addToPlaylistSongs = [song]"><Icon :icon="plus" /></button>
              <button aria-label="切换播放顺序" @click="player.cyclePlayMode()"><Icon :icon="mode" /></button>
              <button aria-label="播放队列" @click="$emit('queue')"><Icon :icon="list" /></button>
              <button class="sing" :aria-pressed="singing" @click="$emit('sing')"><Icon :icon="mic" />K 歌</button>
            </footer>
          </div>
        </Transition>
      </div>
      <Transition name="ipod" :css="motion">
        <IpodPlayer v-if="ipod" class="phone-ipod" mobile :cover-size="ipodCoverSize" :volume="volume" :play-label="playLabel"
          @volume="setVolume" @play="playOrRetry" />
      </Transition>
    </div>
  </section>
</template>

<style scoped>
.phone-ipod { z-index:3; }
.phone-ipod.ipod-enter-active,.phone-ipod.ipod-leave-active { transition:opacity var(--ipod-duration) ease, transform var(--ipod-duration) ease; }
.ipod-enter-from,.ipod-leave-to { opacity:0; transform:scale(.97); }
.ipod-leave-active { pointer-events:none; }
.player { position:absolute; inset:0; z-index:3; color:white; }
.sheet { --ipod-duration:.24s; position:absolute; inset:0; background:#161327; isolation:isolate; overflow:hidden; transform-origin:50% 0; will-change:transform; transform:translate3d(0,0,0); transition:transform .32s cubic-bezier(.2,.82,.2,1); }
/* Keep the artwork measurable, but retire the underlying WebView layers
   after the crossfade. Make them visible immediately when leaving iPod. */
.sheet.ipod-open > :not(.phone-ipod),.sheet.ipod-open::before {
  visibility:hidden;
  transition:visibility 0s var(--ipod-duration);
}
.player:has(.dragging) { touch-action:none; }
.sheet.dragging { transform-origin:0 0; transition:none; }
.dragging :deep(.orb) { animation-play-state:paused; }
.rail { position:absolute; inset:0; pointer-events:none; }
.sliding .main-face { visibility:hidden; }
.sliding .change-enter-active,.sliding .change-leave-active { transition:none; }
.adjacent.left { left:calc(-1 * var(--pitch)); right:var(--pitch); }
.adjacent.right { right:calc(-1 * var(--pitch)); left:var(--pitch); }
.adjacent:empty { display:none; }
.bright .inside { text-shadow:0 1px 6px #10071845; }
.bright .sheet::before { background-color:#09051832; }
.sheet::before { transition:background-color .65s ease; }
.sheet::before { content:""; position:absolute; inset:0; z-index:1; background:linear-gradient(#ffffff19,#15122108 45%,#0907113b); }
.inside { position:relative; z-index:2; display:flex; flex-direction:column; width:min(100%,560px); margin:auto; height:100%; padding:var(--safe-top) 7vw calc(var(--safe-bottom) + 10px); }
button { display:flex; align-items:center; justify-content:center; touch-action:manipulation; min-height:44px; min-width:44px; font-size:24px; transition:transform .18s,background .2s; }
button:active:not(.art) { transform:scale(.92); }
button.handle,button.art,button.title,.player:not(.words) .content,.words .meta { touch-action:none; }
.handle,.title,.art { user-select:none; }
.handle { flex:none; height:clamp(44px,7.6vh,72px); width:100%; }
.handle i { width:50px; height:5px; border-radius:5px; background:#fffa; }
.content { min-height:0; flex:1; display:grid; grid-template: minmax(0,1fr) auto / minmax(0,1fr); align-items:center; gap:clamp(10px,3vh,32px); }
.art { position:relative; height:min(100%,86vw,475px); aspect-ratio:1; justify-self:center; padding:0; z-index:2; -webkit-touch-callout:none; }
@supports not (aspect-ratio:1) {
  .content .art { width:min(80vw,40vh); height:min(80vw,40vh); }
}
.face { position:absolute; inset:0; overflow:hidden; border-radius:6.5%; background:#ffffff16; box-shadow:0 15px 36px -7px #0d061958,0 0 0 1px #ffffff14; }
.paused .face { transform:scale(var(--paused-scale)); }
.face img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; pointer-events:none; }
.meta { display:flex; align-items:center; gap:3px; margin-right:-5px; min-width:0; }
.title { display:block; text-align:left; flex:1; min-width:0; padding-right:6px; }
strong,small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
strong { font-size:clamp(20px,5.6vw,26px); font-weight:650; line-height:1.32; }
small { color:#fffd; margin-top:2px; font-size:17px; }
.action { position:relative; font-size:22px; }
.timer-mark { position:absolute; top:1px; right:1px; font-size:13px; filter:drop-shadow(0 1px 2px #0004); }
.practice { display:flex; align-items:center; justify-content:center; margin:auto; width:fit-content; max-width:100%; border-radius:24px; background:#ffffff17; padding-left:12px; font-size:13px; }
.controls:has(.timeline.dragging) :is(.practice,.languages) { visibility:hidden; }
.practice span { display:flex; align-items:center; gap:4px; white-space:nowrap; margin-right:6px; }
.practice svg { font-size:17px; }
.practice button { font-size:13px; min-width:44px; color:#fffb; }
.practice button[aria-pressed=true] { font-weight:750; color:white; background:#ffffff22; border-radius:22px; }
.action::before { content:""; position:absolute; inset:5px; background:#ffffff21; border-radius:50%; }
.action[aria-pressed=true] { color:#ff859b; }
.words .content { grid-template:56px minmax(0,1fr) / 56px minmax(0,1fr); gap:12px; }
.words .art { width:56px; height:56px; }
.words .face { border-radius:17%; box-shadow:0 3px 9px #0d061929; }
.words strong { font-size:16px; }
.words small { font-size:14px; }
.lyrics { height:100%; grid-column:1/-1; min-height:0; margin:0 -4vw; animation:reveal .36s ease-out; }
.lyrics { position:relative; }
.lyrics::after {
  content:''; position:absolute; inset:0; pointer-events:none; opacity:0;
  transition:opacity .24s ease,backdrop-filter .24s ease;
  -webkit-mask-image:linear-gradient(black, #0009 19%, transparent 31%, transparent 51%, #0008 72%, black);
}
.mixing .lyrics::after { opacity:1; backdrop-filter:blur(2px); }
.mixing .controls { visibility:hidden; }
@media (orientation:portrait), (max-width:599px) {
  .mixing .inside { padding-bottom:var(--mix-height, min(63vh,380px)); display:flex; }
  .mixing .controls { position:absolute; }
  .mixing .content { height:auto; }
}
@media (max-height:735px) and (max-width:599px) {
  .mixing .handle { height:12px; min-height:12px; visibility:hidden; }
}
@media (max-height:665px) and (max-width:599px) {
  .mixing .art,.mixing .meta { display:none; }
  .mixing .content { grid-template:1fr / 1fr; }
}
.empty { width:100%; height:100%; color:#fffa; font-size:15px; }
.controls { flex:none; padding-top:clamp(3px,1.5vh,16px); }
.controls-enter-active,.controls-leave-active { transition:opacity .18s,transform .23s var(--spring); }
.controls-enter-from,.controls-leave-to { opacity:0; transform:translateY(18px); }
.controls.bilingual { padding-top:0; }
.languages { display:flex; justify-content:center; gap:6px; }
.languages button { min-width:0; flex:0 1 64px; white-space:nowrap; position:relative; isolation:isolate; font-size:14px; font-weight:600; }
.languages button.original { flex-basis:88px; min-width:74px; touch-action:none; }
.languages button::before { content:''; position:absolute; inset:6px 1px; border-radius:18px; background:#ffffff1c; box-shadow:inset 0 0 0 1px #ffffff26; z-index:-1; transition:background .18s; }
.languages button[aria-pressed=true] { color:#1a1b26; }
.languages button[aria-pressed=true]::before { background:#fffffff2; }
.badge.retry { background:#ffdec4; color:#552600; }
.badge { max-width:66%; font-size:11px; font-weight:550; padding:0 9px; min-height:32px; border-radius:10px; background:#ffffff21; overflow:hidden; white-space:nowrap; }
.transport,.volume,footer { display:flex; justify-content:space-between; align-items:center; }
.transport { height:clamp(67px,12vh,118px); padding:0 7%; }
.transport button { font-size:38px; width:62px; height:62px; }
.transport .play { font-size:54px; position:relative; }
.play svg { position:absolute; }
.volume { gap:10px; color:#fffc; font-size:19px; height:clamp(36px,6vh,60px); }
.output { margin:0 -10px 0 -6px; font-size:22px; }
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
