import { onBeforeUnmount } from 'vue';
import { echoSystem } from '@/native/echoSystem';

// One pending press per list. Let scrolling and the parent pull gesture take over
// before the timeout, then swallow the click synthesized on finger release.
export function useLongPress<T>(open:(item:T, anchor:HTMLElement) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x:number; y:number; id:number } | undefined;
  let held = false;
  function cancel() {
    clearTimeout(timer);
    start = undefined;
  }
  function down(e:PointerEvent, item:T) {
    cancel();
    if (!e.isPrimary || e.button !== 0) return;
    held = false;
    const el = e.currentTarget as HTMLElement;
    start = { x:e.clientX, y:e.clientY, id:e.pointerId };
    el.setPointerCapture(e.pointerId);
    timer = setTimeout(() => {
      if (!el.isConnected || el.closest('[inert]')) return;
      held = true;
      echoSystem.haptic('selection');
      open(item, el);
    }, 400);
  }
  function move(e:PointerEvent) {
    if (start && (start.id !== e.pointerId || Math.hypot(start.x - e.clientX, start.y - e.clientY) > 8)) cancel();
  }
  function skip(e:MouseEvent) {
    return held && e.detail !== 0;
  }
  onBeforeUnmount(cancel);
  return { down, move, cancel, skip };
}
