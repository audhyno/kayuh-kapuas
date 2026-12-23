import { clamp, cos, hypot, sin, sq, wrap } from './math.ts';
import { crossCurrent, current, inParit, locate, slice, type Contact } from './river.ts';

export type Side = -1 | 1;
/** How well a stroke was timed. */
export type Timing = 'awal' | 'pas' | 'telat';

/** Seconds between two strokes that fits the swing of the paddle. */
export const TEMPO = 0.56;
export const WINDOW = { from: 0.45, to: 0.7 };
/** Holding a side longer than this drags the paddle and turns the boat. */
export const HOLD = 0.17;

/** The hull as circles: how far ahead of the middle, and how wide. Close enough together that nothing slips between them. */
export const HULL: readonly (readonly [number, number])[] = [[2.6, 0.28], [1.4, 0.5], [0, 0.56], [-1.4, 0.5], [-2.6, 0.28]];
/** Resistance against turning, for a hull of six metres and weight 1. */
const INERTIA = 2.9;
/** One shout of the crew: seconds of extra speed. */
export const GAS = 2.2;

/**
 * Kinds of boats. None is better everywhere: what one gains on the straight it loses in a bend or in a crowd.
 * `push`: strength of a stroke. `drag`: resistance of the water. `turn`: how quickly it comes round.
 * `hurt`: how much a bump costs. `spirit`: how fast energy grows.
 */
export const KINDS = [
  { id: 'sampan', name: 'Sampan', push: 1, drag: 1, turn: 1, hurt: 1, spirit: 1 },
  { id: 'kolek', name: 'Kolek', push: 1.03, drag: 1.065, turn: 1.3, hurt: 1, spirit: 1.05 },
  { id: 'jongkong', name: 'Jongkong', push: 0.985, drag: 1.035, turn: 0.95, hurt: 0.4, spirit: 1.2 },
  { id: 'lancang', name: 'Lancang', push: 1, drag: 0.94, turn: 0.78, hurt: 1.25, spirit: 0.85 },
] as const;

export interface Boat {
  /** Place in `KINDS`. */
  kind: number;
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
  /** 0 to 1; every third is one burst of speed. */
  energy: number;
  /** Seconds left of a burst. */
  gas: number;
  /** 0 to 1 while riding the wake of a boat ahead. */
  draft: number;
  /** Seconds in a row spent touching something. */
  stuck: number;
  /** The same, but only for banks and what is moored there. It fades slowly, so bumping into the same corner again and again adds up. `way`: the side that leads out. */
  trap: number;
  way: number;
  /** Seconds since such a touch: a boat that keeps pushing bounces a little every time. */
  rub: number;
}

export function makeBoat(s: number, d: number, power = 1, help = 0.4, kind = 0): Boat {
  const c = slice(s);
  return {
    kind,
    x: c.x + cos(c.h) * d,
    z: c.z + sin(c.h) * d,
    h: c.h,
    u: 0, v: 0, r: 0, s, d,
    since: 9, last: 1, timing: 'telat', rhythm: 0,
    hold: 0, held: 0, dazed: 0, power, help, tangled: 0, strokes: 0, clean: 0, anchor: 0, energy: 0, gas: 0, draft: 0, stuck: 0, trap: 0, way: 0, rub: 9,
  };
}

/**
 * One stroke of the paddle. Returns how well it was timed. A stroke from another device arrives late:
 * `t` is then the time that really lay between it and the one before, `ago` how long the newest stroke is past.
 */
export function stroke(b: Boat, side: Side, t = b.since, ago = 0): Timing {
  const timing: Timing = t < WINDOW.from ? 'awal' : t <= WINDOW.to ? 'pas' : 'telat';
  // While one side steers, the other side may paddle on its own.
  const alternates = side !== b.last || b.hold === -side;
  let q = timing === 'awal' ? clamp(sq(t / WINDOW.from) * 0.8, 0.05, 0.75) : 1;
  if (!alternates) q *= 0.6;
  if (timing === 'pas' && alternates) b.rhythm = Math.min(1, b.rhythm + 0.075);
  else if (timing === 'awal') b.rhythm = Math.max(0, b.rhythm - 0.13);
  b.u += (1.32 + 1.12 * b.rhythm) * q * b.power * KINDS[b.kind].push * (b.gas > 0 ? 1.3 : 1);
  if (b.hold === -side) b.r += b.hold * 0.09;
  b.last = side;
  b.timing = timing;
  b.since = ago;
  b.strokes++;
  if (timing === 'pas') {
    b.clean++;
    if (alternates) b.energy = Math.min(1, b.energy + (0.003 + 0.008 * b.rhythm) * KINDS[b.kind].spirit);
  }
  return timing;
}

/** Uses a third of the energy for a burst of speed. */
export function burst(b: Boat): boolean {
  if (b.energy < 0.333 || b.gas > 0.4) return false;
  b.energy = Math.max(0, b.energy - 0.3334);
  b.gas = GAS;
  b.u += 1.4;
  return true;
}

/** Moves a boat by one step through open water. */
export function move(b: Boat, dt: number) {
  b.since += dt;
  b.dazed = Math.max(0, b.dazed - dt);
  b.gas = Math.max(0, b.gas - dt);
  b.held = b.hold ? b.held + dt : 0;
  if (b.since > 1.1) b.rhythm = Math.max(0, b.rhythm - 0.22 * dt);

  const river = slice(b.s);
  const steering = b.hold !== 0 && b.held > HOLD;
  // Someone who is wedged in somewhere gets turned back along the river.
  const off = wrap(river.h - b.h);
  // The same for someone who faces the wrong way: nobody paddles back on purpose for long.
  let turn = -2.6 * b.r + off * (b.help + Math.min(2.4, Math.max(0, Math.max(b.stuck, b.trap) - 0.5) * 2) + (Math.abs(off) > 1.6 && !b.anchor ? 1.4 : 0));
  // It always comes to rest pointing at the other bank, so the far side of the river stays in view.
  if (b.anchor) turn += (wrap(river.h + (b.d > 0 ? -1 : 1) * (b.anchor > 0.25 ? 1.25 : 1.8) - b.h) * 1.9 - b.r) * Math.min(1, b.anchor * 4);
  if (steering) turn += b.hold * (0.55 + 0.115 * Math.min(b.u, 10)) * KINDS[b.kind].turn;
  b.r += turn * dt;
  b.h = wrap(b.h + b.r * dt);

  if (b.gas > 0) b.u += 3.2 * b.power * dt;
  const drag = (0.05 * b.u + 0.044 * b.u * Math.abs(b.u)) * (1 - 0.24 * b.draft) * KINDS[b.kind].drag + (steering ? 0.16 * b.u : 0) + b.tangled * 0.75 * b.u + b.anchor * 0.85 * b.u;
  b.u -= drag * dt;
  // The hull slides a little sideways in a turn.
  b.v += (-3.1 * b.v - b.u * b.r * 0.55) * dt;

  const flow = current(b.s, b.d) * (1 - b.anchor);
  const cross = inParit(b.s, b.d) ? 0 : crossCurrent(b.s) * (1 - b.anchor);
  const sh = sin(b.h);
  const ch = cos(b.h);
  const sr = sin(river.h);
  const cr = cos(river.h);
  b.x += (sh * b.u + ch * b.v + sr * flow + cr * cross) * dt;
  b.z += (-ch * b.u + sh * b.v - cr * flow + sr * cross) * dt;

  settle(b);
}

/** Works out where on the river the boat is. */
export function settle(b: Boat) {
  const p = locate(b.x, b.z, b.s);
  b.s = p.s;
  b.d = p.d;
}

/** Middle of one of the hull's circles. */
const spot = (b: Boat, ahead: number) => ({ x: b.x + sin(b.h) * ahead, z: b.z - cos(b.h) * ahead });

/** Speed of the hull at a point along its length. */
function speedAt(b: Boat, ahead: number) {
  const sh = sin(b.h);
  const ch = cos(b.h);
  const side = b.v + b.r * ahead;
  return { x: sh * b.u + ch * side, z: -ch * b.u + sh * side };
}

/** Changes speed and turning by a knock at one point of the hull. */
function knock(b: Boat, ahead: number, nx: number, nz: number, power: number) {
  const sh = sin(b.h);
  const ch = cos(b.h);
  const across = nx * ch + nz * sh;
  b.u += (nx * sh - nz * ch) * power;
  b.v += across * power;
  b.r = clamp(b.r + (across * ahead * power) / INERTIA, -1.15, 1.15);
}

const heavy = (b: Boat, ahead: number, nx: number, nz: number) => 1 + sq((nx * cos(b.h) + nz * sin(b.h)) * ahead) / INERTIA;

/**
 * Pushes the hull out of something solid. `test` tells how deep a circle reaches into it.
 * Returns the speed of the hit; 0 when nothing was touched, a little more than 0 for a rub.
 */
export function meet(b: Boat, test: (x: number, z: number, radius: number) => Contact | null): number {
  let hit = 0;
  for (let pass = 0; pass < 3; pass++) {
    let worst: Contact | null = null;
    let at = 0;
    for (const [ahead, radius] of HULL) {
      const p = spot(b, ahead);
      const c = test(p.x, p.z, radius);
      if (c && (!worst || c.depth > worst.depth)) {
        worst = c;
        at = ahead;
      }
    }
    if (!worst) break;
    const { nx, nz, depth } = worst;
    b.x += nx * depth;
    b.z += nz * depth;
    const v = speedAt(b, at);
    const into = -((v.x - (worst.vx ?? 0)) * nx + (v.z - (worst.vz ?? 0)) * nz);
    hit = Math.max(hit, 0.01, into);
    if (into <= 0) continue;
    knock(b, at, nx, nz, (into * 1.22) / heavy(b, at, nx, nz));
    // Wood on wood takes away some of the speed along the wall as well.
    b.u *= 1 - clamp(into * 0.035, 0.004, 0.3) * KINDS[b.kind].hurt;
  }
  return hit;
}

/** Two boats push each other aside. Returns the speed at which they met. With `only`, the second boat is steered elsewhere and does not give way here. */
export function shove(a: Boat, b: Boat, only = false): number {
  let depth = 0;
  let best: { fa: number; fb: number; nx: number; nz: number } | null = null;
  for (const [fa, ra] of HULL) {
    const p = spot(a, fa);
    for (const [fb, rb] of HULL) {
      const q = spot(b, fb);
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      const dist = hypot(dx, dz);
      const over = ra + rb - dist;
      if (over <= depth) continue;
      depth = over;
      best = dist > 0.001 ? { fa, fb, nx: dx / dist, nz: dz / dist } : { fa, fb, nx: cos(a.h), nz: sin(a.h) };
    }
  }
  if (!best) return 0;
  const { fa, fb, nx, nz } = best;
  a.x += nx * depth * 0.5;
  a.z += nz * depth * 0.5;
  if (!only) {
    b.x -= nx * depth * 0.5;
    b.z -= nz * depth * 0.5;
  }
  const va = speedAt(a, fa);
  const vb = speedAt(b, fb);
  const into = -((va.x - vb.x) * nx + (va.z - vb.z) * nz);
  if (into <= 0) return 0.01;
  const power = (into * 1.2) / (heavy(a, fa, nx, nz) + heavy(b, fb, nx, nz));
  knock(a, fa, nx, nz, power);
  if (!only) knock(b, fb, -nx, -nz, power);
  return into;
}
