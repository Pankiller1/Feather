<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconMusic from '@iconify/icons-tabler/music';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import { getTrackKey } from '@/services/playback/trackUtils';
import { useDesktopText } from '../desktopText';
import { useVinylDeck } from '../useVinylDeck';

const props = defineProps<{
  coverUrl: string;
  progress: number;
  motion: boolean;
  active: boolean;
  duration: number;
}>();
const emit = defineEmits<{ preview: [ms: number | null, commit?: boolean] }>();
const player = usePlayerStore();
const { t } = useI18n();
const tr = useDesktopText();
const sleeve = ref<HTMLElement>();
const disc = ref<HTMLButtonElement>();
const pressing = ref<HTMLElement>();
const failedCover = ref('');
const record = computed(() => {
  const song = player.currentSong;
  return {
    key: song ? getTrackKey(song) : '',
    title: song?.title || t('app.fullName'),
    byline: [song?.artist, song?.album].filter(Boolean).join(' · '),
    cover: props.coverUrl === song?.coverUrl?.trim() ? props.coverUrl : '',
  };
});
const outgoing = ref<typeof record.value>();
const display = computed(() => outgoing.value ?? record.value);
const artwork = computed(() => display.value.cover === failedCover.value ? '' : display.value.cover);
const changing = ref(false);
const { platter, holding, degrees, sleeveOffset, position, playing, armAngle, arm, previewing,
  begin, move, release, lost, cancel, armKey } = useVinylDeck(props, (ms, commit) => emit('preview', ms, commit), stopExchange);
const angle = computed(() => (changing.value ? -4 : armAngle.value).toFixed(2));
const spinning = computed(() => playing.value && !player.isBuffering && !previewing.value && !changing.value);
// Ramp only the artwork back up to speed, never the user's playback speed.
watch(spinning, (moving, _, onCleanup) => {
  if (!moving || !props.motion) return;
  const rotation = pressing.value?.getAnimations?.()[0];
  if (!rotation?.updatePlaybackRate) return;
  const start = performance.now();
  let frame = 0;
  const ramp = (now: number) => {
    const t = Math.max(0, Math.min(1, (now - start) / 320));
    rotation.updatePlaybackRate(1 - (1 - t) ** 2);
    if (t < 1) frame = requestAnimationFrame(ramp);
  };
  ramp(start);
  onCleanup(() => {
    cancelAnimationFrame(frame);
    rotation.updatePlaybackRate(1);
  });
}, { flush: 'post' });
const hint = computed(() => tr('点击唱片中心播放或暂停，拖动外圈搓碟', '點選唱片中心播放或暫停，拖曳外圈刷碟', 'Click the label to play or pause. Drag the grooves to scratch.'));
const armHint = computed(() => tr('拖动唱针定位，移回支架暂停', '拖曳唱針定位，移回支架暫停', 'Drag the needle to seek or return it to its rest to pause.'));
const sleeveHint = computed(() => tr('向左滑动切到下一首，向右滑动返回上一首', '向左滑動切到下一首，向右滑動回到上一首', 'Swipe left for next track or right for previous.'));
function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

let generation = 0;
let animations: Animation[] = [];
function stopExchange() {
  generation++;
  animations.forEach(animation => animation.cancel());
  animations = [];
  outgoing.value = undefined;
  changing.value = false;
}

// All dimensions are percentages of the square deck. Keep the two centers
// fixed and leave a 2% margin on each side of the record inside its sleeve.
const jacket = { center: 7, size: 92 };
const recordBox = { center: 78, size: 88 };
function square({ center, size }: { center: number; size: number }) {
  return { left: (center - size / 2) + '%', top: (50 - size / 2) + '%', width: size + '%', height: size + '%' };
}
const sleeveStyle = square(jacket);
const platterStyle = square(recordBox);
// At contact the two edges coincide. At full insertion the two centers do.
const travel = recordBox.center - jacket.center;
const lip = (jacket.size + recordBox.size) / 2;
const overlap = lip - travel;
const slideMs = 1000;
const coverFadeMs = 280;
const clearEdge = .38;
const glide = 'cubic-bezier(.4,0,.3,1)';
// In narrow windows share the travel so the sleeve keeps a 20px margin.
const reach = 50 - jacket.center + jacket.size / 2 + overlap;
const edgeInset = `max(0px, ${reach}cqw - 50vw + 20px)`;
const sleeveFrames: Keyframe[] = [
  { transform: 'translateX(0) rotate(-6deg)', easing: glide },
  { transform: `translateX(calc(-${overlap}cqw + ${edgeInset})) rotate(0deg)`, offset: clearEdge, easing: glide },
  { transform: 'translateX(0) rotate(0deg)' },
];
const discFrames: Keyframe[] = [
  { transform: 'translateX(0)', clipPath: 'inset(-25% -25% -25% -25%)', easing: glide },
  { transform: `translateX(${edgeInset})`, clipPath: 'inset(-25% -25% -25% 0%)', offset: clearEdge, easing: glide },
  { transform: `translateX(-${travel}cqw)`, clipPath: `inset(-25% 0% -25% ${lip}cqw)` },
];

// Only the printed artwork waits for the disc. Repeated skips update the
// destination in place without restarting the movement or delaying playback.
watch(record, async (next, previous) => {
  if (next.key === previous.key) return;
  cancel();
  if (!props.active || !props.motion || !next.key || !previous.key || !disc.value?.animate || !sleeve.value) {
    stopExchange();
    degrees.value = 0;
    return;
  }
  if (changing.value) return;
  const token = generation;
  const paper = sleeve.value;
  const lp = disc.value;
  const timing: KeyframeAnimationOptions = { fill: 'both', duration: slideMs };
  changing.value = true;
  outgoing.value = previous;
  try {
    animations = [paper.animate(sleeveFrames, timing), lp.animate(discFrames, timing)];
    await Promise.all(animations.map(a => a.finished));
    if (token !== generation) return;
    degrees.value = 0;
    outgoing.value = undefined;
    await nextTick();
    if (token !== generation) return;
    animations.forEach(a => a.cancel());
    const returning: KeyframeAnimationOptions = { ...timing, direction: 'reverse', delay: coverFadeMs };
    animations = [paper.animate(sleeveFrames, returning), lp.animate(discFrames, returning)];
    await Promise.all(animations.map(a => a.finished));
  } catch {
    // Web Animations rejects finished when cancelled on a skip or pointer down.
  } finally {
    if (token === generation) stopExchange();
  }
});
watch(() => props.motion && props.active, enabled => { if (!enabled) stopExchange(); });
onBeforeUnmount(stopExchange);
defineExpose({ cancel });
</script>

<template>
  <div class="vd-deck" :class="{ 'is-still': !motion, 'is-lifted': holding === 'arm', 'is-changing': changing }"
    data-vinyl-deck @pointermove="move" @pointerup="release" @pointercancel="lost" @lostpointercapture="lost">
    <div ref="sleeve" class="vd-sleeve" data-vinyl-sleeve :title="sleeveHint"
      :class="{ 'is-swiping': holding === 'sleeve' }" :style="[sleeveStyle, { translate: (changing ? 0 : sleeveOffset) + 'px 0' }]"
      @pointerdown.prevent="begin($event, 'sleeve')">
      <Transition name="vd-cover" :css="changing && motion">
        <div :key="display.key" class="vd-face">
          <div class="vd-print">
            <img v-if="artwork" :key="artwork" :src="artwork" alt="" draggable="false" @error="failedCover = artwork" />
            <Icon v-else :icon="iconMusic" class="w-1/4 h-1/4 opacity-60" />
          </div>
          <div class="vd-imprint">
            <h2 class="truncate" :title="display.title">{{ display.title }}</h2>
            <p v-if="display.byline" class="truncate" :title="display.byline">{{ display.byline }}</p>
          </div>
        </div>
      </Transition>
    </div>

    <div ref="platter" class="vd-platter" :style="platterStyle">
      <button
        ref="disc"
        type="button"
        class="vd-disc"
        :class="{ 'is-spinning': spinning, 'is-held': holding === 'record' }"
        :aria-label="t('desktop.dock.playPause')"
        :title="hint"
        :disabled="!player.currentSong"
        data-vinyl-record
        @pointerdown="begin($event, 'record')"
        @click="!$event.detail && player.togglePlay()"
      >
        <!-- The lighting stays in the room. Only the pressing and centre label turn. -->
        <span class="vd-grooves" aria-hidden="true" />
        <span :key="display.key" ref="pressing" class="vd-pressing" :style="{ rotate: degrees + 'deg' }" aria-hidden="true">
          <span class="vd-label">
            <img v-if="artwork" :key="artwork" :src="artwork" alt="" draggable="false" />
            <Icon v-else :icon="iconMusic" class="w-1/2 h-1/2 opacity-50" />
          </span>
        </span>
        <span class="vd-spindle" aria-hidden="true" />
        <span v-if="previewing" class="vd-time" data-vinyl-preview aria-hidden="true">
          <span v-if="arm?.parked">{{ tr('归位', '歸位', 'Park') }}</span>
          <span v-else>{{ clock(position) }}<small v-if="holding === 'record'">.{{ String(Math.floor(position / 10) % 100).padStart(2, '0') }}</small></span>
        </span>
      </button>

      <svg viewBox="0 0 1000 1000" class="vd-arm">
        <defs>
          <linearGradient id="vd-chrome">
            <stop stop-color="#3c3935"/><stop offset=".1" stop-color="#afa99d"/>
            <stop offset=".25" stop-color="#fff9e9"/><stop offset=".34" stop-color="#e3dbc8"/>
            <stop offset=".6" stop-color="#8a877f"/><stop offset=".78" stop-color="#494742"/>
            <stop offset=".92" stop-color="#bab7ac"/><stop offset="1" stop-color="#615e58"/>
          </linearGradient>
          <linearGradient id="vd-brass" x2=".9" y2=".5">
            <stop stop-color="#8e7250"/><stop offset=".32" stop-color="#f8dfb1"/>
            <stop offset=".62" stop-color="#af8e58"/><stop offset="1" stop-color="#604833"/>
          </linearGradient>
          <linearGradient id="vd-black">
            <stop stop-color="#151413"/><stop offset=".25" stop-color="#525354"/>
            <stop offset=".58" stop-color="#262628"/><stop offset="1" stop-color="#0d0d0e"/>
          </linearGradient>
        </defs>
        <g v-once transform="translate(1093 630) rotate(-4)" aria-hidden="true">
          <rect x="-37" y="-19" width="74" height="38" rx="11" fill="url(#vd-black)" stroke="#12100e" stroke-width="3" />
          <rect x="-33" y="-14" width="66" height="28" rx="7" fill="url(#vd-chrome)" />
          <rect x="-22" y="-14" width="44" height="28" rx="6" fill="#161512" />
        </g>
        <g transform="translate(1060 160)">
          <g v-once>
            <circle r="78" fill="#131312" stroke="#111" stroke-width="6" />
            <circle r="74" fill="url(#vd-chrome)" />
            <circle r="68" fill="#23221f" stroke="#101010" stroke-width="5" />
            <circle r="57" fill="none" stroke="#635e55" stroke-width="2" />
            <circle cx="-53" r="5" fill="#aaa79f" />
            <circle cx="53" r="5" fill="#aaa79f" />
          </g>
          <g class="vd-moving-arm" :style="{ transform: 'rotate(' + angle + 'deg)' }" data-vinyl-arm
            role="slider" tabindex="0" :aria-label="armHint" :aria-valuemin="0" :aria-valuemax="duration"
            :aria-valuenow="Math.round(progress * duration)" :aria-valuetext="clock(progress * duration)"
            @keydown.stop="armKey" @pointerdown.prevent="begin($event, 'arm')">
            <title>{{ armHint }}</title>
            <g class="vd-arm-metal" v-once>
              <path d="M0 -125 V430 Q0 481 -16 533 L-4 566" stroke="#0d0b09" stroke-width="29" fill="none" />
              <rect x="-13" y="-132" width="26" height="580" rx="12" fill="url(#vd-chrome)" />
              <rect x="-34" y="-137" width="68" height="69" rx="8" fill="url(#vd-black)" stroke="#171514" stroke-width="3" />
              <rect x="-34" y="-124" width="68" height="30" fill="url(#vd-chrome)" />
              <rect x="-34" y="-87" width="68" height="5" fill="url(#vd-brass)" />
              <rect x="-21" y="-30" width="42" height="160" rx="4" fill="url(#vd-black)" />
              <rect x="-21" y="114" width="42" height="11" fill="url(#vd-brass)" />
              <circle r="44" fill="url(#vd-chrome)" stroke="#201d18" stroke-width="5" />
              <circle r="32" stroke="url(#vd-brass)" stroke-width="5" fill="#242424" />
              <circle r="19" fill="url(#vd-chrome)" />
              <path d="M-10 0 H10" stroke="#353331" stroke-width="5" />
              <path d="M0 422 Q0 485 -15 532 L-4 569" stroke="#aaa79f" stroke-width="24" fill="none" />
              <path d="M-5 422 Q-5 485 -20 532 L-9 569" stroke="#ede6da" stroke-width="5" fill="none" />
              <g transform="rotate(-15 0 640)">
                <rect x="-20" y="517" width="40" height="39" rx="5" fill="url(#vd-chrome)" />
                <rect x="-20" y="542" width="40" height="9" fill="url(#vd-brass)" />
                <path d="M-20 554 H20 L30 578 V630 H-30 V578Z" fill="url(#vd-black)" stroke="#0d0c0b" stroke-width="4" />
                <path d="M22 570 H73 V579 H22" fill="url(#vd-chrome)" />
                <rect x="-21" y="607" width="42" height="33" rx="3" fill="url(#vd-brass)" />
                <circle cy="580" cx="-12" r="4" fill="#c7bda5" />
                <circle cy="580" cx="12" r="4" fill="#c7bda5" />
              </g>
            </g>
            <path class="vd-hit" d="M0 65V478L-10 630" stroke="transparent" stroke-width="82" fill="none" stroke-linecap="round" />
            <circle class="vd-hit" cy="595" r="79" fill="transparent" />
          </g>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.vd-deck {
  position: relative;
  width: min(86cqh, 44cqw, 690px);
  aspect-ratio: 1;
  container-type: inline-size;
  color: #fff6e7;
}
.vd-sleeve, .vd-disc, .vd-hit { touch-action: none; -webkit-user-select: none; }
.vd-sleeve { cursor: ew-resize; transition: translate .26s cubic-bezier(.18,.9,.23,1.25); }
.vd-sleeve.is-swiping { transition: none; cursor: grabbing; }

.vd-sleeve {
  position: absolute;
  transform: rotate(-6deg);
  background: linear-gradient(115deg, #fff9ec, #e7e1d4 64%, #b9ad99);
  border-radius: 0.7%;
  box-shadow: 0 1px 0 #a1988b, 0 3px 0 #6a6459, 0 5px 9px #0005, 0 30px 50px #0006;
  overflow: hidden;
}

.vd-sleeve::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, #fff7, #0003 0.6%, #fff4 1.2%, transparent 2.2%),
    linear-gradient(125deg, #fff2, transparent 34%, #10090725);
  box-shadow: inset 0 1px 1px #ffffffbf;
}

.vd-face { position: absolute; inset: 0; background: inherit; }
.vd-cover-leave-active {
  z-index: 1;
  pointer-events: none;
  transition: opacity v-bind("coverFadeMs + 'ms'") ease-in-out;
}
.vd-cover-leave-to { opacity: 0; }

.vd-print {
  position: absolute;
  inset: 4.3% 4.3% 21%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: radial-gradient(ellipse at 26% 10%, var(--stage-accent), transparent 80%),
    linear-gradient(145deg, var(--stage-fluid-1), #15141a);
}

.vd-deck img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  min-height: 0;
  min-width: 0;
}

.vd-imprint {
  position: absolute;
  inset: 79% 21% 0 5%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  color: #26231f;
}

.vd-imprint h2 {
  font-size: clamp(16px, 5.9cqw, 38px);
  letter-spacing: -0.034em;
  font-weight: 700;
  line-height: 1.25;
}

.vd-imprint p {
  font-size: clamp(11px, 3.4cqw, 21px);
  opacity: .76;
  line-height: 1.35;
  margin-top: .6cqw;
}

.vd-platter {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
}

.vd-disc {
  --vd-rim: inset 1px 1px 2px #ffffff90, inset -2px -2px 4px #000;
  display: block;
  position: absolute;
  inset: 0;
  width: 100%;
  border-radius: 50%;
  overflow: hidden;
  background: radial-gradient(circle closest-side, #080809 88%, #201f1f 97%, #070708 98%);
  border: 1px solid #827b73;
  box-shadow: var(--vd-rim),
    -4px 12px 22px #0007, 0 24px 44px #0008, -2px 4px 6px #000a;
  pointer-events: auto;
  cursor: grab;
}
/* Fade the broad cast shadow before the sleeve clips the disc. */
.vd-deck:not(.is-still) .vd-disc { transition: box-shadow 380ms ease; }
.is-changing .vd-disc { box-shadow: var(--vd-rim), 0 3px 6px #0006; }
.vd-disc.is-held, .is-lifted .vd-hit { cursor: grabbing; }
.vd-disc:not(.is-held) .vd-label { cursor: pointer; pointer-events: auto; }
.vd-time {
  position: absolute;
  inset: 33%;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: radial-gradient(circle, #110d0ac9 5%, #130e0ae0);
  box-shadow: inset 0 0 0 1px #f6ddaf75;
  font-variant-numeric: tabular-nums;
  font-size: clamp(13px, 6cqw, 35px);
  font-weight: 600;
  letter-spacing: .02em;
  color: #fff0da;
  pointer-events: none;
}
.vd-time small { font-size: .68em; opacity: .8; }

.vd-disc:focus-visible { outline: 2px solid #ffe2b2; outline-offset: 5px; }

.vd-grooves,
.vd-pressing,
.vd-label,
.vd-spindle {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
}

.vd-grooves {
  inset: 1%;
  background:
    repeating-radial-gradient(circle closest-side, #08080b55 0 0.7px, #fff1 1.1px, #0005 1.9px, transparent 2.5px),
    radial-gradient(circle closest-side, #060607 37%, #0000 40% 50%, #0008 51%, #fff1 51.4%, #0000 52% 63%, #0009 64%, #0000 64.9% 79%, #0009 80%, #0000 81% 96%, #111 97%),
    conic-gradient(from 12deg, #0a0a0c, #28282b 29deg, #09090b 60deg, #151519 99deg, #535051 123deg,
      #252322 130deg, #373632 134deg, #101012 158deg, #0b0b0c 190deg, #303036 216deg,
      #0b0b0d 242deg, #1e1d20 279deg, #68645f 304deg, #272626 312deg, #423e3d 318deg, #0a0a0c 348deg);
}

.vd-pressing {
  inset: 0;
  animation: vd-turn 22s linear infinite paused;
  background: conic-gradient(from 17deg, transparent, #fff1 20deg, transparent 70deg, #0002, transparent);
}

.vd-disc.is-spinning .vd-pressing { animation-play-state: running; }

.vd-label {
  inset: 33%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--stage-fluid-1);
  box-shadow: 0 0 0 1px #000, 0 0 0 .55cqw #191817, 0 0 0 .68cqw #44403d, 0 0 0 1.4cqw #0a090a;
}

.vd-label::after {
  content: '';
  position: absolute;
  inset: 6%;
  border-radius: 50%;
  border: 1px solid #fff5;
}

.vd-spindle {
  inset: 48.4%;
  background: radial-gradient(circle at 30% 20%, #fff9da, #b8b3a9 45%, #383733 80%);
  box-shadow: 0 0 0 2px #161513, 1px 3px 4px #0008;
}

.vd-arm {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  filter: drop-shadow(.55cqw 1.2cqw .78cqw #000a);
}

.vd-moving-arm {
  transform-box: view-box;
  transform-origin: 0 0;
  transition: transform 640ms cubic-bezier(.25,.8,.3,1);
}
.vd-hit { pointer-events: all; cursor: grab; }
.vd-moving-arm:focus-visible { outline: none; }
.vd-moving-arm:focus-visible .vd-arm-metal, .vd-moving-arm:hover .vd-arm-metal {
  filter: drop-shadow(0 0 6px #ffe0a996);
}
.vd-arm { transition: filter .22s; }
.is-lifted .vd-arm { filter: drop-shadow(1cqw 2.3cqw 1.2cqw #000b); }
.is-changing .vd-moving-arm { transition-duration: 380ms; }
.is-lifted .vd-moving-arm, .vd-deck:has(.vd-disc.is-held) .vd-moving-arm { transition: none; }

@keyframes vd-turn { to { transform: rotate(360deg); } }

.vd-deck.is-still .vd-pressing { animation: none; }
.vd-deck.is-still .vd-moving-arm { transition: none; }
.vd-deck.is-still .vd-sleeve, .vd-deck.is-still .vd-arm { transition: none; }
@media (prefers-reduced-motion: reduce) {
  .vd-pressing { animation: none; }
  .vd-moving-arm { transition: none; }
}
</style>
