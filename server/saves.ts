import type { Store } from './db.ts';
import { Refusal, digest, limit } from './scores.ts';

const MOST = 30000;

/**
 * Progress that a player wants to take along to another phone. It lies here under the fingerprint of a code
 * that only the player has, so nobody can look up whose it is.
 * With `data` it is written down, with `data: null` forgotten, and without `data` read.
 */
export function keepsake(store: Store, raw: { code?: unknown; data?: any }, ip: string): Promise<{ data?: unknown; at?: number }> {
  const code = typeof raw?.code === 'string' ? raw.code.toUpperCase().replace(/[^A-Z]/g, '') : '';
  if (!/^[A-HJ-NPR-Z]{12}$/.test(code)) throw new Refusal('Kodenya dua belas huruf. Periksa lagi.');
  const key = digest(`simpan:${code}`);
  return store.transaction(async (q) => {
    if (raw.data === null) {
      await q('delete from simpan where kunci = $1', [key]);
      return {};
    }
    if (raw.data !== undefined) {
      const text = JSON.stringify(raw.data);
      if (typeof raw.data !== 'object' || raw.data.v !== 2 || text.length > MOST) throw new Refusal('Simpanannya rusak atau terlalu besar.');
      await limit(q, 'simpan', ip, 2000);
      const [row] = await q('insert into simpan (kunci, data) values ($1, $2) on conflict (kunci) do update set data = excluded.data, diubah = now() returning diubah', [key, text]);
      return { at: +row.diubah };
    }
    await limit(q, 'buka', ip, 2000);
    const [row] = await q('select data, diubah from simpan where kunci = $1', [key]);
    if (!row) throw new Refusal('Kode ini tidak ada. Periksa lagi hurufnya.', 404);
    return { data: row.data, at: +row.diubah };
  });
}
