import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLD, HULL, TEMPO, burst, makeBoat, meet, move, settle, shove, stroke } from '../src/sim/boat.ts';
import { cleanName, decodeRun, encodeRun, follow, type Run } from '../src/sim/ghost.ts';
import { random, wrap } from '../src/sim/math.ts';
import { gap as room, locateObstacle, span } from '../src/sim/obstacles.ts';
import { Race, STEP } from '../src/sim/race.ts';
import { drive, makeRival } from '../src/sim/rival.ts';
import { LENGTH, PARIT, PLACES, at, inParit, island, latitude, locate, shore, slice } from '../src/sim/river.ts';
import { clock, gap, latitudeText } from '../src/text.ts';

/** Paddles a whole race with made-up hands. `loose` is how badly they keep the beat. */
function play(level: number, loose: number, wits: number, seed = 1, cut = false, each: (race: Race) => void = () => {}) {
  const race = new Race({ level, seed });
  const hands = makeRival(race.player, 0, loose, wits, seed + 40, cut);
  race.start();
  let steps = 0;
  while (race.phase !== 'selesai' && steps++ < 60 * 200) {
    if (race.phase === 'jalan') drive(hands, race.obstacles, race.boats, race.time, STEP);
    race.step();
    race.take();
    each(race);
  }
  return race;
}

test('river and world coordinates agree everywhere', () => {
  for (let s = 0; s <= LENGTH; s += 7) {
    for (const d of [-18, 0, 18]) {
      const p = at(s, d);
      const back = locate(p.x, p.z, s - 5);
      assert.ok(Math.abs(back.s - s) < 0.2 && Math.abs(back.d - d) < 0.1, `${s}/${d} came back as ${back.s}/${back.d}`);
    }
  }
});

test('latitude shrinks to exactly zero on the finish line', () => {
  let last = -1;
  for (let s = 0; s <= LENGTH; s += 5) {
    const now = latitude(s);
    assert.ok(now > last);
    last = now;
  }
  assert.equal(latitude(LENGTH), 0);
  assert.ok(latitude(LENGTH + 20) > 0);
  assert.ok(PLACES.every((p, i) => !i || (p.at > PLACES[i - 1].at && p.lat! > PLACES[i - 1].lat!)));
});

test('strokes on the beat are faster than hammering the keys', () => {
  const run = (every: number) => {
    const b = makeBoat(5, 0);
    let side: 1 | -1 = 1;
    for (let t = 0; t < 8; t += STEP) {
      if (b.since >= every) stroke(b, (side = -side as 1 | -1));
      move(b, STEP);
    }
    return b.u;
  };
  assert.ok(run(TEMPO) > run(0.12) * 1.5);
  assert.ok(run(TEMPO) > run(1.1) * 1.2);
});

test('holding a side turns the boat to that side', () => {
  for (const side of [-1, 1] as const) {
    const race = new Race({ level: 0 });
    race.start();
    while (race.phase !== 'jalan') race.step();
    race.player.u = 6;
    race.press(side);
    for (let t = 0; t < HOLD + 0.8; t += STEP) race.step();
    assert.ok(wrap(race.player.h - slice(race.player.s).h) * side > 0.15);
    race.release(side);
    assert.equal(race.player.hold, 0);
  }
});

test('nothing moves before the third shot', () => {
  const race = new Race({ level: 1 });
  race.start();
  race.press(1);
  while (race.phase === 'hitung') {
    race.step();
    assert.ok(Math.abs(race.player.s) < 0.5);
  }
  assert.equal(race.take().filter((e) => e.type === 'meriam').length, 3);
});

test('every level can be finished and boats stay on the river', () => {
  for (const level of [0, 1, 2]) {
    const race = play(level, 0.2, 0.5, level + 2);
    assert.equal(race.phase, 'selesai');
    assert.ok(race.finish[0] > 90 && race.finish[0] < 150, `level ${level}: ${race.finish[0]}`);
    for (const b of race.boats) {
      const c = slice(b.s);
      assert.ok(b.d > -c.left && b.d < c.right);
    }
  }
});

/** How deep the hull of a boat reaches into land or something solid. */
function buried(race: Race, i: number): { deep: number; what: string } {
  const b = race.boats[i];
  let worst = { deep: 0, what: '' };
  const see = (deep: number, what: string) => {
    if (deep > worst.deep) worst = { deep, what: `${what} at ${b.s.toFixed(0)}, ${b.d.toFixed(1)}` };
  };
  for (const [ahead, radius] of HULL) {
    const x = b.x + Math.sin(b.h) * ahead;
    const z = b.z - Math.cos(b.h) * ahead;
    see(shore(x, z, b.s, radius)?.depth ?? 0, 'land');
    for (const o of race.obstacles) {
      if (o.soft || Math.abs(o.s + o.speed * race.time - b.s) > span(o) + 5) continue;
      see(-room(o, locateObstacle(o, race.time), x, z, radius), o.kind);
    }
  }
  return worst;
}

test('no hull ever ends up inside a bank, a ship or a pier', () => {
  for (const [seed, loose, wits, cut] of [[3, 0.5, 0, false], [4, 0.1, 0.9, true]] as const) {
    play(2, loose, wits, seed, cut, (race) => {
      for (let i = 0; i < 5; i++) {
        const { deep, what } = buried(race, i);
        assert.ok(deep < 0.25, `boat ${i} is ${deep.toFixed(2)} m inside ${what}`);
      }
    });
  }
});

test('steering into everything on purpose never gets through or gets stuck', () => {
  const rnd = random(12);
  for (let run = 0; run < 90; run++) {
    const race = new Race({ level: 0, seed: run });
    race.start();
    race.phase = 'jalan';
    race.time = rnd() * 120;
    const b = race.player;
    const start = 10 + rnd() * 1180;
    const c = slice(start);
    const p = at(start, rnd() * (c.right + c.left - 14) - c.left + 7);
    Object.assign(b, { x: p.x, z: p.z, h: p.h + (rnd() - 0.5) * 3, u: 8, s: start, power: 1.2 });
    settle(b);
    // Whoever starts inside something is not a fair test.
    if (buried(race, 0).deep > 0) continue;
    const side = rnd() < 0.5 ? -1 : 1;
    for (let i = 0; i < 60 * 9; i++) {
      if (i % 34 === 0) stroke(b, i % 68 ? 1 : -1);
      // Hug one bank all the time.
      b.r += side * 0.02;
      race.step();
      const { deep, what } = buried(race, 0);
      assert.ok(deep < 0.3, `run ${run}: ${deep.toFixed(2)} m inside ${what}`);
    }
    assert.ok(b.s > start - 30, `run ${run} went back from ${start.toFixed(0)} to ${b.s.toFixed(0)}`);
  }
});

test('running head-on into anything never ends the race', () => {
  const kinds = new Set<string>();
  for (const o of new Race({ level: 0 }).obstacles) {
    if (o.soft || Math.abs(o.speed) > 1 || (o.kind === 'tambat' && kinds.has('tambat'))) continue;
    kinds.add(o.kind);
    const race = new Race({ level: 0, seed: 1 });
    race.start();
    race.phase = 'jalan';
    race.time = 0;
    // Only the player is on the river here.
    race.boats.slice(1).forEach((b, i) => Object.assign(b, { ...makeBoat(LENGTH + 40 + i * 9, 0) }));
    const b = race.player;
    const now = locateObstacle(o, 0);
    const start = now.s - span(o) - 5;
    const c = slice(start);
    const d = Math.max(-c.left + 1, Math.min(c.right - 1, now.d));
    const p = at(start, d);
    Object.assign(b, { x: p.x, z: p.z, h: Math.atan2(now.x - p.x, -(now.z - p.z)), u: 7, s: start, d });
    let t = 0;
    for (; t < 20 && b.s < now.s + span(o); t += STEP) {
      if (b.since > 0.56) stroke(b, b.last === 1 ? -1 : 1);
      race.step();
    }
    assert.ok(t < 14, `${o.kind} at ${o.s.toFixed(0)} held the boat for ${t.toFixed(1)} s`);
  }
  assert.ok(kinds.size >= 9, [...kinds].join());
});

test('two boats never overlap for long', () => {
  const a = makeBoat(100, 0);
  const b = makeBoat(103, 0.2);
  a.u = 10;
  for (let i = 0; i < 120; i++) {
    move(a, STEP);
    move(b, STEP);
    shove(a, b);
  }
  assert.equal(shove(a, b) < 1, true);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.9);
});

test('a fast boat glances off a wall and keeps going', () => {
  const b = makeBoat(450, 0);
  b.h += 1;
  b.u = 9;
  let hit = 0;
  for (let i = 0; i < 60 * 8; i++) {
    if (i % 34 === 0) stroke(b, i % 68 ? 1 : -1);
    move(b, STEP);
    hit = Math.max(hit, meet(b, (x, z, radius) => shore(x, z, b.s, radius)));
    settle(b);
  }
  assert.ok(hit > 0);
  assert.ok(b.s > 470 && b.u > 2);
});

test('the canal can be paddled from end to end', () => {
  let inside = 0;
  let last = 0;
  const race = play(0, 0.08, 0.95, 1, true, (r) => {
    if (inParit(r.player.s, r.player.d)) inside++;
    if (r.player.s < PARIT.to) last = r.player.d;
  });
  assert.ok(inside > 60 * 5, `only ${(inside / 60).toFixed(1)} s in the canal`);
  assert.ok(island((PARIT.from + PARIT.to) / 2));
  assert.ok(last < -20);
  assert.ok(race.finish[0] < 120);
});

test('a burst costs a third of the energy and makes the boat faster', () => {
  const run = (gas: boolean) => {
    const b = makeBoat(20, 0);
    b.energy = 0.5;
    let side: 1 | -1 = 1;
    for (let t = 0; t < 7; t += STEP) {
      if (b.since >= TEMPO) stroke(b, (side = -side as 1 | -1));
      if (gas && t > 4) burst(b);
      move(b, STEP);
    }
    return b;
  };
  const plain = run(false);
  const fast = run(true);
  assert.ok(fast.s > plain.s + 3);
  assert.ok(fast.energy < plain.energy - 0.3);
  assert.equal(burst(makeBoat(0, 0)), false);
});

test('oranges are picked up once and counted', () => {
  let got = 0;
  const race = new Race({ level: 0, seed: 2 });
  race.start();
  race.phase = 'jalan';
  const t = race.treats.find((x) => x.kind === 'jeruk')!;
  const p = at(t.s - 6, t.d);
  Object.assign(race.player, { x: p.x, z: p.z, h: p.h, s: t.s - 6, d: t.d, u: 8 });
  for (let i = 0; i < 90; i++) {
    race.step();
    got += race.take().filter((e) => e.type === 'jeruk' && e.index === race.treats.indexOf(t)).length;
  }
  assert.equal(got, 1);
  assert.equal(race.oranges, race.taken.size);
});

test('levels get harder', () => {
  const lead = (level: number) => {
    const race = play(level, 0.3, 0.3, 5);
    return Math.max(...race.boats.slice(1).map((b) => b.s)) - race.player.s;
  };
  assert.ok(lead(0) < lead(1) && lead(1) < lead(2));
});

test('a run survives the trip through a link', () => {
  const run = play(1, 0.15, 0.6).result('Budi  <b>');
  const text = encodeRun(run);
  assert.ok(text.length < 1000, `link part has ${text.length} characters`);
  const back = decodeRun(text) as Run;
  assert.equal(back.time, run.time);
  assert.equal(back.name, 'Budi <b>');
  for (let t = 0; t < run.time / 100; t += 0.37) {
    const a = follow(run, t);
    const b = follow(back, t);
    assert.ok(Math.hypot(a.s - b.s, a.d - b.d) < 0.4);
  }
});

test('links from the first version still work', () => {
  // 100 seconds straight ahead, written by the first release of the game.
  const run = decodeRun(
    'AQEAJxAETGFtYQAAfAJ8BHwFfAd8CXwKfAx8DnwPfBF8EnwUfBV8FnwYfBl8GnwbfBx8HXwdfB58H3wffB98IHwgfCB8IHwgfCB8H3wffB58HnwdfBx8G3wafBl8GHwXfBZ8FXwTfBJ8EHwPfA18C3wKfAh8BnwFfAN8AXz_fP18_Hz6fPh89nz1fPN88nzwfO587XzsfOp86XzofOd85nzlfOR843zifOJ84XzhfOB84HzgfOB84HzgfOB84XzhfOJ843zjfOR85XzmfOd86HzpfOt87HztfO988XzyfPR89Xz3fPl8-3z8fP58AHwCfAN8BXwHfAl8CnwMfA58D3wRfBJ8FHwVfBZ8GHwZfBp8G3wcfB18HXwefB98H3wffCB8IHwgfCB8IHwgfB98H3wefB58HXwcfBx8G3wafBh8F3wWfBV8E3wSfBB8D3wNfAx8CnwIfAZ8BXwDfAF8_3z-fPx8-nz4fPd89XzzfPJ88HzvfO187HzqfOl86HznfOZ85XzkfON84nzifOF84XzgfOB84HzgfOB84ADg2g',
  );
  assert.ok(run);
  assert.equal(run.name, 'Lama');
  assert.ok(Math.abs(follow(run, run.time / 100).s - LENGTH) < 12);
});

test('damaged links are refused', () => {
  const good = encodeRun(play(0, 0.15, 0.6).result('A'));
  assert.equal(decodeRun(''), null);
  assert.equal(decodeRun('x'.repeat(300)), null);
  assert.equal(decodeRun(good.slice(0, -6)), null);
  assert.equal(decodeRun(good.slice(0, 40) + (good[40] === 'A' ? 'B' : 'A') + good.slice(41)), null);
  assert.equal(decodeRun('<script>alert(1)</script>'), null);
});

test('names are cleaned', () => {
  assert.equal(cleanName('  a\n\tb  '), 'a b');
  assert.equal(cleanName('\u202eabc'), 'abc');
  assert.equal([...cleanName('🛶'.repeat(40))].length, 18);
});

test('times and latitudes read well', () => {
  assert.equal(clock(10732), '1:47,32');
  assert.equal(clock(905, 1), '0:09,0');
  assert.equal(gap(-241), '2,41');
  assert.deepEqual(latitudeText(-0.0431), ['0°02′35,2″', 'lintang selatan']);
  assert.deepEqual(latitudeText(0), ['0°00′00,0″', 'garis khatulistiwa']);
});
