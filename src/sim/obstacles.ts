import { random } from './math.ts';
import { slice } from './river.ts';

export type Kind = 'tiang' | 'kayu' | 'eceng' | 'feri' | 'tongkang';

export interface Obstacle {
  kind: Kind;
  s: number;
  d: number;
  /** Angle to the river. */
  turn: number;
  /** Radius of each circle, and where the circles sit along its length. */
  radius: number;
  parts: number[];
  /** Metres per second carried by the river. */
  drift: number;
  /** Plants slow a boat down instead of stopping it. */
  soft: boolean;
  seed: number;
}

export const FERRY = { reach: 19, period: 30 };
export const PIERS = [-12.5, 12.5];

const LOGS: [number, number, number][] = [
  [92, 7, 0.9], [262, -9, -0.7], [330, 5, 1.3], [418, -4, 0.5], [488, 12, -1.1],
  [640, -6, 0.8], [772, 9, -0.6], [842, 2, 1.2], [958, -8, 0.4], [1032, 8, -0.9], [1108, -3, 1.0],
];
const WEEDS: [number, number, number][] = [
  [196, 9, 3.6], [236, 14, 3], [300, -15, 3.8], [398, 10, 3.4], [446, -13, 3.2], [534, -7, 3.4],
  [604, 20, 4.2], [742, -11, 3.4], [812, 14, 3.6], [928, 10, 3.6], [1000, -14, 3.6], [1072, -11, 3], [1146, 10, 3.4],
];

export function makeObstacles(): Obstacle[] {
  const rnd = random(1771);
  const list: Obstacle[] = [];
  const base = { turn: 0, drift: 0, soft: false };
  for (const d of PIERS) list.push({ ...base, kind: 'tiang', s: 150, d, radius: 2.5, parts: [0], seed: rnd() });
  for (const [s, d, turn] of LOGS) list.push({ ...base, kind: 'kayu', s, d, turn, radius: 0.5, parts: [-1.9, 0, 1.9], drift: 0.35, seed: rnd() });
  for (const [s, d, radius] of WEEDS) list.push({ ...base, kind: 'eceng', s, d, radius, parts: [0], drift: 0.25, soft: true, seed: rnd() });
  list.push({ ...base, kind: 'feri', s: 700, d: 0, turn: Math.PI / 2, radius: 2.9, parts: [-6, -3, 0, 3, 6], seed: rnd() });
  list.push({ ...base, kind: 'tongkang', s: 902, d: -17, turn: 0.04, radius: 3.2, parts: [-8, -4, 0, 4, 8], seed: rnd() });
  return list.sort((a, b) => a.s - b.s);
}

/** Where an obstacle is at a moment of the race. */
export function locateObstacle(o: Obstacle, time: number): { s: number; d: number } {
  if (o.kind === 'feri') return { s: o.s, d: FERRY.reach * Math.sin((time / FERRY.period) * Math.PI * 2 + 0.6) };
  if (!o.drift) return o;
  const s = o.s + o.drift * time;
  const c = slice(s);
  const room = Math.min(c.left, c.right) - o.radius - 1;
  return { s, d: Math.max(-room, Math.min(room, o.d + Math.sin(time * 0.21 + o.seed * 9) * 0.5)) };
}

/** Half the width that an obstacle takes up across the river. */
export function breadth(o: Obstacle): number {
  return o.radius + Math.abs(Math.sin(o.turn)) * Math.max(...o.parts.map(Math.abs));
}

