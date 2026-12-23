import { h } from '../dom.ts';
import { ago } from '../text.ts';

const EVERY = 5000;
/** A page that was left open should not keep the server awake all night. */
const AWAY = 5 * 60000;

let touched = Date.now();
for (const what of ['pointerdown', 'keydown', 'wheel', 'touchmove', 'focus']) addEventListener(what, () => (touched = Date.now()), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => (touched = Date.now()));

type State = 'jalan' | 'jeda' | 'putus';
const TEXT: Record<State, string> = { jalan: 'Langsung. Yang baru finis muncul sendiri.', jeda: 'Dijeda. Ketuk layar buat lanjut.', putus: 'Belum tersambung, dicoba lagi sebentar.' };

let job: { box: HTMLElement; work: () => Promise<unknown>; sign: HTMLElement; next: number; busy: boolean } | null = null;
let clock = 0;

/** A line that says whether a list keeps itself up to date. */
export const sign = () => h('p.langsung', { 'data-keadaan': 'jalan' }, h('i'), h('span', null, TEXT.jalan));
function say(el: HTMLElement, state: State) {
  if (el.dataset.keadaan === state) return;
  el.dataset.keadaan = state;
  el.lastElementChild!.textContent = TEXT[state];
}

/** Repeats `work` for as long as `box` is on the page, the menu is open and somebody is there. */
export function live(box: HTMLElement, sign: HTMLElement, work: () => Promise<unknown>) {
  job = { box, sign, work, next: Date.now() + EVERY, busy: false };
  clock ||= window.setInterval(tick, 1000);
}

function tick() {
  const j = job;
  if (!j?.box.isConnected) {
    clearInterval(clock);
    clock = 0;
    job = null;
    return;
  }
  if (document.hidden || document.body.dataset.layar !== 'menu') return;
  const now = Date.now();
  for (const el of j.box.querySelectorAll<HTMLElement>('[data-saat]')) el.textContent = ago(now - Number(el.dataset.saat));
  if (now - touched > AWAY) return say(j.sign, 'jeda');
  if (j.busy || now < j.next) return;
  j.busy = true;
  j.work().then(() => say(j.sign, 'jalan'), () => say(j.sign, 'putus')).finally(() => {
    j.busy = false;
    j.next = Date.now() + EVERY;
  });
}

/** Fills a list again without losing the row that the keyboard is on. */
export function keepFocus(box: HTMLElement, draw: () => void) {
  const at = box.contains(document.activeElement) ? document.activeElement!.closest<HTMLElement>('[data-id]')?.dataset.id : undefined;
  draw();
  if (at) box.querySelector<HTMLElement>(`[data-id="${at}"] button`)?.focus({ preventScroll: true });
}
