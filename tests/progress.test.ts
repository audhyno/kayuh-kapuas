import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAPTERS, TRIPS, allStars, goalText, isOpen, reached } from '../src/career.ts';
import { MEDALS, REWARD, finishRace, fresh, levelOf, missionsOf, today, type Report } from '../src/progress.ts';
import { FESTS } from '../src/sim/events.ts';
import { Race } from '../src/sim/race.ts';
import { isCode, merge, newCode, read, showCode } from '../src/store.ts';
import { HATS, LIVERIES } from '../src/world/sampan.ts';

const now = Date.parse('2026-12-23T03:00:00Z');
const report = (change: Partial<Report> = {}): Report => ({ mode: 'bebas', course: 0, weather: 0, level: 1, kind: 0, rank: 1, boats: 5, time: 104, lead: 2, beat: false, oranges: 20, bumps: 1, near: 2, gas: 4, drinks: 0, canal: 0, streak: 14, clean: 82, draft: 5, passed: 3, ...change });

test('saves of the first version keep times, oranges and coats', () => {
  const s = read({ name: ' Budi ', level: 1, sound: false, best: [12000, 0, 10999], oranges: 160, livery: 3 });
  assert.equal(s.name, 'Budi');
  assert.deepEqual(s.best, { '0/0': 12000, '0/2': 10999 });
  assert.deepEqual([s.wallet, s.oranges, s.coats, s.look], [160, 160, [0, 1, 2, 3], [3, 0, 0, 0]]);
  assert.equal(s.sound, false);
  assert.match(s.secret, /^[\w-]{20,64}$/);
});

test('a save survives being written and read, and damage does not spread', () => {
  const s = read(null);
  finishRace(s, report(), now);
  assert.deepEqual(read(JSON.parse(JSON.stringify(s))), s);
  const bad = read({ ...s, xp: -5, look: [99, 'x', 0, 3], best: { '9/9': 1, '0/1': 'x' }, stars: { k1: 99, k2: 3 }, queue: 'x', weather: [9], missions: 7, secret: '<b>' });
  assert.deepEqual([bad.xp, bad.look, bad.best, bad.stars, bad.queue, bad.wallet], [0, [0, 0, 0, 0], {}, { k2: 3 }, [], s.wallet]);
  assert.equal(read('rusak').v, 2);
});

test('levels take longer and longer, and every race helps', () => {
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(89).level, 1);
  assert.equal(levelOf(90).level, 2);
  assert.equal(levelOf(1e6).title, 'Penjaga Khatulistiwa');
  const p = fresh();
  const last = finishRace(p, report({ rank: 5, level: 0, clean: 10, oranges: 0 }), now);
  assert.ok(last.xp >= 30);
  // A keen player reaches the third boat in a few evenings, not in one and not in a month.
  let races = 0;
  const q = fresh();
  while (levelOf(q.xp).level < 10 && races++ < 200) finishRace(q, report({ rank: 1 + (races % 4) }), now + races * 3e6);
  assert.ok(races > 15 && races < 45, `${races} races to level 10`);
});

test('missions are the same for everyone, change every day and pay once', () => {
  assert.deepEqual(missionsOf('2026-12-23').map((m) => m.text), missionsOf('2026-12-23').map((m) => m.text));
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const list = missionsOf(new Date(now + i * 864e5).toISOString().slice(0, 10));
    assert.equal(new Set(list.map((m) => m.text)).size, 3);
    for (const m of list) {
      assert.ok(m.text && m.goal > 0);
      seen.add(m.text.replace(/\d+/g, '#'));
    }
  }
  assert.ok(seen.size > 10);
  const p = fresh();
  const all = report({ oranges: 100, near: 9, gas: 20, course: 0, rank: 1, bumps: 0, streak: 40, weather: 2, mode: 'hari', passed: 20, draft: 30 });
  let paid = 0;
  for (let i = 0; i < 6; i++) paid += finishRace(p, all, now).missions.filter((m) => m.paid).length;
  assert.ok(paid >= 1 && paid <= 3);
  assert.equal(today(p, now).filter((m) => m.paid).length, paid);
  assert.ok(today(p, now + 864e5).every((m) => !m.done && !m.paid));
});

test('stars are counted once, and open the next trip and chapter', () => {
  const p = fresh();
  assert.ok(isOpen('k1', p.stars) && !isOpen('k2', p.stars) && !isOpen('l1', p.stars));
  const a = finishRace(p, report({ mode: 'jelajah', trip: 'k1', rank: 2, oranges: 12, streak: 3 }), now);
  assert.deepEqual([a.goals, a.stars, p.stars.k1], [[true, true, false], 2, 3]);
  const b = finishRace(p, report({ mode: 'jelajah', trip: 'k1', rank: 5, oranges: 0, streak: 30 }), now);
  assert.deepEqual([b.goals, b.stars, p.stars.k1], [[false, false, true], 1, 7]);
  assert.ok(isOpen('k2', p.stars));
  for (const t of CHAPTERS[0].trips) p.stars[t.id] = 3;
  assert.ok(isOpen('l1', p.stars));
  assert.equal(new Set(TRIPS.map((t) => t.id)).size, 18);
  for (const c of CHAPTERS) assert.ok(c.need <= allStars(Object.fromEntries(TRIPS.map((t) => [t.id, 7]))));
  for (const t of TRIPS) {
    new Race(t.race);
    for (const g of t.goals) assert.ok(goalText(g).length > 5);
    // The best race that can be thought of reaches everything.
    assert.ok(t.goals.every((g) => reached(g, report({ time: 60, bumps: 0, gas: 0, oranges: 99, near: 99, streak: 99, passed: 99, drinks: 1, canal: 1, draft: 99, clean: 100 }))));
  }
});

test('each medal can be won, and only once', () => {
  const p = fresh();
  const first = finishRace(p, report(), now);
  assert.ok(first.medals.some((m) => m.id === 'menang'));
  assert.equal(finishRace(p, report(), now).medals.length, 0);
  Object.assign(p, { won: [4, 4, 4], skies: 15, oranges: 3000, days: 9, online: 9, onlineWins: 9, cups: 1, fests: { 'cap-go-meh-2027': 2 }, stars: Object.fromEntries(TRIPS.map((t) => [t.id, 7])) });
  finishRace(p, report({ bumps: 0, near: 9, streak: 60, lead: 9, gas: 0, beat: true, course: 1 }), now);
  finishRace(p, report({ course: 2, mode: 'acara', fest: 'cap-go-meh-2027' }), now);
  finishRace(p, report({ mode: 'grup' }), now);
  finishRace(p, report({ mode: 'bareng', duo: true }), now);
  assert.deepEqual(MEDALS.filter((m) => !p.medals.includes(m.id)).map((m) => m.id), []);
});

test('prices rise, and a mission buys something small', () => {
  // Coats of a feast have no price: they are earned.
  for (const list of [LIVERIES.filter((l) => !l.fest), HATS]) list.forEach((x, i) => assert.ok(!i || x.price > list[i - 1].price));
  assert.deepEqual(LIVERIES.filter((l) => l.fest).map((l) => l.fest).sort(), Object.keys(FESTS).sort());
  assert.ok(REWARD.oranges < LIVERIES[1].price * 2);
});

test('whoever runs out of time keeps what was won on the way, and nothing more', () => {
  const p = fresh();
  const late = finishRace(p, report({ mode: 'bareng', rank: 5, part: 0.6, streak: 60, bumps: 0, weather: 2 }), now);
  assert.deepEqual([p.races, p.wins, p.online, p.skies, p.won, p.oranges], [0, 0, 0, 0, [0, 0, 0], 20]);
  assert.ok(late.xp > 25 && late.oranges >= 20 && !late.medals.length);
  const whole = finishRace(fresh(), report({ mode: 'bareng', rank: 5, streak: 60, bumps: 0, weather: 2 }), now);
  assert.ok(whole.xp > late.xp);
  // Standing still in the harbour brings nothing.
  const idle = finishRace(fresh(), report({ mode: 'bareng', rank: 5, part: 0.02, oranges: 0, near: 0, gas: 0, streak: 0, clean: 0, draft: 0, passed: 0, bumps: 0 }), now);
  assert.deepEqual([idle.xp, idle.oranges], [0, 0]);
});

test('two phones put together lose nothing and win nothing twice', () => {
  const here = read(null);
  const there = read(null);
  assert.notEqual(here.secret, there.secret);
  Object.assign(here, { name: 'Budi', xp: 300, wallet: 90, coats: [0, 2], best: { '0/1': 11000 }, stars: { k1: 1 }, medals: ['mulai'], at: 2000, groups: [{ code: 'ABCDE', name: 'Satu' }], music: false, kampung: 2 });
  Object.assign(there, { name: 'Budi R', xp: 900, wallet: 40, coats: [0, 5], best: { '0/1': 10500, '1/1': 9000 }, stars: { k1: 6 }, medals: ['menang'], at: 1000, code: newCode(), groups: [{ code: 'ABCDE', name: 'Satu' }, { code: 'FGHJK', name: 'Dua' }] });
  const m = merge(here, there);
  assert.deepEqual([m.secret, m.xp, m.wallet, m.coats, m.best, m.stars, m.medals.length, m.music, m.code, m.kampung], [there.secret, 900, 90, [0, 2, 5], { '0/1': 10500, '1/1': 9000 }, { k1: 7 }, 2, false, there.code, 2]);
  assert.deepEqual(m.groups.map((g) => g.code), ['ABCDE', 'FGHJK']);
  // Now both are the same player. The newer one knows what was spent, and putting them together again changes nothing.
  const later = { ...structuredClone(m), wallet: 10, coats: [0, 2, 3, 5], at: 5000 };
  const again = merge({ ...structuredClone(m), at: 4000 }, later);
  assert.deepEqual([again.wallet, again.coats], [10, [0, 2, 3, 5]]);
  assert.deepEqual(merge(again, later), merge(later, again));
  assert.deepEqual(read(JSON.parse(JSON.stringify(again))), again);
  for (let i = 0; i < 50; i++) assert.ok(isCode(newCode()));
  assert.match(showCode(newCode()), /^[A-Z]{4}-[A-Z]{4}-[A-Z]{4}$/);
});
