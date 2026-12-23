import { cleanName } from '../src/sim/ghost.ts';

/** Words that have no place on a public list, without spaces and with digits read as letters. */
const RUDE = /anj(i|e)ng|b(a|4)ngs(a|4)t|k(o|0)nt(o|0)l|mem(e|3)k|ng?ent(o|0)t|jemb(u|oo)t|pepek|puki(mak)?|b(a|4)jing(a|4)n|t(a|4)i(k)?bab|perek|lonte|pelacur|itil|colmek|peler|kimak|pantek|cukimai|asu\b|fuck|sh[i1]t\b|b[i1]tch|n[i1]gg|cunt|dick\b|pussy|whore|slut|rape|nazi|hitler|porn|bokep/;
const LETTERS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

export const PLAIN = 'Pendayung';

/** Name for public lists. Links and rude words become a plain word, with a number when it is known whose name it is. */
export function publicName(raw: unknown, id = ''): string {
  const name = cleanName(typeof raw === 'string' ? raw : '');
  if (name && friendly(name)) return name;
  return id ? `${PLAIN} ${1000 + (parseInt(id.slice(0, 8), 16) % 9000)}` : PLAIN;
}

/** Name of a group, or nothing when it will not do. */
export function groupName(raw: unknown): string {
  const name = cleanName(typeof raw === 'string' ? raw : '', 26);
  return [...name].length > 1 && friendly(name) ? name : '';
}

function friendly(name: string): boolean {
  const flat = [...name.toLowerCase().normalize('NFKD')].map((c) => LETTERS[c] ?? c).join('');
  const tight = flat.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
  if (RUDE.test(flat) || RUDE.test(tight) || /https?:|www\.|\.(com|net|id|org|xyz)\b/.test(flat)) return false;
  return true;
}

/** Coat of paint, hat, trail and kind of boat, as places in their lists. */
export function checkLook(raw: unknown): number[] {
  const l = Array.isArray(raw) ? raw : [];
  return [0, 1, 2, 3].map((i) => (Number.isInteger(l[i]) && l[i] >= 0 && l[i] < 40 ? l[i] : 0));
}
