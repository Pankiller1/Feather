// Resolve a burst before issuing a transport command. A third tap should
// never toggle playback as a side effect of making Xiaoyu shy.
export function petTaps(touch: (shy: boolean) => void, toggle: () => void) {
  let count = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => { clearTimeout(timer); count = 0; };
  function tap() {
    clearTimeout(timer);
    count++;
    if (count === 1) touch(false);
    if (count === 3) touch(true);
    timer = setTimeout(() => {
      if (count === 2) toggle();
      count = 0;
    }, 290);
  }
  return { tap, cancel };
}

// Trackpads can dispatch dozens of high-resolution events in one flick.
// Cap the initial change at 6%, then allow a sustained 25% per second.
export function volumeWheel() {
  let remaining = .06;
  let last = 0;
  let direction = 0;
  return (delta: number, unit: number, now: number) => {
    if (!Number.isFinite(delta) || !delta) return 0;
    if (Math.sign(delta) !== direction) remaining = .06;
    direction = Math.sign(delta);
    remaining = Math.min(.06, remaining + Math.max(0, now - last) * .25);
    last = now;
    const change = Math.min(remaining, unit === 0 ? Math.abs(delta) / 2400 : .025);
    if (change < .001) return 0;
    remaining -= change;
    return -direction * change;
  };
}
