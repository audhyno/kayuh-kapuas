import type { App, Outcome } from '../app.ts';
import { fill, h, icon } from '../dom.ts';
import { DAY_MOST, KAMPUNG } from '../league.ts';
import { courseBoard } from '../sim/boards.ts';
import { FEST_RACES } from '../sim/events.ts';
import { KINDS } from '../sim/boat.ts';
import { BOAT_LEVEL, type Gain } from '../progress.ts';
import { saved } from '../store.ts';
import { LIVERIES, festCoat } from '../world/sampan.ts';
import { clock, gap } from '../text.ts';
import { boatIcon } from './garage.ts';
import { goals, nextTrip, show, stars, tripPlan } from './journey.ts';
import { DAY, FEST, LEAGUE, showBoard } from './champions.ts';
import { raceGroup } from './group.ts';

export function result(app: App, box: HTMLElement, o: Outcome) {
  const { plan, report: r, gain: g, run } = o;
  const trip = plan?.trip;
  const alone = r.boats < 2;
  const notes: string[] = [];
  if (plan?.ghost) notes.push(run.time < plan.ghost.time ? `Kamu ${gap(plan.ghost.time - run.time)} detik lebih cepat dari ${plan.ghost.name}.` : `${plan.ghost.name} masih unggul ${gap(run.time - plan.ghost.time)} detik.`);
  if (plan?.shadows?.length) {
    const beaten = plan.shadows.filter((s) => run.time < s.run.time).length;
    notes.push(beaten ? `Kamu lebih cepat dari ${beaten} dari ${plan.shadows.length} bayangan temanmu.` : 'Semua bayangan temanmu masih di depan.');
  }
  if (o.record && o.before) notes.push(`Rekor baru, ${gap(o.before - run.time)} detik lebih cepat.`);
  else if (o.before) notes.push(`Rekormu ${clock(o.before)}.`);
  notes.push(`${r.clean}% kayuhanmu pas.`);
  const next = trip ? nextTrip(trip) : null;
  // The ghosts of a group change with every race, so they are fetched again.
  const again = () => (plan?.group ? void raceGroup(app, plan.group) : plan && app.start(plan));

  fill(box,
    h('div.juduk', null, h('h2', { id: 'hasil-judul', tabindex: '-1' }, alone ? 'Sampai!' : r.rank === 1 ? 'Juara 1' : `Posisi ${r.rank}`), h('p.catatan', { id: 'hasil-waktu' }, clock(run.time))),
    trip ? h('div.trip', null, h('p', null, h('b', null, trip.title), stars(saved.stars[trip.id] ?? 0)), goals(trip, g.goals)) : null,
    h('p.kabar', null, notes.join(' ')),
    standings(app, o),
    naming(app, o),
    next && g.stars && saved.stars[trip!.id] ? h('button.utama', { type: 'button', id: 'lagi', onclick: () => {
      show(next);
      app.start(tripPlan(next));
    } }, `Lanjut: ${next.title}`) : h('button.utama', { type: 'button', id: 'lagi', onclick: again }, 'Balapan lagi'),
    plan?.fest ? feast(o) : null,
    home(app, o),
    gains(g),
    h('div.aksi', null,
      next && g.stars ? h('button.kedua', { type: 'button', onclick: () => plan && app.start(plan) }, 'Ulangi') : null,
      h('button.kedua', { type: 'button', id: 'ganti', onclick: () => app.go(trip ? 'jelajah' : plan?.group ? 'bareng' : 'balap') }, trip ? 'Peta Jelajah' : plan?.group ? 'Papan grup' : 'Ganti rute'),
      h('button.kedua', { type: 'button', id: 'poster', onclick: app.poster }, 'Simpan poster'),
      trip || !['bebas', 'lawan'].includes(r.mode) ? null : h('button.kedua', { type: 'button', id: 'tantang', onclick: () => void app.challenge(run) }, 'Tantang teman')),
    // Every now and then, for those whose progress would be lost with this browser.
    saved.races % 10 === 5 && !saved.code ? h('button.tautan', { type: 'button', onclick: app.settings }, 'Progresmu cuma ada di browser ini. Simpan pakai kode') : null);
}

/** How far the coat of the feast is. */
function feast(o: Outcome) {
  const f = o.plan!.fest!;
  const coat = festCoat(f.key);
  const n = saved.fests[f.id] ?? 0;
  if (o.prize < 0 && saved.coats.includes(coat)) return null;
  return h('div.hadiah-acara', null, boatIcon(coat), h('p', null, o.prize >= 0 ? h('b', null, `Corak ${LIVERIES[coat].name} jadi milikmu. `) : null, o.prize >= 0 ? 'Pasang di tab Sampan.' : `${n} dari ${FEST_RACES} balapan buat dapat corak ${LIVERIES[coat].name}.`));
}

/** What the race did for the own kampung. */
function home(app: App, o: Outcome) {
  const go = () => {
    showBoard(LEAGUE);
    app.go('juara');
  };
  if (saved.kampung < 0) return o.counts ? h('button.kedua', { type: 'button', onclick: go }, 'Pilih kampung, balapanmu jadi poin Liga') : null;
  if (!o.league) return null;
  const name = KAMPUNG[o.league.k].name;
  return h('button.setoran', { type: 'button', onclick: go }, h('b', null, o.league.added ? `+${o.league.added} poin` : 'Sudah penuh'), h('span', null, o.league.added ? `buat ${name}` : `Kamu sudah menyumbang ${DAY_MOST} poin hari ini`));
}

/** What the race brought: experience, oranges, medals, missions and boats. */
export function gains(g: Gain) {
  const up = g.to.level > g.from.level;
  const done = g.missions.filter((m) => m.done > m.from);
  const boats = KINDS.filter((_, i) => BOAT_LEVEL[i] > g.from.level && BOAT_LEVEL[i] <= g.to.level);
  return h('div.dapat-apa', null,
    h('div.naik-level', { title: g.parts.map(([what, n]) => `${what} ${n}`).join(', ') },
      h('b', null, g.to.level),
      h('span', null, h('span', null, up ? `Naik level: ${g.to.title}` : g.to.title), h('i', { style: { '--isi': String(g.to.into / g.to.of), '--dari': String(up ? 0 : g.from.into / g.from.of) } })),
      h('em', null, `+${g.xp} XP`), h('em', null, icon('jeruk'), `+${g.oranges}`)),
    done.length || g.medals.length || boats.length ? h('ul.hadiah', null,
      ...boats.map((k) => h('li', null, icon('sampan'), h('span', null, h('b', null, `Perahu ${k.name} terbuka.`), ' Pasang di tab Sampan.'))),
      ...g.medals.map((m) => h('li', null, icon('bintang'), h('span', null, h('b', null, `Lencana ${m.name}.`), ` ${m.text}`))),
      ...done.map((m) => h('li', null, icon(m.paid ? 'centang' : 'jelajah'), h('span', null, m.paid ? `Misi selesai: ${m.text}` : `${m.text}: ${m.done}/${m.goal}`)))) : null);
}

/** Whoever has no name yet is on the lists with a number, and can change that. */
function naming(app: App, o: Outcome) {
  if (!o.places || saved.name) return null;
  return h('button.kedua', { type: 'button', id: 'pasang', onclick: async () => {
    if (await app.name()) app.publish(o);
  } }, `Kamu tampil sebagai ${o.name}. Pasang namamu`);
}

function standings(app: App, o: Outcome) {
  const open = (which: number) => {
    showBoard(which);
    app.go('juara');
  };
  if (!o.places) return o.why ? h('p.kecil', null, o.why) : !o.counts ? null : h('p.peringkat.tunggu', { role: 'status' }, 'Server menghitung waktumu');
  const p = o.places.find((x) => x.board !== courseBoard(o.report.course)) ?? o.places[0];
  const kind = p.board[0];
  const all = o.places.find((x) => x.board === courseBoard(o.report.course));
  return h('button.peringkat', { type: 'button', onclick: () => (kind === 'g' ? app.go('bareng') : open(kind === 'h' ? DAY : kind === 'e' ? FEST : o.report.course)) },
    h('b', null, `#${p.rank}`),
    h('span', null, `${kind === 'h' ? 'hari ini' : kind === 'e' ? 'di acara ini' : kind === 'g' ? `di ${o.plan?.group?.name ?? 'grup'}` : 'minggu ini'} dari ${p.total.toLocaleString('id')} orang${all ? `, #${all.rank} sepanjang masa` : ''}. `, p.next ? `Kejar ${p.next.name}, beda ${gap(p.next.by)} detik.` : 'Kamu yang tercepat.'),
    icon('panah'));
}
