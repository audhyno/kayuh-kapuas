import * as THREE from 'three';
import { lerp, random } from '../sim/math.ts';
import { AFTER, BEFORE, LENGTH, at, slice } from '../sim/river.ts';
import * as built from './buildings.ts';
import { Builder, PAINT as C, poster } from './kit.ts';
import { ABOVE } from './water.ts';
import * as plants from './plants.ts';

type Side = -1 | 1;
const CHUNK = 150;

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

const edge = (s: number, side: Side) => {
  const c = slice(s);
  return side < 0 ? c.left : c.right;
};

/** Spot on the bank: `out` metres inland from the water line. +z looks at the river. */
export function spot(s: number, side: Side, out: number, y = 0, turn = 0, size = 1): THREE.Matrix4 {
  const p = at(s, side * (edge(s, side) + out));
  const face = Math.atan2(-side * Math.cos(p.h), -side * Math.sin(p.h));
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x, y, p.z), new THREE.Quaternion().setFromAxisAngle(UP, face + turn), new THREE.Vector3(size, size, size));
}
const UP = new THREE.Vector3(0, 1, 0);

const PROFILE: [number, number, string][] = [
  [-7, -2.4, C.lumpur], [-1.2, -0.35, C.lumpur], [0.6, 0.18, '#7a5a40'], [2.4, 0.72, '#6f7a3e'], [6, 1.02, '#7d9a45'], [18, 1.2, '#6d9142'], [40, 1.4, '#5f863f'], [78, 1.6, '#507a3c'],
];

function bank(side: Side): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const rnd = random(side + 9);
  const c = new THREE.Color();
  const wide = PROFILE.length;
  let row = 0;
  for (let s = -BEFORE + 2; s < LENGTH + AFTER - 6; s += 5, row++) {
    PROFILE.forEach(([out, y, paint], j) => {
      const rough = j > 1 ? (rnd() - 0.5) * 0.3 : 0;
      const p = at(s, side * (edge(s, side) + out + (j > 0 && j < 5 ? Math.sin(s * 0.23 + j) * 0.7 : 0)));
      position.push(p.x, y + rough, p.z);
      c.set(paint).multiplyScalar(0.94 + rnd() * 0.12);
      color.push(c.r, c.g, c.b);
      if (row && j) {
        const b = row * wide + j;
        const a = b - wide;
        if (side > 0) index.push(a - 1, a, b, a - 1, b, b - 1);
        else index.push(a - 1, b, a, a - 1, b - 1, b);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3), 1));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3), 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export interface Scenery {
  group: THREE.Group;
  /** Mouths of the cannons at the start and at the finish. */
  cannons: { start: THREE.Vector3[]; finish: THREE.Vector3[] };
  /** Lights that glow at dusk. */
  lamps: THREE.Vector3[];
}

export function makeScenery(detail: number): Scenery {
  const group = new THREE.Group();
  const lamps: THREE.Vector3[] = [];
  const solid = poster();
  const leafy = poster({ sway: true, side: THREE.DoubleSide });
  const lively = poster({ jump: true });
  const rnd = random(2026);
  const scatter = new Scatter();

  for (const side of [-1, 1] as const) {
    const mesh = new THREE.Mesh(bank(side), solid);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  for (let i = 0; i < 3; i++) scatter.kind(`kelapa${i}`, plants.coconut(11 + i, 7.5 + i * 2.1), leafy);
  for (let i = 0; i < 2; i++) scatter.kind(`nipah${i}`, plants.nipah(21 + i), leafy);
  scatter.kind('pohon0', plants.tree(31, 9, ['#4c8a41', '#6fa345']), leafy);
  scatter.kind('pohon1', plants.tree(32, 11.5, ['#2f6d49', '#4a8a45']), leafy);
  scatter.kind('pohon2', plants.tree(33, 7.5, ['#7fa53f', '#5e9440']), leafy);
  scatter.kind('semak', plants.bush(41), leafy, false, false);
  scatter.kind('pisang', plants.banana(42), leafy, false);
  scatter.kind('rimbun0', plants.grove(43), leafy, false);
  scatter.kind('rimbun1', plants.grove(44), leafy, false);
  scatter.kind('jauh', plants.grove(45, 6), leafy, false, false);
  for (let i = 0; i < 8; i++) scatter.kind(`rumah${i}`, built.house(i + 1), solid);
  for (let i = 0; i < 3; i++) scatter.kind(`ruko${i}`, built.shops(i + 1), solid);
  for (let i = 0; i < 6; i++) scatter.kind(`orang${i}`, built.person(i), lively, false);
  for (let i = 0; i < 3; i++) scatter.kind(`gudang${i}`, built.warehouse(i), solid);

  const put = (name: string, s: number, side: Side, out: number, y = 0, turn = 0, size = 1) => scatter.put(name, s, spot(s, side, out, y, turn, size));
  const crowd = (from: number, to: number, side: Side, out: number, y: number, gap: number) => {
    for (let s = from; s < to; s += gap * (0.6 + rnd() * 0.8) * (detail > 0 ? 1.15 : 1.7)) put(`orang${Math.floor(rnd() * 6)}`, s, side, out + (rnd() - 0.5) * 1.1, y, (rnd() - 0.5) * 0.9, 0.95 + rnd() * 0.18);
  };

  /** What stands along the water, from the start to well past the finish. */
  const zone = (s: number, side: Side): 'hutan' | 'kampung' | 'kota' | 'taman' | 'dermaga' | 'keraton' | 'muara' | 'tugu' => {
    if (side > 0) {
      if (s < 70) return 'hutan';
      if (s < 338) return 'kampung';
      if (s < 408) return 'keraton';
      if (s < 434) return 'kampung';
      if (s < 494) return 'keraton';
      if (s < 545) return 'kampung';
      if (s < 660) return 'muara';
      if (s < 850) return 'kampung';
      if (s < 1130) return s % 170 < 95 ? 'kampung' : 'hutan';
      return s < 1235 ? 'tugu' : 'hutan';
    }
    if (s < 60) return 'hutan';
    if (s < 400) return 'kampung';
    if (s < 610) return 'taman';
    if (s < 775) return 'kota';
    if (s < 985) return 'dermaga';
    return s % 150 < 70 ? 'kampung' : 'hutan';
  };

  for (const side of [-1, 1] as const) {
    // First row: houses on stilts, nipah, palms.
    for (let s = -BEFORE + 14; s < LENGTH + AFTER - 40; ) {
      const z = zone(s, side);
      if (z === 'kampung') {
        put(`rumah${Math.floor(rnd() * 8)}`, s, side, 0.6 + rnd() * 2.4, 0, (rnd() - 0.5) * 0.22, 0.95 + rnd() * 0.2);
        if (rnd() < 0.7) put(`rumah${Math.floor(rnd() * 8)}`, s + 3, side, 12 + rnd() * 4, 0.6, (rnd() - 0.5) * 0.7);
        if (rnd() < 0.4) put(rnd() < 0.5 ? 'pisang' : 'semak', s + 5.2, side, 5 + rnd() * 3, 0.8, rnd() * 6);
        s += 9.5 + rnd() * 3.4;
      } else if (z === 'hutan' || z === 'muara') {
        put(`nipah${Math.floor(rnd() * 2)}`, s, side, -0.4 + rnd() * 1.6, 0, rnd() * 6, 0.85 + rnd() * 0.45);
        if (rnd() < 0.5) put(`nipah${Math.floor(rnd() * 2)}`, s + 1.4, side, 3 + rnd() * 2, 0.5, rnd() * 6, 0.9 + rnd() * 0.4);
        s += 3 + rnd() * 2.2;
      } else s += 10;
    }
    // Palms and trees behind, thicker where nobody lives.
    for (let s = -BEFORE + 10; s < LENGTH + AFTER - 30; s += 4.4 + rnd() * 4) {
      const z = zone(s, side);
      if (z === 'taman' || z === 'tugu') continue;
      const wild = z === 'hutan' || z === 'muara';
      const out = z === 'keraton' ? 40 + rnd() * 8 : z === 'dermaga' ? 52 + rnd() * 8 : z === 'kota' ? 34 + rnd() * 8 : wild ? 5 + rnd() * 13 : 9 + rnd() * 15;
      if (rnd() < (wild ? 0.62 : 0.5)) put(`kelapa${Math.floor(rnd() * 3)}`, s, side, out, 1, rnd() * 6, 0.9 + rnd() * 0.35);
      else put(`pohon${Math.floor(rnd() * 3)}`, s, side, out + 3, 1, rnd() * 6, 0.85 + rnd() * 0.4);
      if (wild && detail > 0) put('semak', s + 2, side, 3 + rnd() * 5, 0.8, rnd() * 6, 0.9 + rnd() * 0.6);
    }
    // Two closing rows of woods.
    for (let s = -BEFORE; s < LENGTH + AFTER - 20; s += 15) {
      const z = zone(s, side);
      const near = z === 'keraton' || z === 'dermaga' || z === 'tugu' ? 54 : z === 'kota' || z === 'taman' ? 48 : 30;
      put(`rimbun${Math.floor(rnd() * 2)}`, s, side, near + rnd() * 5, 0.4, (rnd() - 0.5) * 0.5, 0.95 + rnd() * 0.35);
      if (detail > 0) put('jauh', s + 8, side, near + 17 + rnd() * 5, 1, (rnd() - 0.5) * 0.5, 1.35 + rnd() * 0.5);
    }
  }

  // Landmarks. Each one is a single mesh.
  const mesh = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, material: THREE.Material = solid) => {
    const m = new THREE.Mesh(geometry, material);
    m.applyMatrix4(matrix);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const local = (make: (b: Builder) => void, seed = 3) => {
    const b = new Builder(seed);
    make(b);
    return b.build();
  };
  const light = (matrix: THREE.Matrix4, x: number, y: number, z: number) => lamps.push(new THREE.Vector3(x, y, z).applyMatrix4(matrix));

  const crossing = (s: number) => {
    const c = at(s, 0);
    return new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), new THREE.Quaternion().setFromAxisAngle(UP, -c.h), new THREE.Vector3(1, 1, 1));
  };
  const span = crossing(150);
  mesh(built.bridge(), span);
  for (const x of [-50, -25, 0, 25, 50]) for (const z of [-3.7, 3.7]) light(span, x, 14.9, z);

  /** Straight quay in front of a place, with a paved square behind it. */
  const quay = (s: number, side: Side, length: number, depth: number, paint: string, rail: string | null) => {
    const m = spot(s, side, 0);
    mesh(
      local((b) => {
        b.box(length, 4, depth, paint, { at: [0, -0.6, 1.5 - depth / 2] });
        b.box(length + 0.3, 0.3, 0.7, C.putih, { at: [0, 1.45, 1.4] });
        for (let x = -length / 2; x <= length / 2; x += 3.2) b.box(0.4, 3.4, 0.4, C.kayuTua, { at: [x, -0.6, 1.8] });
        if (!rail) return;
        for (let x = -length / 2; x <= length / 2; x += 2.1) {
          b.box(0.22, 1.1, 0.22, C.kuning, { at: [x, 2.1, 1.2] });
          b.box(1.9, 0.62, 0.07, rail, { at: [x + 1.05, 2, 1.2] });
        }
        for (let x = -length / 2 + 3; x < length / 2; x += 11) built.lamp(b, [x, 1.5, 0.2]);
      }, s),
      m,
    );
    if (rail) for (let x = -length / 2 + 3; x < length / 2; x += 11) light(m, x, 5.85, 0.2);
    return m;
  };

  quay(372, 1, 50, 46, '#b9ad8d', C.gading);
  mesh(built.palace(), spot(372, 1, 18, 1.4));
  crowd(350, 394, 1, 0.6, 1.4, 1.5);
  quay(462, 1, 52, 50, '#b9ad8d', '#e2a35c');
  mesh(built.mosque(), spot(462, 1, 24, 1.4));
  crowd(440, 486, 1, 0.6, 1.4, 1.7);

  // Alun-alun Kapuas: lawn, trees, stalls and a tour boat.
  quay(505, -1, 190, 40, '#c4b797', C.hijau);
  for (let s = 416; s < 596; s += 9 + rnd() * 5) {
    put(rnd() < 0.4 ? 'kelapa1' : `pohon${Math.floor(rnd() * 3)}`, s, -1, 9 + rnd() * 12, 1.4, rnd() * 6, 0.8 + rnd() * 0.3);
    if (rnd() < 0.5) put('semak', s + 3, -1, 6 + rnd() * 3, 1.4, rnd() * 6, 0.7);
  }
  for (let s = 412; s < 600; s += 27) put(`ruko${Math.floor(rnd() * 3)}`, s, -1, 34, 1.3);
  mesh(
    local((b) => {
      for (let x = -80; x < 80; x += 8.5) built.stall(b, [x, 1.4, -5 - (x % 3)], [C.merah, C.kuning, C.hijau, C.biru, '#e0862f'][Math.abs(Math.round(x)) % 5]);
      for (let x = -84; x < 84; x += 14) built.flag(b, [x, 1.4, -1.4], [C.kuning, C.hijau, C.merah][Math.abs(Math.round(x / 14)) % 3], 5.6);
    }),
    spot(505, -1, 0),
    leafy,
  );
  crowd(418, 594, -1, 0.7, 1.4, 1.15);
  mesh(built.tourBoat(), spot(548, -1, -3.6));
  light(spot(548, -1, -3.6), 0, 5.6, 1.8);

  // Ferry landings and the town around them.
  for (let s = 622; s < 775; s += 27) put(`ruko${Math.floor(rnd() * 3)}`, s, -1, 17 + rnd() * 2, 1.2);
  for (const side of [-1, 1] as const) {
    const m = quay(700, side, 26, 22, '#aaa08a', null);
    mesh(
      local((b) => {
        b.box(8, 0.3, 9, '#8c877b', { at: [0, 1.15, 3.6], turn: [0.16, 0, 0] });
        for (const x of [-9, 9]) for (const z of [-6, -1]) b.box(0.35, 4, 0.35, C.putih, { at: [x, 3.4, z] });
        b.roof(22, 2, 8, '#d9762c', { at: [0, 5.3, -3.6], hip: 0.12 });
        for (const x of [-6.4, 6.4]) b.tube(0.3, 0.3, 5, C.kayuTua, { at: [x, 1.4, 4.6], sides: 8 });
      }, 5),
      m,
    );
    light(m, 0, 5, 0.2);
    crowd(690, 711, side, 0.8, 1.4, 2);
  }
  for (let s = 618; s < 690; s += 11) put(`rumah${Math.floor(rnd() * 8)}`, s, -1, 1.4, 0, (rnd() - 0.5) * 0.2);
  for (let s = 716; s < 778; s += 11) put(`rumah${Math.floor(rnd() * 8)}`, s, -1, 1.4, 0, (rnd() - 0.5) * 0.2);

  // Dwikora harbour.
  const port = quay(882, -1, 196, 52, '#a69c86', null);
  mesh(
    local((b) => {
      built.crane(b, [-46, 1.4, -5], C.kuning);
      built.crane(b, [22, 1.4, -5], '#d9572f');
      const paint = [C.merah, '#2c6b8f', '#e0862f', '#2f8a5f', '#d8d2bd', '#8a3f5a', C.kuning];
      const r = random(77);
      for (let x = -88; x < 92; x += 6.6) for (const z of [-15, -18, -21]) {
        const n = Math.floor(r() * 4);
        for (let i = 0; i < n; i++) built.crate(b, [x, 2.7 + i * 2.5, z], paint[Math.floor(r() * paint.length)]);
      }
      for (let x = -92; x < 96; x += 8) b.tube(0.28, 0.34, 0.8, '#3a3a3a', { at: [x, 1.8, 0.7], sides: 8 });
      for (let x = -80; x < 90; x += 34) {
        b.tube(0.12, 0.2, 13, C.beton, { at: [x, 7.9, -8], sides: 6 });
        b.box(2.2, 0.35, 0.5, '#fff0c9', { at: [x, 14.4, -7.8], glow: 1 });
      }
    }),
    port,
  );
  for (let x = -80; x < 90; x += 34) light(port, x, 14.4, -7.6);
  for (const [i, s] of [805, 838, 872, 906, 940, 965].entries()) put(`gudang${i % 3}`, s, -1, 34, 1.3);
  const ship = mesh(built.cargoShip(), spot(856, -1, -4.6));
  ship.position.y = -0.5;

  // Equator park and the finish.
  quay(1190, 1, 92, 46, '#c9bd9c', C.hijau);
  mesh(built.monument(), spot(1190, 1, 21, 1.4, 0, 1.12));
  for (let s = 1148; s < 1236; s += 8) {
    if (Math.abs(s - 1190) < 17) continue;
    put(`pohon${Math.floor(rnd() * 3)}`, s, 1, 16 + rnd() * 16, 1.4, rnd() * 6, 0.8 + rnd() * 0.3);
    put('kelapa0', s + 3, 1, 8 + rnd() * 4, 1.4, rnd() * 6, 0.9);
  }
  crowd(1146, 1238, 1, 0.7, 1.4, 0.95);
  crowd(1150, 1236, 1, 2.6, 1.4, 1.6);

  const cannons = { start: [] as THREE.Vector3[], finish: [] as THREE.Vector3[] };
  const battery = (from: number, side: Side, count: number, list: THREE.Vector3[]) => {
    const long = count * 2.1 + 5;
    const m = spot(from, side, -2.2);
    mesh(
      local((b) => {
        built.jetty(b, long, 7, 1.1);
        for (let i = 0; i < count; i++) b.within([(i - (count - 1) / 2) * 2.1, 1.15, 0], 0, () => built.cannon(b, [C.hijau, C.merah, C.biru, '#d9762c'][i % 4]));
      }),
      m,
    );
    for (let i = 0; i < count; i++) list.push(new THREE.Vector3((i - (count - 1) / 2) * 2.1, 1.15 + built.CANNON_MOUTH[1], built.CANNON_MOUTH[2]).applyMatrix4(m));
    const flags = local((b) => {
      for (const x of [-long / 2, long / 2]) built.flag(b, [x, 1.1, 2.6], C.kuning, 5);
    });
    mesh(flags, m, leafy);
    crowd(from - long / 2 + 1, from + long / 2, side, -1 - 3, 1.2, 1.3);
  };
  battery(30, -1, 6, cannons.start);
  battery(1262, -1, 6, cannons.finish);
  battery(1268, 1, 6, cannons.finish);
  crowd(-14, 14, 1, 0.8, 0.7, 1.1);
  crowd(1180, 1236, -1, 0.6, 0.7, 1.3);

  gate(group, 0, solid, leafy, false);
  gate(group, LENGTH, solid, leafy, true);

  // Moored sampans and small lights in front of the houses.
  const moored = local((b) => {
    b.add(built.hullShape(5.4, 1.1, 0.42), C.hijau, { at: [0, 0.1, 0] });
    b.box(4, 0.08, 0.8, C.kayu, { at: [-0.1, 0.3, 0] });
    b.box(0.3, 0.07, 1, C.kuning, { at: [0.6, 0.44, 0] });
    b.tube(0.05, 0.06, 3.4, C.kayuTua, { at: [-2.6, 0.7, 0.7], sides: 5 });
  });
  scatter.kind('tambat', moored, solid);
  for (const side of [-1, 1] as const) for (let s = 80; s < 1140; s += 13 + rnd() * 16) {
    const z = zone(s, side);
    if (z !== 'kampung' || Math.abs(s - 150) < 14) continue;
    put('tambat', s, side, -4.2 - rnd() * 0.8, 0, (rnd() - 0.5) * 0.3);
    const p = new THREE.Vector3(0, 3.4 + rnd(), 2).applyMatrix4(spot(s, side, 1));
    lamps.push(p);
  }

  scatter.addTo(group);
  // Nothing in here moves on its own.
  group.traverse((o) => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  group.updateMatrixWorld(true);
  return { group, cannons, lamps };
}

/** Pennants across the river. On the equator they carry a large 0°. */
function gate(group: THREE.Group, s: number, solid: THREE.Material, leafy: THREE.Material, sign: boolean) {
  const c = at(s, 0);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), new THREE.Quaternion().setFromAxisAngle(UP, -c.h), new THREE.Vector3(1, 1, 1));
  const w = slice(s);
  const l = -w.left + 2.4;
  const r = w.right - 2.4;
  const high = 11.5;
  const poles = new Builder(3);
  const cloth = new Builder(4);
  const colors = [C.kuning, C.hijau, C.merah, C.putih];
  for (const x of [l, r]) {
    poles.box(3.4, 0.7, 3.4, C.kayu, { at: [x, 0.1, 0] });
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
  if (sign) {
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
  for (const [b, material] of [[poles, solid], [cloth, leafy]] as const) {
    const mesh = new THREE.Mesh(b.build(), material);
    mesh.applyMatrix4(m);
    mesh.castShadow = true;
    group.add(mesh);
  }
}
