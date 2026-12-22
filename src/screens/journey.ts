import type { App } from '../app.ts';
import { CHAPTERS, TRIPS, allStars, goalText, isOpen, starsOf, type Trip } from '../career.ts';
import { fill, h, icon } from '../dom.ts';
import { REWARD, today } from '../progress.ts';
import { COURSES } from '../sim/courses.ts';
import { LEVELS } from '../sim/race.ts';
import { saved } from '../store.ts';
import { SKIES, SKY_NAMES } from './home.ts';

/** The trip whose goals are shown. */
let open: string | null = null;

export const stars = (mask: number) => h('span.bintang', { 'aria-label': `${starsOf(mask)} dari 3 bintang` }, ...[0, 1, 2].map((i) => icon('bintang', mask & (1 << i) ? 'dapat' : '')));

export const tripPlan = (t: Trip) => ({ mode: 'jelajah' as const, trip: t, setup: { ...t.race, kind: saved.look[3] } });
/** The next trip that still has a star to give. */
export const nextTrip = (after?: Trip): Trip | null => {
  const from = after ? TRIPS.indexOf(after) + 1 : 0;
  return TRIPS.slice(from).find((t) => isOpen(t.id, saved.stars) && saved.stars[t.id] !== 7) ?? null;
};

export function goals(t: Trip, now: boolean[] | null = null) {
  const mask = saved.stars[t.id] ?? 0;
  return h('ul.sasaran', null, ...t.goals.map((g, i) => h('li', { class: mask & (1 << i) ? 'dapat' : '' }, icon('bintang', mask & (1 << i) ? 'dapat' : ''), goalText(g), now?.[i] ? h('span.baru', null, 'tercapai') : null)));
}

export function missionList() {
  return h('ul.misi', null, ...today(saved, Date.now()).map(({ mission, done, paid }) => h('li', { class: paid ? 'beres' : '' },
    h('span', null, mission.text),
    paid ? icon('centang') : h('em', null, `${done}/${mission.goal}`),
    h('i', { style: { '--isi': String(done / mission.goal) } }))));
}

export function journey(app: App, box: HTMLElement) {
  const total = allStars(saved.stars);
  open ??= nextTrip()?.id ?? TRIPS[0].id;
  const shown = TRIPS.find((t) => t.id === open)!;
  app.scene(shown.race.course ?? 0, shown.race.weather ?? 0);
  fill(box,
    h('section', null, h('h2', null, 'Misi hari ini'), missionList(), h('p.kecil', null, `Tiap misi memberi ${REWARD.oranges} jeruk. Besok misinya ganti.`)),
    ...CHAPTERS.map((c) => {
      const shut = total < c.need;
      return h('section', null,
        h('h2', null, c.title, h('small', null, shut ? `terbuka dengan ${c.need} bintang, kamu punya ${total}` : `${c.trips.reduce((n, t) => n + starsOf(saved.stars[t.id] ?? 0), 0)} dari 18 bintang`)),
        h('ol.perjalanan', null, ...c.trips.map((t) => {
          const ok = isOpen(t.id, saved.stars);
          return h('li', { class: open === t.id ? 'buka' : '' },
            h('button', { type: 'button', disabled: !ok, 'aria-expanded': String(open === t.id), onclick: () => {
              app.sound.tap();
              open = t.id;
              app.refresh();
            } }, icon(SKIES[t.race.weather ?? 0]), h('b', null, t.title), ok ? stars(saved.stars[t.id] ?? 0) : icon('kunci')),
            open === t.id && ok ? h('div', null, h('p', null, t.story, h('small', null, `${COURSES[t.race.course ?? 0].name}, ${SKY_NAMES[t.race.weather ?? 0].toLowerCase()}, lawan ${LEVELS[t.race.level ?? 0].name}`)), goals(t), h('button.utama', { type: 'button', onclick: () => app.start(tripPlan(t)) }, t.boss ? `Tantang ${t.boss.name}` : 'Berangkat')) : null);
        })));
    }));
}
/** Opens the page of a trip next time. */
export const show = (t: Trip) => (open = t.id);
