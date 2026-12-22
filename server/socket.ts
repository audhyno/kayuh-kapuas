import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { PHRASES, runner } from '../src/sim/lobby.ts';
import { CHANNEL, type Store } from './db.ts';
import { address } from './http.ts';
import { checkLook, publicName } from './names.ts';
import { advance, arrive, begin, choose, due, find, here, join, makeRoom, ready, remove, view, type Room } from './room.ts';
import { Refusal, SIM, limit } from './scores.ts';

/** Letters that nobody mixes up when a code is read aloud. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const token = (n: number) => randomBytes(n).toString('base64url');

/** A boat on the way: seat, then the numbers of `News`. */
type Spot = number[];

interface Link extends WebSocket {
  id?: string;
  code?: string;
  link: string;
  alive: number;
  budget: number;
  since: number;
  ip: string;
}
interface Hall {
  room: Room;
  links: Set<Link>;
  timer: NodeJS.Timeout | null;
  /** Newest place of each boat since the last round. */
  spots: Map<number, Spot>;
  flush: NodeJS.Timeout | null;
  busy: boolean;
  far: Map<number, Spot>;
}

interface Options {
  /** Asks the host to wait for a promise before it freezes the server. */
  hold?: (job: Promise<unknown>) => void;
  /** Time for database connections to close after the last player left. */
  settle?: number;
  beat?: number;
}

/**
 * Connects the players. Each server holds its own sockets; Postgres keeps the rooms and passes changes on to
 * other servers. Places of boats go straight to everybody on this server, and to others only when somebody is there.
 */
export function attach(server: Server | null, store: Store, { hold = () => {}, settle = 0, beat = 4000 }: Options = {}) {
  /** Tells this server's own messages from those of others. */
  const SERVER = randomUUID().slice(0, 8);
  const wss = new WebSocketServer(server ? { server, maxPayload: 16000 } : { noServer: true, maxPayload: 16000 });
  const halls = new Map<string, Hall>();
  const send = (s: Link, m: unknown) => {
    if (s.readyState === 1) s.send(typeof m === 'string' ? m : JSON.stringify(m));
  };
  const cast = (h: Hall, m: unknown, except?: Link) => {
    const text = JSON.stringify(m);
    for (const s of h.links) if (s !== except) send(s, text);
  };
  const report = (e: unknown) => {
    if (!(e instanceof Refusal)) console.error(e);
  };
  const announce = (m: object) => store.transaction((q) => q('select pg_notify($1, $2)', [CHANNEL, JSON.stringify({ ...m, from: SERVER })]));

  function show(h: Hall) {
    const now = Date.now();
    cast(h, { t: 'room', r: view(h.room), now });
    plan(h);
  }
  function plan(h: Hall, least = 30) {
    if (h.timer) clearTimeout(h.timer);
    h.timer = null;
    const at = due(h.room);
    if (at === null || !h.links.size) return;
    const { code } = h.room;
    h.timer = setTimeout(async () => {
      h.timer = null;
      await change(code, () => false).catch(report);
      // Another server was first, or the database is out of reach for a moment.
      if (!h.timer && halls.get(code) === h) plan(h, 500);
    }, Math.max(least, at - Date.now() + 15 + Math.random() * 40));
  }
  function apply(code: string, room: Room) {
    const h = halls.get(code);
    if (!h || room.rev < h.room.rev) return;
    h.room = room;
    for (const s of h.links) {
      if (find(room, s.id!)) continue;
      send(s, { t: 'out', text: 'Kamu sudah keluar dari ruang ini.' });
      s.close(4003);
    }
    show(h);
  }

  /** Changes a room in one transaction. `work` returns false when it changed nothing; what time did is kept anyway. */
  async function change(code: string, work: (r: Room) => unknown): Promise<unknown> {
    const done = await store.transaction(async (q) => {
      const [row] = await q('select data from ruang where kode = $1 for update', [code]);
      if (!row) throw Object.assign(new Refusal('Ruang ini tidak ada atau sudah ditutup. Periksa kodenya, atau buat ruang baru.', 404));
      const r: Room = row.data;
      const moved = advance(r, Date.now());
      const result = await work(r);
      if (result === false && !moved) return null;
      r.rev++;
      await q('update ruang set data = $2, umum = $3, isi = $4, diubah = now() where kode = $1', [code, JSON.stringify(r), r.open, here(r).length]);
      await q('select pg_notify($1, $2)', [CHANNEL, JSON.stringify({ t: 'room', code, from: SERVER })]);
      return { r, result };
    });
    if (done) apply(code, done.r);
    return done?.result;
  }
  const load = (code: string) => store.transaction(async (q) => (await q('select data from ruang where kode = $1', [code]))[0]?.data as Room | undefined);

  const check = store.listen(async (m) => {
    if (m === 'again') {
      // The connection was gone for a while: look at every room once more.
      for (const code of halls.keys()) {
        const r = await load(code);
        if (r) apply(code, r);
      }
      return;
    }
    const h = halls.get(m.code);
    if (!h || m.from === SERVER) return;
    if (m.t === 'room') {
      const r = await load(m.code);
      if (r) apply(m.code, r);
    } else if (m.t === 'say') cast(h, m.m);
  });

  /** Passes the places of boats on, a few times a second and all together. */
  function relay(h: Hall) {
    h.flush = null;
    if (!h.spots.size) return;
    const list = [...h.spots.values()];
    h.spots.clear();
    cast(h, { t: 'pos', d: list });
    if (!h.room.members.some((m) => m.gone === null && !m.link.startsWith(SERVER))) return;
    for (const p of list) h.far.set(p[0], p);
    if (h.busy) return;
    h.busy = true;
    void (async () => {
      while (h.far.size) {
        const d = [...h.far.values()];
        h.far.clear();
        await announce({ t: 'say', code: h.room.code, m: { t: 'pos', d } });
      }
    })()
      .catch(report)
      .finally(() => (h.busy = false));
  }
  function move(s: Link, raw: unknown) {
    const h = halls.get(s.code!);
    const heat = h?.room.heat;
    if (!h || !heat || h.room.stage !== 'balap' || !Array.isArray(raw) || raw.length > 8) return;
    const runs = runner(h.room, (id) => find(h.room, id)?.gone === null) === s.id;
    for (const p of raw) {
      if (!Array.isArray(p) || p.length !== 10 || !p.every((v) => typeof v === 'number' && Math.abs(v) < 1e5)) return;
      const seat = heat.seats[p[0]];
      if (!seat || (seat.id !== s.id && !(seat.id === null && runs))) continue;
      h.spots.set(p[0], p);
    }
    h.flush ??= setTimeout(() => relay(h), 45);
  }

  async function enter(s: Link, m: any) {
    if (m.v !== SIM) throw new Refusal('Game-nya sudah diperbarui. Muat ulang halaman, lalu masuk lagi.', 409);
    let code = String(m.code ?? '').toUpperCase().slice(0, 6);
    const name = publicName(m.name);
    const look = checkLook(m.look);
    if (m.t === 'quick' || m.t === 'make') {
      code = await store.transaction(async (q) => {
        if (m.t === 'quick') {
          const [open] = await q("select kode from ruang where umum and isi between 1 and 7 and diubah > now() - interval '5 minutes' order by isi desc, diubah desc limit 1 for update skip locked");
          if (open) return open.kode;
        }
        await limit(q, 'ruang', s.ip, 60);
        await q("delete from ruang where diubah < now() - interval '1 day'");
        await q('delete from batas where habis < now()');
        for (;;) {
          const next = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
          const made = await q('insert into ruang (kode, data, umum) values ($1, $2, $3) on conflict do nothing returning kode', [next, JSON.stringify(makeRoom(next, m.t === 'quick')), m.t === 'quick']);
          if (made.length) return next;
        }
      });
    }
    s.link = `${SERVER}.${token(6)}`;
    let id = '';
    let secret = '';
    let room!: Room;
    await change(code, (r) => {
      let me = m.id && m.secret ? find(r, String(m.id)) : undefined;
      if (me && me.secret !== m.secret) me = undefined;
      if (!me) {
        if (m.id) throw new Refusal('Kamu sudah tidak ada di ruang ini. Masuk lagi, ya.', 410);
        me = { id: token(6), secret: token(18), name, look, points: 0, wins: 0, link: '', gone: null };
        join(r, me, Date.now());
      }
      me.gone = null;
      me.link = s.link;
      ({ id, secret } = me);
      room = r;
    });
    s.id = id;
    s.code = code;
    if (s.readyState !== 1) return leave(s);
    let h = halls.get(code);
    if (!h) halls.set(code, (h = { room, links: new Set(), timer: null, spots: new Map(), flush: null, busy: false, far: new Map() }));
    if (h.room.rev < room.rev) h.room = room;
    h.links.add(s);
    send(s, { t: 'in', id, secret, r: view(h.room), now: Date.now() });
    plan(h);
  }

  async function leave(s: Link) {
    const { code, id } = s;
    if (!code || !id) return;
    const h = halls.get(code);
    if (h) {
      h.links.delete(s);
      if (!h.links.size) {
        if (h.timer) clearTimeout(h.timer);
        halls.delete(code);
      }
    }
    await change(code, (r) => {
      const me = find(r, id);
      // Somebody who came back on a new connection is still here.
      if (!me || me.link !== s.link) return false;
      me.gone = Date.now();
    });
  }

  const deeds: Record<string, (s: Link, m: any) => Promise<unknown>> = {
    set: (s, m) => change(s.code!, (r) => choose(r, s.id!, m.c ?? {})),
    go: (s) => change(s.code!, (r) => (r.host === s.id && !r.open ? begin(r, Date.now()) : false)),
    ready: (s, m) => change(s.code!, (r) => ready(r, s.id!, Number(m.no), Date.now())),
    done: (s, m) => change(s.code!, (r) => arrive(r, s.id!, Number(m.no), Number(m.i), Number(m.w), Date.now())),
    look: (s, m) =>
      change(s.code!, (r) => {
        const me = find(r, s.id!)!;
        me.look = checkLook(m.look);
        me.name = publicName(m.name);
      }),
    kick: (s, m) =>
      change(s.code!, (r) => {
        if (r.host !== s.id || r.open || m.id === s.id || !find(r, String(m.id))) return false;
        remove(r, String(m.id), Date.now());
      }),
    leave: (s) => change(s.code!, (r) => remove(r, s.id!, Date.now())),
    say: async (s, m) => {
      const h = halls.get(s.code!)!;
      if (!Number.isInteger(m.k) || !PHRASES[m.k]) return;
      const word = { t: 'say', id: s.id, k: m.k };
      cast(h, word);
      if (h.room.members.some((x) => x.gone === null && !x.link.startsWith(SERVER))) await announce({ t: 'say', code: s.code, m: word });
    },
  };

  // Vercel does not tell when a phone loses its signal, so everyone is asked now and then.
  let last = Date.now();
  const clock = setInterval(() => {
    const now = Date.now();
    const frozen = now - last > beat * 2;
    last = now;
    for (const s of wss.clients as Set<Link>) {
      if (frozen) s.alive = now;
      if (now - s.alive > beat * 2.5) s.terminate();
      else s.ping();
    }
  }, beat);
  clock.unref();
  wss.on('close', () => clearInterval(clock));

  wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
    const s = socket as Link;
    void check();
    s.link = '';
    s.alive = s.since = Date.now();
    s.budget = 90;
    s.ip = address(req);
    let queue: Promise<unknown> = Promise.resolve();
    s.on('pong', () => (s.alive = Date.now()));
    s.on('error', () => {});
    s.on('message', (data) => {
      const now = (s.alive = Date.now());
      s.budget = Math.min(90, s.budget + (now - s.since) * 0.03);
      s.since = now;
      if (--s.budget < 0) return;
      let m: any;
      try {
        m = JSON.parse(String(data));
      } catch {
        return;
      }
      if (m?.t === 'clock') {
        void check();
        return send(s, { t: 'clock', c: m.c, now });
      }
      if (m?.t === 'pos') return move(s, m.d);
      queue = queue.then(async () => {
        try {
          if (m?.t === 'join' || m?.t === 'make' || m?.t === 'quick') {
            if (!s.id) await enter(s, m);
          } else if (s.id && halls.has(s.code!) && Object.hasOwn(deeds, m?.t)) await deeds[m.t](s, m);
        } catch (e) {
          report(e);
          const known = e instanceof Refusal;
          send(s, { t: 'error', text: known ? e.message : 'Server bermasalah. Coba lagi sebentar.', entry: !s.id, later: !known });
        }
      });
    });
    hold(
      new Promise<void>((over) => {
        s.on('close', () => {
          queue = queue
            .then(() => leave(s))
            .catch(report)
            .then(async () => {
              if (settle && !wss.clients.size) await new Promise((ok) => setTimeout(ok, settle));
            })
            .finally(over);
        });
      }),
    );
  });
  return Object.assign(wss, { accept: (req: IncomingMessage, socket: Duplex, head: Buffer) => wss.handleUpgrade(req, socket, head, (s) => wss.emit('connection', s, req)) });
}
