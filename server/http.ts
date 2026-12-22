import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Store } from './db.ts';
import { Refusal, board, ghost, submit } from './scores.ts';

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

const handler = (method: string, answer: (req: IncomingMessage, url: URL) => Promise<{ data: unknown; cache?: string }>): Handler => async (req, res) => {
  const send = (status: number, data: unknown, cache = 'no-store') => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    res.end(JSON.stringify(data));
  };
  try {
    if (req.method !== method) throw new Refusal('Cara ini tidak didukung.', 405);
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
    return { data: await board(store, url.searchParams.get('p') ?? '', me), cache: me ? 'private, max-age=5' : 'public, max-age=0, s-maxage=10, stale-while-revalidate=60' };
  }),
  '/api/bayangan': handler('GET', async (_, url) => ({ data: await ghost(store, url.searchParams.get('p') ?? '', url.searchParams.get('id') ?? ''), cache: 'public, max-age=0, s-maxage=60' })),
});
