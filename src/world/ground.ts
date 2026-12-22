import * as THREE from 'three';
import { random } from '../sim/math.ts';
import { AFTER, BEFORE, LENGTH, at, course, slice } from '../sim/river.ts';
import { PAINT as C } from './kit.ts';
import { inset } from './shore.ts';

export type Side = -1 | 1;

export const edge = (s: number, side: Side) => {
  const c = slice(s);
  return side < 0 ? c.left : c.right;
};

/** Distance from the middle for something `out` metres inland, measured square to a slanting bank. */
export function beyond(s: number, side: Side, out: number): number {
  const slope = (edge(s + 1, side) - edge(s - 1, side)) / 2;
  const d = edge(s, side) + out * Math.hypot(1, slope);
  // On the inside of a bend, lines across the river meet at some point. Stay well in front of it.
  const k = slice(s).k * side;
  return k > 0 ? Math.min(d, 0.86 / k) : d;
}

export const UP = new THREE.Vector3(0, 1, 0);
export const matrix = (x: number, y: number, z: number, turn: number, size = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(size, size, size));

/** Spot on the bank: `out` metres inland from the edge of the open water. +z looks at the river. */
export function spot(s: number, side: Side, out: number, y = 0, turn = 0, size = 1): THREE.Matrix4 {
  const p = at(s, side * beyond(s, side, out));
  return matrix(p.x, y, p.z, Math.atan2(-side * Math.cos(p.h), -side * Math.sin(p.h)) + turn, size);
}

/** How far inland the ground may go before it would cover another stretch of the same river. */
const limits = new Map<string, Float32Array>();
const PACE = 5;

export function limit(s: number, side: Side): number {
  const key = `${course.id}${side}`;
  let list = limits.get(key);
  if (!list) limits.set(key, (list = survey(side)));
  return list[Math.max(0, Math.min(list.length - 1, Math.round((s + BEFORE) / PACE)))];
}

function survey(side: Side): Float32Array {
  const marks: { s: number; x: number; z: number; sh: number; ch: number; left: number; right: number }[] = [];
  for (let s = -BEFORE; s < LENGTH + AFTER; s += 5) {
    const c = slice(s);
    marks.push({ s, x: c.x, z: c.z, sh: Math.sin(c.h), ch: Math.cos(c.h), left: c.left, right: c.right });
  }
  const n = Math.ceil((BEFORE + LENGTH + AFTER) / PACE) + 1;
  const list = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = -BEFORE + i * PACE;
    let far = 80;
    for (let out = 8; out < 80; out += 4) {
      const p = at(s, side * beyond(s, side, out));
      const wet = marks.some((m) => {
        if (Math.abs(m.s - s) < 14) return false;
        const dx = p.x - m.x;
        const dz = p.z - m.z;
        if (Math.abs(dx * m.sh - dz * m.ch) > 4) return false;
        const d = dx * m.ch + dz * m.sh;
        return d > -m.left - 7 && d < m.right + 7;
      });
      if (!wet) continue;
      far = out - 4;
      break;
    }
    list[i] = far;
  }
  return list;
}

/** Whether something `out` metres inland still stands where it was meant to. */
export function fits(s: number, side: Side, out: number): boolean {
  const k = slice(s).k * side;
  return out < limit(s, side) && !(k > 0 && edge(s, side) + out > 0.84 / k);
}

const PROFILE: [number, number, string][] = [
  [-7, -2.4, C.lumpur], [-1.2, -0.35, C.lumpur], [0.6, 0.18, '#7a5a40'], [2.4, 0.72, '#6f7a3e'], [6, 1.02, '#7d9a45'], [18, 1.2, '#6d9142'], [40, 1.4, '#5f863f'], [78, 1.6, '#507a3c'],
];

/** Ground of painted rows: `rows` gives the points across for every step along the river. */
export function ground(rows: { x: number; y: number; z: number; paint: string }[][], flip: boolean, seed: number): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const rnd = random(seed);
  const c = new THREE.Color();
  const wide = rows[0].length;
  rows.forEach((row, i) =>
    row.forEach((p, j) => {
      position.push(p.x, p.y, p.z);
      c.set(p.paint).multiplyScalar(0.94 + rnd() * 0.12);
      color.push(c.r, c.g, c.b);
      if (!i || !j) return;
      const b = i * wide + j;
      const a = b - wide;
      if (flip) index.push(a - 1, b, a, a - 1, b - 1, b);
      else index.push(a - 1, a, b, a - 1, b, b - 1);
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3), 1));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3), 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function bank(side: Side): THREE.BufferGeometry {
  const rnd = random(side + 9);
  const rows = [];
  for (let s = -BEFORE + 2; s < LENGTH + AFTER - 6; s += 5) {
    const back = inset(s, side);
    const far = limit(s, side);
    rows.push(PROFILE.map(([out, y, paint], j) => {
      const wobble = j > 1 && j < 5 ? Math.sin(s * 0.23 + j) * 0.7 : 0;
      const p = at(s, side * beyond(s, side, out > 6 ? Math.min(out + back, far) : out + back + wobble));
      return { x: p.x, y: y + (j > 1 ? (rnd() - 0.5) * 0.3 : 0), z: p.z, paint };
    }));
  }
  return ground(rows, side < 0, side + 19);
}

