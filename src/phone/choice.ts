import type { InjectionKey, Ref, ShallowRef } from 'vue';

export type ChoiceOption<T extends string | number> = {
  value: T;
  label: string;
  color?: string;
  size?: number;
  divider?: boolean;
};

export const phoneMotion: InjectionKey<Ref<boolean>> = Symbol('phoneMotion');
export const activeChoice: InjectionKey<ShallowRef<(() => void) | undefined>> = Symbol('activeChoice');

// Prefer a clear gap. For a long list, use the trigger row as well before
// resorting to scrolling. Both edges must stay inside the safe area.
export function choicePlacement(anchor: Pick<DOMRect,'left'|'right'|'top'|'bottom'>,
  viewport: { width:number; top:number; bottom:number; left:number; right:number },
  width:number, height:number) {
  const gap = 7;
  const { top, bottom, left, right } = viewport;
  const below = bottom - anchor.bottom - gap;
  const above = anchor.top - top - gap;
  const up = height > below && above > below;
  const room = up ? above : below;
  const overlap = height > room ? Math.min(height - room, anchor.bottom - anchor.top + gap) : 0;
  const maxHeight = Math.min(bottom - top, Math.max(100, room + overlap));
  const y = up ? anchor.top - gap + overlap - Math.min(height, maxHeight) : anchor.bottom + gap - overlap;
  const x = anchor.right - width;
  return {
    left:Math.max(left, Math.min(x, viewport.width - right - width)),
    top:Math.max(top, Math.min(y, bottom - Math.min(height, maxHeight))),
    maxHeight, up,
  };
}
