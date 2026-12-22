import type { App, Plan } from '../app.ts';
import { choice, fill, h, icon } from '../dom.ts';
import { mapOf } from '../shapes.ts';
import { daily, dayOf, untilTomorrow } from '../sim/boards.ts';
import { COURSES, WEATHERS } from '../sim/courses.ts';
import { LEVELS } from '../sim/race.ts';
import { bestToday, save, saved } from '../store.ts';
import { clock } from '../text.ts';

export const SKIES = ['senja', 'pagi', 'hujan', 'malam'] as const;
export const SKY_NAMES = ['Senja', 'Pagi berkabut', 'Hujan', 'Malam'];
/** The same as a choice, on small buttons. */
export const skies = (weathers: number) => Array.from({ length: weathers }, (_, value) => ({ value, title: SKY_NAMES[value], face: [icon(SKIES[value]), ['Senja', 'Pagi', 'Hujan', 'Malam'][value]] }));

/** -1 is the race of the day. */
let picked = saved.course;

export function planOf(): Plan {
  if (picked < 0) {
    const day = dayOf(Date.now());
    return { mode: 'hari', day, setup: { ...daily(day), kind: saved.look[3] } };
  }
  return { mode: 'bebas', setup: { course: picked, weather: saved.weather[picked], level: saved.level, kind: saved.look[3], assist: saved.assist } };
}

const left = () => {
  const m = Math.ceil(untilTomorrow(Date.now()) / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} jam ${m % 60} menit lagi` : `${m} menit lagi`;
};

function card(app: App, i: number): HTMLElement {
  const today = daily(dayOf(Date.now()));
  const c = COURSES[i < 0 ? today.course : i];
  const weather = i < 0 ? today.weather : saved.weather[i];
  const best = i < 0 ? bestToday() : (saved.best[`${i}/${saved.level}`] ?? 0);
  return h('button.rute', { type: 'button', 'aria-pressed': String(picked === i), class: `rute${i < 0 ? ' hari' : ''}`, 'data-i': String(i), onclick: () => choose(app, i) },
    mapOf(COURSES.indexOf(c)),
    h('span.teks', null,
      h('b', null, i < 0 ? 'Tantangan hari ini' : c.name),
      h('small', null, i < 0 ? `${c.name}, ${left()}` : c.line),
      h('span.catat', null, icon(SKIES[weather]), best ? h('em', null, clock(best)) : h('em.kosong', null, i < 0 ? 'Belum ikut' : `${c.length.toLocaleString('id')} m`))));
}

function choose(app: App, i: number) {
  if (picked === i) return;
  picked = i;
  app.sound.tap();
  if (i >= 0) save({ course: i });
  app.refresh();
  document.querySelector(`.rute[data-i="${i}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}

export function home(app: App, box: HTMLElement) {
  if (app.rival) return challenge(app, box);
  const cards = h('div.rute-rute', { role: 'group', 'aria-label': 'Rute' }, ...[-1, 0, 1, 2].map((i) => card(app, i)));
  const plan = planOf();
  const { course = 0, weather = 0, level = 0 } = plan.setup;
  app.scene(course, weather);
  fill(box,
    cards,
    picked < 0
      ? h('p.jelas', null, `Semua orang balapan di sungai yang sama hari ini: ${SKY_NAMES[weather].toLowerCase()}, lawan ${LEVELS[level].name}. Waktu terbaikmu masuk papan juara.`)
      : h('div.setelan', null,
          choice('Lawan', 'pilah', LEVELS.map((l, value) => ({ value, face: [l.name] })), saved.level, (v) => (save({ level: v }), app.sound.tap(), app.refresh())),
          choice('Cuaca', 'pilah.cuaca', skies(WEATHERS.length), saved.weather[picked], (v) => {
            const all = [...saved.weather];
            all[picked] = v;
            save({ weather: all });
            app.sound.tap();
            app.refresh();
          })),
    h('button.utama', { type: 'button', id: 'tombol-mulai', onclick: () => app.start(planOf()) }, 'Mulai balapan'),
    saved.races ? null : h('p.cara', null, app.touch ? 'Ketuk kiri dan kanan layar bergantian buat mengayuh, tahan satu sisi buat belok.' : 'Tekan ← dan → bergantian buat mengayuh, tahan satu sisi buat belok. Spasi buat ngegas.'));
  // Bring the chosen card into view without moving the page.
  const on = cards.querySelector<HTMLElement>('[aria-pressed="true"]')!;
  cards.scrollLeft = on.offsetLeft - (cards.clientWidth - on.offsetWidth) / 2;
}

/** Somebody sent their time. */
function challenge(app: App, box: HTMLElement) {
  const run = app.rival!;
  const c = COURSES[run.course];
  app.scene(run.course, c.weather);
  fill(box,
    h('p.ajakan', null, h('strong', null, run.name), ` menantangmu di ${c.name}. Waktunya ${clock(run.time)} lawan ${LEVELS[run.level].name}. Sampannya ikut balapan sebagai bayangan.`),
    h('button.utama', { type: 'button', id: 'tombol-mulai', onclick: () => app.start({ mode: 'lawan', ghost: run, setup: { course: run.course, weather: c.weather, level: run.level, kind: saved.look[3] } }) }, `Lawan ${run.name}`),
    h('button.tautan', { type: 'button', onclick: () => {
      app.rival = null;
      history.replaceState(null, '', '/');
      app.refresh();
    } }, 'Main tanpa tantangan'));
}
