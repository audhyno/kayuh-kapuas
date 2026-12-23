import type { App } from '../app.ts';
import { fill, h, icon } from '../dom.ts';
import { DAY_MOST, KAMPUNG, type People } from '../league.ts';
import { myId, people as load } from '../net.ts';
import { COURSES } from '../sim/courses.ts';
import { saved } from '../store.ts';
import { failed } from './champions.ts';
import { keepFocus, live, sign } from './live.ts';

let kept: { at: number; data: People } | null = null;
export const forgetPeople = () => (kept = null);
const get = async () => (kept = { at: Date.now(), data: await load() }).data;
const same = (a: People | undefined, b: People) => JSON.stringify(a) === JSON.stringify(b);

/** Everybody who finished a race this week, whatever kind of race it was. */
export function people(app: App, box: HTMLElement, shelf: HTMLElement) {
  app.scene(saved.course, COURSES[saved.course].weather);
  const list = h('div.papan-juara', { 'aria-live': 'polite' });
  const s = sign();
  fill(box, shelf,
    h('p.kecil', null, `Semua yang finis minggu ini, balapan sendiri atau bareng. Paling banyak ${DAY_MOST} poin sehari.`),
    list, s,
    h('button.utama', { type: 'button', onclick: () => app.go('balap') }, 'Balapan'));
  if (kept) void show(list, kept.data);
  else fill(list, h('p.kosong', null, 'Memuat daftar pemain'));
  const update = async () => {
    const before = kept?.data;
    const data = await get();
    if (list.isConnected && !same(before, data)) await show(list, data, before);
  };
  if (!kept || Date.now() - kept.at > 3000) update().catch((e: Error) => {
    if (list.isConnected && !kept) failed(app, list, e);
  });
  live(list, s, update);
}

async function show(box: HTMLElement, d: People, before?: People) {
  const me = await myId();
  const old = new Map(before?.lines.map((l) => [l.id, l.points]));
  if (!d.lines.length) return fill(box, h('p.kosong', null, 'Belum ada poin minggu ini. Finis sekali, namamu langsung muncul di sini.'));
  keepFocus(box, () => fill(box,
    h('ol', null, ...d.lines.map((l, i) => h('li', { class: `orang${l.id === me ? ' aku' : ''}${i < 3 ? ' atas' : ''}${before && old.get(l.id) !== l.points ? ' baru' : ''}` },
      h('b.nomor', null, i + 1),
      h('span.nama', null, l.name, l.k >= 0 ? h('small', null, KAMPUNG[l.k].name) : null),
      h('span.jam', null, `${l.points.toLocaleString('id')} poin`)))),
    d.me && !d.lines.some((l) => l.id === me) ? h('p.posisiku', null, h('b', null, d.me.rank), h('span', null, 'Kamu'), h('span', null, `${d.me.points.toLocaleString('id')} poin`)) : null,
    h('p.kecil', null, `${d.total.toLocaleString('id')} pemain minggu ini.`)));
}

/** One line on the first page: who leads this week. */
export function leader(open: () => void): HTMLElement {
  const text = h('span');
  const row = h('button.puncak', { type: 'button', hidden: true, onclick: open }, icon('juara'), text, icon('panah'));
  const draw = (d: People) => {
    const [first] = d.lines;
    row.hidden = !first;
    if (first) fill(text, h('strong', null, first.name), ` memimpin minggu ini, ${first.points.toLocaleString('id')} poin`);
  };
  if (kept) draw(kept.data);
  const update = async () => draw(await get());
  if (!kept || Date.now() - kept.at > 3000) update().catch(() => {});
  live(row, sign(), update);
  return row;
}
