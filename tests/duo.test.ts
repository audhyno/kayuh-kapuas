import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Side } from '../src/sim/boat.ts';
import { random } from '../src/sim/math.ts';
import { Race, STEP, type Deed, type News, type Seat } from '../src/sim/race.ts';
import { drive, makeRival } from '../src/sim/rival.ts';

/** Two devices with one boat between them. Whatever one does reaches the other `lag` seconds later. */
class Pair {
  readonly races: [Race, Race];
  private readonly post: { at: number; to: 0 | 1; go: (r: Race) => void }[] = [];
  private tick = 0;
  private readonly rnd = random(9);
  private readonly down: [boolean, boolean] = [false, false];
  private readonly up: [number, number] = [0, 0];
  private readonly heads;
  readonly apart: number[] = [];
  private readonly lag: number;

  constructor(lag: number, course = 0) {
    this.lag = lag;
    const seats: Seat[] = [{ by: 'aku', grid: 0, kind: 0 }];
    this.races = [-1, 1].map((duo) => new Race({ course, level: 1, seats, duo: duo as Side })) as [Race, Race];
    this.races.forEach((r, i) => {
      r.onDeed = (deed: Deed, time: number) => this.mail((1 - i) as 0 | 1, (o) => o.partner(deed, time));
      r.start();
    });
    this.heads = this.races.map((r) => makeRival({ ...r.player }, 0, 0.1, 0.8, 5));
  }
  private mail(to: 0 | 1, go: (r: Race) => void) {
    this.post.push({ at: this.tick + Math.round((this.lag * (0.8 + this.rnd() * 0.4)) / STEP), to, go });
  }

  /** Each person watches their own picture and answers the stroke of the other. */
  private hand(i: 0 | 1) {
    const r = this.races[i];
    if (r.phase !== 'jalan') return;
    const side: Side = i ? 1 : -1;
    const b = r.player;
    const head = this.heads[i];
    const { hold, held } = head.boat;
    Object.assign(head.boat, b, { hold, held: hold ? held + STEP : 0 });
    drive(head, r.obstacles, [head.boat], r.time, STEP);
    const turn = head.boat.hold === side;
    if (this.down[i] && !turn && r.time > this.up[i]) {
      r.release(side);
      this.down[i] = false;
    }
    if (this.down[i]) return;
    // The other one steers: keep paddling. Otherwise take turns.
    const mine = b.hold === -side || b.last !== side || b.since > 1;
    if ((mine && b.since > 0.55) || (turn && b.since > 0.45)) {
      r.press(side);
      this.down[i] = true;
      this.up[i] = r.time + 0.08;
    }
  }

  step() {
    this.tick++;
    for (let k = this.post.length - 1; k >= 0; k--) if (this.post[k].at <= this.tick) {
      const [m] = this.post.splice(k, 1);
      m.go(this.races[m.to]);
    }
    for (const i of [0, 1] as const) {
      this.hand(i);
      this.races[i].step();
      this.races[i].events.length = 0;
    }
    if (this.tick % 6 === 0 && this.races[0].phase === 'jalan') {
      const news: News = this.races[0].tell(0);
      this.mail(1, (r) => r.correct(news));
    }
    const [a, b] = this.races;
    if (a.phase === 'jalan' && b.phase === 'jalan') this.apart.push(Math.hypot(a.player.x - b.player.x, a.player.z - b.player.z));
  }
}

const alone = () => {
  const r = new Race({ course: 0, level: 1, seats: [{ by: 'aku', grid: 0, kind: 0 }] });
  const head = makeRival(r.player, 0, 0.1, 0.8, 5);
  r.start();
  while (r.phase !== 'selesai' && r.time < 200) {
    if (r.phase === 'jalan') drive(head, r.obstacles, r.boats, r.time, STEP);
    r.step();
  }
  return r.finish[0];
};

test('two people in one boat keep the beat, whatever the network does', () => {
  const best = alone();
  for (const lag of [0.03, 0.09, 0.16]) {
    const p = new Pair(lag);
    while (p.races.some((r) => r.phase !== 'selesai') && p.races[0].time < 260) p.step();
    const [a, b] = p.races;
    assert.ok(a.finish[0] > 0 && b.finish[0] > 0, `nobody arrived with a lag of ${lag}`);
    const clean = a.player.clean / a.player.strokes;
    const worst = Math.max(...p.apart);
    console.log(`lag ${lag}: ${a.finish[0].toFixed(1)} s and ${b.finish[0].toFixed(1)} s (alone ${best.toFixed(1)}), ${Math.round(clean * 100)}% on the beat, at most ${worst.toFixed(2)} m apart`);
    assert.ok(clean > 0.6, `${Math.round(clean * 100)}% on the beat`);
    assert.ok(a.finish[0] < best * 1.25, 'far slower than one person alone');
    assert.ok(Math.abs(a.finish[0] - b.finish[0]) < 0.6);
    assert.ok(worst < 4, `${worst.toFixed(1)} m apart`);
  }
});

test('a stroke that arrives late counts from when it was made', () => {
  const r = new Race({ seats: [{ by: 'aku', grid: 0, kind: 0 }], duo: -1 });
  r.start();
  while (r.phase !== 'jalan') r.step();
  const go = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) r.step();
  };
  r.press(-1);
  r.release(-1);
  go(0.7);
  // Made 0.55 s after the first one, heard 0.15 s later.
  r.partner(2, r.time - 0.15);
  r.partner(4, r.time);
  assert.equal(r.player.timing, 'pas');
  assert.ok(Math.abs(r.player.since - 0.15) < 0.02);
  // Any key is the own side.
  go(0.4);
  r.press(1);
  assert.equal(r.player.last, -1);
  assert.equal(r.player.timing, 'pas');
  r.release(1);
  // The own stroke was newer than the news: the beat of the last one stays.
  go(0.05);
  r.partner(2, r.time - 0.1);
  assert.ok(r.player.since < 0.06);
  r.partner(4, r.time);
  r.alone();
  go(0.55);
  r.press(1);
  assert.equal(r.player.last, 1);
});
