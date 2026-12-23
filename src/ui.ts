import { WINDOW, TEMPO, type Boat, type Side, type Timing } from './sim/boat.ts';
import type { Race } from './sim/race.ts';
import { LENGTH, PLACES, course, latitude } from './sim/river.ts';
import { $, replay } from './dom.ts';
import { clock, latitudeText } from './text.ts';
import type { Look } from './world/sampan.ts';

const GILLS = 5;
const WORDS: Record<Timing, string> = { awal: 'Terlalu cepat', pas: 'Pas', telat: '' };

/** Everything drawn over the picture while racing. Touches the page only when a value changed. */
export class Hud {
  private readonly root = document.querySelector<HTMLElement>('.hud')!;
  private readonly sides = { [-1]: $('kiri'), 1: $('kanan') } as Record<Side, HTMLElement>;
  private readonly gills: SVGElement[] = [];
  private marks: HTMLElement[] = [];
  private readonly seen = new Map<string, string | number>();
  private placeTimer = 0;
  private hintTimer = 0;
  /** Where the boat last made headway, and until when the way out is offered. */
  private headway = { s: 0, time: 0 };
  private offer = 0;
  private readonly pips = [...$('tenaga').children] as HTMLElement[];

  constructor() {
    const meter = $('irama');
    for (let i = -GILLS; i <= GILLS; i++) {
      if (!i) continue;
      meter.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 14 38" aria-hidden="true"><path ${i < 0 ? 'transform="matrix(-1 0 0 1 14 0)"' : ''} d="M0 0Q14 19 0 38H4.500Q18 19 4.500 0Z"/></svg>`.replaceAll('4.500', '4.5'));
      this.gills.push(meter.lastElementChild as SVGElement);
    }
  }

  private changed(key: string, value: string | number): boolean {
    if (this.seen.get(key) === value) return false;
    this.seen.set(key, value);
    return true;
  }

  /** `crew`: looks of the other boats. */
  show(race: Race, ghosts: string[], crew: Look[]) {
    this.root.hidden = false;
    this.seen.clear();
    const rail = $('mistar');
    rail.replaceChildren(...[...PLACES.map((p) => p.at / LENGTH), 1].map((x) => {
      const tick = document.createElement('i');
      tick.style.left = `${x * 100}%`;
      return tick;
    }));
    $('dari').textContent = `dari ${race.boats.length}`;
    $('dari').hidden = $('posisi').hidden = race.boats.length < 2;
    this.marks = race.boats.map((_, i) => {
      const m = document.createElement('b');
      // Dark hulls would vanish on the dark rail, so those show their trim.
      if (i) m.style.setProperty('--warna', dark(crew[i - 1].hull) ? crew[i - 1].trim : crew[i - 1].hull);
      else m.className = 'kamu';
      if (i) m.title = crew[i - 1].name;
      return m;
    });
    for (const name of ghosts) {
      const m = document.createElement('b');
      m.className = 'bayangan';
      m.title = name;
      this.marks.push(m);
    }
    rail.append(...this.marks);
    $('tempat').classList.remove('ada');
    $('hitung').textContent = '';
    $('seru').textContent = '';
    this.hint('');
    this.headway = { s: 0, time: 6 };
    this.offer = 0;
  }

  /** Two people in the boat: whose side is which. Without names both sides are the player's. */
  share(side: Side | 0, mate = '') {
    this.root.classList.toggle('berdua', !!side);
    for (const s of [-1, 1] as const) {
      this.sides[s].classList.toggle('bukan', !!side && s !== side);
      this.sides[s].dataset.siapa = side ? (s === side ? 'kamu' : mate) : '';
    }
  }

  hide() {
    this.root.hidden = true;
  }

  update(race: Race, ghostsAt: number[]) {
    const me = race.player;
    // On the way to the equator the latitude counts down to zero; elsewhere the metres do.
    const [text, half] = course.id === 'kapuas' ? latitudeText(Math.min(latitude(me.s), 0)) : [`${Math.max(0, Math.ceil((LENGTH - me.s) / 5) * 5)} m`, `lagi ke ${course.goal}`];
    if (this.changed('lintang', text)) $('lintang').textContent = text;
    if (this.changed('belahan', half)) $('belahan').textContent = half;
    const time = clock(Math.floor(Math.max(0, race.time) * 100), 1);
    if (this.changed('waktu', time)) $('waktu').textContent = time;
    if (this.changed('posisi', race.rank)) $('posisi').textContent = String(race.rank);
    const width = this.changed('lebar', innerWidth) ? $('mistar').clientWidth : Number(this.seen.get('mistar'));
    this.seen.set('mistar', width);
    this.marks.forEach((m, i) => {
      const s = i < race.boats.length ? race.boats[i].s : (ghostsAt[i - race.boats.length] ?? 0);
      const x = Math.round((Math.min(1, Math.max(0, s / LENGTH)) * width) * 2) / 2;
      if (this.changed(`b${i}`, x)) m.style.transform = `translateX(${x}px)`;
    });
    this.paddles(me, race.phase === 'jalan');
    this.energy(me);
    this.wedged(race);
    if (this.changed('jeruk', race.oranges)) $('jeruk').textContent = String(race.oranges);
    const lit = Math.round(me.rhythm * GILLS);
    if (this.changed('irama', lit)) {
      this.gills.forEach((g, i) => g.classList.toggle('nyala', (i < GILLS ? GILLS - i : i - GILLS + 1) <= lit));
      const meter = $('irama');
      meter.classList.toggle('penuh', lit === GILLS);
      meter.setAttribute('aria-valuenow', String(lit * 20));
    }
  }

  /** Offers a way back to the middle as soon as the boat hangs somewhere. */
  private wedged(race: Race) {
    const me = race.player;
    const { time } = race;
    if ((me.s > this.headway.s + 3 && !race.astray) || me.s < this.headway.s - 12) this.headway = { s: me.s, time: Math.max(6, time) };
    if (race.rescue && (me.stuck > 0.7 || me.trap > 1 || time - this.headway.time > 2)) this.offer = time + 1.4;
    const on = race.rescue && time < this.offer;
    if (this.changed('bebas', on ? 1 : 0)) $('bebas').classList.toggle('ada', on);
  }

  private energy(me: Boat) {
    this.pips.forEach((p, i) => {
      const full = Math.round(Math.min(1, Math.max(0, me.energy * 3 - i)) * 20) / 20;
      if (this.changed(`tenaga${i}`, full)) p.style.setProperty('--isi', String(full));
    });
    const state = me.gas > 0 ? 2 : me.energy >= 0.333 ? 1 : 0;
    if (this.changed('gas', state)) {
      $('gas').classList.toggle('siap', state === 1);
      $('gas').classList.toggle('melaju', state === 2);
      $('tenaga').setAttribute('aria-valuenow', String(Math.round(me.energy * 100)));
    }
  }

  /** An orange came on board. */
  picked() {
    replay(document.querySelector<HTMLElement>('.jeruk')!, 'baru');
  }

  /** A shout in the middle of the picture. */
  cheer(text: string) {
    const el = $('seru');
    el.textContent = text;
    replay(el, 'baru');
  }

  private paddles(me: Boat, live: boolean) {
    for (const side of [-1, 1] as const) {
      const next = !live || (me.hold ? me.hold !== side : me.last !== side || me.strokes === 0);
      const fill = live && next ? Math.min(1, me.since / TEMPO) : 0;
      const now = live && next && me.since >= WINDOW.from;
      const el = this.sides[side];
      const step = Math.round(fill * 40) / 40;
      if (this.changed(`isi${side}`, step)) el.style.setProperty('--isi', String(step));
      if (this.changed(`kini${side}`, now ? 1 : 0)) el.classList.toggle('kini', now);
      const down = me.hold === side;
      if (this.changed(`tekan${side}`, down ? 1 : 0)) el.classList.toggle('tekan', down);
    }
  }

  stroke(side: Side, timing: Timing) {
    const word = WORDS[timing];
    if (!word) return;
    const el = this.sides[side].querySelector('span')!;
    el.textContent = word;
    el.className = timing;
    replay(el, 'baru');
  }

  count(text: string) {
    const el = $('hitung');
    el.textContent = text;
    replay(el, 'baru');
  }

  place(name: string) {
    const el = $('tempat');
    el.textContent = name;
    el.classList.add('ada');
    clearTimeout(this.placeTimer);
    this.placeTimer = window.setTimeout(() => el.classList.remove('ada'), 3600);
  }

  moved(up: boolean) {
    if (up) replay(document.querySelector<HTMLElement>('.posisi')!, 'naik');
  }

  hint(text: string, seconds = 0) {
    const el = $('petunjuk');
    clearTimeout(this.hintTimer);
    if (text) el.textContent = text;
    el.classList.toggle('ada', !!text);
    if (text && seconds) this.hintTimer = window.setTimeout(() => el.classList.remove('ada'), seconds * 1000);
  }
}

const dark = (color: string) => {
  const n = parseInt(color.slice(1), 16);
  return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 < 88;
};
