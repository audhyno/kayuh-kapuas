import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { CHANNEL, type Store } from './db.ts';
import { routes } from './http.ts';
import { SCHEMA } from './schema.ts';
import { attach } from './socket.ts';

/** Postgres in memory, for tests and for the server on this computer. */
export async function memory(): Promise<Store & { db: PGlite }> {
  const db = await PGlite.create();
  await db.exec(SCHEMA);
  return {
    db,
    transaction: (work) => db.transaction((t) => work(async (sql, values) => (await t.query<Record<string, any>>(sql, values as any[])).rows)),
    listen: (hear) => {
      void db.listen(CHANNEL, (text) => void Promise.resolve(hear(JSON.parse(text))).catch(console.error));
      return () => {};
    },
  };
}

/** Puts the whole server behind a web server that already runs, such as Vite. */
export async function mount(server: Server, use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void) {
  const store = await memory();
  const all = routes(store);
  const wss = attach(null, store);
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://x').pathname === '/api/ws') wss.accept(req, socket, head);
  });
  use((req, res, next) => {
    const handler = all[new URL(req.url ?? '/', 'http://x').pathname];
    if (handler) void handler(req, res);
    else next();
  });
  return { store, wss };
}
