import { DAY_MOST, isKampung, type League, type People } from '../src/league.ts';
import { dayOf, weekOf } from '../src/sim/boards.ts';
import type { Query, Store } from './db.ts';

export interface Earned {
  k: number;
  /** What this race added; less than it was worth once the day is full. */
  added: number;
  today: number;
  week: number;
}

/**
 * Adds points for somebody and for their kampung. Whoever moves house does so from the next week on.
 * A kampung of -1 means that none was chosen yet: the points count for the person, and go along to the first kampung.
 */
export async function earn(q: Query, who: { id: string; name: string; kampung: number }, points: number, now: number): Promise<Earned> {
  const day = dayOf(now);
  const [old] = await q('select hari, hari_poin from warga where pekan = $1 and pemain = $2 for update', [weekOf(now), who.id]);
  const before = old?.hari === day ? old.hari_poin : 0;
  const [row] = await q(
    `insert into warga as w (pekan, pemain, kampung, nama, poin, hari, hari_poin) values ($1, $2, $3, $4, least($5::int, $7::int), $6, least($5::int, $7::int))
     on conflict (pekan, pemain) do update set
       nama = excluded.nama,
       kampung = case when w.kampung < 0 then excluded.kampung else w.kampung end,
       poin = w.poin + least(excluded.poin, $7::int - case when w.hari = excluded.hari then w.hari_poin else 0 end),
       hari_poin = least($7::int, excluded.poin + case when w.hari = excluded.hari then w.hari_poin else 0 end),
       hari = excluded.hari
     returning kampung, poin, hari_poin`,
    [weekOf(now), who.id, who.kampung, who.name, Math.round(points), day, DAY_MOST],
  );
  return { k: row.kampung, added: Math.max(0, row.hari_poin - before), today: row.hari_poin, week: row.poin };
}

const teams = (q: Query, week: string) => q('select kampung as k, sum(poin)::int as points, count(*)::int as people from warga where pekan = $1 and kampung >= 0 group by kampung order by points desc, k', [week]) as Promise<League['teams']>;

export function league(store: Store, me: string | null, ask: number | null, now = Date.now()): Promise<League> {
  const week = weekOf(now);
  const before = weekOf(now - 7 * 864e5);
  const id = me && /^[0-9a-f]{16}$/.test(me) ? me : null;
  return store.transaction(async (q) => {
    const list = await teams(q, week);
    const [last] = await teams(q, before);
    const mine = id ? await q('select pekan, kampung, poin, hari, hari_poin from warga where pemain = $1 and pekan in ($2, $3)', [id, week, before]) : [];
    const own = mine.find((m) => m.pekan === week);
    const old = mine.find((m) => m.pekan === before);
    const k = isKampung(ask) ? ask : isKampung(own?.kampung) ? own.kampung : (list[0]?.k ?? null);
    const top = k === null ? [] : await q('select pemain as id, nama as name, poin as points from warga where pekan = $1 and kampung = $2 order by poin desc, pemain limit 10', [week, k]);
    return {
      week,
      teams: list,
      top: top as League['top'],
      me: own ? { k: own.kampung, points: own.poin, today: own.hari === dayOf(now) ? own.hari_poin : 0 } : null,
      last: last ? { week: before, k: last.k, points: last.points, mine: old ? { k: old.kampung, points: old.poin } : null } : null,
    };
  });
}

/** Everybody who finished a race this week, with or without a kampung. */
export function people(store: Store, me: string | null, now = Date.now()): Promise<People> {
  const week = weekOf(now);
  return store.transaction(async (q) => {
    const lines = (await q('select pemain as id, nama as name, poin as points, kampung as k from warga where pekan = $1 order by poin desc, pemain limit 50', [week])) as People['lines'];
    const [n] = await q('select count(*)::int as total from warga where pekan = $1', [week]);
    const [own] = me && /^[0-9a-f]{16}$/.test(me) ? await q('select poin from warga where pekan = $1 and pemain = $2', [week, me]) : [];
    const [ahead] = own ? await q('select count(*)::int as n from warga where pekan = $1 and (poin > $2 or (poin = $2 and pemain < $3))', [week, own.poin, me]) : [];
    return { week, lines, total: n.total, me: own ? { rank: ahead.n + 1, points: own.poin } : null };
  });
}
