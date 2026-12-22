import { randomInt } from 'node:crypto';
import { COURSES, WEATHERS } from '../src/sim/courses.ts';
import { MOST, POINTS, runner, type Choice, type Heat, type Mate, type RoomView, type Stage } from '../src/sim/lobby.ts';
import { CREWS, LEVELS } from '../src/sim/race.ts';
import { Refusal } from './scores.ts';

/** Rules of a room. Nothing in here knows about sockets or the database. */
export interface Member extends Omit<Mate, 'here'> {
  secret: string;
  /** The connection that speaks for this person. */
  link: string;
  /** Since when the connection is gone. */
  gone: number | null;
}
export interface Room {
  code: string;
  rev: number;
  host: string;
  open: boolean;
  stage: Stage;
  choice: Choice;
  members: Member[];
  heat: Heat | null;
  nextAt: number | null;
  loadUntil: number | null;
}

/** How long quick match waits for more people, how long everyone may take to load, and to finish after the first. */
export const WAIT = 15000;
const LOAD = 15000;
const LATE = 40000;
const PAUSE = 18000;
const LONGEST = 240000;
/** Computers take over the names in the order of the seats. */
const BOTS = [...CREWS, 'Bekantan', 'Pesut', 'Kantong Semar'];

const whole = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;
const pick = (n: number) => randomInt(n);

export const here = (r: Room) => r.members.filter((m) => m.gone === null);
export const find = (r: Room, id: string) => r.members.find((m) => m.id === id);

export function makeRoom(code: string, open: boolean): Room {
  const course = open ? pick(COURSES.length) : 0;
  return { code, rev: 0, host: '', open, stage: 'lobi', choice: { course, weather: COURSES[course].weather, level: 1, boats: 5 }, members: [], heat: null, nextAt: null, loadUntil: null };
}

export function join(r: Room, m: Member, now: number) {
  if (r.members.length >= MOST) {
    // Somebody who left makes room for somebody who is here.
    const gone = r.members.filter((x) => x.gone !== null).sort((a, b) => a.gone! - b.gone!)[0];
    if (!gone) throw new Refusal('Ruang ini sudah penuh, delapan sampan paling banyak.');
    remove(r, gone.id, now);
  }
  r.members.push(m);
  if (!r.host) r.host = m.id;
  if (r.open && r.stage === 'lobi' && !r.nextAt) r.nextAt = now + WAIT;
}

export function remove(r: Room, id: string, now: number) {
  r.members = r.members.filter((m) => m.id !== id);
  if (r.host === id) r.host = (here(r)[0] ?? r.members[0])?.id ?? '';
  close(r, now);
}

export function choose(r: Room, id: string, c: Partial<Choice>) {
  if (r.open || r.host !== id || !(r.stage === 'lobi' || r.stage === 'hasil')) return false;
  const next = { ...r.choice };
  if (whole(c.course, COURSES.length)) next.course = c.course;
  if (whole(c.weather, WEATHERS.length)) next.weather = c.weather;
  if (whole(c.level, LEVELS.length)) next.level = c.level;
  if (whole(c.boats, MOST + 1) && c.boats >= 1) next.boats = c.boats;
  r.choice = next;
  return true;
}

export function begin(r: Room, now: number) {
  const people = here(r);
  if (!people.length || r.stage === 'muat' || r.stage === 'balap') return false;
  const count = Math.max(people.length, r.choice.boats);
  // Everyone gets another place on the starting line each time.
  const spots = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const k = pick(i + 1);
    [spots[i], spots[k]] = [spots[k], spots[i]];
  }
  const seats = spots.map((grid, i) => {
    const m = people[i];
    return m ? { id: m.id, name: m.name, grid, kind: m.look[3] ?? 0 } : { id: null, name: BOTS[(i - people.length) % BOTS.length], grid, kind: 0 };
  });
  r.heat = { ...r.choice, no: (r.heat?.no ?? 0) + 1, seed: 1 + pick(900000), layout: pick(4), seats, ready: [], startAt: null, done: seats.map(() => null), closeAt: null, gain: null };
  r.stage = 'muat';
  r.nextAt = null;
  r.loadUntil = now + LOAD;
  return true;
}

export function ready(r: Room, id: string, no: number, now: number) {
  const h = r.heat;
  if (!h || h.no !== no || h.ready.includes(id)) return false;
  h.ready.push(id);
  return advance(r, now) || true;
}

const present = (r: Room) => (id: string) => find(r, id)?.gone === null;

export function arrive(r: Room, id: string, no: number, seat: number, time: number, now: number) {
  const h = r.heat;
  if (r.stage !== 'balap' || !h || h.no !== no || !h.seats[seat] || h.done[seat] !== null || h.startAt === null) return false;
  if (h.seats[seat].id !== id && !(h.seats[seat].id === null && runner(r, present(r)) === id)) return false;
  // Nobody is faster than the water allows, or arrives before the race got that far.
  const least = COURSES[h.course].length / 16;
  if (!(time > least) || time > (now - h.startAt) / 1000 + 2) return false;
  h.done[seat] = Math.round(time * 1000) / 1000;
  if (h.seats[seat].id && h.closeAt === null) h.closeAt = now + LATE;
  close(r, now);
  return true;
}

/** Ends the race as soon as nobody is on the way any more. */
function close(r: Room, now: number) {
  const h = r.heat;
  if (r.stage !== 'balap' || !h) return;
  const waiting = h.seats.some((s, i) => s.id && h.done[i] === null && present(r)(s.id));
  if (!waiting) h.closeAt = Math.min(h.closeAt ?? Infinity, now + 2500);
}

function finish(r: Room, now: number) {
  const h = r.heat!;
  const order = h.seats.map((_, i) => i).filter((i) => h.done[i] !== null).sort((a, b) => h.done[a]! - h.done[b]!);
  h.gain = h.seats.map((_, i) => (order.includes(i) ? POINTS[order.indexOf(i)] : 0));
  h.seats.forEach((s, i) => {
    const m = s.id && find(r, s.id);
    if (!m) return;
    m.points += h.gain![i];
    if (order[0] === i) m.wins++;
  });
  r.stage = 'hasil';
  if (r.open) {
    // An open room travels from river to river.
    const course = (h.course + 1) % COURSES.length;
    r.choice = { ...r.choice, course, weather: pick(3) ? COURSES[course].weather : pick(WEATHERS.length), level: 1 + pick(2) };
    r.nextAt = now + PAUSE;
  }
}

/** Everything that happens by itself. Returns whether something did. */
export function advance(r: Room, now: number): boolean {
  let changed = false;
  const racing = r.stage === 'muat' || r.stage === 'balap';
  for (const m of [...r.members]) {
    if (m.gone !== null && now - m.gone > (racing ? 60000 : 25000)) {
      remove(r, m.id, now);
      changed = true;
    }
  }
  const host = find(r, r.host);
  if (host && host.gone !== null && now - host.gone > 6000) {
    const next = here(r)[0];
    if (next) {
      r.host = next.id;
      changed = true;
    }
  }
  if (r.nextAt !== null && now >= r.nextAt && (r.stage === 'lobi' || r.stage === 'hasil')) {
    if (!begin(r, now)) r.nextAt = null;
    changed = true;
  }
  const h = r.heat;
  if (r.stage === 'muat' && h) {
    const people = h.seats.filter((s) => s.id && find(r, s.id)?.gone === null);
    if (!people.length) {
      r.stage = 'lobi';
      return true;
    }
    if (people.every((s) => h.ready.includes(s.id!)) || (now >= r.loadUntil! && h.ready.length)) {
      r.stage = 'balap';
      h.startAt = now + 1300;
      changed = true;
    } else if (now >= r.loadUntil!) {
      r.stage = 'lobi';
      r.nextAt = r.open ? now + WAIT : null;
      changed = true;
    }
  }
  if (r.stage === 'balap' && h && now >= Math.min(h.closeAt ?? Infinity, h.startAt! + LONGEST)) {
    finish(r, now);
    changed = true;
  }
  return changed;
}

/** When `advance` has something to do next. */
export function due(r: Room): number | null {
  const list: number[] = [];
  const racing = r.stage === 'muat' || r.stage === 'balap';
  for (const m of r.members) if (m.gone !== null) list.push(m.gone + (racing ? 60000 : 25000), ...(m.id === r.host && here(r).length ? [m.gone + 6000] : []));
  if (r.nextAt !== null) list.push(r.nextAt);
  if (r.stage === 'muat') list.push(r.loadUntil!);
  if (r.stage === 'balap') list.push(Math.min(r.heat!.closeAt ?? Infinity, r.heat!.startAt! + LONGEST));
  return list.length ? Math.min(...list) : null;
}

export const view = (r: Room): RoomView => ({
  code: r.code,
  host: r.host,
  open: r.open,
  stage: r.stage,
  choice: r.choice,
  mates: r.members.map(({ id, name, look, gone, points, wins }) => ({ id, name, look, here: gone === null, points, wins })),
  heat: r.heat,
  nextAt: r.nextAt,
});
