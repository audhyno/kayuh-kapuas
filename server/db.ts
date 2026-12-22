import pg from 'pg';

export type Query = (sql: string, values?: unknown[]) => Promise<Record<string, any>[]>;
export interface Store {
  /** Runs `work` in one transaction. */
  transaction: <T>(work: (q: Query) => Promise<T>) => Promise<T>;
  /** Hears what other servers announce. Returns a check that repairs a connection that went quiet. */
  listen: (hear: (message: any) => void | Promise<void>) => () => void | Promise<void>;
}
export const CHANNEL = 'kayuh';

/*
 * Vercel freezes a server when nobody uses it. A connection that is held at that moment may die without a word,
 * so every step has a time limit, and connections that do not answer are thrown away instead of waited for.
 */
const ANSWER = 5000;
const STALE = 8000;
export const IDLE = 4000;

let pool: pg.Pool | null = null;
function connections(): pg.Pool {
  if (pool) return pool;
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 6, idleTimeoutMillis: IDLE, connectionTimeoutMillis: 8000, query_timeout: ANSWER });
  // Without this a dropped idle connection would take the server down.
  pool.on('error', (e) => console.error('Idle connection lost:', e.message));
  return pool;
}

type Client = pg.PoolClient & { used?: number };
const BEGIN = "begin; set local idle_in_transaction_session_timeout = '5s'; set local lock_timeout = '3s'";

function within<T>(job: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([job, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('The database does not answer')), ms)))]).finally(() => clearTimeout(timer));
}

async function take(): Promise<Client> {
  for (let attempt = 1; ; attempt++) {
    const c: Client = await connections().connect();
    if (c.used && Date.now() - c.used > STALE) {
      // Older than the idle limit: this server was frozen in between.
      c.release(true);
      attempt--;
      continue;
    }
    try {
      await within(c.query(BEGIN), c.used ? 1500 : ANSWER);
      return c;
    } catch (e) {
      c.release(true);
      if (attempt > 5) throw e;
    }
  }
}

export const transaction: Store['transaction'] = async (work) => {
  const c = await take();
  let broken = false;
  try {
    const result = await work(async (sql, values) => {
      try {
        return (await c.query(sql, values as any[])).rows;
      } catch (e) {
        // An error without an SQL code means that the connection is the problem.
        if (!/^[0-9A-Z]{5}$/.test((e as { code?: string }).code ?? '')) broken = true;
        throw e;
      }
    });
    await c.query('commit').catch((e) => {
      broken = true;
      throw e;
    });
    return result;
  } catch (e) {
    if (!broken) await c.query('rollback').catch(() => (broken = true));
    throw e;
  } finally {
    c.used = Date.now();
    c.release(broken);
  }
};

/** LISTEN needs a connection of its own, straight to Postgres instead of through the pooler. */
export const listen: Store['listen'] = (hear) => {
  let wait = 500;
  let now: pg.Client | null = null;
  let last = 0;
  let fail: () => void = () => {};
  const connect = async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, keepAlive: true, connectionTimeoutMillis: 8000 });
    let dead = false;
    const again = () => {
      if (dead) return;
      dead = true;
      if (now === c) now = null;
      c.end().catch(() => {});
      setTimeout(connect, wait);
      wait = Math.min(Math.max(wait, 250) * 2, 10000);
    };
    c.on('error', again);
    c.on('end', again);
    c.on('notification', (n) => void Promise.resolve(hear(JSON.parse(n.payload!))).catch(console.error));
    try {
      await c.connect();
      await c.query(`listen ${CHANNEL}`);
      wait = 500;
      now = c;
      last = Date.now();
      fail = again;
      await hear('again');
    } catch (e) {
      console.error('LISTEN failed:', (e as Error).message);
      again();
    }
  };
  void connect();
  return async () => {
    const quiet = Date.now() - last;
    if (!now || quiet < 15000) return;
    last = Date.now();
    if (quiet > 60000) {
      wait = 0;
      return fail();
    }
    try {
      await within(now.query('select 1'), 4000);
    } catch (e) {
      console.error((e as Error).message);
      fail();
    }
  };
};
