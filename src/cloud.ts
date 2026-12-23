import { NetError, ask, newId } from './net.ts';
import { merge, newCode, read, save, saved, watch, type Saved } from './store.ts';

/**
 * A copy of the progress on the server, for whoever wants one. It lies under a code of twelve letters that only
 * the player has, and follows along after every race.
 */
const WAIT = 5000;
let timer = 0;
let busy = false;
/** `at` of the copy that this browser has seen last. */
let seen = 0;

const load = async (code: string) => read(((await ask('simpan', { code })) as { data: unknown }).data);
async function write() {
  const { queue: _, ...data } = saved;
  await ask('simpan', { code: saved.code, data });
  seen = saved.at;
}
function take(there: Saved) {
  const id = saved.secret;
  save(merge(saved, there), false);
  if (saved.secret !== id) newId();
}

/** Fetches what another phone has added, puts both together, and writes it back. */
export async function sync() {
  if (!saved.code || busy || !navigator.onLine) return;
  busy = true;
  clearTimeout(timer);
  timer = 0;
  try {
    const there = await load(saved.code);
    if (there.at !== seen && there.at !== saved.at) {
      take(there);
      saved.at = Date.now();
    }
    if (saved.at !== there.at) await write();
    seen = saved.at;
  } catch (e) {
    // It was deleted from another phone.
    if (e instanceof NetError && e.status === 404) save({ code: '' }, false);
  } finally {
    busy = false;
  }
}
watch(() => {
  if (saved.code && !timer) timer = window.setTimeout(() => void sync(), WAIT);
});

/** Makes the copy and its code. */
export async function keep() {
  save({ code: newCode() }, false);
  try {
    await write();
  } catch (e) {
    save({ code: '' }, false);
    throw e;
  }
}
export async function forget() {
  await ask('simpan', { code: saved.code, data: null });
  save({ code: '' }, false);
}
/** Looks at the copy behind a code without taking it. */
export async function peek(code: string): Promise<Saved> {
  const there = await load(code);
  return { ...there, code };
}
/** Goes on with that player on this phone. */
export async function adopt(there: Saved) {
  take(there);
  save();
  await sync();
}
