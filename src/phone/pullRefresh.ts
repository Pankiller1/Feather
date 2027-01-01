// The direction is locked on the first meaningful move. A gesture that
// started as a swipe or a normal scroll can't turn into a pull later.
export function pullIntent(dx:number, dy:number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return 'pending';
  return dy > Math.abs(dx) * 1.2 ? 'pull' : 'ignore';
}

export const PULL_THRESHOLD = 96;
export const REFRESH_HEIGHT = 52;

export function pullOffset(dy:number) {
  const progress = Math.max(0,dy) / PULL_THRESHOLD;
  return REFRESH_HEIGHT * (progress <= 1 ? progress : 1 + .6 * (1 - Math.exp(1 - progress)));
}
