import { isKampung } from './league.ts';
import { dayOf, isGroup } from './sim/boards.ts';
import { KINDS } from './sim/boat.ts';
import { cleanName } from './sim/ghost.ts';
import type { Entry } from '../server/scores.ts';
import { BOAT_LEVEL, fresh, levelOf, type Progress } from './progress.ts';
import { HATS, LIVERIES, TRAILS } from './world/sampan.ts';

const KEY = 'kayuh-kapuas';

export interface Saved extends Progress {
  /** 1 for the first version of this game, which knew one river and gave coats away by oranges picked up. */
  v: 2;
  name: string;
  course: number;
  level: number;
  /** Chosen weather for each river. */
  weather: number[];
  sound: boolean;
  music: boolean;
  buzz: boolean;
  quality: 'otomatis' | 'bagus' | 'ringan';
  assist: boolean;
  /** Best times in hundredths of a second, by river and level: "0/1". */
  best: Record<string, number>;
  /** Coat, hat, trail, kind of boat. */
  look: [number, number, number, number];
  coats: number[];
  hats: number[];
  trails: number[];
  /** Best time in the race of the day. */
  daily: { day: string; best: number };
  /** Known only to this browser; the server derives the public id from it. */
  secret: string;
  /** Times that still have to reach the leaderboard. */
  queue: Entry[];
  /** Things that were explained already. */
  taught: string[];
  /** District for the league, -1 while none is chosen, and the last week whose cup was handed out. */
  kampung: number;
  cupWeek: string;
  /** Groups that this player belongs to. */
  groups: { code: string; name: string }[];
  /** Twelve letters under which a copy lies on the server; empty without one. */
  code: string;
  /** When something was last won, bought or changed. */
  at: number;
}

const newSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');

function start(): Saved {
  return { v: 2, ...fresh(), name: '', course: 0, level: 0, weather: [0, 1, 3], sound: true, music: true, buzz: true, quality: 'otomatis', assist: false, best: {}, look: [0, 0, 0, 0], coats: [0], hats: [0], trails: [0], daily: { day: '', best: 0 }, secret: newSecret(), queue: [], taught: [], kampung: -1, cupWeek: '', groups: [], code: '', at: 0 };
}

/** Price of the first six coats in the first version. */
const OLD_PRICES = [0, 30, 80, 150, 230, 330];
const whole = (v: unknown, below = Number.MAX_SAFE_INTEGER): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < below;
const places = (v: unknown, count: number) => [...new Set([0, ...(Array.isArray(v) ? v.filter((n) => whole(n, count)) : [])])];

/** Reads saved data of any version. Whatever is damaged starts fresh; the rest is kept. */
export function read(raw: any): Saved {
  const s = start();
  if (!raw || typeof raw !== 'object') return s;
  if (typeof raw.name === 'string') s.name = cleanName(raw.name);
  if (whole(raw.level, 3)) s.level = raw.level;
  if (typeof raw.sound === 'boolean') s.sound = raw.sound;
  if (raw.v !== 2) {
    if (Array.isArray(raw.best)) raw.best.slice(0, 3).forEach((t: unknown, i: number) => whole(t) && t && (s.best[`0/${i}`] = t));
    if (whole(raw.oranges)) {
      s.oranges = s.wallet = raw.oranges;
      s.coats = OLD_PRICES.map((_, i) => i).filter((i) => OLD_PRICES[i] <= raw.oranges);
    }
    if (whole(raw.livery) && s.coats.includes(raw.livery)) s.look[0] = raw.livery;
    return s;
  }
  for (const k of ['xp', 'wallet', 'oranges', 'races', 'wins', 'skies', 'days', 'online', 'onlineWins', 'near', 'duos', 'groupRaces', 'cups', 'at'] as const) if (whole(raw[k])) s[k] = raw[k];
  if (whole(raw.course, 3)) s.course = raw.course;
  for (const k of ['music', 'buzz', 'assist'] as const) if (typeof raw[k] === 'boolean') s[k] = raw[k];
  if (['otomatis', 'bagus', 'ringan'].includes(raw.quality)) s.quality = raw.quality;
  s.weather = s.weather.map((w, i) => (whole(raw.weather?.[i], 4) ? raw.weather[i] : w));
  s.won = s.won.map((w, i) => (whole(raw.won?.[i], 8) ? raw.won[i] : w));
  if (raw.best && typeof raw.best === 'object') for (const [k, t] of Object.entries(raw.best)) if (/^[0-2]\/[0-2]$/.test(k) && whole(t) && t) s.best[k] = t;
  if (raw.stars && typeof raw.stars === 'object') for (const [k, n] of Object.entries(raw.stars)) if (/^[klp][1-6]$/.test(k) && whole(n, 8)) s.stars[k] = n;
  if (Array.isArray(raw.medals)) s.medals = [...new Set(raw.medals.filter((m: unknown) => typeof m === 'string'))] as string[];
  if (Array.isArray(raw.taught)) s.taught = raw.taught.filter((m: unknown) => typeof m === 'string');
  if (raw.fests && typeof raw.fests === 'object') for (const [k, n] of Object.entries(raw.fests)) if (/^[a-z-]{4,30}-\d{4}$/.test(k) && whole(n, 1e6)) s.fests[k] = n;
  if (isKampung(raw.kampung)) s.kampung = raw.kampung;
  if (typeof raw.cupWeek === 'string') s.cupWeek = raw.cupWeek.slice(0, 10);
  if (typeof raw.code === 'string' && isCode(raw.code)) s.code = raw.code;
  if (Array.isArray(raw.groups)) s.groups = raw.groups.filter((g: any) => g && isGroup(String(g.code)) && typeof g.name === 'string').map((g: any) => ({ code: g.code, name: cleanName(g.name, 26) })).slice(0, 12);
  s.coats = places(raw.coats, LIVERIES.length);
  s.hats = places(raw.hats, HATS.length);
  s.trails = places(raw.trails, TRAILS.length);
  const { level } = levelOf(s.xp);
  if (Array.isArray(raw.look)) {
    const [coat, hat, trail, kind] = raw.look;
    s.look = [s.coats.includes(coat) ? coat : 0, s.hats.includes(hat) ? hat : 0, s.trails.includes(trail) ? trail : 0, whole(kind, KINDS.length) && BOAT_LEVEL[kind] <= level ? kind : 0];
  }
  if (raw.missions && /^\d{4}-\d\d-\d\d$/.test(raw.missions.day)) s.missions = { day: raw.missions.day, done: [0, 1, 2].map((i) => (whole(raw.missions.done?.[i]) ? raw.missions.done[i] : 0)), paid: [0, 1, 2].map((i) => raw.missions.paid?.[i] === true) };
  if (raw.daily && typeof raw.daily.day === 'string' && whole(raw.daily.best)) s.daily = { day: raw.daily.day, best: raw.daily.best };
  if (typeof raw.secret === 'string' && /^[\w-]{20,64}$/.test(raw.secret)) s.secret = raw.secret;
  if (Array.isArray(raw.queue)) s.queue = raw.queue.filter((q: any) => q && typeof q.log === 'string' && q.setup).slice(-6);
  return s;
}

/** Letters of a code: none that look like another one. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const isCode = (text: string) => /^[A-HJ-NPR-Z]{12}$/.test(text);
export const newCode = () => [...crypto.getRandomValues(new Uint32Array(12))].map((n) => LETTERS[n % LETTERS.length]).join('');
/** "ABCDEFGHJKLM" as "ABCD-EFGH-JKLM", which is easier to copy by hand. */
export const showCode = (code: string) => code.match(/.{4}/g)!.join('-');

const both = (a: number[], b: number[]) => [...new Set([...a, ...b])].sort((x, y) => x - y);

/**
 * Brings two saves together, and nothing that was won gets lost. `here` is this phone, `there` the copy.
 * When both come from the same player the newer one knows how many oranges are left; otherwise the richer one wins.
 * The leaderboards know the player of the copy, so that one goes on.
 */
export function merge(here: Saved, there: Saved): Saved {
  const same = here.secret === there.secret;
  const [old, now] = same && here.at > there.at ? [there, here] : [here, there];
  const out: Saved = structuredClone(now);
  out.secret = there.secret;
  out.name = now.name || old.name;
  if (!same) out.wallet = Math.max(old.wallet, now.wallet);
  for (const k of ['xp', 'oranges', 'races', 'wins', 'days', 'online', 'onlineWins', 'near', 'duos', 'groupRaces', 'cups', 'at'] as const) out[k] = Math.max(old[k], now[k]);
  out.skies |= old.skies;
  out.won = now.won.map((w, i) => w | old.won[i]);
  for (const [k, t] of Object.entries(old.best)) out.best[k] = Math.min(t, out.best[k] ?? t);
  for (const [k, n] of Object.entries(old.stars)) out.stars[k] = n | (out.stars[k] ?? 0);
  for (const [k, n] of Object.entries(old.fests)) out.fests[k] = Math.max(n, out.fests[k] ?? 0);
  out.medals = [...new Set([...now.medals, ...old.medals])];
  out.taught = [...new Set([...now.taught, ...old.taught])];
  out.coats = both(now.coats, old.coats);
  out.hats = both(now.hats, old.hats);
  out.trails = both(now.trails, old.trails);
  if (out.kampung < 0) out.kampung = old.kampung;
  if (old.cupWeek > out.cupWeek) out.cupWeek = old.cupWeek;
  out.groups = [...now.groups, ...old.groups.filter((g) => !now.groups.some((x) => x.code === g.code))].slice(0, 12);
  if (old.missions.day === out.missions.day) {
    out.missions.done = out.missions.done.map((n, i) => Math.max(n, old.missions.done[i]));
    out.missions.paid = out.missions.paid.map((x, i) => x || old.missions.paid[i]);
  }
  if (old.daily.day === out.daily.day && old.daily.best) out.daily.best = Math.min(old.daily.best, out.daily.best || Infinity);
  // Times that wait on this phone still have to be sent, and its picture and sound stay as they are.
  out.queue = here.queue;
  for (const k of ['sound', 'music', 'buzz', 'assist'] as const) out[k] = here[k];
  out.quality = here.quality;
  out.code = there.code;
  return out;
}

let raw: unknown = null;
try {
  raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
} catch {
  // Damaged or blocked storage: start fresh.
}

/** Settings and progress in this browser. Works without storage too, it just forgets. */
export const saved: Saved = read(raw);

/** Called after every change, so that the copy on the server can follow. */
let follow: () => void = () => {};
export const watch = (call: () => void) => (follow = call);

export function save(change: Partial<Saved> = {}, news = true) {
  Object.assign(saved, change);
  if (news) {
    saved.at = Date.now();
    follow();
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Private window or full storage.
  }
}
// The secret has to be the same next time.
save({}, false);

/** Best time of today's race, 0 when there is none yet. */
export const bestToday = () => (saved.daily.day === dayOf(Date.now()) ? saved.daily.best : 0);
