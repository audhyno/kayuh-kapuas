import { clamp, exp } from './math.ts';
import { COURSES } from './courses.ts';

/** One finished run, small enough to travel inside a link. */
export interface Run {
  name: string;
  course: number;
  level: number;
  /** Hundredths of a second. */
  time: number;
  /** Place on the river every half second: metres along, metres to the right. */
  track: { s: number; d: number }[];
}

export const EVERY = 0.5;
export const NAME_MAX = 18;
/** Links of the first version stored places across the river more finely, but could not reach the canal. The third one knows more than one river. */
const VERSION = 3;
const ALONG = 0.05;
const ACROSS: Record<number, number> = { 1: 0.25, 2: 0.45, 3: 0.45 };
const MAX_POINTS = 1200;

export const cleanName = (raw: string, most = NAME_MAX) => [...raw.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, most).join('').trim();

function checksum(bytes: Uint8Array): number {
  let a = 7;
  for (const b of bytes) a = (a * 31 + b) & 0xff;
  return a;
}

export function encodeRun(run: Run): string {
  const name = new TextEncoder().encode(cleanName(run.name));
  const points = run.track.slice(0, MAX_POINTS);
  const body = new Uint8Array(6 + name.length + points.length * 2);
  body.set([VERSION, run.level | (run.course << 4), run.time >> 16, (run.time >> 8) & 255, run.time & 255, name.length]);
  body.set(name, 6);
  let i = 6 + name.length;
  let s = 0;
  for (const p of points) {
    // Step from the rounded place, so that rounding never adds up.
    const step = clamp(Math.round((p.s - s) / ALONG), 0, 255);
    s += step * ALONG;
    body[i++] = step;
    body[i++] = clamp(Math.round(p.d / ACROSS[VERSION]), -128, 127) & 255;
  }
  const all = new Uint8Array(body.length + 1);
  all.set(body);
  all[body.length] = checksum(body);
  return btoa(String.fromCharCode(...all)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads a run from a link. Anything damaged or made up wrongly gives null. */
export function decodeRun(text: string): Run | null {
  if (!/^[\w-]{12,4000}$/.test(text)) return null;
  let all: Uint8Array;
  try {
    all = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const body = all.subarray(0, -1);
  const across = ACROSS[body[0]];
  if (!across || checksum(body) !== all[all.length - 1]) return null;
  const level = body[1] & 15;
  const course = body[0] > 2 ? body[1] >> 4 : 0;
  if (!COURSES[course]) return null;
  const { length } = COURSES[course];
  const time = (body[2] << 16) | (body[3] << 8) | body[4];
  const from = 6 + body[5];
  const count = (body.length - from) / 2;
  if (level > 2 || time < 3000 || time > 60000 || count < 20 || count > MAX_POINTS || !Number.isInteger(count)) return null;
  const name = cleanName(new TextDecoder().decode(body.subarray(6, from)));
  const track = [];
  let s = 0;
  for (let i = from; i < body.length; i += 2) {
    s += body[i] * ALONG;
    track.push({ s, d: ((body[i + 1] << 24) >> 24) * across });
  }
  if (Math.abs(track.length * EVERY - time / 100) > 2 || s < length - 40 || s > length + 60) return null;
  return { name: name || 'Temanmu', course, level, time, track };
}

/** Smooth place of a run at any moment. */
export function follow(run: Run, time: number): { s: number; d: number } {
  const t = run.track;
  const f = clamp(time / EVERY, 0, t.length - 1);
  const i = Math.min(Math.floor(f), t.length - 2);
  const u = f - i;
  const p = [t[Math.max(0, i - 1)], t[i], t[i + 1], t[Math.min(t.length - 1, i + 2)]];
  const mix = (k: 's' | 'd') =>
    0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * u + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * u * u + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * u * u * u);
  // After its last point the run glides on over the line.
  const extra = Math.max(0, time - (t.length - 1) * EVERY);
  return { s: mix('s') + extra * 6 * exp(-extra * 0.4), d: mix('d') };
}
