import type { App } from '../app.ts';
import { choice, fill, h, toast } from '../dom.ts';
import { NetError, board, ghost, myId, type Board } from '../net.ts';
import { courseBoard, daily, dailyBoard, dayOf, weekBoard, type Line } from '../sim/boards.ts';
import { KINDS } from '../sim/boat.ts';
import { COURSES } from '../sim/courses.ts';
import { decodeRun } from '../sim/ghost.ts';
import { saved } from '../store.ts';
import { clock } from '../text.ts';
import { boatIcon } from './garage.ts';

/** -1 is today, otherwise the river. */
let which = -1;
let week = true;
/** Row that is open, to race against. */
let picked = '';
const kept = new Map<string, { at: number; list: Board }>();

export const showBoard = (i: number) => {
  which = i;
};
export const forget = () => kept.clear();

export function champions(app: App, box: HTMLElement) {
  const now = Date.now();
  const name = which < 0 ? dailyBoard(dayOf(now)) : week ? weekBoard(which, now) : courseBoard(which);
  const today = daily(dayOf(now));
  const c = COURSES[which < 0 ? today.course : which];
  app.scene(COURSES.indexOf(c), which < 0 ? today.weather : c.weather);
  const list = h('div.papan-juara', { 'aria-live': 'polite' });
  fill(box,
    choice('Papan', 'rak', [{ value: -1, face: ['Hari ini'] }, ...COURSES.map((x, value) => ({ value, face: [['Kapuas', 'Landak', 'Parit'][value]], title: x.name }))], which, (v) => {
      which = v;
      picked = '';
      app.sound.tap();
      app.refresh();
    }),
    which < 0 ? h('p.kecil', null, `Tantangan hari ini di ${c.name}. Papan baru dibuka tiap tengah malam WIB.`)
      : choice('Waktu', 'pilah', [{ value: 1, face: ['Minggu ini'] }, { value: 0, face: ['Sepanjang masa'] }], week ? 1 : 0, (v) => {
          week = !!v;
          picked = '';
          app.sound.tap();
          app.refresh();
        }),
    list);
  const old = kept.get(name);
  if (old) void show(app, list, name, old.list);
  else fill(list, h('p.kosong', null, 'Memuat papan juara'));
  if (old && now - old.at < 15000) return;
  board(name).then((b) => {
    kept.set(name, { at: Date.now(), list: b });
    if (list.isConnected) void show(app, list, name, b);
  }, (e: Error) => {
    if (!list.isConnected || old) return;
    fill(list, h('p.kosong', null, e instanceof NetError && !e.status ? 'Papan juara butuh internet. Kamu tetap bisa balapan, waktumu dikirim nanti.' : e.message), h('button.kedua', { type: 'button', onclick: () => app.refresh() }, 'Coba lagi'));
  });
}

async function show(app: App, box: HTMLElement, name: string, b: Board) {
  const me = await myId();
  if (!b.lines.length) {
    return fill(box, h('p.kosong', null, 'Papan ini masih kosong. Yang pertama sampai finis langsung jadi juara satu.'),
      h('button.utama', { type: 'button', onclick: () => race(app) }, 'Balapan sekarang'));
  }
  const row = (l: Line, rank: number) => h('li', { class: `${l.id === me ? 'aku' : ''}${rank < 4 ? ' atas' : ''}` },
    h('button', { type: 'button', 'aria-expanded': String(picked === l.id), onclick: () => {
      picked = picked === l.id ? '' : l.id;
      app.sound.tap();
      void show(app, box, name, b);
    } }, h('b.nomor', null, rank), boatIcon(l.look[0]), h('span.nama', null, l.name), h('span.jam', null, clock(l.time))),
    picked === l.id ? h('div', null, h('span', null, `Pakai ${KINDS[l.look[3]]?.name ?? 'Sampan'}. ${l.id === me ? 'Ini waktumu sendiri.' : `Lebih ${rank === 1 ? 'cepat dari semua orang' : `lambat ${clock(l.time - b.lines[0].time)} dari juara`}.`}`), h('button.kedua', { type: 'button', onclick: (e: Event) => void follow(app, name, l, e.currentTarget as HTMLButtonElement) }, 'Kejar bayangannya')) : null);
  fill(box, h('ol', null, ...b.lines.map((l, i) => row(l, i + 1))),
    b.me && !b.lines.some((l) => l.id === me) ? h('p.posisiku', null, h('b', null, b.me.rank), h('span', null, 'Kamu'), h('span', null, clock(b.me.best))) : null,
    h('p.kecil', null, `${b.total.toLocaleString('id')} orang di papan ini. Tiap waktu dihitung ulang oleh server dari kayuhannya.`));
}

function race(app: App) {
  if (which < 0) {
    const day = dayOf(Date.now());
    app.start({ mode: 'hari', day, setup: { ...daily(day), kind: saved.look[3] } });
  } else app.start({ mode: 'bebas', setup: { course: which, weather: COURSES[which].weather, level: Math.max(1, saved.level), kind: saved.look[3] } });
}

/** Fetches somebody's way and races next to it. */
async function follow(app: App, name: string, l: Line, button: HTMLButtonElement) {
  button.disabled = true;
  try {
    const g = await ghost(name, l.id);
    const run = decodeRun(g.run);
    if (!run) throw new Error('Bayangan ini rusak.');
    const day = /^h:(.*)$/.exec(name)?.[1];
    const setup = day ? daily(day) : { course: run.course, weather: COURSES[run.course].weather, level: run.level };
    app.start({ mode: day ? 'hari' : 'lawan', day, ghost: { ...run, name: g.name }, setup: { ...setup, kind: saved.look[3] } });
  } catch (e) {
    toast((e as Error).message);
    button.disabled = false;
  }
}
