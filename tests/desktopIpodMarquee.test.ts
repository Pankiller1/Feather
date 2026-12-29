import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRenderer, h, nextTick, reactive, ssrContextKey } from 'vue';
import DesktopIpodMarquee from '@/desktop/components/DesktopIpodMarquee.vue';

const observers = new Set<() => void>();
const cleanups = new Set<() => void>();

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) {}
    observe() { observers.add(this.callback); }
    disconnect() { observers.delete(this.callback); }
  });
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  observers.clear();
  vi.unstubAllGlobals();
});

function mountLine(text: string, width: number, active = true) {
  const props = reactive({ text, active });
  const layout = { viewport: 144, width };
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ cancel: vi.fn() }));
  const createElement = () => ({
    get clientWidth() { return layout.viewport; },
    get offsetWidth() { return layout.width; },
    animate,
  });
  const renderer = createRenderer({
    createElement,
    createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
    parentNode: () => null, nextSibling: () => null,
  });
  // Vitest compiles SFCs for SSR. Supply the two measured nodes to the real client lifecycle.
  const line = Object.assign({}, DesktopIpodMarquee, {
    render: () => h('span', { ref: 'viewport' }, [h('span', { ref: 'label' })]),
  });
  const app = renderer.createApp({ render: () => h(line, { ...props }) }).provide(ssrContextKey, {});
  app.mount(createElement());
  const unmount = () => { app.unmount(); cleanups.delete(unmount); };
  cleanups.add(unmount);
  return { props, layout, animate, unmount };
}

describe('iPod single-line metadata', () => {
  it('keeps short and exact-fit labels still, including after the font or viewport changes size', async () => {
    const title = mountLine('六个汉字正好', 144);
    const artist = mountLine('아이유', 36);
    await nextTick();
    expect(title.animate).not.toHaveBeenCalled();
    expect(artist.animate).not.toHaveBeenCalled();

    title.layout.width = 145;
    observers.forEach(resize => resize());
    await nextTick();
    expect(title.animate).toHaveBeenCalledOnce();
    expect(artist.animate).not.toHaveBeenCalled();
    title.layout.viewport = 145;
    observers.forEach(resize => resize());
    await nextTick();
    expect(title.animate.mock.results[0].value.cancel).toHaveBeenCalledOnce();
    expect(title.animate).toHaveBeenCalledOnce();
  });

  it('restarts independently when shown again or when a same-width track replaces the text', async () => {
    const title = mountLine('一首很长的歌名', 168, false);
    const artist = mountLine('A long collaborative artist credit', 210);
    await nextTick();
    expect(title.animate).not.toHaveBeenCalled();
    expect(artist.animate).toHaveBeenCalledOnce();
    title.props.active = true;
    await nextTick();
    expect(title.animate).toHaveBeenCalledOnce();
    const [frames, timing] = title.animate.mock.calls[0];
    expect(timing.iterations).toBe(Infinity);
    expect(frames[1].transform).toBe(frames[0].transform);
    expect(Number(frames[1].offset) * Number(timing.duration)).toBeCloseTo(1000);
    expect(frames.at(-1)?.transform).toMatch(/translateX\(-[\d.]+px\)/);

    title.props.active = false;
    await nextTick();
    expect(title.animate.mock.results[0].value.cancel).toHaveBeenCalledOnce();
    title.props.active = true;
    await nextTick();
    expect(title.animate).toHaveBeenCalledTimes(2);
    title.props.text = '另一首长歌名称';
    await nextTick();
    expect(title.animate.mock.results[1].value.cancel).toHaveBeenCalledOnce();
    expect(title.animate).toHaveBeenCalledTimes(3);
    title.unmount();
    expect(title.animate.mock.results[2].value.cancel).toHaveBeenCalledOnce();
    expect(artist.animate).toHaveBeenCalledOnce();
    expect(artist.animate.mock.results[0].value.cancel).not.toHaveBeenCalled();
    artist.unmount();
    expect(observers.size).toBe(0);
  });
});
