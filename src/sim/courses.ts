import { bump, sin } from './math.ts';

/** What stands on a bank. */
export type Zone = 'hutan' | 'kampung' | 'kota' | 'taman' | 'dermaga' | 'keraton' | 'feri' | 'muara' | 'tugu' | 'kebun' | 'ruko';

export interface Place {
  id: string;
  name: string;
  at: number;
  /** Which bank it stands on: -1 left, 1 right, 0 across the river. */
  side: -1 | 0 | 1;
  /** Only the way to the equator counts in latitude. */
  lat?: number;
}

/** River traffic: kind, where it starts, metres to the right, metres per second. */
type Traffic = ['bandong' | 'klotok' | 'rakit', number, number, number];
/** Things along a bank: kind, metre, side, distance from the bank to their middle, half length, half width, length of the bow. */
type Moored = ['kargo' | 'tongkang' | 'bandong' | 'wisata' | 'keramba' | 'lanting', number, -1 | 1, number, number, number, number];

/** What floats about: logs (metre, metres to the right, angle), plants (metre, right, radius), oranges (first metre, how many, from where to where), drinks (metre, right). */
export interface Layout {
  logs: [number, number, number][];
  weeds: [number, number, number][];
  rows: [number, number, number, number][];
  drinks: [number, number][];
}

export interface Course {
  id: 'kapuas' | 'landak' | 'parit';
  name: string;
  /** One line for the poster. */
  line: string;
  /** Finish, as in "sampai ...". */
  goal: string;
  length: number;
  before: number;
  after: number;
  /** Heading changes in degrees, eased in between `from` and `to`. */
  bends: { from: number; to: number; turn: number }[];
  places: Place[];
  startLat?: number;
  /** Half the width of the river, and extra room on both sides. */
  half: (s: number) => number;
  left: (s: number) => number;
  right: (s: number) => number;
  /** A canal behind an island on the left. */
  parit: { from: number; to: number; wide: number; spread: (s: number) => number } | null;
  /** Speed of still and of fast water, and how wide the fast part is. */
  stream: { slow: number; fast: number; wide: number };
  /** Sideways push where another river joins. */
  cross: (s: number) => number;
  zone: (s: number, side: -1 | 1) => Zone;
  /** Where a large bridge crosses, and where its piers stand in the water. */
  bridge: number | null;
  piers: number[];
  ferry: number | null;
  /** Low footbridges. */
  gertak: number[];
  traffic: Traffic[];
  moored: Moored[];
  /** Handmade things in the water; the other layouts are made by chance. */
  own: Layout | null;
  /** How many logs and plants a made layout gets. */
  busy: { logs: number; weeds: number };
  /** Weather that belongs to it, and that counts for the leaderboard. */
  weather: number;
  /** Extra strength for the better rivals, who lose more than people do between walls and bends. */
  pace: number;
}

const spread = (s: number) => 26 * bump(1030, 1085, 46, s);
const wide = (s: number) => 25 + 3 * sin(s * 0.011 + 1) - 3 * bump(230, 420, 50, s) + 4 * bump(560, 760, 60, s) + 3 * bump(1120, 1500, 60, s);

/**
 * The course: the Kapuas in Pontianak from above Jembatan Kapuas I to the equator.
 * The order of places and the side they stand on are real. Distances are packed together and the bends are sharper.
 * The latitudes of the mosque, the Landak mouth and Dwikora come from OpenStreetMap; the others are estimates,
 * and the finish is always exactly on the equator.
 */
const kapuas: Course = {
  id: 'kapuas',
  name: 'Khatulistiwa',
  line: 'Sungai besar, kapal besar, dan arus deras sampai garis nol derajat.',
  goal: 'garis khatulistiwa',
  length: 1240,
  before: 140,
  after: 460,
  bends: [
    { from: 215, to: 375, turn: 40 },
    { from: 480, to: 655, turn: -64 },
    { from: 715, to: 810, turn: 18 },
    { from: 835, to: 965, turn: 34 },
    { from: 975, to: 1140, turn: -58 },
  ],
  startLat: -0.0431,
  places: [
    { id: 'caping', name: 'Kampung Caping', at: 84, side: -1, lat: -0.0402 },
    { id: 'jembatan', name: 'Jembatan Kapuas I', at: 150, side: 0, lat: -0.0378 },
    { id: 'keraton', name: 'Keraton Kadriyah', at: 372, side: 1, lat: -0.0282 },
    { id: 'masjid', name: 'Masjid Jami’ Sultan Syarif Abdurrahman', at: 462, side: 1, lat: -0.02677 },
    { id: 'alun', name: 'Alun-alun Kapuas', at: 505, side: -1, lat: -0.0252 },
    { id: 'landak', name: 'Muara Sungai Landak', at: 580, side: 1, lat: -0.0227 },
    { id: 'feri', name: 'Penyeberangan Bardan ke Siantan', at: 700, side: 0, lat: -0.0188 },
    { id: 'dwikora', name: 'Pelabuhan Dwikora', at: 880, side: -1, lat: -0.01344 },
    { id: 'tugu', name: 'Tugu Khatulistiwa', at: 1185, side: 1, lat: -0.0017 },
  ],
  half: wide,
  // Room for ships in the harbour, and for the canal.
  left: (s) => 12 * bump(800, 950, 40, s) + spread(s),
  // The mouth of the Landak river opens the right bank.
  right: (s) => 120 * bump(548, 612, 36, s),
  parit: { from: 1003, to: 1112, wide: 9.5, spread },
  stream: { slow: 0.7, fast: 2.5, wide: 6.5 },
  cross: (s) => -1.5 * bump(556, 616, 26, s),
  zone(s, side) {
    if (side > 0) {
      if (s < 46) return 'hutan';
      if (s < 338) return 'kampung';
      if (s < 406) return 'keraton';
      if (s < 432) return 'kampung';
      if (s < 496) return 'keraton';
      if (s < 654) return 'muara';
      if (s < 686) return 'kampung';
      if (s < 714) return 'feri';
      if (s < 850) return 'kampung';
      if (s < 1136) return s % 170 < 95 ? 'kampung' : 'hutan';
      return s < 1238 ? 'tugu' : 'hutan';
    }
    if (s < 52) return 'hutan';
    if (s < 404) return 'kampung';
    if (s < 612) return 'taman';
    if (s < 686) return 'kota';
    if (s < 714) return 'feri';
    if (s < 778) return 'kota';
    if (s < 984) return 'dermaga';
    if (s < 1018) return 'hutan';
    if (s < 1100) return 'kampung';
    if (s < 1140) return 'hutan';
    return s % 150 < 70 ? 'kampung' : 'hutan';
  },
  bridge: 150,
  piers: [-12.5, 12.5],
  ferry: 700,
  gertak: [],
  traffic: [
    // A cargo houseboat on its way up to Sanggau, met around the great mosque.
    ['bandong', 540, 4, -2.6],
    // One going down, caught up with after the harbour.
    ['bandong', 472, 9, 4.6],
    // Water taxis.
    ['klotok', 505, -7.6, -3.4],
    ['klotok', 1590, -12, -4.2],
  ],
  // No gaps behind them that a sampan could get wedged in.
  moored: [
    ['kargo', 858, -1, 5.4, 28.6, 4.9, 15], ['tongkang', 915, -1, 3.4, 10.6, 3.1, 0], ['bandong', 814, -1, 2.6, 8.8, 2.15, 3.6], ['wisata', 552, -1, 2.2, 6.5, 1.8, 3],
    ['keramba', 232, 1, 3.8, 5.2, 3.5, 0], ['keramba', 756, 1, 3.8, 5.2, 3.5, 0], ['keramba', 1158, -1, 3.8, 5.2, 3.5, 0],
    ['lanting', 214, -1, 3.1, 4, 2.8, 0], ['lanting', 286, -1, 3.1, 4, 2.8, 0], ['lanting', 800, 1, 3.1, 4, 2.8, 0],
  ],
  own: {
    logs: [[96, -1, 0.9], [262, -3, -0.7], [418, -3, 0.5], [488, -2, -1.1], [640, -6, 0.8], [772, -7, -0.6], [842, 0, 1.2], [958, 4, 0.4], [1032, 1, -0.9], [1112, -3, 1.0]],
    weeds: [[196, 9, 3.6], [300, -12, 3.4], [398, 10, 3.4], [446, -13, 3.2], [534, -7, 3.4], [604, 20, 4.2], [742, -11, 3.4], [812, 12, 3.6], [928, 10, 3.6], [1000, 14, 3.4], [1072, -9, 3], [1146, 10, 3.4]],
    rows: [
      [52, 5, -3, 3], [124, 6, 0, 0], [206, 6, 0, -9], [272, 6, 8, 12], [330, 5, 9, 4], [424, 5, 8, -8], [500, 6, 0, 8], [566, 6, 11, 12],
      [662, 5, 2, -4], [722, 5, 4, -3], [786, 6, -4, 4], [872, 6, -6, -10], [940, 5, 2, 6], [1040, 6, 12, 13], [1096, 5, 10, 4], [1176, 6, -6, 6],
    ],
    drinks: [[350, -2], [752, 1]],
  },
  busy: { logs: 11, weeds: 12 },
  weather: 0,
  pace: 1,
};

/**
 * The Landak, down to where it joins the Kapuas in front of the great mosque. Siantan with its aloe fields lies on the
 * right, Tanjung Hulu, Tanjung Hilir and Kampung Beting on the left. The bends are made up.
 */
const landak: Course = {
  id: 'landak',
  name: 'Sungai Landak',
  line: 'Sungai sempit berkelok lewat hutan nipah dan kebun lidah buaya.',
  goal: 'Masjid Jami’',
  length: 1060,
  before: 140,
  after: 420,
  bends: [
    { from: 95, to: 215, turn: 58 },
    { from: 245, to: 375, turn: -84 },
    { from: 415, to: 520, turn: 56 },
    { from: 610, to: 715, turn: -58 },
    { from: 735, to: 850, turn: 74 },
    { from: 875, to: 975, turn: -36 },
  ],
  places: [
    { id: 'kebun', name: 'Kebun Lidah Buaya Siantan', at: 236, side: 1 },
    { id: 'tanjunghulu', name: 'Tanjung Hulu', at: 420, side: -1 },
    { id: 'jembatanlandak', name: 'Jembatan Landak', at: 566, side: 0 },
    { id: 'tanjunghilir', name: 'Tanjung Hilir', at: 726, side: -1 },
    { id: 'beting', name: 'Kampung Beting', at: 880, side: -1 },
    { id: 'masjid2', name: 'Masjid Jami’ Sultan Syarif Abdurrahman', at: 1014, side: -1 },
  ],
  half: (s) => 16.5 + 1.6 * sin(s * 0.019 + 2) + 2.5 * bump(500, 620, 50, s) + 5 * bump(1010, 1700, 70, s),
  left: (s) => 60 * bump(1150, 1700, 60, s),
  right: (s) => 34 * bump(1120, 1700, 60, s),
  parit: null,
  stream: { slow: 0.8, fast: 2.7, wide: 4.6 },
  cross: (s) => 1.1 * bump(1000, 1050, 24, s),
  zone(s, side) {
    if (side > 0) {
      if (s < 56) return 'hutan';
      if (s < 146) return 'kampung';
      if (s < 330) return 'kebun';
      if (s < 446) return 'hutan';
      if (s < 654) return 'kampung';
      if (s < 768) return 'hutan';
      if (s < 902) return 'kampung';
      return s < 1200 ? 'muara' : 'hutan';
    }
    if (s < 140) return 'hutan';
    if (s < 214) return 'kampung';
    if (s < 356) return 'hutan';
    if (s < 492) return 'kampung';
    if (s < 530) return 'hutan';
    if (s < 606) return 'kampung';
    if (s < 676) return 'hutan';
    if (s < 978) return 'kampung';
    return s < 1050 ? 'keraton' : 'hutan';
  },
  bridge: 566,
  piers: [0],
  ferry: null,
  gertak: [],
  traffic: [
    ['klotok', 520, 7, -3],
    // Logs tied together, on their way to the sawmill.
    ['rakit', 250, -6.4, 3.1],
    ['klotok', 1420, -8, -3.6],
  ],
  moored: [['lanting', 170, -1, 3.1, 4, 2.8, 0], ['keramba', 474, 1, 3.8, 5.2, 3.5, 0], ['lanting', 628, 1, 3.1, 4, 2.8, 0], ['bandong', 950, -1, 2.6, 8.8, 2.15, 3.6], ['lanting', 790, -1, 3.1, 4, 2.8, 0]],
  own: null,
  busy: { logs: 11, weeds: 9 },
  weather: 1,
  pace: 0.96,
};

/** Pontianak grew along its canals. This one is put together from several: coffee street, market, temple, longhouse, lanterns. */
const parit: Course = {
  id: 'parit',
  name: 'Seribu Parit',
  line: 'Parit kota yang sempit di malam Cap Go Meh, penuh lampion.',
  goal: 'muara parit',
  length: 900,
  before: 120,
  after: 380,
  bends: [
    { from: 96, to: 168, turn: -66 },
    { from: 226, to: 306, turn: 84 },
    { from: 352, to: 420, turn: 52 },
    { from: 470, to: 556, turn: -88 },
    { from: 606, to: 676, turn: 62 },
    { from: 722, to: 796, turn: -40 },
  ],
  places: [
    { id: 'gangkopi', name: 'Gang Warung Kopi', at: 60, side: -1 },
    { id: 'pasar', name: 'Pasar Tengah', at: 205, side: 1 },
    { id: 'kelenteng', name: 'Kelenteng', at: 338, side: -1 },
    { id: 'radakng', name: 'Rumah Radakng', at: 446, side: 1 },
    { id: 'capgomeh', name: 'Gerbang Naga Cap Go Meh', at: 588, side: 0 },
    { id: 'muara', name: 'Muara Parit', at: 830, side: 0 },
  ],
  half: (s) => 8.6 + 0.4 * sin(s * 0.03) + 3.4 * bump(316, 340, 26, s) + 3 * bump(570, 600, 26, s) + 9 * bump(850, 1500, 60, s),
  left: (s) => 40 * bump(960, 1500, 60, s),
  right: (s) => 60 * bump(940, 1500, 60, s),
  parit: null,
  stream: { slow: 1.1, fast: 1.9, wide: 3 },
  cross: () => 0,
  zone(s, side) {
    if (side > 0) {
      if (s < 18) return 'kampung';
      if (s < 92) return 'ruko';
      if (s < 170) return 'kampung';
      if (s < 236) return 'ruko';
      if (s < 396) return 'kampung';
      if (s < 496) return 'taman';
      if (s < 556) return 'kampung';
      if (s < 622) return 'ruko';
      if (s < 800) return 'kampung';
      return 'hutan';
    }
    if (s < 18) return 'kampung';
    if (s < 92) return 'ruko';
    if (s < 172) return 'kampung';
    if (s < 226) return 'ruko';
    if (s < 306) return 'kampung';
    if (s < 368) return 'taman';
    if (s < 556) return 'kampung';
    if (s < 622) return 'ruko';
    if (s < 740) return 'kampung';
    if (s < 812) return 'ruko';
    return 'hutan';
  },
  bridge: null,
  piers: [],
  ferry: null,
  gertak: [34, 190, 392, 520, 690, 772],
  traffic: [['klotok', 420, 4.2, -2.2], ['klotok', 1050, -4.4, -2.6]],
  moored: [],
  own: null,
  busy: { logs: 6, weeds: 7 },
  weather: 3,
  pace: 0.94,
};

export const COURSES: readonly Course[] = [kapuas, landak, parit];

/** `flow`: how much faster the water runs. `gust`: wind that pushes sideways. */
export const WEATHERS = [
  { id: 'senja', name: 'Senja', flow: 1, gust: 0 },
  { id: 'pagi', name: 'Pagi berkabut', flow: 1, gust: 0 },
  { id: 'hujan', name: 'Hujan', flow: 1.35, gust: 0.75 },
  { id: 'malam', name: 'Malam', flow: 1, gust: 0 },
  { id: 'terik', name: 'Terik', flow: 1, gust: 0 },
] as const;
/** Kinds of weather that anybody can choose. The last one belongs to the day without shadows. */
export const COMMON = 4;
