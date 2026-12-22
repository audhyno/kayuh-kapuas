import * as THREE from 'three';
import { lerp, random } from '../sim/math.ts';
import { locateObstacle, makeObstacles } from '../sim/obstacles.ts';
import { AFTER, BEFORE, LENGTH, PARIT, at, course, front, island, slice, zone } from '../sim/river.ts';
import * as built from './buildings.ts';
import type { Lamp } from './effects.ts';
import { floating, mooredSampan } from './floats.ts';
import { bank, beyond, edge, fits, ground, matrix, spot, UP, type Side } from './ground.ts';
import { Builder, PAINT as C, poster, shape } from './kit.ts';
import * as plants from './plants.ts';
import { SHOPS, Signs, TOWN, type Label } from './signs.ts';
import { kapuas } from './spots/kapuas.ts';
import { landak } from './spots/landak.ts';
import { parit } from './spots/parit.ts';
import * as town from './town.ts';
import { ABOVE } from './water.ts';

const CHUNK = 150;
const TOKO = 7;

/** Plants and people: far away a part of them is enough. */
const GREEN = /^(pohon|rimbun|kelapa|nipah|semak|pisang|buaya|orang)/;

/** Many copies of a few shapes, grouped along the river so that only the visible part is drawn. */
class Scatter {
  private readonly spots = new Map<string, Map<number, THREE.Matrix4[]>>();
  private readonly kinds = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; shadow: boolean; mirror: boolean }>();

  kind(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true, mirror = true) {
    this.kinds.set(name, { geometry, material, shadow, mirror });
  }

  put(name: string, s: number, matrix: THREE.Matrix4) {
    if (!this.kinds.has(name)) throw new Error(`Unknown shape ${name}`);
    const chunks = this.spots.get(name) ?? new Map<number, THREE.Matrix4[]>();
    this.spots.set(name, chunks);
    const key = Math.floor(s / CHUNK);
    chunks.set(key, [...(chunks.get(key) ?? []), matrix]);
  }

  addTo(scene: THREE.Object3D) {
    for (const [name, chunks] of this.spots) {
      const k = this.kinds.get(name)!;
      for (const list of chunks.values()) {
        const mesh = new THREE.InstancedMesh(k.geometry, k.material, list.length);
        mesh.name = name;
        if (GREEN.test(name)) {
          // In random order, so that a part of them still looks like the same forest.
          const rnd = random(list.length * 31 + 7);
          for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(rnd() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
          }
          mesh.userData.full = list.length;
        }
        list.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.computeBoundingSphere();
        mesh.castShadow = k.shadow;
        mesh.receiveShadow = true;
        if (!k.mirror) mesh.layers.set(ABOVE);
        scene.add(mesh);
      }
    }
  }
}

/** The island between the last bend and the canal. */
function islet(): THREE.BufferGeometry {
  const rows = [];
  const across: [number, number, string][] = [[0, -1.6, C.lumpur], [0.35, -0.3, C.lumpur], [1.5, 0.35, '#7a5a40'], [3.4, 0.85, '#6f7a3e']];
  for (let s = PARIT.from - 2; s < PARIT.to + 3; s += 2.5) {
    const i = island(s);
    const wide = i ? i.outer - i.inner : 0;
    if (!i || wide < 0.6) continue;
    const k = Math.min(1, wide / 7.4);
    const line = [...across.map(([out, y, paint]) => ({ d: i.inner + out * k, y: y * (y > 0 ? k : 1), paint })), { d: (i.inner + i.outer) / 2, y: 1 * k, paint: '#7d9a45' }, ...across.toReversed().map(([out, y, paint]) => ({ d: i.outer - out * k, y: y * (y > 0 ? k : 1), paint }))];
    rows.push(line.map((q) => {
      const p = at(s, -q.d);
      return { x: p.x, y: q.y, z: p.z, paint: q.paint };
    }));
  }
  return ground(rows, true, 77);
}

/** One builder for every stretch of river, so that only the visible part is drawn. */
export class Stretches {
  private readonly list = new Map<number, Builder>();

  at(s: number): Builder {
    const key = Math.floor(s / CHUNK);
    let b = this.list.get(key);
    if (!b) this.list.set(key, (b = new Builder(key + 50)));
    return b;
  }

  addTo(group: THREE.Object3D, material: THREE.Material, name: string) {
    for (const b of this.list.values()) {
      if (b.empty) continue;
      const m = new THREE.Mesh(b.build(), material);
      m.name = name;
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
  }
}

export interface Battery {
  /** Where on the river it stands. */
  s: number;
  mouths: THREE.Vector3[];
  /** Direction of the shots. */
  toward: THREE.Vector3;
}

export interface Scenery {
  group: THREE.Group;
  /** Log cannons at the start, along the way and at the finish. */
  cannons: { start: THREE.Vector3[]; finish: THREE.Vector3[]; way: Battery[] };
  /** Lights that glow at dusk. */
  lamps: Lamp[];
  /** Where fireflies live. */
  flies: THREE.Vector3[];
}

/** What is special about one river: its landmarks, its cannons and its kites. */
export interface Spots {
  /** Where cannons stand: river metre and side. Nothing else is planted there. */
  batteries: [number, Side][];
  /** Metre, side, distance inland, height. */
  kites: [number, Side, number, number][];
  draw: (k: Kit) => void;
}
const SPOTS: Record<typeof course.id, Spots> = { kapuas, landak, parit };

/** Tools for drawing along the river, shared by all landmarks. */
export type Kit = ReturnType<typeof tools>;
type Tools = {
  group: THREE.Group;
  detail: number;
  rnd: () => number;
  land: Stretches;
  cloth: Stretches;
  /** Lamps and lanterns that keep their own color at night. */
  bright: Stretches;
  signs: Signs;
  put: (name: string, s: number, side: Side, out: number, y?: number, turn?: number, size?: number) => void;
  place: (name: string, s: number, m: THREE.Matrix4) => void;
  crowd: (from: number, to: number, side: Side, out: number, y: number, gap: number) => void;
  light: (m: THREE.Matrix4, x: number, y: number, z: number, tint?: number) => void;
  street: (s: number, side: Side, out: number, y: number) => void;
  nextShop: () => Label;
  strip: (from: number, to: number, side: Side, a: [number, number], b: [number, number], paint: string | ((i: number) => string), step?: number, spotAt?: (s: number, out: number) => { x: number; z: number; h: number }) => void;
  quay: (from: number, to: number, side: Side, depth: number, paint: string, rail: string | null) => void;
  crossing: (s: number) => THREE.Matrix4;
  mesh: (geometry: THREE.BufferGeometry, place: THREE.Matrix4, name: string, material?: THREE.Material) => THREE.Mesh;
};
const tools = (t: Tools) => t;

/** Distance in front of the houses that the boardwalk takes, and its height. */
export const WALK = 1.9;
export const DECK = 1.46;

/** One set of paint for every river, so that a change of river does not have to prepare it again. */
let set: ReturnType<typeof mixed> | null = null;
const mixed = () => ({
  solid: poster(),
  leafy: poster({ sway: true, side: THREE.DoubleSide }),
  // Shapes that are drawn many times have their own paint: switching back and forth costs time.
  manySolid: poster(),
  manyLeafy: poster({ sway: true, side: THREE.DoubleSide }),
  lively: poster({ jump: true }),
  shining: poster({ sway: true, lit: true, side: THREE.DoubleSide }),
});
const paints = () => (set ??= mixed());

export function makeScenery(detail: number): Scenery {
  const here = SPOTS[course.id];
  const group = new THREE.Group();
  const lamps: Lamp[] = [];
  const flies: THREE.Vector3[] = [];
  const { solid, leafy, manySolid, manyLeafy, lively, shining } = paints();
  const rnd = random(2026);
  const scatter = new Scatter();
  const land = new Stretches();
  const cloth = new Stretches();
  const bright = new Stretches();
  const signs = new Signs();

  for (const [geometry, name] of [[bank(-1), 'tepi kiri'], [bank(1), 'tepi kanan'], ...(course.parit ? [[islet(), 'pulau'] as const] : [])] as const) {
    const m = new THREE.Mesh(geometry, solid);
    m.name = name;
    m.receiveShadow = true;
    m.frustumCulled = name === 'pulau';
    group.add(m);
  }

  for (let i = 0; i < 3; i++) scatter.kind(`kelapa${i}`, plants.coconut(11 + i, 7.5 + i * 2.1), manyLeafy);
  for (let i = 0; i < 2; i++) scatter.kind(`nipah${i}`, plants.nipah(21 + i), manyLeafy);
  scatter.kind('pohon0', plants.tree(31, 9, ['#4c8a41', '#6fa345']), manyLeafy);
  scatter.kind('pohon1', plants.tree(32, 11.5, ['#2f6d49', '#4a8a45']), manyLeafy);
  scatter.kind('pohon2', plants.tree(33, 7.5, ['#7fa53f', '#5e9440']), manyLeafy);
  scatter.kind('semak', plants.bush(41), manyLeafy, false, false);
  scatter.kind('pisang', plants.banana(42), manyLeafy, false);
  scatter.kind('rimbun0', plants.grove(43), manyLeafy, false);
  scatter.kind('rimbun1', plants.grove(44), manyLeafy, false);
  scatter.kind('jauh', plants.grove(45, 6), manyLeafy, false, false);
  for (let i = 0; i < 8; i++) scatter.kind(`rumah${i}`, built.house(i + 1), manySolid);
  const shopSigns: built.SignSpot[][] = [[], [], []];
  for (let i = 0; i < 3; i++) scatter.kind(`ruko${i}`, built.shops(i + 1, shopSigns[i]), manySolid);
  for (let i = 0; i < 6; i++) scatter.kind(`orang${i}`, built.person(i), lively, false);
  for (let i = 0; i < 3; i++) scatter.kind(`gudang${i}`, built.warehouse(i), manySolid);
  for (let i = 0; i < 4; i++) scatter.kind(`sampan${i}`, mooredSampan(i), manySolid);

  const tokoSigns: built.SignSpot[][] = Array.from({ length: TOKO }, () => []);
  if (course.id === 'parit') for (let i = 0; i < TOKO; i++) scatter.kind(`toko${i}`, town.shophouse(i + 1, tokoSigns[i]), manySolid);
  if (course.id === 'landak') for (let i = 0; i < 2; i++) scatter.kind(`buaya${i}`, plants.aloe(51 + i), manyLeafy, false, i === 0);

  const nearCannons = (s: number, side: Side, room = 11) => here.batteries.some(([from, on]) => on === side && Math.abs(from - s) < room);
  const put = (name: string, s: number, side: Side, out: number, y = 0, turn = 0, size = 1) => {
    if (out < 9 || fits(s, side, out)) scatter.put(name, s, spot(s, side, out, y, turn, size));
  };
  const crowd = (from: number, to: number, side: Side, out: number, y: number, gap: number) => {
    for (let s = from; s < to; s += gap * (0.6 + rnd() * 0.8) * (detail > 0 ? 1.15 : 1.7)) put(`orang${Math.floor(rnd() * 6)}`, s, side, out + (rnd() - 0.5) * 0.8, y, (rnd() - 0.5) * 0.9, 0.95 + rnd() * 0.18);
  };
  const light = (m: THREE.Matrix4, x: number, y: number, z: number, tint = 0) => void lamps.push({ at: new THREE.Vector3(x, y, z).applyMatrix4(m), tint });
  /** On the inside of a bend things stand closer together, so fewer of them fit. */
  const step = (s: number, side: Side, out: number, long: number) => long / Math.max(0.35, 1 - slice(s).k * side * (edge(s, side) + out));
  let shop = 0;
  const names = course.id === 'parit' ? TOWN : SHOPS;
  const nextShop = (): Label => names[shop++ % names.length];
  const street = (s: number, side: Side, out: number, y: number) => {
    const i = Math.floor(rnd() * 3);
    const m = spot(s, side, out, y);
    scatter.put(`ruko${i}`, s, m);
    for (const p of shopSigns[i]) signs.add(nextShop(), m, p.wide, [p.x, p.y, p.z]);
  };

  /** Strip of surface that follows the river between two lines, each given by its distance from the edge and its height. */
  const strip = (from: number, to: number, side: Side, a: [number, number], b: [number, number], paint: string | ((i: number) => string), step = 3, spotAt = (s: number, out: number) => at(s, side * beyond(s, side, out))) => {
    const n = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i < n; i++) {
      const s0 = from + ((to - from) * i) / n;
      const s1 = from + ((to - from) * (i + 1)) / n;
      const p = [spotAt(s0, a[0]), spotAt(s1, a[0]), spotAt(s1, b[0]), spotAt(s0, b[0])];
      const y = [a[1], a[1], b[1], b[1]];
      const pts = p.map((q, k) => [q.x, y[k], q.z] as [number, number, number]);
      // Faces up when it lies flat, and towards the water when it stands.
      const u = new THREE.Vector3(...pts[1]).sub(new THREE.Vector3(...pts[0]));
      const v = new THREE.Vector3(...pts[3]).sub(new THREE.Vector3(...pts[0]));
      const n3 = u.cross(v);
      const c = at(s0, 0);
      const out = Math.abs(n3.y) > 0.3 * n3.length() ? n3.y : n3.x * (c.x - pts[0][0]) + n3.z * (c.z - pts[0][2]);
      land.at(s0).add(shape(pts, out > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]), typeof paint === 'string' ? paint : paint(i), { vary: 0.04 });
    }
  };

  /** Gertak: the wooden walk on piles that runs along every riverside kampung. */
  const gertak = (from: number, to: number, side: Side, rail = false) => {
    strip(from, to, side, [0, DECK], [WALK, DECK], (i) => ['#a5764a', '#97693f', '#b08050'][i % 3], 1.5);
    strip(from, to, side, [0, DECK - 0.24], [0, DECK], C.kayu, 3);
    strip(from, to, side, [0.02, 0.3], [0.02, 0.52], '#6b4732', 3);
    for (let s = from + 0.3; s < to; s += 2.5) {
      const b = land.at(s);
      b.on(spot(s, side, 0), () => {
        b.box(0.2, 3.6, 0.2, C.kayuTua, { at: [0, -0.35, -0.12] });
        b.box(0.18, 3.4, 0.18, C.kayuTua, { at: [0, -0.35, -WALK + 0.15] });
        if (!rail) return;
        b.box(0.09, 0.95, 0.09, C.kuning, { at: [0, DECK + 0.48, -0.1] });
        b.box(2.6, 0.08, 0.07, C.hijau, { at: [1.25 * side, DECK + 0.92, -0.1] });
      });
    }
  };

  // Boardwalks wherever houses stand at the water.
  for (const side of [-1, 1] as const) {
    let from: number | null = null;
    for (let s = -BEFORE + 6; s < LENGTH + AFTER - 20; s += 2) {
      const walk = front(s, side) === 'gertak';
      if (walk && from === null) from = s;
      if (!walk && from !== null) {
        gertak(from, s - 2, side);
        from = null;
      }
    }
  }

  for (const side of [-1, 1] as const) {
    // First row: houses on stilts, nipah, palms.
    for (let s = -BEFORE + 14; s < LENGTH + AFTER - 40; ) {
      const z = zone(s, side);
      if (z === 'kampung' || z === 'kota') {
        // Whole houses only: none across the end of the boardwalk or under the bridge.
        if (front(s - 4, side) === 'gertak' && front(s + 4, side) === 'gertak' && !(course.bridge && Math.abs(s - course.bridge) < 11) && !course.gertak.some((g) => Math.abs(s - g) < 5.5) && !nearCannons(s, side)) {
          put(`rumah${Math.floor(rnd() * 8)}`, s, side, WALK + 5.4 + rnd() * 0.5, 0, (rnd() - 0.5) * 0.06, 0.96 + rnd() * 0.08);
          if (z === 'kampung' && rnd() < 0.7) put(`rumah${Math.floor(rnd() * 8)}`, s + 3, side, 19 + rnd() * 4, 0.6, (rnd() - 0.5) * 0.7);
          if (rnd() < 0.4) put(rnd() < 0.5 ? 'pisang' : 'semak', s + 5.2, side, 13 + rnd() * 3, 0.8, rnd() * 6);
          // Neighbours come out to watch.
          if (rnd() < 0.42) crowd(s - 2.5, s + 2.5, side, 0.95, DECK, 1.25);
        }
        s += step(s, side, 7, 9.5 + rnd() * 3.4);
      } else if (z === 'ruko') {
        const next = step(s, side, 7, 4.72);
        if (zone(s + next, side) === 'ruko' && zone(s - 2.4, side) === 'ruko' && !course.gertak.some((g) => Math.abs(s - g) < 4.2)) {
          const i = Math.floor(rnd() * TOKO);
          const m = spot(s, side, 7.1, 1.4);
          scatter.put(`toko${i}`, s, m);
          for (const p of tokoSigns[i]) signs.add(nextShop(), m, p.wide, [p.x, p.y, p.z]);
        }
        s += next;
      } else if (z === 'hutan' || z === 'muara') {
        if (!nearCannons(s, side)) {
          put(`nipah${Math.floor(rnd() * 2)}`, s, side, 2.4 + rnd() * 1.4, 0.2, rnd() * 6, 0.85 + rnd() * 0.4);
          if (rnd() < 0.3) flies.push(new THREE.Vector3(0, 1.4 + rnd() * 3.4, 0).applyMatrix4(spot(s, side, rnd() * 4)));
          if (rnd() < 0.5) put(`nipah${Math.floor(rnd() * 2)}`, s + 1.4, side, 5.4 + rnd() * 2, 0.6, rnd() * 6, 0.9 + rnd() * 0.4);
        }
        s += 3 + rnd() * 2.2;
      } else s += 10;
    }
    // Palms and trees behind, thicker where nobody lives.
    for (let s = -BEFORE + 10; s < LENGTH + AFTER - 30; s += 4.4 + rnd() * 4) {
      const z = zone(s, side);
      if (z === 'taman' || z === 'tugu' || (z === 'keraton' && course.id === 'landak' && s > LENGTH - 90 && rnd() < 0.5) || nearCannons(s, side, 8)) continue;
      const wild = z === 'hutan' || z === 'muara';
      const out = z === 'keraton' ? 44 + rnd() * 8 : z === 'dermaga' ? 52 + rnd() * 8 : z === 'kota' || z === 'feri' || z === 'kebun' ? 36 + rnd() * 8 : z === 'ruko' ? 17 + rnd() * 8 : wild ? 7 + rnd() * 13 : 14 + rnd() * 15;
      if (rnd() < (wild ? 0.62 : 0.5)) put(`kelapa${Math.floor(rnd() * 3)}`, s, side, out, 1, rnd() * 6, 0.9 + rnd() * 0.35);
      else put(`pohon${Math.floor(rnd() * 3)}`, s, side, out + 3, 1, rnd() * 6, 0.85 + rnd() * 0.4);
      if (wild && detail > 0) put('semak', s + 2, side, 5 + rnd() * 5, 0.8, rnd() * 6, 0.9 + rnd() * 0.6);
    }
    // Two closing rows of woods.
    for (let s = -BEFORE; s < LENGTH + AFTER - 20; s += 15) {
      const z = zone(s, side);
      const near = z === 'keraton' || z === 'dermaga' || z === 'tugu' ? 56 : z === 'kota' || z === 'taman' || z === 'feri' || z === 'kebun' ? 50 : 34;
      put(`rimbun${Math.floor(rnd() * 2)}`, s, side, near + rnd() * 5, 0.4, (rnd() - 0.5) * 0.5, 0.95 + rnd() * 0.35);
      if (detail > 0) put('jauh', s + 8, side, near + 17 + rnd() * 5, 1, (rnd() - 0.5) * 0.5, 1.35 + rnd() * 0.5);
    }
  }

  const mesh = (geometry: THREE.BufferGeometry, place: THREE.Matrix4, name: string, material: THREE.Material = solid) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.applyMatrix4(place);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  const crossing = (s: number) => {
    const c = at(s, 0);
    return matrix(c.x, 0, c.z, -c.h);
  };
  /** Quay that follows the bank, with a paved square behind it. */
  const quay = (from: number, to: number, side: Side, depth: number, paint: string, rail: string | null) => {
    const top = 1.4;
    strip(from, to, side, [0, -1.6], [0, top + 0.2], paint);
    strip(from, to, side, [0, top + 0.2], [0.6, top + 0.2], C.putih);
    strip(from, to, side, [0.6, top], [6, top], paint);
    strip(from, to, side, [6, top], [depth, top], paint, 6);
    for (const [s, way] of [[from, -1], [to, 1]] as const) {
      // Closed ends.
      const p = [at(s, side * beyond(s, side, 0)), at(s, side * beyond(s, side, depth))];
      const pts: [number, number, number][] = [[p[0].x, -1.6, p[0].z], [p[1].x, -1.6, p[1].z], [p[1].x, top, p[1].z], [p[0].x, top + 0.2, p[0].z]];
      land.at(s).add(shape(pts, way * side > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]), paint, { vary: 0 });
    }
    const n = Math.round((to - from) / 3.2);
    for (let i = 0; i <= n; i++) {
      const s = from + ((to - from) * i) / n;
      const m = spot(s, side, 0);
      const b = land.at(s);
      b.on(m, () => {
        b.box(0.34, 3.3, 0.34, C.kayuTua, { at: [0, -0.35, -0.08] });
        if (!rail) return;
        b.box(0.2, 1.1, 0.2, C.kuning, { at: [0, top + 0.72, -0.3] });
      });
      if (!rail || i === n) continue;
      const q = [spot(s, side, 0.3), spot(s + (to - from) / n, side, 0.3)].map((w) => new THREE.Vector3().setFromMatrixPosition(w));
      for (const y of [top + 0.55, top + 1.05]) b.bar([q[0].x, y, q[0].z], [q[1].x, y, q[1].z], 0.09, rail);
      // The gill weave runs along the whole waterfront.
      const w = [spot(s, side, -0.03), spot(s + (to - from) / n, side, -0.03)].map((x) => new THREE.Vector3().setFromMatrixPosition(x).setY(0.42));
      if (side > 0) w.reverse();
      signs.band(w[0], w[1], 0.92, i * 3, i * 3 + 3);
      if (i % 4 === 2) {
        b.on(m, () => built.lamp(b, [0, top, -1.2]));
        light(m, 0, top + 4.35, -1.2);
      }
    }
  };

  const PAINTS = [C.hijau, C.merah, C.biru, '#d9762c', C.kuning, '#8a4f9e'];
  const battery = (from: number, side: Side, count: number): THREE.Vector3[] => {
    const long = count * 2.1 + 5;
    const mouths: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const s = from + (i - (count - 1) / 2) * 2.1;
      const m = spot(s, side, 3.7);
      const b = land.at(from);
      b.on(m, () => b.within([0, DECK, 0], 0, () => built.cannon(b, PAINTS[i % 6])));
      mouths.push(new THREE.Vector3(0, DECK + built.CANNON_MOUTH[1], built.CANNON_MOUTH[2]).applyMatrix4(m));
    }
    const [a, z] = [from - long / 2, from + long / 2];
    strip(a, z, side, [0, DECK], [8.6, DECK], (i) => ['#a5764a', '#97693f'][i % 2], 1.6);
    strip(a, z, side, [0, DECK - 0.26], [0, DECK], C.kayu);
    for (let s = a + 0.2; s < z; s += 2.4) {
      const b = land.at(s);
      b.on(spot(s, side, 0), () => {
        for (const o of [-0.12, -4, -8.2]) b.box(0.2, 3.6, 0.2, C.kayuTua, { at: [0, -0.35, o] });
      });
    }
    const b = cloth.at(from);
    for (const s of [a + 0.5, z - 0.5]) b.on(spot(s, side, 1, DECK), () => built.flag(b, [0, 0, 0], C.kuning, 5));
    crowd(a + 1, z, side, 7.6, DECK, 1.2);
    return mouths;
  };
  const cannons: Scenery['cannons'] = { start: [], finish: [], way: [] };
  // The first battery fires at the start, the next two at the finish, the others along the way.
  here.batteries.forEach(([s, side], i) => {
    const mouths = battery(s, side, i < 3 ? 6 : 5);
    const h = slice(s).h;
    if (!i) cannons.start.push(...mouths);
    else if (i < 3) cannons.finish.push(...mouths);
    else cannons.way.push({ s, mouths, toward: new THREE.Vector3(-side * Math.cos(h), 0, -side * Math.sin(h)) });
  });

  const kit = tools({ group, detail, rnd, land, cloth, bright, signs, put, place: (name, s, m) => scatter.put(name, s, m), crowd, light, street, nextShop, strip, quay, crossing, mesh });
  here.draw(kit);

  gate(group, 0, solid, leafy, shining, null);
  gate(group, LENGTH, solid, leafy, shining, course.id);

  // Everything that is moored for good. Its place comes from the solid shapes of the race.
  for (const o of makeObstacles()) {
    if (!o.aside) continue;
    const p = locateObstacle(o, 0);
    const m = matrix(p.x, 0, p.z, -p.h);
    if (o.kind === 'tambat') {
      scatter.put(`sampan${Math.floor(o.seed * 4)}`, o.s, m);
      const b = land.at(o.s);
      b.on(m, () => b.tube(0.05, 0.06, 3.2, C.kayuTua, { at: [0, 0.7, -2.3], sides: 5 }));
      light(spot(o.s, Math.sign(o.d) as Side, 2.2), 0, 3.7, 0);
      continue;
    }
    mesh(floating(o), m, o.kind);
    if (o.kind === 'wisata') light(m, 0, 5.6, 0);
  }

  // Kites over the kampung, a sport that people here take seriously.
  for (const [i, [s, side, out, y]] of here.kites.entries()) {
    const b = cloth.at(s);
    const paint = [C.merah, C.kuning, '#2f9c94', '#8a4f9e', '#e07a1f'];
    b.on(spot(s, side, out, y, 0.5 - i * 0.3), () => {
      const g = shape([[0, 1.5, 0], [-1.05, 0.2, 0.12], [0, -1.5, 0], [1.05, 0.2, 0.12], [0, 0.2, -0.06]], [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]);
      b.add(g, paint[i % 5], { sway: 2.6, vary: 0 });
      b.add(shape([[-0.5, -0.4, 0.03], [0, -1.35, 0.03], [0.5, -0.4, 0.03]], [[0, 1, 2]]), C.putih, { sway: 2.6, vary: 0 });
      for (let k = 0; k < 6; k++) b.box(0.14 + (k % 2) * 0.14, 0.42, 0.02, paint[(i + 1 + (k % 2)) % 5], { at: [Math.sin(k) * 0.15, -1.8 - k * 0.5, 0], sway: 2.6 + k * 0.3 });
    });
  }

  scatter.addTo(group);
  land.addTo(group, solid, 'tepian');
  cloth.addTo(group, leafy, 'kain');
  bright.addTo(group, shining, 'lampion');
  signs.addTo(group);
  // Nothing in here moves on its own.
  group.traverse((o) => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  group.updateMatrixWorld(true);
  return { group, cannons, lamps, flies };
}

/** Pennants across the river. At the finish they carry the emblem of the river: on the equator a large 0°. */
function gate(group: THREE.Group, s: number, solid: THREE.Material, leafy: THREE.Material, shining: THREE.Material, sign: typeof course.id | null) {
  const glow = new Builder(5);
  const c = at(s, 0);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), new THREE.Quaternion().setFromAxisAngle(UP, -c.h), new THREE.Vector3(1, 1, 1));
  const w = slice(s);
  // The poles stand on the banks.
  const l = -w.left - 1.9;
  const r = w.right + 1.9;
  const high = 11.5;
  const poles = new Builder(3);
  const cloth = new Builder(4);
  const colors = [C.kuning, C.hijau, C.merah, C.putih];
  for (const x of [l, r]) {
    poles.box(2.6, 1.6, 2.6, C.kayu, { at: [x, 0.3, 0] });
    poles.tube(0.2, 0.3, high + 1.4, C.gading, { at: [x, high / 2 + 0.4, 0], sides: 10 });
    for (let y = 1.4; y < high; y += 2.2) poles.tube(0.31, 0.31, 0.8, y % 4 > 2 ? C.hijau : C.kuning, { at: [x, y, 0], sides: 10 });
    poles.ball(0.42, C.kuning, { at: [x, high + 1.4, 0], glow: 0.6 });
    built.flag(cloth, [x, high - 0.4, 0], C.merah, 4);
  }
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.62, 0, 0, 0, -1.35, 0, 0.62, 0, 0], 3));
  tri.computeVertexNormals();
  for (const [drop, z] of [[2.6, 0], [4.2, 1.1]] as const) {
    if (sign && z) continue;
    const y = (x: number) => high - drop * (1 - ((x - (l + r) / 2) / ((r - l) / 2)) ** 2) - z * 0.5;
    const count = Math.round((r - l) / 1.7);
    for (let i = 0; i < count; i++) {
      const x = lerp(l, r, (i + 0.5) / count);
      const nx = lerp(l, r, (i + 1.5) / count);
      cloth.bar([lerp(l, r, i / count), y(lerp(l, r, i / count)), z], [lerp(l, r, (i + 1) / count), y(lerp(l, r, (i + 1) / count)), z], 0.05, C.gading);
      cloth.add(tri, colors[i % 4], { at: [x, y(x), z], turn: [0, 0, Math.atan2(y(nx) - y(x), nx - x)], sway: (_x, yy) => -yy * 0.32 });
    }
  }
  if (sign === 'landak') town.hats(cloth, poles, l, r, high);
  if (sign === 'parit') town.lanternRow(glow, poles, l, r, high);
  if (sign === 'kapuas') {
    // 0 degrees, dark against the setting sun and set with bulbs.
    const ink = '#12352e';
    const loop = (x: number, y: number, rx: number, ry: number, tube: number, bulbs: number) => {
      const ring = new THREE.TorusGeometry(1, tube / rx, 10, 48);
      poles.add(ring, ink, { at: [x, y, 0], size: [rx, ry, 1.6], round: true, vary: 0 });
      for (let i = 0; i < bulbs; i++) {
        const a = (i / bulbs) * Math.PI * 2;
        for (const z of [-0.62, 0.62]) poles.ball(0.12, '#ffd66e', { at: [x + Math.cos(a) * rx, y + Math.sin(a) * ry, z * Math.min(1, tube * 1.5)], glow: 1, detail: 1 });
      }
    };
    loop(-0.7, 8.2, 1.75, 2.45, 0.56, 22);
    loop(2.35, 10.2, 0.62, 0.62, 0.26, 8);
    for (const [x, y] of [[-0.7, 10.6], [2.35, 10.8]]) poles.bar([x, y, 0], [x, high, 0], 0.07, ink);
    poles.bar([l, high, 0], [r, high, 0], 0.06, C.gading);
  }
  for (const [b, material] of [[poles, solid], [cloth, leafy], [glow, shining]] as const) {
    if (b.empty) continue;
    const mesh = new THREE.Mesh(b.build(), material);
    mesh.applyMatrix4(m);
    mesh.castShadow = true;
    mesh.name = 'gapura';
    group.add(mesh);
  }
}
