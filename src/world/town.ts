import * as THREE from 'three';
import { lerp, random } from '../sim/math.ts';
import type { SignSpot } from './buildings.ts';
import { Builder, PAINT as C, shape } from './kit.ts';

/** Buildings of the town canals and of the Landak. The ground is y = 0, +z looks at the water and x runs along it. */

const RED = '#c22a1f';
const GOLD = '#e9b84a';
const LANTERN = '#ff3a1c';

/** One narrow shophouse: open shop below, shuttered rooms above. */
export function shophouse(seed: number, signs: SignSpot[]): THREE.BufferGeometry {
  const b = new Builder(seed + 60);
  const rnd = random(seed * 23 + 4);
  const w = 4.6;
  const walls = ['#e9d9b0', '#8fb8a8', '#d99a6c', '#c9d3b8', '#e3b45c', '#a9bccb', '#cf8278'];
  const wall = walls[seed % walls.length];
  const trim = [C.hijau, '#8a3f2e', '#2c5f86', C.hijauTua][seed % 4];
  const floors = 2 + (seed % 3 === 0 ? 1 : 0);
  const h = 3.3 + (floors - 1) * 2.9;
  b.box(w, h, 8, wall, { at: [0, h / 2, 0] });
  // Shop: lit room, folding doors, awning.
  b.box(w - 0.7, 2.35, 0.1, '#4a3a2c', { at: [0, 1.2, 4.0], glow: 1 });
  for (let x = -w / 2 + 0.5; x < w / 2; x += 0.62) if (rnd() < 0.42) b.box(0.5, 2.35, 0.14, trim, { at: [x, 1.2, 4.04] });
  b.box(w, 0.1, 1.5, [C.seng, C.hijau, RED, C.sengBiru][seed % 4], { at: [0, 2.78, 4.65], turn: [0.24, 0, 0] });
  b.box(w * 0.94, 0.78, 0.14, C.kayuTua, { at: [0, 3.36, 4.1] });
  signs.push({ x: 0, y: 3.36, z: 4.19, wide: w * 0.9 });
  for (let f = 1; f < floors; f++) {
    const y = 3.3 + (f - 1) * 2.9 + 1.55;
    for (const x of [-1.35, 0, 1.35]) {
      b.box(1.02, 1.75, 0.08, trim, { at: [x, y, 4.02] });
      b.box(0.8, 1.5, 0.1, '#5a4630', { at: [x, y, 4.03], glow: rnd() < 0.6 ? 1 : 0 });
      if (rnd() < 0.6) for (const s of [-1, 1]) b.box(0.36, 1.55, 0.05, trim, { at: [x + s * 0.62, y, 4.12], turn: [0, s * 0.7, 0] });
    }
    b.box(w, 0.16, 0.3, '#f3e7c6', { at: [0, 3.3 + f * 2.9 - 0.1, 4.05] });
  }
  if (seed % 2) {
    // Balcony with plants.
    b.box(w - 0.4, 0.1, 0.9, '#d8c9a4', { at: [0, 3.92, 4.45] });
    b.box(w - 0.4, 0.07, 0.06, trim, { at: [0, 4.75, 4.86] });
    for (let x = -1.9; x <= 1.9; x += 0.48) b.box(0.05, 0.8, 0.05, trim, { at: [x, 4.35, 4.86] });
    for (const x of [-1.5, 1.4]) b.ball(0.26, C.daun, { at: [x, 4.2, 4.55], detail: 0 });
  }
  // Stepped gable or a plain roof line.
  if (seed % 3 === 1) {
    b.box(w, 0.8, 0.3, wall, { at: [0, h + 0.4, 3.85] });
    b.box(w * 0.55, 0.7, 0.3, wall, { at: [0, h + 1.1, 3.85] });
    b.box(w * 0.6, 0.14, 0.4, '#f3e7c6', { at: [0, h + 1.5, 3.85] });
  } else b.box(w + 0.05, 0.3, 8.3, '#f3e7c6', { at: [0, h, 0] });
  b.within([0, h, -0.3], 0, () => b.roof(w, 1.5, 8.2, seed % 2 ? C.seng : '#8f4a3c'));
  // Two lanterns by the door.
  for (const x of [-1.9, 1.9]) b.ball(0.24, LANTERN, { at: [x, 2.35, 4.75], size: [1, 0.85, 1], glow: 0, detail: 1 });
  return b.build();
}

/** A paper lantern that hangs from y = 0. */
export function lantern(b: Builder, at: [number, number, number], r = 0.34, paint: string = LANTERN) {
  const [x, y, z] = at;
  b.box(0.03, 0.3, 0.03, GOLD, { at: [x, y - 0.12, z], glow: 0.6, vary: 0, sway: 0.1 });
  b.ball(r, paint, { at: [x, y - 0.25 - r, z], size: [1, 0.84, 1], glow: 1, vary: 0.04, sway: 0.22, detail: 1 });
  for (const s of [-1, 1]) b.tube(r * 0.5, r * 0.5, 0.07, GOLD, { at: [x, y - 0.25 - r + s * r * 0.82, z], sides: 6, glow: 0.7, vary: 0, sway: 0.22 });
  b.box(0.05, 0.3, 0.05, GOLD, { at: [x, y - 0.4 - r * 1.95, z], glow: 0.7, vary: 0, sway: 0.4 });
}

/** Emblem over the finish of the canal: a row of large lanterns. */
export function lanternRow(glow: Builder, poles: Builder, l: number, r: number, high: number) {
  poles.bar([l, high - 0.5, 0], [r, high - 0.5, 0], 0.09, C.gading);
  const n = Math.max(5, Math.round((r - l) / 3.4));
  for (let i = 0; i < n; i++) {
    const x = lerp(l, r, (i + 0.5) / n);
    const mid = 1 - Math.abs((x - (l + r) / 2) / ((r - l) / 2));
    lantern(glow, [x, high - 0.5, 0], 0.55 + mid * 0.6, i % 2 ? '#ffb02e' : LANTERN);
  }
}

/** Emblem over the finish at the mosque: a row of sun hats, the largest in the middle. */
export function hats(cloth: Builder, poles: Builder, l: number, r: number, high: number) {
  poles.bar([l, high - 0.2, 0], [r, high - 0.2, 0], 0.09, C.gading);
  const paint = ['#f8ebc4', C.kuning, C.merah, '#2f9c94', '#e07a1f'];
  const n = Math.max(5, Math.round((r - l) / 4.2) | 1);
  for (let i = 0; i < n; i++) {
    const x = lerp(l, r, (i + 0.5) / n);
    const mid = 1 - Math.abs((x - (l + r) / 2) / ((r - l) / 2));
    const size = 0.9 + mid * 1.5;
    cloth.bar([x, high - 0.2, 0], [x, high - 1.3, 0], 0.05, C.gading, { sway: 0.1 });
    cloth.tube(0.04, size, size * 0.62, paint[i % 5], { at: [x, high - 1.4 - size * 0.2, 0], sides: 14, sway: 0.22, vary: 0 });
    cloth.tube(size * 0.56, size * 0.64, size * 0.08, C.hijauTua, { at: [x, high - 1.42 - size * 0.22, 0], sides: 14, sway: 0.22, vary: 0 });
  }
}

/** Low arched bridge between two points on the banks, high enough for a sampan and whoever looks over its shoulder. */
export function footbridge(b: Builder, from: THREE.Vector3, to: THREE.Vector3, ground: number, paint: string) {
  const parts = 10;
  const across = to.clone().sub(from).setY(0);
  const long = across.length();
  across.normalize();
  const side = new THREE.Vector3(-across.z, 0, across.x);
  const y = (t: number) => 3.95 + 1.05 * Math.sin(Math.PI * t);
  const p = (t: number, o = 0, up = 0): [number, number, number] => [from.x + across.x * long * t + side.x * o, y(t) + up, from.z + across.z * long * t + side.z * o];
  for (let i = 0; i < parts; i++) {
    const [t, u] = [i / parts, (i + 1) / parts];
    b.bar(p(t), p(u), 1.7, i % 2 ? '#a5764a' : '#97693f', { depth: 0.14 });
    for (const o of [-0.82, 0.82]) {
      b.bar(p(t, o, 1), p(u, o, 1), 0.09, paint);
      b.bar(p(t, o, 0.5), p(u, o, 0.5), 0.06, paint);
      b.bar(p(t, o, -0.1), p(t, o, 1.05), 0.1, C.kuning);
    }
    b.bar(p(t, 0, -0.25), p(u, 0, -0.25), 0.2, C.kayuTua);
  }
  // Steps down to the street on both sides, and the posts they rest on.
  for (const [t, way] of [[0, -1], [1, 1]] as const) {
    const top = new THREE.Vector3(...p(t));
    for (let k = 0; k < 6; k++) {
      const h = lerp(top.y, ground, (k + 1) / 6.5);
      const at = top.clone().addScaledVector(across, way * (0.35 + k * 0.42));
      b.bar([at.x + side.x * 0.8, h, at.z + side.z * 0.8], [at.x - side.x * 0.8, h, at.z - side.z * 0.8], 0.42, '#a5764a', { depth: 0.12 });
    }
    for (const o of [-0.7, 0.7]) b.tube(0.13, 0.15, top.y + 1.5, C.kayuTua, { at: [top.x + side.x * o, top.y / 2 - 0.75, top.z + side.z * o], sides: 6 });
  }
}

/** Round table of a coffee house with cups on it. */
export function table(b: Builder, at: [number, number, number]) {
  const [x, y, z] = at;
  b.tube(0.42, 0.42, 0.06, '#e9e2d0', { at: [x, y + 0.72, z], sides: 10 });
  b.tube(0.05, 0.16, 0.7, '#4a4a4a', { at: [x, y + 0.36, z], sides: 6 });
  for (const a of [0.4, 2.3, 4.4]) b.tube(0.07, 0.05, 0.12, a > 2 ? '#3a2015' : C.putih, { at: [x + Math.cos(a) * 0.24, y + 0.81, z + Math.sin(a) * 0.24], sides: 6 });
  for (const a of [0.2, 3.3]) b.tube(0.2, 0.2, 0.07, RED, { at: [x + Math.cos(a) * 0.85, y + 0.44, z + Math.sin(a) * 0.4], sides: 8 });
}

/** Kelenteng: red hall, green tiles with raised ends, dragons on the ridge. */
export function temple(): THREE.BufferGeometry {
  const b = new Builder(71);
  const tile = '#2f7d5a';
  b.box(20, 0.8, 14, '#d9cba6', { at: [0, 0.4, 0] });
  for (let i = 0; i < 3; i++) b.box(6, 0.26, 0.6, '#efe6cf', { at: [0, 0.13 + i * 0.26, 8 - i * 0.5] });
  b.box(14, 4.2, 8, RED, { at: [0, 2.9, -1] });
  for (const x of [-4.6, 4.6]) b.tube(0.95, 0.95, 0.12, '#5a3a24', { at: [x, 3.2, 3.05], turn: [Math.PI / 2, 0, 0], sides: 14, glow: 1 });
  b.box(3, 3, 0.14, '#5a3a24', { at: [0, 2.3, 3.04], glow: 1 });
  for (const s of [-1, 1]) b.box(1.3, 3, 0.16, '#a11f17', { at: [s * 2.2, 2.3, 3.08] });
  for (const x of [-6.6, -2.4, 2.4, 6.6]) {
    b.tube(0.28, 0.32, 4.1, RED, { at: [x, 2.85, 5.6], sides: 10 });
    for (const y of [1.2, 4.6]) b.tube(0.36, 0.36, 0.3, GOLD, { at: [x, y, 5.6], sides: 10 });
  }
  b.box(15, 0.5, 0.4, GOLD, { at: [0, 5.05, 5.6] });
  const cover = (w: number, d: number, y: number, h: number, z: number) => {
    b.roof(w, h, d, tile, { at: [0, y, z], hip: 0.1 });
    b.box(w + 0.1, 0.22, d + 0.1, GOLD, { at: [0, y - 0.05, z] });
    b.box(w * 0.82, 0.34, 0.4, RED, { at: [0, y + h, z] });
    // Corners that sweep up.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) b.bar([sx * w * 0.44, y + 0.2, z + sz * d * 0.44], [sx * w * 0.56, y + 1.1, z + sz * d * 0.55], 0.3, tile);
      b.bar([sx * w * 0.38, y + h + 0.1, z], [sx * w * 0.47, y + h + 1.3, z], 0.32, RED);
      for (let i = 0; i < 7; i++) b.ball(0.34 - i * 0.03, i % 2 ? GOLD : '#2f9c94', { at: [sx * (1.6 + i * 0.52), y + h + 0.5 + Math.sin(i * 1.1) * 0.24, z], detail: 1 });
      b.ball(0.44, GOLD, { at: [sx * 1.15, y + h + 0.75, z], size: [1.3, 0.9, 0.8], detail: 1 });
    }
    b.ball(0.32, '#ff7a1c', { at: [0, y + h + 0.75, z], glow: 1, detail: 1 });
  };
  cover(17.6, 12.6, 5.35, 2.5, 0.6);
  b.box(9, 1.6, 5, RED, { at: [0, 7.8, -0.4] });
  for (let x = -3.6; x <= 3.7; x += 1.2) b.box(0.8, 0.9, 0.1, '#6a4a2a', { at: [x, 7.9, 2.12], glow: 1 });
  cover(11, 7, 8.6, 1.9, -0.4);
  // Incense burner and two lions.
  b.tube(0.8, 0.55, 0.9, GOLD, { at: [0, 1.35, 7.1], sides: 10 });
  for (let i = -2; i <= 2; i++) b.box(0.05, 0.8, 0.05, RED, { at: [i * 0.2, 2.1, 7.1], turn: [0, 0, i * 0.06] });
  for (const s of [-1, 1]) {
    b.box(1.1, 0.9, 1.3, '#cfc4a8', { at: [s * 4.4, 1.2, 7] });
    b.ball(0.5, '#efe8d6', { at: [s * 4.4, 2, 6.9], size: [0.9, 1.1, 1.2], detail: 1 });
    b.ball(0.42, '#efe8d6', { at: [s * 4.4, 2.65, 7.3], detail: 1 });
  }
  return b.build();
}

/** Rumah Radakng: the longhouse of the Dayak Kanayatn, high on ironwood posts. */
export function longhouse(): THREE.BufferGeometry {
  const b = new Builder(72);
  const wood = '#6b4630';
  const dark = '#3b2a24';
  const long = 46;
  const floor = 4.6;
  for (let x = -long / 2 + 1; x <= long / 2; x += 3.1) for (const z of [-4.6, 0, 4.6, 7.4]) b.tube(0.2, 0.24, floor + 1, dark, { at: [x, floor / 2 - 0.5, z], sides: 6 });
  b.box(long, 0.4, 13.6, wood, { at: [0, floor, 1.4] });
  b.box(long - 1, 3.6, 9, '#8a5a3a', { at: [0, floor + 2, -0.4] });
  for (let i = 1; i < 6; i++) b.box(long - 0.95, 0.06, 9.05, wood, { at: [0, floor + 0.2 + i * 0.6, -0.4], vary: 0 });
  const front = 4.14;
  for (let i = 0; i < 12; i++) {
    const x = -long / 2 + 2.4 + i * 3.75;
    b.box(1.1, 2.3, 0.12, dark, { at: [x, floor + 1.4, front], glow: 0 });
    b.box(0.8, 0.9, 0.14, '#5a4630', { at: [x + 1.6, floor + 2, front], glow: 1 });
    // Shields with the curling motif between the doors.
    b.tube(0.42, 0.42, 0.08, C.putih, { at: [x - 1.35, floor + 2.1, front + 0.06], turn: [Math.PI / 2, 0, 0], sides: 6, size: [1, 1, 1.9] });
    for (const s of [-1, 1]) {
      b.add(new THREE.TorusGeometry(0.17, 0.05, 5, 10, 4.4), '#1f1a1a', { at: [x - 1.35, floor + 2.1 + s * 0.32, front + 0.13], turn: [0, 0, s > 0 ? 0.4 : 3.5], vary: 0 });
    }
    b.ball(0.1, RED, { at: [x - 1.35, floor + 2.1, front + 0.13], detail: 0 });
  }
  // Veranda rail with a black, white and yellow band.
  for (let x = -long / 2 + 0.4, i = 0; x < long / 2; x += 1.15, i++) {
    b.box(0.12, 1.1, 0.12, wood, { at: [x, floor + 0.75, 8] });
    if (Math.abs(x) > 3) b.box(1.1, 0.5, 0.06, ['#1f1a1a', C.kuning, '#f3ecd8', RED][i % 4], { at: [x + 0.55, floor + 0.7, 8.02], vary: 0 });
  }
  b.box(long, 0.12, 0.14, C.kuning, { at: [0, floor + 1.32, 8] });
  for (let x = -long / 2 + 0.5; x <= long / 2; x += 5.6) b.box(0.24, 3.6, 0.24, wood, { at: [x, floor + 1.9, 7.8] });
  b.roof(long + 3, 6, 15.6, '#5b4136', { at: [0, floor + 3.7, 1.2] });
  for (let i = 1; i < 5; i++) b.box(long + 3.05, 0.08, 15.6 * (1 - i / 6) + 0.1, '#4a342c', { at: [0, floor + 3.7 + i, 1.2], vary: 0 });
  // Crossed gables with hornbills.
  for (const s of [-1, 1]) {
    const x = s * (long / 2 + 1.5);
    for (const z of [-1, 1]) b.bar([x, floor + 3.4, 1.2 + z * 8.2], [x + s * 0.5, floor + 11.6, 1.2 - z * 1.8], 0.36, C.kuning);
    b.within([x, floor + 10.2, 1.2], s > 0 ? 0 : Math.PI, () => {
      b.ball(0.6, '#1f2422', { size: [1.8, 0.8, 0.7], at: [0, 0.4, 0] });
      b.bar([0.7, 0.5, 0], [1.5, 1.5, 0], 0.34, '#1f2422');
      b.bar([1.5, 1.6, 0], [2.7, 1.2, 0], 0.26, C.kuning);
      b.bar([1.2, 1.9, 0], [2.1, 2.1, 0], 0.2, '#d9512e');
      b.bar([-0.8, 0.4, 0], [-3, 1.1, 0], 0.4, C.putih, { depth: 0.12 });
    });
  }
  // The wide stairs in the middle.
  for (let i = 0; i < 11; i++) b.box(4.4, 0.16, 0.6, wood, { at: [0, 0.3 + i * 0.41, 13.2 - i * 0.48] });
  for (const x of [-2.3, 2.3]) b.bar([x, 0.9, 13.4], [x, floor + 1.2, 8.1], 0.2, C.kuning);
  return b.build();
}

/** Gate for Cap Go Meh: a dragon flies from bank to bank. x runs across the water. */
export function dragonGate(half: number, glow: Builder): THREE.BufferGeometry {
  const b = new Builder(73);
  const w = half + 1.7;
  for (const s of [-1, 1]) {
    b.box(3, 1.2, 3, '#d9cba6', { at: [s * w, 1.6, 0] });
    b.tube(0.55, 0.62, 8.6, RED, { at: [s * w, 6, 0], sides: 12 });
    for (const y of [2.6, 6, 9.8]) b.tube(0.72, 0.72, 0.4, GOLD, { at: [s * w, y, 0], sides: 12 });
    b.roof(4.4, 1.3, 3.6, '#2f7d5a', { at: [s * w, 10.3, 0], hip: 0.14 });
    b.ball(0.36, '#ff9a2e', { at: [s * w, 11.9, 0], glow: 1 });
    lantern(glow, [s * (w - 1.5), 8.4, 0.3], 0.62);
  }
  b.box(w * 2, 0.7, 0.6, RED, { at: [0, 7.3, 0] });
  b.box(w * 2, 0.18, 0.8, GOLD, { at: [0, 7.72, 0] });
  // The dragon winds along the beam.
  const n = 46;
  const line = (t: number): [number, number, number] => [lerp(-w - 0.4, w - 1.6, t), 9.2 + Math.sin(t * 13) * 0.95 * (0.5 + t * 0.5) + t * 0.7, Math.cos(t * 13) * 0.8];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = line(t);
    const r = 0.2 + 0.52 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5);
    b.ball(r, i % 3 === 0 ? '#ffcf4a' : i % 3 === 1 ? '#2fa35e' : '#2a8f52', { at: p, detail: 1, vary: 0.03 });
    if (i % 2 === 0) b.add(shape([[-0.24, 0, 0], [0.24, 0, 0], [0.1, 0.55, 0]], [[0, 1, 2], [0, 2, 1]]), '#e8431f', { at: [p[0], p[1] + r * 0.8, p[2]], vary: 0 });
    if (i % 11 === 6) for (const s of [-1, 1]) b.bar(p, [p[0] + 0.5, p[1] - 0.8, p[2] + s * 0.8], 0.16, GOLD);
  }
  const [hx, hy, hz] = line(1);
  b.within([hx + 0.5, hy + 0.15, hz], 0, () => {
    b.ball(0.78, '#2fa35e', { at: [0, 0, 0], size: [1.15, 0.9, 0.95] });
    b.box(1.2, 0.36, 0.9, '#2fa35e', { at: [0.95, 0, 0], turn: [0, 0, 0.12] });
    b.box(1.05, 0.2, 0.8, '#ffcf4a', { at: [0.85, -0.42, 0], turn: [0, 0, -0.28] });
    b.box(0.8, 0.06, 0.6, '#e8431f', { at: [0.8, -0.25, 0], turn: [0, 0, -0.1] });
    b.ball(0.2, '#ffcf4a', { at: [1.5, 0.2, 0.28] });
    b.ball(0.2, '#ffcf4a', { at: [1.5, 0.2, -0.28] });
    for (const s of [-1, 1]) {
      b.ball(0.19, '#fff6d8', { at: [0.42, 0.42, s * 0.46], glow: 1, detail: 1 });
      b.ball(0.09, '#1a1212', { at: [0.56, 0.45, s * 0.54], detail: 0 });
      b.bar([-0.1, 0.5, s * 0.34], [-1, 1.5, s * 0.62], 0.15, '#ffcf4a');
      b.bar([1.35, 0.05, s * 0.4], [1.9, -0.9, s * 0.9], 0.06, GOLD);
      for (let i = 0; i < 4; i++) b.bar([-0.4, 0.3 - i * 0.24, s * 0.5], [-1.15, 0.6 - i * 0.42, s * 1], 0.14, '#e8431f');
    }
  });
  // The pearl it chases.
  glow.ball(0.5, '#ffd257', { at: [hx + 2.6, hy + 0.3, hz], glow: 1 });
  return b.build();
}

/** Jembatan Landak: a plain concrete bridge with one pier in the middle of the river. x runs across the river. */
export function landakBridge(half: number): THREE.BufferGeometry {
  const b = new Builder(74);
  const y = 7.4;
  const long = half * 2 + 62;
  for (const z of [-2.9, 2.9]) {
    b.box(long, 0.5, 4.9, '#8f938c', { at: [0, y, z] });
    for (const o of [-1.7, 0, 1.7]) b.box(long, 1.1, 0.5, '#c4bba6', { at: [0, y - 0.75, z + o] });
    for (const s of [-1, 1]) {
      b.box(long, 0.1, 0.1, C.kuning, { at: [0, y + 1.25, z + s * 2.35] });
      b.box(long, 0.1, 0.1, C.hijau, { at: [0, y + 0.8, z + s * 2.35] });
    }
    for (let x = -long / 2; x <= long / 2; x += 2.6) for (const s of [-1, 1]) b.box(0.16, 1.1, 0.16, C.gading, { at: [x, y + 0.75, z + s * 2.35] });
  }
  for (let x = -long / 2 + 4; x < long / 2; x += 9) {
    b.tube(0.08, 0.12, 4.6, C.hijauTua, { at: [x, y + 2.5, 0], sides: 6 });
    for (const s of [-1, 1]) {
      b.bar([x, y + 4.7, 0], [x, y + 5, s * 1.7], 0.09, C.hijauTua);
      b.box(0.3, 0.14, 0.7, '#fff0c9', { at: [x, y + 4.95, s * 1.9], glow: 1 });
    }
  }
  for (const x of [0, -half - 5, half + 5]) {
    b.box(2.2, 1, 10.6, '#b7ac96', { at: [x, y - 1.8, 0] });
    for (const z of [-3, 3]) b.tube(0.95, 1.05, y - 1, C.beton, { at: [x, (y - 2) / 2 - 0.9, z], sides: 14 });
    if (x) continue;
    b.box(4.4, 1.5, 9.4, '#b3a68e', { at: [x, 0.15, 0] });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      b.tube(0.17, 0.19, 4, C.kayuTua, { at: [x + Math.cos(a) * 3, 0.2, Math.sin(a) * 5.9], sides: 6 });
    }
    for (const h of [0.9, 1.7]) for (const s of [-1, 1]) {
      b.box(0.2, 0.26, 9.2, C.kayu, { at: [x + s * 2.7, h, 0] });
      b.box(4.4, 0.26, 0.2, C.kayu, { at: [x, h, s * 5.5] });
    }
  }
  const rnd = random(18);
  for (let x = -long / 2 + 3; x < long / 2 - 3; x += 3.6 + rnd() * 5) {
    const lane = rnd() < 0.5 ? -3 : 3;
    if (rnd() < 0.35) {
      b.box(3.4, 0.9, 1.6, ['#c7362a', '#e9e2d0', '#33587a', '#f2b632'][Math.floor(rnd() * 4)], { at: [x, y + 0.85, lane] });
      b.box(1.9, 0.7, 1.45, '#33444a', { at: [x, y + 1.6, lane] });
      b.box(0.1, 0.2, 1.2, '#fff2c0', { at: [x + (lane > 0 ? 1.72 : -1.72), y + 0.9, lane], glow: 1 });
    } else {
      b.box(1.3, 0.5, 0.35, '#2b2b2b', { at: [x, y + 0.6, lane] });
      b.ball(0.32, ['#c7362a', '#f3ecd8', '#2f9c94'][Math.floor(rnd() * 3)], { at: [x - 0.1, y + 1.55, lane], detail: 1 });
      b.box(0.42, 0.7, 0.4, ['#33587a', '#d98a3c', '#7a3f5a'][Math.floor(rnd() * 3)], { at: [x - 0.1, y + 1.05, lane] });
    }
  }
  return b.build();
}

/** Open hut in the aloe fields with baskets of cut leaves. */
export function hut(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed + 80);
  for (const x of [-2, 2]) for (const z of [-1.5, 1.5]) b.tube(0.1, 0.12, 2.8, C.kayuTua, { at: [x, 1.4, z], sides: 6 });
  b.roof(5.4, 1.5, 4.4, '#b89a5c', { at: [0, 2.7, 0], hip: 0.2 });
  b.box(3.6, 0.12, 2.4, C.kayu, { at: [0, 0.7, 0] });
  for (let i = 0; i < 3; i++) {
    b.tube(0.42, 0.32, 0.5, '#c9a05a', { at: [-1.1 + i * 1.1, 1, 0.3], sides: 8 });
    for (let k = 0; k < 5; k++) b.bar([-1.1 + i * 1.1, 1.1, 0.3], [-1.1 + i * 1.1 + Math.cos(k * 1.3) * 0.35, 1.75, 0.3 + Math.sin(k * 1.3) * 0.35], 0.12, '#8fb86a');
  }
  return b.build();
}
