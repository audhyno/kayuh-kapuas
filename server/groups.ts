import { randomInt } from 'node:crypto';
import { groupBoard, isGroup, weekOf } from '../src/sim/boards.ts';
import type { Store } from './db.ts';
import { groupName } from './names.ts';
import { Refusal, limit } from './scores.ts';

/** Letters that nobody mixes up when a code is read aloud. */
export const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const word = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** A group has one link for ever, and another race every week. */
export function makeGroup(store: Store, raw: { name?: unknown }, ip: string): Promise<{ code: string; name: string }> {
  const name = groupName(raw?.name);
  if (!name) throw new Refusal('Kasih nama grupnya dulu, dua huruf atau lebih, tanpa tautan atau kata kasar.');
  return store.transaction(async (q) => {
    await limit(q, 'grup', ip, 30);
    for (;;) {
      const [made] = await q('insert into grup (kode, nama) values ($1, $2) on conflict do nothing returning kode', [word(5), name]);
      if (made) return { code: made.kode, name };
    }
  });
}

export function group(store: Store, raw: string, now = Date.now()): Promise<{ code: string; name: string; last: { name: string; time: number; total: number } | null }> {
  const code = raw.toUpperCase();
  return store.transaction(async (q) => {
    const [row] = isGroup(code) ? await q('select nama from grup where kode = $1', [code]) : [];
    if (!row) throw new Refusal('Grup ini tidak ada. Periksa lagi tautannya.', 404);
    const board = groupBoard(code, weekOf(now - 7 * 864e5));
    const [best] = await q('select nama as name, waktu as time, (select count(*)::int from skor where papan = $1) as total from skor where papan = $1 order by waktu, kapan limit 1', [board]);
    return { code, name: row.nama, last: (best as { name: string; time: number; total: number }) ?? null };
  });
}
