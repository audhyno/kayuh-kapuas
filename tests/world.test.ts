import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HULL } from '../src/sim/boat.ts';
import { gap, locateObstacle, makeObstacles, makeTreats, span, type Obstacle, type Pose } from '../src/sim/obstacles.ts';
import { COURSES } from '../src/sim/courses.ts';
import { LENGTH, at, locate, shore, useRiver } from '../src/sim/river.ts';
import { floating } from '../src/world/floats.ts';
import { makeScenery } from '../src/world/scenery.ts';

/** Heights at which a sampan and its paddler could touch something. */
const LOW = 0.05;
const HIGH = 1.7;

/** Points around the edge of an obstacle. */
function outline(o: Obstacle, p: Pose): [number, number][] {
  const list: [number, number][] = [];
  const step = Math.max(0.5, o.long / 6);
  for (let a = -o.long; a <= o.long + 0.01; a += step) {
    for (const w of [-o.wide, 0, o.wide]) list.push([p.x + Math.sin(p.h) * a + Math.cos(p.h) * w, p.z - Math.cos(p.h) * a + Math.sin(p.h) * w]);
  }
  return list;
}

/** The floating things lie elsewhere in every layout; these four cover the ones the game picks from. */
const LAYOUTS = [0, 1, 2, 3];

for (const [river, { name: title }] of COURSES.entries()) {
test(`${title}: nothing that is drawn stands in open water without being solid`, () => {
  useRiver(river, 0);
  const solids = makeObstacles(0).filter((o) => !o.soft);
  const { group } = makeScenery(1);
  const middle: [number, number, number][] = [];
  for (let s = -40; s <= LENGTH + 80; s += 20) {
    const c = at(s, 0);
    middle.push([s, c.x, c.z]);
  }
  const still = solids.filter((o) => o.aside || o.kind === 'tiang').map((o) => ({ o, p: locateObstacle(o, 0) }));
  const found = new Map<string, string>();
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  group.traverse((thing) => {
    if (!(thing instanceof THREE.Mesh)) return;
    const point = thing.geometry.getAttribute('position');
    const count = thing instanceof THREE.InstancedMesh ? thing.count : 1;
    const done = new Set<string>();
    for (let i = 0; i < count; i++) {
      if (thing instanceof THREE.InstancedMesh) thing.getMatrixAt(i, m);
      else m.copy(thing.matrixWorld);
      for (let k = 0; k < point.count; k++) {
        v.fromBufferAttribute(point, k).applyMatrix4(m);
        if (v.y < LOW || v.y > HIGH) continue;
        const key = `${Math.round(v.x * 4)},${Math.round(v.z * 4)}`;
        if (done.has(key)) continue;
        done.add(key);
        let guess = 0;
        let best = Infinity;
        for (const [s, x, z] of middle) {
          const far = (x - v.x) ** 2 + (z - v.z) ** 2;
          if (far < best) [best, guess] = [far, s];
        }
        const p = locate(v.x, v.z, guess);
        if (p.s < -15 || p.s > LENGTH + 45) continue;
        // Leaves of nipah may hang a little over the water.
        if (shore(v.x, v.z, p.s, /nipah|semak/.test(thing.name) ? 1.7 : 0.7)) continue;
        if (still.some(({ o, p: q }) => Math.abs(o.s - p.s) < span(o) + 3 && gap(o, q, v.x, v.z, 0.45) < 0)) continue;
        found.set(thing.name, `s ${p.s.toFixed(0)}, d ${p.d.toFixed(1)}, height ${v.y.toFixed(1)}`);
      }
    }
  });
  assert.deepEqual([...found], []);
});

test(`${title}: ships are no bigger than their solid shape`, () => {
  useRiver(river, 0);
  const v = new THREE.Vector3();
  for (const o of makeObstacles(0)) {
    if (o.soft || o.kind === 'tiang' || o.kind === 'tambat') continue;
    const p: Pose = { s: 0, d: 0, x: 0, z: 0, h: 0, vx: 0, vz: 0 };
    const point = floating(o).getAttribute('position');
    let worst = 0;
    for (let i = 0; i < point.count; i++) {
      v.fromBufferAttribute(point, i);
      if (v.y > LOW && v.y < HIGH) worst = Math.max(worst, gap(o, p, v.x, v.z, 0));
    }
    assert.ok(worst < 0.5, `${o.kind} at ${o.s} sticks out ${worst.toFixed(2)} m`);
  }
});

test(`${title}: river traffic never runs into anything during a race`, () => {
  useRiver(river, 0);
  const clashes = new Set<string>();
  for (const layout of LAYOUTS) {
  const solids = makeObstacles(layout).filter((o) => !o.soft);
  for (let t = 0; t <= 165; t += 1) {
    const place = solids.map((o) => locateObstacle(o, t));
    solids.forEach((o, i) => {
      if (Math.abs(o.speed) < 1 && o.kind !== 'feri') return;
      if (place[i].s < 0 || place[i].s > LENGTH) return;
      const edge = outline(o, place[i]);
      if (edge.some(([x, z]) => shore(x, z, place[i].s, o.round))) clashes.add(`${o.kind} from ${o.s} on land at ${t} s`);
      solids.forEach((q, j) => {
        if (i === j || Math.abs(place[i].s - place[j].s) > span(o) + span(q)) return;
        if (edge.some(([x, z]) => gap(q, place[j], x, z, o.round) < 0)) clashes.add(`${o.kind} from ${o.s} hits ${q.kind} from ${q.s.toFixed(0)}`);
      });
    });
  }
  }
  assert.deepEqual([...clashes], []);
});

test(`${title}: everything to pick up can be reached`, () => {
  useRiver(river, 0);
  for (const layout of LAYOUTS) {
  const still = makeObstacles(layout).filter((o) => !o.soft).filter((o) => Math.abs(o.speed) < 1 && o.kind !== 'feri');
  for (const t of makeTreats(layout)) {
    const w = at(t.s, t.d);
    const name = `${t.kind} at ${t.s.toFixed(0)}, ${t.d.toFixed(0)}`;
    assert.equal(shore(w.x, w.z, t.s, 1.2), null, `${name} lies on land`);
    // Logs drift slowly: look at them when a fast and a slow boat come by.
    for (const o of still) for (const speed of [8.5, 12.5]) assert.ok(gap(o, locateObstacle(o, t.s / speed), w.x, w.z, 0.2) > 0, `${name} lies in ${o.kind} ${o.s}`);
  }
  }
});

}

test('the hull has no gaps', () => {
  for (let i = 1; i < HULL.length; i++) assert.ok(HULL[i - 1][0] - HULL[i][0] <= 1.5);
});
