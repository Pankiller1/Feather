type Point = Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp'>;

// Use the last part of a swipe, so a held pull, a quick flick after a pause
// and a change of mind just before release all have different outcomes.
export function playerGesture(start: Point, allowTrackChange: boolean, height: number) {
  let axis: 'x' | 'y' | undefined;
  let distance = 0;
  let velocity = 0;
  const trail = [{ at:start.timeStamp, position:0 }];

  function update(point: Point) {
    const x = point.clientX - start.clientX;
    const y = point.clientY - start.clientY;
    if (!axis) {
      if (Math.hypot(x, y) < 6) return;
      axis = allowTrackChange && Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    }
    distance = axis === 'x' ? x : y;
    const at = point.timeStamp;
    while (trail.length && at - trail[0].at > 125) trail.shift();
    const first = trail[0];
    velocity = first && at > first.at ? (distance - first.position) / Math.max(12, at - first.at) : 0;
    trail.push({ at, position:distance });
    return { axis, distance };
  }

  function miniAction() {
    if (axis !== 'y') return action();
    const projected = -distance + Math.max(0, -velocity) * 105;
    return velocity < .4 && distance <= -20 && projected >= 48 ? 'expand' : 'restore';
  }

  function action() {
    if (!axis) return 'tap';
    if (axis === 'x') {
      const speed = Math.sign(distance) * velocity;
      return speed > -.45 && (Math.abs(distance) >= 80 || (speed > .55 && Math.abs(distance) >= 32))
        ? distance < 0 ? 'next' : 'previous'
        : 'restore';
    }
    // A busy WebView can delay pointer-up. Project a short distance using
    // recent velocity so the last event alone cannot erase a flick.
    const threshold = Math.min(102, Math.max(68, height * .115));
    if (velocity < -.4) return 'restore';
    const projected = distance + Math.max(0, velocity) * 140;
    return distance >= 26 && projected >= threshold ? 'close' : 'restore';
  }

  return { update, action, miniAction, get velocity() { return velocity; } };
}
