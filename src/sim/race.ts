import { HULL, KINDS, burst, makeBoat, meet, move, settle, shove, stroke, type Boat, type Side, type Timing } from './boat.ts';
import { COURSES, WEATHERS } from './courses.ts';
import { EVERY, type Run } from './ghost.ts';
import { clamp, cos, ease, exp, hypot, random, sin, wrap } from './math.ts';
import { gap, locateObstacle, makeObstacles, makeTreats, span, type Obstacle, type Pose } from './obstacles.ts';
import { drive, makeRival, type Rival } from './rival.ts';
import { LENGTH, PLACES, PARIT, at, inParit, shore, slice, useRiver, type Contact } from './river.ts';

export const STEP = 1 / 60;
/** Three cannon shots, then off. */
export const COUNTDOWN = 3.6;

/** `give`: how much stronger or weaker rivals get when they fall behind or run away. `gas`: how eagerly rivals use their bursts. `cut`: which rival knows the way through the canal. */
export const LEVELS = [
  { name: 'Santai', power: [0.63, 0.56, 0.49, 0.43], loose: 0.3, wits: 0.45, help: 0.62, give: [1.25, 0.3], gas: 0, cut: -1 },
  { name: 'Sengit', power: [1.08, 0.99, 0.91, 0.83], loose: 0.19, wits: 0.75, help: 0.42, give: [0.14, 0.16], gas: 0.5, cut: 1 },
  { name: 'Juara', power: [1.16, 1.09, 1.02, 0.95], loose: 0.08, wits: 0.95, help: 0.32, give: [0.06, 0.06], gas: 1, cut: 0 },
] as const;

/** Energy from an orange, and from slipping past something with less than a metre to spare. */
const ORANGE = 0.045;
const CLOSE = 0.12;

/** Rivals carry the names of animals and trees of Kalimantan. */
export const CREWS = ['Arwana', 'Enggang', 'Tengkawang', 'Belida'] as const;

/** Who paddles a boat: the person at this device, the computer, or someone at another device. */
export type By = 'aku' | 'bot' | 'jauh';
export interface Seat {
  by: By;
  /** Place on the starting grid. */
  grid: number;
  kind: number;
}

/** Everything that decides how a race runs. The same setup and the same strokes always give the same race. */
export interface Setup {
  course: number;
  weather: number;
  level: number;
  seed: number;
  layout: number;
  /** Kind of the player's boat. */
  kind: number;
  /** Number of rivals. */
  rivals: number;
  /** Makes rivals stronger or weaker than their level. */
  boost: number;
  /** Paddles by itself; the player only steers. */
  assist: boolean;
  /** Who sits where when several people race together. The first one is the player. */
  seats: Seat[] | null;
  /** Two people share the boat: the side on which this one paddles. */
  duo: Side | 0;
}
export const setup = (change: Partial<Setup> = {}): Setup => ({ course: 0, weather: 0, level: 0, seed: 1, layout: 0, kind: 0, rivals: 4, boost: 1, assist: false, seats: null, duo: 0, ...change });

/** What another device tells about a boat, at a moment of the race. */
export interface News {
  time: number;
  s: number;
  d: number;
  /** Speed along and across the river. */
  vs: number;
  vd: number;
  /** Heading measured from the river, and speed through the water. */
  h: number;
  u: number;
  /** Paddle: side of the last stroke, side that is held, and a burst. */
  last: Side;
  hold: Side | 0;
  gas: boolean;
  strokes: number;
}

/** Things the player did, for missions and medals. */
export const tally = () => ({ bumps: 0, near: 0, gas: 0, drinks: 0, canal: 0, passed: 0, streak: 0, best: 0, draft: 0, weeds: 0 });

/** What the player did at which step. Together with the setup it repeats the whole race. */
export type Deed = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const DEED = { press: { [-1]: 1, 1: 2 }, release: { [-1]: 3, 1: 4 }, gas: 5, let: 6, free: 7 } as const;
/** Seconds between two rescues, and the speed below which somebody may need one. */
const AGAIN = 4;
const SLOW = 4;

/** Places on the starting line, in rows when there is no room for everyone side by side. */
export function grid(i: number, count: number): { s: number; d: number } {
  const c = slice(-1);
  const room = Math.min(c.left, c.right) - 2.4;
  const wide = Math.min(count, Math.floor((room * 2) / 3) + 1);
  const row = Math.floor(i / wide);
  const here = Math.min(wide, count - row * wide);
  const step = Math.min(6.5, (room * 2) / Math.max(1, wide - 1));
  // From the middle outwards.
  const k = i % wide;
  const place = Math.ceil(k / 2) * (k % 2 ? -1 : 1) + (here % 2 ? 0 : 0.5);
  return { s: -row * 9, d: place * step };
}

export type Phase = 'siap' | 'hitung' | 'jalan' | 'selesai';

export type Event =
  | { type: 'meriam'; shot: number }
  | { type: 'mulai' }
  | { type: 'kayuh'; boat: number; side: Side; timing: Timing }
  | { type: 'benturan'; boat: number; force: number; with: 'tepi' | 'sampan' | Obstacle['kind'] }
  | { type: 'eceng' }
  | { type: 'jeruk'; index: number }
  | { type: 'buaya'; index: number }
  | { type: 'gas'; boat: number }
  /** Back in the middle of the river; `x` and `z` is where the boat was. */
  | { type: 'bebas'; x: number; z: number }
  | { type: 'nyaris'; with: Obstacle['kind'] }
  | { type: 'parit' }
  | { type: 'tempat'; index: number }
  /** `boat` is the one that was passed, or that passed. */
  | { type: 'posisi'; from: number; to: number; boat: number }
  | { type: 'finish'; boat: number; rank: number; time: number };

export class Race {
  phase: Phase = 'siap';
  /** Seconds since the start; negative while counting down. */
  time = -COUNTDOWN;
  readonly setup: Setup;
  readonly level: number;
  readonly boats: Boat[] = [];
  readonly by: By[] = [];
  readonly rivals: (Rival | null)[] = [];
  readonly obstacles: Obstacle[];
  readonly treats: ReturnType<typeof makeTreats>;
  /** Treats that were picked up, by index. */
  readonly taken = new Set<number>();
  oranges = 0;
  readonly tally = tally();
  /** Finish time of each boat in seconds, or 0. */
  readonly finish: number[] = [];
  readonly track: { s: number; d: number }[] = [];
  /** Pairs of step and deed. */
  readonly log: number[] = [];
  ticks = 0;
  events: Event[] = [];
  rank = 1;
  topSpeed = 0;

  /** Side of this person while somebody else paddles the other one. */
  duo: Side | 0;
  /** Hears what this person does, for the device of the other one. */
  onDeed: (deed: Deed, time: number) => void = () => {};
  /** Newest strokes of a shared boat, in seconds. */
  private beats: number[] = [];
  /** What the captain says about the shared boat. */
  private truth: News | null = null;

  private held = new Set<Side>();
  private freed = 0;
  private place = 0;
  private shots = 0;
  private rankSince = 0;
  private inWeeds = false;
  private inCanal = false;
  /** The thing the player is slipping past right now, and everything that already counted. */
  private brush: Obstacle | null = null;
  private readonly passed = new Set<Obstacle>();
  private readonly rnd: () => number;
  private readonly news: (News | null)[] = [];
  private readonly last: ({ time: number; s: number; d: number } | null)[] = [];

  constructor(change: Partial<Setup> = {}) {
    const o = (this.setup = setup(change));
    useRiver(o.course, o.weather);
    this.level = o.level;
    this.duo = o.duo;
    this.obstacles = makeObstacles(o.layout);
    this.treats = makeTreats(o.layout);
    this.rnd = random(o.seed * 7 + 3);
    const l = LEVELS[o.level];
    const seats = o.seats ?? [{ by: 'aku', grid: 0, kind: o.kind }, ...Array.from({ length: o.rivals }, (_, i): Seat => ({ by: 'bot', grid: i + 1, kind: 0 }))];
    seats.forEach((seat, i) => {
      const g = grid(seat.grid, seats.length);
      const boat = i ? makeBoat(g.s - (o.seats ? 0 : 1), g.d, 1, 0.5, seat.kind) : makeBoat(g.s, g.d, 1, l.help, seat.kind);
      this.boats.push(boat);
      this.by.push(seat.by);
      this.news.push(null);
      this.rivals.push(null);
      if (seat.by === 'bot') this.enlist(i);
    });
    this.finish = this.boats.map(() => 0);
    this.rank = this.order().indexOf(0) + 1;
  }

  /** Strength of all rivals on this river. */
  private get strong(): number {
    return this.setup.boost * (this.level ? COURSES[this.setup.course].pace : 1);
  }

  /** Hands a boat to the computer. */
  enlist(i: number) {
    const l = LEVELS[this.level];
    const k = (i - 1 + 4) % 4;
    const boat = this.boats[i];
    this.by[i] = 'bot';
    boat.help = 0.5;
    boat.power = l.power[k] * this.strong;
    this.rivals[i] = makeRival(boat, [-3.5, 2.5, -1, 4.5][k], l.loose, l.wits, this.setup.seed * 97 + i - 1, l.cut === k);
  }

  /** News about a boat that is paddled at another device. */
  hear(i: number, news: News) {
    if (this.by[i] !== 'jauh' || (this.news[i] && news.time < this.news[i]!.time)) return;
    this.news[i] = news;
  }

  get player(): Boat {
    return this.boats[0];
  }

  start() {
    if (this.phase === 'siap') this.phase = 'hitung';
  }

  press(at: Side) {
    const side = this.duo || at;
    if (this.held.has(side)) return;
    this.note(DEED.press[side]);
    this.held.add(side);
    // With the paddling assistant a touch only steers.
    if (this.phase === 'jalan' && !this.setup.assist) this.paddle(0, side);
    this.steer(side);
  }

  release(at: Side) {
    const side = this.duo || at;
    if (!this.held.has(side)) return;
    this.note(DEED.release[side]);
    this.held.delete(side);
    this.steer(this.held.size ? (-side as Side) : 0);
  }

  /** What the other person in the boat did, and when. It arrives a moment later, but counts from when it was done. */
  partner(deed: Deed, time: number) {
    if (!this.duo) return;
    if (deed === DEED.free) return this.phase === 'jalan' ? this.recenter() : undefined;
    const side = -this.duo as Side;
    if (deed <= 2) {
      if (this.held.has(side)) return;
      this.held.add(side);
      if (this.phase === 'jalan') this.paddle(0, side, clamp(this.time - time, 0, 0.6));
      this.steer(side);
    } else if (deed === 5) {
      const b = this.player;
      if (this.phase !== 'jalan') return;
      // Both share the energy; the one who asked for it had enough.
      b.energy = Math.max(b.energy, 0.334);
      if (burst(b)) this.events.push({ type: 'gas', boat: 0 });
    } else if (this.held.delete(side)) this.steer(this.held.size ? this.duo : 0);
  }

  /** The other person is gone: from now on both sides belong to this one. */
  alone() {
    if (!this.duo) return;
    this.held.delete(-this.duo as Side);
    this.steer(this.held.size ? this.duo : 0);
    this.duo = 0;
    this.truth = null;
  }

  /** Where the captain's device sees the shared boat. */
  correct(news: News) {
    // Right after a rescue there is still news from before it.
    if (this.freed && news.time < this.freed + 0.4) return;
    if (!this.truth || news.time >= this.truth.time) this.truth = news;
  }

  /** Spends a third of the energy on a burst of speed. */
  gas(): boolean {
    if (this.phase !== 'jalan' || !burst(this.player)) return false;
    this.note(DEED.gas);
    this.tally.gas++;
    this.events.push({ type: 'gas', boat: 0 });
    return true;
  }

  /**
   * Puts a boat that is wedged in somewhere back into open water in the middle of the river. Only for those who
   * hardly move or face the wrong way, and it costs speed, so it is never a way to be faster.
   */
  free(): boolean {
    if (!this.rescue) return false;
    this.note(DEED.free);
    this.recenter();
    return true;
  }

  /** Whether `free` would do something now. */
  get rescue(): boolean {
    return this.phase === 'jalan' && this.time >= this.freed + AGAIN && (this.player.u < SLOW || this.astray);
  }

  /** The bow points at a bank or back to the start. */
  get astray(): boolean {
    const b = this.player;
    return Math.abs(wrap(slice(b.s).h - b.h)) > 1.2;
  }

  private recenter() {
    const b = this.player;
    this.events.push({ type: 'bebas', x: b.x, z: b.z });
    const { s, d } = this.haven(b);
    const w = at(s, d);
    Object.assign(b, { x: w.x, z: w.z, h: w.h, s, d, u: 0, v: 0, r: 0, stuck: 0, trap: 0, way: 0, dazed: 0, tangled: 0, rhythm: 0 });
    this.freed = this.time;
    this.brush = null;
    this.truth = null;
  }

  /** Open water as near to the middle as possible, here or a little further back. */
  private haven(b: Boat): { s: number; d: number } {
    for (let back = 0; back <= 48; back += 4) {
      for (let k = 0; k < 17; k++) {
        const d = Math.ceil(k / 2) * 1.5 * (k % 2 ? 1 : -1);
        if (this.open(b.s - back, d)) return { s: b.s - back, d };
      }
    }
    return { s: b.s, d: 0 };
  }

  /** Whether a boat can lie here, and drift on for a few seconds, without touching anything. */
  private open(s: number, d: number): boolean {
    for (const o of this.boats) if (o !== this.player && Math.abs(o.s - s) < 8 && Math.abs(o.d - d) < 2.6) return false;
    for (let t = 0; t <= 3; t++) {
      const w = at(s + t * 3, d);
      const hull = HULL.map(([ahead, radius]) => ({ x: w.x + sin(w.h) * ahead, z: w.z - cos(w.h) * ahead, radius: radius + 0.8 }));
      if (hull.some((c) => shore(c.x, c.z, s, c.radius))) return false;
      for (const o of this.obstacles) {
        const p = locateObstacle(o, this.time + t);
        if (Math.abs(p.s - s - t * 3) > span(o) + 6) continue;
        if (hull.some((c) => gap(o, p, c.x, c.z, c.radius) < 0)) return false;
      }
    }
    return true;
  }

  private note(deed: Deed) {
    if (this.phase !== 'hitung' && this.phase !== 'jalan') return;
    this.log.push(this.ticks, deed);
    if (this.duo) this.onDeed(deed, this.time);
  }

  /** Repeats a deed from a log. */
  redo(deed: Deed) {
    if (deed <= 2) this.press(deed === 1 ? -1 : 1);
    else if (deed <= 4) this.release(deed === 3 ? -1 : 1);
    else if (deed === 5) this.gas();
    else if (deed === 7) this.free();
    else this.letGo();
  }

  letGo() {
    if (this.duo) return this.release(this.duo);
    if (this.held.size) this.note(DEED.let);
    this.held.clear();
    this.steer(0);
  }

  private steer(side: Side | 0) {
    // Both paddles down at once means no turn.
    const b = this.player;
    const next = this.held.size === 2 ? 0 : side;
    if (next !== b.hold) b.held = 0;
    b.hold = next;
  }

  private paddle(boat: number, side: Side, late = 0) {
    let timing: Timing;
    if (this.duo && !boat) {
      const at = this.time - late;
      const before = this.beats.filter((t) => t < at).at(-1) ?? -9;
      timing = stroke(this.player, side, at - before, Math.min(this.player.since, late));
      this.beats = [...this.beats, at].sort((a, b) => a - b).slice(-4);
    } else timing = stroke(this.boats[boat], side);
    this.events.push({ type: 'kayuh', boat, side, timing });
    if (boat) return;
    const t = this.tally;
    t.streak = timing === 'pas' ? t.streak + 1 : 0;
    t.best = Math.max(t.best, t.streak);
  }

  /** Boats from first to last. */
  order(): number[] {
    return this.boats
      .map((_, i) => i)
      .sort((a, b) => {
        const fa = this.finish[a];
        const fb = this.finish[b];
        if (fa && fb) return fa - fb;
        if (fa || fb) return fa ? -1 : 1;
        return this.boats[b].s - this.boats[a].s || a - b;
      });
  }

  step(dt = STEP) {
    if (this.phase === 'siap') return;
    this.time += dt;
    this.ticks++;
    if (this.phase === 'hitung') {
      const due = Math.floor((this.time + COUNTDOWN) / 0.9);
      if (due > this.shots && this.shots < 3) this.events.push({ type: 'meriam', shot: ++this.shots });
      if (this.time < 0) return;
      this.time = 0;
      this.phase = 'jalan';
      this.events.push({ type: 'mulai' });
      // Whoever already holds a side starts with a stroke.
      if (!this.setup.assist) for (const side of this.held) this.paddle(0, side);
    }

    const me = this.player;
    const w = WEATHERS[this.setup.weather];
    // Rivals follow whoever leads among the people.
    const front = Math.max(...this.boats.map((b, i) => (this.by[i] === 'bot' ? -Infinity : b.s)));
    for (let i = 1; i < this.boats.length; i++) {
      const r = this.rivals[i];
      if (!r || this.by[i] !== 'bot') continue;
      const b = r.boat;
      const done = this.finish[i] > 0;
      const base = LEVELS[this.level].power[(i - 1) % 4] * this.strong;
      // A little give and take keeps the field together.
      const [more, less] = LEVELS[this.level].give;
      const behind = clamp((front - b.s) / 70, -1, 1);
      b.power = done ? base * 0.4 : base * (1 + behind * (behind > 0 ? more : less));
      const eager = LEVELS[this.level].gas;
      if (!done && eager && b.energy > 0.34 && !b.hold && this.rnd() < eager * (b.s < front || LENGTH - b.s < 160 ? 0.02 : 0.003) && burst(b)) this.events.push({ type: 'gas', boat: i });
      if (done && b.s > LENGTH + 90) {
        b.hold = 0;
        continue;
      }
      const timing = drive(r, this.obstacles, this.boats, this.time, dt, w.gust);
      if (timing) this.events.push({ type: 'kayuh', boat: i, side: b.last, timing });
    }
    if (this.setup.assist && this.phase === 'jalan') this.help();

    // After the line the player's boat glides to the middle of the river and lies still, side to the sun.
    if (this.phase === 'selesai') {
      if (Math.abs(me.d) < 7) me.anchor = Math.min(1, me.anchor + dt * 1.6);
      else if (me.anchor < 1) {
        me.anchor = 0.25;
        me.u = Math.max(me.u, 5.5);
      }
    }

    this.wakes(dt);
    const from = this.boats.map((b) => b.s);
    this.boats.forEach((b, i) => (this.by[i] === 'jauh' ? this.trace(i, dt) : move(b, dt)));
    if (this.truth) this.follow(this.truth, dt);
    this.collide(dt);
    this.boats.forEach((b, i) => {
      // Boats from other devices report their own time.
      if (this.by[i] === 'jauh' || this.finish[i] || from[i] >= LENGTH || b.s < LENGTH) return;
      // Time of crossing within this step.
      this.finish[i] = this.time - dt * (1 - (LENGTH - from[i]) / (b.s - from[i] || 1));
      this.events.push({ type: 'finish', boat: i, rank: this.finish.filter(Boolean).length, time: this.finish[i] });
      if (i === 0) this.phase = 'selesai';
    });
    if (this.phase === 'jalan') this.pick();
    this.watch(dt);
  }

  /** Strokes that come by themselves, a little less lively than those of a person who keeps the beat. */
  private help() {
    const b = this.player;
    b.rhythm = Math.min(b.rhythm, 0.62);
    if (b.since < 0.57) return;
    this.paddle(0, b.hold ? (-b.hold as Side) : (-b.last as Side));
  }

  /** Moves a boat from another device: on from its last news, along the river. */
  private trace(i: number, dt: number) {
    const b = this.boats[i];
    const n = this.news[i];
    b.since += dt;
    b.dazed = Math.max(0, b.dazed - dt);
    b.held = b.hold ? b.held + dt : 0;
    if (!n) return;
    // Without news for a while the boat slows down instead of racing on into a wall.
    const age = clamp(this.time - n.time, 0, 6);
    const run = age < 0.9 ? age : 0.9 + (1 - exp(-(age - 0.9) * 1.4)) / 1.4;
    const s = n.s + n.vs * run;
    const e = slice(s);
    const d = clamp(n.d + n.vd * run * 0.8, -e.left + 0.8, e.right - 0.8);
    const far = Math.abs(s - b.s) > 14 || Math.abs(d - b.d) > 9;
    const k = far ? 1 : ease(7, dt);
    b.s += (s - b.s) * k + (far ? 0 : n.vs * dt * (1 - k));
    b.d += (d - b.d) * k;
    const w = at(b.s, b.d);
    b.x = w.x;
    b.z = w.z;
    const h = wrap(w.h + n.h - b.h);
    b.r = clamp(h * 4, -1, 1);
    b.h = wrap(b.h + h * ease(8, dt));
    b.u += (n.u - b.u) * ease(6, dt);
    if (n.strokes !== b.strokes) {
      b.strokes = n.strokes;
      if (b.since > 0.2) {
        b.since = 0;
        b.last = n.last;
        this.events.push({ type: 'kayuh', boat: i, side: n.last, timing: 'pas' });
      }
    }
    if (n.hold !== b.hold) b.held = 0;
    b.hold = n.hold;
    if (n.gas && !b.gas) this.events.push({ type: 'gas', boat: i });
    b.gas = n.gas ? 0.5 : 0;
  }

  /** Draws the shared boat gently to where the captain's device sees it, so that both people look at the same race. */
  private follow(n: News, dt: number) {
    const b = this.player;
    const age = this.time - n.time;
    if (age > 1.2 || this.phase !== 'jalan') return;
    const run = clamp(age, 0, 0.6);
    const s = n.s + n.vs * run;
    const e = slice(s);
    const d = clamp(n.d + n.vd * run * 0.8, -e.left + 0.8, e.right - 0.8);
    const far = Math.abs(s - b.s) > 9 || Math.abs(d - b.d) > 6;
    const k = far ? 1 : ease(3, dt);
    b.s += (s - b.s) * k;
    b.d += (d - b.d) * k;
    const w = at(b.s, b.d);
    b.x = w.x;
    b.z = w.z;
    b.h = wrap(b.h + wrap(w.h + n.h - b.h) * (far ? 1 : ease(1.8, dt)));
    b.u += (n.u - b.u) * (far ? 1 : ease(1.8, dt));
  }

  /** The same news about a boat of this device, for the others. */
  tell(i: number): News {
    const b = this.boats[i];
    const c = slice(b.s);
    const a = this.last[i] ?? { time: this.time - STEP, s: b.s, d: b.d };
    const dt = Math.max(STEP, this.time - a.time);
    this.last[i] = { time: this.time, s: b.s, d: b.d };
    return { time: this.time, s: b.s, d: b.d, vs: clamp((b.s - a.s) / dt, -8, 22), vd: clamp((b.d - a.d) / dt, -9, 9), h: wrap(b.h - c.h), u: b.u, last: b.last, hold: b.hold, gas: b.gas > 0, strokes: b.strokes };
  }

  /** The other device says that its boat has finished. */
  arrived(i: number, time: number) {
    if (this.finish[i]) return;
    this.finish[i] = time;
    this.events.push({ type: 'finish', boat: i, rank: this.finish.filter((t) => t > 0 && t <= time).length, time });
  }

  /** Whoever follows close behind another boat has less water to push aside. */
  private wakes(dt: number) {
    const ships = this.obstacles.filter((o) => o.speed > 1).map((o) => ({ p: locateObstacle(o, this.time), long: o.long, wide: o.wide }));
    for (const b of this.boats) {
      const sh = sin(b.h);
      const ch = cos(b.h);
      let best = 0;
      const behind = (x: number, z: number, long: number, wide: number) => {
        const dx = x - b.x;
        const dz = z - b.z;
        const ahead = dx * sh - dz * ch - long;
        const side = Math.abs(dx * ch + dz * sh);
        if (ahead < 3 || ahead > 15 || side > wide) return;
        best = Math.max(best, (1 - (ahead - 3) / 12) * (1 - (side / wide) * 0.4));
      };
      for (const o of this.boats) if (o !== b && o.u > 4) behind(o.x, o.z, 0.5, 1.8);
      for (const o of ships) behind(o.p.x, o.p.z, o.long, o.wide + 1);
      b.draft += (best - b.draft) * ease(4, dt);
      if (b !== this.player || this.phase !== 'jalan') continue;
      b.energy = Math.min(1, b.energy + b.draft * 0.05 * KINDS[b.kind].spirit * dt);
      if (b.draft > 0.4) this.tally.draft += dt;
    }
  }

  private hit(i: number, force: number, what: 'tepi' | 'sampan' | Obstacle['kind'], least: number) {
    const b = this.boats[i];
    if (force < least || b.dazed) return;
    const { hurt } = KINDS[b.kind];
    b.dazed = 0.55 * Math.min(1, hurt + 0.2);
    b.rhythm *= 1 - (force > 2.5 ? 0.55 : 0.2) * Math.min(1.4, hurt);
    if (!i && this.phase === 'jalan') this.tally.bumps++;
    this.events.push({ type: 'benturan', boat: i, force, with: what });
  }

  private collide(dt: number) {
    const n: Contact = { nx: 0, nz: 0, depth: 0 };
    const touched = this.boats.map(() => false);
    /** The way out, for boats that touch a bank or something moored at one. */
    const moored = this.boats.map(() => 0);
    const poses = new Map<Obstacle, Pose>();
    const reach = (o: Obstacle, b: Boat, extra: number) => Math.abs(o.s + o.speed * this.time - b.s) < span(o) + extra;
    const pose = (o: Obstacle) => {
      let p = poses.get(o);
      if (!p) poses.set(o, (p = locateObstacle(o, this.time)));
      return p;
    };
    const solid = (o: Obstacle, p: Pose) => (x: number, z: number, radius: number) => {
      const g = gap(o, p, x, z, radius, n);
      return g < 0 ? { ...n, depth: -g } : null;
    };

    const far = this.by.map((x) => x === 'jauh');
    this.boats.forEach((b, i) => {
      if (far[i]) return;
      b.tangled = 0;
      for (const o of this.obstacles) {
        if (!reach(o, b, 7)) continue;
        const p = pose(o);
        if (o.soft) {
          const dist = hypot(b.x - p.x, b.z - p.z);
          if (dist < o.round + 0.7) b.tangled = Math.max(b.tangled, clamp((o.round + 0.7 - dist) / 1.4, 0, 1));
          continue;
        }
        const force = meet(b, solid(o, p));
        if (force) {
          touched[i] = true;
          if (o.aside) moored[i] = -Math.sign(o.d);
          // Head-on against something: the water carries the boat around it, to the nearer side.
          if (b.stuck > 0.35) {
            const side = o.aside ? -Math.sign(o.d) : b.d === p.d ? -Math.sign(p.d) || 1 : Math.sign(b.d - p.d);
            const h = p.h - o.turn;
            // A ship that comes the other way would carry the boat along on its bow, so the push grows.
            const speed = 2.6 * clamp((b.stuck - 0.35) * 2, 0, 1) + 3.4 * clamp(b.stuck - 1.4, 0, 1);
            b.x += cos(h) * side * speed * dt;
            b.z += sin(h) * side * speed * dt;
            b.r = clamp(b.r + side * 1.6 * dt, -0.7, 0.7);
          }
        }
        this.hit(i, force, o.kind, 0.9);
        if (i === 0) this.slip(b, o, p, force > 0);
      }
    });
    for (let i = 0; i < this.boats.length; i++) {
      for (let j = i + 1; j < this.boats.length; j++) {
        const a = this.boats[i];
        const b = this.boats[j];
        if (Math.abs(a.s - b.s) > 9 || Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 9) continue;
        if (far[i] && far[j]) continue;
        const force = far[i] ? shove(b, a, true) : shove(a, b, far[j]);
        if (force > 1.2 && !(a.dazed && b.dazed)) this.hit(far[i] || (a.dazed && !far[j]) ? j : i, force, 'sampan', 1.2);
      }
    }
    // The banks come last: whatever pushes, nobody ends up on land.
    this.boats.forEach((b, i) => {
      if (far[i]) return;
      settle(b);
      const force = meet(b, (x, z, radius) => shore(x, z, b.s, radius));
      if (force) {
        touched[i] = true;
        moored[i] ||= b.d > 0 ? -1 : 1;
      }
      this.hit(i, force, 'tepi', 1.1);
      settle(b);
      // Caught between a moving ship and a wall: slide out along the river.
      for (const o of this.obstacles) {
        if (o.soft || (!o.speed && o.kind !== 'feri') || !reach(o, b, 4)) continue;
        const p = pose(o);
        const deep = Math.min(...HULL.map(([ahead, radius]) => gap(o, p, b.x + sin(b.h) * ahead, b.z - cos(b.h) * ahead, radius)));
        if (deep > -0.05) continue;
        const way = b.s >= p.s ? 1 : -1;
        const h = p.h - o.turn;
        b.x += sin(h) * way * 5 * dt;
        b.z -= cos(h) * way * 5 * dt;
        settle(b);
      }
      // Between a bank and something that is moored there, the only way out is back first and then around it.
      if (b.trap > 1.6) {
        const c = slice(b.s);
        const side = b.way * 3;
        const back = b.rub < 0.4 ? 4 : 0.6;
        // Paddling on would only push it in again.
        if (b.rub < 0.4) b.u = Math.min(b.u, 1.2);
        b.x += (cos(c.h) * side - sin(c.h) * back) * dt;
        b.z += (sin(c.h) * side + cos(c.h) * back) * dt;
        settle(b);
      }
      const slow = touched[i] && b.u < 3.5;
      b.stuck = slow ? Math.min(2.9, b.stuck + dt) : Math.max(0, b.stuck - dt * 2);
      b.rub = moored[i] ? 0 : b.rub + dt;
      b.trap = b.rub < 0.4 && b.u < 3.5 ? Math.min(2.6, b.trap + dt) : Math.max(0, b.trap - dt * 0.5);
      if (moored[i]) b.way = moored[i];
    });
  }

  /** A narrow miss at speed gives new courage. */
  private slip(b: Boat, o: Obstacle, p: Pose, touched: boolean) {
    if (this.phase !== 'jalan' || o.kind === 'tambat' || this.passed.has(o)) return;
    if (touched) {
      this.passed.add(o);
      if (this.brush === o) this.brush = null;
      return;
    }
    const room = Math.min(...HULL.map(([ahead, radius]) => gap(o, p, b.x + sin(b.h) * ahead, b.z - cos(b.h) * ahead, radius)));
    if (room < 0.9 && b.u > 6) this.brush = o;
    else if (this.brush === o && room > 1.6) {
      this.brush = null;
      this.passed.add(o);
      b.energy = Math.min(1, b.energy + CLOSE * KINDS[b.kind].spirit);
      this.tally.near++;
      this.events.push({ type: 'nyaris', with: o.kind });
    }
  }

  private pick() {
    const b = this.player;
    this.treats.forEach((t, index) => {
      if (Math.abs(t.s - b.s) > 5 || Math.abs(t.d - b.d) > 5 || this.taken.has(index)) return;
      const along = t.s - b.s;
      const across = t.d - b.d;
      if (Math.abs(across) > 1.75 || Math.abs(along) > 3) return;
      this.taken.add(index);
      if (t.kind === 'jeruk') {
        this.oranges++;
        b.energy = Math.min(1, b.energy + ORANGE);
      } else {
        this.tally.drinks++;
        b.energy = 1;
      }
      this.events.push({ type: t.kind, index });
    });
  }

  private watch(dt: number) {
    const me = this.player;
    this.topSpeed = Math.max(this.topSpeed, me.u);
    if (me.tangled > 0.2 && !this.inWeeds) {
      this.tally.weeds++;
      this.events.push({ type: 'eceng' });
    }
    this.inWeeds = me.tangled > 0.2;
    const canal = me.s > PARIT.from && me.s < PARIT.to && inParit(me.s, me.d);
    if (canal && !this.inCanal) {
      this.tally.canal++;
      this.events.push({ type: 'parit' });
    }
    this.inCanal = canal;
    while (this.place < PLACES.length && me.s > PLACES[this.place].at - 62) this.events.push({ type: 'tempat', index: this.place++ });
    if (this.phase === 'jalan' && this.time >= this.track.length * EVERY) this.track.push({ s: Math.max(0, me.s), d: me.d });
    if (this.phase !== 'jalan') return;
    // Report a new position only once it lasted a moment.
    const order = this.order();
    const rank = order.indexOf(0) + 1;
    this.rankSince = rank === this.rank ? 0 : this.rankSince + dt;
    if (this.rankSince > 0.35) {
      const boat = rank < this.rank ? order[rank] : order[rank - 2];
      if (rank < this.rank && this.time > 6) this.tally.passed++;
      this.events.push({ type: 'posisi', from: this.rank, to: rank, boat });
      this.rank = rank;
      this.rankSince = 0;
    }
  }

  take(): Event[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  result(name: string): Run {
    const time = Math.round(this.finish[0] * 100);
    const track = this.track.slice(0, Math.floor(this.finish[0] / EVERY) + 1);
    track.push({ s: LENGTH + 1, d: this.player.d });
    return { name, course: this.setup.course, level: this.level, time, track };
  }
}
