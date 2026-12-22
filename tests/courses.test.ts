import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS } from '../src/sim/boat.ts';
import { COURSES, WEATHERS } from '../src/sim/courses.ts';
import { decodeRun, encodeRun } from '../src/sim/ghost.ts';
import { gap, locateObstacle, makeObstacles, makeTreats, span } from '../src/sim/obstacles.ts';
import { Race, grid, type News } from '../src/sim/race.ts';
import { checkSetup, decodeLog, encodeLog, replay } from '../src/sim/replay.ts';
import { AFTER, BEFORE, LENGTH, at, locate, shore, slice, useRiver } from '../src/sim/river.ts';
import { run } from './hands.ts';

const LAYOUTS = [0, 1, 2, 3, 20261224, 77];
const each = (what: (course: number, name: string) => void) => COURSES.forEach((c, i) => {
  useRiver(i, c.weather);
  what(i, c.id);
});

test('no river crosses itself, and its banks never fold over', () => {
  each((_, name) => {
    for (let s = -BEFORE + 10; s < LENGTH + AFTER - 10; s += 6) {
      const c = slice(s);
      assert.ok(1 - c.k * c.right > 0.25 && 1 + c.k * c.left > 0.25, `${name} is too sharp at ${s}`);
      const p = at(s, 0);
      // Far along the river must also be far away on the map.
      for (let q = s + 150; q < LENGTH + 60; q += 12) {
        const o = at(q, 0);
        // Mouths of other rivers are wide and face away.
        const wide = Math.min(30, Math.max(c.left, c.right)) + Math.min(30, Math.max(slice(q).left, slice(q).right));
        assert.ok(Math.hypot(p.x - o.x, p.z - o.z) > wide + 20, `${name} meets itself at ${s} and ${q}`);
      }
    }
  });
});

test('places come in order and lie on the way', () => {
  for (const c of COURSES) {
    c.places.forEach((p, i) => assert.ok(p.at > (c.places[i - 1]?.at ?? 0) && p.at < c.length, p.name));
    assert.ok(WEATHERS[c.weather]);
  }
});

test('every layout leaves the oranges in reach and the way free', () => {
  each((_, name) => {
    for (const layout of LAYOUTS) {
      const all = makeObstacles(layout);
      const still = all.filter((o) => !o.soft && Math.abs(o.speed) < 1 && o.kind !== 'feri');
      const treats = makeTreats(layout);
      assert.ok(treats.filter((t) => t.kind === 'jeruk').length > 38, `${name} ${layout} has too few oranges`);
      for (const t of treats) {
        const w = at(t.s, t.d);
        assert.equal(shore(w.x, w.z, t.s, 1.1), null, `${name} ${layout}: ${t.kind} at ${t.s} on land`);
        for (const o of still) for (const speed of [8.5, 12.5]) if (Math.abs(o.s - t.s) < span(o) + 4) assert.ok(gap(o, locateObstacle(o, t.s / speed), w.x, w.z, 0.2) > 0, `${name} ${layout}: ${t.kind} at ${t.s.toFixed(0)} in ${o.kind} ${o.s}`);
      }
      assert.ok(all.filter((o) => o.kind === 'kayu').length >= COURSES.find((c) => c.id === name)!.busy.logs * 0.5, `${name} ${layout} has hardly any logs`);
    }
  });
});

test('the grid has room for eight boats on every river', () => {
  each((_, name) => {
    for (const count of [1, 2, 3, 5, 8]) {
      const spots = Array.from({ length: count }, (_, i) => grid(i, count));
      spots.forEach((p, i) => {
        const c = slice(p.s);
        assert.ok(p.d > -c.left + 1.6 && p.d < c.right - 1.6, `${name}: place ${i} of ${count} is on land`);
        for (const q of spots.slice(0, i)) assert.ok(Math.abs(p.s - q.s) > 6 || Math.abs(p.d - q.d) > 2, `${name}: two boats in one place`);
      });
    }
  });
});

test('every river can be finished with every kind of boat, on any layout', () => {
  each((course, name) => {
    KINDS.forEach((k, kind) => {
      const layout = LAYOUTS[kind + 1];
      const race = run(new Race({ course, weather: (kind + course) % 4, level: kind % 3, layout, kind, seed: kind + 2 }));
      assert.equal(race.phase, 'selesai', `${name} with ${k.name} on ${layout} got stuck at ${race.player.s.toFixed(0)}`);
      assert.ok(race.finish[0] < 175, `${name} with ${k.name} took ${race.finish[0].toFixed(0)} s`);
      const text = encodeRun(race.result('Uji'));
      const back = decodeRun(text)!;
      assert.equal(back.course, course);
      assert.ok(Math.abs(back.track.at(-1)!.s - (LENGTH + 1)) < 1);
    });
  });
});

test('a recorded race plays back to exactly the same time', () => {
  each((course) => {
    const race = run(new Race({ course, weather: COURSES[course].weather, level: 1, seed: 11 + course, layout: course, kind: course }), { loose: 0.2 });
    const log = decodeLog(encodeLog(race.log))!;
    assert.deepEqual(log, race.log);
    const again = replay({ setup: checkSetup(JSON.parse(JSON.stringify(race.setup)))!, log })!;
    assert.equal(again.finish[0], race.finish[0]);
    assert.equal(again.oranges, race.oranges);
    // Fewer strokes give another time, or none.
    const less = replay({ setup: race.setup, log: log.slice(0, Math.floor(log.length / 4) * 2) }, 200);
    assert.ok(!less || less.finish[0] > race.finish[0] + 3);
  });
});

test('damaged recordings and made-up setups are refused', () => {
  assert.equal(decodeLog('!!'), null);
  assert.equal(decodeLog('____'), null);
  const good = new Race({ level: 1 }).setup;
  assert.ok(checkSetup(good));
  for (const bad of [{ course: 9 }, { level: -1 }, { seed: 0.5 }, { kind: 'x' }, { layout: null }, { rivals: 99 }]) assert.equal(checkSetup({ ...good, ...bad } as never), null);
  assert.equal(checkSetup({ ...good, boost: 0.1, assist: true })!.boost, 1);
});

test('a boat from another device follows its news closely', () => {
  each((course, name) => {
    const seats = [{ by: 'aku' as const, grid: 0, kind: 0 }, { by: 'jauh' as const, grid: 1, kind: 0 }];
    // The other device paddles the real boat; here arrive ten messages a second, a fifth of a second late.
    const there = new Race({ course, level: 1, seats: [{ by: 'aku', grid: 1, kind: 0 }, { by: 'jauh', grid: 0, kind: 0 }] });
    const here = new Race({ course, level: 1, seats });
    const post: { at: number; news: News }[] = [];
    let worst = 0;
    let sum = 0;
    let n = 0;
    let ticks = 0;
    there.start();
    here.start();
    const paddle = (side: -1 | 1) => (there.press(side), there.release(side));
    let side: -1 | 1 = 1;
    while (there.phase !== 'selesai' && ticks++ < 9000) {
      if (there.phase === 'jalan' && there.player.since > 0.56) paddle((side = -side as -1 | 1));
      there.step();
      here.step();
      if (ticks % 6 === 0) post.push({ at: here.time + 0.2, news: there.tell(0) });
      while (post.length && post[0].at <= here.time) here.hear(1, post.shift()!.news);
      if (there.time < 4 || there.phase !== 'jalan') continue;
      const far = Math.hypot(here.boats[1].x - there.player.x, here.boats[1].z - there.player.z);
      worst = Math.max(worst, far);
      sum += far;
      n++;
    }
    assert.ok(sum / n < 0.8 && worst < 5, `${name}: off by ${(sum / n).toFixed(2)} m, at worst ${worst.toFixed(1)} m`);
    here.arrived(1, there.finish[0]);
    assert.equal(here.finish[1], there.finish[0]);
  });
});

test('locating works on every river', () => {
  each((_, name) => {
    for (let s = 0; s <= LENGTH; s += 9) for (const f of [-0.7, 0, 0.7]) {
      const c = slice(s);
      const d = f * Math.min(c.left, c.right, 20);
      const p = at(s, d);
      const b = locate(p.x, p.z, s - 4);
      assert.ok(Math.abs(b.s - s) < 0.25 && Math.abs(b.d - d) < 0.12, `${name} ${s}/${d}`);
    }
  });
});
