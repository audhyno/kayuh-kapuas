import { createHash } from 'node:crypto';
import { isKampung, racePoints } from '../src/league.ts';
import { courseBoard, daily, dailyBoard, dayOf, groupBoard, groupRace, isBoard, isGroup, official, weekBoard, weekOf, type Line, type Placing } from '../src/sim/boards.ts';
import { festBoard, festById, festOf, festRace } from '../src/sim/events.ts';
import { encodeRun } from '../src/sim/ghost.ts';
import { checkSetup, decodeLog, replay } from '../src/sim/replay.ts';
import type { Setup } from '../src/sim/race.ts';
import type { Query, Store } from './db.ts';
import { earn, type Earned } from './league.ts';
import { checkLook, publicName } from './names.ts';

/** Fingerprint of the race engine. A phone with an older one would get another time than the server. */
export const SIM: string = __SIM__;

/** An error that may be shown to the player. */
export class Refusal extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const digest = (text: string) => createHash('sha256').update(text).digest('hex');
/** Everyone can see the id; only the owner knows the secret behind it. */
export const idOf = (secret: string) => digest(`kayuh:${secret}`).slice(0, 16);

/** Counts what one network does per hour. The address itself is not kept. */
export async function limit(q: Query, what: string, ip: string, most: number) {
  const key = `${what}:${digest(`${ip}:${process.env.DATABASE_URL ?? ''}`).slice(0, 20)}`;
  const [row] = await q(
    `insert into batas values ($1, 1, now() + interval '1 hour')
     on conflict (kunci) do update set
       jumlah = case when batas.habis < now() then 1 else batas.jumlah + 1 end,
       habis = case when batas.habis < now() then excluded.habis else batas.habis end
     returning jumlah`,
    [key],
  );
  if (row.jumlah > most) throw new Refusal('Terlalu banyak dari jaringan ini. Coba lagi satu jam lagi.', 429);
}

const same = (a: Setup, b: Setup) => a.course === b.course && a.weather === b.weather && a.level === b.level && a.seed === b.seed && a.layout === b.layout && a.rivals === b.rivals;

export interface Entry {
  v?: string;
  secret?: string;
  name?: string;
  look?: number[];
  setup?: Partial<Setup>;
  log?: string;
  /** What the race was for: the race of a day, of a feast, or of a group in one of its weeks. */
  day?: string;
  fest?: string;
  group?: string;
  week?: string;
  /** District for the league, or -1. */
  kampung?: number;
}
/** Races that began just before the end still count. */
const GRACE = 2 * 3600e3;

/** Plays the strokes again, writes the time down and says where it stands. */
export async function submit(store: Store, raw: Entry, ip: string, now = Date.now()): Promise<{ time: number; name: string; places: Placing[]; league: Earned | null }> {
  if (raw?.v !== SIM) throw new Refusal('Game-nya sudah diperbarui. Muat ulang halaman supaya waktumu bisa dicatat.', 409);
  if (typeof raw.secret !== 'string' || !/^[\w-]{20,64}$/.test(raw.secret)) throw new Refusal('Data pemain tidak lengkap.');
  const setup = checkSetup(raw.setup);
  const log = typeof raw.log === 'string' ? decodeLog(raw.log) : null;
  if (!setup || !log) throw new Refusal('Rekaman kayuhannya rusak.');

  const boards: string[] = [];
  if (raw.day) {
    // A race that began before midnight still counts for that day.
    const day = String(raw.day);
    if (day !== dayOf(now) && day !== dayOf(now - GRACE)) throw new Refusal('Tantangan hari itu sudah tutup.');
    if (!same(setup, daily(day))) throw new Refusal('Lombanya tidak cocok dengan tantangan hari itu.');
    boards.push(dailyBoard(day));
  } else if (raw.fest) {
    const fest = festById(String(raw.fest));
    if (!fest || (festOf(now)?.id !== fest.id && festOf(now - GRACE)?.id !== fest.id)) throw new Refusal('Acaranya sudah selesai. Sampai ketemu tahun depan.');
    if (!same(setup, festRace(fest))) throw new Refusal('Lombanya tidak cocok dengan acara ini.');
    boards.push(festBoard(fest.id));
  } else if (raw.group) {
    const code = String(raw.group);
    const week = String(raw.week);
    if (!isGroup(code)) throw new Refusal('Grup ini tidak ada.', 404);
    if (week !== weekOf(now) && week !== weekOf(now - GRACE)) throw new Refusal('Lomba grup minggu itu sudah tutup.');
    if (!same(setup, groupRace(code, week))) throw new Refusal('Lombanya tidak cocok dengan lomba grup ini.');
    boards.push(groupBoard(code, week));
  } else if (official(setup)) boards.push(courseBoard(setup.course), weekBoard(setup.course, now));
  else throw new Refusal('Balapan ini tidak masuk papan juara.');

  await store.transaction(async (q) => {
    await limit(q, 'skor', ip, 600);
    if (raw.group && !(await q('select 1 from grup where kode = $1', [raw.group])).length) throw new Refusal('Grup ini tidak ada.', 404);
  });
  const race = replay({ setup, log });
  if (!race) throw new Refusal('Rekaman kayuhannya tidak sampai garis akhir.');

  const id = idOf(raw.secret);
  const name = publicName(raw.name, id);
  const look = checkLook(raw.look);
  look[3] = setup.kind;
  const run = race.result(name);
  return store.transaction(async (q) => {
    const list: Placing[] = [];
    for (const board of boards) {
      const [old] = await q('select waktu from skor where papan = $1 and pemain = $2', [board, id]);
      const fresh = !old || run.time < old.waktu;
      if (fresh) {
        await q(
          `insert into skor (papan, pemain, nama, waktu, rupa, jejak) values ($1, $2, $3, $4, $5, $6)
           on conflict (papan, pemain) do update set nama = excluded.nama, waktu = excluded.waktu, rupa = excluded.rupa, jejak = excluded.jejak, kapan = now()
           where excluded.waktu < skor.waktu`,
          [board, id, name, run.time, JSON.stringify(look), encodeRun(run)],
        );
      }
      list.push({ ...(await standing(q, board, id))!, fresh });
    }
    // One person has one name on every list, also when it was chosen after the first races.
    await q('update skor set nama = $2 where pemain = $1 and nama <> $2', [id, name]);
    await q('update warga set nama = $3 where pekan = $1 and pemain = $2 and nama <> $3', [weekOf(now), id, name]);
    let league: Earned | null = null;
    // The same strokes sent twice bring nothing.
    const [first] = await q("insert into batas values ($1, 1, now() + interval '8 days') on conflict do nothing returning kunci", [`kayuh:${digest(`${JSON.stringify(setup)}${log.join()}`).slice(0, 32)}`]);
    const rank = race.finish.filter((t, i) => i > 0 && t > 0 && t < race.finish[0]).length + 1;
    if (first) league = await earn(q, { id, name, kampung: isKampung(raw.kampung) ? raw.kampung : -1 }, racePoints(setup.level, rank), now);
    return { time: run.time, name, places: list, league };
  });
}

async function standing(q: Query, board: string, id: string): Promise<Placing | null> {
  const [me] = await q('select waktu, kapan from skor where papan = $1 and pemain = $2', [board, id]);
  if (!me) return null;
  const [n] = await q('select count(*)::int as total, (count(*) filter (where waktu < $2 or (waktu = $2 and kapan < $3)))::int as ahead from skor where papan = $1', [board, me.waktu, me.kapan]);
  const [next] = await q('select pemain, nama, waktu from skor where papan = $1 and (waktu < $2 or (waktu = $2 and kapan < $3)) and pemain <> $4 order by waktu desc, kapan desc limit 1', [board, me.waktu, me.kapan, id]);
  return { board, rank: n.ahead + 1, total: n.total, best: me.waktu, fresh: false, next: next ? { id: next.pemain, name: next.nama, by: me.waktu - next.waktu } : null };
}

export async function board(store: Store, name: string, me: string | null): Promise<{ lines: (Line & { at: number })[]; total: number; me: Placing | null }> {
  if (!isBoard(name)) throw new Refusal('Papan ini tidak ada.', 404);
  return store.transaction(async (q) => {
    const rows = await q('select pemain, nama, waktu, rupa, kapan from skor where papan = $1 order by waktu, kapan limit 50', [name]);
    const [n] = await q('select count(*)::int as total from skor where papan = $1', [name]);
    return {
      lines: rows.map((r) => ({ id: r.pemain, name: r.nama, time: r.waktu, look: r.rupa, at: +r.kapan })),
      total: n.total,
      me: me && /^[0-9a-f]{16}$/.test(me) ? await standing(q, name, me) : null,
    };
  });
}

/** The way that somebody took, to race against. */
export async function ghost(store: Store, name: string, id: string): Promise<{ run: string; look: number[]; name: string }> {
  if (!isBoard(name) || !/^[0-9a-f]{16}$/.test(id)) throw new Refusal('Bayangan ini tidak ada.', 404);
  const [row] = await store.transaction((q) => q('select jejak, rupa, nama from skor where papan = $1 and pemain = $2', [name, id]));
  if (!row) throw new Refusal('Bayangan ini tidak ada.', 404);
  return { run: row.jejak, look: row.rupa, name: row.nama };
}

/** The ways of several people: those closest to the player's own time, or a mixed lot for somebody new. */
export async function ghosts(store: Store, name: string, me: string | null, most: number): Promise<{ list: { id: string; run: string; look: number[]; name: string }[] }> {
  if (!isBoard(name)) throw new Refusal('Papan ini tidak ada.', 404);
  const own = me && /^[0-9a-f]{16}$/.test(me) ? me : '';
  const rows = await store.transaction(async (q) => {
    const [mine] = await q('select waktu from skor where papan = $1 and pemain = $2', [name, own]);
    return mine
      ? q('select pemain, jejak, rupa, nama from skor where papan = $1 and pemain <> $2 order by abs(waktu - $3::int) limit $4', [name, own, mine.waktu, most])
      : q('(select pemain, jejak, rupa, nama from skor where papan = $1 order by waktu limit 1) union (select pemain, jejak, rupa, nama from (select * from skor where papan = $1 order by waktu desc limit $2) as lambat)', [name, most - 1]);
  });
  return { list: rows.map((r) => ({ id: r.pemain, run: r.jejak, look: r.rupa, name: r.nama })) };
}
