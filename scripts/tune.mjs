// Plays whole races with made-up players. Prints times, so the numbers in src/sim can be tuned.
import { Race } from '../src/sim/race.ts';
import { drive, makeRival } from '../src/sim/rival.ts';
const people = { pemula: { loose: 0.5, wits: 0, power: 0.92 }, biasa: { loose: 0.26, wits: 0.4, power: 1 }, jago: { loose: 0.08, wits: 0.95, power: 1 } };
for (const level of [0, 1, 2]) for (const [who, p] of Object.entries(people)) {
  const rows = [];
  for (let seed = 1; seed <= 5; seed++) {
    const r = new Race(level, seed);
    const me = makeRival(r.player, 0, p.loose, p.wits, seed * 7 + 3);
    r.player.power = p.power;
    r.start(); let hits = 0, n = 0;
    while (r.phase !== 'selesai' && n++ < 60 * 240) {
      if (r.phase === 'jalan') drive(me, r.obstacles, r.boats, r.time, 1 / 60);
      r.step(); for (const e of r.take()) if (e.type === 'benturan' && e.boat === 0) hits++;
    }
    const rank = r.finish.filter(Boolean).length;
    rows.push([r.finish[0].toFixed(1), 'p' + rank, 'h' + hits, 'v' + r.topSpeed.toFixed(1), 'i' + (r.player.clean / r.player.strokes).toFixed(2)].join(' '));
  }
  console.log(level, who.padEnd(7), rows.join(' | '));
}
