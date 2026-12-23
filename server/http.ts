import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Store } from './db.ts';
import { group, makeGroup } from './groups.ts';
import { league, people } from './league.ts';
import { keepsake } from './saves.ts';
import { Refusal, board, ghost, ghosts, submit } from './scores.ts';

/** The lists are read again and again while somebody looks at them, so the network answers most of that. */
const SHARED = 'public, max-age=0, s-maxage=4';
const OWN = 'private, no-store';

type Handler = (req: IncomingMessage & { body?: unknown }, res: ServerResponse) => Promise<void>;

async function body(req: IncomingMessage & { body?: unknown }): Promise<any> {
  if (req.body && typeof req.body === 'object') return req.body;
  let text = '';
  for await (const part of req) {
    text += part;
    if (text.length > 60000) throw new Refusal('Kirimannya terlalu besar.', 413);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Refusal('Kirimannya tidak terbaca.');
  }
}

export const address = (req: IncomingMessage) => String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'local');

const handler = (methods: string, answer: (req: IncomingMessage, url: URL) => Promise<{ data: unknown; cache?: string }>): Handler => async (req, res) => {
  const send = (status: number, data: unknown, cache = 'no-store') => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    res.end(JSON.stringify(data));
  };
  try {
    if (!methods.includes(req.method ?? '?')) throw new Refusal('Cara ini tidak didukung.', 405);
    const { data, cache } = await answer(req, new URL(req.url ?? '/', 'http://x'));
    send(200, data, cache);
  } catch (e) {
    if (e instanceof Refusal) return send(e.status, { error: e.message });
    console.error(e);
    send(503, { error: 'Server bermasalah. Coba lagi sebentar.' });
  }
};

export const routes = (store: Store): Record<string, Handler> => ({
  '/api/skor': handler('POST', async (req) => ({ data: await submit(store, await body(req), address(req)) })),
  '/api/papan': handler('GET', async (_, url) => {
    const me = url.searchParams.get('me');
    // The list is the same for everyone, so the network may keep it for a moment. Somebody's own place is not.
    return { data: await board(store, url.searchParams.get('p') ?? '', me), cache: me ? OWN : SHARED };
  }),
  '/api/bayangan': handler('GET', async (_, url) => {
    const p = url.searchParams.get('p') ?? '';
    const id = url.searchParams.get('id');
    if (id) return { data: await ghost(store, p, id), cache: 'public, max-age=0, s-maxage=60' };
    return { data: await ghosts(store, p, url.searchParams.get('me'), 6) };
  }),
  '/api/liga': handler('GET', async (_, url) => {
    const me = url.searchParams.get('me');
    const k = url.searchParams.get('k');
    return { data: await league(store, me, k === null ? null : Number(k)), cache: me ? OWN : SHARED };
  }),
  '/api/pemain': handler('GET', async (_, url) => {
    const me = url.searchParams.get('me');
    return { data: await people(store, me), cache: me ? OWN : SHARED };
  }),
  '/api/grup': handler('GET POST', async (req, url) => {
    if (req.method === 'POST') return { data: await makeGroup(store, await body(req), address(req)) };
    return { data: await group(store, url.searchParams.get('k') ?? '') };
  }),
  '/api/simpan': handler('POST', async (req) => ({ data: await keepsake(store, await body(req), address(req)) })),
});
