<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import waves from '@iconify/icons-tabler/radio';
import pause from '@iconify/icons-tabler/player-pause-filled';
import play from '@iconify/icons-tabler/player-play-filled';
import refresh from '@iconify/icons-tabler/refresh';
import { extractPaletteFromCoverUrl } from '@/services/playback/coverPalette';
import { usePlayerStore } from '@/stores/player';
import { useAccountsStore } from '@/stores/accounts';
import { useUiStore } from '@/stores/ui';
import { useDiscoveryStore } from './discovery';

const player = usePlayerStore();
const accounts = useAccountsStore();
const ui = useUiStore();
const { radio } = useDiscoveryStore();
const preview = ref(0);
const live = computed(() => accounts.isLoggedIn && player.playMode === 'fm' && !!player.currentSong);
const tracks = computed(() => live.value ? player.queue : radio.rows);
const index = computed(() => live.value ? player.currentIndex : preview.value);
const song = computed(() => tracks.value[index.value]);
const playing = computed(() => live.value && player.isPlaying);
const color = ref('');
const offset = ref(0);
const reverse = ref(false);
let startX = 0;
let startY = 0;
let pointer: number | undefined;
let lastSwipe = 0;

watch(() => radio.rows, () => { preview.value = 0; });
watch(() => song.value?.coverUrl, async (url, _, cleanup) => {
  let stale = false;
  cleanup(() => { stale = true; });
  if (!url) { color.value = ''; return; }
  const palette = await extractPaletteFromCoverUrl(url);
  if (!stale) color.value = palette.fluidColors[0];
}, { immediate: true });

function activate(event: MouseEvent) {
  if (event.detail && performance.now() - lastSwipe < 350) return;
  if (!accounts.isLoggedIn) { ui.loginModalOpen = true; return; }
  if (live.value) { void player.togglePlay(); return; }
  if (!song.value) { void radio.load(); return; }
  void player.playPersonalFm({ mode: 'normal', poolId: 0, station: null,
    preview: { tracks: tracks.value, index: index.value } });
}
function press(event: PointerEvent) {
  if (!event.isPrimary || !song.value) return;
  pointer = event.pointerId;
  startX = event.clientX;
  startY = event.clientY;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function move(event: PointerEvent) {
  if (pointer !== event.pointerId) return;
  const dx = event.clientX - startX;
  const dy = Math.abs(event.clientY - startY);
  if (dy > 7 && dy > Math.abs(dx)) { cancel(); return; }
  offset.value = Math.max(-75, Math.min(75, dx));
}
function cancel() {
  pointer = undefined;
  offset.value = 0;
}
function release(event: PointerEvent) {
  if (pointer !== event.pointerId) return;
  const dx = event.clientX - startX;
  cancel();
  if (Math.abs(dx) > 9) lastSwipe = performance.now();
  if (Math.abs(dx) < 40) return;
  reverse.value = dx > 0;
  if (live.value) {
    if (dx < 0) void player.next();
    else void player.previous(true);
  } else {
    const n = tracks.value.length;
    preview.value = (preview.value + (dx < 0 ? 1 : -1) + n) % n;
  }
}
</script>

<template>
  <button class="radio" :class="{ playing, reverse }" :style="{ '--tint': color || '#7667cd' }"
    @pointerdown="press" @pointermove="move" @pointerup="release" @pointercancel="cancel" @click="activate">
    <div class="disc" :class="{ drag: offset }" :style="{ transform:'translateX(' + offset * .65 + 'px)' }">
      <img v-if="song?.coverUrl" :key="song.coverUrl" :src="song.coverUrl" alt="" draggable="false" />
      <i v-else />
    </div>
    <div class="card">
      <span class="tag"><Icon :icon="waves" />私人电台</span>
      <span :key="song?.id" class="radio-text">
        <b>{{ song?.title || (!accounts.isLoggedIn ? '听点新鲜的' : radio.pending ? '正在调频…' : '重新加载') }}</b>
        <small>{{ song?.artist || (!accounts.isLoggedIn ? '登录酷狗，开启私人电台' : radio.pending ? '正在获取推荐' : '暂时没有可播放的歌曲') }}</small>
      </span>
      <span class="bars"><i v-for="(h,i) of [4,8,13,6,17,11,6,10,20,12,5,9,16,7,11,5,9,4]" :key="i"
        :style="{ height:h+'px', animationDelay:-i*.19+'s' }" /></span>
      <span class="toggle"><Icon :icon="playing ? pause : !song && accounts.isLoggedIn ? refresh : play" /></span>
    </div>
  </button>
</template>

<style scoped>
.radio { width:100%; height:clamp(158px,41vw,192px); position:relative; display:flex; align-items:center; touch-action:pan-y; text-align:left; color:white; isolation:isolate; user-select:none; }
.disc { position:absolute; right:1.6%; height:92%; aspect-ratio:1; border-radius:50%; background:repeating-radial-gradient(circle,#ffffff12 1px,transparent 2px,transparent 4px),conic-gradient(from 44deg,#242237,#525167,#161523,#37374c,#222034,#6c6a83,#242237); box-shadow:0 7px 17px #18123830; display:grid; place-items:center; overflow:hidden; transition:transform .32s ease; }
.disc.drag { transition:none; }
.disc i,.disc img { width:78%; height:78%; object-fit:cover; border-radius:50%; background:radial-gradient(ellipse at 34% 20%,#ffd4ba,transparent 49%),linear-gradient(145deg,#ffa0ae,#9866e5 55%,#4b439b); animation:rotate 28s linear infinite paused; }
.disc::after { content:''; position:absolute; width:9%; aspect-ratio:1; border-radius:50%; background:#262439; box-shadow:0 0 0 4px #ffffff44; }
.card { position:relative; width:65%; height:100%; overflow:hidden; border-radius:24px; padding:16px 18px; display:flex; flex-direction:column; justify-content:center; background:radial-gradient(ellipse 85% 95% at 96% 8%,#ffd9b86b,transparent),radial-gradient(ellipse 75% 108% at 7% 100%,#b59bff7d,transparent),linear-gradient(150deg,#1c1a4333,#19142f99),var(--tint); box-shadow:inset 0 0 0 1px #ffffff30,0 8px 20px #18123814; transition:background-color .45s; }
.tag,.bars,.toggle { position:absolute; display:flex; align-items:center; }
.tag { top:16px; font-size:13px; gap:6px; font-weight:580; }
.tag svg { font-size:18px; }
.radio-text { animation:slide .31s ease-out; }
.radio-text > * { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.reverse { --dir:-1; }
b { font-size:clamp(18px,5vw,23px); line-height:1.3; letter-spacing:-.5px; }
small { font-size:13px; opacity:.84; margin-top:4px; }
.bars { bottom:18px; gap:3px; opacity:.75; }
.bars i { width:2px; border-radius:3px; background:white; animation:pulse .8s ease-in-out infinite alternate paused; }
.playing .bars i,.playing .disc img { animation-play-state:running; }
.toggle { bottom:11px; right:13px; justify-content:center; width:38px; height:38px; font-size:19px; border-radius:50%; color:#211b3d; background:linear-gradient(145deg,#fffffff5,#ffffffbc); border:1px solid #ffffffa3; box-shadow:0 3px 8px #14132a1a,inset 0 1px 2px #fff; }
:global(.phone.frost .radio .toggle) { background:#ffffffed; box-shadow:none; }
:global(.phone:not(.frost) .radio .card) { box-shadow:inset 0 1px 1px #ffffff88,inset 0 -1px 2px #ffffff45,0 8px 21px #1812381a; }
@keyframes rotate { to { transform:rotate(360deg); } }
@keyframes pulse { to { transform:scaleY(.32); } }
@keyframes slide { from { opacity:0; transform:translateX(calc(18px * var(--dir,1))); } }
</style>
