import { randomInt } from 'node:crypto';
import { roomPoints } from '../src/league.ts';
import { COMMON, COURSES } from '../src/sim/courses.ts';
import { MOST, POINTS, runner, speaker, type Chair, type Choice, type Heat, type Mate, type RoomView, type Stage } from '../src/sim/lobby.ts';
import { CREWS, LEVELS } from '../src/sim/race.ts';
import { Refusal } from './scores.ts';

/** Rules of a room. Nothing in here knows about sockets or the database. */
export interface Member extends Omit<Mate, 'here'> {
  secret: string;
  /** Public id on the leaderboards, if there is one. */
  pid: string;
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
/** Part of the river that somebody has to come before it counts for something. */
export const TRIED = 0.15;

const whole = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;
const pick = (n: number) => randomInt(n);

export const here = (r: Room) => r.members.filter((m) => m.gone === null);
export const find = (r: Room, id: string) => r.members.find((m) => m.id === id);

export function makeRoom(code: string, open: boolean, duo = false): Room {
  const course = open ? pick(COURSES.length) : 0;
  return { code, rev: 0, host: '', open, stage: 'lobi', choice: { course, weather: COURSES[course].weather, level: 1, boats: 5, duo }, members: [], heat: null, nextAt: null, loadUntil: null };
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
  if (whole(c.weather, COMMON)) next.weather = c.weather;
  if (whole(c.level, LEVELS.length)) next.level = c.level;
  if (whole(c.boats, MOST + 1) && c.boats >= 1) next.boats = c.boats;
  if (typeof c.duo === 'boolean') next.duo = c.duo;
  r.choice = next;
  return true;
}

export function begin(r: Room, now: number) {
  const people = here(r);
  if (!people.length || r.stage === 'muat' || r.stage === 'balap') return false;
  const no = (r.heat?.no ?? 0) + 1;
  // Two by two into the boats, in the order in which people came. Whoever is left over paddles alone.
  const crews = r.choice.duo ? Array.from({ length: Math.ceil(people.length / 2) }, (_, i) => people.slice(i * 2, i * 2 + 2)) : people.map((m) => [m]);
  const count = Math.max(crews.length, r.choice.boats);
  // Everyone gets another place on the starting line each time.
  const spots = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const k = pick(i + 1);
    [spots[i], spots[k]] = [spots[k], spots[i]];
  }
  const seats = spots.map((grid, i): Chair => {
    const [m, mate] = crews[i] ?? [];
    if (!m) return { id: null, mate: null, left: null, name: BOTS[(i - crews.length) % BOTS.length], grid, kind: 0 };
    // They change sides from race to race.
    return { id: m.id, mate: mate?.id ?? null, left: mate ? (no % 2 ? m.id : mate.id) : null, name: mate ? `${first(m.name)} & ${first(mate.name)}` : m.name, grid, kind: m.look[3] ?? 0 };
  });
  r.heat = { ...r.choice, no, seed: 1 + pick(900000), layout: pick(4), seats, ready: [], startAt: null, done: seats.map(() => null), closeAt: null, gain: null, way: seats.map(() => 0), league: {} };
  r.stage = 'muat';
  r.nextAt = null;
  r.loadUntil = now + LOAD;
  return true;
}

const first = (name: string) => [...name.split(' ')[0]].slice(0, 9).join('');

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
  if (h.seats[seat].id ? speaker(h.seats[seat], present(r)) !== id : runner(r, present(r)) !== id) return false;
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
  const waiting = h.seats.some((s, i) => h.done[i] === null && speaker(s, present(r)));
  if (!waiting) h.closeAt = Math.min(h.closeAt ?? Infinity, now + 2500);
}

function finish(r: Room, now: number) {
  const h = r.heat!;
  const order = h.seats.map((_, i) => i).filter((i) => h.done[i] !== null).sort((a, b) => h.done[a]! - h.done[b]!);
  // Whoever was still on the river gets half the points of the place, by how far they came.
  const least = COURSES[h.course].length * TRIED;
  const late = h.seats.map((_, i) => i).filter((i) => h.seats[i].id && h.done[i] === null && h.way[i] >= least).sort((a, b) => h.way[b] - h.way[a]);
  h.gain = h.seats.map((_, i) => (order.includes(i) ? POINTS[order.indexOf(i)] : late.includes(i) ? Math.ceil(POINTS[order.length + late.indexOf(i)] / 2) : 0));
  h.seats.forEach((s, i) => {
    for (const id of [s.id, s.mate]) {
      const m = id && find(r, id);
      if (!m) continue;
      m.points += h.gain![i];
      if (order[0] === i) m.wins++;
    }
  });
  r.stage = 'hasil';
  if (r.open) {
    // An open room travels from river to river.
    const course = (h.course + 1) % COURSES.length;
    r.choice = { ...r.choice, course, weather: pick(3) ? COURSES[course].weather : pick(COMMON), level: 1 + pick(2) };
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
    const people = h.seats.flatMap((s) => [s.id, s.mate]).filter((id) => id && present(r)(id)) as string[];
    if (!people.length) {
      r.stage = 'lobi';
      return true;
    }
    if (people.every((id) => h.ready.includes(id)) || (now >= r.loadUntil! && h.ready.length)) {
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

/** What everybody brought in for the league, once a race is over. */
export function earnings(r: Room): { m: Member; points: number }[] {
  const h = r.heat;
  if (!h?.gain) return [];
  const crews = h.seats.flatMap((s, i) => [s.id, s.mate].filter(Boolean).map((id) => ({ m: find(r, id!), points: h.gain![i] })));
  return crews.filter((c): c is { m: Member; points: number } => !!c.m && c.points > 0 && !!c.m.pid && c.m.kampung >= 0).map((c) => ({ m: c.m, points: roomPoints(c.points, crews.length) }));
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
  mates: r.members.map(({ id, name, look, gone, points, wins, kampung }) => ({ id, name, look, here: gone === null, points, wins, kampung })),
  heat: r.heat,
  nextAt: r.nextAt,
});
