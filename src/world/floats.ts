import * as THREE from 'three';
import { random } from '../sim/math.ts';
import type { Obstacle } from '../sim/obstacles.ts';
import * as built from './buildings.ts';
import { Builder, PAINT as C } from './kit.ts';
import { hyacinth } from './plants.ts';
import { sampanHull } from './sampan.ts';

/**
 * Everything that swims in the river. The bow points to -z, and nothing is wider or longer than
 * the solid shape in src/sim/obstacles.ts, so that a boat touches exactly what it sees.
 */

/** Builds with the bow at +x and turns the result to -z. */
const ship = (seed: number, draw: (b: Builder) => void) => {
  const b = new Builder(seed);
  b.within([0, 0, 0], Math.PI / 2, () => draw(b));
  return b.build();
};

const SKIN = ['#a8714b', '#c08a5e', '#8f5d3e'];

export function sitting(b: Builder, at: [number, number, number], shirt: string, i: number) {
  b.box(0.42, 0.3, 0.4, '#33424a', { at: [at[0], at[1] + 0.15, at[2]] });
  b.tube(0.15, 0.2, 0.55, shirt, { at: [at[0], at[1] + 0.55, at[2]], sides: 6 });
  b.ball(0.15, SKIN[i % 3], { at: [at[0], at[1] + 0.98, at[2]], detail: 0 });
  b.ball(0.16, i % 2 ? shirt : '#231815', { at: [at[0] - 0.02, at[1] + 1.03, at[2]], size: [1, 0.8, 1], detail: 0 });
}

/** Kapal bandong: the houseboat that carries goods up and down the Kapuas, and a family with them. */
export function bandong(seed: number): THREE.BufferGeometry {
  const rnd = random(seed * 13 + 5);
  const [hull, wall, trim, roof] = [
    ['#2f6d8c', '#e9dcc0', C.hijau, C.seng],
    ['#7b4a30', '#4fa08f', C.gading, '#8a8f86'],
    ['#1f5c48', '#e7c25a', C.putih, '#8f4a3c'],
  ][seed % 3];
  return ship(seed, (b) => {
    b.add(built.hullShape(17.6, 4.3, 1.35), hull, { at: [0, 0, 0] });
    for (const z of [-2.08, 2.08]) b.box(12.4, 0.16, 0.14, trim, { at: [-2.4, 1.28, z] });
    b.box(12.8, 0.1, 4.1, C.kayu, { at: [-2.2, 1.4, 0] });
    // The long house on deck.
    b.box(11, 2.05, 3.5, wall, { at: [-2.6, 2.45, 0] });
    for (let i = 1; i < 5; i++) b.box(11.05, 0.04, 3.55, new THREE.Color(wall).multiplyScalar(0.74), { at: [-2.6, 1.42 + i * 0.41, 0], vary: 0 });
    for (let x = -7.4; x <= 2.2; x += 1.6) for (const z of [-1.77, 1.77]) {
      b.box(0.9, 0.9, 0.06, trim, { at: [x, 2.65, z] });
      b.box(0.7, 0.7, 0.09, '#33443f', { at: [x, 2.65, z], glow: rnd() < 0.7 ? 1 : 0 });
    }
    b.roof(12.2, 0.85, 4.5, roof, { at: [-2.6, 3.46, 0], hip: 0.05 });
    b.box(12.3, 0.1, 4.55, trim, { at: [-2.6, 3.44, 0] });
    // Open front deck with a roof, cargo and someone keeping watch.
    b.box(2.2, 0.1, 3.7, roof, { at: [3.9, 3.35, 0], turn: [0, 0, -0.1] });
    for (const z of [-1.6, 1.6]) b.box(0.12, 1.95, 0.12, trim, { at: [4.8, 2.35, z] });
    for (let i = 0; i < 7; i++) b.box(0.75, 0.36, 0.5, ['#d8c79c', '#cbb98a', '#c9a05a'][i % 3], { at: [3.4 + (i % 2) * 0.8, 1.62 + Math.floor(i / 4) * 0.36, -1 + (i % 4) * 0.62], turn: [0, rnd() * 0.4, 0] });
    sitting(b, [5.6, 1.45, 0.3], C.merah, 1);
    // Stern: water tank, washing, stove pipe.
    b.tube(0.42, 0.42, 0.9, '#2c6b8f', { at: [-8, 1.9, 0.9], sides: 10 });
    b.tube(0.07, 0.07, 1.3, '#3a3a3a', { at: [-6.6, 4.5, -1], sides: 6 });
    for (let i = 0; i < 4; i++) b.box(0.5, 0.55, 0.03, [C.merah, C.putih, C.kuning, '#6fa6c9'][i], { at: [-8.2 + i * 0.12, 2.9, -1.4 + i * 0.72], turn: [0, Math.PI / 2, 0] });
    b.box(0.05, 0.03, 3.2, C.kayuTua, { at: [-8, 3.2, 0] });
    b.tube(0.03, 0.05, 2.4, C.gading, { at: [7, 2.6, 0], sides: 5 });
    b.box(0.9, 0.55, 0.03, C.merah, { at: [6.5, 3.55, 0] });
    b.box(0.9, 0.28, 0.04, C.putih, { at: [6.5, 3.4, 0] });
  });
}

/** Motor air: a narrow water taxi with a canvas roof. */
export function klotok(seed: number): THREE.BufferGeometry {
  return ship(seed, (b) => {
    b.add(built.hullShape(9.3, 1.95, 0.62), seed % 2 ? '#e0862f' : '#2f9c94');
    b.box(6.4, 0.1, 1.8, C.gading, { at: [-1.2, 0.64, 0] });
    b.box(5.6, 0.1, 1.95, C.merah, { at: [-1.2, 2.25, 0] });
    b.box(5.7, 0.22, 0.05, C.kuning, { at: [-1.2, 2.12, 0.98] });
    b.box(5.7, 0.22, 0.05, C.kuning, { at: [-1.2, 2.12, -0.98] });
    for (const x of [-3.8, -1.2, 1.4]) for (const z of [-0.86, 0.86]) b.box(0.08, 1.6, 0.08, C.putih, { at: [x, 1.45, z] });
    const shirts = [C.kuning, '#8a4f9e', C.toska, '#e9e2d0'];
    for (let i = 0; i < 4; i++) sitting(b, [-3 + i * 1.15, 0.66, i % 2 ? 0.4 : -0.4], shirts[i], i);
    sitting(b, [2.4, 0.66, 0], '#26302c', 2);
    b.box(0.7, 0.5, 0.6, '#3c4347', { at: [-4, 0.95, 0] });
    b.tube(0.06, 0.06, 0.8, '#222', { at: [-4.1, 1.5, 0.2], sides: 6 });
  });
}

/** Keramba: floating fish cages with a watch hut. */
function keramba(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  for (let x = -3.4; x <= 3.5; x += 2.3) b.box(0.3, 0.12, 10.5, '#a5764a', { at: [x, 0.42, 0] });
  for (let z = -5.1; z <= 5.2; z += 2.55) b.box(7.1, 0.12, 0.34, '#8f6440', { at: [0, 0.44, z] });
  for (let z = -4.6; z <= 4.7; z += 1.84) for (const x of [-3.2, 3.2]) b.tube(0.3, 0.3, 1.1, '#2c6b9f', { at: [x, 0.1, z], turn: [Math.PI / 2, 0, 0], sides: 10 });
  for (let i = -1; i <= 1; i++) for (let k = 0; k < 4; k++) b.box(1.85, 0.04, 2.1, (i + k) % 2 ? '#2f4a3f' : '#27403a', { at: [i * 2.3, 0.16, -3.8 + k * 2.55] });
  b.box(2.2, 1.6, 2.4, '#b88f5e', { at: [1.2, 1.3, 3.7] });
  b.roof(2.9, 0.8, 3.2, C.seng, { at: [1.2, 2.1, 3.7] });
  b.box(0.7, 1.1, 0.06, C.kayuTua, { at: [1.2, 1.1, 2.47] });
  b.within([-1.1, 0.5, -1.4], 0, () => sitting(b, [0, 0, 0], C.kuning, 0));
  b.bar([-1.1, 1.2, -1.4], [-2.6, 2.6, -3], 0.04, C.kayu);
  return b.build();
}

/** Lanting: a house on a raft of logs. */
function lanting(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const wall = ['#7fb7c4', '#e7c25a', '#d9835f'][seed % 3];
  for (let x = -2.6; x <= 2.7; x += 0.65) b.tube(0.3, 0.32, 8, x % 1.3 ? '#6b4732' : '#5b3a2a', { at: [x, 0.05, 0], turn: [Math.PI / 2, 0, 0], sides: 8 });
  b.box(5.5, 0.12, 7.9, '#a5764a', { at: [0, 0.42, 0] });
  b.box(3.9, 2.1, 5.2, wall, { at: [0, 1.5, 0.5] });
  for (let i = 1; i < 5; i++) b.box(3.95, 0.04, 5.25, new THREE.Color(wall).multiplyScalar(0.74), { at: [0, 0.48 + i * 0.42, 0.5], vary: 0 });
  for (const x of [-1.98, 1.98]) for (const z of [-1, 1.9]) {
    b.box(0.06, 0.95, 1, C.putih, { at: [x, 1.65, z] });
    b.box(0.09, 0.75, 0.8, '#3a4a4a', { at: [x, 1.65, z], glow: 1 });
  }
  b.box(0.95, 1.6, 0.08, C.kayuTua, { at: [0, 1.3, -2.13] });
  b.within([0, 2.55, 0.5], Math.PI / 2, () => b.roof(6.6, 1.25, 5.2, C.sengPucat));
  for (const x of [-2.4, 2.4]) b.box(0.1, 1.9, 0.1, C.putih, { at: [x, 1.4, -3.6] });
  b.box(5.3, 0.08, 1.7, C.seng, { at: [0, 2.4, -3], turn: [-0.14, 0, 0] });
  for (let i = 0; i < 3; i++) b.tube(0.2, 0.15, 0.32, ['#c7362a', '#2c6b8f', C.kuning][i], { at: [-2.2, 0.64, -2.4 + i * 0.55], sides: 8 });
  for (let i = 0; i < 3; i++) b.ball(0.26, i % 2 ? C.daun : C.daunTerang, { at: [2.2, 0.85, -2.4 + i * 0.6], detail: 0 });
  sitting(b, [-0.9, 0.48, -3.2], '#8a4f9e', 1);
  return b.build();
}

function log(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  b.tube(0.42, 0.5, 5.1, '#6b4732', { at: [0, 0.1, 0], turn: [Math.PI / 2, 0, 0], sides: 9 });
  for (const z of [-2.57, 2.57]) b.tube(0.4, 0.4, 0.06, '#d2a46c', { at: [0, 0.1, z], turn: [Math.PI / 2, 0, 0], sides: 9 });
  b.bar([0.1, 0.4, 0.8], [0.55, 1.15, 1.3], 0.17, '#5b3a2a');
  b.bar([-0.1, 0.4, -1], [-0.45, 0.95, -1.5], 0.13, '#5b3a2a');
  b.ball(0.3, '#7da143', { at: [-0.1, 0.5, 0.2], size: [1.3, 0.4, 1.8] });
  return b.build();
}

const barge = (seed: number) =>
  ship(seed, (b) => {
    b.box(21.2, 1.8, 6.1, '#5d3a34', { at: [0, 0.5, 0] });
    b.box(21.3, 0.3, 6.3, C.kuning, { at: [0, 1.3, 0] });
    for (let x = -8; x <= 5; x += 1.15) for (let r = 0; r < 3; r++) b.tube(0.5, 0.5, 5.2 - r * 0.2, r % 2 ? '#a06a42' : '#8a5636', { at: [x + (r % 2) * 0.55, 1.95 + r * 0.86, 0], turn: [Math.PI / 2, 0, 0], sides: 8 });
    b.box(3, 2.4, 3.4, C.putih, { at: [8.4, 2.6, 0] });
    b.box(3.1, 0.7, 3.5, '#35545e', { at: [8.4, 3, 0], glow: 1 });
    b.box(3.6, 0.2, 4, C.merah, { at: [8.4, 3.9, 0] });
  });

/** Rakit: logs tied together, with a hut for the men who steer them down to the sawmill. */
function raft(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  for (let i = 0; i < 7; i++) {
    const x = -1.85 + i * 0.62;
    b.tube(0.29, 0.33, 18.2 - (i % 3) * 0.8, i % 2 ? '#8a5636' : '#75462c', { at: [x, 0.06, (i % 2) * 0.3], turn: [Math.PI / 2, 0, 0], sides: 8 });
    b.tube(0.28, 0.28, 0.05, '#d2a46c', { at: [x, 0.06, 9.1 - (i % 3) * 0.4 + (i % 2) * 0.3], turn: [Math.PI / 2, 0, 0], sides: 8 });
  }
  for (const z of [-7, -2.4, 2.4, 7]) b.box(4.3, 0.16, 0.24, C.kayuTua, { at: [0, 0.42, z] });
  b.box(2.6, 1.5, 3, '#b88f5e', { at: [0, 1.2, 3.4] });
  b.within([0, 1.9, 3.4], Math.PI / 2, () => b.roof(3.8, 1, 3.4, '#b89a5c'));
  b.box(0.8, 1.1, 0.06, C.kayuTua, { at: [0, 1, 1.88] });
  sitting(b, [0.7, 0.42, -0.4], C.merah, 1);
  sitting(b, [-0.9, 0.42, -4.2], C.kuning, 0);
  b.bar([-1.3, 0.6, 8], [1.6, 2.6, 6], 0.09, C.kayu);
  b.box(0.05, 1.4, 0.05, C.gading, { at: [0, 3.2, 3.4] });
  b.box(0.7, 0.42, 0.03, C.merah, { at: [0.38, 3.65, 3.4], sway: 0.2 });
  return b.build();
}

const MOORED = [['#1f7a56', '#f2b632'], ['#c7362a', '#f6e3b4'], ['#2c6b8f', '#f3ecd8'], ['#8a5a3a', '#d2a46c']] as const;

/** Small sampan at its pole. */
export const mooredSampan = (i: number) => sampanHull(MOORED[i][0], MOORED[i][1], 'polos', 9, 5.1);

export function floating(o: Obstacle): THREE.BufferGeometry {
  const seed = Math.round(o.seed * 99);
  switch (o.kind) {
    case 'eceng': return hyacinth(seed, o.round);
    case 'kayu': return log(seed);
    case 'feri': return built.ferry().rotateY(Math.PI / 2);
    case 'tongkang': return barge(seed);
    case 'kargo': return built.cargoShip().rotateY(Math.PI / 2).translate(0, -0.5, 0);
    case 'wisata': return built.tourBoat().rotateY(Math.PI / 2);
    case 'bandong': return bandong(seed);
    case 'klotok': return klotok(seed);
    case 'rakit': return raft(seed);
    case 'keramba': return keramba(seed);
    case 'lanting': return lanting(seed);
    default: throw new Error(`Nothing to draw for ${o.kind}`);
  }
}
