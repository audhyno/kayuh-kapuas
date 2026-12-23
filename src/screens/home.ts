import type { App, Plan } from '../app.ts';
import { choice, fill, h, icon } from '../dom.ts';
import { mapOf } from '../shapes.ts';
import { daily, dayOf, untilTomorrow } from '../sim/boards.ts';
import { COMMON, COURSES } from '../sim/courses.ts';
import { FEST_RACES, festOf, festRace, type Fest } from '../sim/events.ts';
import { LEVELS } from '../sim/race.ts';
import { bestToday, save, saved } from '../store.ts';
import { clock, dayText } from '../text.ts';
import { LIVERIES, festCoat } from '../world/sampan.ts';
import { PEOPLE, showBoard } from './champions.ts';
import { boatIcon } from './garage.ts';
import { leader } from './people.ts';

export const SKIES = ['senja', 'pagi', 'hujan', 'malam', 'terik'] as const;
export const SKY_NAMES = ['Senja', 'Pagi berkabut', 'Hujan', 'Malam', 'Matahari di atas kepala'];
/** The same as a choice, on small buttons. */
export const skies = () => Array.from({ length: COMMON }, (_, value) => ({ value, title: SKY_NAMES[value], face: [icon(SKIES[value]), ['Senja', 'Pagi', 'Hujan', 'Malam'][value]] }));

const DAY = -1;
const FEST = -2;
const raced = (f: Fest) => Math.min(FEST_RACES, saved.fests[f.id] ?? 0);
/** Place in COURSES, the race of the day or the feast. A feast comes first until its coat is earned. */
let picked = saved.course;
{
  const f = festOf(Date.now());
  if (f && saved.races && !saved.coats.includes(festCoat(f.key))) picked = FEST;
}
export const pickFest = () => (picked = FEST);

export function planOf(): Plan {
  const fest = festOf(Date.now());
  if (picked === FEST && fest) return { mode: 'acara', fest, setup: { ...festRace(fest), kind: saved.look[3] } };
  if (picked === DAY) {
    const day = dayOf(Date.now());
    return { mode: 'hari', day, setup: { ...daily(day), kind: saved.look[3] } };
  }
  return { mode: 'bebas', setup: { course: picked, weather: saved.weather[picked], level: saved.level, kind: saved.look[3], assist: saved.assist } };
}

const left = () => {
  const m = Math.ceil(untilTomorrow(Date.now()) / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} jam ${m % 60} menit lagi` : `${m} menit lagi`;
};

const daysLeft = (f: Fest) => {
  const n = Math.round((Date.parse(f.to) - Date.parse(dayOf(Date.now()))) / 864e5);
  return n > 0 ? `${n} hari lagi` : 'hari terakhir';
};
function festCard(app: App, f: Fest): HTMLElement {
  const coat = festCoat(f.key);
  return h('button.rute.pesta', { type: 'button', 'aria-pressed': String(picked === FEST), 'data-i': String(FEST), onclick: () => choose(app, FEST) },
    mapOf(f.course),
    h('span.teks', null, h('b', null, f.name), h('small', null, `${COURSES[f.course].name}, ${daysLeft(f)}`),
      h('span.catat', null, boatIcon(coat), h('em', null, saved.coats.includes(coat) ? 'Corak didapat' : `${raced(f)}/${FEST_RACES}`))));
}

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
  const fest = festOf(Date.now());
  if (picked === FEST && !fest) picked = saved.course;
  const cards = h('div.rute-rute', { role: 'group', 'aria-label': 'Rute' }, fest && festCard(app, fest), ...[DAY, 0, 1, 2].map((i) => card(app, i)));
  const plan = planOf();
  const { course = 0, weather = 0, level = 0 } = plan.setup;
  app.scene(course, weather);
  fill(box,
    cards,
    picked === FEST ? h('p.jelas', null, `${fest!.line} `, saved.coats.includes(festCoat(fest!.key)) ? `Papan juaranya dibuka sampai ${dayText(fest!.to)}.` : `Finis ${FEST_RACES} kali sampai ${dayText(fest!.to)}, corak ${LIVERIES[festCoat(fest!.key)].name} jadi milikmu.`)
      : picked === DAY
      ? h('p.jelas', null, `Semua orang balapan di sungai yang sama hari ini: ${SKY_NAMES[weather].toLowerCase()}, lawan ${LEVELS[level].name}. Waktu terbaikmu masuk papan juara.`)
      : h('div.setelan', null,
          choice('Lawan', 'pilah', LEVELS.map((l, value) => ({ value, face: [l.name] })), saved.level, (v) => (save({ level: v }), app.sound.tap(), app.refresh())),
          choice('Cuaca', 'pilah.cuaca', skies(), saved.weather[picked], (v) => {
            const all = [...saved.weather];
            all[picked] = v;
            save({ weather: all });
            app.sound.tap();
            app.refresh();
          })),
    h('button.utama', { type: 'button', id: 'tombol-mulai', onclick: () => app.start(planOf()) }, 'Mulai balapan'),
    leader(() => {
      showBoard(PEOPLE);
      app.go('juara');
    }),
    saved.races ? null : h('p.cara', null, app.touch ? 'Ketuk kiri dan kanan layar bergantian buat mengayuh, tahan satu sisi buat belok.' : 'Tekan ← dan → bergantian buat mengayuh, tahan satu sisi buat belok. Spasi buat ngegas.'),
    h('p.pembuat', null, 'Dibuat oleh ', h('a', { href: 'https://audhyno.vercel.app', target: '_blank', rel: 'noopener' }, 'Dude Audhyno Danarto')));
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
