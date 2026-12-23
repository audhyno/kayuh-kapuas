import { LEVELS, Race, STEP, type Deed, type Setup } from './race.ts';
import { COURSES, WEATHERS } from './courses.ts';
import { KINDS } from './boat.ts';

/**
 * A race as the strokes that were made in it. The server plays it again and takes the time from there,
 * so a time on the leaderboard can only come from strokes that really lead to it.
 */
export interface Tape {
  setup: Setup;
  log: number[];
}

const MAX_DEEDS = 6000;

/** Steps since the last deed and the deed itself, packed into seven bits a byte. */
export function encodeLog(log: readonly number[]): string {
  const bytes: number[] = [];
  let last = 0;
  for (let i = 0; i < log.length; i += 2) {
    let v = (log[i] - last) * 8 + log[i + 1];
    last = log[i];
    while (v > 127) {
      bytes.push((v & 127) | 128);
      v = Math.floor(v / 128);
    }
    bytes.push(v);
  }
  let text = '';
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.slice(i, i + 4096));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeLog(text: string): number[] | null {
  if (!/^[\w-]{2,24000}$/.test(text)) return null;
  let raw: string;
  try {
    raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  const log: number[] = [];
  let tick = 0;
  let v = 0;
  let size = 1;
  for (let i = 0; i < raw.length; i++) {
    const b = raw.charCodeAt(i);
    v += (b & 127) * size;
    if (b & 128) {
      size *= 128;
      if (size > 2 ** 28) return null;
      continue;
    }
    const deed = v % 8;
    if (deed < 1 || deed > 6) return null;
    tick += Math.floor(v / 8);
    log.push(tick, deed);
    v = 0;
    size = 1;
  }
  return size === 1 && log.length && log.length <= MAX_DEEDS * 2 ? log : null;
}

const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;

/** Accepts only setups that the game itself can make. */
export function checkSetup(raw: Partial<Setup> | null | undefined): Setup | null {
  if (!raw || typeof raw !== 'object') return null;
  const { course, weather, level, seed, layout, kind, rivals } = raw;
  if (!whole(course, 0, COURSES.length - 1) || !whole(weather, 0, WEATHERS.length - 1) || !whole(level, 0, LEVELS.length - 1)) return null;
  if (!whole(seed, 0, 1e9) || !whole(layout, 0, 1e9) || !whole(kind, 0, KINDS.length - 1) || !whole(rivals, 0, 7)) return null;
  return { course, weather, level, seed, layout, kind, rivals, boost: 1, assist: false, seats: null, duo: 0 };
}

/** Plays a tape to the finish. Null when it never gets there. */
export function replay({ setup, log }: Tape, limit = 420): Race | null {
  const race = new Race(setup);
  race.start();
  let i = 0;
  while (race.phase !== 'selesai') {
    while (i < log.length && log[i] <= race.ticks) {
      race.redo(log[i + 1] as Deed);
      i += 2;
    }
    if (race.ticks * STEP > limit) return null;
    race.step();
    race.events.length = 0;
  }
  return race;
}
