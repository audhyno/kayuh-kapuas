import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLD, TEMPO, makeBoat, move, stroke } from '../src/sim/boat.ts';
import { cleanName, decodeRun, encodeRun, follow, type Run } from '../src/sim/ghost.ts';
import { wrap } from '../src/sim/math.ts';
import { Race, STEP } from '../src/sim/race.ts';
import { drive, makeRival } from '../src/sim/rival.ts';
import { LENGTH, PLACES, at, latitude, locate, slice } from '../src/sim/river.ts';
import { clock, gap, latitudeText } from '../src/text.ts';

/** Paddles a whole race with made-up hands. `loose` is how badly they keep the beat. */
function play(level: number, loose: number, wits: number, seed = 1) {
  const race = new Race(level, seed);
  const hands = makeRival(race.player, 0, loose, wits, seed + 40);
  race.start();
  let steps = 0;
  while (race.phase !== 'selesai' && steps++ < 60 * 200) {
    if (race.phase === 'jalan') drive(hands, race.obstacles, race.boats, race.time, STEP);
    race.step();
    race.take();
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
  assert.ok(PLACES.every((p, i) => !i || (p.at > PLACES[i - 1].at && p.lat > PLACES[i - 1].lat)));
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
    const race = new Race(0);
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
  const race = new Race(1);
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
