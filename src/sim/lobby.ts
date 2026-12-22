/** What a room looks like to the people in it. Shared by the server and the page. */
export type Stage = 'lobi' | 'muat' | 'balap' | 'hasil';

export interface Choice {
  course: number;
  weather: number;
  level: number;
  /** Boats on the river; the computer takes the empty places. */
  boats: number;
}

export interface Mate {
  id: string;
  name: string;
  look: number[];
  /** Whether the connection is up. */
  here: boolean;
  points: number;
  wins: number;
}

export interface Heat extends Choice {
  no: number;
  seed: number;
  layout: number;
  /** Who sits where. Without an id the computer paddles. */
  seats: { id: string | null; name: string; grid: number; kind: number }[];
  ready: string[];
  /** Server time at which the countdown begins. */
  startAt: number | null;
  /** Finish times in seconds, by seat. */
  done: (number | null)[];
  /** Server time at which the race is closed for those who are still on their way. */
  closeAt: number | null;
  /** Points of this race, by seat. */
  gain: number[] | null;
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

/** The one whose device moves the computer's boats: the first person in the race who is still there. */
export const runner = (r: { heat: Heat | null }, isHere: (id: string) => boolean): string | null => r.heat?.seats.find((s) => s.id && isHere(s.id))?.id ?? null;
