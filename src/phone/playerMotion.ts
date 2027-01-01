function motionEnabled(el: HTMLElement) {
  return !!el.animate && !el.closest('.reduce') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Animate the actual artwork between the mini player, album and lyrics layouts.
// Compute from live bounds so the path also works after a scroll or a resize.
export function moveCover(cover: HTMLElement | null, other?: DOMRect, closing = false) {
  if (!cover || !motionEnabled(cover) || !other?.width) return;
  cover.getAnimations?.().forEach(animation => animation.cancel());
  const box = cover.getBoundingClientRect();
  if (!box.width) return;
  const x = other.left + other.width / 2 - (box.left + box.width / 2);
  const y = other.top + other.height / 2 - (box.top + box.height / 2);
  const frames = [
    { transform: 'translate(' + x + 'px,' + y + 'px) scale(' + other.width / box.width + ')' },
    { transform: 'none' },
  ];
  return cover.animate(closing ? frames.reverse() : frames, {
    easing: 'cubic-bezier(.21,.8,.22,1)', duration: closing ? 285 : 390,
    fill: closing ? 'forwards' : 'none',
  });
}

type Box = Pick<DOMRect, 'left' | 'top' | 'width'>;

// Both endpoints are square. Interpolating the corner and side together
// keeps the artwork center on the same path even on a paused (inset) cover.
export function coverFrame(full: Box, mini: Box, progress: number) {
  const p = Math.min(1, Math.max(0, progress));
  return {
    left: full.left + (mini.left - full.left) * p,
    top: full.top + (mini.top - full.top) * p,
    width: full.width + (mini.width - full.width) * p,
  };
}

const pulls = new WeakMap<HTMLElement, ReturnType<typeof createPull>>();

function createPull(sheet: HTMLElement, target: HTMLElement) {
  const root = sheet.parentElement!;
  const image = sheet.querySelector<HTMLImageElement>('[data-player-cover] img:last-child');
  const content = sheet.querySelector<HTMLElement>('.inside');
  const bar = target.closest('.mini');
  if (!image?.parentElement || !content || !bar) return;
  const face = image.parentElement;
  const bounds = root.getBoundingClientRect();
  const full = image.getBoundingClientRect();
  let mini = target.getBoundingClientRect();
  let dock = bar.getBoundingClientRect();
  if (!full.width || !mini.width || !bounds.height || !dock.width) return;

  // A single visible layer outside the clipped sheet, from the first drag
  // frame until the dock can take over. Never crossfade two moving covers.
  const artwork = image.cloneNode(false) as HTMLImageElement;
  artwork.className = 'return-cover';
  const radius = full.width * (root.classList.contains('words') ? .17 : .065);
  Object.assign(artwork.style, {
    position:'absolute', top:'0', left:'0', zIndex:'2', objectFit:'cover', pointerEvents:'none',
    width:full.width + 'px', height:full.width + 'px', transformOrigin:'0 0',
    boxShadow:'0 12px 32px -8px #0d061944',
  });
  root.appendChild(artwork);
  face.style.opacity = target.style.opacity = '0';
  sheet.classList.add('dragging');
  const travel = Math.max(bounds.height * .48, mini.top - full.top);
  let progress = 0;
  let start = 0;
  let settling: Animation | undefined;
  let layers: Animation[] = [];
  let destination = 0;

  function coverPose(p: number) {
    const box = coverFrame(full, mini, p);
    const x = box.left - bounds.left;
    const y = box.top - bounds.top;
    return {
      transform: 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + box.width / full.width + ')',
      borderRadius: (radius + (14 - radius) * p) / box.width * 100 + '%',
    };
  }
  function sheetPose(p: number) {
    const box = coverFrame(bounds, dock, p);
    const scale = box.width / bounds.width;
    const height = bounds.height + (dock.height - bounds.height) * p;
    const crop = Math.max(0, bounds.height - height / scale);
    return {
      transform: 'translate3d(' + (box.left - bounds.left) + 'px,' + (box.top - bounds.top) + 'px,0) scale(' + scale + ')',
      clipPath: 'inset(0 0 ' + crop + 'px round ' + Math.min(30, p * 105) / scale + 'px)',
      opacity: String(Math.min(1, (1 - p) * 1.65)),
    };
  }
  const contentPose = (p: number) => ({ opacity: String(Math.max(0, 1 - p * 2.8)) });
  function draw(p: number) {
    progress = p;
    Object.assign(artwork.style, coverPose(p));
    Object.assign(sheet.style, sheetPose(p));
    Object.assign(content!.style, contentPose(p));
  }
  function cancel() {
    if (!settling) return;
    const t = settling.effect?.getComputedTiming().progress ?? 0;
    settling.onfinish = settling.oncancel = null;
    settling.cancel();
    layers.forEach(layer => layer.cancel());
    settling = undefined;
    draw(progress + (destination - progress) * t);
  }
  function grab() {
    cancel();
    start = progress;
  }
  function move(distance: number) {
    draw(Math.min(.96, Math.max(0, start + distance / travel)));
  }
  function settle(close: boolean, done?: () => void) {
    cancel();
    const first = coverPose(progress);
    if (close && target.isConnected && target.offsetWidth) {
      mini = target.getBoundingClientRect();
      dock = bar!.getBoundingClientRect();
    }
    destination = close ? 1 : 0;
    const speed = Math.max(0, Number(sheet.dataset.speed || 0));
    const duration = close ? Math.max(165, 410 - progress * 225 - speed * 46) : 245;
    const timing: KeyframeAnimationOptions = {
      duration, easing: close ? 'cubic-bezier(.24,.62,.24,1)' : 'cubic-bezier(.2,.8,.25,1)', fill:'both',
    };
    const steps = Array.from({ length: 9 }, (_, i) => progress + (destination - progress) * i / 8);
    const covers = steps.map(coverPose);
    covers[0] = first;
    layers = [
      artwork.animate(covers, timing),
      content!.animate(steps.map(contentPose), timing),
    ];
    settling = sheet.animate(steps.map(sheetPose), timing);
    settling.onfinish = settling.oncancel = () => {
      pulls.delete(sheet);
      artwork.remove();
      target.style.removeProperty('opacity');
      face.style.removeProperty('opacity');
      sheet.style.removeProperty('opacity');
      sheet.style.removeProperty('transform');
      sheet.style.removeProperty('clip-path');
      content!.style.removeProperty('opacity');
      layers.forEach(layer => layer.cancel());
      sheet.classList.remove('dragging');
      settling!.oncancel = null;
      settling!.cancel();
      done?.();
    };
  }
  draw(0);
  return { grab, move, settle };
}

export function startPlayerPull(sheet: HTMLElement, target?: HTMLElement) {
  const existing = pulls.get(sheet);
  if (existing) {
    existing.grab();
    return existing;
  }
  if (!target || !motionEnabled(sheet)) return;
  const pull = createPull(sheet, target);
  if (pull) pulls.set(sheet, pull);
  return pull;
}

// Vue retains the leaving sheet until the same gesture reaches the dock.
export function dismissPlayer(root: Element, target: HTMLElement | undefined, done: () => void) {
  const sheet = root.querySelector<HTMLElement>('[data-player-sheet]');
  const pull = sheet && startPlayerPull(sheet, target);
  if (!pull) return done();
  pull.settle(true, done);
}
