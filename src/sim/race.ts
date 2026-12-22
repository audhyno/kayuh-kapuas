import { HULL, burst, makeBoat, meet, move, settle, shove, stroke, type Boat, type Side, type Timing } from './boat.ts';
import { EVERY, type Run } from './ghost.ts';
import { clamp, ease, random } from './math.ts';
import { gap, locateObstacle, makeObstacles, makeTreats, span, type Obstacle, type Pose } from './obstacles.ts';
import { drive, makeRival, type Rival } from './rival.ts';
import { LENGTH, PLACES, PARIT, inParit, shore, type Contact } from './river.ts';

export const STEP = 1 / 60;
/** Three cannon shots, then off. */
export const COUNTDOWN = 3.6;

/** `give`: how much stronger or weaker rivals get when they fall behind or run away. `gas`: how eagerly rivals use their bursts. `cut`: which rival knows the way through the canal. */
export const LEVELS = [
  { name: 'Santai', power: [0.63, 0.56, 0.49, 0.43], loose: 0.3, wits: 0.45, help: 0.62, give: [1.25, 0.3], gas: 0, cut: -1 },
  { name: 'Sengit', power: [1.13, 1.07, 1.01, 0.95], loose: 0.19, wits: 0.75, help: 0.42, give: [0.14, 0.16], gas: 0.5, cut: 1 },
  { name: 'Juara', power: [1.2, 1.16, 1.12, 1.07], loose: 0.08, wits: 0.95, help: 0.32, give: [0.06, 0.06], gas: 1, cut: 0 },
] as const;

/** Energy from an orange, and from slipping past something with less than a metre to spare. */
const ORANGE = 0.045;
const CLOSE = 0.12;

/** Rivals carry the names of animals and trees of Kalimantan. */
export const CREWS = ['Arwana', 'Enggang', 'Tengkawang', 'Belida'] as const;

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
  readonly level: number;
  readonly boats: Boat[] = [];
  readonly rivals: Rival[] = [];
  readonly obstacles = makeObstacles();
  readonly treats = makeTreats();
  /** Treats that were picked up, by index. */
  readonly taken = new Set<number>();
  oranges = 0;
  /** Finish time of each boat in seconds, or 0. */
  readonly finish: number[] = [];
  readonly track: { s: number; d: number }[] = [];
  events: Event[] = [];
  rank = 1;
  topSpeed = 0;

  private held = new Set<Side>();
  private place = 0;
  private shots = 0;
  private rankSince = 0;
  private inWeeds = false;
  private inCanal = false;
  /** The thing the player is slipping past right now, and everything that already counted. */
  private brush: Obstacle | null = null;
  private readonly passed = new Set<Obstacle>();
  private readonly rnd: () => number;

  constructor(level: number, seed = 1) {
    this.level = level;
    this.rnd = random(seed * 7 + 3);
    const l = LEVELS[level];
    this.boats.push(makeBoat(0, 0, 1, l.help));
    [-13, -6.5, 6.5, 13].forEach((d, i) => {
      const boat = makeBoat(-1, d, l.power[i], 0.5);
      this.boats.push(boat);
      this.rivals.push(makeRival(boat, [-3.5, 2.5, -1, 4.5][i], l.loose, l.wits, seed * 97 + i, l.cut === i));
    });
    this.finish = this.boats.map(() => 0);
    this.rank = this.order().indexOf(0) + 1;
  }

  get player(): Boat {
    return this.boats[0];
  }

  start() {
    if (this.phase === 'siap') this.phase = 'hitung';
  }

  press(side: Side) {
    if (this.held.has(side)) return;
    this.held.add(side);
    if (this.phase === 'jalan') this.paddle(0, side);
    this.steer(side);
  }

  release(side: Side) {
    this.held.delete(side);
    this.steer(this.held.size ? (-side as Side) : 0);
  }

  /** Spends a third of the energy on a burst of speed. */
  gas(): boolean {
    if (this.phase !== 'jalan' || !burst(this.player)) return false;
    this.events.push({ type: 'gas', boat: 0 });
    return true;
  }

  letGo() {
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

  private paddle(boat: number, side: Side) {
    const timing = stroke(this.boats[boat], side);
    this.events.push({ type: 'kayuh', boat, side, timing });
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
    if (this.phase === 'hitung') {
      const due = Math.floor((this.time + COUNTDOWN) / 0.9);
      if (due > this.shots && this.shots < 3) this.events.push({ type: 'meriam', shot: ++this.shots });
      if (this.time < 0) return;
      this.time = 0;
      this.phase = 'jalan';
      this.events.push({ type: 'mulai' });
      // Whoever already holds a side starts with a stroke.
      for (const side of this.held) this.paddle(0, side);
    }

    const me = this.player;
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      const b = r.boat;
      const done = this.finish[i + 1] > 0;
      const base = LEVELS[this.level].power[i];
      // A little give and take keeps the field together.
      const [more, less] = LEVELS[this.level].give;
      const behind = clamp((me.s - b.s) / 70, -1, 1);
      b.power = done ? base * 0.4 : base * (1 + behind * (behind > 0 ? more : less));
      const eager = LEVELS[this.level].gas;
      if (!done && eager && b.energy > 0.34 && !b.hold && this.rnd() < eager * (b.s < me.s || LENGTH - b.s < 160 ? 0.02 : 0.003) && burst(b)) this.events.push({ type: 'gas', boat: i + 1 });
      if (done && b.s > LENGTH + 90) {
        b.hold = 0;
        continue;
      }
      const timing = drive(r, this.obstacles, this.boats, this.time, dt);
      if (timing) this.events.push({ type: 'kayuh', boat: i + 1, side: b.last, timing });
    }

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
    for (const b of this.boats) move(b, dt);
    this.collide(dt);
    this.boats.forEach((b, i) => {
      if (this.finish[i] || from[i] >= LENGTH || b.s < LENGTH) return;
      // Time of crossing within this step.
      this.finish[i] = this.time - dt * (1 - (LENGTH - from[i]) / (b.s - from[i] || 1));
      this.events.push({ type: 'finish', boat: i, rank: this.finish.filter(Boolean).length, time: this.finish[i] });
      if (i === 0) this.phase = 'selesai';
    });
    if (this.phase === 'jalan') this.pick();
    this.watch(dt);
  }

  /** Whoever follows close behind another boat has less water to push aside. */
  private wakes(dt: number) {
    const ships = this.obstacles.filter((o) => o.speed > 1).map((o) => ({ p: locateObstacle(o, this.time), long: o.long, wide: o.wide }));
    for (const b of this.boats) {
      const sh = Math.sin(b.h);
      const ch = Math.cos(b.h);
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
      if (b === this.player && this.phase === 'jalan') b.energy = Math.min(1, b.energy + b.draft * 0.05 * dt);
    }
  }

  private hit(i: number, force: number, what: 'tepi' | 'sampan' | Obstacle['kind'], least: number) {
    const b = this.boats[i];
    if (force < least || b.dazed) return;
    b.dazed = 0.55;
    b.rhythm *= force > 2.5 ? 0.45 : 0.8;
    this.events.push({ type: 'benturan', boat: i, force, with: what });
  }

  private collide(dt: number) {
    const n: Contact = { nx: 0, nz: 0, depth: 0 };
    const touched = this.boats.map(() => false);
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

    this.boats.forEach((b, i) => {
      b.tangled = 0;
      for (const o of this.obstacles) {
        if (!reach(o, b, 7)) continue;
        const p = pose(o);
        if (o.soft) {
          const dist = Math.hypot(b.x - p.x, b.z - p.z);
          if (dist < o.round + 0.7) b.tangled = Math.max(b.tangled, clamp((o.round + 0.7 - dist) / 1.4, 0, 1));
          continue;
        }
        const force = meet(b, solid(o, p));
        if (force) {
          touched[i] = true;
          // Head-on against something: the water carries the boat around it, to the nearer side.
          if (b.stuck > 0.35) {
            const side = o.aside ? -Math.sign(o.d) : b.d === p.d ? -Math.sign(p.d) || 1 : Math.sign(b.d - p.d);
            const h = p.h - o.turn;
            const speed = 2.6 * clamp((b.stuck - 0.35) * 2, 0, 1);
            b.x += Math.cos(h) * side * speed * dt;
            b.z += Math.sin(h) * side * speed * dt;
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
        const force = shove(a, b);
        if (force > 1.2 && !(a.dazed && b.dazed)) this.hit(a.dazed ? j : i, force, 'sampan', 1.2);
      }
    }
    // The banks come last: whatever pushes, nobody ends up on land.
    this.boats.forEach((b, i) => {
      settle(b);
      const force = meet(b, (x, z, radius) => shore(x, z, b.s, radius));
      if (force) touched[i] = true;
      this.hit(i, force, 'tepi', 1.1);
      settle(b);
      // Caught between a moving ship and a wall: slide out along the river.
      for (const o of this.obstacles) {
        if (o.soft || (!o.speed && o.kind !== 'feri') || !reach(o, b, 4)) continue;
        const p = pose(o);
        const deep = Math.min(...HULL.map(([ahead, radius]) => gap(o, p, b.x + Math.sin(b.h) * ahead, b.z - Math.cos(b.h) * ahead, radius)));
        if (deep > -0.05) continue;
        const way = b.s >= p.s ? 1 : -1;
        const h = p.h - o.turn;
        b.x += Math.sin(h) * way * 5 * dt;
        b.z -= Math.cos(h) * way * 5 * dt;
        settle(b);
      }
      b.stuck = touched[i] && b.u < 3.5 ? b.stuck + dt : Math.max(0, b.stuck - dt * 2);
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
    const room = Math.min(...HULL.map(([ahead, radius]) => gap(o, p, b.x + Math.sin(b.h) * ahead, b.z - Math.cos(b.h) * ahead, radius)));
    if (room < 0.9 && b.u > 6) this.brush = o;
    else if (this.brush === o && room > 1.6) {
      this.brush = null;
      this.passed.add(o);
      b.energy = Math.min(1, b.energy + CLOSE);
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
      } else b.energy = 1;
      this.events.push({ type: t.kind, index });
    });
  }

  private watch(dt: number) {
    const me = this.player;
    this.topSpeed = Math.max(this.topSpeed, me.u);
    if (me.tangled > 0.2 && !this.inWeeds) this.events.push({ type: 'eceng' });
    this.inWeeds = me.tangled > 0.2;
    const canal = me.s > PARIT.from && me.s < PARIT.to && inParit(me.s, me.d);
    if (canal && !this.inCanal) this.events.push({ type: 'parit' });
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
    return { name, level: this.level, time, track };
  }
}
