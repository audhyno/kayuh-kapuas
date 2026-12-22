import type { Report } from './progress.ts';
import type { Setup } from './sim/race.ts';
import type { Look } from './world/sampan.ts';

/** What earns one star. */
export type Goal =
  | { kind: 'rank' | 'bumps' | 'gas'; most: number }
  | { kind: 'time'; most: number }
  | { kind: 'oranges' | 'near' | 'streak' | 'passed' | 'drinks' | 'canal' | 'draft' | 'clean'; least: number };

export interface Trip {
  id: string;
  title: string;
  story: string;
  race: Partial<Setup>;
  /** Somebody special at the other end of the starting line. */
  boss?: Partial<Look> & { name: string; hull: string; trim: string };
  goals: [Goal, Goal, Goal];
}
export interface Chapter {
  title: string;
  /** Stars that open it. */
  need: number;
  trips: Trip[];
}

/** The journey: three rivers, six races on each, and somebody to beat at the end. */
export const CHAPTERS: Chapter[] = [
  {
    title: 'Anak Kapuas',
    need: 0,
    trips: [
      { id: 'k1', title: 'Kayuh pertama', story: 'Emak nitip kue ke Siantan. Santai saja, yang penting sampai.', race: { course: 0, weather: 0, level: 0, seed: 11 }, goals: [{ kind: 'rank', most: 3 }, { kind: 'oranges', least: 10 }, { kind: 'streak', least: 12 }] },
      { id: 'k2', title: 'Panen jeruk siam', story: 'Peti jeruk jatuh dari kapal bandong. Pungut sebelum hanyut.', race: { course: 0, weather: 0, level: 0, layout: 1, seed: 12 }, goals: [{ kind: 'oranges', least: 20 }, { kind: 'oranges', least: 32 }, { kind: 'drinks', least: 1 }] },
      { id: 'k3', title: 'Antar kopi', story: 'Dua gelas kopi di haluan. Kena sedikit saja, tumpah.', race: { course: 0, weather: 1, level: 0, seed: 13 }, goals: [{ kind: 'bumps', most: 3 }, { kind: 'bumps', most: 1 }, { kind: 'bumps', most: 0 }] },
      { id: 'k4', title: 'Jalan tikus', story: 'Orang kampung tahu jalan lewat parit di belakang pulau.', race: { course: 0, weather: 0, level: 1, seed: 14 }, goals: [{ kind: 'canal', least: 1 }, { kind: 'rank', most: 3 }, { kind: 'rank', most: 1 }] },
      { id: 'k5', title: 'Hujan di Dwikora', story: 'Arus naik, angin datang dari samping. Kapal besar tetap jalan.', race: { course: 0, weather: 2, level: 1, seed: 15 }, goals: [{ kind: 'rank', most: 3 }, { kind: 'near', least: 2 }, { kind: 'time', most: 110 }] },
      { id: 'k6', title: 'Bang Long', story: 'Juara kampung tiga tahun berturut-turut. Belum pernah kalah dari anak baru.', race: { course: 0, weather: 0, level: 2, rivals: 1, boost: 0.96, seed: 16 }, boss: { name: 'Bang Long', hull: '#1b211f', trim: '#c7362a', shirt: '#c7362a', head: 1, kind: 0 }, goals: [{ kind: 'time', most: 112 }, { kind: 'rank', most: 1 }, { kind: 'bumps', most: 2 }] },
    ],
  },
  {
    title: 'Orang Landak',
    need: 7,
    trips: [
      { id: 'l1', title: 'Pagi di Siantan', story: 'Kabut belum naik. Lidah buaya baru dipotong, pasar menunggu.', race: { course: 1, weather: 1, level: 0, seed: 21 }, goals: [{ kind: 'rank', most: 2 }, { kind: 'oranges', least: 18 }, { kind: 'time', most: 118 }] },
      { id: 'l2', title: 'Di belakang rakit', story: 'Air di belakang rakit kayu lebih tenang. Tempel, lalu salip.', race: { course: 1, weather: 1, level: 1, seed: 22 }, goals: [{ kind: 'draft', least: 5 }, { kind: 'draft', least: 10 }, { kind: 'rank', most: 2 }] },
      { id: 'l3', title: 'Kolong jembatan', story: 'Satu tiang di tengah sungai, empat sampan rebutan celah.', race: { course: 1, weather: 0, level: 1, layout: 2, seed: 23 }, goals: [{ kind: 'near', least: 2 }, { kind: 'near', least: 4 }, { kind: 'rank', most: 1 }] },
      { id: 'l4', title: 'Tanpa ngegas', story: 'Kakek bilang, yang sabar yang sampai. Simpan tenagamu.', race: { course: 1, weather: 1, level: 1, seed: 24 }, goals: [{ kind: 'gas', most: 2 }, { kind: 'gas', most: 0 }, { kind: 'rank', most: 3 }] },
      { id: 'l5', title: 'Malam Kampung Beting', story: 'Rumah-rumah di atas air, lampu di mana-mana.', race: { course: 1, weather: 3, level: 2, layout: 3, seed: 25 }, goals: [{ kind: 'rank', most: 3 }, { kind: 'streak', least: 25 }, { kind: 'rank', most: 1 }] },
      { id: 'l6', title: 'Kak Ngah', story: 'Dia mengantar sayur lewat sini tiap subuh selama dua puluh tahun.', race: { course: 1, weather: 1, level: 2, rivals: 1, boost: 0.99, seed: 26 }, boss: { name: 'Kak Ngah', hull: '#2f9c94', trim: '#ffe9b0', shirt: '#d9518a', hat: '#ffe08a', head: 0, kind: 1 }, goals: [{ kind: 'time', most: 104 }, { kind: 'rank', most: 1 }, { kind: 'bumps', most: 1 }] },
    ],
  },
  {
    title: 'Penguasa Parit',
    need: 18,
    trips: [
      { id: 'p1', title: 'Gang warung kopi', story: 'Paritnya sempit dan semua orang menonton dari meja kopi.', race: { course: 2, weather: 3, level: 0, seed: 31 }, goals: [{ kind: 'rank', most: 2 }, { kind: 'bumps', most: 4 }, { kind: 'time', most: 94 }] },
      { id: 'p2', title: 'Pesanan pengkang', story: 'Pengkang harus sampai selagi panas.', race: { course: 2, weather: 0, level: 1, layout: 1, seed: 32 }, goals: [{ kind: 'time', most: 94 }, { kind: 'time', most: 86 }, { kind: 'time', most: 80 }] },
      { id: 'p3', title: 'Banjir parit', story: 'Hujan sejak siang. Airnya deras sampai ke muara.', race: { course: 2, weather: 2, level: 1, layout: 2, seed: 33 }, goals: [{ kind: 'rank', most: 3 }, { kind: 'near', least: 3 }, { kind: 'rank', most: 1 }] },
      { id: 'p4', title: 'Salip semua', story: 'Kamu datang terlambat. Untung paritnya masih panjang.', race: { course: 2, weather: 3, level: 1, layout: 3, seed: 34, rivals: 6 }, goals: [{ kind: 'passed', least: 3 }, { kind: 'passed', least: 6 }, { kind: 'rank', most: 1 }] },
      { id: 'p5', title: 'Malam Cap Go Meh', story: 'Naga menyala di atas air. Seluruh kota keluar rumah.', race: { course: 2, weather: 3, level: 2, seed: 35 }, goals: [{ kind: 'rank', most: 3 }, { kind: 'clean', least: 80 }, { kind: 'rank', most: 1 }] },
      { id: 'p6', title: 'Datok Kapuas', story: 'Tak ada yang tahu umurnya. Orang tua bilang, sungai ini ikut mengayuh bersamanya.', race: { course: 0, weather: 3, level: 2, rivals: 1, boost: 1.03, seed: 36 }, boss: { name: 'Datok Kapuas', hull: '#e0a526', trim: '#0f3a31', shirt: '#0f3a31', head: 2, kind: 3, trail: 2 }, goals: [{ kind: 'time', most: 108 }, { kind: 'rank', most: 1 }, { kind: 'time', most: 104 }] },
    ],
  },
];
export const TRIPS = CHAPTERS.flatMap((c) => c.trips);

/** Whether a race reached a goal. */
export function reached(g: Goal, r: Report): boolean {
  if ('most' in g) return r[g.kind] <= g.most;
  return r[g.kind] >= g.least;
}

export function goalText(g: Goal): string {
  switch (g.kind) {
    case 'rank': return g.most === 1 ? 'Finis pertama' : `Finis ${g.most} besar`;
    case 'time': return `Sampai dalam ${Math.floor(g.most / 60)}:${String(Math.floor(g.most % 60)).padStart(2, '0')}`;
    case 'bumps': return g.most ? `Nabrak paling banyak ${g.most} kali` : 'Tanpa nabrak sama sekali';
    case 'gas': return g.most ? `Ngegas paling banyak ${g.most} kali` : 'Tanpa ngegas sama sekali';
    case 'oranges': return `Pungut ${g.least} jeruk`;
    case 'near': return `Nyaris nabrak ${g.least} kali`;
    case 'streak': return `${g.least} kayuhan pas berturut-turut`;
    case 'passed': return `Salip lawan ${g.least} kali`;
    case 'drinks': return 'Ambil es lidah buaya';
    case 'canal': return 'Lewat parit di belakang pulau';
    case 'draft': return `${g.least} detik di belakang sampan atau kapal`;
    case 'clean': return `${g.least}% kayuhan pas`;
  }
}

export const starsOf = (mask: number) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
export const allStars = (stars: Record<string, number>) => TRIPS.reduce((n, t) => n + starsOf(stars[t.id] ?? 0), 0);

/** A trip opens when its chapter is open and the one before it has a star. */
export function isOpen(id: string, stars: Record<string, number>): boolean {
  const total = allStars(stars);
  for (const c of CHAPTERS) {
    const i = c.trips.findIndex((t) => t.id === id);
    if (i >= 0) return total >= c.need && (i === 0 || !!stars[c.trips[i - 1].id]);
  }
  return false;
}
