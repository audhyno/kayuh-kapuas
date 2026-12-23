import assert from 'node:assert/strict';
import test from 'node:test';
import { HULL, settle, stroke, type Side } from '../src/sim/boat.ts';
import { COURSES } from '../src/sim/courses.ts';
import { random } from '../src/sim/math.ts';
import { gap, locateObstacle } from '../src/sim/obstacles.ts';
import { Race, STEP, type Deed } from '../src/sim/race.ts';
import { decodeLog, encodeLog, replay } from '../src/sim/replay.ts';
import { LENGTH, at, shore, slice } from '../src/sim/river.ts';
import { Hands } from './hands.ts';

/** Room around the player's boat: negative when it is inside something. */
function room(race: Race): number {
  const b = race.player;
  let least = 9;
  for (const [ahead, radius] of HULL) {
    const x = b.x + Math.sin(b.h) * ahead;
    const z = b.z - Math.cos(b.h) * ahead;
    const c = shore(x, z, b.s, radius);
    if (c) least = Math.min(least, -c.depth);
    for (const o of race.obstacles) least = Math.min(least, gap(o, locateObstacle(o, race.time), x, z, radius));
  }
  return least;
}

/** Puts the player somewhere in the middle of a race. */
function put(race: Race, s: number, d: number, turn = 0, time = 20) {
  race.start();
  race.phase = 'jalan';
  race.time = time;
  const p = at(s, d);
  Object.assign(race.player, { x: p.x, z: p.z, h: p.h + turn, u: 0, s, d });
  settle(race.player);
}

test('the button brings a boat back to open water in the middle, never ahead', () => {
  const rnd = random(7);
  for (const course of COURSES.keys()) {
    for (let i = 0; i < 70; i++) {
      const race = new Race({ course, level: 1, seed: i, layout: i % 4 });
      const s = 20 + rnd() * (LENGTH - 60);
      const c = slice(s);
      const side = rnd() < 0.5 ? -1 : 1;
      put(race, s, side < 0 ? -c.left + 1 : c.right - 1, (rnd() - 0.5) * 6, 5 + rnd() * 100);
      for (let t = 0; t < 1; t += STEP) race.step();
      const b = race.player;
      const before = b.s;
      b.u = Math.min(b.u, 3);
      const where = `river ${course}, metre ${s.toFixed(0)}, run ${i}`;
      assert.ok(race.free(), `${where}: refused`);
      assert.ok(b.s <= before + 0.01, `${where}: went ahead by ${(b.s - before).toFixed(1)} m`);
      assert.ok(b.s > before - 49, `${where}: went back by ${(before - b.s).toFixed(1)} m`);
      assert.ok(Math.abs(b.d) <= 12.1, `${where}: ${b.d.toFixed(1)} m from the middle`);
      assert.ok(room(race) > 0.5, `${where}: only ${room(race).toFixed(2)} m of room`);
      // From here simply paddling on works.
      const from = b.s;
      for (let t = 0; t < 4; t += STEP) {
        if (b.since > 0.56) stroke(b, -b.last as Side);
        race.step();
      }
      assert.ok(b.s > from + 6 || b.s > LENGTH, `${where}: only ${(b.s - from).toFixed(1)} m in 4 seconds`);
    }
  }
});

test('it is refused at speed, before the start, and twice in a row', () => {
  const race = new Race({ level: 1 });
  race.start();
  assert.equal(race.free(), false);
  put(race, 300, 0);
  race.player.u = 7;
  assert.equal(race.free(), false);
  race.player.u = 1;
  assert.equal(race.free(), true);
  race.player.u = 1;
  assert.equal(race.free(), false);
  race.time += 4.1;
  assert.equal(race.free(), true);
});

/** A whole race by hand. `eager` presses the button at every chance. */
function whole(course: number, seed: number, eager: boolean) {
  const race = new Race({ course, level: 1, seed });
  const hands = new Hands(race, { seed, loose: 0.3, wits: 0.3 });
  let pressed = 0;
  race.start();
  while (race.phase !== 'selesai' && race.time < 300) {
    hands.step();
    if (eager && race.free()) pressed++;
    race.step();
    race.events.length = 0;
  }
  return { race, pressed };
}

test('pressing it all the time is no way to win, and the server sees the same race', () => {
  let gain = 0;
  let presses = 0;
  for (const course of COURSES.keys()) {
    for (const seed of [3, 4, 5, 6]) {
      const plain = whole(course, seed, false).race.finish[0];
      const { race, pressed } = whole(course, seed, true);
      gain += plain - race.finish[0];
      presses += pressed;
      const log = decodeLog(encodeLog(race.log));
      assert.ok(log, 'the log cannot be read');
      const again = replay({ setup: race.setup, log });
      assert.equal(again?.finish[0], race.finish[0]);
    }
  }
  // It helps whoever hangs somewhere, but on the whole it costs about as much as it brings.
  const mean = gain / 4 / COURSES.length;
  console.log(`pressed ${presses} times, ${mean.toFixed(1)} s faster per race`);
  assert.ok(presses > 5);
  assert.ok(mean < 2, `${mean.toFixed(1)} s faster`);
});

test('in a shared boat it works for both', () => {
  const seats = [{ by: 'aku' as const, grid: 0, kind: 0 }];
  const [a, b] = ([-1, 1] as const).map((duo) => new Race({ seats, duo }));
  for (const r of [a, b]) put(r, 400, slice(400).right - 1);
  a.onDeed = (deed: Deed, time: number) => b.partner(deed, time);
  assert.ok(a.free());
  assert.ok(Math.abs(a.player.d) < 12.1);
  assert.ok(Math.hypot(a.player.x - b.player.x, a.player.z - b.player.z) < 0.01);
});

test('whoever paddles on behind a moored boat gets out alone', () => {
  for (const course of COURSES.keys()) {
    const count = new Race({ course }).obstacles.length;
    let worst = 0;
    for (let i = 0; i < count; i++) {
      const race = new Race({ course, level: 0 });
      const o = race.obstacles[i];
      if (!o.aside || o.s < 30 || o.s > LENGTH - 60) continue;
      const s = o.s - o.long - 5;
      const c = slice(s);
      put(race, s, o.d < 0 ? -c.left + 0.8 : c.right - 0.8);
      race.boats.slice(1).forEach((b, k) => Object.assign(b, { ...at(LENGTH + 40 + k * 9, 0), s: LENGTH + 40 + k * 9, d: 0 }));
      const b = race.player;
      let t = 0;
      for (; t < 25 && b.s < o.s + o.long + 3; t += STEP) {
        if (b.since > 0.56) race.press(-b.last as Side);
        if (b.since > 0.08) race.letGo();
        race.step();
      }
      worst = Math.max(worst, t);
      assert.ok(t < 20, `river ${course}: ${o.kind} at ${o.s.toFixed(0)} holds a boat for more than 20 seconds`);
    }
    console.log(`river ${course}: at most ${worst.toFixed(1)} s to get past a moored boat`);
  }
});
