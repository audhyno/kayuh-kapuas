import { clamp, cos, hypot, random, sin } from './math.ts';
import type { Layout } from './courses.ts';
import { LENGTH, PARIT, at, course, front, island, shore, slice, type Contact } from './river.ts';

export type Kind = 'tiang' | 'kayu' | 'eceng' | 'feri' | 'tongkang' | 'kargo' | 'wisata' | 'bandong' | 'klotok' | 'rakit' | 'keramba' | 'lanting' | 'tambat';

export interface Obstacle {
  kind: Kind;
  s: number;
  d: number;
  /** Angle to the river. */
  turn: number;
  /** Half its length along its own heading and half its width, and how far its corners are rounded off. */
  long: number;
  wide: number;
  round: number;
  /** Length of the bow, over which it narrows. */
  nose: number;
  /** Metres per second along the river; negative goes upstream. */
  speed: number;
  /** Swings a little to the sides, like things that float freely. */
  loose: boolean;
  /** Plants slow a boat down instead of stopping it. */
  soft: boolean;
  /** Lies so close to the bank that rivals never get there. */
  aside: boolean;
  seed: number;
}

export const FERRY = { reach: 17.5, period: 30 };
const SHIPS = { bandong: { long: 8.6, wide: 1.9, nose: 3.6 }, klotok: { long: 4.4, wide: 0.7, nose: 2 }, rakit: { long: 9, wide: 2, nose: 0 } };

/** Which side, and how far along: moored against the boardwalk, two to a gap at most. */
function moored(rnd: () => number): { s: number; side: -1 | 1; turn: number }[] {
  const list: { s: number; side: -1 | 1; turn: number }[] = [];
  for (const side of [-1, 1] as const) {
    for (let s = 62; s < LENGTH + 120; s += 15 + rnd() * 17) {
      const clear = [-5, 0, 5].every((o) => front(s + o, side) === 'gertak');
      if (!clear || (course.bridge && Math.abs(s - course.bridge) < 12) || course.gertak.some((g) => Math.abs(s - g) < 5)) continue;
      list.push({ s, side, turn: rnd() < 0.5 ? 0 : Math.PI });
    }
  }
  return list;
}

const BASE = { turn: 0, speed: 0, loose: false, soft: false, aside: false, round: 0.1, nose: 0 };

/** Everything that is on this river in every race: piers, ships, the ferry and what lies along the banks. */
function always(rnd: () => number): Obstacle[] {
  const list: Obstacle[] = [];
  for (const d of course.piers) list.push({ ...BASE, kind: 'tiang', s: course.bridge!, d, long: 5.6, wide: 2.7, round: 0.4, seed: rnd() });
  for (const [kind, s, d, speed] of course.traffic) list.push({ ...BASE, kind, s, d, turn: speed < 0 ? Math.PI : 0, ...SHIPS[kind], round: 0.35, speed, seed: rnd() });
  if (course.ferry) list.push({ ...BASE, kind: 'feri', s: course.ferry, d: 0, turn: Math.PI / 2, long: 9.7, wide: 2.4, round: 0.8, seed: rnd() });
  for (const [kind, s, side, off, long, wide, nose] of course.moored) {
    const c = slice(s);
    list.push({ ...BASE, kind, s, d: side * ((side < 0 ? c.left : c.right) - off), long, wide, nose, aside: true, seed: rnd() });
  }
  const taken = list.filter((o) => o.aside);
  for (const m of moored(rnd)) {
    const c = slice(m.s);
    const d = m.side * ((m.side < 0 ? c.left : c.right) - 0.72);
    // Nor so near to a bigger one that a sampan would just fit in between and not get out.
    if (taken.some((o) => Math.sign(o.d) === m.side && Math.abs(o.s - m.s) < o.long + 13)) continue;
    list.push({ ...BASE, kind: 'tambat', s: m.s, d, turn: m.turn, long: 2.5, wide: 0.42, aside: true, seed: rnd() });
  }
  return list;
}

const log = (s: number, d: number, turn: number, seed: number): Obstacle => ({ ...BASE, kind: 'kayu', s, d, turn, long: 2.15, wide: 0, round: 0.5, speed: 0.2, loose: true, seed });
const weed = (s: number, d: number, radius: number, seed: number): Obstacle => ({ ...BASE, kind: 'eceng', s, d, long: 0, wide: 0, round: radius, speed: 0.25, loose: true, soft: true, seed });

/** Distance between two things, measured from a few points along the first. */
function apart(a: Obstacle, p: Pose, b: Obstacle, q: Pose): number {
  let least = Infinity;
  for (let i = -2; i <= 2; i++) {
    const f = (i / 2) * a.long;
    least = Math.min(least, gap(b, q, p.x + sin(p.h) * f, p.z - cos(p.h) * f, a.round + a.wide));
  }
  return least;
}

/** Strews logs, plants and oranges so that every layout can be raced: nothing lies in the way of ships, and there is always a way through. */
function chance(seed: number, fixed: Obstacle[]): Layout {
  const rnd = random(seed * 131 + 17);
  const out: Layout = { logs: [], weeds: [], rows: [], drinks: [] };
  const still = fixed.filter((o) => Math.abs(o.speed) < 1 && o.kind !== 'feri');
  const moving = fixed.filter((o) => Math.abs(o.speed) >= 1 || o.kind === 'feri');
  const poses = still.map((o) => ({ o, p: locateObstacle(o, 0) }));
  const room = (s: number) => {
    const c = slice(s);
    return Math.min(c.left, c.right, 24);
  };
  const free = (s: number, d: number, radius: number) => {
    const w = at(s, d);
    return !shore(w.x, w.z, s, radius) && poses.every(({ o, p }) => Math.abs(o.s - s) > span(o) + radius + 1 || gap(o, p, w.x, w.z, radius) > 0);
  };

  for (let s = 48 + rnd() * 10; s < LENGTH - 46; s += 46 + rnd() * 24) {
    const count = 4 + Math.floor(rnd() * 3);
    for (let go = 0; go < 12; go++) {
      const edge = room(s) - 3;
      const a = (rnd() * 2 - 1) * edge;
      const b = clamp(a + (rnd() * 2 - 1) * 10, -edge, edge);
      const row: [number, number, number, number] = [Math.round(s), count, Math.round(a * 2) / 2, Math.round(b * 2) / 2];
      if (!spots(row).every(([x, y]) => free(x, y, 1.6))) continue;
      out.rows.push(row);
      break;
    }
  }
  const treats = out.rows.flatMap(spots);
  for (const part of [0.34, 0.68]) for (let go = 0; go < 20; go++) {
    const s = LENGTH * (part + (rnd() - 0.5) * 0.14);
    const d = (rnd() * 2 - 1) * (room(s) - 4);
    if (!free(s, d, 2) || treats.some(([x, y]) => Math.abs(x - s) < 5 && Math.abs(y - d) < 3)) continue;
    out.drinks.push([s, d]);
    treats.push([s, d]);
    break;
  }

  const placed: Obstacle[] = [];
  const put = (o: Obstacle): boolean => {
    const reach = o.long + o.round;
    if (o.kind === 'kayu' && !free(o.s, o.d, reach + 0.6)) return false;
    if (placed.some((q) => Math.abs(q.s - o.s) < 16 + reach)) return false;
    // A way past it, wide enough for a sampan and its paddle.
    const c = slice(o.s);
    const lean = (side: -1 | 1) => Math.max(0, ...still.filter((q) => q.aside && Math.sign(q.d) === side && Math.abs(q.s - o.s) < span(q) + 5).map((q) => (side < 0 ? c.left : c.right) - Math.abs(q.d) + breadth(q)));
    const wide = breadth(o) + 0.5;
    if (Math.max(c.right - lean(1) - o.d, c.left - lean(-1) + o.d) - wide < 3.6) return false;
    if (o.soft) return true;
    if (poses.some(({ o: q }) => q.kind === 'tiang' && Math.abs(q.s - o.s) < 24)) return false;
    // Logs drift: what counts is where one is when the boats come by.
    if (treats.some(([x, y]) => Math.abs(x - o.s - (o.speed * x) / 10) < reach + 4 && Math.abs(y - o.d) < reach + 1.2)) return false;
    for (const q of moving) {
      for (let t = 0; t <= 180; t += 1) {
        if (Math.abs(q.s + q.speed * t - o.s - o.speed * t) > span(q) + reach + 3) continue;
        if (apart(o, locateObstacle(o, t), q, locateObstacle(q, t)) < 0.9) return false;
      }
    }
    return true;
  };
  const strew = (count: number, make: (s: number) => Obstacle, use: (o: Obstacle) => void) => {
    const step = (LENGTH - 170) / count;
    for (let i = 0; i < count; i++) for (let go = 0; go < 14; go++) {
      const o = make(110 + (i + rnd()) * step);
      if (!put(o)) continue;
      placed.push(o);
      use(o);
      break;
    }
  };
  const across = (s: number, part: number) => Math.round((rnd() * 2 - 1) * room(s) * part * 2) / 2;
  strew(course.busy.logs, (s) => log(Math.round(s), across(s, 0.55), Math.round((rnd() * 2.6 - 1.3) * 10) / 10, 0), (o) => out.logs.push([o.s, o.d, o.turn]));
  const large = Math.min(1, LENGTH && slice(300).left / 22);
  strew(course.busy.weeds, (s) => weed(Math.round(s), across(s, 0.75), Math.round((2 + 1.6 * rnd() * large + large) * 10) / 10, 0), (o) => out.weeds.push([o.s, o.d, o.round]));
  return out;
}

const spots = ([from, count, a, b]: [number, number, number, number]): [number, number][] => Array.from({ length: count }, (_, i) => [from + i * 5.2, a + ((b - a) * i) / (count - 1)]);

const made = new Map<string, Layout>();
/** Layout 0 is the usual one of this river; every other number gives another one, the same for everyone. */
function layoutOf(layout: number): Layout {
  if (!layout && course.own) return course.own;
  const key = `${course.id}${layout}`;
  let l = made.get(key);
  if (!l) {
    if (made.size > 40) made.clear();
    made.set(key, (l = chance(layout, always(random(1771)))));
  }
  return l;
}

/** Everything in the water that can be hit. The same for everyone who races this layout. */
export function makeObstacles(layout = 0): Obstacle[] {
  const { logs, weeds } = layoutOf(layout);
  const rnd = random(1771);
  const list = always(rnd);
  for (const [s, d, turn] of logs) list.push(log(s, d, turn, rnd()));
  for (const [s, d, radius] of weeds) list.push(weed(s, d, radius, rnd()));
  return list.sort((a, b) => a.s - b.s);
}

export interface Pose {
  s: number;
  d: number;
  x: number;
  z: number;
  /** Heading. */
  h: number;
  /** Speed over the ground. */
  vx: number;
  vz: number;
}

function place(o: Obstacle, time: number): { s: number; d: number } {
  if (o.kind === 'feri') return { s: o.s, d: FERRY.reach * sin((time / FERRY.period) * Math.PI * 2 + 0.6) };
  if (!o.speed) return o;
  const s = o.s + o.speed * time;
  const c = slice(s);
  const room = Math.min(c.left, c.right) - breadth(o) - 2;
  const d = o.loose ? o.d + sin(time * 0.21 + o.seed * 9) * 0.5 : o.d;
  return { s, d: clamp(d, -room, room) };
}

/** Where an obstacle is at a moment of the race, and how it moves. */
export function locateObstacle(o: Obstacle, time: number): Pose {
  const p = place(o, time);
  const w = at(p.s, p.d);
  if (!o.speed && o.kind !== 'feri') return { s: p.s, d: p.d, x: w.x, z: w.z, h: w.h + o.turn, vx: 0, vz: 0 };
  const q = place(o, time + 0.05);
  const v = at(q.s, q.d);
  return { s: p.s, d: p.d, x: w.x, z: w.z, h: w.h + o.turn, vx: (v.x - w.x) / 0.05, vz: (v.z - w.z) / 0.05 };
}

/** Half the room that an obstacle takes up across the river. */
export const breadth = (o: Obstacle) => o.round + Math.abs(sin(o.turn)) * o.long + Math.abs(cos(o.turn)) * o.wide;
/** Distance from its middle within which something can touch it. */
export const span = (o: Obstacle) => hypot(o.long, o.wide) + o.round;

/** Gap between a circle and an obstacle; negative when they overlap. `n` receives the way out. */
export function gap(o: Obstacle, p: Pose, x: number, z: number, radius: number, n?: Contact): number {
  const dx = x - p.x;
  const dz = z - p.z;
  const sh = sin(p.h);
  const ch = cos(p.h);
  const across = dx * ch + dz * sh;
  const ahead = dx * sh - dz * ch;
  // Ships get narrower towards the bow.
  const nose = o.nose ? clamp((ahead - o.long + o.nose) / o.nose, 0, 1) : 0;
  const wide = o.wide * (1 - 0.72 * nose);
  let ox = across - clamp(across, -wide, wide);
  let oz = ahead - clamp(ahead, -o.long, o.long);
  let dist = hypot(ox, oz);
  if (dist < 1e-6) {
    // The middle of the circle is inside: leave through the nearest side.
    const sideways = wide - Math.abs(across);
    const endways = o.long - Math.abs(ahead);
    if (sideways <= endways) [ox, oz] = [across < 0 ? -1 : 1, 0];
    else [ox, oz] = [0, ahead < 0 ? -1 : 1];
    dist = -Math.min(sideways, endways);
  } else {
    ox /= dist;
    oz /= dist;
  }
  if (nose && Math.abs(ox) > 0.5) {
    // Glance off the slanted side of the bow.
    oz = (o.wide * 0.72) / o.nose;
    const l = hypot(ox, oz);
    ox /= l;
    oz /= l;
  }
  if (n) {
    n.nx = ox * ch + oz * sh;
    n.nz = ox * sh - oz * ch;
    n.vx = p.vx;
    n.vz = p.vz;
  }
  return dist - o.round - radius;
}

/** Oranges and aloe drinks that float on the river. */
export interface Treat {
  kind: 'jeruk' | 'buaya';
  s: number;
  d: number;
}

export function makeTreats(layout = 0): Treat[] {
  const { rows, drinks } = layoutOf(layout);
  const list: Treat[] = rows.flatMap(spots).map(([s, d]) => ({ kind: 'jeruk', s, d }));
  for (const [s, d] of drinks) list.push({ kind: 'buaya', s, d });
  // Rich pickings in the canal.
  if (course.parit) {
    for (let s = PARIT.from + 13; s < PARIT.to - 6; s += 9) {
      const i = island(s);
      if (i) list.push({ kind: 'jeruk', s, d: -(i.outer + 4.2) });
    }
    list.push({ kind: 'buaya', s: 1061, d: -((island(1061)?.outer ?? 40) + 4.2) });
  }
  return list.sort((a, b) => a.s - b.s);
}
