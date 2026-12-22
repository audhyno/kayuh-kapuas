import * as THREE from 'three';
import { LENGTH, at, course, slice } from '../../sim/river.ts';
import * as built from '../buildings.ts';
import { sitting } from '../floats.ts';
import { spot, type Side } from '../ground.ts';
import { PAINT as C } from '../kit.ts';
import type { Kit, Spots } from '../scenery.ts';
import * as town from '../town.ts';

/** Through the canals of the town, on the night of the lanterns. */
export const parit: Spots = {
  batteries: [[2, -1], [926, -1], [934, 1]],
  kites: [],
  draw,
};

const TOP = 1.4;

function draw({ rnd, land, cloth, bright, signs, put, crowd, light, quay, crossing, mesh, nextShop }: Kit) {
  // Stone quays wherever no boardwalk runs.
  for (const [from, to, side] of [[18, 92, 1], [18, 92, -1], [170, 236, 1], [172, 226, -1], [306, 368, -1], [396, 496, 1], [556, 622, 1], [556, 622, -1], [740, 812, -1]] as [number, number, Side][]) {
    quay(from, to, side, 16, side > 0 ? '#b5a786' : '#bdae8c', [C.hijau, C.gading, '#e2a35c'][Math.round(from) % 3]);
  }

  /** String of lanterns from bank to bank. */
  const lanterns = (s: number, high: number, count: number, paint?: string) => {
    const c = slice(s);
    const a = at(s, -c.left - 1.6);
    const z = at(s, c.right + 1.6);
    const b = bright.at(s);
    const p = (t: number): [number, number, number] => [a.x + (z.x - a.x) * t, high - 1.5 * (1 - (2 * t - 1) ** 2), a.z + (z.z - a.z) * t];
    for (let i = 0; i < count * 2; i++) b.bar(p(i / count / 2), p((i + 1) / count / 2), 0.045, '#3a2a22', { sway: 0.1 });
    for (let i = 0; i < count; i++) {
      const at = p((i + 0.5) / count);
      town.lantern(b, at, 0.34, paint ?? (i % 3 === 1 ? '#ffb02e' : undefined));
      light(new THREE.Matrix4().makeTranslation(at[0], at[1] - 0.6, at[2]), 0, 0, 0, 1);
    }
    for (const [e, side] of [[a, -1], [z, 1]] as const) land.at(s).tube(0.09, 0.11, high + 0.8, C.kayuTua, { at: [e.x, high / 2 + 0.1, e.z], sides: 6 }), void side;
  };
  for (let s = 26; s < 96; s += 13) if (Math.abs(s - 34) > 5) lanterns(s, 7.4, 6);
  for (let s = 178; s < 236; s += 12) if (Math.abs(s - 190) > 5) lanterns(s, 7.2, 6);
  for (let s = 312; s < 372; s += 12) lanterns(s, 7.8, 7);
  for (let s = 548; s < 634; s += 8) if (Math.abs(s - 588) > 7) lanterns(s, 7.6, 8);
  for (let s = 748; s < 890; s += 17) if (Math.abs(s - 772) > 5) lanterns(s, 7.6, 7);

  // Footbridges.
  for (const [i, s] of course.gertak.entries()) {
    const c = slice(s);
    const a = at(s, -c.left - 1.1);
    const z = at(s, c.right + 1.1);
    const b = land.at(s);
    town.footbridge(b, new THREE.Vector3(a.x, 0, a.z), new THREE.Vector3(z.x, 0, z.z), TOP, [C.hijau, '#c22a1f', '#2c5f86'][i % 3]);
    for (const t of [0.25, 0.5, 0.75]) {
      const at: [number, number, number] = [a.x + (z.x - a.x) * t, 3.9 + 1.05 * Math.sin(Math.PI * t) - 0.1, a.z + (z.z - a.z) * t];
      town.lantern(bright.at(s), at, 0.2);
    }
  }

  /** Coffee tables along the water. */
  const shirts = [C.kuning, '#8a4f9e', C.toska, '#e9e2d0', C.merah];
  const terrace = (from: number, to: number, side: Side) => {
    for (let s = from; s < to; s += 5.4 + rnd() * 2) {
      if (course.gertak.some((g) => Math.abs(g - s) < 3)) continue;
      const b = cloth.at(s);
      b.on(spot(s, side, 1.7, TOP), () => {
        town.table(b, [0, 0, 0]);
        for (const x of [-0.9, 0.9]) if (rnd() < 0.8) b.within([x, 0.16, 0], x < 0 ? 0 : Math.PI, () => sitting(b, [0, 0, 0], shirts[Math.floor(rnd() * 5)], Math.floor(rnd() * 3)));
      });
    }
  };
  terrace(22, 90, -1);
  terrace(24, 88, 1);
  terrace(560, 620, 1);
  terrace(744, 808, -1);
  for (const [name, s, side] of [['gangkopi', 60, -1], ['pasar', 205, 1]] as const) {
    const m = spot(s, side, 1.2, TOP);
    const b = land.at(s);
    b.on(m, () => {
      for (const x of [-3.3, 3.3]) b.box(0.24, 5.4, 0.24, C.kuning, { at: [x, 2.7, 0] });
      b.box(7.2, 0.24, 0.3, '#c22a1f', { at: [0, 5.4, 0] });
    });
    signs.add(name, m, 6.2, [0, 4.75, 0.16]);
    light(m, 0, 4.9, 0.6);
  }
  // Market stalls.
  const cart = [C.merah, C.kuning, C.hijau, C.biru, '#e0862f'];
  for (let s = 174, i = 0; s < 234; s += 6.6, i++) {
    if (Math.abs(s - 190) < 3.4 || Math.abs(s - 205) < 4) continue;
    const m = spot(s, 1, 2.1, TOP);
    const b = cloth.at(s);
    b.on(m, () => built.stall(b, [0, 0, 0], cart[i % 5]));
    signs.add(nextShop(), m, 2.4, [0, 1.62, 0.5]);
    light(m, 0.5, 2.4, -0.3);
  }
  crowd(174, 232, 1, 1.1, TOP, 2);
  crowd(174, 224, -1, 1.5, TOP, 1.6);

  mesh(town.temple(), spot(338, -1, 13.4, TOP), 'kelenteng');
  signs.add('kelenteng', spot(338, -1, 13.4, TOP), 5, [0, 4.75, 5.85]);
  for (const x of [-6, -2, 2, 6]) light(spot(338, -1, 13.4, TOP), x, 4.2, 6.6, 1);
  crowd(314, 364, -1, 1.6, TOP, 1.3);

  mesh(town.longhouse(), spot(446, 1, 24, TOP), 'rumah radakng');
  signs.add('radakng', spot(446, 1, 5.6, TOP), 6.4, [0, 2.9, 0.1]);
  {
    const b = land.at(446);
    b.on(spot(446, 1, 5.6, TOP), () => {
      for (const x of [-3, 3]) b.box(0.26, 3.6, 0.26, '#3b2a24', { at: [x, 1.7, 0] });
    });
  }
  for (let x = -20; x <= 20; x += 8) light(spot(446, 1, 24, TOP), x, 7.6, 8.4);
  crowd(402, 492, 1, 1.5, TOP, 1.7);
  for (let s = 404; s < 494; s += 15) if (Math.abs(s - 446) > 9) put(`kelapa${Math.floor(rnd() * 3)}`, s, 1, 6 + rnd() * 2, TOP, rnd() * 6, 0.85);

  // The gate of Cap Go Meh over a small basin.
  const span = crossing(588);
  const gate = bright.at(588);
  gate.on(span, () => {
    mesh(town.dragonGate(slice(588).left, gate), span, 'gerbang naga');
  });
  signs.add('capgomeh', span, 7.6, [0, 7.28, 0.34]);
  for (const x of [-8, 0, 8]) light(span, x, 9, 1.4, 1);
  crowd(558, 620, -1, 1.4, TOP, 0.95);
  crowd(558, 620, 1, 2.6, TOP, 1.5);
  crowd(744, 810, -1, 1.1, TOP, 2.2);
  crowd(LENGTH - 60, LENGTH - 6, -1, 2.4, 0.75, 1.6);
  crowd(LENGTH - 60, LENGTH - 6, 1, 2.4, 0.75, 1.6);
}
