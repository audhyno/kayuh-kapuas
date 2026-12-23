import { dayOf } from './boards.ts';
import { setup, type Setup } from './race.ts';

/** A feast in Pontianak, with a race and a coat of paint that exist only for those days. */
export interface Fest {
  /** Feast and year: "cap-go-meh-2027". */
  id: string;
  key: FestKey;
  name: string;
  line: string;
  /** First and last day. */
  from: string;
  to: string;
  course: number;
  weather: number;
}
export type FestKey = 'akhir-tahun' | 'cap-go-meh' | 'meriam-karbit' | 'kulminasi' | 'hari-jadi';

/** Races to finish before the coat of the feast is yours. */
export const FEST_RACES = 3;

export const FESTS: Record<FestKey, { name: string; line: string; course: number; weather: number }> = {
  'akhir-tahun': { name: 'Pesta akhir tahun', line: 'Kembang api di sepanjang Kapuas, dari jembatan sampai tugu.', course: 0, weather: 3 },
  'cap-go-meh': { name: 'Cap Go Meh', line: 'Naga Bersinar turun ke parit dan petasan digantung di mana-mana.', course: 2, weather: 3 },
  'meriam-karbit': { name: 'Meriam karbit', line: 'Malam Lebaran, kampung di dua sisi sungai saling berbalas meriam.', course: 0, weather: 3 },
  kulminasi: { name: 'Hari tanpa bayangan', line: 'Matahari tepat di atas Tugu Khatulistiwa. Cari bayanganmu.', course: 0, weather: 4 },
  'hari-jadi': { name: 'Hari jadi Pontianak', line: 'Kota ini lahir 23 Oktober 1771, di muara Sungai Landak.', course: 1, weather: 1 },
};

/** Days that follow the moon. Lebaran is decided a few days ahead, so its feast is a little longer. */
const CAP_GO_MEH = ['2027-02-20', '2028-02-09', '2029-02-27', '2030-02-17'];
const LEBARAN = ['2027-03-10', '2028-02-27', '2029-02-15', '2030-02-05'];

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 864e5).toISOString().slice(0, 10);
const fest = (key: FestKey, from: string, to: string): Fest => ({ id: `${key}-${from.slice(0, 4)}`, key, ...FESTS[key], from, to });

/** All feasts that begin in a year. */
export function festsOf(year: number): Fest[] {
  const of = (list: string[]) => list.filter((d) => d.startsWith(String(year)));
  return [
    ...of(CAP_GO_MEH).map((d) => fest('cap-go-meh', shift(d, -5), shift(d, 1))),
    ...of(LEBARAN).map((d) => fest('meriam-karbit', shift(d, -3), shift(d, 4))),
    // Twice a year, so the second one has a name of its own.
    fest('kulminasi', `${year}-03-20`, `${year}-03-24`),
    { ...fest('kulminasi', `${year}-09-20`, `${year}-09-24`), id: `kulminasi-dua-${year}` },
    fest('hari-jadi', `${year}-10-20`, `${year}-10-26`),
    fest('akhir-tahun', `${year}-12-23`, `${year + 1}-01-03`),
  ].sort((a, b) => (a.from < b.from ? -1 : 1));
}

/** The feast of a day in Pontianak, if there is one. */
export function festOf(now: number): Fest | null {
  const day = dayOf(now);
  const year = Number(day.slice(0, 4));
  return [...festsOf(year - 1), ...festsOf(year)].find((f) => f.from <= day && day <= f.to) ?? null;
}
/** The next time a feast comes round. */
export function nextFest(key: FestKey, now: number): Fest | null {
  const day = dayOf(now);
  const year = Number(day.slice(0, 4));
  return [year - 1, year, year + 1].flatMap(festsOf).find((f) => f.key === key && f.to >= day) ?? null;
}
export function festById(id: string): Fest | null {
  const year = Number(/-(\d{4})$/.exec(id)?.[1]);
  return year > 2025 && year < 2100 ? (festsOf(year).find((f) => f.id === id) ?? null) : null;
}

/** The same race for everybody, as long as the feast lasts. */
export function festRace(f: Fest): Setup {
  const n = [...f.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 900001, 7);
  return setup({ course: f.course, weather: f.weather, level: 1, seed: 1 + n, layout: n % 1000, rivals: 4 });
}
export const festBoard = (id: string) => `e:${id}`;
