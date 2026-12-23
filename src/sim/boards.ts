import { COURSES } from './courses.ts';
import { random } from './math.ts';
import { setup, type Setup } from './race.ts';

/** Pontianak lives seven hours ahead of UTC, all year round. */
const local = (now: number) => new Date(now + 7 * 3600e3);
/** The day in Pontianak: "2026-12-23". */
export const dayOf = (now: number) => local(now).toISOString().slice(0, 10);

/** The week in Pontianak, by the day on which it begins (Monday). */
export function weekOf(now: number): string {
  const d = local(now);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Milliseconds until the next day in Pontianak. */
export const untilTomorrow = (now: number) => 864e5 - ((now + 7 * 3600e3) % 864e5);

/** Everybody races the same river on the same day: same weather, same logs, same rivals. */
export function daily(day: string): Setup {
  const n = Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
  const rnd = random(n * 131 + 7);
  const course = n % COURSES.length;
  return setup({ course, weather: Math.floor(rnd() * 4), level: rnd() < 0.6 ? 1 : 2, seed: 1 + Math.floor(rnd() * 9e5), layout: n, rivals: 4 });
}

/** The way a river is raced for its own leaderboard: its usual weather and its usual logs. */
export const official = (s: Setup) => s.weather === COURSES[s.course].weather && s.layout === 0 && s.rivals === 4 && s.boost === 1 && !s.assist && !s.seats;

export const dailyBoard = (day: string) => `h:${day}`;
export const courseBoard = (course: number) => `r${course}`;
export const weekBoard = (course: number, now: number) => `r${course}:${weekOf(now)}`;
export const isBoard = (text: string) => /^(h:\d{4}-\d\d-\d\d|r\d(:\d{4}-\d\d-\d\d)?|g:[A-Z]{5}:\d{4}-\d\d-\d\d|e:[a-z-]{4,30}-\d{4})$/.test(text);

/* ---------- Groups ---------- */

export const isGroup = (code: string) => /^[A-Z]{5}$/.test(code);
/** A group races somewhere else every week. Two computers join in, the rest are ghosts of the group. */
export function groupRace(code: string, week: string): Setup {
  const n = Math.round(Date.parse(`${week}T00:00:00Z`) / 6048e5);
  const own = [...code].reduce((a, c) => (a * 23 + c.charCodeAt(0)) % 900001, 3);
  const rnd = random(own + n * 7919);
  return setup({ course: (own + n) % COURSES.length, weather: Math.floor(rnd() * 4), level: 1, seed: 1 + Math.floor(rnd() * 9e5), layout: 1 + Math.floor(rnd() * 5000), rivals: 2 });
}
export const groupBoard = (code: string, week: string) => `g:${code}:${week}`;

/** One line of a leaderboard. */
export interface Line {
  id: string;
  name: string;
  /** Hundredths of a second. */
  time: number;
  /** Coat of paint, hat, trail, kind of boat. */
  look: number[];
}
export interface Placing {
  board: string;
  rank: number;
  total: number;
  /** The player's own best time on this board, and whether it is new. */
  best: number;
  fresh: boolean;
  /** Whoever is just ahead. */
  next: { id: string; name: string; by: number } | null;
}
