import { front } from '../sim/river.ts';

/** How far behind the edge of the open water the ground starts: houses and quays stand over the water. */
const BEHIND = { gertak: 7, dinding: 3, lumpur: 0 };

export function inset(s: number, side: -1 | 1): number {
  let sum = 0;
  for (let o = -6; o <= 6; o += 3) sum += BEHIND[front(s + o, side)];
  return sum / 5;
}
