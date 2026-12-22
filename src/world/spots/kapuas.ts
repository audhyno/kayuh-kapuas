import * as THREE from 'three';
import { lerp, random } from '../../sim/math.ts';
import { PARIT, at, island, slice } from '../../sim/river.ts';
import * as built from '../buildings.ts';
import { matrix, spot } from '../ground.ts';
import { Builder, PAINT as C } from '../kit.ts';
import { DECK, WALK, type Kit, type Spots } from '../scenery.ts';

/** From above Jembatan Kapuas I to the equator. */
export const kapuas: Spots = {
  batteries: [[30, -1], [1262, -1], [1268, 1], [664, 1], [1126, -1]],
  kites: [[120, 1, 18, 26], [205, -1, 14, 31], [252, 1, 26, 34], [318, -1, 20, 28], [676, 1, 22, 30], [742, 1, 16, 36], [828, 1, 24, 28], [1060, -1, 6, 32]],
  draw,
};

function draw({ rnd, land, cloth, signs, put, place, crowd, light, street, nextShop, strip, quay, crossing, mesh }: Kit) {
  // The canal: houses on the island look at it, and a high footbridge crosses it.
  {
    const mid = (s: number) => island(s)!;
    const onIsland = (s: number, inward: number, y: number, turn = 0, size = 1) => {
      const p = at(s, -(mid(s).outer - inward));
      return matrix(p.x, y, p.z, Math.atan2(-Math.cos(p.h), -Math.sin(p.h)) + turn, size);
    };
    const [from, to] = [1027, 1084];
    const walk = (s: number, out: number) => at(s, -(mid(s).outer - out));
    // Seen from the canal this shore lies on the other side.
    strip(from, to, -1, [0, DECK], [WALK, DECK], (i) => ['#a5764a', '#97693f', '#b08050'][i % 3], 1.5, walk);
    for (let s = from; s < to; s += 3) {
      const b = land.at(s);
      b.on(onIsland(s, 0, 0), () => {
        b.box(0.2, 3.6, 0.2, C.kayuTua, { at: [0, -0.35, -0.12] });
        b.box(3.3, 0.24, 0.1, C.kayu, { at: [0, DECK - 0.12, -0.06] });
        b.box(3.3, 0.2, 0.08, '#6b4732', { at: [0, 0.42, -0.06] });
      });
    }
    for (let s = 1033; s < 1081; s += 11.4) place(`rumah${Math.floor(rnd() * 8)}`, s, onIsland(s, WALK + 5.5, 0, 0, 0.94));
    for (let s = 1006; s < 1111; s += 3.4) {
      const i = mid(s);
      if (i.outer - i.inner < 4.5) continue;
      const p = at(s, -(i.inner + 2.5));
      place(`nipah${Math.floor(rnd() * 2)}`, s, matrix(p.x, 0.2, p.z, rnd() * 6, 0.62 + rnd() * 0.2));
      if (i.outer - i.inner > 12 && rnd() < 0.5) place(`kelapa${Math.floor(rnd() * 3)}`, s, matrix(...(({ x, z }) => [x, 0.7, z] as const)(at(s, -(i.inner + 4))), rnd() * 6, 0.9));
    }
    const s = 1046;
    const a = at(s, -(mid(s).outer - 0.9));
    const z = at(s, -(slice(s).left + 0.9));
    const b = land.at(s);
    const parts = 9;
    const arch = (t: number) => DECK + 0.1 + 2.5 * Math.sin(Math.PI * t);
    for (let i = 0; i < parts; i++) {
      const p = (t: number): [number, number, number] => [lerp(a.x, z.x, t), arch(t), lerp(a.z, z.z, t)];
      const [p0, p1] = [p(i / parts), p((i + 1) / parts)];
      b.bar(p0, p1, 1.5, i % 2 ? '#a5764a' : '#97693f', { depth: 0.12 });
      for (const o of [-0.7, 0.7]) {
        const shift = ([x, y, w]: [number, number, number], up: number): [number, number, number] => [x + Math.sin(a.h) * o, y + up, w - Math.cos(a.h) * o];
        b.bar(shift(p0, 0.95), shift(p1, 0.95), 0.08, C.hijau);
        b.bar(shift(p0, 0), shift(p0, 0.95), 0.08, C.kuning);
      }
    }
    // Arrow board at the entrance.
    const post = at(PARIT.from + 1, -(slice(PARIT.from).left - PARIT.wide - 0.4));
    const board = matrix(post.x, 0, post.z, Math.atan2(-Math.sin(post.h - 0.25), Math.cos(post.h - 0.25)));
    b.on(board, () => {
      for (const x of [-2.6, 2.6]) b.box(0.2, 5.6, 0.2, C.kayuTua, { at: [x, 2.1, 0] });
      b.box(7.3, 1.24, 0.1, C.kayuTua, { at: [0, 4.2, 0.05] });
    });
    signs.add('parit', board, 7.1, [0, 4.2, 0.13]);
    for (const x of [-2, 2]) light(board, x, 5, 0.5);
  }

  // Kampung Caping, home of the sun hats.
  {
    const hats = ['#f8ebc4', C.kuning, C.merah, '#2f9c94', '#e07a1f', '#8a4f9e'];
    const hat = (b: Builder, x: number, y: number, z: number, r: number, paint: string) => {
      b.tube(0.03, r, r * 0.55, paint, { at: [x, y, z], sides: 12, sway: 0.12 });
      b.tube(r * 0.55, r * 0.62, r * 0.07, C.gading, { at: [x, y - r * 0.02, z], sides: 12, sway: 0.12 });
    };
    for (let s = 58, i = 0; s < 116; s += 8, i++) {
      const b = cloth.at(s);
      b.on(spot(s, -1, 0.25), () => {
        b.tube(0.07, 0.09, 4.3, C.kuning, { at: [0, DECK + 2.1, 0], sides: 6 });
        for (let k = 0; k < 7; k++) {
          const t = (k + 0.5) / 7;
          hat(b, -8 * t, DECK + 4 - Math.sin(Math.PI * t) * 0.8, 0, 0.42, hats[(i * 3 + k) % hats.length]);
        }
      });
    }
    const m = spot(84, -1, 1.1, DECK);
    const b = cloth.at(84);
    b.on(m, () => {
      for (const x of [-3.6, 3.6]) b.box(0.26, 5.4, 0.26, C.hijau, { at: [x, 2.7, 0] });
      b.box(7.6, 0.3, 0.3, C.kuning, { at: [0, 5.3, 0] });
      hat(b, 0, 6.5, 0, 2.3, '#f8ebc4');
    });
    signs.add('caping', m, 6.6, [0, 4.5, 0.18]);
  }

  const span = crossing(150);
  mesh(built.bridge(), span, 'jembatan');
  for (const x of [-50, -25, 0, 25, 50]) for (const z of [-3.7, 3.7]) light(span, x, 14.9, z);
  signs.add('jembatan', span, 9.4, [0, 10.1, 4.5]);

  quay(340, 404, 1, 48, '#b9ad8d', C.gading);
  mesh(built.palace(), spot(372, 1, 19, 1.4), 'keraton');
  signs.add('keraton', spot(372, 1, 5.4, 1.4), 7.4, [0, 5.15, -1.62]);
  crowd(346, 398, 1, 1.4, 1.4, 1.5);
  quay(434, 494, 1, 50, '#b9ad8d', '#e2a35c');
  mesh(built.mosque(), spot(463, 1, 25, 1.4), 'masjid');
  crowd(440, 488, 1, 1.4, 1.4, 1.7);

  // Alun-alun Kapuas: lawn, trees, stalls and a tour boat.
  quay(406, 610, -1, 42, '#c4b797', C.hijau);
  for (let s = 416; s < 602; s += 9 + rnd() * 5) {
    put(rnd() < 0.4 ? 'kelapa1' : `pohon${Math.floor(rnd() * 3)}`, s, -1, 13 + rnd() * 9, 1.4, rnd() * 6, 0.8 + rnd() * 0.3);
    if (rnd() < 0.5) put('semak', s + 3, -1, 9 + rnd() * 2, 1.4, rnd() * 6, 0.7);
  }
  for (let s = 414; s < 600; s += 38) street(s, -1, 36, 1.3);
  const cart = [C.merah, C.kuning, C.hijau, C.biru, '#e0862f'];
  for (let s = 420, i = 0; s < 600; s += 12.5, i++) {
    const m = spot(s, -1, 6.6 + (i % 3) * 0.5, 1.4);
    const b = cloth.at(s);
    b.on(m, () => {
      built.stall(b, [0, 0, 0], cart[i % 5]);
      b.box(3.1, 0.6, 0.08, C.kayuTua, { at: [0, 1.98, 0.42] });
      for (const x of [-1.4, 1.4]) b.box(0.07, 2.2, 0.07, C.kayuTua, { at: [x, 1.1, 0.4] });
    });
    signs.add(nextShop(), m, 3, [0, 1.98, 0.48]);
    light(m, 0.5, 2.4, -0.3);
  }
  for (let s = 412, i = 0; s < 608; s += 14, i++) {
    const b = cloth.at(s);
    b.on(spot(s, -1, 0.9, 1.4), () => built.flag(b, [0, 0, 0], [C.kuning, C.hijau, C.merah][i % 3], 5.6));
  }
  crowd(412, 606, -1, 1.6, 1.4, 1.25);
  {
    const m = spot(505, -1, 11.4, 1.4);
    const b = land.at(505);
    b.on(m, () => {
      for (const x of [-5.6, 5.6]) b.box(0.7, 6.4, 0.7, C.kuning, { at: [x, 3.2, 0] });
      b.box(12.6, 2, 0.5, C.hijauTua, { at: [0, 6, 0] });
      b.roof(14, 1.5, 2.4, C.sirap, { at: [0, 7, 0], hip: 0.12 });
    });
    signs.add('alun', m, 11, [0, 6, 0.28]);
  }

  // Ferry landings and the town around them.
  for (let s = 626; s < 775; s += 27) if (Math.abs(s - 700) > 16) street(s, -1, 21 + rnd() * 2, 1.2);
  for (const side of [-1, 1] as const) {
    quay(688, 712, side, 24, '#aaa08a', null);
    const m = spot(700, side, 0);
    const b = land.at(700);
    b.on(m, () => {
      for (const x of [-9, 9]) for (const z of [-3, -9]) b.box(0.35, 4, 0.35, C.putih, { at: [x, 3.4, z] });
      b.roof(22, 2, 8, '#d9762c', { at: [0, 5.3, -6], hip: 0.12 });
      b.box(9.4, 1.5, 0.16, C.kayuTua, { at: [0, 5.5, -1.95] });
      for (const x of [-7, 7]) b.tube(0.28, 0.28, 3.6, C.kuning, { at: [x, 1.4, -0.5], sides: 8 });
    });
    signs.add(side < 0 ? 'bardan' : 'siantan', m, 9, [0, 5.5, -1.85]);
    light(m, 0, 5, -2);
    crowd(690, 711, side, 1.4, 1.4, 1.8);
  }

  // Dwikora harbour.
  quay(780, 982, -1, 54, '#a69c86', null);
  {
    const paint = [C.merah, '#2c6b8f', '#e0862f', '#2f8a5f', '#d8d2bd', '#8a3f5a', C.kuning];
    const r = random(77);
    for (const [s, color] of [[836, C.kuning], [884, '#d9572f']] as const) {
      const b = land.at(s);
      b.on(spot(s, -1, 5.4, 1.4), () => built.crane(b, [0, 0, 0], color));
    }
    for (let s = 786; s < 978; s += 6.8) for (const out of [16, 19, 22]) {
      const n = Math.floor(r() * 4);
      const b = land.at(s);
      b.on(spot(s, -1, out, 1.4), () => {
        for (let i = 0; i < n; i++) built.crate(b, [0, 1.3 + i * 2.5, 0], paint[Math.floor(r() * paint.length)]);
      });
    }
    for (let s = 784; s < 982; s += 8) {
      const b = land.at(s);
      b.on(spot(s, -1, 1.1, 1.4), () => b.tube(0.28, 0.34, 0.8, '#3a3a3a', { at: [0, 0.4, 0], sides: 8 }));
      // Old tyres as fenders.
      b.on(spot(s + 4, -1, 0.02), () => b.add(new THREE.TorusGeometry(0.42, 0.15, 6, 12), '#26241f', { at: [0, 0.75, 0], round: true }));
    }
    for (let s = 800; s < 980; s += 34) {
      const m = spot(s, -1, 9, 1.4);
      const b = land.at(s);
      b.on(m, () => {
        b.tube(0.12, 0.2, 13, C.beton, { at: [0, 6.5, 0], sides: 6 });
        b.box(2.2, 0.35, 0.5, '#fff0c9', { at: [0, 13, 0.2], glow: 1 });
      });
      light(m, 0, 13, 0.4);
    }
    for (const [i, s] of [805, 838, 872, 906, 940, 965].entries()) put(`gudang${i % 3}`, s, -1, 36, 1.3);
    signs.add('dwikora', spot(906, -1, 36, 1.3), 15, [0, 5.1, 6.2]);
  }

  // Equator park and the finish.
  quay(1140, 1236, 1, 48, '#c9bd9c', C.hijau);
  mesh(built.monument(), spot(1190, 1, 23, 1.4, 0, 1.12), 'tugu');
  {
    const m = spot(1190, 1, 6.4, 1.4);
    const b = land.at(1190);
    b.on(m, () => {
      b.box(10.4, 0.5, 1, C.beton, { at: [0, 0.25, 0] });
      b.box(10, 1.9, 0.4, C.hijauTua, { at: [0, 1.4, 0] });
    });
    signs.add('tugu', m, 9.6, [0, 1.4, 0.22]);
  }
  for (let s = 1148; s < 1236; s += 8) {
    if (Math.abs(s - 1190) < 19) continue;
    put(`pohon${Math.floor(rnd() * 3)}`, s, 1, 18 + rnd() * 16, 1.4, rnd() * 6, 0.8 + rnd() * 0.3);
    put('kelapa0', s + 3, 1, 9 + rnd() * 4, 1.4, rnd() * 6, 0.9);
  }
  // They leave the name of the monument in view.
  for (const [from, to] of [[1144, 1183], [1197, 1234]]) {
    crowd(from, to, 1, 1.3, 1.4, 1);
    crowd(from + 3, to, 1, 2.8, 1.4, 1.6);
  }

  crowd(1180, 1236, -1, 2.2, 0.75, 1.5);
}
