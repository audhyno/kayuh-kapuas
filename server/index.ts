import http from 'node:http';
import { waitUntil } from '@vercel/functions';
import { IDLE, listen, transaction } from './db.ts';
import { routes } from './http.ts';
import { attach } from './socket.ts';

/** What the files in `api/` hand to Vercel. */
const all = routes({ transaction, listen });
export const score = all['/api/skor'];
export const list = all['/api/papan'];
export const ghost = all['/api/bayangan'];
export const league = all['/api/liga'];
export const people = all['/api/pemain'];
export const group = all['/api/grup'];
export const save = all['/api/simpan'];

export function sockets() {
  const server = http.createServer((_, res) => {
    res.statusCode = 426;
    res.end('WebSocket only');
  });
  attach(server, { transaction, listen }, { hold: waitUntil, settle: IDLE + 1000 });
  return server;
}
