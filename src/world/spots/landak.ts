import { slice } from '../../sim/river.ts';
import * as built from '../buildings.ts';
import { spot } from '../ground.ts';
import { PAINT as C } from '../kit.ts';
import { DECK, type Kit, type Spots } from '../scenery.ts';
import * as town from '../town.ts';

/** Down the Landak to the great mosque. */
export const landak: Spots = {
  batteries: [[26, -1], [1082, 1], [1090, -1], [676, 1]],
  kites: [[170, -1, 14, 27], [190, 1, 22, 31], [298, 1, 26, 34], [440, -1, 16, 29], [620, 1, 16, 32], [716, -1, 18, 28], [838, 1, 14, 34], [930, -1, 14, 27]],
  draw,
};

function draw({ rnd, land, cloth, signs, put, crowd, light, quay, crossing, mesh }: Kit) {
  // Aloe fields of Siantan.
  for (let s = 151; s < 327; s += 2.05) for (let row = 0; row < 6; row++) put(`buaya${(row + Math.round(s)) % 2}`, s + (row % 2), 1, 5 + row * 2.5, 0.92 + row * 0.03, rnd() * 6, 0.82 + rnd() * 0.36);
  for (const [i, s] of [174, 214, 272, 312].entries()) mesh(town.hut(i), spot(s, 1, 21.5, 1.1, 0.2 - i * 0.12), 'pondok');
  for (let s = 160; s < 326; s += 13) put(`orang${Math.floor(rnd() * 6)}`, s, 1, 8.6 + rnd() * 8, 1, rnd() * 6);
  {
    const m = spot(236, 1, 5.4, 0.9);
    const b = land.at(236);
    b.on(m, () => {
      for (const x of [-4.4, 4.4]) b.box(0.3, 5.2, 0.3, C.hijau, { at: [x, 2.4, 0] });
      b.box(9.6, 1.7, 0.2, C.hijauTua, { at: [0, 4.3, 0] });
    });
    signs.add('kebun', m, 9.2, [0, 4.3, 0.12]);
  }

  // Name boards of the kampungs.
  for (const [name, s, side] of [['tanjunghulu', 420, -1], ['tanjunghilir', 726, -1], ['beting', 880, -1]] as const) {
    const m = spot(s, side, 1.1, DECK);
    const b = cloth.at(s);
    b.on(m, () => {
      for (const x of [-3.6, 3.6]) b.box(0.26, 5.2, 0.26, C.kuning, { at: [x, 2.6, 0] });
      b.box(7.8, 0.26, 0.3, C.hijau, { at: [0, 5.2, 0] });
      b.roof(8.6, 1, 1.4, C.seng, { at: [0, 5.3, 0], hip: 0.1 });
    });
    signs.add(name, m, 6.7, [0, 4.4, 0.18]);
    light(m, 0, 4.6, 0.6);
  }
  // Pennants of Kampung Beting.
  for (let s = 836, i = 0; s < 940; s += 9, i++) {
    const b = cloth.at(s);
    b.on(spot(s, -1, 0.3), () => built.flag(b, [0, DECK, 0], [C.kuning, C.hijau, C.merah, '#2f9c94'][i % 4], 4.6));
  }
  crowd(838, 936, -1, 0.95, DECK, 2.6);

  const span = crossing(566);
  const half = slice(566).left;
  mesh(town.landakBridge(half), span, 'jembatan landak');
  for (let x = -40; x <= 40; x += 9) for (const z of [-1.9, 1.9]) light(span, x, 12.4, z);
  signs.add('jembatanlandak', span, 8.6, [half * 0.5, 6.6, 5.42]);
  signs.add('jembatanlandak', span, 8.6, [-half * 0.5, 6.6, 5.42]);

  // The mosque where the two rivers meet.
  quay(980, 1048, -1, 50, '#b9ad8d', '#e2a35c');
  mesh(built.mosque(), spot(1014, -1, 25, 1.4), 'masjid');
  crowd(983, 1046, -1, 1.4, 1.4, 1.3);
  crowd(986, 1044, -1, 2.8, 1.4, 2);
  for (let s = 984, i = 0; s < 1048; s += 10, i++) {
    const b = cloth.at(s);
    b.on(spot(s, -1, 0.9, 1.4), () => built.flag(b, [0, 0, 0], i % 2 ? C.kuning : C.hijau, 5.4));
  }
  {
    const m = spot(1014, -1, 5.6, 1.4);
    const b = land.at(1014);
    b.on(m, () => {
      for (const x of [-4, 4]) b.box(0.3, 4, 0.3, C.hijau, { at: [x, 2, 0] });
    });
    signs.add('masjid', m, 7.8, [0, 3.6, 0.1]);
  }
}
