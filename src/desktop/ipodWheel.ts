export type WheelKey = 'up' | 'next' | 'down' | 'previous';

type Pointer = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;
type Bounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

// Wait for release before treating a press as a click. Any sector can be
// the start of a turn, including the two skip keys.
export function startWheelGesture(
  key: WheelKey,
  start: Pointer,
  bounds: Bounds,
  press: (key: WheelKey) => void,
  turn: (steps: number, angle: number | null) => void,
  seek?: () => void,
) {
  const cx = bounds.left + bounds.width / 2;
  const cy = bounds.top + bounds.height / 2;
  const radius = bounds.width / 2;
  let lastAngle: number | null = Math.atan2(start.clientY - cy, start.clientX - cx);
  let remainder = 0;
  let moved = false;
  let held = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const volumeKey = key === 'up' || key === 'down';
  function repeat() {
    held = true;
    if (volumeKey) press(key);
    else seek?.();
    timer = setTimeout(repeat, volumeKey ? 130 : 400);
  }
  if (volumeKey || seek) timer = setTimeout(repeat, 440);

  function move(e: Pointer) {
    if (!moved && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 6) return;
    moved = true;
    clearTimeout(timer);
    const x = e.clientX - cx;
    const y = e.clientY - cy;
    const distance = Math.hypot(x, y);
    // Re-anchor after crossing the center or leaving the dial, so a straight
    // stroke through the hub cannot generate a half-turn of volume.
    if (distance < radius * 0.4 || distance > radius * 1.35) {
      lastAngle = null;
      turn(0, null);
      return;
    }
    const angle = Math.atan2(y, x);
    if (lastAngle !== null) {
      const delta = angle - lastAngle;
      const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
      // One full turn is 100 one-percent steps. Ignore discontinuities.
      if (Math.abs(arc) <= Math.PI / 2) remainder += (arc * 100) / (2 * Math.PI);
    }
    lastAngle = angle;
    const steps = Math.round(remainder);
    remainder -= steps;
    turn(steps, angle);
  }

  return {
    pointerId: start.pointerId,
    move,
    release(e: Pointer) {
      clearTimeout(timer);
      move(e);
      if (!moved && !held) press(key);
    },
    cancel() {
      clearTimeout(timer);
    },
  };
}
