import * as THREE from 'three';
import type { Treat } from '../sim/obstacles.ts';
import { at } from '../sim/river.ts';
import { Builder, PAINT as C, poster } from './kit.ts';

function orange(): THREE.BufferGeometry {
  const b = new Builder(5);
  b.ball(0.44, '#ff8a12', { at: [0, 0.3, 0], detail: 2, vary: 0, glow: 0.6 });
  b.tube(0.03, 0.04, 0.16, C.kayuTua, { at: [0, 0.78, 0], sides: 5 });
  for (const s of [-1, 1]) b.ball(0.2, '#3f8f3a', { at: [s * 0.17, 0.8, 0], size: [1.15, 0.22, 0.62], turn: [0, 0, s * 0.35], detail: 1 });
  return b.build();
}

/** Es lidah buaya, the drink of Pontianak, on a small raft. */
function drink(): THREE.BufferGeometry {
  const b = new Builder(6);
  for (let x = -0.6; x <= 0.61; x += 0.3) b.tube(0.14, 0.14, 1.5, '#c9a05a', { at: [x, 0.06, 0], turn: [Math.PI / 2, 0, 0], sides: 7 });
  b.tube(0.5, 0.36, 1.15, '#bfe6a0', { at: [0, 0.76, 0], sides: 14, vary: 0, glow: 0.8 });
  b.tube(0.52, 0.52, 0.07, C.putih, { at: [0, 1.34, 0], sides: 14 });
  for (const [x, z] of [[-0.18, 0.1], [0.2, -0.12], [0.02, 0.22]]) b.box(0.26, 0.26, 0.26, '#f4fbe8', { at: [x, 1.4, z], turn: [0.4, x * 4, 0.3], vary: 0 });
  b.tube(0.05, 0.05, 1.3, C.merah, { at: [0.2, 1.6, 0.1], turn: [0, 0, -0.28], sides: 7 });
  b.ball(0.34, '#4f9a3c', { at: [-0.3, 1.62, 0], size: [0.28, 1.35, 0.5], turn: [0, 0, 0.35], detail: 1 });
  return b.build();
}

/** What lies on the river to be picked up. */
export class Treats {
  readonly group = new THREE.Group();
  private readonly kinds: Record<Treat['kind'], THREE.InstancedMesh>;
  private list: { x: number; z: number; s: number; slot: number; kind: Treat['kind']; gone: number }[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly size = new THREE.Vector3();

  constructor() {
    const make = (g: THREE.BufferGeometry, count: number) => {
      const mesh = new THREE.InstancedMesh(g, poster({ lit: true }), count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    this.kinds = { jeruk: make(orange(), 160), buaya: make(drink(), 8) };
  }

  set(treats: readonly Treat[]) {
    this.list = treats.map((t) => {
      const w = at(t.s, t.d);
      return { x: w.x, z: w.z, s: t.s, slot: 0, kind: t.kind, gone: 0 };
    });
  }

  spot(index: number, out: THREE.Vector3) {
    const t = this.list[index];
    return out.set(t.x, 0.6, t.z);
  }

  update(time: number, dt: number, s: number, taken: ReadonlySet<number>) {
    const count = { jeruk: 0, buaya: 0 };
    this.list.forEach((t, i) => {
      if (taken.has(i)) t.gone = Math.min(1, t.gone + dt * 4.5);
      if (t.gone >= 1 || t.s < s - 25 || t.s > s + 260) return;
      const up = t.gone * 1.9;
      this.p.set(t.x, Math.sin(time * 2.1 + i * 0.7) * 0.07 + up, t.z);
      this.q.setFromAxisAngle(UP, time * (t.gone ? 9 : 0.9) + i * 0.5);
      this.m.compose(this.p, this.q, this.size.setScalar(1 - t.gone * 0.75));
      this.kinds[t.kind].setMatrixAt(count[t.kind]++, this.m);
    });
    for (const kind of ['jeruk', 'buaya'] as const) {
      this.kinds[kind].count = count[kind];
      this.kinds[kind].instanceMatrix.needsUpdate = true;
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0);
