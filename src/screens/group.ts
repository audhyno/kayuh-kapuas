import type { App } from '../app.ts';
import { $, fill, h, icon, toast } from '../dom.ts';
import { NetError, ghosts, group as load, makeGroup, type Group } from '../net.ts';
import { lookOf } from '../online.ts';
import { groupBoard, groupRace, weekOf } from '../sim/boards.ts';
import { COURSES } from '../sim/courses.ts';
import { cleanName, decodeRun } from '../sim/ghost.ts';
import { sendLink } from '../share.ts';
import { save, saved } from '../store.ts';
import { clock } from '../text.ts';
import { table } from './champions.ts';
import { SKY_NAMES } from './home.ts';

/** Code of the group that is shown, empty when none is. */
let open = '';
const known = new Map<string, Group>();
export const openGroup = (code: string) => (open = code);
export const shownGroup = () => open;

const member = (code: string) => saved.groups.some((g) => g.code === code);
function close(app: App) {
  open = '';
  if (location.pathname.startsWith('/g/')) history.replaceState(null, '', '/');
  app.refresh();
}

/** The groups on the page for racing together. */
export function groupList(app: App) {
  return h('section.grup', null,
    h('h2', null, 'Grup'),
    h('p.kecil', null, saved.groups.length ? 'Lombanya ganti tiap Senin. Balapan kapan saja, bayangan teman-temanmu ikut.' : 'Satu tautan buat satu grup WA. Semua waktu masuk satu papan, dan bayangan teman-temanmu ikut balapan biarpun mereka lagi tidak main.'),
    ...saved.groups.map((g) => h('button.kedua.pilih-grup', { type: 'button', onclick: () => {
      open = g.code;
      app.sound.tap();
      app.refresh();
    } }, h('b', null, g.name), icon('panah'))),
    h('button.kedua', { type: 'button', onclick: () => ask(app) }, 'Buat grup'));
}

function ask(app: App) {
  const box = $<HTMLDialogElement>('siapa');
  const field = h('input', { maxlength: '26', autocomplete: 'off', placeholder: 'Alumni SMA 3', required: true, 'aria-label': 'Nama grup' });
  const button = h('button.utama', { type: 'submit' }, 'Buat grup');
  fill(box, h('h2', { id: 'siapa-judul' }, 'Nama grupnya apa?'), h('p', null, 'Setelah jadi, kirim tautannya sekali saja ke grup WA. Tautannya tetap sama tiap minggu.'),
    h('form', { onsubmit: async (e: Event) => {
      e.preventDefault();
      button.disabled = true;
      try {
        const g = await makeGroup(cleanName(field.value, 26));
        save({ groups: [{ code: g.code, name: g.name }, ...saved.groups].slice(0, 12) });
        known.set(g.code, { ...g, last: null });
        open = g.code;
        box.close();
        app.sound.prize();
        app.refresh();
      } catch (error) {
        toast((error as Error).message, 5);
        button.disabled = false;
      }
    } }, field, button, h('button.kedua', { type: 'button', onclick: () => box.close() }, 'Batal')));
  box.showModal();
}

/** Races for the group, next to those whose times are closest. */
export async function raceGroup(app: App, g: Group) {
  if (!(await app.name())) return;
  if (!member(g.code)) save({ groups: [{ code: g.code, name: g.name }, ...saved.groups].slice(0, 12) });
  const week = weekOf(Date.now());
  const list = await ghosts(groupBoard(g.code, week)).catch(() => []);
  const shadows = list.flatMap((s) => {
    const run = decodeRun(s.run);
    return run ? [{ run: { ...run, name: s.name }, look: lookOf(s.look, s.name) }] : [];
  });
  app.start({ mode: 'grup', group: { code: g.code, name: g.name }, week, shadows, setup: { ...groupRace(g.code, week), kind: saved.look[3] } });
}

export function groupPage(app: App, box: HTMLElement) {
  const code = open;
  const week = weekOf(Date.now());
  const race = groupRace(code, week);
  app.scene(race.course, race.weather);
  const g = known.get(code) ?? saved.groups.find((x) => x.code === code);
  const head = (name: string) => h('div.kepala-grup', null, h('button.bulat', { type: 'button', 'aria-label': 'Kembali', onclick: () => close(app) }, icon('kembali')), h('h2', null, name));
  if (!known.has(code)) {
    load(code).then((x) => {
      known.set(code, x);
      if (member(code)) save({ groups: saved.groups.map((y) => (y.code === code ? { code, name: x.name } : y)) }, false);
      if (open === code && app.tab === 'bareng') app.refresh();
    }, (e: Error) => {
      if (open !== code) return;
      if (e instanceof NetError && e.status === 404) {
        save({ groups: saved.groups.filter((x) => x.code !== code) });
        close(app);
      }
      toast(e.message, 5);
    });
    if (!g) return fill(box, head('Grup'), h('p.kosong', null, 'Membuka grup'));
  }
  const list = h('div.papan-juara', { 'aria-live': 'polite' });
  const go = async (e?: Event) => {
    const b = e?.currentTarget as HTMLButtonElement | undefined;
    if (b) b.disabled = true;
    await raceGroup(app, g!);
    if (b) b.disabled = false;
  };
  const last = known.get(code)?.last;
  fill(box, head(g!.name),
    h('p.jelas', null, member(code) ? `Lomba minggu ini: ${COURSES[race.course].name}, ${SKY_NAMES[race.weather].toLowerCase()}. Senin lombanya ganti.` : `Kamu diajak ikut lomba grup ini. Minggu ini: ${COURSES[race.course].name}, ${SKY_NAMES[race.weather].toLowerCase()}.`),
    h('button.utama', { type: 'button', onclick: go }, member(code) ? 'Balapan' : 'Gabung dan balapan'),
    h('button.kedua', { type: 'button', onclick: () => void sendLink(app.touch, `Lomba sampan grup ${g!.name}. Siapa paling laju minggu ini?`, `${location.origin}/g/${code}`) }, 'Kirim ke grup WA'),
    list,
    last ? h('p.kecil', null, `Juara minggu lalu: ${last.name}, ${clock(last.time)}, dari ${last.total} orang.`) : null,
    member(code) ? h('button.tautan', { type: 'button', onclick: () => {
      save({ groups: saved.groups.filter((x) => x.code !== code) });
      close(app);
    } }, 'Keluar dari grup') : null);
  table(app, list, groupBoard(code, week), () => void go());
}
