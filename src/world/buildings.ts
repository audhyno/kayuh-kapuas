import * as THREE from 'three';
import { Builder, PAINT as C } from './kit.ts';
import { random } from '../sim/math.ts';

/**
 * Buildings along the Kapuas. In every function the ground is y = 0,
 * +z looks at the river and x runs along the bank.
 */

const WALLS = ['#3f9c93', '#e7c25a', '#7fb7c4', '#d9835f', '#9bbf7a', '#e9dcc0', '#c46a62', '#5f8fb5', '#b88f5e'];
const ROOFS = [C.seng, '#8f4a3c', C.sengPucat, '#6f8d8c', '#a7684a', C.sengBiru];

/** Wooden house on stilts. */
export function house(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed * 31);
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const w = 5 + rnd() * 2.6;
  const d = 5 + rnd() * 2;
  const h = 2.5 + rnd() * 0.5;
  const floor = 1.7;
  const wall = pick(WALLS);
  const roof = pick(ROOFS);
  const trim = pick([C.putih, C.gading, C.hijau, '#e9d28c']);
  for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) b.box(0.16, floor + 2.4, 0.16, C.kayuTua, { at: [-w / 2 + 0.2 + (x * (w - 0.4)) / 3, floor / 2 - 1.2, -d / 2 + 0.2 + (z * (d + 1.2)) / 3] });
  b.box(w + 0.3, 0.16, d + 1.9, C.kayu, { at: [0, floor, 0.75] });
  b.box(w, h, d, wall, { at: [0, floor + h / 2 + 0.05, 0] });
  // Boards along the wall catch thin shadows.
  for (let i = 1; i < 5; i++) b.box(w + 0.05, 0.05, d + 0.05, new THREE.Color(wall).multiplyScalar(0.72), { at: [0, floor + (h * i) / 5, 0], vary: 0 });
  const front = d / 2 + 0.04;
  b.box(0.95, 1.95, 0.08, C.kayuTua, { at: [-w * 0.12, floor + 1.02, front] });
  for (const x of [-w * 0.36, w * 0.14, w * 0.36]) {
    b.box(0.86, 1.05, 0.06, trim, { at: [x, floor + 1.5, front] });
    b.box(0.66, 0.85, 0.08, '#3a4a4a', { at: [x, floor + 1.5, front + 0.02], glow: rnd() < 0.75 ? 1 : 0 });
  }
  for (const side of [-1, 1]) {
    b.box(0.08, 0.95, 1.1, trim, { at: [side * (w / 2 + 0.02), floor + 1.5, 0] });
    b.box(0.1, 0.75, 0.86, '#3a4a4a', { at: [side * (w / 2 + 0.03), floor + 1.5, 0], glow: rnd() < 0.6 ? 1 : 0 });
  }
  const eave = floor + h + 0.05;
  if (rnd() < 0.55) {
    b.roof(w + 1.1, 1.7 + rnd() * 0.6, d + 1.1, roof, { at: [0, eave, 0], hip: rnd() < 0.4 ? 0.24 : 0 });
  } else {
    const t = 1.8 + rnd() * 0.5;
    b.within([0, eave, 0], Math.PI / 2, () => b.roof(d + 1.2, t, w + 1, roof));
    b.add(gable(w * 0.92, t * 0.86), wall, { at: [0, eave, front - 0.02] });
  }
  // Veranda.
  b.box(w + 0.4, 0.09, 1.7, roof, { at: [0, eave - 0.42, d / 2 + 0.85], turn: [0.2, 0, 0] });
  for (const x of [-w / 2 + 0.1, 0.4, w / 2 - 0.1]) b.box(0.12, h - 0.5, 0.12, trim, { at: [x, floor + h / 2 - 0.2, d / 2 + 1.55] });
  b.box(w, 0.07, 0.07, trim, { at: [0, floor + 0.85, d / 2 + 1.6] });
  for (let i = 0; i <= 9; i++) if (i !== 4 && i !== 5) b.box(0.06, 0.8, 0.05, trim, { at: [-w / 2 + (i * w) / 9, floor + 0.45, d / 2 + 1.6] });
  if (rnd() < 0.5) {
    // Laundry.
    for (let i = 0; i < 4; i++) b.box(0.5, 0.62, 0.02, pick([C.merah, C.putih, C.kuning, '#6fa6c9', '#d98aa0']), { at: [w / 2 + 0.7 + i * 0.6, floor + 0.9, d / 2 - 0.4], sway: 0.18 });
    b.box(2.8, 0.03, 0.03, C.kayuTua, { at: [w / 2 + 1.4, floor + 1.25, d / 2 - 0.4] });
    b.box(0.09, floor + 1.4, 0.09, C.kayuTua, { at: [w / 2 + 2.8, (floor + 1.4) / 2, d / 2 - 0.4] });
  }
  return b.build();
}

function gable(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, h, 0], 3));
  g.computeVertexNormals();
  return g;
}

export interface SignSpot { x: number; y: number; z: number; wide: number }

/** Row of town shops behind the waterfront. `signs` receives the places for their names. */
export function shops(seed: number, signs: SignSpot[] = []): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed * 17);
  let x = -13;
  while (x < 12) {
    const w = 4.4 + rnd() * 1.4;
    const h = 6.4 + Math.floor(rnd() * 3) * 2.7;
    const paint = WALLS[Math.floor(rnd() * WALLS.length)];
    const wall = new THREE.Color(paint).lerp(new THREE.Color('#efe2c4'), 0.45);
    b.box(w - 0.1, h, 9, wall, { at: [x + w / 2, h / 2, 0] });
    b.box(w, 0.35, 9.4, '#efe2c4', { at: [x + w / 2, h, 0] });
    for (let y = 3.6; y < h - 1; y += 2.7) for (const o of [-0.26, 0.26]) b.box(w * 0.32, 1.35, 0.1, '#3f5558', { at: [x + w / 2 + o * w, y + 0.7, 4.52], glow: rnd() < 0.55 ? 1 : 0 });
    b.box(w - 0.5, 2.3, 0.1, ['#6b7f7c', '#8a5a3a', '#4f6f8a'][Math.floor(rnd() * 3)], { at: [x + w / 2, 1.25, 4.52] });
    b.box(w - 0.1, 0.1, 1.7, [C.seng, C.hijau, C.merah, C.biru][Math.floor(rnd() * 4)], { at: [x + w / 2, 2.95, 5.2], turn: [0.24, 0, 0] });
    signs.push({ x: x + w / 2, y: 3.58, z: 4.69, wide: w * 0.92 });
    b.box(w * 0.96, 0.78, 0.14, [C.merah, C.kuning, C.biru, C.hijau][Math.floor(rnd() * 4)], { at: [x + w / 2, 3.58, 4.6] });
    if (rnd() < 0.5) b.tube(0.6, 0.6, 1.1, '#e0862f', { at: [x + w / 2, h + 0.7, -1], sides: 10 });
    x += w;
  }
  return b.build();
}

/** Boardwalk with railings, built over the water. */
export function jetty(b: Builder, length: number, width = 2.6, high = 1.5) {
  b.box(length, 0.14, width, '#a5764a', { at: [0, high, 0] });
  for (let x = -length / 2 + 0.4; x < length / 2; x += 2.4) for (const z of [-width / 2 + 0.15, width / 2 - 0.15]) b.box(0.17, high + 2.6, 0.17, C.kayuTua, { at: [x, high / 2 - 1.2, z] });
  for (let x = -length / 2 + 0.4; x < length / 2; x += 1.6) b.box(0.09, 1, 0.09, C.kuning, { at: [x, high + 0.5, width / 2 - 0.08] });
  b.box(length, 0.09, 0.07, C.hijau, { at: [0, high + 1, width / 2 - 0.08] });
}

/** Meriam karbit: a hollow log as long as a boat, painted in bright stripes, aimed across the river. */
export function cannon(b: Builder, paint: string) {
  const len = 5.4;
  b.within([0, 0.95, 0], 0, () => {
    const parts = 9;
    for (let i = 0; i < parts; i++) {
      const z = -len / 2 + (i + 0.5) * (len / parts);
      b.tube(0.43, 0.43, len / parts + 0.01, i % 2 ? paint : C.gading, { at: [0, z * 0.2, z], turn: [Math.PI / 2 - 0.2, 0, 0], sides: 12 });
    }
    b.tube(0.5, 0.5, 0.22, C.kayuTua, { at: [0, len * 0.1, len / 2], turn: [Math.PI / 2 - 0.2, 0, 0], sides: 12 });
    b.tube(0.34, 0.34, 0.06, '#1d1512', { at: [0, len * 0.103, len / 2 + 0.1], turn: [Math.PI / 2 - 0.2, 0, 0], sides: 12 });
  });
  for (const z of [-1.5, 1.4]) {
    b.bar([-0.7, 0, z], [0.35, 1.15 + z * 0.16, z], 0.13, C.kayu);
    b.bar([0.7, 0, z], [-0.35, 1.15 + z * 0.16, z], 0.13, C.kayu);
  }
}
export const CANNON_MOUTH: [number, number, number] = [0, 1.55, 3];

/** Hornbill, as it stands on the gates of Jembatan Kapuas I. */
function hornbill(b: Builder) {
  b.ball(0.5, '#1f2422', { size: [1.7, 0.8, 0.7], at: [0, 0.2, 0] });
  b.bar([0.6, 0.35, 0], [1.25, 1.1, 0], 0.3, '#1f2422');
  b.ball(0.32, '#26302c', { at: [1.35, 1.2, 0] });
  b.bar([1.5, 1.2, 0], [2.4, 0.92, 0], 0.2, C.kuning);
  b.bar([1.2, 1.46, 0], [1.9, 1.62, 0], 0.17, '#d9512e');
  b.bar([-0.7, 0.2, 0], [-2.6, 0.7, 0], 0.34, C.putih, { depth: 0.1 });
}

/** Jembatan Kapuas I. Here x runs across the river and z along it. */
export function bridge(): THREE.BufferGeometry {
  const b = new Builder(1);
  const steel = '#d9dccf';
  const shade = '#aeb8b2';
  const y = 9;
  const half = 3.7;
  const tall = 5.4;
  const span = 25;
  for (const x0 of [-62.5, -37.5, -12.5, 12.5, 37.5]) {
    const panels = 5;
    const p = span / panels;
    for (const z of [-half, half]) {
      b.box(span, 0.62, 0.42, steel, { at: [x0 + span / 2, y + 0.1, z] });
      b.box(span - p * 1.5, 0.42, 0.42, steel, { at: [x0 + span / 2, y + tall, z] });
      for (let i = 0; i < panels; i++) {
        const top = x0 + (i + 0.5) * p + (i === 0 ? 0.25 * p : i === panels - 1 ? -0.25 * p : 0);
        b.bar([x0 + i * p + 0.2, y, z], [top, y + tall, z], 0.32, i ? shade : steel);
        b.bar([top, y + tall, z], [x0 + (i + 1) * p - 0.2, y, z], 0.32, i < panels - 1 ? shade : steel);
        if (i) b.box(0.18, tall, 0.18, shade, { at: [x0 + i * p, y + tall / 2, z] });
      }
      b.box(span, 0.09, 0.09, C.kuning, { at: [x0 + span / 2, y + 1.2, z + Math.sign(z) * 0.5] });
    }
    for (let i = 1; i < panels; i++) {
      b.box(0.2, 0.2, half * 2, shade, { at: [x0 + i * p, y + tall, 0] });
      b.bar([x0 + i * p, y + tall, -half], [x0 + (i + 0.5) * p, y + tall, half], 0.13, shade);
    }
    b.box(span, 0.35, half * 2 + 1.6, '#6e6a62', { at: [x0 + span / 2, y - 0.25, 0] });
    for (let i = 0; i <= panels; i++) b.box(0.3, 0.7, half * 2, '#8f938c', { at: [x0 + i * p, y - 0.7, 0] });
  }
  for (const x of [-37.5, -12.5, 12.5, 37.5]) {
    for (const z of [-2.9, 2.9]) b.tube(0.95, 1.05, y + 1.6, C.beton, { at: [x, (y - 1.1) / 2 - 1.2, z], sides: 14 });
    b.box(2.4, 1.1, 8.6, C.beton, { at: [x, y - 1.6, 0] });
    b.box(1.2, 0.9, 5, '#b7ac96', { at: [x, 3.9, 0] });
    if (Math.abs(x) > 20) continue;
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
  for (const x of [-62.5, 62.5, -12.5, 12.5]) for (const z of [-half, half]) b.within([x - Math.sign(x) * 2.6, y + tall + 0.4, z], x < 0 ? 0 : Math.PI, () => hornbill(b), 0.95);
  // Traffic on the way home.
  const rnd = random(8);
  for (let x = -60; x < 60; x += 3.4 + rnd() * 4) {
    const lane = rnd() < 0.5 ? -1.6 : 1.6;
    if (rnd() < 0.45) {
      b.box(3.4, 0.9, 1.6, ['#c7362a', '#e9e2d0', '#33587a', '#8d9696', '#f2b632'][Math.floor(rnd() * 5)], { at: [x, y + 0.75, lane] });
      b.box(1.9, 0.7, 1.45, '#33444a', { at: [x, y + 1.5, lane] });
      b.box(0.1, 0.2, 1.2, '#fff2c0', { at: [x + (lane > 0 ? 1.72 : -1.72), y + 0.8, lane], glow: 1 });
    } else {
      b.box(1.3, 0.5, 0.35, '#2b2b2b', { at: [x, y + 0.5, lane] });
      b.ball(0.32, ['#c7362a', '#f3ecd8', '#2f9c94'][Math.floor(rnd() * 3)], { at: [x - 0.1, y + 1.45, lane], detail: 1 });
      b.box(0.42, 0.7, 0.4, ['#33587a', '#d98a3c', '#7a3f5a'][Math.floor(rnd() * 3)], { at: [x - 0.1, y + 0.95, lane] });
    }
  }
  return b.build();
}

/** Keraton Kadriyah: the yellow timber palace of the sultans of Pontianak. */
export function palace(): THREE.BufferGeometry {
  const b = new Builder(2);
  const roof = '#5a3a37';
  b.box(37, 0.9, 19, '#d8c79c', { at: [0, 0.45, -1] });
  for (let i = 0; i < 4; i++) b.box(7 - i * 0.2, 0.24, 0.6, C.putih, { at: [0, 0.12 + i * 0.24, 9.9 - i * 0.5] });
  b.box(31, 4.2, 12, C.kuning, { at: [0, 3, -2] });
  b.box(31.2, 1.1, 12.2, '#2a5a49', { at: [0, 1.45, -2], vary: 0 });
  for (let x = -14; x <= 14; x += 2.8) {
    if (Math.abs(x) < 1) continue;
    b.box(1.35, 2.3, 0.14, C.hijau, { at: [x, 3.3, 4.04] });
    b.box(1.05, 2, 0.16, '#33504a', { at: [x, 3.3, 4.06], glow: 1 });
  }
  b.box(2.6, 3.2, 0.16, C.hijauTua, { at: [0, 2.6, 4.05] });
  for (let x = -17; x <= 17; x += 3.4) {
    b.box(0.36, 4.3, 0.36, C.gading, { at: [x, 3, 7.4] });
    b.box(0.62, 0.3, 0.62, C.hijau, { at: [x, 5, 7.4] });
    if (Math.abs(x) > 2) for (let i = 0; i < 7; i++) b.box(0.1, 0.9, 0.08, C.gading, { at: [x + 0.4 + i * 0.42, 1.4, 7.5] });
  }
  b.box(37, 0.14, 0.14, C.hijau, { at: [0, 1.9, 7.5] });
  b.skirt([38, 20], [21, 8.4], 3.7, roof, { at: [0, 5.15, -0.8] });
  b.box(38.2, 0.32, 20.2, C.gading, { at: [0, 5.1, -0.8] });
  b.box(20, 2.1, 7.6, C.kuning, { at: [0, 9.7, -0.8] });
  for (let x = -8.6; x <= 8.6; x += 1.72) b.box(1.05, 1.15, 0.12, '#38564d', { at: [x, 9.8, 3.05], glow: 1 });
  b.skirt([23, 10.6], [8.6, 3.4], 2.7, roof, { at: [0, 10.7, -0.8] });
  b.box(23.2, 0.26, 10.8, C.gading, { at: [0, 10.68, -0.8] });
  b.box(7.4, 1.5, 3, C.kuning, { at: [0, 13.9, -0.8] });
  for (const x of [-2.4, 0, 2.4]) b.box(1.2, 0.8, 0.1, '#38564d', { at: [x, 14, 0.74], glow: 1 });
  b.roof(9.4, 2, 4.9, roof, { at: [0, 14.6, -0.8], hip: 0.22 });
  b.tube(0.05, 0.12, 1.6, C.kuning, { at: [0, 17.2, -0.8], sides: 6 });
  // Porch.
  b.within([0, 5.2, 8.6], Math.PI / 2, () => b.roof(6.6, 2.5, 8.8, roof));
  b.add(gable(8, 2.2), C.kuning, { at: [0, 5.25, 11.9] });
  b.box(1.5, 0.8, 0.1, C.hijau, { at: [0, 5.85, 11.95] });
  for (const x of [-3.7, 3.7]) b.box(0.4, 4.4, 0.4, C.gading, { at: [x, 3, 11.4] });
  for (const x of [-15, -9, 9, 15]) flag(b, [x, 0, 13], x % 2 ? C.kuning : C.hijau, 7);
  return b.build();
}

/** Masjid Jami’ Sultan Syarif Abdurrahman: four shingle roofs with a bell-shaped top. */
export function mosque(): THREE.BufferGeometry {
  const b = new Builder(3);
  const roof = C.sirap;
  b.box(33, 0.7, 33, '#cdbd95', { at: [0, 0.35, 0] });
  b.box(24, 3.6, 24, C.kuning, { at: [0, 2.4, 0] });
  for (let x = -10.6; x <= 10.6; x += 2.65) for (const [px, pz, turn] of [[x, 12.05, 0], [12.05, x, Math.PI / 2], [-12.05, x, -Math.PI / 2]] as const) {
    b.box(1.5, 2.4, 0.12, C.hijau, { at: [px, 2.5, pz], turn: [0, turn, 0] });
    b.box(1.15, 2.05, 0.16, '#38564d', { at: [px, 2.5, pz], turn: [0, turn, 0], glow: 1 });
  }
  for (let x = -15.6; x <= 15.6; x += 3.12) for (const [px, pz] of [[x, 15.6], [15.6, x], [-15.6, x]] as const) b.box(0.3, 3.6, 0.3, C.hijau, { at: [px, 2.3, pz] });
  for (const [px, pz, w, d] of [[-9.4, 15.6, 12.4, 0.12], [9.4, 15.6, 12.4, 0.12], [15.6, 0, 0.12, 31], [-15.6, 0, 0.12, 31]] as const) {
    b.box(w, 0.12, d, C.hijau, { at: [px, 1.75, pz] });
    b.box(w, 0.75, d * 0.6, C.gading, { at: [px, 1.25, pz] });
  }
  b.skirt([36, 36], [18.5, 18.5], 4.4, roof, { at: [0, 4.1, 0] });
  b.box(36.2, 0.3, 36.2, C.gading, { at: [0, 4.05, 0] });
  b.box(17.6, 1.7, 17.6, C.kuning, { at: [0, 9.1, 0] });
  for (let x = -7.5; x <= 7.5; x += 1.5) for (const [px, pz, turn] of [[x, 8.85, 0], [8.85, x, Math.PI / 2], [-8.85, x, Math.PI / 2]] as const) b.box(1.15, 1, 0.1, '#3a6656', { at: [px, 9.2, pz], turn: [0, turn, 0], glow: 1 });
  b.skirt([21, 21], [11, 11], 2.5, roof, { at: [0, 9.9, 0] });
  b.box(21.2, 0.26, 21.2, C.gading, { at: [0, 9.86, 0] });
  b.box(11.4, 0.7, 11.4, C.gading, { at: [0, 12.6, 0] });
  b.box(11.7, 0.16, 11.7, C.hijau, { at: [0, 13, 0] });
  for (const x of [-4.9, 4.9]) for (const z of [-4.9, 4.9]) {
    b.box(1.3, 1.2, 1.3, C.kuning, { at: [x, 13.6, z] });
    b.box(1.4, 0.3, 1.4, C.hijau, { at: [x, 13.2, z] });
    b.skirt([2.3, 2.3], [0.5, 0.5], 1.1, roof, { at: [x, 14.2, z] });
    b.tube(0.02, 0.09, 1.2, C.hijau, { at: [x, 15.8, z], sides: 5 });
  }
  b.box(6, 1.3, 6, C.kuning, { at: [0, 13.7, 0] });
  b.skirt([8.4, 8.4], [4.2, 4.2], 1.5, roof, { at: [0, 14.4, 0] });
  b.box(8.6, 0.2, 8.6, C.gading, { at: [0, 14.38, 0] });
  b.box(3.7, 1.7, 3.7, C.kuning, { at: [0, 16.5, 0] });
  for (const [px, pz] of [[0, 1.88], [1.88, 0], [-1.88, 0]] as const) b.box(px ? 0.1 : 1, 1, pz ? 0.1 : 1, '#3a6656', { at: [px, 16.5, pz], glow: 1 });
  // The bell.
  const bell = [[2.95, 0], [2.3, 0.42], [1.75, 1], [1.42, 1.7], [1.2, 2.3], [0.8, 2.75], [0.22, 3], [0.001, 3.02]].map(([x, y]) => new THREE.Vector2(x, y));
  b.add(new THREE.LatheGeometry(bell, 4), roof, { at: [0, 17.3, 0], turn: [0, Math.PI / 4, 0], size: [1.12, 1, 1.12] });
  b.ball(0.24, C.hijau, { at: [0, 20.5, 0] });
  b.tube(0.02, 0.05, 1.5, C.kuning, { at: [0, 21.3, 0], sides: 5 });
  // Front gable.
  b.within([0, 4, 15.4], Math.PI / 2, () => b.roof(7, 3.4, 11.4, roof));
  b.add(gable(10.2, 3), C.kuning, { at: [0, 4.05, 18.86] });
  for (const s of [-1, 1]) b.bar([s * 5.6, 4.1, 18.95], [0, 7.4, 18.95], 0.3, C.gading, { depth: 0.12 });
  return b.build();
}

export function flag(b: Builder, at: [number, number, number], paint: string, high = 5) {
  b.tube(0.05, 0.07, high, C.gading, { at: [at[0], at[1] + high / 2, at[2]], sides: 5 });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -1, 0, 1.9, -0.5, 0], 3));
  g.computeVertexNormals();
  b.add(g, paint, { at: [at[0], at[1] + high, at[2]], sway: (x) => x * 0.42 });
}

export function lamp(b: Builder, at: [number, number, number], high = 4.2) {
  b.tube(0.05, 0.09, high, C.hijauTua, { at: [at[0], at[1] + high / 2, at[2]], sides: 6 });
  b.ball(0.24, '#fff0c9', { at: [at[0], at[1] + high + 0.15, at[2]], glow: 1 });
}

/** Food stall with a parasol. */
export function stall(b: Builder, at: [number, number, number], paint: string) {
  b.within(at, 0, () => {
    b.box(1.7, 0.95, 0.9, C.putih, { at: [0, 0.55, 0] });
    b.box(1.75, 0.35, 0.95, paint, { at: [0, 0.75, 0] });
    b.tube(0.04, 0.04, 2.4, C.kayuTua, { at: [0.5, 1.2, -0.3], sides: 5 });
    b.tube(0.06, 1.35, 0.6, paint, { at: [0.5, 2.6, -0.3], sides: 8, round: false });
  });
}

/** Tour boat with two decks, moored at the waterfront. */
export function tourBoat(): THREE.BufferGeometry {
  const b = new Builder(6);
  b.add(hullShape(13.1, 3.7, 1.4), C.hijau, { at: [0, 0.1, 0] });
  b.box(9.6, 0.14, 3.7, C.kuning, { at: [-1.6, 1.42, 0] });
  for (const [y, w] of [[1.5, 11], [3.7, 10]] as const) {
    for (let x = -w / 2; x <= w / 2; x += 1.5) for (const z of [-1.55, 1.55]) b.box(0.1, 2.1, 0.1, C.putih, { at: [x - 0.4, y + 1.05, z] });
    b.box(w, 0.6, 0.07, C.putih, { at: [-0.4, y + 0.4, 1.6] });
    b.box(w, 0.6, 0.07, C.putih, { at: [-0.4, y + 0.4, -1.6] });
    b.box(w + 1, 0.14, 4, y > 2 ? C.merah : C.gading, { at: [-0.4, y + 2.15, 0] });
    for (let x = -w / 2 + 0.6; x < w / 2; x += 1.5) b.ball(0.13, '#ffe9b0', { at: [x, y + 1.95, 1.75], glow: 1, detail: 0 });
  }
  return b.build();
}

/** Boat hull along x, bow at +x. Its sides stand upright at the water line, so nothing slips under them. */
export function hullShape(length: number, width: number, high: number, blunt = 0): THREE.BufferGeometry {
  const rows = 16;
  const points: [number, number, number][] = [];
  const faces: [number, number, number][] = [];
  const ring = 6;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const x = (t - 0.5) * length;
    const bow = Math.max(0, (t - 0.66) / 0.34);
    const stern = Math.max(0, (0.12 - t) / 0.12);
    const w = (width / 2) * (1 - bow ** (1.7 + blunt * 2) * 0.93) * (1 - stern * 0.18);
    const y = high * (1 + 0.3 * bow ** 1.6);
    const line = w * (1 - bow * 0.22);
    points.push([x, y, w], [x, 0.1, line], [x, -0.6, line * 0.7], [x, -0.6, -line * 0.7], [x, 0.1, -line], [x, y, -w]);
    if (!i) continue;
    const b = i * ring;
    const a = b - ring;
    for (let k = 0; k < ring - 1; k++) faces.push([a + k, a + k + 1, b + k + 1], [a + k, b + k + 1, b + k]);
    faces.push([a, b, b + 5], [a, b + 5, a + 5]);
  }
  for (const [e, flip] of [[0, true], [rows * ring, false]] as const) for (let k = 1; k < ring - 1; k++) faces.push(flip ? [e, e + k + 1, e + k] : [e, e + k, e + k + 1]);
  return shapeOf(points, faces);
}
function shapeOf(points: [number, number, number][], faces: [number, number, number][]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setIndex(faces.flat());
  g.computeVertexNormals();
  return g;
}

/** Ferry between Bardan and Siantan, long side along x. */
export function ferry(): THREE.BufferGeometry {
  const b = new Builder(7);
  b.box(15.5, 1.9, 6, C.biru, { at: [0, 0.35, 0] });
  b.box(15.6, 0.34, 6.1, C.putih, { at: [0, 1.05, 0] });
  b.box(17, 0.2, 5.6, '#76726a', { at: [0, 1.38, 0] });
  for (const s of [-1, 1]) {
    b.box(3, 0.18, 4.6, '#8c877b', { at: [s * 9.2, 1.9, 0], turn: [0, 0, s * 0.42] });
    b.box(10.4, 1, 0.16, C.putih, { at: [0, 1.95, s * 2.9] });
    for (let x = -4.8; x <= 4.8; x += 2.4) b.box(0.2, 2.6, 0.2, C.putih, { at: [x, 2.7, s * 2.75] });
  }
  b.box(11.4, 0.24, 6.3, '#e07a2c', { at: [0, 4.05, 0] });
  b.box(4.2, 1.8, 3.6, C.putih, { at: [0, 5.05, 0] });
  b.box(4.3, 0.75, 3.7, '#35545e', { at: [0, 5.3, 0], glow: 0.8 });
  b.box(5, 0.2, 4.4, '#e07a2c', { at: [0, 6.05, 0] });
  b.tube(0.32, 0.38, 1.5, C.merah, { at: [-1.3, 6.8, 0], sides: 10 });
  b.tube(0.04, 0.05, 2.6, C.putih, { at: [1.6, 7.3, 0], sides: 5 });
  const rnd = random(4);
  for (let x = -6; x <= 6; x += 3) for (const z of [-1.2, 1.2]) {
    if (rnd() < 0.25) continue;
    b.box(2.3, 0.8, 1.3, ['#c7362a', '#efe6d2', '#33587a', '#f2b632', '#6f7b7b'][Math.floor(rnd() * 5)], { at: [x, 1.95, z] });
    b.box(1.3, 0.6, 1.2, '#2f4147', { at: [x, 2.6, z] });
  }
  return b.build();
}

/** Cargo ship at Dwikora harbour, bow at +x. */
export function cargoShip(): THREE.BufferGeometry {
  const b = new Builder(9);
  b.add(hullShape(57.2, 9.9, 3.4, 0.5), '#9e2f2a', { at: [0, 0.2, 0] });
  b.add(hullShape(57.4, 10, 3.1, 0.5), '#2b2f38', { at: [0, 3.7, 0] });
  b.box(42, 0.3, 9.4, '#7b6a5a', { at: [-6, 6.85, 0] });
  const boxes = ['#c7362a', '#2c6b8f', '#e0862f', '#2f8a5f', '#d8d2bd', '#8a3f5a', '#f2b632'];
  const rnd = random(12);
  for (let x = -14; x <= 12; x += 6.3) for (const z of [-3, 0, 3]) {
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) crate(b, [x, 8.1 + i * 2.5, z], boxes[Math.floor(rnd() * boxes.length)]);
  }
  b.box(7, 9.6, 8.6, C.putih, { at: [-22, 11.5, 0] });
  for (let y = 8.4; y < 15; y += 2.2) for (const s of [-1, 1]) for (let x = -24.4; x <= -19.6; x += 1.6) b.box(0.8, 0.8, 0.1, '#33505c', { at: [x, y, s * 4.33], glow: 1 });
  b.box(7.4, 1.4, 11, C.putih, { at: [-21.6, 16.8, 0] });
  b.box(7.5, 0.8, 11.1, '#2f4a56', { at: [-21.6, 16.9, 0], glow: 0.7 });
  b.tube(1.1, 1.3, 4.4, C.biru, { at: [-24.4, 19, 0], sides: 12 });
  b.box(2.4, 0.9, 2.4, C.kuning, { at: [-24.4, 19.6, 0] });
  b.tube(0.12, 0.16, 7, C.putih, { at: [-19.5, 20.6, 0], sides: 6 });
  return b.build();
}

export function crate(b: Builder, at: [number, number, number], paint: string) {
  b.box(6, 2.45, 2.45, paint, { at });
  for (let i = -2; i <= 2; i++) b.box(0.12, 2.3, 2.55, new THREE.Color(paint).multiplyScalar(0.74), { at: [at[0] + i * 1.2, at[1], at[2]], vary: 0 });
}

/** Harbour crane. */
export function crane(b: Builder, at: [number, number, number], paint: string) {
  b.within(at, 0, () => {
    for (const x of [-3.4, 3.4]) for (const z of [-3, 3]) b.box(0.6, 13, 0.6, paint, { at: [x, 6.5, z] });
    for (const z of [-3, 3]) b.box(7.4, 0.6, 0.6, paint, { at: [0, 6.4, z] });
    for (const x of [-3.4, 3.4]) b.bar([x, 0.6, -3], [x, 12.6, 3], 0.34, paint);
    b.box(8, 0.9, 7.4, paint, { at: [0, 13.2, 0] });
    b.box(2.8, 2.5, 2.8, C.putih, { at: [0, 15, -1] });
    b.box(2.9, 0.9, 1, '#33505c', { at: [0, 15.2, 0.2], glow: 1 });
    b.bar([0, 14, 0], [0, 25, 15], 0.75, paint);
    b.bar([0, 18.5, -3.4], [0, 25, 15], 0.14, C.putih);
    b.bar([0, 14, -3.4], [0, 18.8, -3.4], 0.5, paint);
    b.bar([0, 24.8, 15], [0, 10, 15], 0.09, C.kayuTua);
    b.box(0.9, 0.9, 0.9, C.kuning, { at: [0, 9.6, 15] });
  });
}

/** Equator monument: ironwood pillars, the ring and the arrow, five times its first size, over a domed hall. */
export function monument(): THREE.BufferGeometry {
  const b = new Builder(11);
  const wood = '#3b2a28';
  b.tube(13, 13.6, 0.8, '#c9bda0', { at: [0, 0.4, 0], sides: 40 });
  b.tube(10.6, 11, 0.7, '#ddd1b3', { at: [0, 1.1, 0], sides: 40 });
  b.tube(8.4, 8.6, 4.4, C.putih, { at: [0, 3.6, 0], sides: 32 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.box(1.5, 2.7, 0.2, '#35564f', { at: [Math.sin(a) * 8.5, 3.6, Math.cos(a) * 8.5], turn: [0, a, 0], glow: 1 });
    b.box(0.5, 4.5, 0.5, C.kuning, { at: [Math.sin(a + 0.196) * 8.7, 3.6, Math.cos(a + 0.196) * 8.7], turn: [0, a + 0.196, 0] });
  }
  b.tube(9.4, 9.4, 0.6, C.kuning, { at: [0, 6, 0], sides: 40 });
  b.add(new THREE.SphereGeometry(8.2, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), C.hijau, { at: [0, 6.2, 0], size: [1, 0.46, 1], round: true });
  b.tube(2.9, 3.3, 1, C.gading, { at: [0, 9.8, 0], sides: 24 });
  for (const [x, z, h] of [[-1.35, 1.1, 7], [1.35, 1.1, 7], [-1.35, -1.1, 10.4], [1.35, -1.1, 10.4]]) b.tube(0.42, 0.46, h, wood, { at: [x, 10.2 + h / 2, z], sides: 10 });
  b.box(3.4, 0.5, 0.4, wood, { at: [0, 16.4, 1.1] });
  b.box(3.4, 0.5, 0.4, wood, { at: [0, 19.6, -1.1] });
  // Rings of the globe around the arrow that points along the equator.
  const ring = (r: number, w: number) => new THREE.TorusGeometry(r, w, 8, 40);
  b.add(ring(3.1, 0.26), C.gading, { at: [0, 20.6, 0], round: true });
  b.add(ring(3.1, 0.2), C.kuning, { at: [0, 20.6, 0], turn: [Math.PI / 2, 0, 0], round: true });
  b.add(ring(3.1, 0.14), C.gading, { at: [0, 20.6, 0], turn: [0, Math.PI / 2, 0], round: true });
  b.box(10.6, 0.36, 0.36, C.kuning, { at: [0, 20.6, 0] });
  b.tube(0.01, 0.75, 1.7, C.kuning, { at: [6, 20.6, 0], turn: [0, 0, -Math.PI / 2], sides: 4, round: false });
  for (const s of [-1, 1]) b.bar([-5.4, 20.6, 0], [-6.4, 20.6 + s * 0.8, 0], 0.26, C.kuning);
  return b.build();
}

/** Warehouse. */
export function warehouse(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const paint = ['#cfc6ad', '#8fa9a3', '#c9a05a'][seed % 3];
  b.box(24, 6, 12, paint, { at: [0, 3, 0] });
  for (let x = -11; x <= 11; x += 1.1) b.box(0.12, 6, 12.1, new THREE.Color(paint).multiplyScalar(0.86), { at: [x, 3, 0], vary: 0 });
  b.roof(25, 2.6, 13.4, seed % 2 ? C.seng : C.sengBiru, { at: [0, 6, 0] });
  for (const x of [-7, 0, 7]) b.box(4, 4, 0.2, '#58696a', { at: [x, 2, 6.05] });
  return b.build();
}

const CLOTHES = [[C.merah, '#2b3f57'], [C.kuning, '#3a3a3a'], [C.toska, '#efe2c4'], ['#f3ecd8', '#5b3b3c'], ['#8a4f9e', '#8a4f9e'], ['#e0862f', '#2c5f86']];

/** Someone cheering on the bank. */
export function person(kind: number): THREE.BufferGeometry {
  const b = new Builder(40 + kind);
  const [shirt, cloth] = CLOTHES[kind % CLOTHES.length];
  const skin = ['#a8714b', '#c08a5e', '#8f5d3e'][kind % 3];
  const veil = kind % 3 === 2 || kind === 4;
  b.tube(veil ? 0.2 : 0.17, veil ? 0.32 : 0.2, 0.86, cloth, { at: [0, 0.43, 0], sides: 6 });
  b.tube(0.17, 0.24, 0.62, shirt, { at: [0, 1.12, 0], sides: 6 });
  if (veil) {
    b.ball(0.21, shirt, { at: [0, 1.58, -0.02], size: [1, 1.15, 1], detail: 0 });
    b.tube(0.1, 0.29, 0.34, shirt, { at: [0, 1.36, 0], sides: 6 });
    b.ball(0.13, skin, { at: [0, 1.59, 0.1], detail: 0 });
  } else {
    b.ball(0.17, skin, { at: [0, 1.58, 0], detail: 0 });
    if (kind % 2) b.tube(0.16, 0.17, 0.13, '#1f1a1a', { at: [0, 1.72, 0], sides: 6 });
    else b.ball(0.18, '#2a1c18', { at: [0, 1.63, -0.03], size: [1, 0.8, 1], detail: 0 });
  }
  for (const s of [-1, 1]) {
    b.bar([s * 0.22, 1.35, 0], [s * 0.42, 1.92, 0.08], 0.1, shirt, { sway: (_x, y) => Math.max(0, y) * 0.8 });
    b.ball(0.075, skin, { at: [s * 0.44, 1.98, 0.09], detail: 0, sway: 0.6 });
  }
  if (kind % 3 === 0) {
    b.bar([0.44, 1.7, 0.1], [0.5, 2.7, 0.1], 0.04, C.kayu, { sway: 0.5 });
    b.box(0.62, 0.4, 0.03, kind % 2 ? C.hijau : C.kuning, { at: [0.8, 2.5, 0.1], sway: 0.8 });
  }
  return b.build();
}
