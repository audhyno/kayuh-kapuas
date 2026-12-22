import { COURSES, WEATHERS, type Course, type Place, type Zone } from './courses.ts';
import { clamp, cos, exp, hypot, lerp, sin, smooth } from './math.ts';

export type { Place, Zone };

/**
 * River coordinates: `s` metres along the middle, `d` metres to the right of it.
 * World coordinates: x right, z towards the viewer; heading 0 looks along -z and grows to the right.
 *
 * There is one river at a time. `useRiver` changes it, and everything below follows.
 */
export let course: Course = COURSES[0];
export let LENGTH = 0;
export let BEFORE = 0;
export let AFTER = 0;
export let PLACES: Place[] = [];
export let FINAL_HEADING = 0;
/**
 * The parit: Pontianak is a town of canals, and one cuts the inside of the last bend of the Kapuas.
 * It runs behind an island. On rivers without one it lies out of reach.
 */
export let PARIT = { from: 1e6, to: 1e6, wide: 0 };

const STEP = 2;
const RAD = Math.PI / 180;

export interface Slice {
  x: number;
  z: number;
  /** Heading of the river. */
  h: number;
  /** Curvature, positive when the river turns right. */
  k: number;
  /** Distance from the middle to the left and right bank. */
  left: number;
  right: number;
}

const tables = new Map<Course, Slice[]>();
let table: Slice[] = [];
let count = 0;
let flow = 1;
let gust = 0;

function survey(c: Course): Slice[] {
  const heading = (s: number) => c.bends.reduce((h, b) => h + b.turn * RAD * smooth(b.from, b.to, s), 0);
  const list: Slice[] = [];
  let x = 0;
  let z = 0;
  // Start behind the line so that s = 0 lands on the origin.
  for (let s = 0; s > -c.before; s -= STEP) {
    const h = heading(s - STEP / 2);
    x -= sin(h) * STEP;
    z += cos(h) * STEP;
  }
  const n = Math.round((c.before + c.length + c.after) / STEP) + 1;
  for (let i = 0; i < n; i++) {
    const s = -c.before + i * STEP;
    list.push({ x, z, h: heading(s), k: (heading(s + 1) - heading(s - 1)) / 2, left: c.half(s) + c.left(s), right: c.half(s) + c.right(s) });
    const h = heading(s + STEP / 2);
    x += sin(h) * STEP;
    z -= cos(h) * STEP;
  }
  return list;
}

/** Chooses the river and its weather, by their place in the lists. */
export function useRiver(index: number, weather = 0) {
  course = COURSES[index];
  ({ flow, gust } = WEATHERS[weather]);
  LENGTH = course.length;
  BEFORE = course.before;
  AFTER = course.after;
  PLACES = course.places;
  FINAL_HEADING = course.bends.reduce((a, b) => a + b.turn, 0) * RAD;
  PARIT = course.parit ?? { from: 1e6, to: 1e6, wide: 0 };
  table = tables.get(course) ?? survey(course);
  tables.set(course, table);
  count = table.length;
}
useRiver(0);

/** Latitude in degrees on the way to the equator, negative south of it. Exactly 0 on the finish line. */
export function latitude(s: number): number {
  let a = { at: 0, lat: course.startLat ?? 0 };
  for (const b of [...PLACES, { at: LENGTH, lat: 0 }]) {
    if (s <= b.at) return lerp(a.lat, b.lat ?? 0, (s - a.at) / (b.at - a.at));
    a = { at: b.at, lat: b.lat ?? 0 };
  }
  return (s - LENGTH) * 0.0000094;
}

/** Both shores of the island, in metres to the left of the middle of the river. Null where there is none. */
export function island(s: number): { inner: number; outer: number } | null {
  const w = course.parit?.spread(s) ?? 0;
  if (w < 8) return null;
  const base = course.half(s);
  return { inner: base + 0.5, outer: base + w - PARIT.wide };
}

/** Is this spot in the canal behind the island? */
export function inParit(s: number, d: number): boolean {
  const i = island(s);
  return !!i && i.outer > i.inner && -d > (i.inner + i.outer) / 2;
}

/** Middle of the canal, in metres to the right of the middle of the river. */
export const paritMiddle = (s: number) => -(course.half(s) + (course.parit?.spread(s) ?? 0) - PARIT.wide / 2);

export function slice(s: number, out: Slice = { x: 0, z: 0, h: 0, k: 0, left: 0, right: 0 }): Slice {
  const f = clamp((s + BEFORE) / STEP, 0, count - 1.0001);
  const i = Math.floor(f);
  const t = f - i;
  const a = table[i];
  const b = table[i + 1];
  out.x = lerp(a.x, b.x, t);
  out.z = lerp(a.z, b.z, t);
  out.h = lerp(a.h, b.h, t);
  out.k = lerp(a.k, b.k, t);
  out.left = lerp(a.left, b.left, t);
  out.right = lerp(a.right, b.right, t);
  return out;
}

/** River coordinates to world coordinates. */
export function at(s: number, d: number): { x: number; z: number; h: number } {
  const c = slice(s);
  return { x: c.x + cos(c.h) * d, z: c.z + sin(c.h) * d, h: c.h };
}

const tmp: Slice = { x: 0, z: 0, h: 0, k: 0, left: 0, right: 0 };

/** World coordinates to river coordinates, searching from a nearby `guess`. */
export function locate(x: number, z: number, guess: number): { s: number; d: number } {
  let s = guess;
  let d = 0;
  for (let i = 0; i < 4; i++) {
    slice(s, tmp);
    const dx = x - tmp.x;
    const dz = z - tmp.z;
    const along = dx * sin(tmp.h) - dz * cos(tmp.h);
    d = dx * cos(tmp.h) + dz * sin(tmp.h);
    s = clamp(s + along / Math.max(0.3, 1 - tmp.k * d), -BEFORE, LENGTH + AFTER);
    if (Math.abs(along) < 0.001) break;
  }
  return { s, d };
}

/** Where the fast water runs: on the outside of a bend, like in a real river. */
export function thalweg(s: number): number {
  const c = slice(s);
  // Average the bend a little so the stream does not jump sideways.
  const k = (slice(s - 24).k + c.k * 2 + slice(s + 24).k) / 4;
  const reach = 0.56 * Math.min(c.left, c.right);
  return clamp(-k * 95, -1, 1) * reach + sin(s * 0.017) * Math.min(4, reach * 0.4) * (1 - Math.min(1, Math.abs(k) * 120));
}

/** Speed of the water along the river. */
export function current(s: number, d: number): number {
  // The tide runs through the canal, slower than the stream outside.
  if (inParit(s, d)) return 2.4 * flow;
  const o = (d - thalweg(s)) / course.stream.wide;
  return (course.stream.slow + course.stream.fast * exp(-o * o)) * flow;
}

/** Sideways push: another river that joins, and gusts of wind. */
export const crossCurrent = (s: number) => course.cross(s) + (gust ? gust * sin(s * 0.021) * sin(s * 0.0073 + 1) * 1.4 : 0);

export const zone = (s: number, side: -1 | 1): Zone => course.zone(s, side);

/** What a boat touches at the edge: a boardwalk on piles, a wall, or mud. */
export function front(s: number, side: -1 | 1): 'gertak' | 'dinding' | 'lumpur' {
  const z = zone(s, side);
  return z === 'kampung' || z === 'kota' ? 'gertak' : z === 'hutan' || z === 'muara' || z === 'kebun' ? 'lumpur' : 'dinding';
}

export interface Contact {
  /** Direction in which the boat is pushed. */
  nx: number;
  nz: number;
  depth: number;
  /** Speed of the thing that was touched. */
  vx?: number;
  vz?: number;
}

/** How deep a circle reaches into the land, if it does. Measured square to the shore, also where the banks run at an angle. */
export function shore(x: number, z: number, guess: number, radius: number): Contact | null {
  const p = locate(x, z, guess);
  const c = slice(p.s);
  // Open water: nothing to measure.
  if (c.right - p.d > 9 && c.left + p.d > 9 && !(p.s > PARIT.from - 14 && p.s < PARIT.to + 14)) return null;
  const a = slice(p.s - 1);
  const b = slice(p.s + 1);
  const m = Math.max(0.3, 1 - c.k * p.d);
  let depth = 0;
  let along = 0;
  let across = 0;
  const test = (room: number, slope: number, way: number) => {
    const g = hypot(slope / m, 1);
    return { over: radius - room / g, along: slope / m / g, across: way / g };
  };
  const use = (t: ReturnType<typeof test>) => {
    if (t.over <= depth) return;
    depth = t.over;
    along = t.along;
    across = t.across;
  };
  use(test(c.right - p.d, (b.right - a.right) / 2, -1));
  use(test(p.d + c.left, (b.left - a.left) / 2, 1));
  const here = island(p.s);
  if (here && here.outer - here.inner > -2 * radius) {
    const back = island(p.s - 1) ?? here;
    const next = island(p.s + 1) ?? here;
    const river = test(here.inner + p.d, (next.inner - back.inner) / 2, 1);
    const canal = test(-p.d - here.outer, -(next.outer - back.outer) / 2, -1);
    if (river.over > 0 && canal.over > 0) use(river.over < canal.over ? river : canal);
  }
  if (!depth) return null;
  const sh = sin(c.h);
  const ch = cos(c.h);
  return { nx: along * sh + across * ch, nz: -along * ch + across * sh, depth };
}
