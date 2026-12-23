import * as THREE from 'three';
import { TEMPO, type Boat } from '../sim/boat.ts';
import type { FestKey } from '../sim/events.ts';
import { clamp, ease, lerp, smooth } from '../sim/math.ts';
import { Builder, PAINT as C, poster, shape } from './kit.ts';

type Pattern = 'insang' | 'segi' | 'garis' | 'bulat' | 'sisik' | 'polos';

export interface Team {
  name: string;
  hull: string;
  trim: string;
  shirt: string;
  hat: string;
  pattern: Pattern;
}

/** Everything that sets the look of one boat and its paddler. */
export interface Look extends Team {
  /** Place in KINDS. */
  kind: number;
  /** Place in HATS. */
  head: number;
  /** Place in TRAILS. */
  trail: number;
  /** Second paddler, who sits in front, and whether the one behind paddles on the left. */
  mate?: Look;
  left?: boolean;
}

/** Coats of paint and their price in oranges. Those of a feast cannot be bought. New ones go to the end: saves know them by their place. */
export const LIVERIES: (Team & { price: number; fest?: FestKey })[] = [
  { name: 'Keraton', price: 0, hull: '#1f7a56', trim: '#f2b632', shirt: '#f5bb2f', hat: '#f8ebc4', pattern: 'insang' },
  { name: 'Caping', price: 30, hull: '#2a83a8', trim: '#f6e3b4', shirt: '#2a83a8', hat: '#f2b632', pattern: 'segi' },
  { name: 'Meriam karbit', price: 80, hull: '#f2b632', trim: '#c7362a', shirt: '#c7362a', hat: '#f8ebc4', pattern: 'garis' },
  { name: 'Jeruk siam', price: 120, hull: '#e8801f', trim: '#2f7d3a', shirt: '#e8801f', hat: '#cfe08a', pattern: 'bulat' },
  { name: 'Lidah buaya', price: 160, hull: '#7fb443', trim: '#f3ecd8', shirt: '#7fb443', hat: '#f8ebc4', pattern: 'segi' },
  { name: 'Songket', price: 220, hull: '#3d1c44', trim: '#e9b84a', shirt: '#5b2a63', hat: '#e9b84a', pattern: 'segi' },
  { name: 'Kopi pancong', price: 260, hull: '#4a2c1c', trim: '#e8cfa0', shirt: '#6b4329', hat: '#e8cfa0', pattern: 'garis' },
  { name: 'Cap Go Meh', price: 320, hull: '#b3271d', trim: '#ffcf4a', shirt: '#b3271d', hat: '#ffcf4a', pattern: 'bulat' },
  { name: 'Enggang', price: 380, hull: '#1b211f', trim: '#f3ecd8', shirt: '#26302c', hat: '#e0a83a', pattern: 'garis' },
  { name: 'Purnama', price: 460, hull: '#1d2f63', trim: '#c9d6ff', shirt: '#33488c', hat: '#e6ecff', pattern: 'bulat' },
  { name: 'Khatulistiwa', price: 560, hull: '#0f3a31', trim: '#ff8a2e', shirt: '#ff8a2e', hat: '#ffd876', pattern: 'garis' },
  { name: 'Emas Kadriyah', price: 900, hull: '#e0a526', trim: '#fff3d2', shirt: '#0f3a31', hat: '#ffe08a', pattern: 'insang' },
  { name: 'Pesta Air', price: 0, fest: 'akhir-tahun', hull: '#17245e', trim: '#ff7ab8', shirt: '#ff7ab8', hat: '#ffe08a', pattern: 'bulat' },
  { name: 'Naga Bersinar', price: 0, fest: 'cap-go-meh', hull: '#f5a81c', trim: '#c9190f', shirt: '#c9190f', hat: '#f5d04a', pattern: 'sisik' },
  { name: 'Karbit Raya', price: 0, fest: 'meriam-karbit', hull: '#0b5a3c', trim: '#ffe9b0', shirt: '#fff3d2', hat: '#0b5a3c', pattern: 'garis' },
  { name: 'Tanpa Bayangan', price: 0, fest: 'kulminasi', hull: '#fff6dc', trim: '#f07f13', shirt: '#ffcf4a', hat: '#ffffff', pattern: 'segi' },
  { name: 'Hari Jadi', price: 0, fest: 'hari-jadi', hull: '#6b1a2c', trim: '#f2c14e', shirt: '#6b1a2c', hat: '#f2c14e', pattern: 'insang' },
];
/** Coat that belongs to a feast. */
export const festCoat = (key: FestKey) => LIVERIES.findIndex((l) => l.fest === key);

export const HATS = [
  { name: 'Caping', price: 0 },
  { name: 'Songkok', price: 60 },
  { name: 'Tanjak Melayu', price: 140 },
  { name: 'Bulu enggang', price: 240 },
  { name: 'Barongsai', price: 400 },
] as const;

/** What a boat leaves behind. */
export const TRAILS = [
  { name: 'Buih', price: 0, colors: [] },
  { name: 'Kelopak bunga', price: 100, colors: ['#ff9fb8', '#ffd3dc', '#f2b632'] },
  { name: 'Kunang-kunang', price: 200, colors: ['#c8ff5a', '#9be84a'] },
  { name: 'Percik kembang api', price: 350, colors: ['#ff9a2e', '#ff5a3c', '#ffd876'] },
] as const;

export const TEAMS: Team[] = [
  LIVERIES[0],
  { name: 'Arwana', hull: '#c7362a', trim: '#f6e3b4', shirt: '#c7362a', hat: '#f3ecd8', pattern: 'segi' },
  { name: 'Enggang', hull: '#26302c', trim: '#f2b632', shirt: '#26302c', hat: '#e0a83a', pattern: 'garis' },
  { name: 'Tengkawang', hull: '#8a4f7e', trim: '#f3ecd8', shirt: '#8a4f7e', hat: '#efd9a0', pattern: 'insang' },
  { name: 'Belida', hull: '#2c6b8f', trim: '#f3ecd8', shirt: '#2c6b8f', hat: '#d9cba6', pattern: 'bulat' },
  { name: 'Bekantan', hull: '#d07a34', trim: '#f3ecd8', shirt: '#d07a34', hat: '#f0dcae', pattern: 'garis' },
  { name: 'Pesut', hull: '#6b7f86', trim: '#f3ecd8', shirt: '#6b7f86', hat: '#e4e4d4', pattern: 'segi' },
  { name: 'Kantong Semar', hull: '#5e8f35', trim: '#ffe9b0', shirt: '#5e8f35', hat: '#e2d08a', pattern: 'bulat' },
];
export const look = (team: Team, change: Partial<Look> = {}): Look => ({ ...team, kind: 0, head: 0, trail: 0, ...change });

/** Width, height and length of each kind of boat, compared to the plain sampan. */
const BUILD = [[1, 1, 1], [0.95, 1.12, 0.93], [1.17, 1.06, 0.97], [0.87, 0.95, 1.13]] as const;

const LENGTH = 5.8;
const FLOOR = 0.14;

/** Half width and heights of the hull along its length; t runs from stern (0) to bow (1). Both ends close in a sharp stem. */
const end = (t: number) => Math.abs(2 * t - 1);
const wide = (t: number) => 0.52 * (1 - end(t) ** 2.7) ** 0.78;
const rim = (t: number) => 0.42 + 0.5 * end(t) ** 2.8 + (t > 0.5 ? 0.16 * smooth(0.7, 1, t) : 0);
const keel = (t: number) => -0.2 + 0.5 * smooth(0.6, 1, end(t));
const floor = (t: number) => Math.max(FLOOR, keel(t) + 0.12);
const LEDGE = 0.075;

type Ring = [number, number][];

/** Sheet of hull between `from` and `to`, for one side or mirrored for the other. */
function sheet(b: Builder, rows: number, length: number, from: number, to: number, ring: (t: number) => Ring, color: string) {
  for (const s of [1, -1]) {
    const pts: [number, number, number][] = [];
    const faces: [number, number, number][] = [];
    const n = ring(0.5).length;
    for (let i = 0; i <= rows; i++) {
      const t = from + ((to - from) * i) / rows;
      for (const [x, y] of ring(t)) pts.push([x * s, y, (0.5 - t) * length]);
      if (!i) continue;
      for (let k = 1; k < n; k++) {
        const c = i * n + k;
        const a = c - n;
        if (s < 0) faces.push([a - 1, a, c], [a - 1, c, c - 1]);
        else faces.push([a - 1, c, a], [a - 1, c - 1, c]);
      }
    }
    b.add(shape(pts, faces), color, { round: true, vary: 0 });
  }
}

/** Long narrow sampan with raised ends. Bow points to -z. */
export function sampanHull(paint: string, trim: string, pattern: Pattern, rows = 26, length = LENGTH): THREE.BufferGeometry {
  const b = new Builder(3);
  const inner = (t: number) => Math.max(0, wide(t) - LEDGE);
  const band = (t: number) => lerp(keel(t), rim(t), 0.62);
  sheet(b, rows, length, 0, 1, (t) => [[0, keel(t)], [wide(t) * 0.62, keel(t) + 0.08], [wide(t) * 0.93, band(t)]], paint);
  sheet(b, rows, length, 0, 1, (t) => [[wide(t) * 0.93, band(t)], [wide(t), rim(t)]], trim);
  sheet(b, rows, length, 0, 1, (t) => [[wide(t), rim(t)], [wide(t) * 1.02, rim(t) + 0.035], [inner(t), rim(t) + 0.03]], C.gading);
  sheet(b, rows, length, 0.05, 0.95, (t) => [[inner(t), rim(t) + 0.03], [Math.min(inner(t), wide(t) * 0.72), floor(t)], [0, floor(t)]], '#8d6240');
  // Small decks close both ends.
  for (const [from, to] of [[0, 0.13], [0.84, 1]] as const) sheet(b, 5, length, from, to, (t) => [[inner(t) + 0.01, rim(t) + 0.02], [0, rim(t) + 0.05]], '#a5764a');
  const z = (t: number) => (0.5 - t) * length;
  // A board below each deck closes the space behind it.
  for (const t of [0.135, 0.835]) {
    const low = Math.min(inner(t), wide(t) * 0.72);
    const pts: [number, number, number][] = [[-inner(t), rim(t) + 0.03, z(t)], [inner(t), rim(t) + 0.03, z(t)], [low, floor(t), z(t)], [-low, floor(t), z(t)]];
    b.add(shape(pts, t < 0.5 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]), '#7a5236', { vary: 0 });
  }
  for (let t = 0.17; t < 0.84; t += 0.067) b.box(wide(t) * 1.36, 0.05, 0.07, '#6f4a30', { at: [0, floor(t) + 0.02, z(t)] });
  for (const t of [0.2, 0.62, 0.74]) b.box(inner(t) * 1.98, 0.05, 0.22, '#b98a5a', { at: [0, rim(t) - 0.08, z(t)] });
  if (rows < 12) return b.build();

  // Carved stems.
  for (const [t, lean] of [[1, -1], [0, 1]] as const) {
    const at = z(t);
    const y = rim(t);
    b.bar([0, keel(t) - 0.02, at - lean * 0.03], [0, y + 0.06, at + lean * 0.02], 0.07, trim);
    // The stern stays low, so that it does not hide the paddler.
    if (!t) {
      b.ball(0.06, C.merah, { at: [0, y + 0.1, at], detail: 1 });
      continue;
    }
    b.bar([0, y, at], [0, y + 0.24, at + lean * 0.1], 0.075, trim);
    b.bar([0, y + 0.22, at + lean * 0.1], [0, y + 0.4, at + lean * 0.02], 0.055, C.gading);
    b.ball(0.055, C.merah, { at: [0, y + 0.43, at], detail: 1 });
  }
  const skin = (t: number, high: number, s: number): [number, number, number] => [s * (lerp(wide(t) * 0.93, wide(t), high) + 0.006), lerp(band(t), rim(t), high), z(t)];
  // The pattern has to stand out from the band it is painted on.
  const { r, g, b: blue } = new THREE.Color(trim);
  const mark = 0.3 * r + 0.59 * g + 0.11 * blue > 0.3 ? paint : C.gading;
  for (let i = 0; i < 24; i++) {
    const t = 0.15 + i * 0.0305;
    for (const s of [-1, 1]) {
      const at = skin(t, 0.5, s);
      const turn = Math.atan2(wide(t + 0.02) - wide(t - 0.02), 0.04 * length) * s;
      // Gills of the weave called corak insang.
      if (pattern === 'insang') for (const k of [-1, 1]) b.box(0.014, 0.095, 0.026, mark, { at: [at[0], at[1] + k * 0.032, at[2]], turn: [k * 0.62, turn, 0], vary: 0 });
      else if (pattern === 'segi') b.box(0.014, 0.07, 0.07, mark, { at, turn: [Math.PI / 4, turn, 0], vary: 0 });
      else if (pattern === 'garis' && i % 2) b.box(0.014, 0.17, 0.09, mark, { at, turn: [0, turn, 0], vary: 0 });
      else if (pattern === 'sisik') for (const k of [0, 1]) b.ball(0.047, mark, { at: skin(t + k * 0.015, 0.28 + k * 0.42, s), size: [0.3, 0.85, 1], detail: 1, vary: 0 });
      else if (pattern === 'bulat' && i % 2) b.ball(0.05, mark, { at, size: [0.3, 1, 1], detail: 1, vary: 0 });
    }
  }
  return b.build();
}

/** Closes the opening of the hull for the water only, so the river never shows up inside the boat. */
function lid(): THREE.Mesh {
  const b = new Builder(1);
  sheet(b, 20, LENGTH, 0.02, 0.98, (t) => [[wide(t) * 0.985, rim(t) - 0.02], [0, rim(t) - 0.02]], '#fff');
  const g = b.build();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  // After everything solid, before the water.
  m.renderOrder = LID;
  m.layers.set(1);
  return m;
}
export const LID = 0.5;

/** Hats sit on a head whose middle is at y = 0.8. */
function headwear(b: Builder, kind: number, t: Team) {
  if (kind === 1) {
    b.tube(0.15, 0.158, 0.15, '#16181a', { at: [0, 0.93, 0], sides: 14, size: [0.92, 1, 1.08] });
    b.tube(0.16, 0.16, 0.035, t.trim, { at: [0, 0.875, 0], sides: 14, size: [0.92, 1, 1.08] });
    return;
  }
  if (kind === 2) {
    // Folded cloth with a peak that leans to one side.
    b.tube(0.155, 0.16, 0.12, t.hull, { at: [0, 0.91, 0], sides: 12 });
    b.tube(0.165, 0.165, 0.03, t.trim, { at: [0, 0.87, 0], sides: 12 });
    b.add(shape([[-0.15, 0.94, 0.02], [0.13, 0.94, 0.02], [0.17, 1.3, 0.06], [-0.02, 1.08, 0.04], [0, 0.95, -0.09], [0, 0.95, 0.12]], [[0, 4, 3], [4, 1, 2], [4, 2, 3], [0, 3, 5], [5, 2, 1], [5, 3, 2]]), t.hull, { vary: 0 });
    b.bar([0.13, 0.95, 0.03], [0.17, 1.29, 0.06], 0.025, t.trim);
    return;
  }
  if (kind === 3) {
    // Headband with the long tail feathers of the hornbill.
    b.tube(0.155, 0.155, 0.09, C.merah, { at: [0, 0.9, 0], sides: 12 });
    b.tube(0.16, 0.16, 0.025, C.kuning, { at: [0, 0.93, 0], sides: 12 });
    for (let i = -2; i <= 2; i++) {
      const top: [number, number, number] = [i * 0.15, 1.44 - Math.abs(i) * 0.07, 0.2];
      b.bar([i * 0.045, 0.92, 0.12], top, 0.06, C.putih, { depth: 0.014 });
      b.bar([i * 0.1, 1.14 - Math.abs(i) * 0.03, 0.163], [i * 0.121, 1.25 - Math.abs(i) * 0.04, 0.178], 0.066, '#1b1b1b', { depth: 0.018 });
    }
    return;
  }
  if (kind === 4) {
    // Head of a lion dancer.
    b.ball(0.26, C.merah, { at: [0, 0.96, 0], size: [1.05, 0.86, 1] });
    b.box(0.34, 0.09, 0.22, '#ffcf4a', { at: [0, 0.86, -0.22] });
    b.box(0.3, 0.05, 0.2, C.putih, { at: [0, 0.8, -0.22] });
    for (const s of [-1, 1]) {
      b.ball(0.075, C.putih, { at: [s * 0.13, 1.06, -0.2] });
      b.ball(0.04, '#141414', { at: [s * 0.13, 1.07, -0.265], detail: 0 });
      b.bar([s * 0.2, 1.1, 0], [s * 0.36, 1.2, 0.05], 0.08, '#ffcf4a');
      b.ball(0.05, C.hijau, { at: [s * 0.06, 0.94, -0.26], detail: 0 });
    }
    b.ball(0.07, '#ffcf4a', { at: [0, 1.22, -0.06] });
    for (let i = 0; i < 7; i++) b.ball(0.085, i % 2 ? '#ffcf4a' : C.putih, { at: [Math.cos(i * 0.52) * 0.24, 0.8, 0.02 + Math.sin(i * 0.52) * 0.2], detail: 1 });
    return;
  }
  // Wide sun hat of woven palm leaf.
  b.tube(0.02, 0.44, 0.24, t.hat, { at: [0, 0.98, 0], sides: 18 });
  b.tube(0.24, 0.27, 0.035, t.trim, { at: [0, 0.965, 0], sides: 18 });
  b.tube(0.44, 0.44, 0.02, '#b89a5c', { at: [0, 0.86, 0], sides: 18 });
}

/** What tells the kinds of boats apart besides their build. */
function fittings(b: Builder, kind: number, t: Team) {
  if (kind === 1) for (const s of [-1, 1]) {
    // Raised wings at the bow.
    b.bar([s * 0.2, 0.74, -2.2], [s * 0.34, 0.98, -2.66], 0.05, t.trim, { depth: 0.12 });
  }
  if (kind === 2) {
    // Cargo: a basket of oranges and a water jar.
    b.tube(0.27, 0.2, 0.32, '#c9a05a', { at: [0, 0.4, -1.1], sides: 10 });
    for (const [x, z] of [[0, -1.1], [0.12, -1.2], [-0.13, -1.06], [0.05, -0.97], [-0.06, -1.24]]) b.ball(0.095, '#ff8a12', { at: [x, 0.6, z], detail: 1 });
    b.tube(0.1, 0.16, 0.32, '#8f4a3c', { at: [0.12, 0.38, 1.62], sides: 10 });
  }
  if (kind === 3) {
    // A long pennant at the stern and a gilded bow.
    b.bar([0, 0.8, 2.7], [0, 1.9, 2.95], 0.035, C.gading);
    b.add(shape([[0, 1.86, 2.94], [0, 1.58, 2.88], [0.02, 1.66, 3.9]], [[0, 1, 2], [0, 2, 1]]), t.trim, { vary: 0 });
    b.ball(0.09, '#ffcf4a', { at: [0, 0.98, -3.1] });
  }
}

const limb = (b: Builder, len: number, r0: number, r1: number, paint: string) => b.tube(r1, r0, len, paint, { at: [0, len / 2, 0], sides: 8 });
const part = (make: (b: Builder) => void) => {
  const b = new Builder(2);
  make(b);
  return b.build();
};

const v = () => new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const REST = v();
const tmp = { a: v(), b: v(), c: v(), d: v(), q: new THREE.Quaternion() };

type Motion = Pick<Boat, 'x' | 'z' | 'h' | 'u' | 'r' | 'since' | 'last' | 'hold' | 'held' | 'dazed' | 'rhythm' | 'gas'>;
type Add = (g: THREE.BufferGeometry, to: THREE.Object3D) => THREE.Mesh;

/** Somebody kneeling in a boat. With a side of their own they never swing the paddle across. */
class Paddler {
  private readonly root = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly paddle = new THREE.Group();
  private readonly arms: THREE.Mesh[] = [];
  private readonly own: -1 | 0 | 1;
  private pose = 1;
  private dip = 0;
  private sweep = 0;
  private rest = 1;
  private since = 9;
  /** Where the blade is, for splashes. */
  readonly blade = new THREE.Vector3();

  constructor(t: Look, add: Add, body: THREE.Object3D, ahead = 0, own: -1 | 0 | 1 = 0) {
    this.own = own;
    this.pose = own || 1;
    this.root.position.z = -ahead;
    body.add(this.root);
    // Kneeling legs.
    add(part((b) => {
      for (const s of [-1, 1]) {
        b.bar([s * 0.13, 0.36, 0.72], [s * 0.2, 0.3, 0.24], 0.17, '#33424a');
        b.bar([s * 0.2, 0.26, 0.26], [s * 0.17, 0.2, 0.78], 0.13, '#33424a');
      }
      b.ball(0.2, '#33424a', { at: [0, 0.4, 0.78] });
    }), this.root);
    this.torso.position.set(0, 0.42, 0.76);
    add(part((b) => {
      b.tube(0.2, 0.17, 0.56, t.shirt, { at: [0, 0.3, 0], sides: 10, size: [1.12, 1, 0.8] });
      b.ball(0.13, t.shirt, { at: [-0.2, 0.54, 0] });
      b.ball(0.13, t.shirt, { at: [0.2, 0.54, 0] });
      b.box(0.44, 0.07, 0.3, t.trim, { at: [0, 0.2, 0] });
      b.tube(0.06, 0.07, 0.14, '#a8714b', { at: [0, 0.65, 0], sides: 8 });
      b.ball(0.145, '#b07a52', { at: [0, 0.8, -0.01], size: [0.92, 1.1, 1] });
      headwear(b, t.head, t);
    }), this.torso);
    this.root.add(this.torso);
    add(part((b) => {
      b.tube(0.026, 0.026, 1.62, '#c98f4e', { at: [0, 0, 0], sides: 7 });
      b.box(0.17, 0.05, 0.05, '#c98f4e', { at: [0, 0.8, 0] });
      b.ball(1, t.trim, { at: [0, -0.98, 0], size: [0.12, 0.34, 0.025], detail: 2 });
      b.box(0.03, 0.5, 0.045, C.gading, { at: [0, -0.95, 0] });
    }), this.paddle);
    this.root.add(this.paddle);
    for (let i = 0; i < 2; i++) {
      this.arms.push(add(part((b) => limb(b, 0.34, 0.085, 0.066, t.shirt)), this.root));
      this.arms.push(add(part((b) => { limb(b, 0.34, 0.06, 0.05, '#b07a52'); b.ball(0.062, '#b07a52', { at: [0, 0.35, 0] }); }), this.root));
    }
  }

  /** Whether a stroke on this side is this person's. */
  does(side: number) {
    return !this.own || this.own === side;
  }

  update(b: Motion, dt: number) {
    const { own } = this;
    // With somebody else in the boat only the strokes on the own side are one's own.
    this.since = !own || b.last === own ? Math.min(b.since, own ? this.since + dt : 9e9) : this.since + dt;
    const { since } = this;
    const last = own || b.last;
    const steering = b.hold !== 0 && b.held > 0.17 && since > 0.3 && (!own || b.hold === own);
    // Swing over to the other side for the next stroke, unless this side is held as a rudder.
    const cross = own ? own : steering ? b.hold : since < 0.36 ? last : lerp(last, -last, smooth(0.36, TEMPO - 0.04, since));
    this.pose = lerp(this.pose, cross, ease(26, dt));
    const phase = clamp(since / 0.36, 0, 1);
    const dip = steering ? 0.9 : since < 0.38 ? Math.sin(Math.PI * clamp(phase * 1.05, 0, 1)) ** 0.5 : 0;
    this.dip = lerp(this.dip, dip, ease(30, dt));
    const sweep = steering ? 0.62 : since < 0.38 ? lerp(-0.85, 0.72, smooth(0, 1, phase)) : lerp(0.72, -0.85, smooth(0.38, own ? TEMPO * 1.7 : TEMPO, since));
    this.sweep = lerp(this.sweep, sweep, ease(28, dt));

    const side = this.pose;
    // Without strokes the paddle comes to rest across the knees.
    this.rest = lerp(this.rest, steering ? 0 : own ? smooth(1.7, 2.6, since) : smooth(1.1, 1.9, since), ease(6, dt));
    const rest = this.rest;
    this.torso.rotation.set(-0.12 - this.sweep * -0.2 - (1 - Math.abs(this.sweep)) * 0.03, side * 0.24 * -this.sweep, -side * 0.13);
    // Paddle: blade outside the hull, grip above the other shoulder.
    const blade = tmp.a.set(side * 0.86, 0.36 - this.dip * 0.62 + (1 - Math.abs(side)) * 0.72, 0.36 + this.sweep * 0.86);
    const grip = tmp.b.set(-side * 0.1, 1.2 - this.dip * 0.14, 0.24 + this.sweep * 0.2);
    blade.lerp(REST.set(side * 1.02, 0.5, 0.12), rest);
    grip.lerp(REST.set(-side * 0.42, 0.86, 0.5), rest);
    const axis = tmp.c.copy(grip).sub(blade).normalize();
    this.paddle.quaternion.setFromUnitVectors(Y, axis);
    this.paddle.position.copy(blade).addScaledVector(axis, 1);
    this.root.updateWorldMatrix(true, true);
    this.blade.copy(blade).applyMatrix4(this.root.matrixWorld);

    const top = this.paddle.position.clone().addScaledVector(axis, 0.72);
    const low = this.paddle.position.clone().addScaledVector(axis, -0.18);
    const near = side >= 0 ? 1 : 0;
    this.reach(0, near ? top : low);
    this.reach(1, near ? low : top);
  }

  /** Two-part arm from the shoulder to a hand. */
  private reach(i: number, hand: THREE.Vector3) {
    const s = i ? 1 : -1;
    const shoulder = tmp.a.set(s * 0.25, 0.54, 0).applyQuaternion(this.torso.quaternion).add(this.torso.position);
    const to = tmp.b.copy(hand).sub(shoulder);
    const len = Math.min(to.length(), 0.68);
    to.normalize();
    const bend = Math.sqrt(Math.max(0, 0.35 ** 2 - (len / 2) ** 2));
    const out = tmp.c.set(s * 0.8, -0.7, 0.35);
    out.addScaledVector(to, -out.dot(to)).normalize();
    const elbow = tmp.d.copy(shoulder).addScaledVector(to, len / 2).addScaledVector(out, bend);
    const upper = this.arms[i * 2];
    const lower = this.arms[i * 2 + 1];
    upper.position.copy(shoulder);
    upper.quaternion.setFromUnitVectors(Y, out.copy(elbow).sub(shoulder).normalize());
    lower.position.copy(elbow);
    lower.quaternion.setFromUnitVectors(Y, out.copy(shoulder).addScaledVector(to, len).sub(elbow).normalize());
  }
}

/** Room between two people in one boat. */
const APART = 1.75;

/** A sampan with one or two people paddling it. */
export class Sampan {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly crew: Paddler[] = [];
  private roll = 0;
  private pitch = 0;
  private readonly seed: number;
  private last = 0;

  /** Waves of a ship nearby, 0 to 1. */
  swell = 0;

  /** 1 is solid; lower lets the picture through when the boat blocks the view. */
  readonly solid = { value: 1 };

  /** Colors of what it leaves behind. */
  readonly trail: readonly string[];
  /** Where the bow and the stern are. */
  readonly long: number;

  constructor(t: Look, seat: number, ghost = false) {
    this.trail = TRAILS[t.trail].colors;
    const [w, h, l] = BUILD[t.kind];
    this.long = l;
    this.seed = seat * 1.9;
    const paint = poster({ ghost, solid: this.solid });
    const add: Add = (g, to) => {
      const m = new THREE.Mesh(g, paint);
      m.castShadow = !ghost;
      m.receiveShadow = !ghost;
      to.add(m);
      return m;
    };
    const hull = add(sampanHull(t.hull, t.trim, t.pattern), this.body);
    const inside = lid();
    for (const m of [hull, inside]) m.scale.set(w, h, l);
    this.body.add(inside);
    if (t.kind) add(part((b) => fittings(b, t.kind, t)), this.body);
    const side = t.left ? -1 : 1;
    if (t.mate) this.crew.push(new Paddler(t, add, this.body, -0.35, side), new Paddler(t.mate, add, this.body, APART - 0.35, -side as -1 | 1));
    else this.crew.push(new Paddler(t, add, this.body));
    this.group.add(this.body);
  }

  /** Where the blade of the last stroke is, for splashes. */
  get blade(): THREE.Vector3 {
    return this.crew[this.last].blade;
  }

  /** `turn` is the turning speed, used to lean into a bend. */
  update(b: Motion, time: number, dt: number) {
    const speed = clamp(b.u / 9, 0, 1.2);
    const pull = b.since < 0.34 ? Math.sin((b.since / 0.34) * Math.PI) : 0;
    this.roll = lerp(this.roll, clamp(b.r, -1, 1) * 0.16 * speed + b.last * pull * 0.045 + (b.dazed > 0 ? Math.sin(time * 24) * 0.14 * b.dazed : 0), ease(9, dt));
    this.pitch = lerp(this.pitch, 0.018 + speed * 0.028 + pull * 0.022 + (b.gas > 0 ? 0.045 : 0), ease(8, dt));
    const wave = Math.sin(time * 1.7 + this.seed) * 0.035 + Math.sin(time * 2.9 + b.x * 0.1) * 0.02;
    this.group.position.set(b.x, wave - 0.03 + Math.sin(time * 2.6) * 0.09 * this.swell, b.z);
    this.group.rotation.set(0, -b.h, 0);
    this.body.rotation.set(this.pitch + Math.sin(time * 1.9 + this.seed) * 0.012 + Math.sin(time * 2.6 + 1) * 0.035 * this.swell, 0, -this.roll + Math.sin(time * 1.3 + this.seed) * 0.018 + Math.sin(time * 2.1) * 0.09 * this.swell);
    this.last = this.crew.length > 1 && !this.crew[0].does(b.last) ? 1 : 0;
    for (const p of this.crew) p.update(b, dt);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
