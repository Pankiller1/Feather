import type { RainIntensity } from '@/stores/settings';

// Keep the amount of glass and the simulation cost independent of display DPI.
const AREA = 1_100_000;
const levels = {
  light:  { beads: 1800, streams: 4, speed: .7 },
  steady: { beads: 3500, streams: 12, speed: 1 },
  heavy:  { beads: 6200, streams: 28, speed: 1.35 },
};

interface Drop {
  x: number;
  y: number;
  radius: number;
  speed: number;
  phase: number;
}

interface Trail {
  x: number;
  y: number;
  radius: number;
  life: number;
}

/** Small beads cling to the glass until a sliding drop collects them. */
export function createRainField(aspect: number, intensity: RainIntensity, random = Math.random) {
  let width = Math.sqrt(AREA * aspect);
  let height = AREA / width;
  let level = levels[intensity];
  const drops: Drop[] = [];
  const trails: Trail[] = [];
  function bead() {
    return {
      x: random() * width, y: random() * height, radius: .55 + random() ** 3 * 3.8,
      speed: 0, phase: random() * 6.28,
    };
  }

  function release(drop: Drop, initial: boolean) {
    drop.x = random() * width;
    drop.y = initial ? random() * height : random() < .55 ? -8 : random() * height * .7;
    drop.radius = 4.3 + random() * 3.3;
    drop.speed = 5;
    drop.phase = random() * 6.28;
  }

  function resize(nextAspect: number) {
    const nextWidth = Math.sqrt(AREA * nextAspect);
    const scale = nextWidth / width;
    for (const group of [drops, trails]) {
      for (const particle of group) {
        particle.x *= scale;
        particle.y /= scale;
      }
    }
    width = nextWidth;
    height = AREA / width;
  }

  function setIntensity(next: RainIntensity) {
    const previous = level;
    level = levels[next];
    while (drops.length < level.beads) drops.push(bead());
    drops.length = level.beads;
    for (let i = previous.streams; i < level.streams; i++) release(drops[i], true);
    for (let i = level.streams; i < previous.streams; i++) drops[i] = bead();
  }

  for (let i = 0; i < level.beads; i++) {
    const drop = bead();
    if (i < level.streams) release(drop, true);
    drops.push(drop);
  }

  let clock = 0;
  function step(dt: number) {
    clock += dt;
    let count = 0;
    for (const trace of trails) {
      trace.life -= dt * .24;
      if (trace.life > 0) trails[count++] = trace;
    }
    trails.length = count;

    // Only sliding drops can collide. Check the few moving fronts against the
    // stationary beads, without a quadratic pass over all the beads.
    for (let i = 0; i < level.streams; i++) {
      const d = drops[i];
      const phase = d.phase + clock * 2.6;
      const slip = Math.max(.04, .48 + .48 * Math.sin(phase) + .24 * Math.sin(phase * 2.3));
      const terminal = (d.radius - 3) * 34 * slip * level.speed;
      d.speed += (terminal - d.speed) * Math.min(1, dt * 5);
      const distance = d.speed * dt;
      const steps = Math.ceil(distance / (d.radius * .48));
      for (let j = 0; j < steps; j++) {
        trails.push({ x: d.x, y: d.y + distance * j / steps, radius: d.radius * .94, life: 1 });
      }
      d.y += distance;
      d.x += distance * (.12 * Math.sin(d.y * .043 + d.phase) + .055 * Math.sin(phase));
      d.radius = Math.max(4.1, d.radius - distance * .003);
      if (d.y > height + 20) {
        release(d, false);
        continue;
      }
      for (let j = i + 1; j < drops.length; j++) {
        const other = drops[j];
        const dx = other.x - d.x;
        if (Math.abs(dx) > d.radius + other.radius) continue;
        const dy = other.y - d.y;
        if (dx * dx + dy * dy >= (d.radius + other.radius) ** 2) continue;
        const volume = d.radius ** 3 + other.radius ** 3;
        d.x += dx * other.radius ** 3 / volume;
        d.radius = Math.min(9, Math.cbrt(volume));
        if (j < level.streams) release(other, false);
        else drops[j] = bead();
      }
    }
  }
  // A newly opened or reduced-motion window should already have running tracks.
  for (let i = 0; i < 20; i++) step(.05);
  return {
    get width() { return width; },
    get height() { return height; },
    get elapsed() { return clock; },
    drops, trails, step, resize, setIntensity,
  };
}

export type RainField = ReturnType<typeof createRainField>;
