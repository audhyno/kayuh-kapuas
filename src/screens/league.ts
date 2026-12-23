import type { App } from '../app.ts';
import { fill, h, toast } from '../dom.ts';
import { CUP, DAY_MOST, KAMPUNG, isKampung, type League } from '../league.ts';
import { league as load, myId } from '../net.ts';
import { weekOf } from '../sim/boards.ts';
import { COURSES } from '../sim/courses.ts';
import { save, saved } from '../store.ts';
import { sendLink } from '../share.ts';
import { failed } from './champions.ts';
import { live, sign } from './live.ts';

let kept: { at: number; data: League; k: number | null } | null = null;
/** Kampung whose people are listed; -1 is the own one. */
let shown = -1;
let moving = false;
/** Kampung from an invitation. */
let invited = -1;
export const inviteTo = (k: number) => {
  if (isKampung(k)) invited = k;
};
export const stale = () => (kept = null);

const left = () => {
  const now = Date.now();
  const end = Date.parse(`${weekOf(now)}T00:00:00Z`) - 7 * 3600e3 + 7 * 864e5;
  const hours = Math.floor((end - now) / 3600e3);
  return hours >= 48 ? `${Math.floor(hours / 24)} hari lagi` : hours >= 1 ? `${hours} jam lagi` : 'kurang dari sejam lagi';
};

/** The districts race each other: every lane is a kampung, and its boat is as far as its people have paddled. */
export function league(app: App, box: HTMLElement, shelf: HTMLElement) {
  app.scene(saved.course, COURSES[saved.course].weather);
  const body = h('div.liga');
  const own = saved.kampung;
  const s = sign();
  fill(box, shelf, own < 0 || moving ? choose(app) : null, body, s);
  const ask = shown >= 0 ? shown : own >= 0 ? own : null;
  if (kept && kept.k === ask) void show(app, body, kept.data);
  else fill(body, h('p.kosong', null, 'Memuat Liga Kampung'));
  const update = async () => {
    const before = kept?.k === ask ? kept.data : null;
    const data = await load(ask);
    kept = { at: Date.now(), data, k: ask };
    if (body.isConnected && JSON.stringify(before) !== JSON.stringify(data)) await show(app, body, data);
    cup(data);
  };
  if (!kept || kept.k !== ask || Date.now() - kept.at > 3000) update().catch((e: Error) => {
    if (body.isConnected && !kept) failed(app, body, e);
  });
  live(body, s, update);
}

function choose(app: App) {
  return h('section', null,
    h('h2', null, moving ? 'Pindah kampung' : 'Kamu dari mana?'),
    h('p.kecil', null, moving ? 'Poin yang sudah kamu kumpulkan minggu ini tetap di kampung lama. Yang baru dihitung mulai Senin.' : `Tiap waktu yang masuk papan juara dan tiap balapan bareng menambah poin buat kampungmu. Kampung juara dapat ${CUP} jeruk per orang tiap minggu.`),
    h('div.kampung', null, ...KAMPUNG.map((x, k) => h('button', { type: 'button', class: k === invited ? 'ajak' : '', 'aria-pressed': String(k === saved.kampung), onclick: () => {
      save({ kampung: k });
      moving = false;
      invited = shown = -1;
      app.sound.prize();
      toast(k === 6 ? 'Kamu sekarang membela kampung Perantau.' : `Kamu sekarang membela ${x.name}.`);
      app.refresh();
    } }, h('i', { style: { background: x.color } }), h('b', null, x.short)))));
}

async function show(app: App, box: HTMLElement, d: League) {
  const me = await myId();
  const own = saved.kampung;
  const most = Math.max(60, ...d.teams.map((t) => t.points));
  const lines = KAMPUNG.map((_, k) => d.teams.find((t) => t.k === k) ?? { k, points: 0, people: 0 }).sort((a, b) => b.points - a.points || a.k - b.k);
  const open = shown >= 0 ? shown : own;
  fill(box,
    h('p.kecil', null, `Putaran minggu ini selesai ${left()}.${d.last ? ` Juara minggu lalu: ${KAMPUNG[d.last.k].name}, ${d.last.points.toLocaleString('id')} poin.` : ''}`),
    h('ol.lintasan', null, ...lines.map((t, i) => h('li', { class: t.k === own ? 'aku' : '' }, h('button', { type: 'button', 'aria-pressed': String(t.k === open), onclick: () => {
      shown = t.k;
      app.sound.tap();
      app.refresh();
    } },
      h('b.nomor', null, i + 1), h('span.nama', null, KAMPUNG[t.k].name), h('em', null, t.points.toLocaleString('id')),
      h('span.air', { style: { '--maju': String(t.points / most), '--warna': KAMPUNG[t.k].color } }, h('i')))))),
    own >= 0 ? h('p.setoran', null, h('b', null, `${d.me?.points ?? 0} poin darimu`), h('span', null, d.me && d.me.k >= 0 && d.me.k !== own ? `Minggu ini masih buat ${KAMPUNG[d.me.k].name}.` : `${d.me?.today ?? 0} dari ${DAY_MOST} hari ini`)) : null,
    own >= 0 ? h('button.utama', { type: 'button', onclick: () => app.go('balap') }, `Balapan buat ${KAMPUNG[own].short}`) : null,
    own >= 0 ? h('button.kedua', { type: 'button', onclick: () => void sendLink(app.touch, `Bantu ${KAMPUNG[own].name} jadi juara Liga Kampung minggu ini:`, `${location.origin}/#k=${own}`) }, own === 6 ? 'Ajak sesama perantau' : 'Ajak tetangga') : null,
    open >= 0 ? h('section', null, h('h2', null, `Jagoan ${KAMPUNG[open].short}`),
      d.top.length ? h('ol.jagoan', null, ...d.top.map((p, i) => h('li', { class: p.id === me ? 'aku' : '' }, h('b.nomor', null, i + 1), h('span.nama', null, p.name), h('em', null, p.points.toLocaleString('id')))))
        : h('p.kosong', null, 'Belum ada yang balapan minggu ini. Satu balapan saja sudah bikin kamu nomor satu.')) : null,
    own >= 0 && !moving ? h('button.tautan', { type: 'button', onclick: () => {
      moving = true;
      app.refresh();
    } }, 'Pindah kampung') : null);
}

/** Oranges for those who helped the kampung that won last week, once. */
function cup(d: League) {
  if (!d.last || saved.cupWeek >= d.last.week) return;
  const won = d.last.mine?.k === d.last.k && d.last.mine.points >= 10;
  save(won ? { cupWeek: d.last.week, cups: saved.cups + 1, wallet: saved.wallet + CUP } : { cupWeek: d.last.week });
  if (won) toast(`${KAMPUNG[d.last.k].name} juara minggu lalu. ${CUP} jeruk buatmu!`, 6);
}
/** Looks once a week whether there is something to celebrate. */
export async function checkCup() {
  if (saved.kampung < 0 || !navigator.onLine || saved.cupWeek >= weekOf(Date.now() - 7 * 864e5)) return;
  cup(await load(null).catch(() => ({ last: null }) as League));
}
