import type { App } from '../app.ts';
import { choice, fill, h, toast } from '../dom.ts';
import { saved } from '../store.ts';
import { KAMPUNG } from '../league.ts';
import { sendLink } from '../share.ts';
import { MOST, type RoomView } from '../sim/lobby.ts';
import { COURSES } from '../sim/courses.ts';
import { LEVELS } from '../sim/race.ts';
import { clock } from '../text.ts';
import { boatIcon } from './garage.ts';
import { groupList, groupPage, shownGroup } from './group.ts';
import { SKY_NAMES, skies } from './home.ts';
import { gains } from './result.ts';

let waiting = '';
/** A code from the address of the page. */
let invited = '';
let count = 0;
export const invite = (code: string) => (invited = code);
/** The room answered, or refused. */
export const settled = () => (waiting = '');

async function enter(app: App, how: Parameters<App['link']['enter']>[0], text: string) {
  if (!(await app.name())) return;
  app.sound.wake();
  app.sound.tap();
  waiting = text;
  app.link.enter(how);
  app.refresh();
}

export function room(app: App, box: HTMLElement) {
  clearInterval(count);
  if (app.link.room) return inside(app, box);
  if (shownGroup() && !waiting) return groupPage(app, box);
  const field = h('input', { id: 'kode', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'KODE', 'aria-label': 'Kode ruang', value: invited });
  const go = (e: Event) => {
    e.preventDefault();
    const code = field.value.toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length !== 4) return toast('Kodenya empat huruf, minta ke temanmu.');
    void enter(app, { t: 'join', code }, 'Masuk ruang');
  };
  if (waiting) {
    fill(box, h('p.ajakan', { role: 'status' }, waiting), h('button.kedua', { type: 'button', onclick: () => {
      waiting = '';
      app.link.leave();
      app.refresh();
    } }, 'Batal'));
    return;
  }
  fill(box,
    h('p.ajakan', null, invited ? 'Temanmu menunggu di ruang ini. Masuk, lalu balapan bareng.' : 'Balapan langsung lawan orang lain, sampai delapan sampan di satu sungai.'),
    invited ? null : h('button.utama', { type: 'button', onclick: () => void enter(app, { t: 'quick' }, 'Mencari lawan') }, 'Cari lawan sekarang'),
    h('form.kode', { onsubmit: go }, field, h('button', { class: invited ? 'utama' : 'kedua', type: 'submit' }, 'Masuk ruang')),
    h('div.berdampingan', null,
      h('button.kedua', { type: 'button', onclick: () => void enter(app, { t: 'make' }, 'Membuat ruang') }, invited ? 'Buat ruang sendiri' : 'Buat ruang'),
      h('button.kedua', { type: 'button', onclick: () => void enter(app, { t: 'make', duo: true }, 'Membuat ruang') }, 'Satu sampan berdua')),
    h('p.kecil', null, 'Di satu sampan berdua, satu orang kayuh kiri dan satu lagi kayuh kanan. Tempat yang kosong di sungai diisi sampan komputer.'),
    invited ? null : groupList(app));
}

const share = (app: App, code: string) => sendLink(app.touch, `Balap sampan yuk, masuk ruang ${code}:`, `${location.origin}/${code}`);

function inside(app: App, box: HTMLElement) {
  const r = app.link.room!;
  invited = '';
  const host = r.host === app.link.id && !r.open;
  const c = r.choice;
  app.scene(c.course, c.weather);
  const set = (change: object) => {
    app.sound.tap();
    app.link.send({ t: 'set', c: change });
  };
  const done = r.stage === 'hasil' && r.heat;
  /** This person has arrived, others are still on their way. */
  const early = r.stage === 'balap' && app.last?.no === r.heat?.no;
  const racing = r.stage === 'balap' || r.stage === 'muat';
  const soon = h('p.ajakan', { role: 'status' });
  const tell = () => {
    const s = r.nextAt ? Math.max(0, Math.ceil((r.nextAt - app.link.now()) / 1000)) : 0;
    soon.textContent = early ? 'Yang lain masih di sungai.' : racing ? 'Balapan lagi jalan. Kamu ikut putaran berikutnya.'
      : r.nextAt ? `${done ? 'Putaran berikutnya' : r.mates.length > 1 ? 'Berangkat' : 'Menunggu lawan, berangkat'} dalam ${s} detik, ${COURSES[c.course].name}, ${SKY_NAMES[c.weather].toLowerCase()}.`
      : host ? '' : `Menunggu ${r.mates.find((m) => m.id === r.host)?.name ?? 'ketua'} memulai.`;
  };
  tell();
  if (r.nextAt) count = window.setInterval(() => (soon.isConnected ? tell() : clearInterval(count)), 500);
  const mates = [...r.mates].sort((a, b) => b.points - a.points);
  fill(box,
    r.open ? null : h('div.kode-ruang', null, h('span', null, 'Kode ruang'), h('strong', null, r.code), h('button.kedua', { type: 'button', onclick: () => void share(app, r.code) }, 'Ajak teman')),
    done || early ? results(app) : null,
    soon.textContent ? soon : null,
    c.duo && !racing ? h('p.jelas', null, crews(r)) : null,
    host && !racing ? h('button.utama', { type: 'button', onclick: () => app.link.send({ t: 'go' }) }, done ? 'Balapan lagi' : 'Mulai balapan') : null,
    (done || early) && app.last?.no === r.heat!.no ? gains(app.last.gain) : null,
    h('ul.teman', null, ...mates.map((m) => h('li', { class: m.here ? '' : 'pergi' }, boatIcon(m.look[0]), h('b', null, m.name), m.id === app.link.id ? h('small', null, 'kamu') : m.id === r.host && !r.open ? h('small', null, 'ketua') : null,
      h('em', null, m.here ? `${m.points} poin` : 'putus'),
      host && m.id !== app.link.id ? h('button.tautan', { type: 'button', onclick: () => app.link.send({ t: 'kick', id: m.id }) }, 'Keluarkan') : null))),
    host && !racing ? h('div.setelan', null,
      choice('Isi sampan', 'pilah', [{ value: 0, face: ['Sendiri-sendiri'] }, { value: 1, face: ['Satu sampan berdua'] }], c.duo ? 1 : 0, (v) => set({ duo: !!v })),
      choice('Rute', 'pilah', COURSES.map((x, value) => ({ value, face: [['Kapuas', 'Landak', 'Parit'][value]], title: x.name })), c.course, (v) => set({ course: v, weather: COURSES[v].weather })),
      choice('Cuaca', 'pilah.cuaca', skies(), c.weather, (v) => set({ weather: v })),
      choice('Sampan komputer', 'pilah', LEVELS.map((l, value) => ({ value, face: [l.name] })), c.level, (v) => set({ level: v })),
      h('div.jumlah', null, h('span', null, `${c.boats} sampan di sungai`), h('button.kedua', { type: 'button', 'aria-label': 'Kurangi', disabled: c.boats <= 1, onclick: () => set({ boats: c.boats - 1 }) }, '−'), h('button.kedua', { type: 'button', 'aria-label': 'Tambah', disabled: c.boats >= MOST, onclick: () => set({ boats: c.boats + 1 }) }, '+'))) : null,
    h('button.tautan', { type: 'button', onclick: () => {
      app.link.leave();
      history.replaceState(null, '', '/');
      app.refresh();
    } }, 'Keluar dari ruang'));
}

/** Who sits with whom in the next race. */
function crews(r: RoomView): string {
  const names = r.mates.filter((m) => m.here).map((m) => m.name);
  if (names.length < 2) return 'Ajak satu orang lagi buat duduk di sampanmu. Sendirian juga bisa, kamu kayuh dua sisi.';
  const pairs = Array.from({ length: Math.ceil(names.length / 2) }, (_, i) => names.slice(i * 2, i * 2 + 2));
  return `${pairs.map((p) => (p.length > 1 ? `${p[0]} dan ${p[1]} satu sampan` : `${p[0]} sendirian`)).join(', ')}.`;
}

/** Order of arrival of the last race. */
export function results(app: App) {
  const r = app.link.room!;
  const heat = r.heat!;
  const order = heat.seats.map((s, i) => ({ ...s, i, time: heat.done[i], way: heat.way[i] ?? 0 })).sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || b.way - a.way);
  const left = (way: number) => (heat.gain && way > 0 ? `kurang ${Math.max(1, Math.ceil(COURSES[heat.course].length - way)).toLocaleString('id')} m` : 'belum sampai');
  const earned = heat.league[app.link.id];
  return h('div.dapat-apa', null, h('ol.urutan', null, ...order.map((s, k) => h('li', { class: s.id === app.link.id || s.mate === app.link.id ? 'aku' : '' }, h('b.nomor', null, s.time === null ? '' : k + 1), h('span.nama', null, s.name, s.id ? null : h('small', null, 'komputer')), h('span.jam', null, s.time === null ? left(s.way) : clock(s.time * 100)), h('em', null, heat.gain?.[s.i] ? `+${heat.gain[s.i]}` : '')))),
    earned ? h('p.kecil', null, saved.kampung >= 0 ? `+${earned} poin buatmu dan ${KAMPUNG[saved.kampung].name}.` : `+${earned} poin buatmu di papan Juara.`) : null);
}
