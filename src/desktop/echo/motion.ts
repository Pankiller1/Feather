// Based on the page motion in GaBoron/SPW-Echo (MIT, see THIRD_PARTY_NOTICES.md).
// Sample cubic-bezier(.4, 0, .2, 1) separately for the lift and the turn.
function ease(time: number) {
  if (time <= 0 || time >= 1) return Math.min(1, Math.max(0, time));
  let lo = 0, hi = 1;
  for (let n = 0; n < 14; n++) {
    const t = (lo + hi) / 2;
    if (t * (1.2 + t * (-1.8 + 1.6*t)) < time) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  return t*t*(3-2*t);
}

// CSS applies these transforms right to left. Tilt the paper about its bottom
// edge, move the contact point along it, then project around a fixed side hinge.
export function turnFrames(direction: 1 | -1, width: number, room: number, rewind = false, verticalRoom = width * .12) {
  const height = width * 16 / 9;
  const hinge = -direction * width / 2;
  const limit = Math.min(
    (rewind ? 6 : 13) * Math.PI / 180,
    Math.atan2(Math.max(0, room - .22*width - 12), height),
    Math.asin(Math.max(0, Math.min(1, 2*(verticalRoom - 12)/width))),
  );
  const liftEnd = rewind ? .15 : .24;
  const fullRoll = -direction*limit;
  const startX = hinge*Math.cos(fullRoll) - height/2*Math.sin(fullRoll);
  const startY = height/2*(1-Math.cos(fullRoll)) - hinge*Math.sin(fullRoll);
  return Array.from({ length: 61 }, (_, index) => {
    const offset = index/60;
    const lift = ease(offset/liftEnd);
    const fold = ease((offset-liftEnd)/(1-liftEnd));
    const angle = 8*lift + 172*fold;
    const yaw = -direction*angle*Math.PI/180;
    const roll = fullRoll*lift*(1-fold);
    const c = Math.cos(roll), s = Math.sin(roll);
    const x = startX*(1-fold) - hinge*fold;
    const y = startY*(1-fold);
    const dx = fold ? -x*c + y*s : height/2*s - hinge;
    const dy = fold ? -x*s - y*c : height/2*(1-c);

    // Limit magnification at all four corners so the sheet stays in the window.
    let camera = 2.15*width;
    for (const u of [-width/2, width/2]) {
      for (const v of [-height/2, height/2]) {
        const rx = u*c - v*s + dx;
        const ry = u*s + v*c + dy;
        const depth = -rx*Math.sin(yaw);
        if (depth <= 0) continue;
        const projected = rx*Math.cos(yaw);
        const side = room + (projected*hinge < 0 ? width : 0);
        const reach = Math.max(Math.abs(projected)/Math.max(1,side-6), Math.abs(ry)/(height/2+verticalRoom-6));
        camera = Math.max(camera, depth/Math.max(.015,1-reach));
      }
    }
    return {
      offset, light: Math.abs(Math.sin(yaw)),
      transform: `translateX(${hinge}px) perspective(${camera}px) rotateY(${-direction*angle}deg) translate(${dx}px,${dy}px) rotateZ(${roll}rad)`,
      zIndex: angle < 90 ? '2' : '0',
    };
  });
}

export function travelFrames(from: DOMRect, to: DOMRect, spin: boolean, close: boolean) {
  const dx = from.x - to.x + (from.width - to.width)/2;
  const dy = from.y - to.y + (from.height - to.height)/2;
  return Array.from({ length: 41 }, (_, i) => {
    const t = close ? 1-i/40 : i/40;
    const ratio = from.width/to.width;
    const scale = (ratio + (1-ratio)*t)*(spin ? 1-.13*Math.abs(Math.sin(2*Math.PI*t)) : 1);
    return {
      transform: `translate3d(${dx*(1-t)}px,${dy*(1-t)}px,0) scale(${scale}) perspective(${to.width*2.5}px) rotateY(${spin?t*360:0}deg)`,
      borderRadius: (14/scale)+'px',
    };
  });
}
