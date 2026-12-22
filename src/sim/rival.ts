import { HOLD, TEMPO, stroke, type Boat, type Side, type Timing } from './boat.ts';
import { clamp, cos, random, wrap } from './math.ts';
import { breadth, locateObstacle, type Obstacle } from './obstacles.ts';
import { PARIT, crossCurrent, inParit, island, paritMiddle, slice, thalweg } from './river.ts';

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
  /** Takes the canal instead of the bend. */
  cut: boolean;
}

export function makeRival(boat: Boat, lane: number, loose: number, wits: number, seed: number, cut = false): Rival {
  return { boat, lane, loose, wits, cut, next: 0.2 + lane * 0.01, aim: boat.d, rnd: random(seed) };
}

/** Paddles and steers one rival with the same controls a player has. */
export function drive(r: Rival, obstacles: Obstacle[], boats: Boat[], time: number, dt: number, gust = 0): Timing | null {
  const b = r.boat;
  const speed = Math.max(4, b.u + 1.5);
  const here = slice(b.s);
  // On a narrow canal there is less room to keep away from the walls.
  const edge = Math.min(here.left, here.right, 30) - (Math.min(here.left, here.right) < 12 ? 2.2 : 3.4);
  const lane = r.lane * Math.min(1, edge / 16);

  // Whoever misses the entrance stays on the river.
  const missed = island(b.s) !== null && b.s > PARIT.from + 6 && !inParit(b.s, b.d);
  const canal = r.cut && !missed && b.s > PARIT.from - 82 && b.s < PARIT.to + 2;
  // In the canal, keep to the island side: sampans are moored on the other one.
  const inside = canal ? Math.min(paritMiddle(clamp(b.s + 9, PARIT.from - 13, PARIT.to + 12)), b.s < PARIT.from ? -24 : 0) + 0.7 : 0;
  let want = canal ? inside : clamp(thalweg(b.s + 14) * r.wits + lane, -edge, edge);
  // Leave the way free for whatever comes next.
  for (let pass = 0; pass < 2; pass++) {
    for (const o of obstacles) {
      if (o.aside || (canal && b.s > PARIT.from - 14)) continue;
      const now = o.s + o.speed * time - b.s;
      if (now < -14 || now > 95) continue;
      const eta = clamp(now / Math.max(3, speed - o.speed), 0, 7);
      const p = locateObstacle(o, time + eta);
      const ahead = p.s - b.s;
      const long = Math.abs(cos(o.turn)) * o.long;
      if (Math.abs(o.speed) < 1 ? ahead < -4 - long || ahead > 46 + long : now < -long - 4) continue;
      const room = breadth(o) + (o.soft ? 1.2 : 1.9);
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
  // Keep an arm's length from whoever paddles alongside.
  for (const o of boats) {
    if (o === b || Math.abs(o.s - b.s) > 6.5) continue;
    const side = b.d - o.d;
    if (Math.abs(side) < 2.6) want += (side >= 0 ? 1 : -1) * (2.6 - Math.abs(side)) * 1.6;
  }
  if (!canal) want = clamp(want, -edge, edge);
  else if (island(b.s)) want = clamp(want, inside - 1.6, inside + 1.6);
  const swift = canal ? 16 : 7;
  r.aim += clamp(want - r.aim, -swift * dt, swift * dt);

  const course = slice(b.s + 5).h + clamp((r.aim - b.d) * (canal ? 0.11 : 0.075), canal ? -0.75 : -0.5, canal ? 0.75 : 0.5);
  // Lean into the wind.
  const lean = gust ? -crossCurrent(b.s) / Math.max(5, b.u) : 0;
  const error = wrap(course + lean * 0.7 - b.h) - b.r * 0.3;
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
