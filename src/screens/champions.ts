import type { App } from '../app.ts';
import { choice, fill, h, toast } from '../dom.ts';
import { NetError, board, ghost, myId, type Board } from '../net.ts';
import { courseBoard, daily, dailyBoard, dayOf, weekBoard, type Line } from '../sim/boards.ts';
import { KINDS } from '../sim/boat.ts';
import { COURSES } from '../sim/courses.ts';
import { festBoard, festOf, festRace } from '../sim/events.ts';
import { decodeRun } from '../sim/ghost.ts';
import { saved } from '../store.ts';
import { clock, dayText } from '../text.ts';
import { boatIcon } from './garage.ts';
import { league } from './league.ts';

/** Shelves that are not a river. */
export const DAY = -1;
export const LEAGUE = -2;
export const FEST = -3;
let which = LEAGUE;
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
  const fest = festOf(now);
  if (which === FEST && !fest) which = LEAGUE;
  const shelf = choice('Papan', 'rak', [{ value: LEAGUE, face: ['Liga'], title: 'Liga Kampung' }, { value: DAY, face: ['Hari ini'] }, ...(fest ? [{ value: FEST, face: ['Acara'], title: fest.name }] : []), ...COURSES.map((x, value) => ({ value, face: [['Kapuas', 'Landak', 'Parit'][value]], title: x.name }))], which, (v) => {
    which = v;
    picked = '';
    app.sound.tap();
    app.refresh();
  });
  if (which === LEAGUE) return league(app, box, shelf);

  const today = daily(dayOf(now));
  const race = which === DAY ? today : which === FEST ? festRace(fest!) : { course: which, weather: COURSES[which].weather };
  const c = COURSES[race.course];
  const name = which === DAY ? dailyBoard(dayOf(now)) : which === FEST ? festBoard(fest!.id) : week ? weekBoard(which, now) : courseBoard(which);
  app.scene(race.course, race.weather);
  const list = h('div.papan-juara', { 'aria-live': 'polite' });
  fill(box, shelf,
    which === DAY ? h('p.kecil', null, `Tantangan hari ini di ${c.name}. Papan baru dibuka tiap tengah malam WIB.`)
      : which === FEST ? h('p.kecil', null, `${fest!.name}, sampai ${dayText(fest!.to)}. Lombanya sama selama acara.`)
      : choice('Waktu', 'pilah', [{ value: 1, face: ['Minggu ini'] }, { value: 0, face: ['Sepanjang masa'] }], week ? 1 : 0, (v) => {
          week = !!v;
          picked = '';
          app.sound.tap();
          app.refresh();
        }),
    list);
  table(app, list, name, () => {
    if (which === DAY) app.start({ mode: 'hari', day: dayOf(now), setup: { ...today, kind: saved.look[3] } });
    else if (which === FEST) app.start({ mode: 'acara', fest: fest!, setup: { ...festRace(fest!), kind: saved.look[3] } });
    else app.start({ mode: 'bebas', setup: { course: which, weather: c.weather, level: Math.max(1, saved.level), kind: saved.look[3] } });
  });
}

/** Loads a board into `box`. `race` starts the race that belongs to it. */
export function table(app: App, box: HTMLElement, name: string, race: () => void) {
  const old = kept.get(name);
  if (old) void show(app, box, name, old.list, race);
  else fill(box, h('p.kosong', null, 'Memuat papan juara'));
  if (old && Date.now() - old.at < 15000) return;
  board(name).then((b) => {
    kept.set(name, { at: Date.now(), list: b });
    if (box.isConnected) void show(app, box, name, b, race);
  }, (e: Error) => {
    if (box.isConnected && !old) failed(app, box, e);
  });
}
export const failed = (app: App, box: HTMLElement, e: Error) =>
  fill(box, h('p.kosong', null, e instanceof NetError && !e.status ? 'Papan juara butuh internet. Kamu tetap bisa balapan, waktumu dikirim nanti.' : e.message), h('button.kedua', { type: 'button', onclick: () => app.refresh() }, 'Coba lagi'));

async function show(app: App, box: HTMLElement, name: string, b: Board, race: () => void) {
  const me = await myId();
  if (!b.lines.length) {
    return fill(box, h('p.kosong', null, 'Papan ini masih kosong. Yang pertama sampai finis langsung jadi juara satu.'),
      name.startsWith('g:') ? null : h('button.utama', { type: 'button', onclick: race }, 'Balapan sekarang'));
  }
  const row = (l: Line, rank: number) => h('li', { class: `${l.id === me ? 'aku' : ''}${rank < 4 ? ' atas' : ''}` },
    h('button', { type: 'button', 'aria-expanded': String(picked === l.id), onclick: () => {
      picked = picked === l.id ? '' : l.id;
      app.sound.tap();
      void show(app, box, name, b, race);
    } }, h('b.nomor', null, rank), boatIcon(l.look[0]), h('span.nama', null, l.name), h('span.jam', null, clock(l.time))),
    picked === l.id ? h('div', null, h('span', null, `Pakai ${KINDS[l.look[3]]?.name ?? 'Sampan'}. ${l.id === me ? 'Ini waktumu sendiri.' : `Lebih ${rank === 1 ? 'cepat dari semua orang' : `lambat ${clock(l.time - b.lines[0].time)} dari juara`}.`}`), name.startsWith('g:') ? null : h('button.kedua', { type: 'button', onclick: (e: Event) => void follow(app, name, l, e.currentTarget as HTMLButtonElement) }, 'Kejar bayangannya')) : null);
  fill(box, h('ol', null, ...b.lines.map((l, i) => row(l, i + 1))),
    b.me && !b.lines.some((l) => l.id === me) ? h('p.posisiku', null, h('b', null, b.me.rank), h('span', null, 'Kamu'), h('span', null, clock(b.me.best))) : null,
    h('p.kecil', null, `${b.total.toLocaleString('id')} orang di papan ini. Tiap waktu dihitung ulang oleh server dari kayuhannya.`));
}

/** Fetches somebody's way and races next to it. */
async function follow(app: App, name: string, l: Line, button: HTMLButtonElement) {
  button.disabled = true;
  try {
    const g = await ghost(name, l.id);
    const run = decodeRun(g.run);
    if (!run) throw new Error('Bayangan ini rusak.');
    const plan = { ghost: { ...run, name: g.name }, look: g.look };
    const kind = saved.look[3];
    const day = /^h:(.*)$/.exec(name)?.[1];
    const fest = name.startsWith('e:') ? festOf(Date.now()) : null;
    if (day) app.start({ mode: 'hari', day, ...plan, setup: { ...daily(day), kind } });
    else if (fest) app.start({ mode: 'acara', fest, ...plan, setup: { ...festRace(fest), kind } });
    else app.start({ mode: 'lawan', ...plan, setup: { course: run.course, weather: COURSES[run.course].weather, level: run.level, kind } });
  } catch (e) {
    toast((e as Error).message);
    button.disabled = false;
  }
}
