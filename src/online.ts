import type { Side } from './sim/boat.ts';
import { runner, speaker } from './sim/lobby.ts';
import type { Heat, RoomView } from './sim/lobby.ts';
import { Race, STEP, type Deed, type Event, type News } from './sim/race.ts';
import type { Link } from './net.ts';
import { HATS, LIVERIES, TEAMS, TRAILS, look, type Look } from './world/sampan.ts';

const round = (v: number, by: number) => Math.round(v * by) / by;

/** Coat, hat, trail and kind as they travel over the network. */
export const lookOf = (l: readonly number[], name?: string): Look => {
  const coat = LIVERIES[l[0]] ?? LIVERIES[0];
  return look({ ...coat, name: name ?? coat.name }, { head: HATS[l[1]] ? l[1] : 0, trail: TRAILS[l[2]] ? l[2] : 0, kind: l[3] >= 0 && l[3] < 4 ? l[3] : 0 });
};

/** One race of a room, seen from this device: the own boat is real, the others follow their news. */
export class Heatwave {
  readonly heat: Heat;
  readonly race: Race;
  /** Seat of each boat of the race; the own one comes first. */
  readonly seats: number[];
  readonly looks: Look[];
  private readonly link: Link;
  private sent = 0;
  private told = false;
  private readonly bots = new Set<number>();
  /** The other person in this boat, and the side that is left for this one. */
  readonly mate: { id: string; name: string } | null = null;
  private readonly side: Side | 0 = 0;
  /** Whether this device speaks for the own boat. */
  private captain = true;
  /** The other person left or came back. */
  onMate: (here: boolean) => void = () => {};

  constructor(link: Link, room: RoomView) {
    this.link = link;
    this.heat = room.heat!;
    const { seats } = this.heat;
    const mine = seats.findIndex((s) => s.id === link.id || s.mate === link.id);
    const own = seats[mine];
    if (own.mate) {
      const id = own.id === link.id ? own.mate : own.id!;
      this.mate = { id, name: room.mates.find((m) => m.id === id)?.name ?? 'Temanmu' };
      this.side = own.left === link.id ? -1 : 1;
    }
    this.seats = [mine, ...seats.map((_, i) => i).filter((i) => i !== mine)];
    this.race = new Race({
      course: this.heat.course,
      weather: this.heat.weather,
      level: this.heat.level,
      seed: this.heat.seed,
      layout: this.heat.layout,
      seats: this.seats.map((k, i) => ({ by: i ? 'jauh' : 'aku', grid: seats[k].grid, kind: seats[k].kind })),
      duo: this.side,
    });
    this.race.onDeed = (k, w) => link.send({ t: 'beat', no: this.heat.no, k, w: round(w, 1000) });
    let bot = 0;
    this.looks = this.seats.map((k) => {
      const s = seats[k];
      const mate = room.mates.find((m) => m.id === s.id);
      const second = s.mate && room.mates.find((m) => m.id === s.mate);
      if (mate && second) return { ...lookOf(mate.look, s.name), mate: lookOf(second.look, second.name), left: s.left === s.id };
      return mate ? lookOf(mate.look, s.name) : look(TEAMS.find((t) => t.name === s.name) ?? TEAMS[1 + (bot++ % 7)]);
    });
    this.sync(room);
  }

  /** Takes over what the server knows: who is there, and who has arrived. */
  sync(room: RoomView) {
    if (room.heat?.no !== this.heat.no) return;
    Object.assign(this.heat, room.heat);
    const isHere = (id: string) => !!room.mates.find((m) => m.id === id)?.here;
    const run = runner(room, isHere) === this.link.id;
    if (this.mate) {
      this.captain = speaker(this.heat.seats[this.seats[0]], isHere) === this.link.id;
      const both = isHere(this.mate.id);
      if (both !== !!this.race.duo) {
        if (both) this.race.duo = this.side;
        else this.race.alone();
        this.onMate(both);
      }
    }
    this.seats.forEach((seat, i) => {
      if (!i) return;
      if (!this.heat.seats[seat].id) {
        if (run && !this.bots.has(i)) {
          this.race.enlist(i);
          this.bots.add(i);
        } else if (!run && this.bots.delete(i)) this.race.by[i] = 'jauh';
      }
      const time = this.heat.done[seat];
      if (time !== null) this.race.arrived(i, time);
    });
  }

  /** Steps up to the moment that the clock of the server shows. Returns how far the next step has come. */
  advance(keep: () => void): number {
    const { startAt } = this.heat;
    const { race } = this;
    if (startAt === null) return 0;
    const due = (this.link.now() - startAt) / 1000 / STEP;
    if (due < 0) return 0;
    race.start();
    // After a pause of the whole page there is a lot to catch up on; do it in portions.
    for (let i = 0; race.ticks < Math.floor(due) && i < 400; i++) {
      keep();
      race.step();
    }
    const now = performance.now();
    if (now - this.sent > 95 && race.time > 0) {
      this.sent = now;
      const list = [0, ...this.bots].filter((i) => (i === 0 ? this.captain : !race.finish[i] || race.boats[i].u > 1)).map((i) => this.pack(i));
      if (list.length) this.link.send({ t: 'pos', d: list });
    }
    return Math.min(1, Math.max(0, due - race.ticks));
  }

  private pack(i: number): number[] {
    const n = this.race.tell(i);
    const flags = (n.last > 0 ? 1 : 0) | ((n.hold + 1) << 1) | (n.gas ? 8 : 0);
    return [this.seats[i], round(n.time, 1000), round(n.s, 100), round(n.d, 100), round(n.vs, 100), round(n.vd, 100), round(n.h, 1000), round(n.u, 100), flags, n.strokes];
  }

  hear(list: number[][]) {
    for (const [seat, time, s, d, vs, vd, h, u, flags, strokes] of list) {
      const i = this.seats.indexOf(seat);
      if (i < 0 || this.bots.has(i) || (!i && this.captain)) continue;
      const news: News = { time, s, d, vs, vd, h, u, last: (flags & 1 ? 1 : -1) as Side, hold: (((flags >> 1) & 3) - 1) as Side | 0, gas: !!(flags & 8), strokes };
      if (i) this.race.hear(i, news);
      else this.race.correct(news);
    }
  }
  /** The other person in the boat did something. */
  beat(no: number, deed: number, time: number) {
    if (no === this.heat.no) this.race.partner(deed as Deed, time);
  }

  /** Tells the room about boats of this device that arrived. */
  report(events: Event[]) {
    for (const e of events) if (e.type === 'finish' && (e.boat === 0 ? this.captain : this.bots.has(e.boat))) this.link.send({ t: 'done', no: this.heat.no, i: this.seats[e.boat], w: e.time });
  }
  /** Repeats the own arrival until the server has written it down. */
  remind() {
    const time = this.race.finish[0];
    if (!this.captain || !time || this.heat.done[this.seats[0]] !== null || this.told) return;
    this.told = true;
    setTimeout(() => (this.told = false), 1500);
    this.link.send({ t: 'done', no: this.heat.no, i: this.seats[0], w: time });
  }
}
