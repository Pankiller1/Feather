export const IPOD_WIDTH = { min: 160, initial: 200, max: 320, step: 10 } as const;

export function clampIpodWidth(width: number) {
  if (!Number.isFinite(width)) return IPOD_WIDTH.initial;
  return Math.max(IPOD_WIDTH.min, Math.min(IPOD_WIDTH.max, Math.round(width)));
}

// Project either axis onto the 1:2 case. A horizontal or vertical drag alone
// should work just as well as following the diagonal exactly.
export function ipodDragWidth(startWidth: number, dx: number, dy: number) {
  const delta = Math.abs(dx) >= Math.abs(dy / 2) ? dx : dy / 2;
  return clampIpodWidth(startWidth + delta);
}
