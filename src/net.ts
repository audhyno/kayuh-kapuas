import type { League, People } from './league.ts';
import type { Line, Placing } from './sim/boards.ts';
import type { RoomView } from './sim/lobby.ts';
import type { Earned } from '../server/league.ts';
import type { Entry } from '../server/scores.ts';
import { save, saved } from './store.ts';

export const SIM: string = __SIM__;

export class NetError extends Error {
  /** 0 when the server could not be reached at all. */
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function ask<T>(path: string, data?: unknown): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api/${path}`, { ...(data ? { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } } : {}), signal: AbortSignal.timeout(15000) });
  } catch {
    throw new NetError('Belum tersambung ke internet.', 0);
  }
  const body = await answer.json().catch(() => null);
  if (!answer.ok || !body) throw new NetError(body?.error ?? 'Server bermasalah. Coba lagi sebentar.', answer.status);
  return body as T;
}

let id: Promise<string> | null = null;
/** Another player took over this browser: the id has to be worked out again. */
export const newId = () => (id = null);
/** The public id that belongs to this browser's secret. */
export const myId = () =>
  (id ??= crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(`kayuh:${saved.secret}`))
    .then((b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16))
    .catch(() => ''));

export interface Board {
  /** `at` is when the time was set. */
  lines: (Line & { at?: number })[];
  total: number;
  me: Placing | null;
}
export async function board(name: string): Promise<Board> {
  const list = await ask<Board>(`papan?p=${encodeURIComponent(name)}`);
  const me = await myId();
  const i = list.lines.findIndex((l) => l.id === me);
  // Only those below the list have to ask for their own place.
  if (i < 0 && list.total > list.lines.length && me) return ask<Board>(`papan?p=${encodeURIComponent(name)}&me=${me}`);
  return list;
}
export const ghost = (name: string, who: string) => ask<{ run: string; look: number[]; name: string }>(`bayangan?p=${encodeURIComponent(name)}&id=${who}`);

export interface Shade {
  id: string;
  run: string;
  look: number[];
  name: string;
}
/** A handful of people to race against, close to the own time. */
export const ghosts = async (name: string) => (await ask<{ list: Shade[] }>(`bayangan?p=${encodeURIComponent(name)}&me=${await myId()}`)).list;
export const league = async (k: number | null) => ask<League>(`liga?me=${await myId()}${k === null ? '' : `&k=${k}`}`);
/** Everybody who finished a race this week. */
export async function people(): Promise<People> {
  const list = await ask<People>('pemain');
  const me = await myId();
  if (me && list.total > list.lines.length && !list.lines.some((l) => l.id === me)) return ask<People>(`pemain?me=${me}`);
  return list;
}
export interface Group {
  code: string;
  name: string;
  /** Winner of last week. */
  last?: { name: string; time: number; total: number } | null;
}
export const group = (code: string) => ask<Group>(`grup?k=${encodeURIComponent(code)}`);
export const makeGroup = (name: string) => ask<Group>('grup', { name });

export type Sent = { time: number; name: string; places: Placing[]; league: Earned | null };
const send = (e: Entry) => ask<Sent>('skor', { ...e, secret: saved.secret, name: saved.name, look: saved.look, kampung: saved.kampung });

/** Sends a race to the leaderboard. Without a connection it waits in this browser for the next time. */
export async function submit(e: Entry): Promise<Sent> {
  try {
    return await send({ ...e, v: SIM });
  } catch (error) {
    if (error instanceof NetError && (error.status === 0 || error.status >= 429)) save({ queue: [...saved.queue, { ...e, v: SIM }].slice(-6) });
    throw error;
  }
}

let busy = false;
/** Sends what is still waiting. */
export async function flush() {
  if (busy || !saved.queue.length || !navigator.onLine) return;
  busy = true;
  try {
    while (saved.queue.length) {
      try {
        await send(saved.queue[0]);
      } catch (error) {
        if (error instanceof NetError && (error.status === 0 || error.status >= 429)) break;
      }
      save({ queue: saved.queue.slice(1) });
    }
  } finally {
    busy = false;
  }
}

/* ---------- Rooms ---------- */

type Hooks = {
  room: () => void;
  pos: (list: number[][]) => void;
  /** Something that the other person in the boat did, and when. */
  beat: (no: number, deed: number, time: number) => void;
  say: (id: string, phrase: number) => void;
  /** The room is gone, or could not be entered. */
  out: (text: string) => void;
  note: (text: string) => void;
  line: (up: boolean) => void;
};

/**
 * Connection to a room. It repairs itself: phones change networks without telling, and the server ends every
 * connection after five minutes, so a new one is opened before that happens.
 */
export class Link {
  room: RoomView | null = null;
  id = '';
  private secret = '';
  private socket: WebSocket | null = null;
  private opening: WebSocket | null = null;
  private wait = 400;
  private asked = 0;
  private timer = 0;
  private best = Infinity;
  /** Server clock minus the clock of this device. */
  private offset = 0;
  /** Milliseconds there and back. */
  ping = 0;
  private readonly hooks: Hooks;
  /** Says when a change of connection would hurt. */
  busy: () => boolean = () => false;

  constructor(hooks: Hooks) {
    this.hooks = hooks;
    setInterval(() => this.check(), 3000);
    addEventListener('online', () => this.check());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.check();
    });
  }

  get active() {
    return !!this.room;
  }
  now() {
    return Date.now() + this.offset;
  }

  enter(how: { t: 'make'; duo?: boolean } | { t: 'quick' } | { t: 'join'; code: string }) {
    this.leave();
    this.best = Infinity;
    this.open(how);
  }

  private hello(how: object) {
    return JSON.stringify({ v: SIM, name: saved.name, look: saved.look, who: saved.secret, kampung: saved.kampung, ...how });
  }

  private open(how?: object) {
    const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`);
    this.opening = s;
    let inside = false;
    const slow = setTimeout(() => s.close(), 12000);
    s.onopen = () => {
      for (let i = 0; i < 3; i++) setTimeout(() => s.readyState === 1 && s.send(JSON.stringify({ t: 'clock', c: Date.now() })), i * 180);
      s.send(this.hello(how ?? { t: 'join', code: this.room!.code, id: this.id, secret: this.secret }));
    };
    s.onmessage = (e) => {
      const m = JSON.parse(e.data as string);
      if (m.t === 'clock') {
        const trip = Date.now() - m.c;
        this.asked = 0;
        this.ping = trip;
        // The quickest answer knows the time best. Old measurements lose their weight.
        this.best = Math.min(this.best * 1.15, this.best + 30);
        if (trip <= this.best) {
          this.best = trip;
          this.offset = m.now + trip / 2 - Date.now();
        }
        return;
      }
      if (m.t === 'in') {
        inside = true;
        clearTimeout(slow);
        const old = this.socket;
        this.socket = s;
        this.opening = null;
        ({ id: this.id, secret: this.secret } = m);
        this.wait = 400;
        this.asked = 0;
        if (old && old !== s) {
          old.onclose = old.onmessage = null;
          old.close();
        }
        this.renew();
        this.hooks.line(true);
      }
      if (m.r) {
        this.room = m.r;
        if (this.best === Infinity) this.offset = m.now - Date.now();
        this.hooks.room();
      } else if (m.t === 'pos') this.hooks.pos(m.d);
      else if (m.t === 'beat') this.hooks.beat(m.no, m.k, m.w);
      else if (m.t === 'say') this.hooks.say(m.id, m.k);
      else if (m.t === 'out' || (m.t === 'error' && m.entry && !(m.later && this.room))) {
        this.drop(s);
        this.hooks.out(m.text);
      } else if (m.t === 'error' && m.entry) s.close();
      else if (m.t === 'error') this.hooks.note(m.text);
    };
    s.onclose = () => {
      clearTimeout(slow);
      if (this.opening === s) this.opening = null;
      if (inside && this.socket !== s) return;
      if (this.socket === s) this.socket = null;
      if (!this.room) {
        this.hooks.out('Belum bisa tersambung. Periksa internet, lalu coba lagi.');
        return;
      }
      if (!this.socket) this.hooks.line(false);
      setTimeout(() => {
        if (this.room && !this.socket && !this.opening) this.open();
      }, this.wait);
      this.wait = Math.min(this.wait * 1.8, 6000);
    };
  }

  /** Opens the next connection before the server closes this one, if possible not in the middle of a race. */
  private renew() {
    clearTimeout(this.timer);
    const since = Date.now();
    const next = () => {
      if (!this.room) return;
      if (this.busy() && Date.now() - since < 270000) this.timer = window.setTimeout(next, 2000);
      else this.open();
    };
    this.timer = window.setTimeout(next, 150000);
  }

  private check() {
    const s = this.socket;
    if (!s || !this.room) return;
    if (this.asked && Date.now() - this.asked > 6000) {
      // No answer: this connection is dead, even if the browser does not know yet.
      this.asked = 0;
      this.socket = null;
      s.onclose = s.onmessage = null;
      s.close();
      this.hooks.line(false);
      if (!this.opening) this.open();
      return;
    }
    if (this.send({ t: 'clock', c: Date.now() }) && !this.asked) this.asked = Date.now();
  }

  send(m: object): boolean {
    if (this.socket?.readyState !== 1) return false;
    this.socket.send(JSON.stringify(m));
    return true;
  }

  private drop(s: WebSocket | null) {
    clearTimeout(this.timer);
    this.room = null;
    for (const x of [s, this.socket, this.opening]) {
      if (!x) continue;
      x.onclose = x.onmessage = x.onopen = null;
      x.close();
    }
    this.socket = this.opening = null;
  }

  leave() {
    if (this.room) this.send({ t: 'leave' });
    this.drop(null);
  }
}
