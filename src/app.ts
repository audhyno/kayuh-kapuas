import type { Trip } from './career.ts';
import type { Link } from './net.ts';
import type { Gain, Report } from './progress.ts';
import type { Earned } from '../server/league.ts';
import type { Placing } from './sim/boards.ts';
import type { Fest } from './sim/events.ts';
import type { Run } from './sim/ghost.ts';
import type { Setup } from './sim/race.ts';
import type { Sound } from './sound.ts';
import type { Look } from './world/sampan.ts';
import type { Shadow } from './world/stage.ts';

export type Tab = 'balap' | 'jelajah' | 'bareng' | 'juara' | 'sampan';

/** A race that can be started, and started again. */
export interface Plan {
  mode: 'bebas' | 'hari' | 'jelajah' | 'lawan' | 'grup' | 'acara';
  setup: Partial<Setup>;
  trip?: Trip;
  /** Somebody's way to race against, and how that boat looks. */
  ghost?: Run;
  look?: number[];
  /** Several people at once, for the race of a group. */
  shadows?: Shadow[];
  /** What the race is for: a day, a feast, or a group in one of its weeks. */
  day?: string;
  fest?: Fest;
  group?: { code: string; name: string };
  week?: string;
}

/** What a finished race leaves for the result screen. */
export interface Outcome {
  plan: Plan | null;
  report: Report;
  gain: Gain;
  run: Run;
  /** Best time before this race, 0 when there was none. */
  before: number;
  record: boolean;
  /** Places on the leaderboards, once the server has answered. */
  places: Placing[] | null;
  /** Why there is no place, if there will be none. */
  why: string;
  /** Whether this kind of race belongs on a leaderboard. */
  counts: boolean;
  /** The name that the leaderboard shows, once the server has answered. */
  name: string;
  /** Points for the own kampung, once the server has answered. */
  league: Earned | null;
  /** Coat of a feast that was earned with this race, or -1. */
  prize: number;
}

/** What the screens may ask of the game. */
export interface App {
  tab: Tab;
  sound: Sound;
  link: Link;
  /** Somebody's challenge from a link. */
  rival: Run | null;
  touch: boolean;
  go: (tab: Tab) => void;
  start: (plan: Plan) => void;
  /** Shows a river and weather behind the menu. */
  scene: (course: number, weather: number) => void;
  /** Tries something on in the garage without buying it. */
  wear: (look: Look) => void;
  /** Draws the open tab again. */
  refresh: () => void;
  /** Asks for a name if there is none yet. */
  name: () => Promise<boolean>;
  /** Result of the last race in a room. */
  last: { no: number; gain: Gain } | null;
  /** Sends a finished race to the leaderboard. */
  publish: (o: Outcome) => void;
  challenge: (run: Run) => Promise<void>;
  poster: () => void;
  settings: () => void;
}
