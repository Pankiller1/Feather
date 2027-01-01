import { COVER_RAIL_CAPACITY } from './coverRail';

// The larger cases on the near side need more room.
export const SLEEVE_BEFORE = 3;
const SLEEVE_AFTER = COVER_RAIL_CAPACITY - SLEEVE_BEFORE - 1;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

export interface SleeveMotion {
  slot: number;
  extension: number;
}

// One insert can leave its case at a time. A new destination reverses the
// current stroke in place. Never queue a second animation or pull intermediate
// records out while the user is flicking through the shelf.
export function advanceSleeve(
  state: SleeveMotion, focus: number, destination: number | null, dt: number,
) {
  const aligned = destination !== null && Math.abs(destination - focus) < 0.24;
  if (state.extension === 0 && aligned) {
    state.slot = destination;
  }
  const opening = aligned && destination === state.slot;
  state.extension = opening
    ? Math.min(1, state.extension + dt / 0.34)
    : Math.max(0, state.extension - dt / 0.24);
  return {
    canScroll: destination === state.slot || state.extension <= 0.18,
    moving: opening ? state.extension < 1 : state.extension > 0 || aligned,
  };
}

// Coordinates are relative to the deck centre. A closed row has an even
// pitch in depth. As the insert comes forward its neighbours make room on
// either side of the square, preserving the near-left / far-right perspective.
export function sleevePose(
  position: number, focus: number,
  width: number, size: number, motion: SleeveMotion,
) {
  // A fast flick can advance beyond the cached DOM nodes for one frame.
  const offset = Math.max(-SLEEVE_BEFORE - 0.5, Math.min(SLEEVE_AFTER + 0.5, position - focus));
  const distancePastEdge = Math.max(-SLEEVE_BEFORE - offset, offset - SLEEVE_AFTER, 0);
  const opacity = 1 - smooth(distancePastEdge * 2);
  const near = -width / 2 + size * 0.2;
  const far = width / 2 - size * 0.22;
  const p = (offset + SLEEVE_BEFORE) / (COVER_RAIL_CAPACITY - 1);
  const packed = mix(near, far, p + 0.21 * p * (1 - p));
  const left = offset < 0;
  const side = (Math.abs(offset) - 1) / ((left ? SLEEVE_BEFORE : SLEEVE_AFTER) - 1);
  const spread = mix((left ? -0.86 : 0.56) * size, left ? near : far,
    side + (left ? -0.09 : 0.16) * side * (1 - side));
  // Keep the empty sleeve tucked just behind the drawn cover.
  const openX = mix(-size * 0.28, spread, Math.min(1, Math.abs(offset)));
  const x = mix(packed, openX, smooth(motion.extension));
  const y = size * (-0.045 - 0.68 * x / width);
  const scale = 0.76 - 0.68 * x / width;

  // First slide along the case face, then yaw to face the listener. Transform
  // the same image throughout so a handoff can never flash an undecoded cover.
  const pull = position === motion.slot ? motion.extension : 0;
  const slide = smooth(pull / 0.62);
  const turn = smooth((pull - 0.24) / 0.76);
  const cardScale = mix(0.972, 1 / scale, turn);
  const tx = mix(size * 0.35 * slide, -x / scale, turn);
  const ty = mix(size * 0.09 * slide, -y / scale, turn);
  const faceWidth = mix(0.34, 1, turn) * cardScale;
  const slope = 0.09 * (1 - turn) * cardScale;
  return {
    x, y, scale, opacity,
    zIndex: pull > 0.2 ? 200 : 100 - Math.round(offset),
    slotTransform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
    cardTransform: `matrix(${faceWidth}, ${slope}, 0, ${cardScale}, ${tx}, ${ty})`,
    shade: (1 - turn) * (0.7 + 0.25 * p),
    caption: smooth((pull - 0.66) / 0.34),
    sleeveOpacity: 1 - slide * 0.78,
  };
}
