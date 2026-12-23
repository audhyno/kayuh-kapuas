import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { CUP, DAY_MOST, KAMPUNG, racePoints } from '../src/league.ts';
import { courseBoard, daily, dailyBoard, dayOf, groupBoard, groupRace, isBoard, untilTomorrow, weekOf } from '../src/sim/boards.ts';
import { FESTS, festBoard, festById, festOf, festRace, festsOf, nextFest, type FestKey } from '../src/sim/events.ts';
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
const { submit } = await import('../server/scores.ts');
const { league, people } = await import('../server/league.ts');

const store = await memory();
/** Two servers with one database, as on Vercel when it starts a second one. */
const servers: http.Server[] = [];
const ports: number[] = [];
before(async () => {
  for (let i = 0; i < 2; i++) {
    const all = routes(store);
    const s = http.createServer((q, r) => void all[new URL(q.url!, 'http://x').pathname]?.(q, r));
    // Racing keeps this thread busy for seconds; a connection that is closed meanwhile would break the next request.
    s.keepAliveTimeout = 60_000;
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

const post = async (data: unknown, path = 'skor') => {
  const r = await fetch(`http://127.0.0.1:${ports[0]}/api/${path}`, { method: 'POST', body: JSON.stringify(data) });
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
  assert.match(publicName('anjing', '53029ae4027c8b57'), /^Pendayung \d{4}$/);
  for (const bad of ['kontol', 'K0NT0L', 'k o n t o l', 'anjing', 'fuuuck', 'www.judi.com', '']) assert.equal(publicName(bad), 'Pendayung', bad);
  for (const good of ['Budi', 'Bang Long', 'Siti Aisyah', 'Dayang', 'Asun', '小明', 'Pengayuh']) assert.equal(publicName(good), good);
});

/* ---------- League, groups, feasts and saves ---------- */

test('races bring points to a kampung, once each, and not without end', async () => {
  const now = Date.now();
  const race = (seed: number, level = 1) => run(new Race({ course: 2, weather: 3, level, seed }), { loose: 0.1 });
  const first = race(11);
  const rank = first.finish.filter((t) => t && t < first.finish[0]).length + 1;
  const a = await submit(store, entry(first, 21, { kampung: 5 }), 'uji', now);
  assert.deepEqual(a.league, { k: 5, added: racePoints(1, rank), today: racePoints(1, rank), week: racePoints(1, rank) });
  assert.equal((await submit(store, entry(first, 21, { kampung: 5 }), 'uji', now)).league, null, 'the same strokes counted twice');
  // Without a kampung the points count for the person only.
  assert.equal((await submit(store, entry(race(12), 22), 'uji', now)).league!.k, -1);
  // Moving house in the middle of the week does not take the points along.
  const b = await submit(store, entry(race(13), 21, { kampung: 2 }), 'uji', now);
  assert.equal(b.league!.k, 5);
  let day = b.league!.today;
  for (let seed = 14; day < DAY_MOST; seed++) {
    const l = (await submit(store, entry(race(seed, 2), 21, { kampung: 5 }), 'uji', now)).league!;
    assert.equal(l.today, day + l.added);
    day = l.today;
  }
  assert.equal(day, DAY_MOST);
  assert.equal((await submit(store, entry(race(60), 21, { kampung: 5 }), 'uji', now)).league!.added, 0);
  await submit(store, entry(race(61), 23, { kampung: 0 }), 'uji', now);
  const l = await league(store, null, null, now);
  assert.deepEqual(l.teams.map((t) => [t.k, t.people]), [[5, 1], [0, 1]]);
  assert.equal(l.teams[0].points, DAY_MOST);
  assert.deepEqual([l.top[0].name, l.me, l.last], ['Pemain 21', null, null]);
  // A week later the winner is known, and everything starts again.
  const next = await league(store, l.top[0].id, 0, now + 7 * 864e5);
  assert.deepEqual([next.teams, next.me, next.last], [[], null, { week: weekOf(now), k: 5, points: DAY_MOST, mine: { k: 5, points: DAY_MOST } }]);
  assert.equal((await get('liga?k=5')).data.top.length, 1);
  assert.ok(CUP > 0 && KAMPUNG.length === 7);
});

test('whoever finishes is on the list of the week, with one name everywhere', async () => {
  const now = Date.now();
  const race = (seed: number) => run(new Race({ course: 2, weather: 3, level: 1, seed }), { loose: 0.1 });
  const first = race(71);
  const a = await submit(store, entry(first, 31, { name: '' }), 'uji', now);
  assert.match(a.name, /^Pendayung \d{4}$/);
  const line = async () => (await people(store, null, now)).lines.find((l) => l.name === a.name || l.name === 'Rina');
  const before = await line();
  assert.deepEqual([before!.name, before!.points, before!.k], [a.name, a.league!.week, -1]);
  // The same race sent again with a name changes the name, and nothing else.
  const b = await submit(store, entry(first, 31, { name: 'Rina' }), 'uji', now);
  assert.deepEqual([b.name, b.league, b.places[0].best], ['Rina', null, a.places[0].best]);
  assert.deepEqual(await line(), { ...before!, name: 'Rina' });
  const board = await get(`papan?p=${courseBoard(2)}`);
  assert.ok(!board.data.lines.some((l: any) => l.name === a.name), 'the old name stayed on a board');
  const mine = board.data.lines.find((l: any) => l.name === 'Rina');
  assert.ok(Math.abs(mine.at - Date.now()) < 60000);
  // The points go along to the kampung that is chosen first.
  const c = await submit(store, entry(race(72), 31, { name: 'Rina', kampung: 4 }), 'uji', now);
  assert.deepEqual([c.league!.k, c.league!.week], [4, a.league!.week + c.league!.added]);
  const all = await get(`pemain?me=${mine.id}`);
  assert.equal(all.data.lines[all.data.me.rank - 1].id, mine.id);
  assert.equal(all.data.total, all.data.lines.length);
  assert.match((await get('pemain')).cache!, /s-maxage=4$/);
  assert.match(all.cache!, /no-store/);
  assert.deepEqual((await people(store, mine.id, now + 7 * 864e5)).lines, []);
});

test('a group has its own race every week, with the ghosts of its people', async () => {
  const made = await post({ name: '  Alumni SMA 3  ' }, 'grup');
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const { code } = made.data;
  assert.match(code, /^[A-Z]{5}$/);
  for (const bad of ['', 'x', 'grup kontol', 'www.judi.com']) assert.equal((await post({ name: bad }, 'grup')).status, 400, bad);
  assert.deepEqual((await get(`grup?k=${code.toLowerCase()}`)).data, { code, name: 'Alumni SMA 3', last: null });
  assert.equal((await get('grup?k=QQQQQ')).status, 404);

  const week = weekOf(Date.now());
  assert.ok(isBoard(groupBoard(code, week)));
  assert.notDeepEqual(groupRace(code, week), groupRace(code, weekOf(Date.now() + 7 * 864e5)));
  const times: number[] = [];
  for (let n = 31; n < 39; n++) {
    const r = await post(entry(run(new Race(groupRace(code, week)), { loose: 0.05 + (n - 31) * 0.04, seed: n }), n, { group: code, week }));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    times.push(r.data.time);
  }
  const list = (await get(`papan?p=${groupBoard(code, week)}`)).data;
  assert.equal(list.total, 8);
  const mine = list.lines[4];
  const ghosts = (await get(`bayangan?p=${groupBoard(code, week)}&me=${mine.id}`)).data.list;
  assert.equal(ghosts.length, 6);
  assert.ok(ghosts.every((g: any) => g.id !== mine.id && decodeRun(g.run)));
  assert.equal((await get(`bayangan?p=${groupBoard(code, week)}`)).data.list.length, 6);
  const race = run(new Race(groupRace(code, week)));
  assert.equal((await post(entry(race, 31, { group: 'ZZZZZ', week }))).status, 400);
  assert.equal((await post(entry(race, 31, { group: code, week: '2026-01-05' }))).status, 400);
  assert.equal((await post(entry(run(new Race({ ...groupRace(code, week), level: 0 })), 31, { group: code, week }))).status, 400);
  await store.transaction((q) => q('update skor set papan = $2 where papan = $1', [groupBoard(code, week), groupBoard(code, weekOf(Date.now() - 7 * 864e5))]));
  assert.deepEqual((await get(`grup?k=${code}`)).data.last, { name: list.lines[0].name, time: Math.min(...times), total: 8 });
});

test('feasts come at the right days, one at a time, and only count while they last', async () => {
  const at = (day: string) => festOf(Date.parse(`${day}T05:00:00Z`))?.id ?? null;
  assert.deepEqual(['2026-12-22', '2026-12-23', '2027-01-03', '2027-01-04', '2027-02-20', '2027-03-10', '2027-03-21', '2027-09-22', '2027-10-23'].map(at), [null, 'akhir-tahun-2026', 'akhir-tahun-2026', null, 'cap-go-meh-2027', 'meriam-karbit-2027', 'kulminasi-2027', 'kulminasi-dua-2027', 'hari-jadi-2027']);
  for (let year = 2026; year < 2036; year++) {
    const list = festsOf(year);
    list.forEach((f, i) => {
      assert.ok(f.from <= f.to && (!i || list[i - 1].to < f.from), `${f.id} overlaps`);
      assert.equal(festById(f.id)?.from, f.from);
      assert.ok(isBoard(festBoard(f.id)));
    });
  }
  for (const key of Object.keys(FESTS) as FestKey[]) assert.ok(nextFest(key, Date.parse('2026-12-23T05:00:00Z')), key);
  const f = festById('cap-go-meh-2027')!;
  const race = run(new Race(festRace(f)), { loose: 0.1 });
  const good = await submit(store, entry(race, 41, { fest: f.id }), 'uji', Date.parse('2027-02-20T05:00:00Z'));
  assert.equal(good.places[0].board, 'e:cap-go-meh-2027');
  await assert.rejects(submit(store, entry(race, 41, { fest: f.id }), 'uji', Date.parse('2027-02-25T05:00:00Z')), /sudah selesai/);
  await assert.rejects(submit(store, entry(race, 41, { fest: 'x-2027' }), 'uji', Date.parse('2027-02-20T05:00:00Z')), /sudah selesai/);
});

test('progress travels to another phone with a code, and can be taken back', async () => {
  const code = 'ABCDEFGHJKLM';
  assert.equal((await post({ code }, 'simpan')).status, 404);
  assert.equal((await post({ code, data: { v: 2, xp: 500 } }, 'simpan')).status, 200);
  assert.deepEqual((await post({ code: 'abcd-efgh-jklm' }, 'simpan')).data.data, { v: 2, xp: 500 });
  for (const bad of [{ code: 'ABC' }, { code, data: 'x' }, { code, data: { v: 1 } }, { code, data: { v: 2, x: 'x'.repeat(40000) } }]) assert.equal((await post(bad, 'simpan')).status, 400);
  const rows = await store.transaction((q) => q('select kunci from simpan'));
  assert.ok(rows.length === 1 && !rows[0].kunci.includes(code), 'the code itself is written down');
  assert.equal((await post({ code, data: null }, 'simpan')).status, 200);
  assert.equal((await post({ code }, 'simpan')).status, 404);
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

test('a race in a room brings points to somebody without a kampung', async () => {
  const a = new Player(ports[0], { t: 'make', name: 'Wati', who: secret(41) });
  await a.until((p) => !!p.id, 'a room');
  a.send({ t: 'go' });
  await a.until((p) => p.room.stage === 'muat', 'loading');
  const no = a.room.heat!.no;
  a.send({ t: 'ready', no });
  await a.until((p) => p.room.stage === 'balap', 'the start');
  // Two minutes go by.
  await store.db.query("update ruang set data = jsonb_set(data, '{heat,startAt}', to_jsonb((data->'heat'->>'startAt')::bigint - 130000)) where kode = $1", [a.room.code]);
  a.room.heat!.seats.forEach((_, i) => a.send({ t: 'done', no, i, w: 100 + i }));
  await a.until((p) => p.room.stage === 'hasil', 'the result');
  const line = (await people(store, null)).lines.find((l) => l.name === 'Wati');
  assert.deepEqual([line?.points, line?.k], [a.room.heat!.league[a.id], -1]);
  assert.ok(line!.points > 0);
  a.s.close();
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
  const person = (id: string) => ({ id, secret: 's', name: id, look: [0, 0, 0, 0], points: 0, wins: 0, link: 'x', gone: null as number | null, pid: '', kampung: -1 });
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

test('whoever does not make it in time still gets something', () => {
  const now = Date.now();
  const r = rooms.makeRoom('ABCD', false);
  for (const id of ['a', 'b', 'c', 'd']) rooms.join(r, { id, secret: 's', name: id, look: [0, 0, 0, 0], points: 0, wins: 0, link: 'x', gone: null, pid: id === 'd' ? '' : `p${id}`, kampung: id === 'c' ? -1 : 3 }, now);
  rooms.begin(r, now);
  for (const id of ['a', 'b', 'c', 'd']) rooms.ready(r, id, 1, now);
  const at = r.heat!.startAt! + 100e3;
  rooms.arrive(r, 'a', 1, 0, 99, at);
  rooms.arrive(r, 'a', 1, 4, 100, at);
  r.heat!.way = [0, 700, 900, 20, 0];
  rooms.advance(r, rooms.due(r)! + 1);
  assert.equal(r.stage, 'hasil');
  assert.deepEqual(r.heat!.gain, [10, 3, 3, 0, 8]);
  assert.deepEqual(rooms.earnings(r).map((e) => [e.m.id, e.points]), [['a', 20], ['b', 13], ['c', 13]]);
});

test('two people share a boat, and one can finish alone', () => {
  const now = Date.now();
  const r = rooms.makeRoom('ABCD', false, true);
  for (const id of ['ani', 'budi', 'citra']) rooms.join(r, { id, secret: 's', name: `${id} x`, look: [0, 0, 0, 0], points: 0, wins: 0, link: 'x', gone: null, pid: '', kampung: -1 }, now);
  rooms.begin(r, now);
  const h = r.heat!;
  assert.deepEqual(h.seats.slice(0, 3).map((s) => [s.id, s.mate, s.name]), [['ani', 'budi', 'ani & budi'], ['citra', null, 'citra x'], [null, null, 'Arwana']]);
  assert.equal(h.seats.length, 5);
  for (const id of ['ani', 'budi']) rooms.ready(r, id, 1, now);
  assert.equal(r.stage, 'muat', 'the third one is still loading');
  rooms.ready(r, 'citra', 1, now);
  const at = h.startAt! + 100e3;
  assert.equal(rooms.arrive(r, 'budi', 1, 0, 99, at), false, 'only the captain speaks for the boat');
  r.members[0].gone = at;
  assert.ok(rooms.arrive(r, 'budi', 1, 0, 99, at), 'the captain is gone');
  rooms.arrive(r, 'citra', 1, 1, 100, at);
  rooms.advance(r, rooms.due(r)! + 1);
  assert.deepEqual(r.members.map((m) => [m.points, m.wins]), [[10, 1], [10, 1], [8, 0]]);
  const left = r.heat!.seats[0].left;
  r.members[0].gone = null;
  rooms.begin(r, at + 60e3);
  assert.notEqual(r.heat!.seats[0].left, left);
});

test('strokes of two people in one boat reach each other across servers', async () => {
  const a = new Player(ports[0], { t: 'make', duo: true, name: 'Ani' });
  await a.until((p) => !!p.id);
  const b = new Player(ports[1], { t: 'join', code: a.room.code, name: 'Budi' });
  await a.until((p) => p.room.mates.length === 2, 'two people');
  a.send({ t: 'go' });
  await b.until((p) => p.room?.stage === 'muat', 'loading');
  const { no, seats } = b.room.heat!;
  assert.deepEqual([seats[0].id, seats[0].mate], [a.id, b.id]);
  b.send({ t: 'beat', no, k: 2, w: 1.25 });
  await a.until((p) => p.got.some((m) => m.t === 'beat' && m.k === 2 && m.w === 1.25), 'a stroke');
  a.send({ t: 'beat', no, k: 9, w: 1 });
  a.send({ t: 'beat', no, k: 1, w: 1.8 });
  a.send({ t: 'beat', no, k: 7, w: 2 });
  await b.until((p) => p.got.filter((m) => m.t === 'beat').length > 1, 'an answer');
  assert.deepEqual(b.got.filter((m) => m.t === 'beat').map((m) => m.k), [1, 7]);
  a.s.close();
  b.s.close();
});

test('an open room goes on to the next river without anybody pressing anything', () => {
  let now = Date.now();
  const r = rooms.makeRoom('ABCD', true);
  rooms.join(r, { id: 'a', secret: 's', name: 'a', look: [0, 0, 0, 1], points: 0, wins: 0, link: 'x', gone: null, pid: '', kampung: -1 }, now);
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
