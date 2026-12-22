import { cleanName } from './sim/ghost.ts';

const KEY = 'kayuh-kapuas';

interface Saved {
  name: string;
  level: number;
  sound: boolean;
  /** Best times per level in hundredths of a second, 0 when there is none. */
  best: number[];
  /** All oranges ever brought to the finish. They open new coats of paint. */
  oranges: number;
  livery: number;
}

/** Settings and best times in this browser. Works without storage too, it just forgets. */
export const saved: Saved = { name: '', level: 0, sound: true, best: [0, 0, 0], oranges: 0, livery: 0 };

try {
  const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
  if (typeof raw.name === 'string') saved.name = cleanName(raw.name);
  if (raw.level === 0 || raw.level === 1 || raw.level === 2) saved.level = raw.level;
  if (typeof raw.sound === 'boolean') saved.sound = raw.sound;
  if (Array.isArray(raw.best)) saved.best = [0, 1, 2].map((i) => (Number.isInteger(raw.best![i]) && raw.best![i] > 0 ? raw.best![i] : 0));
  if (Number.isSafeInteger(raw.oranges) && raw.oranges! > 0) saved.oranges = raw.oranges!;
  if (Number.isInteger(raw.livery) && raw.livery! >= 0) saved.livery = raw.livery!;
} catch {
  // Damaged or blocked storage: start fresh.
}

export function save(change: Partial<Saved>) {
  Object.assign(saved, change);
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Private window or full storage.
  }
}
