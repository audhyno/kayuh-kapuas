import { bumpInto, hull, BOAT, makeBoat, move, stroke, type Boat, type Side, type Timing } from './boat.ts';
import { EVERY, type Run } from './ghost.ts';
import { clamp } from './math.ts';
import { locateObstacle, makeObstacles, type Obstacle } from './obstacles.ts';
import { drive, makeRival, type Rival } from './rival.ts';
import { LENGTH, PLACES, at } from './river.ts';

export const STEP = 1 / 60;
/** Three cannon shots, then off. */
export const COUNTDOWN = 3.6;

export const LEVELS = [
  { name: 'Santai', power: [0.74, 0.7, 0.66, 0.62], loose: 0.3, wits: 0.45, help: 0.62 },
  { name: 'Sengit', power: [1.02, 0.97, 0.92, 0.87], loose: 0.19, wits: 0.75, help: 0.42 },
  { name: 'Juara', power: [1.12, 1.08, 1.04, 1], loose: 0.08, wits: 0.95, help: 0.32 },
] as const;

/** Rivals carry the names of animals and trees of Kalimantan. */
export const CREWS = ['Arwana', 'Enggang', 'Tengkawang', 'Belida'] as const;

export type Phase = 'siap' | 'hitung' | 'jalan' | 'selesai';

export type Event =
  | { type: 'meriam'; shot: number }
  | { type: 'mulai' }
  | { type: 'kayuh'; boat: number; side: Side; timing: Timing }
  | { type: 'benturan'; boat: number; force: number; with: 'tepi' | 'sampan' | Obstacle['kind'] }
  | { type: 'eceng' }
  | { type: 'tempat'; index: number }
  | { type: 'posisi'; from: number; to: number }
  | { type: 'finish'; boat: number; rank: number; time: number };

export class Race {
  phase: Phase = 'siap';
  /** Seconds since the start; negative while counting down. */
  time = -COUNTDOWN;
  readonly level: number;
  readonly boats: Boat[] = [];
  readonly rivals: Rival[] = [];
  readonly obstacles = makeObstacles();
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

  constructor(level: number, seed = 1) {
    this.level = level;
    const l = LEVELS[level];
    this.boats.push(makeBoat(0, 0, 1, l.help));
    [-13, -6.5, 6.5, 13].forEach((d, i) => {
      const boat = makeBoat(-1, d, l.power[i], 0.5);
      this.boats.push(boat);
      this.rivals.push(makeRival(boat, [-3.5, 2.5, -1, 4.5][i], l.loose, l.wits, seed * 97 + i));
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
      b.power = done ? base * 0.4 : base * (1 + clamp((me.s - b.s) / 70, -1, 1) * 0.06);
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

    this.boats.forEach((b, i) => {
      const before = b.s;
      const into = move(b, dt);
      if (into > 0.9 && !b.dazed) {
        b.dazed = 0.5;
        this.events.push({ type: 'benturan', boat: i, force: into, with: 'tepi' });
      }
      if (!this.finish[i] && before < LENGTH && b.s >= LENGTH) {
        // Time of crossing within this step.
        this.finish[i] = this.time - dt * (1 - (LENGTH - before) / (b.s - before || 1));
        this.events.push({ type: 'finish', boat: i, rank: this.finish.filter(Boolean).length, time: this.finish[i] });
        if (i === 0) this.phase = 'selesai';
      }
    });

    this.collide();
    this.watch(dt);
  }

  private collide() {
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      b.tangled = 0;
      for (const o of this.obstacles) {
        if (Math.abs(o.s - b.s) > 70) continue;
        const p = locateObstacle(o, this.time);
        const size = o.radius + Math.max(...o.parts.map(Math.abs)) + 4;
        if (Math.abs(p.s - b.s) > size || Math.abs(p.d - b.d) > size) continue;
        const c = at(p.s, p.d);
        if (o.soft) {
          const dist = Math.hypot(b.x - c.x, b.z - c.z);
          if (dist < o.radius + 0.7) b.tangled = Math.max(b.tangled, clamp((o.radius + 0.7 - dist) / 1.4, 0, 1));
          continue;
        }
        const h = c.h + o.turn;
        let hit = 0;
        for (const part of o.parts) hit = Math.max(hit, bumpInto(b, c.x + Math.sin(h) * part, c.z - Math.cos(h) * part, o.radius));
        if (hit > 0.7 && !b.dazed) {
          b.dazed = 0.6;
          b.rhythm *= 0.45;
          this.events.push({ type: 'benturan', boat: i, force: hit, with: o.kind });
        }
      }
      for (let j = i + 1; j < this.boats.length; j++) {
        const o = this.boats[j];
        if (Math.abs(o.s - b.s) > 7 || Math.abs(o.d - b.d) > 7) continue;
        const force = this.shove(b, o);
        if (force > 1 && !(b.dazed && o.dazed)) {
          b.dazed = o.dazed = 0.3;
          this.events.push({ type: 'benturan', boat: i, force, with: 'sampan' });
        }
      }
    }
  }

  /** Two boats push each other aside. */
  private shove(a: Boat, b: Boat): number {
    let force = 0;
    for (const fa of [true, false]) {
      for (const fb of [true, false]) {
        const p = hull(a, fa);
        const q = hull(b, fb);
        const dx = p.x - q.x;
        const dz = p.z - q.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const over = BOAT.radius * 2 - dist;
        if (over <= 0) continue;
        const nx = dx / dist;
        const nz = dz / dist;
        for (const [boat, sign, front] of [[a, 1, fa], [b, -1, fb]] as const) {
          boat.x += nx * over * 0.5 * sign;
          boat.z += nz * over * 0.5 * sign;
          const sh = Math.sin(boat.h);
          const ch = Math.cos(boat.h);
          const across = (nx * ch + nz * sh) * sign;
          const along = (nx * sh - nz * ch) * sign;
          boat.v += across * 0.5;
          if (along < 0) boat.u *= 0.97;
          boat.r += clamp(across * (front ? 0.09 : -0.09), -0.09, 0.09);
        }
        force = Math.max(force, Math.hypot(a.u - b.u, a.v - b.v) * 0.7);
      }
    }
    return force;
  }

  private watch(dt: number) {
    const me = this.player;
    this.topSpeed = Math.max(this.topSpeed, me.u);
    if (me.tangled > 0.2 && !this.inWeeds) this.events.push({ type: 'eceng' });
    this.inWeeds = me.tangled > 0.2;
    while (this.place < PLACES.length && me.s > PLACES[this.place].at - 62) this.events.push({ type: 'tempat', index: this.place++ });
    if (this.phase === 'jalan' && this.time >= this.track.length * EVERY) this.track.push({ s: Math.max(0, me.s), d: me.d });
    if (this.phase !== 'jalan') return;
    // Report a new position only once it lasted a moment.
    const rank = this.order().indexOf(0) + 1;
    this.rankSince = rank === this.rank ? 0 : this.rankSince + dt;
    if (this.rankSince > 0.35) {
      this.events.push({ type: 'posisi', from: this.rank, to: rank });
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
