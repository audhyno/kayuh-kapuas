import type { App, Outcome } from '../app.ts';
import { fill, h, icon, toast } from '../dom.ts';
import { courseBoard } from '../sim/boards.ts';
import { KINDS } from '../sim/boat.ts';
import { BOAT_LEVEL, type Gain } from '../progress.ts';
import { saved } from '../store.ts';
import { clock, gap } from '../text.ts';
import { goals, nextTrip, show, stars, tripPlan } from './journey.ts';
import { showBoard } from './champions.ts';

export function result(app: App, box: HTMLElement, o: Outcome) {
  const { plan, report: r, gain: g, run } = o;
  const trip = plan?.trip;
  const alone = r.boats < 2;
  const notes: string[] = [];
  if (plan?.ghost) notes.push(run.time < plan.ghost.time ? `Kamu ${gap(plan.ghost.time - run.time)} detik lebih cepat dari ${plan.ghost.name}.` : `${plan.ghost.name} masih unggul ${gap(run.time - plan.ghost.time)} detik.`);
  if (o.record && o.before) notes.push(`Rekor baru, ${gap(o.before - run.time)} detik lebih cepat.`);
  else if (o.before) notes.push(`Rekormu ${clock(o.before)}.`);
  notes.push(`${r.clean}% kayuhanmu pas.`);
  const next = trip ? nextTrip(trip) : null;

  fill(box,
    h('div.juduk', null, h('h2', { id: 'hasil-judul', tabindex: '-1' }, alone ? 'Sampai!' : r.rank === 1 ? 'Juara 1' : `Posisi ${r.rank}`), h('p.catatan', { id: 'hasil-waktu' }, clock(run.time))),
    trip ? h('div.trip', null, h('p', null, h('b', null, trip.title), stars(saved.stars[trip.id] ?? 0)), goals(trip, g.goals)) : null,
    h('p.kabar', null, notes.join(' ')),
    standings(app, o),
    next && g.stars && saved.stars[trip!.id] ? h('button.utama', { type: 'button', id: 'lagi', onclick: () => {
      show(next);
      app.start(tripPlan(next));
    } }, `Lanjut: ${next.title}`) : h('button.utama', { type: 'button', id: 'lagi', onclick: () => plan && app.start(plan) }, 'Balapan lagi'),
    gains(g),
    h('div.aksi', null,
      next && g.stars ? h('button.kedua', { type: 'button', onclick: () => plan && app.start(plan) }, 'Ulangi') : null,
      h('button.kedua', { type: 'button', id: 'ganti', onclick: () => app.go(trip ? 'jelajah' : 'balap') }, trip ? 'Peta Jelajah' : 'Ganti rute'),
      h('button.kedua', { type: 'button', id: 'poster', onclick: app.poster }, 'Simpan poster'),
      trip || r.mode === 'hari' ? null : h('button.kedua', { type: 'button', id: 'tantang', onclick: async () => {
        const text = await app.challenge(run);
        if (text) toast(text);
      } }, 'Tantang teman')));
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

function standings(app: App, o: Outcome) {
  const open = (which: number) => {
    showBoard(which);
    app.go('juara');
  };
  if (o.asks) return h('button.kedua', { type: 'button', id: 'pasang', onclick: async () => {
    if (await app.name()) app.publish(o);
  } }, 'Pasang waktumu di papan juara');
  if (!o.places) return o.why ? h('p.kecil', null, o.why) : !o.counts ? null : h('p.peringkat.tunggu', { role: 'status' }, 'Server menghitung waktumu');
  const p = o.places.find((x) => x.board !== courseBoard(o.report.course)) ?? o.places[0];
  const all = o.places.find((x) => x.board === courseBoard(o.report.course));
  const day = p.board.startsWith('h:');
  return h('button.peringkat', { type: 'button', onclick: () => open(day ? -1 : o.report.course) },
    h('b', null, `#${p.rank}`),
    h('span', null, `${day ? 'hari ini' : 'minggu ini'} dari ${p.total.toLocaleString('id')} orang${all ? `, #${all.rank} sepanjang masa` : ''}. `, p.next ? `Kejar ${p.next.name}, beda ${gap(p.next.by)} detik.` : 'Kamu yang tercepat.'),
    icon('panah'));
}
