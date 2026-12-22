import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { courseBoard, daily, dailyBoard, dayOf, untilTomorrow, weekOf } from '../src/sim/boards.ts';
import { decodeRun } from '../src/sim/ghost.ts';
import { encodeLog } from '../src/sim/replay.ts';
import { Race } from '../src/sim/race.ts';
import type { RoomView } from '../src/sim/lobby.ts';
import { run } from './hands.ts';

Object.assign(globalThis, { __SIM__: 'uji' });
const { memory } = await import('../server/local.ts');
const { routes } = await import('../server/http.ts');
const { attach } = await import('../server/socket.ts');
const { publicName } = await import('../server/names.ts');
const rooms = await import('../server/room.ts');

const store = await memory();
/** Two servers with one database, as on Vercel when it starts a second one. */
const servers: http.Server[] = [];
const ports: number[] = [];
before(async () => {
  for (let i = 0; i < 2; i++) {
    const all = routes(store);
    const s = http.createServer((q, r) => void all[new URL(q.url!, 'http://x').pathname]?.(q, r));
    attach(s, store, { beat: 300 });
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    servers.push(s);
    ports.push((s.address() as { port: number }).port);
  }
});
after(async () => {
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  // Let the last goodbyes reach the database.
  await new Promise((ok) => setTimeout(ok, 300));
  await store.db.close();
});

const post = async (data: unknown) => {
  const r = await fetch(`http://127.0.0.1:${ports[0]}/api/skor`, { method: 'POST', body: JSON.stringify(data) });
  return { status: r.status, data: (await r.json()) as any };
};
const get = async (path: string) => {
  const r = await fetch(`http://127.0.0.1:${ports[0]}/api/${path}`);
  return { status: r.status, data: (await r.json()) as any, cache: r.headers.get('cache-control') };
};
const secret = (n: number) => `rahasia-pemain-nomor-${n}`;
const entry = (race: Race, n: number, change = {}) => ({ v: 'uji', secret: secret(n), name: `Pemain ${n}`, look: [1, 2, 0, 0], setup: race.setup, log: encodeLog(race.log), ...change });

test('days and weeks follow the clock of Pontianak', () => {
  assert.equal(dayOf(Date.parse('2026-12-23T16:59:00Z')), '2026-12-23');
  assert.equal(dayOf(Date.parse('2026-12-23T17:00:00Z')), '2026-12-24');
  assert.equal(weekOf(Date.parse('2026-12-23T03:00:00Z')), '2026-12-21');
  assert.equal(weekOf(Date.parse('2026-12-27T17:30:00Z')), '2026-12-28');
  assert.equal(untilTomorrow(Date.parse('2026-12-23T16:59:00Z')), 60000);
  const week = ['2026-12-21', '2026-12-22', '2026-12-23'].map((d) => daily(d).course);
  assert.equal(new Set(week).size, 3);
  assert.deepEqual(daily('2026-12-23'), daily('2026-12-23'));
});

test('the server takes the time from the strokes, not from the player', async () => {
  const slow = run(new Race({ course: 2, weather: 3, level: 1, seed: 4 }), { loose: 0.3, gas: 0 });
  const fast = run(new Race({ course: 2, weather: 3, level: 1, seed: 4 }), { loose: 0.05 });
  assert.ok(fast.finish[0] < slow.finish[0]);
  const a = await post({ ...entry(slow, 1), time: 100 });
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.equal(a.data.time, Math.round(slow.finish[0] * 100));
  assert.deepEqual(a.data.places.map((p: any) => [p.rank, p.total, p.fresh]), [[1, 1, true], [1, 1, true]]);
  const b = await post(entry(fast, 2));
  assert.equal(b.data.places[0].rank, 1);
  // The first one hears who is ahead now, and by how much.
  const again = await post(entry(slow, 1));
  const p = again.data.places[0];
  assert.deepEqual([p.rank, p.total, p.fresh, p.next.name, p.next.by], [2, 2, false, 'Pemain 2', a.data.time - b.data.time]);
  const list = await get(`papan?p=${courseBoard(2)}`);
  assert.deepEqual(list.data.lines.map((l: any) => l.name), ['Pemain 2', 'Pemain 1']);
  assert.match(list.cache!, /s-maxage/);
  assert.ok(!JSON.stringify(list.data).includes('rahasia'));
  const mine = await get(`papan?p=${courseBoard(2)}&me=${list.data.lines[1].id}`);
  assert.equal(mine.data.me.rank, 2);
  const ghost = await get(`bayangan?p=${courseBoard(2)}&id=${list.data.lines[0].id}`);
  assert.equal(decodeRun(ghost.data.run)!.time, b.data.time);
});

test('the race of the day has its own board, and only that race counts', async () => {
  const day = dayOf(Date.now());
  const race = run(new Race({ ...daily(day), kind: 1 }), { loose: 0.1 });
  const a = await post(entry(race, 3, { day }));
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.equal(a.data.places[0].board, dailyBoard(day));
  assert.equal((await post(entry(new Race({ course: 0, level: 0 }), 3, { day, log: encodeLog(race.log) }))).status, 400);
  assert.equal((await post(entry(race, 3, { day: '2020-01-01' }))).status, 400);
  assert.equal((await post(entry(race, 3))).status, daily(day).layout ? 400 : 200);
});

test('broken, outdated and invented entries are refused', async () => {
  const race = run(new Race({ course: 2, weather: 3, level: 0, seed: 1 }));
  assert.equal((await post(entry(race, 5, { v: 'lama' }))).status, 409);
  assert.equal((await post(entry(race, 5, { secret: 'x' }))).status, 400);
  assert.equal((await post(entry(race, 5, { log: 'AAAA' }))).status, 400);
  assert.equal((await post(entry(race, 5, { log: encodeLog(race.log.slice(0, 20)) }))).status, 400);
  assert.equal((await post(entry(race, 5, { setup: { ...race.setup, weather: 0 } }))).status, 400);
  assert.equal((await get('papan?p=x')).status, 404);
  assert.equal((await get('papan?p=r1')).data.total, 0);
});

test('names on the list stay friendly', () => {
  for (const bad of ['kontol', 'K0NT0L', 'k o n t o l', 'anjing', 'fuuuck', 'www.judi.com', '']) assert.equal(publicName(bad), 'Pendayung', bad);
  for (const good of ['Budi', 'Bang Long', 'Siti Aisyah', 'Dayang', 'Asun', '小明', 'Pengayuh']) assert.equal(publicName(good), good);
});

/* ---------- Rooms ---------- */

class Player {
  id = '';
  secret = '';
  room!: RoomView;
  readonly got: any[] = [];
  readonly s: WebSocket;
  private readonly waits: { is: (p: Player) => boolean; ok: () => void }[] = [];
  constructor(port: number, first: object) {
    this.s = new WebSocket(`ws://127.0.0.1:${port}/api/ws`);
    this.s.on('open', () => this.send({ v: 'uji', name: 'Uji', look: [0, 0, 0, 0], ...first }));
    this.s.on('error', () => {});
    this.s.on('message', (d) => {
      const m = JSON.parse(String(d));
      this.got.push(m);
      if (m.t === 'in') ({ id: this.id, secret: this.secret } = m);
      if (m.r) this.room = m.r;
      for (const w of [...this.waits]) if (w.is(this)) (this.waits.splice(this.waits.indexOf(w), 1), w.ok());
    });
  }
  send(m: object) {
    this.s.send(JSON.stringify(m));
  }
  until(is: (p: Player) => boolean, what = 'something', ms = 6000): Promise<void> {
    if (is(this)) return Promise.resolve();
    return new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error(`Waited too long for ${what}: ${JSON.stringify(this.room ?? this.got.at(-1))}`)), ms);
      this.waits.push({ is, ok: () => (clearTimeout(t), ok()) });
    });
  }
}

test('two people on two servers race against each other', async () => {
  const a = new Player(ports[0], { t: 'make', name: 'Ani' });
  await a.until((p) => !!p.id, 'a room');
  assert.match(a.room.code, /^[A-Z]{4}$/);
  const b = new Player(ports[1], { t: 'join', code: a.room.code.toLowerCase(), name: 'Budi' });
  await Promise.all([a, b].map((p) => p.until((x) => x.room?.mates.length === 2, 'two people')));
  assert.ok(!JSON.stringify(b.got).includes(a.secret), 'a secret leaked');

  // Only the host decides.
  b.send({ t: 'set', c: { course: 1 } });
  a.send({ t: 'set', c: { course: 2, weather: 3, level: 0, boats: 4 } });
  await b.until((p) => p.room.choice.course === 2, 'the choice of the host');
  b.send({ t: 'go' });
  a.send({ t: 'go' });
  await Promise.all([a, b].map((p) => p.until((x) => x.room.stage === 'muat', 'loading')));
  const heat = b.room.heat!;
  assert.equal(heat.seats.length, 4);
  assert.deepEqual(heat.seats.map((s) => !!s.id), [true, true, false, false]);
  a.send({ t: 'ready', no: heat.no });
  b.send({ t: 'ready', no: heat.no });
  await Promise.all([a, b].map((p) => p.until((x) => x.room.stage === 'balap' && !!x.room.heat!.startAt, 'the start')));
  assert.equal(a.room.heat!.startAt, b.room.heat!.startAt);

  // Places travel to the other server. Nobody can move somebody else.
  a.send({ t: 'pos', d: [[0, 1, 5, 0, 8, 0, 0, 8, 1, 3], [1, 1, 99, 0, 8, 0, 0, 8, 1, 3], [2, 1, 7, 0, 8, 0, 0, 8, 1, 3]] });
  await b.until((p) => p.got.some((m) => m.t === 'pos'), 'a place');
  const seen = b.got.filter((m) => m.t === 'pos').flatMap((m) => m.d);
  assert.deepEqual(seen.map((p: number[]) => p[0]).sort(), [0, 2]);
  b.send({ t: 'say', k: 1 });
  await a.until((p) => p.got.some((m) => m.t === 'say' && m.id === b.id && m.k === 1), 'a shout');
  // Impossible times are ignored.
  a.send({ t: 'done', no: heat.no, i: 0, w: 5 });
  await new Promise((ok) => setTimeout(ok, 200));
  assert.equal(b.room.heat!.done[0], null);
  a.send({ t: 'leave' });
  await b.until((p) => p.room.mates.length === 1 && p.room.host === b.id, 'the other to leave');
  b.s.close();
});

test('somebody whose signal drops comes back to the same place', async () => {
  const a = new Player(ports[0], { t: 'make', name: 'Ani' });
  await a.until((p) => !!p.id);
  const b = new Player(ports[0], { t: 'join', code: a.room.code, name: 'Budi' });
  await a.until((p) => p.room.mates.length === 2, 'two people');
  await b.until((p) => !!p.id);
  b.s.terminate();
  await a.until((p) => !p.room.mates[1].here, 'the drop');
  const c = new Player(ports[1], { t: 'join', code: a.room.code, id: b.id, secret: b.secret });
  await a.until((p) => p.room.mates.length === 2 && p.room.mates[1].here, 'the return');
  assert.equal(c.id, b.id);
  const d = new Player(ports[1], { t: 'join', code: a.room.code, id: b.id, secret: 'salah' });
  await d.until((p) => p.got.some((m) => m.t === 'error' && m.entry), 'a refusal');
  const e = new Player(ports[1], { t: 'join', code: 'QQQQ' });
  await e.until((p) => p.got.some((m) => m.t === 'error' && /tidak ada/.test(m.text)), 'a refusal');
  const f = new Player(ports[1], { t: 'join', code: a.room.code, v: 'lama' });
  await f.until((p) => p.got.some((m) => m.t === 'error' && /diperbarui/.test(m.text)), 'a refusal');
  for (const p of [a, c, d, e, f]) p.s.close();
});

test('quick match brings strangers together', async () => {
  const a = new Player(ports[0], { t: 'quick', name: 'Ani' });
  await a.until((p) => !!p.id);
  const b = new Player(ports[1], { t: 'quick', name: 'Budi' });
  await b.until((p) => !!p.id);
  assert.equal(b.room.code, a.room.code);
  assert.ok(b.room.open && b.room.nextAt! > Date.now());
  a.s.close();
  b.s.close();
});

test('a race ends by itself, and points go to the first', () => {
  const now = Date.now();
  const r = rooms.makeRoom('ABCD', false);
  const person = (id: string) => ({ id, secret: 's', name: id, look: [0, 0, 0, 0], points: 0, wins: 0, link: 'x', gone: null as number | null });
  for (const id of ['a', 'b', 'c']) rooms.join(r, person(id), now);
  assert.ok(rooms.begin(r, now));
  rooms.ready(r, 'a', 1, now);
  rooms.ready(r, 'b', 1, now);
  // The third one never gets ready: the others do not wait forever.
  assert.equal(r.stage, 'muat');
  assert.ok(rooms.due(r)! > now);
  rooms.advance(r, rooms.due(r)! + 1);
  assert.equal(r.stage, 'balap');
  const start = r.heat!.startAt!;
  const at = start + 110e3;
  assert.equal(rooms.arrive(r, 'b', 1, 0, 100, at), false, 'finished for somebody else');
  assert.ok(rooms.arrive(r, 'b', 1, 1, 100, at));
  assert.ok(rooms.arrive(r, 'a', 1, 0, 101, at + 1000));
  assert.ok(rooms.arrive(r, 'a', 1, 3, 99, at + 1000), 'the first person speaks for the computer');
  assert.equal(rooms.arrive(r, 'b', 1, 4, 99, at + 1000), false);
  assert.equal(r.stage, 'balap');
  rooms.advance(r, rooms.due(r)! + 1);
  assert.equal(r.stage, 'hasil');
  assert.deepEqual(r.members.map((m) => [m.id, m.points, m.wins]), [['a', 6, 0], ['b', 8, 0], ['c', 0, 0]]);
  assert.equal(rooms.due(r), null);
  // Everyone gone: the host changes, then the places are given up.
  r.members[0].gone = at;
  rooms.advance(r, at + 7000);
  assert.equal(r.host, 'b');
  rooms.advance(r, at + 26000);
  assert.equal(r.members.length, 2);
});

test('an open room goes on to the next river without anybody pressing anything', () => {
  let now = Date.now();
  const r = rooms.makeRoom('ABCD', true);
  rooms.join(r, { id: 'a', secret: 's', name: 'a', look: [0, 0, 0, 1], points: 0, wins: 0, link: 'x', gone: null }, now);
  const seen = new Set<number>();
  for (let i = 0; i < 3; i++) {
    now = rooms.due(r)! + 1;
    rooms.advance(r, now);
    assert.equal(r.stage, 'muat');
    seen.add(r.heat!.course);
    assert.equal(r.heat!.seats.length, 5);
    assert.equal(r.heat!.seats[0].kind, 1);
    rooms.ready(r, 'a', r.heat!.no, now);
    assert.equal(r.stage, 'balap');
    now = r.heat!.startAt! + 120e3;
    rooms.arrive(r, 'a', r.heat!.no, 0, 118, now);
    now = rooms.due(r)! + 1;
    rooms.advance(r, now);
    assert.equal(r.stage, 'hasil');
  }
  assert.equal(seen.size, 3);
  assert.equal(r.members[0].wins, 3);
});
