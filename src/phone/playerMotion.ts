function motionEnabled(el: HTMLElement) {
  return !!el.animate && !el.closest('.reduce') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Animate the actual artwork between the mini player, album and lyrics layouts.
// Compute from live bounds so the path also works after a scroll or a resize.
export function moveCover(cover: HTMLElement | null, other?: DOMRect, closing = false) {
  if (!cover || !motionEnabled(cover) || !other?.width) return;
  cover.getAnimations?.().forEach(animation => animation.cancel());
  const face = cover.querySelector<HTMLElement>('.main-face');
  const box = (face || cover).getBoundingClientRect();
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

// Capture the visible frame before Vue changes the grid. A second tap can
// start from an in-flight frame instead of jumping to the old destination.
export function captureLayout(sheet?: HTMLElement) {
  if (!sheet || !motionEnabled(sheet) || pulls.has(sheet)) return;
  const items = Array.from(sheet.querySelectorAll<HTMLElement>('.main-face,.title strong,.title small,.action'));
  const frames = items.map(el => {
    const css = getComputedStyle(el);
    return { el, box:el.getBoundingClientRect(), radius:css.borderRadius, shadow:css.boxShadow };
  });
  return () => {
    if (!sheet.isConnected || pulls.has(sheet)) return;
    for (const { el, box, radius, shadow } of frames) {
      if (!el.isConnected || !box.height) continue;
      el.getAnimations().forEach(a => a.cancel());
      const dest = el.getBoundingClientRect();
      if (!dest.height) continue;
      const css = getComputedStyle(el);
      const scale = box.height / dest.height;
      const dx = box.left - dest.left + (box.width - dest.width) / 2;
      const dy = box.top - dest.top + (box.height - dest.height) / 2;
      const face = el.classList.contains('main-face');
      const start = face ? box.width / el.offsetWidth : scale;
      const end = face ? dest.width / el.offsetWidth : 1;
      const shift = face ? dx : box.left - dest.left + dest.width * (scale - 1) / 2;
      el.animate([
        { transform:'translate(' + shift + 'px,' + dy + 'px) scale(' + start + ')', borderRadius:radius, boxShadow:shadow },
        { transform:'scale(' + end + ')', borderRadius:css.borderRadius, boxShadow:css.boxShadow },
      ], { duration:390, easing:'cubic-bezier(.21,.8,.22,1)' });
    }
  };
}

function sharedText(root: HTMLElement, bar: Element, source: HTMLElement, selector: string) {
  const target = bar.querySelector<HTMLElement>(selector);
  if (!target) return;
  const bounds = root.getBoundingClientRect();
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!from.height || !to.height) return;
  const node = document.createElement('span');
  const a = getComputedStyle(source);
  const b = getComputedStyle(target);
  const rgb = (value:string) => value.match(/[\d.]+/g)?.map(Number) ?? [];
  const color = rgb(a.color), endColor = rgb(b.color);
  const ratio = parseFloat(b.fontSize) / parseFloat(a.fontSize);
  node.textContent = source.dataset.label || source.textContent;
  node.setAttribute('aria-hidden','true');
  Object.assign(node.style, {
    position:'absolute', left:'0', top:'0', zIndex:'3', pointerEvents:'none', transformOrigin:'0 0',
    font:a.font, fontWeight:a.fontWeight, fontSize:a.fontSize, lineHeight:from.height+'px',
    overflow:'hidden', whiteSpace:'nowrap', textOverflow:'ellipsis',
  });
  root.appendChild(node);
  source.style.opacity = target.style.opacity = '0';
  function pose(p:number) {
    const box = coverFrame(from, to, p);
    const scale = 1 + (ratio - 1) * p;
    const x = box.left - bounds.left;
    const y = box.top - bounds.top + (to.height - from.height * ratio) * p / 2;
    return {
      transform:'translate3d('+x+'px,'+y+'px,0) scale('+scale+')',
      width:box.width / scale + 'px',
      color:'rgba(' + [0,1,2,3].map(i => {
        const start = color[i] ?? 1;
        return start + ((endColor[i] ?? 1) - start) * p;
      }).join(',') + ')',
    };
  }
  return { node, pose, clear() {
    node.remove();
    source.style.removeProperty('opacity');
    target!.style.removeProperty('opacity');
  } };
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
  const image = sheet.querySelector<HTMLImageElement>('[data-player-cover] .main-face img:last-child');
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
  const texts = Array.from(sheet.querySelectorAll<HTMLElement>('.title strong,.title small'))
    .map((el,i) => sharedText(root, bar, el, i ? '.name small' : '.name b')).filter(t => !!t);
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
      boxShadow: '0 12px 32px -8px rgba(13,6,25,' + .34 * (1-p) + ')',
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
    for (const text of texts) Object.assign(text.node.style, text.pose(p));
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
    const duration = close ? Math.max(165, 410 - progress * 225 - speed * 46) : 245 + progress * 145;
    const timing: KeyframeAnimationOptions = {
      duration, easing: close ? 'cubic-bezier(.24,.62,.24,1)' : 'cubic-bezier(.2,.8,.25,1)', fill:'both',
    };
    const steps = Array.from({ length: 9 }, (_, i) => progress + (destination - progress) * i / 8);
    const covers = steps.map(coverPose);
    covers[0] = first;
    layers = [
      ...texts.map(text => text.node.animate(steps.map(text.pose), timing)),
      artwork.animate(covers, timing),
      content!.animate(steps.map(contentPose), timing),
    ];
    settling = sheet.animate(steps.map(sheetPose), timing);
    settling.onfinish = settling.oncancel = () => {
      pulls.delete(sheet);
      texts.forEach(text => text.clear());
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
  return { grab, move, settle, open() { draw(1); settle(false); } };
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
  if (sheet?.dataset.docked) return done();
  const pull = sheet && startPlayerPull(sheet, target);
  if (!pull) return done();
  pull.settle(true, done);
}
