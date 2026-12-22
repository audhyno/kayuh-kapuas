// Plays whole races with made-up players. Prints times, so the numbers in src/sim can be tuned.
import { Race } from '../src/sim/race.ts';
import { drive, makeRival } from '../src/sim/rival.ts';
const people = {
  pemula: { loose: 0.5, wits: 0, power: 0.92, gas: 0, cut: false },
  biasa: { loose: 0.26, wits: 0.4, power: 1, gas: 0.4, cut: false },
  jago: { loose: 0.08, wits: 0.95, power: 1, gas: 1, cut: false },
  parit: { loose: 0.08, wits: 0.95, power: 1, gas: 1, cut: true },
};
const only = process.argv[2];
for (const level of only ? [Number(only)] : [0, 1, 2]) for (const [who, p] of Object.entries(people)) {
  const rows = [];
  for (let seed = 1; seed <= 5; seed++) {
    const r = new Race({ level, seed, course: Number(process.env.RUTE ?? 0), weather: Number(process.env.CUACA ?? 0), layout: Number(process.env.TATA ?? 0), kind: Number(process.env.PERAHU ?? 0) });
    const me = makeRival(r.player, 0, p.loose, p.wits, seed * 7 + 3, p.cut);
    r.player.power = p.power;
    r.start(); const n = { hit: 0, gas: 0, near: 0, step: 0 };
    let mouth = 0, out = 0;
    while (r.phase !== 'selesai' && n.step++ < 60 * 240) {
      if (r.phase === 'jalan') { drive(me, r.obstacles, r.boats, r.time, 1 / 60); if (p.gas && n.step % 30 === 0 && Math.random() < p.gas && !r.player.hold && r.gas()) n.gas++; }
      r.step(); for (const e of r.take()) { if (e.type === 'benturan' && e.boat === 0) n.hit++; if (e.type === 'nyaris') n.near++; }
      if (!mouth && r.player.s > 975) mouth = r.time; if (!out && r.player.s > 1140) out = r.time;
    }
    const rank = r.finish.filter(Boolean).length;
    rows.push([r.finish[0].toFixed(1), 'p' + rank, 'h' + n.hit, 'g' + n.gas, 'n' + n.near, 'j' + r.oranges, 'gap' + (r.boats[0].s - Math.max(...r.boats.slice(1).map((b) => b.s))).toFixed(0), 'b' + (out - mouth).toFixed(1)].join(' '));
  }
  console.log(level, who.padEnd(7), rows.join(' | '));
}
