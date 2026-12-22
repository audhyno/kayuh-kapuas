import { clamp, wrap } from './math.ts';
import { crossCurrent, current, locate, slice } from './river.ts';

export type Side = -1 | 1;
/** How well a stroke was timed. */
export type Timing = 'awal' | 'pas' | 'telat';

/** Seconds between two strokes that fits the swing of the paddle. */
export const TEMPO = 0.56;
export const WINDOW = { from: 0.45, to: 0.7 };
/** Holding a side longer than this drags the paddle and turns the boat. */
export const HOLD = 0.17;

export const BOAT = { length: 5.6, reach: 1.75, radius: 0.72 };

export interface Boat {
  x: number;
  z: number;
  /** Heading. */
  h: number;
  /** Speed through the water: ahead and to the right. */
  u: number;
  v: number;
  /** Turning speed. */
  r: number;
  s: number;
  d: number;
  /** Seconds since the last stroke. */
  since: number;
  last: Side;
  timing: Timing;
  /** 0 to 1, grows with well timed strokes. */
  rhythm: number;
  /** Side whose paddle is held in the water, and for how long. */
  hold: Side | 0;
  held: number;
  /** Seconds left of being shaken by a bump. */
  dazed: number;
  /** Strength of the paddler. */
  power: number;
  /** Pull of the river that helps to stay in line. */
  help: number;
  /** Slowed down by plants, 0 to 1. */
  tangled: number;
  strokes: number;
  clean: number;
  /** 1 once the boat lies still after the finish. */
  anchor: number;
}

export function makeBoat(s: number, d: number, power = 1, help = 0.4): Boat {
  const c = slice(s);
  return {
    x: c.x + Math.cos(c.h) * d,
    z: c.z + Math.sin(c.h) * d,
    h: c.h,
    u: 0, v: 0, r: 0, s, d,
    since: 9, last: 1, timing: 'telat', rhythm: 0,
    hold: 0, held: 0, dazed: 0, power, help, tangled: 0, strokes: 0, clean: 0, anchor: 0,
  };
}

/** One stroke of the paddle. Returns how well it was timed. */
export function stroke(b: Boat, side: Side): Timing {
  const t = b.since;
  const timing: Timing = t < WINDOW.from ? 'awal' : t <= WINDOW.to ? 'pas' : 'telat';
  // While one side steers, the other side may paddle on its own.
  const alternates = side !== b.last || b.hold === -side;
  let q = timing === 'awal' ? clamp((t / WINDOW.from) ** 2 * 0.8, 0.05, 0.75) : 1;
  if (!alternates) q *= 0.6;
  if (timing === 'pas' && alternates) b.rhythm = Math.min(1, b.rhythm + 0.075);
  else if (timing === 'awal') b.rhythm = Math.max(0, b.rhythm - 0.13);
  b.u += (1.32 + 1.12 * b.rhythm) * q * b.power;
  if (b.hold === -side) b.r += b.hold * 0.09;
  b.last = side;
  b.timing = timing;
  b.since = 0;
  b.strokes++;
  if (timing === 'pas') b.clean++;
  return timing;
}

/** Moves a boat by one step. Returns the speed at which it hit a bank, or 0. */
export function move(b: Boat, dt: number): number {
  b.since += dt;
  b.dazed = Math.max(0, b.dazed - dt);
  b.held = b.hold ? b.held + dt : 0;
  if (b.since > 1.1) b.rhythm = Math.max(0, b.rhythm - 0.22 * dt);

  const river = slice(b.s);
  const steering = b.hold !== 0 && b.held > HOLD;
  let turn = -2.6 * b.r + wrap(river.h - b.h) * b.help;
  // It always comes to rest pointing at the other bank, so the far side of the river stays in view.
  if (b.anchor) turn += (wrap(river.h + (b.d > 0 ? -1 : 1) * (b.anchor > 0.25 ? 1.25 : 1.8) - b.h) * 1.9 - b.r) * Math.min(1, b.anchor * 4);
  if (steering) turn += b.hold * (0.55 + 0.115 * Math.min(b.u, 10));
  b.r += turn * dt;
  b.h = wrap(b.h + b.r * dt);

  const drag = 0.05 * b.u + 0.044 * b.u * Math.abs(b.u) + (steering ? 0.16 * b.u : 0) + b.tangled * 0.75 * b.u + b.anchor * 0.85 * b.u;
  b.u -= drag * dt;
  // The hull slides a little sideways in a turn.
  b.v += (-3.1 * b.v - b.u * b.r * 0.55) * dt;

  const flow = current(b.s, b.d) * (1 - b.anchor);
  const cross = crossCurrent(b.s) * (1 - b.anchor);
  const sh = Math.sin(b.h);
  const ch = Math.cos(b.h);
  const sr = Math.sin(river.h);
  const cr = Math.cos(river.h);
  b.x += (sh * b.u + ch * b.v + sr * flow + cr * cross) * dt;
  b.z += (-ch * b.u + sh * b.v - cr * flow + sr * cross) * dt;

  const p = locate(b.x, b.z, b.s);
  b.s = p.s;
  b.d = p.d;
  return bank(b);
}

function bank(b: Boat): number {
  const c = slice(b.s);
  const lean = Math.abs(Math.sin(b.h - c.h)) * BOAT.reach;
  const min = -c.left + 1.1 + lean;
  const max = c.right - 1.1 - lean;
  if (b.d >= min && b.d <= max) return 0;
  const side: Side = b.d < min ? -1 : 1;
  const over = side < 0 ? min - b.d : b.d - max;
  b.x -= Math.cos(c.h) * side * over;
  b.z -= Math.sin(c.h) * side * over;
  b.d -= side * over;
  const into = Math.max(0, Math.sin(b.h - c.h) * side * b.u + b.v * side);
  // Turn the bow back along the river.
  b.h = wrap(b.h - side * Math.min(0.05, 0.02 + into * 0.02));
  b.r -= side * into * 0.16;
  b.v = -side * into * 0.3;
  b.u *= 1 - clamp(into * 0.16, 0.012, 0.5);
  if (into > 0.9) b.rhythm *= 0.5;
  return into;
}

/** The two circles that stand for the hull. */
export function hull(b: Boat, front: boolean) {
  const o = front ? BOAT.reach : -BOAT.reach;
  return { x: b.x + Math.sin(b.h) * o, z: b.z - Math.cos(b.h) * o };
}

/** Pushes a boat out of a solid circle. Returns the speed of the hit, or 0. */
export function bumpInto(b: Boat, x: number, z: number, radius: number, mass = 1): number {
  let hit = 0;
  for (const front of [true, false]) {
    const c = hull(b, front);
    const dx = c.x - x;
    const dz = c.z - z;
    const reach = radius + BOAT.radius;
    const dist = Math.hypot(dx, dz) || 0.001;
    if (dist >= reach) continue;
    const nx = dx / dist;
    const nz = dz / dist;
    b.x += nx * (reach - dist);
    b.z += nz * (reach - dist);
    const sh = Math.sin(b.h);
    const ch = Math.cos(b.h);
    const vx = sh * b.u + ch * b.v;
    const vz = -ch * b.u + sh * b.v;
    const into = -(vx * nx + vz * nz);
    // Which way the push turns the hull.
    const lever = (front ? 1 : -1) * (nx * ch + nz * sh);
    b.r += clamp(lever * (0.25 + Math.max(0, into) * 0.12), -0.9, 0.9) * mass;
    if (into <= 0) continue;
    const give = into * (1 + 0.25) * mass;
    const wx = vx + nx * give;
    const wz = vz + nz * give;
    b.u = wx * sh - wz * ch;
    b.v = wx * ch + wz * sh;
    hit = Math.max(hit, into);
  }
  return hit;
}
