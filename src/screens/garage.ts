import type { App } from '../app.ts';
import { choice, fill, h, icon, toast } from '../dom.ts';
import { lookOf } from '../online.ts';
import { BOAT_LEVEL, MEDALS, levelOf } from '../progress.ts';
import { KINDS } from '../sim/boat.ts';
import { FESTS, FEST_RACES, festOf, nextFest, type FestKey } from '../sim/events.ts';
import { save, saved } from '../store.ts';
import { spanText } from '../text.ts';
import { HATS, LIVERIES, TRAILS } from '../world/sampan.ts';
import { pickFest } from './home.ts';

type Shelf = 'perahu' | 'corak' | 'topi' | 'jejak' | 'lencana';
let shelf: Shelf = 'corak';
/** What is tried on right now, bought or not. */
let trying: [number, number, number, number] = [...saved.look];
export const openShelf = (s: Shelf) => (shelf = s);

const SHAPE = '<svg viewBox="0 0 60 30" aria-hidden="true"><path d="M3 4Q12 16 30 16T57 4Q53 27 38 27H22Q7 27 3 4Z" fill="HULL"/><path d="M3 4Q12 16 30 16T57 4Q55 14 50 18Q40 22 30 22T10 18Q5 14 3 4Z" fill="TRIM"/></svg>';
export function boatIcon(coat: number): HTMLElement {
  const l = LIVERIES[coat] ?? LIVERIES[0];
  const el = h('span.perahu-kecil');
  el.innerHTML = SHAPE.replace('HULL', l.hull).replace('TRIM', l.trim);
  return el;
}

const SHELVES = {
  corak: { place: 0, list: LIVERIES, owned: 'coats' },
  topi: { place: 1, list: HATS, owned: 'hats' },
  jejak: { place: 2, list: TRAILS, owned: 'trails' },
} as const;

/** What makes a kind of boat different, in numbers from 1 to 5. */
const TRAITS: [string, (k: (typeof KINDS)[number]) => number][] = [
  ['Laju', (k) => 3 + (k.push / k.drag - 1) * 28],
  ['Belok', (k) => 3 + (k.turn - 1) * 7],
  ['Tahan nabrak', (k) => 3 + (1 - k.hurt) * 3.3],
  ['Tenaga', (k) => 3 + (k.spirit - 1) * 9],
];

export function garage(app: App, box: HTMLElement) {
  if (shelf === 'lencana' || shelf === 'perahu') trying = [...saved.look];
  const tabs = choice<Shelf>('Rak', 'rak', [{ value: 'corak', face: ['Corak'] }, { value: 'topi', face: ['Topi'] }, { value: 'jejak', face: ['Jejak'] }, { value: 'perahu', face: ['Perahu'] }, { value: 'lencana', face: ['Lencana'] }], shelf, (s) => {
    shelf = s;
    trying = [...saved.look];
    app.sound.tap();
    app.refresh();
  });
  app.wear(lookOf(trying));
  if (shelf === 'perahu') return fill(box, tabs, boats(app));
  if (shelf === 'lencana') return fill(box, tabs, medals());

  const { place, list, owned } = SHELVES[shelf];
  const now = trying[place];
  const has = saved[owned].includes(now);
  const item = list[now];
  const lack = item.price - saved.wallet;
  const fest = festKey(item);
  fill(box, tabs,
    h('div.barang', { role: 'group', 'aria-label': shelf }, ...list.map((x, i) => {
      const mine = saved[owned].includes(i);
      return h('button', { type: 'button', class: `${mine ? '' : 'kunci'}`, 'aria-pressed': String(i === now), onclick: () => {
        trying[place] = i;
        if (mine) {
          const look: typeof saved.look = [...saved.look];
          look[place] = i;
          save({ look });
        }
        app.sound.tap();
        app.refresh();
      } }, shelf === 'corak' ? boatIcon(i) : shelf === 'jejak' ? h('span.titik', null, ...(TRAILS[i].colors.length ? TRAILS[i].colors : ['#fff3d2', '#dfe9da']).map((c) => h('i', { style: { background: c } }))) : null, h('b', null, x.name), mine ? (saved.look[place] === i ? h('small', null, 'dipakai') : null) : festKey(x) ? h('small.harga', null, icon('acara'), 'Acara') : h('small.harga', null, icon('jeruk'), String(x.price)));
    })),
    has ? null : fest ? feast(app, fest) : h('button.utama', { type: 'button', disabled: lack > 0, onclick: () => {
      if (saved.wallet < item.price) return;
      const look: typeof saved.look = [...saved.look];
      look[place] = now;
      save({ wallet: saved.wallet - item.price, [owned]: [...saved[owned], now], look });
      app.sound.prize();
      toast(`${item.name} sekarang punyamu.`);
      app.refresh();
    } }, lack > 0 ? `Kurang ${lack} jeruk` : `Beli ${item.name}, ${item.price} jeruk`));
}

const festKey = (x: object) => ('fest' in x ? (x.fest as FestKey) : null);

/** Some coats are not for sale: they are earned in the days of a feast. */
function feast(app: App, key: FestKey) {
  const now = Date.now();
  if (festOf(now)?.key === key) return h('button.utama', { type: 'button', onclick: () => {
    pickFest();
    app.sound.tap();
    app.go('balap');
  } }, `Ikut ${FESTS[key].name}`);
  const f = nextFest(key, now);
  return h('p.jelas', null, `Corak ini tidak dijual. Sampai finis ${FEST_RACES} kali di acara ${FESTS[key].name}${f ? `, ${spanText(f.from, f.to)}` : ', tanggalnya menyusul'}.`);
}

function boats(app: App) {
  const { level } = levelOf(saved.xp);
  return h('ul.jenis', null, ...KINDS.map((k, i) => {
    const ok = level >= BOAT_LEVEL[i];
    return h('li', null, h('button', { type: 'button', disabled: !ok, 'aria-pressed': String(saved.look[3] === i), onclick: () => {
      const look: typeof saved.look = [...saved.look];
      look[3] = i;
      save({ look });
      trying = [...look];
      app.sound.tap();
      app.refresh();
    } },
      h('b', null, k.name), ok ? null : h('small', null, icon('kunci'), `level ${BOAT_LEVEL[i]}`),
      h('span.sifat', null, ...TRAITS.map(([name, f]) => h('span', null, name, h('i', { style: { '--isi': String(Math.min(1, Math.max(0.12, f(k) / 5))) } }))))));
  }));
}

function medals() {
  return h('div', null, h('p.kecil', null, `${saved.medals.length} dari ${MEDALS.length} lencana. ${saved.races} balapan, ${saved.wins} kali juara, ${saved.oranges.toLocaleString('id')} jeruk dipungut.`),
    h('ul.lencana', null, ...MEDALS.map((m) => h('li', { class: saved.medals.includes(m.id) ? 'dapat' : '' }, icon(saved.medals.includes(m.id) ? 'bintang' : 'kunci'), h('b', null, m.name), h('small', null, m.text)))));
}
