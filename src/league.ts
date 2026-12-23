import { POINTS } from './sim/lobby.ts';

/** The six districts of the city, and everybody who lives somewhere else. */
export const KAMPUNG = [
  { name: 'Pontianak Kota', short: 'Kota', color: '#b3271d' },
  { name: 'Pontianak Barat', short: 'Barat', color: '#2a83a8' },
  { name: 'Pontianak Selatan', short: 'Selatan', color: '#e8801f' },
  { name: 'Pontianak Tenggara', short: 'Tenggara', color: '#8a4f7e' },
  { name: 'Pontianak Timur', short: 'Timur', color: '#1f7a56' },
  { name: 'Pontianak Utara', short: 'Utara', color: '#1d2f63' },
  { name: 'Perantau', short: 'Perantau', color: '#6b4329' },
] as const;
export const isKampung = (k: unknown): k is number => Number.isInteger(k) && (k as number) >= 0 && (k as number) < KAMPUNG.length;

/** Most points that one person can bring in a day, so that many people count for more than one who never sleeps. */
export const DAY_MOST = 100;
/** Oranges for everybody who helped the kampung that won the week. */
export const CUP = 60;

/** Points of a race on one's own, played again by the server. */
export const racePoints = (level: number, rank: number) => 5 + level * 3 + (POINTS[rank - 1] ?? 0);
/** Points of a race in a room. More when there were other people. */
export const roomPoints = (gain: number, people: number) => (gain ? gain + 3 + (people > 1 ? 7 : 0) : 0);

export interface LeagueLine {
  k: number;
  points: number;
  people: number;
}
/** Everybody's points of this week. */
export interface People {
  week: string;
  /** `k` is the kampung, or -1. */
  lines: { id: string; name: string; points: number; k: number }[];
  total: number;
  me: { rank: number; points: number } | null;
}
export interface League {
  week: string;
  teams: LeagueLine[];
  /** Best people of the kampung that was asked for. */
  top: { id: string; name: string; points: number }[];
  me: { k: number; points: number; today: number } | null;
  /** Who won last week, and what this player brought in then. */
  last: { week: string; k: number; points: number; mine: { k: number; points: number } | null } | null;
}
