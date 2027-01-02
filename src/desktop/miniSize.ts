import type { DesktopMiniMode } from '@/platform/tauriBridges';

export const MINI_SIZE = {
  compact: { min: 408, initial: 510, max: 816, step: 34, height: 180 },
  ipod: { min: 160, initial: 200, max: 320, step: 10, height: 400 },
} as const;

export function clampMiniWidth(mode: DesktopMiniMode, width: number) {
  const { min, initial, max } = MINI_SIZE[mode];
  return Number.isFinite(width) ? Math.max(min, Math.min(max, Math.round(width))) : initial;
}

// Project either drag axis onto the fixed aspect ratio.
export function miniDragWidth(mode: DesktopMiniMode, start: number, dx: number, dy: number) {
  const { initial, height } = MINI_SIZE[mode];
  const vertical = dy * initial / height;
  return clampMiniWidth(mode, start + (Math.abs(dx) >= Math.abs(vertical) ? dx : vertical));
}
