import { bump, clamp, lerp, smooth } from './math.ts';

/**
 * The course: the Kapuas in Pontianak from above Jembatan Kapuas I to the equator.
 * The order of places and the side they stand on are real. Distances are packed together and the bends are sharper.
 *
 * River coordinates: `s` metres along the middle, `d` metres to the right of it.
 * World coordinates: x right, z towards the viewer; heading 0 looks along -z and grows to the right.
 */
export const LENGTH = 1240;
export const BEFORE = 140;
export const AFTER = 460;
const STEP = 2;
const RAD = Math.PI / 180;

/** Heading changes in degrees, eased in between `from` and `to`. */
const BENDS = [
  { from: 215, to: 375, turn: 40 },
  { from: 480, to: 655, turn: -64 },
  { from: 715, to: 810, turn: 18 },
  { from: 835, to: 965, turn: 34 },
  { from: 975, to: 1140, turn: -58 },
];

export const FINAL_HEADING = BENDS.reduce((a, b) => a + b.turn, 0) * RAD;

export interface Place {
  id: string;
  name: string;
  at: number;
  /** Which bank it stands on: -1 left, 1 right, 0 across the river. */
  side: -1 | 0 | 1;
  lat: number;
}

/**
 * In river order. The latitudes of the mosque, the Landak mouth and Dwikora come from OpenStreetMap;
 * the others are estimates from the map, and the finish is always exactly on the equator.
 */
export const PLACES: Place[] = [
  { id: 'caping', name: 'Kampung Caping', at: 84, side: -1, lat: -0.0402 },
  { id: 'jembatan', name: 'Jembatan Kapuas I', at: 150, side: 0, lat: -0.0378 },
  { id: 'keraton', name: 'Keraton Kadriyah', at: 372, side: 1, lat: -0.0282 },
  { id: 'masjid', name: 'Masjid Jami’ Sultan Syarif Abdurrahman', at: 462, side: 1, lat: -0.02677 },
  { id: 'alun', name: 'Alun-alun Kapuas', at: 505, side: -1, lat: -0.0252 },
  { id: 'landak', name: 'Muara Sungai Landak', at: 580, side: 1, lat: -0.0227 },
  { id: 'feri', name: 'Penyeberangan Bardan ke Siantan', at: 700, side: 0, lat: -0.0188 },
  { id: 'dwikora', name: 'Pelabuhan Dwikora', at: 880, side: -1, lat: -0.01344 },
  { id: 'tugu', name: 'Tugu Khatulistiwa', at: 1185, side: 1, lat: -0.0017 },
];

const START_LAT = -0.0431;

/** Latitude in degrees, negative south of the equator. Exactly 0 on the finish line. */
export function latitude(s: number): number {
  let a = { at: 0, lat: START_LAT };
  for (const b of [...PLACES, { at: LENGTH, lat: 0 }]) {
    if (s <= b.at) return lerp(a.lat, b.lat, (s - a.at) / (b.at - a.at));
    a = b;
  }
  return (s - LENGTH) * 0.0000094;
}

const heading = (s: number) => BENDS.reduce((h, b) => h + b.turn * RAD * smooth(b.from, b.to, s), 0);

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

const width = (s: number) => 25 + 3 * Math.sin(s * 0.011 + 1) - 3 * bump(230, 420, 50, s) + 4 * bump(560, 760, 60, s) + 3 * bump(1120, 1500, 60, s);

/**
 * The parit: Pontianak is a town of canals, and this one cuts the inside of the last bend.
 * It runs behind an island, which starts where the left bank has moved far enough away.
 */
export const PARIT = { from: 1003, to: 1112, wide: 9.5 };
const spread = (s: number) => 26 * bump(1030, 1085, 46, s);

function widths(s: number) {
  const base = width(s);
  return {
    // Room for ships in the harbour.
    left: base + 12 * bump(800, 950, 40, s) + spread(s),
    // The mouth of the Landak river opens the right bank.
    right: base + 120 * bump(548, 612, 36, s),
  };
}

/** Both shores of the island, in metres to the left of the middle of the river. Null where there is none. */
export function island(s: number): { inner: number; outer: number } | null {
  const w = spread(s);
  if (w < 8) return null;
  const base = width(s);
  return { inner: base + 0.5, outer: base + w - PARIT.wide };
}

/** Is this spot in the canal behind the island? */
export function inParit(s: number, d: number): boolean {
  const i = island(s);
  return !!i && i.outer > i.inner && -d > (i.inner + i.outer) / 2;
}

/** Middle of the canal, in metres to the right of the middle of the river. */
export const paritMiddle = (s: number) => -(width(s) + spread(s) - PARIT.wide / 2);

const COUNT = Math.round((BEFORE + LENGTH + AFTER) / STEP) + 1;
const table: Slice[] = [];
{
  let x = 0;
  let z = 0;
  // Start behind the line so that s = 0 lands on the origin.
  for (let s = 0; s > -BEFORE; s -= STEP) {
    const h = heading(s - STEP / 2);
    x -= Math.sin(h) * STEP;
    z += Math.cos(h) * STEP;
  }
  for (let i = 0; i < COUNT; i++) {
    const s = -BEFORE + i * STEP;
    table.push({ x, z, h: heading(s), k: (heading(s + 1) - heading(s - 1)) / 2, ...widths(s) });
    const h = heading(s + STEP / 2);
    x += Math.sin(h) * STEP;
    z -= Math.cos(h) * STEP;
  }
}

export function slice(s: number, out: Slice = { x: 0, z: 0, h: 0, k: 0, left: 0, right: 0 }): Slice {
  const f = clamp((s + BEFORE) / STEP, 0, COUNT - 1.0001);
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
  return { x: c.x + Math.cos(c.h) * d, z: c.z + Math.sin(c.h) * d, h: c.h };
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
    const along = dx * Math.sin(tmp.h) - dz * Math.cos(tmp.h);
    d = dx * Math.cos(tmp.h) + dz * Math.sin(tmp.h);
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
  return clamp(-k * 95, -1, 1) * reach + Math.sin(s * 0.017) * 4 * (1 - Math.min(1, Math.abs(k) * 120));
}

export const STREAM_WIDTH = 6.5;

/** Speed of the water along the river. */
export function current(s: number, d: number): number {
  // The tide runs through the canal, slower than the stream outside.
  if (inParit(s, d)) return 2.4;
  const o = (d - thalweg(s)) / STREAM_WIDTH;
  return 0.7 + 2.5 * Math.exp(-o * o);
}

/** Sideways push where the Landak joins, towards the left bank. */
export const crossCurrent = (s: number) => -1.5 * bump(556, 616, 26, s);

/** What stands on a bank. */
export type Zone = 'hutan' | 'kampung' | 'kota' | 'taman' | 'dermaga' | 'keraton' | 'feri' | 'muara' | 'tugu';

export function zone(s: number, side: -1 | 1): Zone {
  if (side > 0) {
    if (s < 46) return 'hutan';
    if (s < 338) return 'kampung';
    if (s < 406) return 'keraton';
    if (s < 432) return 'kampung';
    if (s < 496) return 'keraton';
    if (s < 654) return 'muara';
    if (s < 686) return 'kampung';
    if (s < 714) return 'feri';
    if (s < 850) return 'kampung';
    if (s < 1136) return s % 170 < 95 ? 'kampung' : 'hutan';
    return s < 1238 ? 'tugu' : 'hutan';
  }
  if (s < 52) return 'hutan';
  if (s < 404) return 'kampung';
  if (s < 612) return 'taman';
  if (s < 686) return 'kota';
  if (s < 714) return 'feri';
  if (s < 778) return 'kota';
  if (s < 984) return 'dermaga';
  if (s < 1018) return 'hutan';
  if (s < 1100) return 'kampung';
  if (s < 1140) return 'hutan';
  return s % 150 < 70 ? 'kampung' : 'hutan';
}

/** What a boat touches at the edge: a boardwalk on piles, a wall, or mud. */
export function front(s: number, side: -1 | 1): 'gertak' | 'dinding' | 'lumpur' {
  const z = zone(s, side);
  return z === 'kampung' || z === 'kota' ? 'gertak' : z === 'hutan' || z === 'muara' ? 'lumpur' : 'dinding';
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
    const g = Math.hypot(slope / m, 1);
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
  const sh = Math.sin(c.h);
  const ch = Math.cos(c.h);
  return { nx: along * sh + across * ch, nz: -along * ch + across * sh, depth };
}
