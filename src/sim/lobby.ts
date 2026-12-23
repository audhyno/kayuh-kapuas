/** What a room looks like to the people in it. Shared by the server and the page. */
export type Stage = 'lobi' | 'muat' | 'balap' | 'hasil';

export interface Choice {
  course: number;
  weather: number;
  level: number;
  /** Boats on the river; the computer takes the empty places. */
  boats: number;
  /** Two people in each boat: one paddles on the left, one on the right. */
  duo: boolean;
}

export interface Mate {
  id: string;
  name: string;
  look: number[];
  /** Whether the connection is up. */
  here: boolean;
  points: number;
  wins: number;
  /** Place in KAMPUNG, or -1. */
  kampung: number;
}

export interface Chair {
  /** Whose device moves the boat. */
  id: string | null;
  /** The second person in the boat. */
  mate: string | null;
  /** Who of the two paddles on the left. */
  left: string | null;
  name: string;
  grid: number;
  kind: number;
}

export interface Heat extends Choice {
  no: number;
  seed: number;
  layout: number;
  /** Who sits where. Without an id the computer paddles. */
  seats: Chair[];
  ready: string[];
  /** Server time at which the countdown begins. */
  startAt: number | null;
  /** Finish times in seconds, by seat. */
  done: (number | null)[];
  /** Server time at which the race is closed for those who are still on their way. */
  closeAt: number | null;
  /** Points of this race, by seat. */
  gain: number[] | null;
  /** Metres that each boat has come, as far as the server heard. */
  way: number[];
  /** Points for the league of kampungs, by person. */
  league: Record<string, number>;
}

export interface RoomView {
  code: string;
  host: string;
  /** Open rooms are found by quick match and go on by themselves. */
  open: boolean;
  stage: Stage;
  choice: Choice;
  mates: Mate[];
  heat: Heat | null;
  /** When the next race of an open room begins. */
  nextAt: number | null;
}

export const MOST = 8;
/** Points for each place. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Things that can be said during a race. Only these, so nobody has to read insults. */
export const PHRASES = ['Halo!', 'Ayo kayoh!', 'Tunggu!', 'Laju benar!', 'Sikit agik!', 'Aduh, nabrak!', 'Mantap!', 'Main agik?'] as const;

/** Whose device speaks for a boat: the captain, or the other person when the captain is gone. */
export const speaker = (s: Chair, isHere: (id: string) => boolean): string | null => [s.id, s.mate].find((id) => id && isHere(id)) ?? null;
/** The one whose device moves the computer's boats: the first person in the race who is still there. */
export const runner = (r: { heat: Heat | null }, isHere: (id: string) => boolean): string | null => {
  for (const s of r.heat?.seats ?? []) {
    const who = speaker(s, isHere);
    if (who) return who;
  }
  return null;
};
