import { clamp, random } from './math.ts';
import { LENGTH, at, front, island, slice, type Contact } from './river.ts';

export type Kind = 'tiang' | 'kayu' | 'eceng' | 'feri' | 'tongkang' | 'kargo' | 'wisata' | 'bandong' | 'klotok' | 'keramba' | 'lanting' | 'tambat';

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
export const PIERS = [-12.5, 12.5];

const LOGS: [number, number, number][] = [
  [96, -1, 0.9], [262, -3, -0.7], [418, -3, 0.5], [488, -2, -1.1],
  [640, -6, 0.8], [772, -7, -0.6], [842, 0, 1.2], [958, 4, 0.4], [1032, 1, -0.9], [1112, -3, 1.0],
];
const WEEDS: [number, number, number][] = [
  [196, 9, 3.6], [300, -12, 3.4], [398, 10, 3.4], [446, -13, 3.2], [534, -7, 3.4],
  [604, 20, 4.2], [742, -11, 3.4], [812, 12, 3.6], [928, 10, 3.6], [1000, 14, 3.4], [1072, -9, 3], [1146, 10, 3.4],
];
/** River traffic: kind, where it starts, metres to the right, metres per second. */
const TRAFFIC: [Kind, number, number, number][] = [
  // A cargo houseboat on its way up to Sanggau, met around the great mosque.
  ['bandong', 540, 4, -2.6],
  // One going down, caught up with after the harbour.
  ['bandong', 472, 9, 4.6],
  // Water taxis.
  ['klotok', 505, -7.6, -3.4],
  ['klotok', 1590, -12, -4.2],
];

/** Which side, and how far along: moored against the boardwalk, two to a gap at most. */
function moored(rnd: () => number): { s: number; side: -1 | 1; turn: number }[] {
  const list: { s: number; side: -1 | 1; turn: number }[] = [];
  for (const side of [-1, 1] as const) {
    for (let s = 62; s < LENGTH + 120; s += 15 + rnd() * 17) {
      const clear = [-5, 0, 5].every((o) => front(s + o, side) === 'gertak');
      if (!clear || Math.abs(s - 150) < 12) continue;
      list.push({ s, side, turn: rnd() < 0.5 ? 0 : Math.PI });
    }
  }
  return list;
}

/** Everything in the water that can be hit. The same for everyone in every race. */
export function makeObstacles(): Obstacle[] {
  const rnd = random(1771);
  const list: Obstacle[] = [];
  const base = { turn: 0, speed: 0, loose: false, soft: false, aside: false, round: 0.1, nose: 0 };
  for (const d of PIERS) list.push({ ...base, kind: 'tiang', s: 150, d, long: 5.6, wide: 2.7, round: 0.4, seed: rnd() });
  for (const [s, d, turn] of LOGS) list.push({ ...base, kind: 'kayu', s, d, turn, long: 2.15, wide: 0, round: 0.5, speed: 0.2, loose: true, seed: rnd() });
  for (const [s, d, radius] of WEEDS) list.push({ ...base, kind: 'eceng', s, d, long: 0, wide: 0, round: radius, speed: 0.25, loose: true, soft: true, seed: rnd() });
  for (const [kind, s, d, speed] of TRAFFIC) {
    const big = kind === 'bandong';
    list.push({ ...base, kind, s, d, turn: speed < 0 ? Math.PI : 0, long: big ? 8.6 : 4.4, wide: big ? 1.9 : 0.7, round: 0.35, nose: big ? 3.6 : 2, speed, seed: rnd() });
  }
  list.push({ ...base, kind: 'feri', s: 700, d: 0, turn: Math.PI / 2, long: 9.7, wide: 2.4, round: 0.8, seed: rnd() });

  // Things that lie along the banks. `off` is the distance from the bank to their middle.
  const along = (kind: Kind, s: number, side: -1 | 1, off: number, long: number, wide: number, nose = 0) => {
    const c = slice(s);
    list.push({ ...base, kind, s, d: side * ((side < 0 ? c.left : c.right) - off), long, wide, nose, aside: true, seed: rnd() });
  };
  // No gaps behind them that a sampan could get wedged in.
  along('kargo', 858, -1, 5.4, 28.6, 4.9, 15);
  along('tongkang', 915, -1, 3.4, 10.6, 3.1);
  along('bandong', 814, -1, 2.6, 8.8, 2.15, 3.6);
  along('wisata', 552, -1, 2.2, 6.5, 1.8, 3);
  along('keramba', 232, 1, 3.8, 5.2, 3.5);
  along('keramba', 756, 1, 3.8, 5.2, 3.5);
  along('keramba', 1158, -1, 3.8, 5.2, 3.5);
  along('lanting', 214, -1, 3.1, 4, 2.8);
  along('lanting', 286, -1, 3.1, 4, 2.8);
  along('lanting', 800, 1, 3.1, 4, 2.8);
  const taken = list.filter((o) => o.aside);
  for (const m of moored(rnd)) {
    const c = slice(m.s);
    const d = m.side * ((m.side < 0 ? c.left : c.right) - 0.72);
    if (taken.some((o) => Math.sign(o.d) === m.side && Math.abs(o.s - m.s) < o.long + 5)) continue;
    list.push({ ...base, kind: 'tambat', s: m.s, d, turn: m.turn, long: 2.5, wide: 0.42, aside: true, seed: rnd() });
  }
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
  if (o.kind === 'feri') return { s: o.s, d: FERRY.reach * Math.sin((time / FERRY.period) * Math.PI * 2 + 0.6) };
  if (!o.speed) return o;
  const s = o.s + o.speed * time;
  const c = slice(s);
  const room = Math.min(c.left, c.right) - breadth(o) - 2;
  const d = o.loose ? o.d + Math.sin(time * 0.21 + o.seed * 9) * 0.5 : o.d;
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
export const breadth = (o: Obstacle) => o.round + Math.abs(Math.sin(o.turn)) * o.long + Math.abs(Math.cos(o.turn)) * o.wide;
/** Distance from its middle within which something can touch it. */
export const span = (o: Obstacle) => Math.hypot(o.long, o.wide) + o.round;

/** Gap between a circle and an obstacle; negative when they overlap. `n` receives the way out. */
export function gap(o: Obstacle, p: Pose, x: number, z: number, radius: number, n?: Contact): number {
  const dx = x - p.x;
  const dz = z - p.z;
  const sh = Math.sin(p.h);
  const ch = Math.cos(p.h);
  const across = dx * ch + dz * sh;
  const ahead = dx * sh - dz * ch;
  // Ships get narrower towards the bow.
  const nose = o.nose ? clamp((ahead - o.long + o.nose) / o.nose, 0, 1) : 0;
  const wide = o.wide * (1 - 0.72 * nose);
  let ox = across - clamp(across, -wide, wide);
  let oz = ahead - clamp(ahead, -o.long, o.long);
  let dist = Math.hypot(ox, oz);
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
    const l = Math.hypot(ox, oz);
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

/** Rows of oranges: first metre, how many, from where to where across the river. */
const ROWS: [number, number, number, number][] = [
  [52, 5, -3, 3], [124, 6, 0, 0], [206, 6, 0, -9], [272, 6, 8, 12], [330, 5, 9, 4], [424, 5, 8, -8],
  [500, 6, 0, 8], [566, 6, 11, 12], [662, 5, 2, -4], [722, 5, 4, -3], [786, 6, -4, 4], [872, 6, -6, -10],
  [940, 5, 2, 6], [1040, 6, 12, 13], [1096, 5, 10, 4], [1176, 6, -6, 6],
];

export function makeTreats(): Treat[] {
  const list: Treat[] = [];
  for (const [from, count, a, b] of ROWS) for (let i = 0; i < count; i++) list.push({ kind: 'jeruk', s: from + i * 5.2, d: a + ((b - a) * i) / (count - 1) });
  // Rich pickings in the canal.
  for (let s = 1016; s < 1106; s += 9) {
    const i = island(s);
    if (i) list.push({ kind: 'jeruk', s, d: -(i.outer + 4.2) });
  }
  list.push({ kind: 'buaya', s: 350, d: -2 }, { kind: 'buaya', s: 1061, d: -((island(1061)?.outer ?? 40) + 4.2) }, { kind: 'buaya', s: 752, d: 1 });
  return list.sort((a, b) => a.s - b.s);
}

