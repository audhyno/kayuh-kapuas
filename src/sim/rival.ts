import { HOLD, TEMPO, stroke, type Boat, type Side, type Timing } from './boat.ts';
import { clamp, random, wrap } from './math.ts';
import { breadth, locateObstacle, type Obstacle } from './obstacles.ts';
import { slice, thalweg } from './river.ts';

export interface Rival {
  boat: Boat;
  /** Usual distance from the fast water. */
  lane: number;
  /** How far a stroke may miss the beat. */
  loose: number;
  /** How much it uses the fast water, 0 to 1. */
  wits: number;
  next: number;
  aim: number;
  rnd: () => number;
}

export function makeRival(boat: Boat, lane: number, loose: number, wits: number, seed: number): Rival {
  return { boat, lane, loose, wits, next: 0.2 + lane * 0.01, aim: boat.d, rnd: random(seed) };
}

/** Paddles and steers one rival with the same controls a player has. */
export function drive(r: Rival, obstacles: Obstacle[], boats: Boat[], time: number, dt: number): Timing | null {
  const b = r.boat;
  const speed = Math.max(4, b.u + 1.5);
  const here = slice(b.s);
  const edge = Math.min(here.left, here.right, 30) - 3.4;

  let want = clamp(thalweg(b.s + 14) * r.wits + r.lane, -edge, edge);
  // Leave the way free for whatever comes next.
  for (let pass = 0; pass < 2; pass++) {
    for (const o of obstacles) {
      if (o.s < b.s - 12 || o.s > b.s + 90) continue;
      const eta = clamp((o.s - b.s) / speed, 0, 6);
      const p = locateObstacle(o, time + eta);
      const ahead = p.s - b.s;
      if (ahead < -4 || ahead > 46) continue;
      const room = breadth(o) + (o.soft ? 1.2 : 2.3);
      const off = want - p.d;
      if (Math.abs(off) >= room) continue;
      let way: Side = (Math.abs(b.d - p.d) > 1 ? b.d > p.d : off >= 0) ? 1 : -1;
      if (Math.abs(p.d + way * room) > edge) way = -way as Side;
      want = p.d + way * room;
    }
  }
  for (const o of boats) {
    if (o === b) continue;
    const ahead = o.s - b.s;
    if (ahead > 0 && ahead < 11 && Math.abs(o.d - want) < 2.1 && o.u < b.u + 0.8) want += (b.d >= o.d ? 1 : -1) * 2.4;
  }
  want = clamp(want, -edge, edge);
  r.aim += clamp(want - r.aim, -7 * dt, 7 * dt);

  const course = slice(b.s + 5).h + clamp((r.aim - b.d) * 0.075, -0.5, 0.5);
  const error = wrap(course - b.h) - b.r * 0.3;
  if (b.hold) {
    if (b.hold * error < 0.015 || b.held > 1.4) b.hold = 0;
  } else if (Math.abs(error) > 0.1) {
    b.hold = error > 0 ? 1 : -1;
    b.held = HOLD * 0.5;
  }

  if (b.since < r.next) return null;
  r.next = TEMPO + (r.rnd() - 0.5) * r.loose + (r.rnd() < r.loose * 0.12 ? 0.35 : 0);
  return stroke(b, b.hold ? (-b.hold as Side) : (-b.last as Side));
}
