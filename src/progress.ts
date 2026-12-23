import { TRIPS, allStars, reached, starsOf } from './career.ts';
import { dayOf } from './sim/boards.ts';
import { FEST_RACES } from './sim/events.ts';
import { random } from './sim/math.ts';

/** What a finished race looks like to missions, medals and stars. */
export interface Report {
  mode: 'bebas' | 'hari' | 'jelajah' | 'bareng' | 'lawan' | 'grup' | 'acara';
  course: number;
  weather: number;
  level: number;
  kind: number;
  rank: number;
  boats: number;
  /** Seconds. */
  time: number;
  /** Lead over the second, in seconds, when the race was won. */
  lead: number;
  /** Faster than the ghost it was raced against. */
  beat: boolean;
  oranges: number;
  bumps: number;
  near: number;
  gas: number;
  drinks: number;
  canal: number;
  streak: number;
  /** Strokes on the beat, in percent. */
  clean: number;
  draft: number;
  passed: number;
  trip?: string;
  /** Feast that the race belonged to. */
  fest?: string;
  /** Somebody else paddled on the other side. */
  duo?: boolean;
  /** Part of the river that was done when the race was closed; 1 or nothing for those who arrived. */
  part?: number;
}

/** Everything that grows with playing. Kept in the browser. */
export interface Progress {
  xp: number;
  /** Oranges to spend, and all oranges ever picked up. */
  wallet: number;
  oranges: number;
  races: number;
  wins: number;
  /** Per river: races won at each level, as a bit per level. */
  won: number[];
  /** Kinds of weather in which a race was finished, one bit each. */
  skies: number;
  /** Days with a race of the day. */
  days: number;
  online: number;
  onlineWins: number;
  near: number;
  stars: Record<string, number>;
  medals: string[];
  missions: { day: string; done: number[]; paid: boolean[] };
  /** Races finished in each feast. */
  fests: Record<string, number>;
  /** Races in a shared boat, races for a group, and weeks in which the own kampung won. */
  duos: number;
  groupRaces: number;
  cups: number;
}
export const fresh = (): Progress => ({ xp: 0, wallet: 0, oranges: 0, races: 0, wins: 0, won: [0, 0, 0], skies: 0, days: 0, online: 0, onlineWins: 0, near: 0, stars: {}, medals: [], missions: { day: '', done: [0, 0, 0], paid: [false, false, false] }, fests: {}, duos: 0, groupRaces: 0, cups: 0 });

/* ---------- Levels ---------- */

export const TITLES: [number, string][] = [[1, 'Anak Parit'], [3, 'Pengayuh Kampung'], [6, 'Juragan Sampan'], [10, 'Penambang Ulung'], [15, 'Panglima Sungai'], [20, 'Laksamana Kapuas'], [30, 'Penjaga Khatulistiwa']];
/** Experience between a level and the next. */
const step = (level: number) => 90 + 35 * (level - 1);
export function levelOf(xp: number): { level: number; into: number; of: number; title: string } {
  let level = 1;
  let rest = xp;
  while (rest >= step(level)) rest -= step(level++);
  return { level, into: rest, of: step(level), title: TITLES.filter(([n]) => n <= level).at(-1)![1] };
}
/** Level that opens each kind of boat. */
export const BOAT_LEVEL = [1, 3, 6, 10];

/* ---------- Missions ---------- */

export interface Mission {
  text: string;
  goal: number;
  /** How much a race adds. */
  add: (r: Report) => number;
  /** Also counts in a race that was closed before one arrived. */
  part?: boolean;
}
const RIVERS = ['Sungai Kapuas', 'Sungai Landak', 'parit kota'];
const POOL: ((rnd: () => number) => Mission)[] = [
  (r) => ({ text: '', goal: 40 + Math.floor(r() * 4) * 10, part: true, add: (x) => x.oranges }),
  (r) => ({ text: '', goal: 3 + Math.floor(r() * 4), part: true, add: (x) => x.near }),
  (r) => ({ text: '', goal: 8 + Math.floor(r() * 3) * 2, part: true, add: (x) => x.gas }),
  (r) => {
    const c = Math.floor(r() * 3);
    return { text: `Dua kali sampai finis di ${RIVERS[c]}`, goal: 2, add: (x) => (x.course === c ? 1 : 0) };
  },
  (r) => ({ text: '', goal: 1 + Math.floor(r() * 2), add: (x) => (x.rank === 1 && x.boats > 1 ? 1 : 0) }),
  () => ({ text: 'Satu balapan tanpa nabrak', goal: 1, add: (x) => (x.bumps === 0 ? 1 : 0) }),
  () => ({ text: '25 kayuhan pas berturut-turut', goal: 1, part: true, add: (x) => (x.streak >= 25 ? 1 : 0) }),
  () => ({ text: 'Balapan hujan-hujanan', goal: 1, add: (x) => (x.weather === 2 ? 1 : 0) }),
  () => ({ text: 'Balapan malam', goal: 1, add: (x) => (x.weather === 3 ? 1 : 0) }),
  () => ({ text: 'Ikut tantangan hari ini', goal: 1, add: (x) => (x.mode === 'hari' ? 1 : 0) }),
  (r) => ({ text: '', goal: 4 + Math.floor(r() * 3) * 2, part: true, add: (x) => x.passed }),
  () => ({ text: '20 detik menempel di belakang sampan lain', goal: 20, part: true, add: (x) => Math.floor(x.draft) }),
];
const WORDS: Record<number, (n: number) => string> = { 0: (n) => `Pungut ${n} jeruk`, 1: (n) => `Nyaris nabrak ${n} kali`, 2: (n) => `Ngegas ${n} kali`, 4: (n) => (n === 1 ? 'Menang sekali' : `Menang ${n} kali`), 10: (n) => `Salip lawan ${n} kali` };
export const REWARD = { oranges: 25, xp: 35 };

/** Three missions, the same for everyone on that day. */
export function missionsOf(day: string): Mission[] {
  const rnd = random(Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5) * 977 + 5);
  const left = POOL.map((_, i) => i);
  return [0, 1, 2].map(() => {
    const i = left.splice(Math.floor(rnd() * left.length), 1)[0];
    const m = POOL[i](rnd);
    return { ...m, text: m.text || WORDS[i](m.goal) };
  });
}

/** Missions of today with what was done so far. A new day starts from nothing, and nothing is lost by staying away. */
export function today(p: Progress, now: number): { mission: Mission; done: number; paid: boolean }[] {
  const day = dayOf(now);
  const here = p.missions.day === day ? p.missions : { done: [0, 0, 0], paid: [false, false, false] };
  return missionsOf(day).map((mission, i) => ({ mission, done: Math.min(mission.goal, here.done[i] ?? 0), paid: !!here.paid[i] }));
}

/* ---------- Medals ---------- */

export interface Medal {
  id: string;
  name: string;
  text: string;
  /** Looks at everything so far, with the last race counted in. */
  is: (p: Progress, r: Report) => boolean;
}
const every = (p: Progress, level: number) => p.won.every((w) => w & (1 << level));
export const MEDALS: Medal[] = [
  { id: 'mulai', name: 'Basah kaki', text: 'Selesaikan balapan pertama', is: (p) => p.races >= 1 },
  { id: 'menang', name: 'Juara kampung', text: 'Menang sekali', is: (p) => p.wins >= 1 },
  { id: 'nol', name: 'Nol derajat', text: 'Menang sampai garis khatulistiwa', is: (p) => p.won[0] > 0 },
  { id: 'dua', name: 'Dua sungai', text: 'Menang di Sungai Landak', is: (p) => p.won[1] > 0 },
  { id: 'naga', name: 'Kejar naga', text: 'Menang di Seribu Parit', is: (p) => p.won[2] > 0 },
  { id: 'raja', name: 'Raja tiga sungai', text: 'Menang di ketiga rute lawan Juara', is: (p) => every(p, 2) },
  { id: 'cuaca', name: 'Segala cuaca', text: 'Finis waktu senja, pagi, hujan, dan malam', is: (p) => (p.skies & 15) === 15 },
  { id: 'bersih', name: 'Kopi tak tumpah', text: 'Menang tanpa nabrak sama sekali', is: (_, r) => r.rank === 1 && r.boats > 1 && r.bumps === 0 },
  { id: 'nyaris', name: 'Urat baja', text: 'Nyaris nabrak 5 kali dalam satu balapan', is: (_, r) => r.near >= 5 },
  { id: 'irama', name: 'Irama gambus', text: '40 kayuhan pas berturut-turut', is: (_, r) => r.streak >= 40 },
  { id: 'jauh', name: 'Sendirian di depan', text: 'Menang dengan jarak 5 detik lawan Sengit atau Juara', is: (_, r) => r.rank === 1 && r.lead >= 5 && r.level > 0 },
  { id: 'hemat', name: 'Tenaga dalam', text: 'Menang tanpa ngegas lawan Sengit atau Juara', is: (_, r) => r.rank === 1 && r.boats > 1 && r.gas === 0 && r.level > 0 },
  { id: 'jeruk', name: 'Juragan jeruk', text: 'Pungut 500 jeruk', is: (p) => p.oranges >= 500 },
  { id: 'gudang', name: 'Gudang jeruk', text: 'Pungut 2.500 jeruk', is: (p) => p.oranges >= 2500 },
  { id: 'bayang', name: 'Kejar bayangan', text: 'Kalahkan bayangan orang lain', is: (_, r) => r.beat },
  { id: 'hari', name: 'Sarapan sungai', text: 'Ikut tantangan harian di 7 hari yang berbeda', is: (p) => p.days >= 7 },
  { id: 'bareng', name: 'Ramai-ramai', text: 'Balapan bareng orang lain', is: (p) => p.online >= 1 },
  { id: 'jago', name: 'Jago sungai', text: 'Menang 5 kali di balapan bareng', is: (p) => p.onlineWins >= 5 },
  { id: 'dayung', name: 'Seia sekata', text: 'Finis berdua dalam satu sampan', is: (p) => p.duos >= 1 },
  { id: 'grup', name: 'Satu rombongan', text: 'Ikut lomba grup', is: (p) => p.groupRaces >= 1 },
  { id: 'pesta', name: 'Tamu pesta', text: 'Dapatkan satu corak acara', is: (p) => Object.values(p.fests).some((n) => n >= FEST_RACES) },
  { id: 'piala', name: 'Piala kampung', text: 'Ikut membawa kampungmu juara Liga', is: (p) => p.cups >= 1 },
  { id: 'datok', name: 'Restu Datok', text: 'Kalahkan Datok Kapuas', is: (p) => !!((p.stars.p6 ?? 0) & 2) },
  { id: 'bintang', name: 'Langit penuh', text: 'Kumpulkan semua bintang Jelajah', is: (p) => allStars(p.stars) === TRIPS.length * 3 },
];

/* ---------- After a race ---------- */

export interface Gain {
  xp: number;
  /** Where the experience came from. */
  parts: [string, number][];
  oranges: number;
  from: ReturnType<typeof levelOf>;
  to: ReturnType<typeof levelOf>;
  medals: Medal[];
  missions: { text: string; from: number; done: number; goal: number; paid: boolean }[];
  /** Goals of the trip that were reached now, and stars that are new. */
  goals: boolean[] | null;
  stars: number;
}

/** Adds a finished race. Changes `p` and tells what came of it. */
export function finishRace(p: Progress, r: Report, now: number): Gain {
  const from = levelOf(p.xp);
  const whole = (r.part ?? 1) >= 1;
  const parts: [string, number][] = [];
  if (whole) parts.push(['Sampai finis', 30]);
  else if (r.part! >= 0.15) parts.push([`Menempuh ${Math.round(r.part! * 100)}% sungai`, Math.round(30 * r.part!)]);
  if (whole && r.boats > 1) {
    const place = Math.round((36 * (r.boats - r.rank)) / (r.boats - 1));
    if (place) parts.push([r.rank === 1 ? 'Juara 1' : `Posisi ${r.rank}`, place + (r.rank === 1 ? 10 : 0)]);
  }
  if (whole && r.level) parts.push([r.level === 1 ? 'Lawan Sengit' : 'Lawan Juara', r.level * 12]);
  if (r.clean >= 80) parts.push(['Irama rapi', 10]);
  if (r.mode === 'hari') parts.push(['Tantangan harian', 20]);
  if (r.mode === 'acara') parts.push(['Balapan acara', 20]);
  if (r.mode === 'grup') parts.push(['Lomba grup', 20]);
  if (r.mode === 'bareng' && (whole || r.part! >= 0.15)) parts.push([r.duo ? 'Satu sampan berdua' : 'Balapan bareng', whole ? 25 : 15]);
  let oranges = r.oranges;

  p.oranges += r.oranges;
  p.near += r.near;
  if (whole) {
    p.races++;
    p.skies |= 1 << r.weather;
    if (r.rank === 1 && r.boats > 1) {
      p.wins++;
      p.won[r.course] |= 1 << r.level;
    }
    if (r.mode === 'bareng') {
      p.online++;
      if (r.rank === 1) p.onlineWins++;
      if (r.duo) p.duos++;
    }
    if (r.mode === 'grup') p.groupRaces++;
    if (r.fest) p.fests[r.fest] = (p.fests[r.fest] ?? 0) + 1;
  }

  const day = dayOf(now);
  if (p.missions.day !== day) p.missions = { day, done: [0, 0, 0], paid: [false, false, false] };
  const missions = missionsOf(day).map((m, i) => {
    const before = p.missions.done[i];
    const done = Math.min(m.goal, before + (whole || m.part ? m.add(r) : 0));
    p.missions.done[i] = done;
    const paid = done >= m.goal && !p.missions.paid[i];
    if (paid) {
      p.missions.paid[i] = true;
      oranges += REWARD.oranges;
      parts.push(['Misi selesai', REWARD.xp]);
    }
    return { text: m.text, from: before, done, goal: m.goal, paid };
  });

  let goals: boolean[] | null = null;
  let stars = 0;
  const trip = TRIPS.find((t) => t.id === r.trip);
  if (trip) {
    goals = trip.goals.map((g) => reached(g, r));
    const old = p.stars[trip.id] ?? 0;
    const mask = old | goals.reduce((n, ok, i) => n | (ok ? 1 << i : 0), 0);
    stars = starsOf(mask) - starsOf(old);
    if (mask) p.stars[trip.id] = mask;
    if (stars) {
      oranges += stars * 12;
      parts.push([stars === 1 ? 'Bintang baru' : `${stars} bintang baru`, stars * 25]);
    }
  }

  // An unfinished race wins nothing.
  const medals = whole ? MEDALS.filter((m) => !p.medals.includes(m.id) && m.is(p, r)) : [];
  for (const m of medals) p.medals.push(m.id);
  if (medals.length) {
    parts.push([medals.length === 1 ? 'Lencana baru' : `${medals.length} lencana baru`, medals.length * 20]);
    oranges += medals.length * 10;
  }
  const xp = parts.reduce((n, [, v]) => n + v, 0);
  p.xp += xp;
  p.wallet += oranges;
  return { xp, parts, oranges, from, to: levelOf(p.xp), medals, missions, goals, stars };
}
