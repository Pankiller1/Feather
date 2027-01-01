<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import locate from '@iconify/icons-tabler/current-location';
import search from '@iconify/icons-tabler/search';
import save from '@iconify/icons-tabler/playlist-add';
import clear from '@iconify/icons-tabler/trash';
import remove from '@iconify/icons-tabler/x';
import pin from '@iconify/icons-tabler/player-skip-forward';
import grip from '@iconify/icons-tabler/grip-vertical';
import music from '@iconify/icons-tabler/music';
import { useUiStore } from '@/stores/ui';
import { usePlayerStore } from '@/stores/player';
import { echoSystem } from '@/native/echoSystem';
import { queueMatches, queueWindow, ROW_HEIGHT, timeLeft } from './queue';

const emit = defineEmits<{ select: [index: number] }>();
const ui = useUiStore();
const player = usePlayerStore();
const view = ref<HTMLElement>();
const field = ref<HTMLInputElement>();
const top = ref(0);
const height = ref(600);
const searchOpen = ref(false);
const confirming = ref(false);
const term = ref('');
const order = computed(() => player.queueOrder);
const cursor = computed(() => order.value.indexOf(player.currentIndex));
const filtered = computed(() => queueMatches(order.value, player.queue, term.value));
const upcoming = computed(() => player.playMode === 'repeat-one' ? 0 :
  order.value.slice(cursor.value + 1).reduce((total, i) => total + (player.queue[i]?.duration || 0), 0));
const remaining = computed(() => timeLeft((upcoming.value +
  Math.max(0, player.durationMs - player.currentTimeMs) / 1000) / player.playbackSpeed));
const repeat = computed(() => player.playMode === 'repeat-one');
const canDrag = (pos: number) => !term.value.trim() && (player.playMode !== 'shuffle' || pos > cursor.value);
function center() {
  const el = view.value;
  if (!el) return;
  height.value = el.clientHeight;
  const pos = filtered.value.indexOf(player.currentIndex);
  el.scrollTop = Math.max(0, (pos + .5) * ROW_HEIGHT - height.value / 2);
  top.value = el.scrollTop;
}
function back() {
  if (confirming.value) confirming.value = false;
  else if (searchOpen.value) { searchOpen.value = false; term.value = ''; void nextTick(center); }
  else return false;
  return true;
}
defineExpose({ back });
async function find() {
  if (searchOpen.value) { back(); return; }
  confirming.value = false;
  searchOpen.value = true;
  await nextTick();
  field.value?.focus();
}
function undo(message: string) {
  ui.showToast(message, 4800, { actionLabel:'撤销', onAction:() => {
    if (player.canUndoQueueEdit) void player.undoQueueEdit();
    else ui.showToast('播放队列已更新');
  } });
}
function drop(index: number) {
  player.removeFromQueue(index);
  undo('已移出队列');
}
function keepCurrent() {
  confirming.value = false;
  player.clearUpcoming();
  undo('已保留当前歌曲，播完停止');
}

const from = ref(-1);
const to = ref(-1);
const y = ref(0);
const swipeIndex = ref(-1);
const slide = ref(0);
const visible = computed(() => {
  const indices = queueWindow(filtered.value.length, top.value, height.value);
  if (from.value >= 0 && !indices.includes(from.value)) indices.push(from.value);
  return indices.map(pos => {
    const index = filtered.value[pos];
    return { pos, index, song: player.queue[index] };
  });
});
function position(pos: number) {
  if (from.value === pos) return y.value;
  if (from.value < pos && pos <= to.value) return (pos - 1) * ROW_HEIGHT;
  if (from.value > pos && pos >= to.value) return (pos + 1) * ROW_HEIGHT;
  return pos * ROW_HEIGHT;
}
let hold: ReturnType<typeof setTimeout> | undefined;
let pointer: number | undefined;
let startX = 0, startY = 0, finger = 0, offset = 0, frame = 0;
let blocked = false;
function dragStep() {
  const el = view.value;
  if (!el || from.value < 0) return;
  const local = finger - el.getBoundingClientRect().top;
  const edge = 42;
  if (local < edge) el.scrollTop -= Math.min(14, (edge - local) / 3);
  if (local > el.clientHeight - edge) el.scrollTop += Math.min(14, (local - el.clientHeight + edge) / 3);
  top.value = el.scrollTop;
  const min = player.playMode === 'shuffle' ? cursor.value + 1 : 0;
  y.value = Math.max(min * ROW_HEIGHT, Math.min((order.value.length - 1) * ROW_HEIGHT, local + el.scrollTop - offset));
  to.value = Math.round(y.value / ROW_HEIGHT);
  frame = requestAnimationFrame(dragStep);
}
function start(e: PointerEvent, pos: number) {
  if (!e.isPrimary || e.button !== 0 || pointer !== undefined || !view.value) return;
  const target = e.target as Element;
  blocked = false;
  if (target.closest('.op')) return;
  pointer = e.pointerId;
  startX = e.clientX;
  startY = finger = e.clientY;
  swipeIndex.value = pos;
  offset = startY - (e.currentTarget as HTMLElement).getBoundingClientRect().top;
  if (!canDrag(pos)) return;
  hold = setTimeout(() => {
    if (pointer === undefined || !view.value) return;
    blocked = true;
    view.value.setPointerCapture(pointer);
    from.value = to.value = pos;
    echoSystem.haptic('medium');
    dragStep();
  }, 330);
}
function move(e: PointerEvent) {
  if (pointer !== e.pointerId) return;
  finger = e.clientY;
  if (from.value >= 0) return;
  const dx = e.clientX - startX, dy = finger - startY;
  if (Math.abs(dx) + Math.abs(dy) < 8 && !blocked) return;
  clearTimeout(hold);
  if (!blocked && Math.abs(dy) > Math.abs(dx)) { cancel(); return; }
  blocked = true;
  slide.value = Math.min(0, Math.max(-112, dx));
}
function cancel() {
  clearTimeout(hold);
  cancelAnimationFrame(frame);
  pointer = undefined;
  swipeIndex.value = from.value = to.value = -1;
  slide.value = 0;
}
function finish(e: PointerEvent) {
  if (pointer !== e.pointerId) return;
  if (from.value >= 0) { finger = e.clientY; cancelAnimationFrame(frame); dragStep(); }
  const a = from.value, b = to.value, index = filtered.value[swipeIndex.value];
  const deleting = slide.value <= -75;
  cancel();
  if (a >= 0 && a !== b) {
    player.reorderPlaybackItem(a, b);
    echoSystem.haptic('selection');
  }
  else if (deleting && index !== undefined) drop(index);
}
function guardClick(e: MouseEvent) {
  if (blocked && e.detail) { e.preventDefault(); e.stopPropagation(); }
  blocked = false;
}
function measure() { if (view.value) height.value = view.value.clientHeight; }
let observer: ResizeObserver | undefined;
onMounted(() => {
  center();
  if (view.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(view.value);
  }
});
onBeforeUnmount(() => { observer?.disconnect(); cancel(); });
watch([order, term], cancel);
watch(term, value => {
  if (!value) center();
  else if (view.value) top.value = view.value.scrollTop = 0;
}, { flush:'post' });
watch([() => player.currentSong, () => player.playMode], () => { if (!term.value) center(); }, { flush:'post' });
</script>

<template>
  <div class="queue" :inert="!!ui.addToPlaylistSongs || ui.loginModalOpen">
    <div class="stats">
      <button aria-label="定位当前歌曲" @click="term = ''; nextTick(center)">
        <Icon :icon="locate" />{{ cursor + 1 }} / {{ order.length }}
      </button>
      <span>{{ repeat ? '本曲' : '剩余' }} {{ remaining }}</span>
    </div>
    <div v-if="confirming" class="ask">
      <span>只保留当前歌曲，播完停止？</span>
      <button @click="confirming = false">取消</button><button @click="keepCurrent">确认</button>
    </div>
    <div v-else class="tools">
      <button :aria-pressed="searchOpen" @click="find"><Icon :icon="search"/>搜索</button>
      <button @click="ui.addToPlaylistSongs = order.map(i => player.queue[i])"><Icon :icon="save"/>保存为歌单</button>
      <button :disabled="order.length < 2" @click="confirming = true"><Icon :icon="clear"/>清空待播</button>
    </div>
    <input v-if="searchOpen" ref="field" v-model="term" type="search" placeholder="搜索歌曲、歌手或专辑"
      aria-label="搜索播放队列" enterkeyhint="search" @keydown.enter="field?.blur()" />
    <div ref="view" class="scroll" :class="{ moving: from >= 0 }" @scroll.passive="top = view!.scrollTop"
      @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture.self="e => { if (pointer === e.pointerId) cancel(); }"
      @touchmove="e => { if (from >= 0 && e.cancelable) e.preventDefault(); }" @click.capture="guardClick" @contextmenu.prevent>
      <div v-if="!filtered.length" class="empty">队列中没有匹配的歌曲</div>
      <div :style="{ height: filtered.length * ROW_HEIGHT + 'px', position:'relative' }">
        <div v-for="{ pos, index, song } in visible" :key="index" class="row"
          :class="{ lifted: from === pos, current: index === player.currentIndex }"
          :style="{ height: ROW_HEIGHT + 'px', transform:'translate3d(0,' + position(pos) + 'px,0)' }"
          @pointerdown="start($event, pos)">
          <div v-if="swipeIndex === pos && slide < 0" class="delete">{{ slide <= -75 ? '松开移出' : '移出' }}</div>
          <div class="line" :style="{ transform:'translateX(' + (swipeIndex === pos ? slide : 0) + 'px)' }">
            <button class="track" :aria-current="index === player.currentIndex" @click="emit('select', index)">
              <span class="art"><Icon :icon="music" />
                <img v-if="song.coverUrl" :key="song.coverUrl" :src="song.coverUrl" alt="" draggable="false" @error="($event.target as HTMLImageElement).hidden = true" />
              </span>
              <span class="name"><b>{{ song.title }}</b>
                <small><em v-if="index === player.currentIndex">当前播放</em><em v-else-if="!repeat && index === order[cursor + 1]">下一首</em>{{ song.artist }}</small>
              </span>
            </button>
            <button v-if="index !== player.currentIndex" class="op" aria-label="下一首播放" @click="player.moveQueueItemNext(index)"><Icon :icon="pin" /></button>
            <button class="op" aria-label="移出队列" @click="drop(index)"><Icon :icon="remove" /></button>
            <span v-if="!term.trim()" class="grip" :class="{ locked: !canDrag(pos) }" aria-label="长按拖动排序"><Icon :icon="grip" /></span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.queue { display:flex; flex-direction:column; min-height:0; flex:1 1 auto; }
.stats,.tools,.ask,.line,button { display:flex; align-items:center; }
.stats { gap:12px; color:var(--text-secondary); font-size:13px; font-variant-numeric:tabular-nums; margin-top:-10px; }
.stats button { gap:5px; height:38px; color:var(--ink); font-weight:600; }
.stats svg { font-size:17px; }
.tools,.ask { gap:5px; margin:0 0 9px; font-size:13px; }
.tools button { flex:1; background:var(--bg-subtle); border-radius:13px; gap:4px; font-weight:550; min-height:43px; justify-content:center; white-space:nowrap; }
.tools button:nth-child(2) { flex:1.25; }
.tools button[aria-pressed=true] { background:var(--accent); color:var(--accent-fg); }
.tools svg { font-size:16px; }
button:disabled { opacity:.42; }
.ask span { flex:1; }
.ask button { color:var(--ink); height:43px; justify-content:center; min-width:42px; }
.ask button:last-child { color:#e34854; }
input { background:var(--bg-subtle); font-size:16px; padding:0 13px; min-height:44px; border-radius:13px; margin-bottom:10px; }
.scroll { min-height:0; overflow:auto; overscroll-behavior:contain; margin:0; flex:1 1 auto; overflow-anchor:none; user-select:none; touch-action:pan-y; }
.empty { text-align:center; padding-top:40px; color:var(--text-secondary); font-size:14px; }
.row { position:absolute; inset:0 0 auto; overflow:hidden; border-radius:14px; }
.moving .row { transition:transform .15s; }
.moving .lifted { z-index:1; box-shadow:0 5px 22px #1113; transition:none; }
.delete { position:absolute; inset:0; background:#da334c; color:white; display:flex; justify-content:flex-end; align-items:center; padding-right:12px; font-size:13px; }
.line { position:relative; height:100%; padding-left:6px; }
.current .line { background:rgba(var(--accent-rgb),.12); }
.delete + .line,.lifted .line { background:var(--lg-sheet-bg); }
.track { text-align:left; flex:1; height:100%; min-width:0; gap:11px; }
.name { min-width:0; }
b,small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
b { font-size:15px; font-weight:550; }
small { color:var(--text-secondary); font-size:12px; margin-top:3px; }
.current b,em { color:var(--ink); font-style:normal; font-weight:650; }
em { margin-right:6px; }
.art { position:relative; display:grid; place-items:center; flex:none; width:44px; height:44px; border-radius:10px; overflow:hidden; background:var(--bg-subtle); }
img { position:absolute; inset:0; object-fit:cover; width:100%; height:100%; }
.op,.grip { display:grid; place-items:center; width:40px; height:48px; font-size:20px; color:var(--text-secondary); }
.grip { width:27px; touch-action:none; color:var(--text-tertiary); }
.locked { visibility:hidden; }
@media(max-width:350px) { .tools svg { display:none; } .track { gap:7px; } .op { width:36px; } }
</style>
