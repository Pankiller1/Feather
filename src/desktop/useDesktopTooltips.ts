import { onMounted, onUnmounted } from 'vue';

const HOVER_DELAY = 250;
const GAP = 6;

export function useDesktopTooltips() {
  let target: HTMLElement | null = null;
  let title = '';
  let timer: number | undefined;
  let tip: HTMLDivElement | undefined;

  function dismiss() {
    window.clearTimeout(timer);
    tip?.remove();
    // Vue may have replaced the title while the pointer was over the control.
    if (target && title && target.getAttribute('title') === '') target.title = title;
    target = null;
  }

  function show() {
    if (!target?.isConnected || !target.matches(':hover')) return dismiss();
    tip ??= document.createElement('div');
    tip.className = 'dt-control-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = target.title || title || target.getAttribute('aria-label');
    document.body.appendChild(tip);

    const box = target.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    // Client rects include the desktop UI zoom, fixed CSS offsets do not.
    const zoom = width / parseFloat(getComputedStyle(tip).width);
    const x = Math.min(window.innerWidth - width - GAP, box.left + (box.width - width) / 2);
    const y = box.bottom + GAP + height <= window.innerHeight ? box.bottom + GAP : box.top - GAP - height;
    tip.style.left = Math.max(GAP, x) / zoom + 'px';
    tip.style.top = Math.max(GAP, y) / zoom + 'px';
  }

  function enter(event: PointerEvent) {
    if (event.buttons || event.pointerType === 'touch' || !(event.target instanceof HTMLElement)) return;
    const el = event.target;
    if (!el.matches('button, a, [role="button"], [role="slider"][title]')) return;
    if (!el.title && (!el.getAttribute('aria-label') || el.textContent?.trim())) return;
    dismiss();
    target = el;
    title = el.title;
    // Suppress the WebView's delayed native tooltip while ours is active.
    if (title) el.title = '';
    timer = window.setTimeout(show, HOVER_DELAY);
  }

  function leave(event: PointerEvent) {
    if (event.target === target) dismiss();
  }

  onMounted(() => {
    document.addEventListener('pointerenter', enter, true);
    document.addEventListener('pointerleave', leave, true);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('keydown', dismiss, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
  });
  onUnmounted(() => {
    dismiss();
    document.removeEventListener('pointerenter', enter, true);
    document.removeEventListener('pointerleave', leave, true);
    document.removeEventListener('pointerdown', dismiss, true);
    document.removeEventListener('keydown', dismiss, true);
    document.removeEventListener('scroll', dismiss, true);
    window.removeEventListener('blur', dismiss);
    window.removeEventListener('resize', dismiss);
  });
}
