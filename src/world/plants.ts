import * as THREE from 'three';
import { random } from '../sim/math.ts';
import { Builder, PAINT } from './kit.ts';

/** One leaf of a palm: pointed leaflets on both sides of a bent rib. Starts at the origin, grows along +x. */
function frond(length: number, rise: number, fall: number, pairs: number, wide: number, hang: number): THREE.BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const rib = (t: number): [number, number] => [length * (t - 0.12 * t * t), rise * t - fall * t * t];
  const tri = (a: number[], b: number[], c: number[]) => {
    p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) n.push(0.1, 0.95, Math.sign(c[2] || a[2]) * 0.3);
  };
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.7) / (pairs + 0.4);
    const w = 0.62 / pairs;
    const [x0, y0] = rib(t - w);
    const [x1, y1] = rib(Math.min(1, t + w));
    const reach = wide * Math.sin(Math.PI * (0.16 + 0.8 * t)) ** 0.7;
    const [tx, ty] = rib(Math.min(1.12, t + 0.16));
    for (const side of [-1, 1]) {
      const tip = [tx, ty - hang * reach, side * reach];
      if (side > 0) tri([x0, y0, 0], tip, [x1, y1, 0.001]);
      else tri([x1, y1, -0.001], tip, [x0, y0, 0]);
    }
  }
  const [ex, ey] = rib(0.9);
  const [fx, fy] = rib(1.12);
  tri([ex, ey, -0.12], [ex, ey, 0.12], [fx, fy, 0.001]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return g;
}

/** Leaf blob with a slightly uneven outline. */
function blob(seed: number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.11 * Math.sin(v.x * 4.1 + seed) * Math.sin(v.y * 3.7 + seed * 2) + 0.07 * Math.sin(v.z * 7.3 + v.x * 5 + seed);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  return g;
}

/** Blob without its underside, for woods that are only seen from the river. */
function crown(seed: number): THREE.BufferGeometry {
  const full = blob(seed, 1);
  const p = full.getAttribute('position');
  const n = full.getAttribute('normal');
  const position: number[] = [];
  const normal: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    if (p.getY(i) + p.getY(i + 1) + p.getY(i + 2) < -0.6) continue;
    for (let k = i; k < i + 3; k++) {
      position.push(p.getX(k), p.getY(k), p.getZ(k));
      normal.push(n.getX(k), n.getY(k), n.getZ(k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

export function coconut(seed: number, tall: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  const bend = 0.8 + rnd() * 1.8;
  const spot = (t: number): [number, number, number] => [bend * t * t, tall * t, 0];
  const parts = 6;
  for (let i = 0; i < parts; i++) {
    const [x0, y0] = spot(i / parts);
    const [x1, y1] = spot((i + 1) / parts);
    const r = 0.2 - 0.016 * i;
    b.tube(r - 0.02, r + (i ? 0 : 0.1), Math.hypot(x1 - x0, y1 - y0) + 0.05, i % 2 ? '#8d7355' : '#7d6449', { at: [(x0 + x1) / 2, (y0 + y1) / 2, 0], turn: [0, 0, -Math.atan2(x1 - x0, y1 - y0)], sides: 7, round: true, sway: (_x, y) => ((i / parts + (y > 0 ? 1 / parts : 0)) ** 2) * 0.55 });
  }
  const [cx, cy] = spot(1);
  const leaves = 11;
  for (let i = 0; i < leaves; i++) {
    const old = i % 3 === 0;
    const g = frond(3.7 + rnd() * 0.7, old ? 0.5 : 2.1 + rnd() * 0.5, old ? 2.9 : 2.7, 9, 0.95, 0.75);
    b.add(g, i % 4 === 0 ? PAINT.daunTerang : i % 2 ? '#5d9440' : PAINT.nipah, { at: [cx, cy, 0], turn: [0, (i / leaves) * Math.PI * 2 + rnd() * 0.3, 0], round: true, sway: (x) => 0.55 + x * 0.16, vary: 0.12 });
  }
  for (let i = 0; i < 4; i++) b.ball(0.2, '#c08a35', { at: [cx + Math.cos(i * 1.7) * 0.26, cy - 0.24, Math.sin(i * 1.7) * 0.26], sway: 0.55, detail: 0 });
  return b.build();
}

/** Nipah: palm without a trunk that stands in the mud along the river. */
export function nipah(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  for (let i = 0; i < 9; i++) {
    const lean = 0.18 + rnd() * 0.55;
    const g = frond(4.2 + rnd() * 1.7, 0.4, 0.9 + rnd() * 0.7, 9, 0.62, 0.35);
    b.within([Math.cos(i * 2.4) * 0.4, -0.3, Math.sin(i * 2.4) * 0.4], i * 2.4 + rnd() * 0.5, () =>
      b.add(g, i % 3 ? (i % 2 ? '#48843f' : PAINT.nipah) : '#8aa743', { turn: [0, 0, Math.PI / 2 - lean], round: true, sway: (x) => x * 0.11, vary: 0.13 }),
    );
  }
  return b.build();
}

interface Leaves {
  shape: THREE.BufferGeometry;
  paint: string;
  at: [number, number, number];
  size: [number, number, number];
}

/** Adds overlapping leaf blobs, without the parts that lie hidden inside a neighbour. */
function clump(b: Builder, list: Leaves[], sway: number, vary: number) {
  for (const own of list) {
    const p = own.shape.getAttribute('position');
    const n = own.shape.getAttribute('normal');
    const position: number[] = [];
    const normal: number[] = [];
    const hidden = (i: number, by: Leaves) => {
      let far = 0;
      for (let axis = 0; axis < 3; axis++) far += ((p.getComponent(i, axis) * own.size[axis] + own.at[axis] - by.at[axis]) / by.size[axis]) ** 2;
      // The dents of a blob reach in to about this far.
      return far < 0.76 ** 2;
    };
    for (let i = 0; i < p.count; i += 3) {
      if (list.some((by) => by !== own && hidden(i, by) && hidden(i + 1, by) && hidden(i + 2, by))) continue;
      for (let k = i; k < i + 3; k++) {
        position.push(p.getX(k), p.getY(k), p.getZ(k));
        normal.push(n.getX(k), n.getY(k), n.getZ(k));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    b.add(g, own.paint, { at: own.at, size: own.size, round: true, sway, vary });
  }
}

export function tree(seed: number, tall: number, paint: [string, string]): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  b.tube(0.2, 0.36, tall * 0.62, '#6a4c39', { at: [0, tall * 0.31, 0], sides: 7, round: true });
  b.bar([0, tall * 0.4, 0], [tall * 0.17, tall * 0.62, 0.3], 0.16, '#6a4c39');
  const count = 9;
  const leaves: Leaves[] = [];
  for (let i = 0; i < count; i++) {
    const ring = i < 1 ? 0 : i < 6 ? 0.25 : 0.15;
    const a = i * 1.257 + rnd() * 0.7 + (i > 5 ? 0.6 : 0);
    const size = tall * (i ? (i < 6 ? 0.15 : 0.13) + rnd() * 0.05 : 0.25);
    leaves.push({ shape: blob(seed + i, 1), paint: paint[i % 2], at: [Math.cos(a) * ring * tall, tall * (i ? (i < 6 ? 0.6 : 0.84) + rnd() * 0.1 : 0.76), Math.sin(a) * ring * tall], size: [size * 1.2, size * 0.86, size * 1.2] });
  }
  clump(b, leaves, 0.4, 0.1);
  return b.build();
}

export function bush(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  const leaves: Leaves[] = [];
  for (let i = 0; i < 3; i++) {
    const r = 0.8 + rnd() * 0.6;
    leaves.push({ shape: crown(seed + i), paint: i % 2 ? PAINT.daun : '#6d9b41', at: [(rnd() - 0.5) * 2.4, r * 0.45, (rnd() - 0.5) * 1.6], size: [r * 1.25, r * 0.85, r * 1.1] });
  }
  clump(b, leaves, 0.12, 0.12);
  return b.build();
}

export function banana(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  b.tube(0.13, 0.2, 2.2, '#93a35a', { at: [0, 1.1, 0], sides: 6 });
  for (let i = 0; i < 7; i++) {
    const len = 2 + rnd() * 0.7;
    const w = 0.42;
    const g = new THREE.BufferGeometry();
    const pts: number[] = [];
    const row = (t: number) => [len * t, 1.25 * t - 1.7 * t * t, w * Math.sin(Math.PI * (0.1 + 0.86 * t))];
    for (let k = 0; k < 5; k++) {
      const [x0, y0, w0] = row(k / 5);
      const [x1, y1, w1] = row((k + 1) / 5);
      pts.push(x0, y0, -w0, x0, y0, w0, x1, y1, w1, x0, y0, -w0, x1, y1, w1, x1, y1, -w1);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.computeVertexNormals();
    b.add(g, i % 2 ? '#7fae45' : '#5e9a45', { at: [0, 2.1, 0], turn: [0, i * 0.9 + rnd() * 0.3, 0], round: true, sway: (x) => 0.1 + x * 0.16, vary: 0.1 });
  }
  return b.build();
}

/** Lidah buaya: a rosette of thick pointed leaves, the pride of Siantan. */
export function aloe(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  const leaf = new THREE.BufferGeometry();
  // Three faces: a hollow upper side and a keel.
  const pts: number[] = [];
  const rib = (t: number): [number, number] => [0.72 * t, 0.95 * t - 0.32 * t * t];
  for (let k = 0; k < 2; k++) {
    const [x0, y0] = rib(k / 2);
    const [x1, y1] = rib((k + 1) / 2);
    const w0 = 0.13 * (1 - k / 2.2);
    const w1 = k ? 0.004 : 0.075;
    pts.push(x0, y0, -w0, x1, y1, -w1, x1, y1, w1, x0, y0, -w0, x1, y1, w1, x0, y0, w0);
  }
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  leaf.computeVertexNormals();
  for (let i = 0; i < 9; i++) b.add(leaf, i % 3 ? '#7fae6a' : '#a3c67c', { at: [0, 0, 0], turn: [0, i * 2.4 + rnd() * 0.3, (i / 9) * 0.55 - 0.1], size: 1.15 - i * 0.045, vary: 0.1, sway: 0.02 });
  b.bar([0, 0.3, 0], [0.05, seed % 2 ? 1.5 : 0.4, 0], 0.05, '#c9a35a', { sway: 0.08 });
  if (seed % 2) b.ball(0.12, '#e8862f', { at: [0.05, 1.6, 0], size: [0.8, 1.9, 0.8], detail: 0, sway: 0.1 });
  return b.build();
}

/** Dense clump that closes the view behind the first rows. */
export function grove(seed: number, count = 10): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  const leaves: Leaves[] = [];
  for (let i = 0; i < count; i++) {
    const r = 1.9 + rnd() * 1.9 + (10 - count) * 0.16;
    leaves.push({ shape: crown(seed + i), paint: i % 3 === 0 ? '#5f9044' : i % 2 ? PAINT.daunTua : '#38744a', at: [((i + 0.5) / count - 0.5) * 24 + rnd() * 2, r * 0.8 + rnd() * 5.2, (rnd() - 0.5) * 6], size: [r * 1.25, r, r] });
  }
  clump(b, leaves, 0.18, 0.12);
  return b.build();
}

/** Floating water hyacinth. */
export function hyacinth(seed: number, radius: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const rnd = random(seed);
  const leaf = new THREE.CircleGeometry(1, 6);
  const count = Math.round(radius * radius * 7);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * radius * (0.86 + 0.14 * Math.sin(a * 3 + seed));
    const size = 0.2 + rnd() * 0.2;
    b.add(leaf, i % 4 === 0 ? '#a9c04d' : i % 2 ? '#5f9a43' : '#47823f', { at: [Math.cos(a) * r, 0.1 + rnd() * 0.22, Math.sin(a) * r], turn: [-Math.PI / 2 + (rnd() - 0.5) * 1.1, 0, rnd() * 6], size, vary: 0.14, sway: 0.06 });
    if (i % 9 === 0) {
      b.tube(0.02, 0.09, 0.34, '#c9a4dc', { at: [Math.cos(a) * r, 0.42, Math.sin(a) * r], sides: 5, sway: 0.08 });
      b.ball(0.09, '#a878cf', { at: [Math.cos(a) * r, 0.6, Math.sin(a) * r], detail: 0, sway: 0.08 });
    }
  }
  return b.build();
}
