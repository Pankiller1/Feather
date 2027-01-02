<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue';
import { Icon } from '@iconify/vue';
import previous from '@iconify/icons-tabler/chevron-left';
import next from '@iconify/icons-tabler/chevron-right';
import x from '@iconify/icons-tabler/x';
import back from '@iconify/icons-tabler/arrow-back-up';
import EchoLeaf from './EchoLeaf.vue';
import { travelFrames, turnFrames } from './motion';
import { useEchoText, pad } from './presentation';
import type { EchoEdition } from './report';
import type { useReplayCatalog } from '../useReplayCatalog';
import { theme } from './art';

const props = defineProps<{
  edition: EchoEdition; sample: boolean; catalog: ReturnType<typeof useReplayCatalog>;
  cover: string; origin: HTMLElement; start: number; nested: boolean; phone?: boolean; motion?: boolean;
}>();
const emit = defineEmits<{ close: []; month: [id: string]; back: [] }>();
const { t, tr, title, name } = useEchoText();
const palette = computed(() => theme(props.edition.id));
const overlay = ref<HTMLElement>();
const deck = ref<HTMLElement>();
const index = ref(props.start);
const turns = ref<number[]>([]);
const busy = ref(true);
const last = computed(() => props.edition.pages.length-1);
let closing = false;
let queuedClose = false;
let disposed = false;
let touch: { x: number; y: number } | undefined;
let wheelTime = 0;
const reduced = () => (props.phone && !props.motion) || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !deck.value?.animate;

async function move(closingDeck: boolean, duration: number, spin: boolean) {
  if (!deck.value || !overlay.value || reduced()) return;
  const stops = travelFrames(props.origin.getBoundingClientRect(), deck.value.getBoundingClientRect(), spin, closingDeck);
  const opts: KeyframeAnimationOptions = { duration, easing: spin ? 'cubic-bezier(.4,0,.2,1)' : 'cubic-bezier(.35,.12,.65,.88)' };
  const backdrop = overlay.value.querySelector<HTMLElement>('.shade')!;
  const fade = backdrop.animate({ opacity: closingDeck ? [1,0] : [0,1] }, opts);
  const travel = deck.value.animate(stops, opts);
  await Promise.allSettled([fade.finished,travel.finished]);
}

// Several sheets can be in flight together when the edition is put away.
async function fold(target: number, rewind = false, cadence = 0) {
  const from = index.value;
  const direction = target > from ? 1 : -1;
  if (!reduced()) turns.value = rewind ? Array.from({length:from},(_,i) => from-i) : [from];
  index.value = target;
  await nextTick();
  if (!deck.value || !turns.value.length) return;
  const width = deck.value.offsetWidth;
  const frames = turnFrames(direction, width, (window.innerWidth-width)/2, rewind, (window.innerHeight-deck.value.offsetHeight)/2);
  const animations: Animation[] = [];
  for (const [i,layer] of turns.value.entries()) {
    const sheet = deck.value.querySelector<HTMLElement>('[data-sheet="'+layer+'"]')!;
    const opts: KeyframeAnimationOptions = {duration:rewind?300:props.phone?490:760, delay:i*cadence, fill:'both'};
    animations.push(sheet.animate(frames.map(({offset, transform, zIndex}) =>
      ({offset, transform, zIndex:zIndex==='2'?String(20-i):'0'})),opts));
    const light = frames.map(f => ({offset:f.offset,opacity:f.light}));
    animations.push(sheet.querySelector('.light')!.animate(light,opts));
    const edge = frames.find(f=>f.zIndex==='0')!.offset;
    animations.push(sheet.querySelector('.print')!.animate([
      {opacity:1,offset:edge-.016},{opacity:0,offset:edge},{opacity:0,offset:1},
    ],opts));
  }
  await Promise.allSettled(animations.map(a=>a.finished));
  turns.value = [];
}
function idle() {
  busy.value = false;
  if (queuedClose && !disposed) void close();
}
async function turn(target: number) {
  if (busy.value || target<0 || target>last.value || target===index.value) return;
  busy.value = true;
  overlay.value?.focus({preventScroll:true});
  await fold(target);
  idle();
}
async function close() {
  if (closing || disposed) return;
  if (busy.value) { queuedClose = true; return; }
  closing = true;
  busy.value = true;
  if (props.phone) {
    if (props.nested) return emit('back');
    await move(true,240,false);
    if (!disposed) emit('close');
    return;
  }
  if (props.nested) props.origin.scrollIntoView({block:'nearest',behavior:'instant'});
  const depth = index.value;
  const cadence = Math.min(155,Math.max(112,Math.round(630/Math.max(1,depth))));
  const duration = depth ? (depth-1)*cadence+375 : 675;
  await Promise.all([move(true,duration,!depth), depth ? fold(0,true,cadence) : null]);
  if (!disposed) emit('close');
}
defineExpose({ close });
function key(e: KeyboardEvent) {
  if (props.phone && overlay.value?.closest('[inert]')) return;
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key==='Tab') {
    const buttons = Array.from(overlay.value!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).filter(b=>!b.closest('[inert]'));
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(current + (e.shiftKey ? -1 : 1) + buttons.length)%buttons.length].focus();
  } else if (e.key==='Escape') void close();
  else if (e.key==='ArrowRight') void turn(index.value+1);
  else if (e.key==='ArrowLeft') void turn(index.value-1);
  else if (e.key==='Home') void turn(0);
  else if (e.key==='End') void turn(last.value);
  else return;
  e.preventDefault();
  e.stopPropagation();
}
function swipe(e: TouchEvent) {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX-touch.x;
  const dy = e.changedTouches[0].clientY-touch.y;
  touch = undefined;
  if (Math.abs(dx)>36 && Math.abs(dx)>Math.abs(dy)*1.4) {
    e.preventDefault();
    void turn(index.value+(dx<0?1:-1));
  }
}
function wheel(e: WheelEvent) {
  if (Math.abs(e.deltaX)<Math.abs(e.deltaY) || Math.abs(e.deltaX)<3) return;
  e.preventDefault();
  const at = performance.now();
  if (at-wheelTime>220 && Math.abs(e.deltaX)>6) void turn(index.value+(e.deltaX>0?1:-1));
  wheelTime = at;
}
function tap(e: MouseEvent) {
  if ((e.target as Element).closest('button,.ending')) return;
  if (index.value===last.value) return;
  void turn(index.value+1);
}
onMounted(async () => {
  document.addEventListener('keydown',key,true);
  overlay.value?.focus({preventScroll:true});
  if (!props.nested && !props.start) await move(false,props.phone?300:770,!props.phone);
  idle();
});
onBeforeUnmount(() => {
  disposed=true;
  document.removeEventListener('keydown',key,true);
  overlay.value?.getAnimations?.({subtree:true}).forEach(a=>a.cancel());
});
</script>

<template>
  <Teleport to="body" :disabled="phone">
    <div ref="overlay" class="echo-viewer" :class="{moving:busy,handset:phone}" role="dialog" aria-modal="true" :aria-label="name(edition.id)" tabindex="-1"
      :style="{'--echo-paper':palette.paper,'--echo-bg':palette.bg,'--echo-ink':palette.ink,'--echo-accent':palette.accent}"
      @wheel="wheel">
      <div class="shade" @click="close"></div>
      <button class="round exit" type="button" :aria-label="t('common.close')" @click="close"><Icon :icon="x" /></button>
      <button v-if="nested" class="return" type="button" :disabled="busy" @click="emit('back')">
        <Icon :icon="back" />{{ tr('返回年报','返回年報','Back to year') }}
      </button>
      <div class="stage">
        <button class="round" type="button" :disabled="busy || !index" :aria-label="tr('上一页','上一頁','Previous page')" @click="turn(index-1)"><Icon :icon="previous" /></button>
        <div ref="deck" class="deck" :class="{still:!busy, reverse:turns[0]<index}" @click="tap"
          @touchcancel="touch=undefined" @touchstart.passive="touch=$event.touches.length===1?{x:$event.touches[0].clientX,y:$event.touches[0].clientY}:undefined" @touchend="swipe">
          <div v-for="layer in [index,...turns]" :key="layer" :data-sheet="layer" class="sheet"
            :inert="busy || layer!==index" :aria-hidden="layer!==index" :class="{departing:layer!==index}">
            <div class="print">
              <EchoLeaf :index="layer" :edition="edition" :catalog="catalog" :cover="cover" :sample="sample"
                @month="emit('month',$event)" />
            </div>
            <div class="light"></div>
          </div>
        </div>
        <button class="round" type="button" :disabled="busy || index===last" :aria-label="tr('下一页','下一頁','Next page')" @click="turn(index+1)"><Icon :icon="next" /></button>
      </div>
      <slot v-if="index===last && !sample && !busy" />
      <nav :aria-label="name(edition.id)" :class="{above:index===last && !sample}">
        <span v-if="sample">{{ tr('示例','範例','Demo') }}</span>
        <span aria-live="polite">{{ pad(index+1) }} / {{ pad(last+1) }}</span>
        <button v-for="(p,k) in edition.pages" :key="p" type="button" :aria-label="title(p)" :title="title(p)"
          :aria-current="k===index?'page':undefined" @click="turn(k)"><i></i></button>
      </nav>
    </div>
  </Teleport>
</template>

<style scoped>
.echo-viewer { position:fixed; inset:0; display:grid; place-items:center; z-index:96; isolation:isolate; color:#fff; overflow:hidden; outline:none; user-select:none; -webkit-user-select:none; }
.shade { position:absolute; inset:0; background:#0c0c12bc; backdrop-filter:blur(12px); }
.stage { display:flex; align-items:center; gap:clamp(8px,2vw,32px); pointer-events:none; }
.deck { width:min(48.25vh,calc(56.25vh - 58.5px),calc(100vw - 118px)); aspect-ratio:9/16; isolation:isolate; position:relative; border-radius:14px; pointer-events:auto; touch-action:pan-y; }
.deck.still { box-shadow:0 2px #ffffff8a,0 4px #17141a61,0 19px 70px #0005; }
.sheet,.print,.light { position:absolute; inset:0; border-radius:inherit; overflow:hidden; }
.sheet { z-index:1; container-type:inline-size; background:var(--echo-bg); box-shadow:0 9px 28px #0003; }
.print { background:var(--echo-paper); }
.departing { pointer-events:none; }
.departing :deep(*) { animation:none!important; }
.light { opacity:0; pointer-events:none; background:linear-gradient(90deg,#fff4,transparent 52%,#0006); }
.reverse .light { transform:scaleX(-1); }
.round,.return,nav button { display:grid; place-items:center; border:none; padding:0; border-radius:100px; background:#ffffff22; color:white; cursor:pointer; pointer-events:auto; }
.round { width:40px; height:40px; font-size:24px; z-index:2; }
.round:disabled { opacity:.3; cursor:default; }
.moving nav,.moving .stage>.round { opacity:0; pointer-events:none; }
.round,nav { transition:opacity .12s ease; }
.deck { z-index:3; }
.exit,.return { position:absolute; top:42px; right:24px; z-index:4; }
.return { left:24px; right:auto; display:flex; gap:6px; padding:9px 14px; font-size:13px; }
nav { position:absolute; bottom:0; height:6vh; min-height:24px; display:flex; align-items:center; font-size:12px; font-variant-numeric:tabular-nums; }
nav span { padding-right:10px; white-space:nowrap; }
nav.above { top:0; bottom:auto; }
nav button { width:17px; height:22px; background:none; }
nav button i { width:6px; height:6px; border-radius:8px; background:#ffffff66; }
nav button[aria-current] i { width:14px; background:white; }
html:not(.phone-ui) .round:enabled:hover,html:not(.phone-ui) .return:hover,html:not(.phone-ui) nav button:hover i { background:#ffffff55; }
@media (max-width:660px) { .return { left:8px; font-size:0; padding:8px; gap:0; } .return svg { font-size:20px; } .exit { right:8px; } }
.handset { position:absolute; padding:var(--safe-top) 0 var(--safe-bottom); }
.handset .shade { background:#181920; backdrop-filter:none; }
.handset .sheet { contain:paint; }
.handset .stage>.round { display:none; }
.handset .deck { width:min(calc(100vw - 28px),calc((100vh - var(--safe-top) - var(--safe-bottom) - 130px) * .5625)); }
.handset .exit,.handset .return { top:calc(var(--safe-top) + 9px); }
.handset .exit { right:14px; }
.handset nav { bottom:var(--safe-bottom); height:58px; }
.handset nav.above { top:var(--safe-top); bottom:auto; }
.handset nav button { width:min(5vw,20px); height:40px; }
.handset nav.above button { width:min(3.6vw,18px); }
.handset nav span { padding-right:6px; }
@media (orientation:landscape) {
  .handset .deck { width:calc((100vh - var(--safe-top) - var(--safe-bottom) - 76px) * .5625); }
  .handset .stage { margin-bottom:50px; }
  .handset nav { height:50px; }
  .handset nav.above { display:none; }
}
</style>
