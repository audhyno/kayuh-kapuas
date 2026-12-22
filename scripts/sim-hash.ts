import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Fingerprint of the race engine: the page and the server only trust each other when it is the same. */
export function simHash(): string {
  const dir = new URL('../src/sim/', import.meta.url);
  const h = createHash('sha256');
  // Line ends differ between Windows and Linux.
  for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(new URL(f, dir), 'utf8').replaceAll('\r\n', '\n'));
  return h.digest('hex').slice(0, 10);
}
