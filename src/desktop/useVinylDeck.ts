import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { usePlayerStore } from '@/stores/player';
import { createVinylTurn, vinylArmAngle, vinylNeedleTarget, vinylPointerAngle, vinylSwipe } from '@/utils/vinylStage';
import type { VinylEnd } from '@/services/playback/vinyl';

type Target = 'record' | 'arm' | 'sleeve';
interface Gesture {
  target: Target;
  id: number;
  element: Element;
  startX: number;
  startY: number;
  startMs: number;
  origin: number;
  startDegrees: number;
  angle: number;
  moved: boolean;
  turn: ReturnType<typeof createVinylTurn>;
  audio?: ReturnType<ReturnType<typeof usePlayerStore>['holdVinyl']>;
}

export function useVinylDeck(
  props: { progress: number; motion: boolean; active: boolean; duration: number },
  preview: (ms: number | null, commit?: boolean) => void,
  stopExchange: () => void,
) {
  const player = usePlayerStore();
  const platter = ref<HTMLElement>();
  const holding = ref<Target | null>(null);
  const arm = ref<ReturnType<typeof vinylNeedleTarget>>();
  const degrees = ref(0);
  const sleeveOffset = ref(0);
  const position = ref(0);
  const playing = computed(() => Boolean(player.currentSong && player.isPlaying));
  const armAngle = computed(() => arm.value?.angle ?? vinylArmAngle(props.progress, playing.value));
  const previewing = computed(() => holding.value === 'record' || holding.value === 'arm');
  let gesture: Gesture | undefined;
  let inertia = 0;
  let labelPointer: number | undefined;

  function coordinates(e: PointerEvent) {
    const rect = platter.value!.getBoundingClientRect();
    return { x: 1000 * (e.clientX - rect.left) / rect.width, y: 1000 * (e.clientY - rect.top) / rect.height };
  }

  function finish(mode: VinylEnd) {
    const g = gesture;
    gesture = undefined;
    labelPointer = undefined;
    if (inertia) cancelAnimationFrame(inertia);
    inertia = 0;
    if (!g) return;
    if (g.element.hasPointerCapture(g.id)) g.element.releasePointerCapture(g.id);
    if (mode === 'cancel') degrees.value = g.startDegrees;
    degrees.value %= 360;
    holding.value = null;
    arm.value = undefined;
    sleeveOffset.value = 0;
    if (g.audio) {
      void g.audio.finish(mode, position.value).catch(() => {});
      preview(null, (mode === 'drop' || mode === 'scratch') && g.audio.current());
    }
  }
  function cancel() {
    finish('cancel');
  }

  function begin(e: PointerEvent, target: Target) {
    if (e.button !== 0 || !e.isPrimary || !player.currentSong || !props.active || !platter.value) return;
    if (gesture && !inertia) return;
    const { x, y } = coordinates(e);
    const element = e.currentTarget as Element;
    const label = target === 'record' && Math.hypot(x - 500, y - 500) <= 170;
    // Catch a coasting record at its visible position, keeping the same audio hold.
    if (inertia && gesture && target === 'record' && !label && gesture.audio?.current()) {
      cancelAnimationFrame(inertia);
      inertia = 0;
      element.setPointerCapture(e.pointerId);
      gesture = {
        ...gesture,
        id: e.pointerId, startX: e.clientX, startY: e.clientY,
        origin: degrees.value,
        turn: createVinylTurn(position.value, props.duration, x, y, performance.now()),
      };
      return;
    }
    if (inertia) cancel();
    if (target !== 'sleeve') stopExchange();
    if (label) {
      labelPointer = e.pointerId;
      element.setPointerCapture(e.pointerId);
      return;
    }
    if (target !== 'sleeve' && (props.duration <= 0 || player.isResolving || player.songEffectSwitching)) return;
    element.setPointerCapture(e.pointerId);
    const ms = Math.round(props.progress * props.duration);
    const angle = armAngle.value;
    gesture = {
      id: e.pointerId, element, target, startX: e.clientX, startY: e.clientY,
      startMs: ms, moved: false, origin: degrees.value, startDegrees: degrees.value, angle: angle - vinylPointerAngle(x, y),
      turn: createVinylTurn(ms, props.duration, x, y, performance.now()),
    };
    holding.value = target;
    if (target === 'sleeve') return;
    if (target === 'arm') arm.value = vinylNeedleTarget(angle);
    position.value = ms;
    preview(ms);
    gesture.audio = player.holdVinyl(ms);
  }

  function turn(g: Gesture, state: { degrees: number; ms: number }) {
    degrees.value = g.origin + state.degrees;
    position.value = Math.round(state.ms);
    preview(position.value);
    g.audio?.move(position.value);
  }

  function move(e: PointerEvent) {
    const g = gesture;
    if (!g || g.id !== e.pointerId || inertia) return;
    if (g.audio && !g.audio.current()) return cancel();
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    g.moved = true;
    if (g.target === 'sleeve') {
      sleeveOffset.value = props.motion ? Math.max(-36, Math.min(36, dx * .38)) : 0;
      return;
    }
    const { x, y } = coordinates(e);
    if (g.target === 'arm') {
      arm.value = vinylNeedleTarget(vinylPointerAngle(x, y) + g.angle);
      position.value = arm.value.parked ? g.startMs : Math.round(arm.value.progress * props.duration);
      preview(position.value);
    } else {
      turn(g, g.turn.move(x, y, performance.now()));
    }
  }

  function release(e: PointerEvent) {
    if (labelPointer === e.pointerId) {
      labelPointer = undefined;
      const { x, y } = coordinates(e);
      if (Math.hypot(x - 500, y - 500) <= 170) void player.togglePlay();
      return;
    }
    move(e);
    const g = gesture;
    if (!g || g.id !== e.pointerId || inertia) return;
    if (!g.moved) return cancel();
    if (g.target === 'sleeve') {
      const dir = vinylSwipe(e.clientX - g.startX, e.clientY - g.startY, g.element.getBoundingClientRect().width);
      cancel();
      if (dir === 1) void player.next();
      if (dir === -1) void player.previous();
    } else if (g.target === 'arm') {
      finish(arm.value?.parked ? 'park' : 'drop');
    } else {
      const coast = props.motion && g.turn.coast(performance.now());
      if (!coast) return finish('scratch');
      const tick = (now: number) => {
        if (!g.audio?.current()) return cancel();
        const state = coast(now);
        turn(g, state);
        if (state.done) finish('scratch');
        else inertia = requestAnimationFrame(tick);
      };
      inertia = requestAnimationFrame(tick);
    }
  }

  function lost(e: PointerEvent) {
    if (!inertia && (gesture?.id === e.pointerId || labelPointer === e.pointerId)) cancel();
  }

  function armKey(e: KeyboardEvent) {
    if (gesture || !player.currentSong || !props.active) return;
    let ms = props.progress * props.duration;
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowDown': ms -= 5000; break;
      case 'ArrowRight': case 'ArrowUp': ms += 5000; break;
      case 'Home': ms = 0; break;
      case 'End': ms = props.duration; break;
      case 'Enter': void player.togglePlay(); e.preventDefault(); return;
      default: return;
    }
    e.preventDefault();
    void player.seek(Math.round(Math.max(0, Math.min(ms, props.duration))));
  }

  const visibility = () => { if (document.hidden) cancel(); };
  watch(() => props.active, active => { if (!active) cancel(); }, { flush: 'sync' });
  onMounted(() => {
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', visibility);
  });
  onBeforeUnmount(() => {
    cancel();
    window.removeEventListener('blur', cancel);
    document.removeEventListener('visibilitychange', visibility);
  });
  return { platter, holding, degrees, sleeveOffset, position, playing, armAngle, arm, previewing,
    begin, move, release, lost, cancel, armKey };
}
