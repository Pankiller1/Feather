<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { emitTo, listen } from '@tauri-apps/api/event';
import { Menu } from '@tauri-apps/api/menu';
import { isDesktopRuntime, tauriInvoke } from '@/platform/runtime';
import { tauriPlayerBridge } from '@/platform/tauriBridges';
import { commandEvent, neutralCues, reactionEvent, statusEvent, sizes, petSettings, type CompanionStatus, type PetCommand } from './companion';
import { announcementEvent, featherReadyEvent, flightEvent, flightTimingEvent, type FlightTiming, type Announcement, type Flight } from './companion';
import { flightEnd, pluck } from './flight';
import type { SongReaction } from './motion';
import { petTaps, volumeWheel } from './gestures';
import { LiveMotion } from './liveMotion';
import XiaoyuCharacter from './XiaoyuCharacter.vue';

const now = () => performance.now() / 1000;
const motion = new LiveMotion(now());
const liveFrame = (seed: number) => {
  const frame = motion.frame(now(), seed);
  if (flight && !reduced.matches) frame.pose = pluck(frame.pose, (Date.now() - flight.start) / 1000, flight.below);
  return frame;
};
const native = isDesktopRuntime();
const status = shallowRef<CompanionStatus>({
  ...neutralCues, settings: petSettings(), playing: false, hidden: false, locale: 'zh-CN',
});
const dragging = ref(false);
const volume = ref<number>();
let volumeTimer: ReturnType<typeof setTimeout> | undefined;
let holdTimer: ReturnType<typeof setTimeout> | undefined;
let press: { id: number; grabX: number; grabY: number; x: number; y: number; time: number } | undefined;
let menu: Menu | undefined;
const unlisten: Array<() => void> = [];
let disposed = false;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

let flight: Flight | undefined;
let flightTimer: ReturnType<typeof setTimeout> | undefined;
let request = 0;
let opening = false;

function dismiss() {
  if (!flight && !opening) return;
  request++;
  opening = false;
  flight = undefined;
  clearTimeout(flightTimer);
  void emitTo('xiaoyu-feather', flightEvent, null).catch(() => {});
  void tauriInvoke('echo_sys_xiaoyu_feather', { show: false }).catch(() => {});
}

function scheduleDismissal({ id, end }: FlightTiming) {
  // A previous track may finish measuring after the next skip.
  if (!flight || flight.id !== id || request !== id || !Number.isFinite(end)) return;
  flight.end = end;
  clearTimeout(flightTimer);
  flightTimer = setTimeout(dismiss, Math.max(0, end - Date.now()));
}

async function announce(song: Announcement) {
  const { hidden, settings } = status.value;
  if (hidden || dragging.value || settings.quiet || !settings.announce) return;
  const id = ++request;
  clearTimeout(flightTimer);
  opening = true;
  try {
    const [x, y, below] = await tauriInvoke<[number, number, boolean]>('echo_sys_xiaoyu_feather', { show: true });
    if (id !== request) return;
    const time = Date.now();
    const start = flight && time < flight.end ? flight.start : time;
    flight = { ...song, id, size: settings.size, x, y, below, start, trackStart: time, end: flightEnd(time, []) };
    scheduleDismissal(flight);
    await emitTo('xiaoyu-feather', flightEvent, flight);
  } catch {
    if (id === request) {
      dismiss();
      motion.react('switch', now());
    }
  } finally {
    if (id === request) opening = false;
  }
}

function send(command: PetCommand) {
  if (native) void emitTo('main', commandEvent, command).catch(() => {});
}
const taps = petTaps(shy => motion.touch(now(), shy), () => send('toggle'));
const volumeStep = volumeWheel();
function sync() {
  const s = status.value;
  motion.sync(s, s.hidden || s.settings.quiet || reduced.matches, now());
  if (s.hidden || s.settings.clickThrough) {
    cancel();
    motion.gaze();
  }
}
onMounted(async () => {
  reduced.addEventListener('change', sync);
  if (!native) return;
  const subscribe = async (listener: Promise<() => void>) => {
    const off = await listener;
    if (disposed) off();
    else unlisten.push(off);
  };
  await Promise.all([
    subscribe(listen<CompanionStatus>(statusEvent, ({ payload }) => {
      if (payload.hidden || payload.settings.quiet || !payload.settings.announce ||
          payload.settings.size !== status.value.settings.size) dismiss();
      status.value = payload;
      if (volume.value !== undefined) volume.value = payload.volume;
      sync();
    }, { target: 'xiaoyu' })),
    subscribe(listen<FlightTiming>(flightTimingEvent, ({ payload }) => scheduleDismissal(payload), { target: 'xiaoyu' })),
    subscribe(listen(featherReadyEvent, () => {
      if (flight && flight.end > Date.now()) void emitTo('xiaoyu-feather', flightEvent, flight).catch(() => {});
    }, { target: 'xiaoyu' })),
    subscribe(listen<Announcement>(announcementEvent, ({ payload }) => void announce(payload), { target: 'xiaoyu' })),
    subscribe(listen<SongReaction>(reactionEvent, ({ payload }) => {
      if (!status.value.hidden) motion.react(payload, now());
    }, { target: 'xiaoyu' })),
    subscribe(tauriPlayerBridge.onTimeUpdate(ev => {
      if (!status.value.hidden) motion.meter(ev, now());
    })),
    subscribe(tauriPlayerBridge.onStateChange(ev => {
      motion.playback(ev.isPlaying && !ev.ended && !ev.isBuffering, now(), ev.trackSeq);
    })),
  ]);
  if (!disposed) send('ready');
});

// At most one native move in flight. Always finish with a final clamped drop.
let moving = false;
let pending: { grabX: number; grabY: number; finish: boolean } | undefined;
async function moveWindow(finish: boolean) {
  if (!press || !native) return;
  pending = { grabX: press.grabX, grabY: press.grabY, finish };
  if (moving) return;
  moving = true;
  try {
    while (pending && !disposed) {
      const move = pending;
      pending = undefined;
      await tauriInvoke('echo_sys_xiaoyu_drag', move);
    }
  } catch {
    cancel();
  } finally { moving = false; }
}
function lift() {
  if (!press || dragging.value) return;
  clearTimeout(holdTimer);
  taps.cancel();
  dragging.value = true;
  dismiss();
  motion.carry(0);
}
function down(e: PointerEvent) {
  if (e.button !== 0 || !e.isPrimary || press || status.value.settings.clickThrough) return;
  e.preventDefault();
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  press = { id: e.pointerId, grabX: e.clientX, grabY: e.clientY, x: e.screenX, y: e.screenY, time: now() };
  holdTimer = setTimeout(lift, 215);
}
function move(e: PointerEvent) {
  if (!press) {
    motion.gaze(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);
    return;
  }
  if (press.id !== e.pointerId) return;
  const dx = e.screenX - press.x;
  if (!dragging.value && Math.hypot(dx, e.screenY - press.y) >= 4) lift();
  if (!dragging.value) return;
  const time = now();
  motion.carry(dx / Math.max(.008, time - press.time));
  press.x = e.screenX;
  press.time = time;
  void moveWindow(false);
}
function release(e: PointerEvent) {
  if (press?.id !== e.pointerId) return;
  clearTimeout(holdTimer);
  if (dragging.value) {
    void moveWindow(true);
    motion.drop(now());
  } else taps.tap();
  press = undefined;
  dragging.value = false;
}
function cancelCapture(e: PointerEvent) {
  if (press?.id === e.pointerId) cancel();
}
function cancel() {
  clearTimeout(holdTimer);
  taps.cancel();
  if (dragging.value) motion.drop(now());
  dragging.value = false;
  press = undefined;
}
function wheel(e: WheelEvent) {
  if (dragging.value || status.value.settings.clickThrough || e.ctrlKey) return;
  const volumeDelta = volumeStep(e.deltaY, e.deltaMode, now());
  if (!volumeDelta) return;
  volume.value = Math.max(0, Math.min(1, (volume.value ?? status.value.volume) + volumeDelta));
  send({ volumeDelta });
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => { volume.value = undefined; }, 980);
}
async function context() {
  cancel();
  if (!native) return;
  const { settings, locale, playing } = status.value;
  const tr = (cn: string, tw: string, en: string) => locale === 'en' ? en : locale === 'zh-TW' ? tw : cn;
  const item = (text: string, command: PetCommand) => ({ text, action: () => send(command) });
  const names = [tr('小', '小', 'Small'), tr('中', '中', 'Medium'), tr('大', '大', 'Large')];
  await menu?.close();
  menu = await Menu.new({ items: [
    item(playing ? tr('暂停', '暫停', 'Pause') : tr('播放', '播放', 'Play'), 'toggle'),
    item(tr('上一首', '上一首', 'Previous'), 'previous'),
    item(tr('下一首', '下一首', 'Next'), 'next'),
    { item: 'Separator' },
    { text: tr('大小', '大小', 'Size'), items: sizes.map((size, i) => ({
      ...item(names[i], { size }), checked: settings.size === size,
    })) },
    { ...item(tr('始终置顶', '永遠置頂', 'Always on top'), 'alwaysOnTop'), checked: settings.alwaysOnTop },
    { ...item(tr('安静模式', '安靜模式', 'Quiet mode'), 'quiet'), checked: settings.quiet },
    { ...item(tr('鼠标穿透（在设置中恢复）', '滑鼠穿透（在設定中恢復）', 'Click-through (undo in Settings)'), 'clickThrough'), checked: settings.clickThrough },
    { item: 'Separator' },
    item(tr('小羽设置…', '小羽設定…', 'Xiaoyu settings…'), 'settings'),
    item(tr('关闭桌宠', '關閉桌寵', 'Close Xiaoyu'), 'hide'),
  ] });
  await menu.popup();
}
onBeforeUnmount(() => {
  disposed = true;
  dismiss();
  cancel();
  clearTimeout(volumeTimer);
  reduced.removeEventListener('change', sync);
  unlisten.forEach(stop => stop());
  void menu?.close();
});
</script>

<template>
  <main class="companion" :class="{ dragging }" :aria-label="status.locale === 'en' ? 'Xiaoyu' : '小羽'"
    @pointerdown="down" @pointermove="move" @pointerup="release" @pointerleave="motion.gaze()"
    @pointercancel="cancel" @lostpointercapture="cancelCapture" @contextmenu.prevent="context" @wheel.prevent="wheel">
    <XiaoyuCharacter mode="idle" :running="!status.hidden" :replay="0" :live-frame="liveFrame" />
    <output v-if="volume !== undefined">
      <span><i :style="{ width: (volume * 100) + '%' }" /></span>{{ Math.round(volume * 100) }}%
    </output>
  </main>
</template>

<style scoped>
.companion {
  position: fixed; inset: 0; overflow: hidden; background: transparent; cursor: grab;
  display: grid; place-items: center; grid-template-columns: minmax(0, 1fr);
  user-select: none; -webkit-user-select: none; touch-action: none;
}
.dragging { cursor: grabbing; }
output {
  position: absolute; bottom: 1px; left: 50%; transform: translateX(-50%); display: flex; align-items: center;
  gap: 7px; min-width: 92px; padding: 4px 9px; border-radius: 24px; font-size: 11px; line-height: 1.2;
  font-variant-numeric: tabular-nums; font-weight: 600; color: white; background: #241c29e6; pointer-events: none;
}
output span { width: 41px; height: 3px; border-radius: 3px; background: #ffffff50; }
output i { display: block; height: 100%; border-radius: inherit; background: #fff; }
</style>
