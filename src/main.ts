import type { App, Outcome, Plan, Tab } from './app.ts';
import { $, fill, h, icon, toast } from './dom.ts';
import { sync } from './cloud.ts';
import { KAMPUNG } from './league.ts';
import { Link, flush, submit } from './net.ts';
import { Heatwave, lookOf } from './online.ts';
import { finishRace, levelOf, type Report } from './progress.ts';
import { LEAGUE, champions, forget, showBoard } from './screens/champions.ts';
import { garage, openShelf } from './screens/garage.ts';
import { openGroup } from './screens/group.ts';
import { home } from './screens/home.ts';
import { journey } from './screens/journey.ts';
import { checkCup, inviteTo, stale } from './screens/league.ts';
import { result } from './screens/result.ts';
import { invite, room, settled } from './screens/room.ts';
import { askName, bring, settings } from './screens/settings.ts';
import { drawMaps } from './shapes.ts';
import { POSTER_PICTURE, handOver, makePoster, sendLink } from './share.ts';
import { official } from './sim/boards.ts';
import type { Side } from './sim/boat.ts';
import { FEST_RACES } from './sim/events.ts';
import { COURSES } from './sim/courses.ts';
import { decodeRun, encodeRun } from './sim/ghost.ts';
import { PHRASES } from './sim/lobby.ts';
import { LEVELS, Race, STEP, type Event } from './sim/race.ts';
import { encodeLog } from './sim/replay.ts';
import { LENGTH, PARIT, PLACES, course } from './sim/river.ts';
import { Sound } from './sound.ts';
import { save, saved } from './store.ts';
import { clock } from './text.ts';
import { Hud } from './ui.ts';
import { MOODS } from './world/light.ts';
import { TEAMS, festCoat, look, type Look } from './world/sampan.ts';
import { Stage } from './world/stage.ts';

type Screen = 'menu' | 'balap' | 'hasil';

const canvas = $<HTMLCanvasElement>('sungai');
const box = $('isi');
const panel = document.querySelector<HTMLElement>('.papan')!;
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const sound = new Sound();
const hud = new Hud();
drawMaps();

let stage: Stage;
let race = new Race();
let screen: Screen = 'menu';
let plan: Plan | null = null;
/** The race in a room, while it runs. */
let heat: Heatwave | null = null;
let crew: Look[] = [];
let outcome: Outcome | null = null;
let paused = false;
let last = 0;
let rest = 0;
let resultAt = 0;
let lead = 0;
let turned = false;
let near = false;
let canal = false;
let weeds = false;
let streak = 0;
let lastPick = 0;
/** Seconds that were called out before the race in a room is closed. */
let called = 0;
/** River and weather behind the menu, once they are there. */
let backdrop = '';
let wanted = '';
let sceneTimer = 0;
let asked = false;

const link = new Link({
  room: roomNews,
  pos: (list) => heat?.hear(list),
  beat: (no, deed, time) => heat?.beat(no, deed, time),
  say: (id, k) => {
    const who = link.room?.mates.find((m) => m.id === id);
    if (!who || !PHRASES[k]) return;
    if (screen !== 'balap') return toast(`${who.name}: ${PHRASES[k]}`);
    const p = h('p', null, h('b', null, who.name), ` ${PHRASES[k]}`);
    $('dengar').append(p);
    while ($('dengar').children.length > 3) $('dengar').firstElementChild!.remove();
    setTimeout(() => p.remove(), 3800);
  },
  out: (text) => {
    settled();
    history.replaceState(null, '', '/');
    if (heat) {
      heat = null;
      app.go('bareng');
    } else if (screen === 'menu') draw();
    toast(text, 5);
  },
  note: (text) => toast(text),
  line: (up) => {
    if (!up) toast('Sinyal putus, lagi menyambung ulang', 60);
    else if (offline) toast('Tersambung lagi');
    offline = !up;
  },
});
let offline = false;
link.busy = () => !!heat;

/* ---------- Screens ---------- */

const app: App = {
  tab: 'balap',
  sound,
  link,
  rival: null,
  touch,
  last: null,
  go(tab) {
    app.tab = tab;
    document.body.dataset.tab = tab;
    show('menu');
    box.scrollTop = 0;
    nav();
    draw();
  },
  start: (p) => void start(p),
  scene,
  wear(l) {
    stage?.paint(l);
  },
  refresh: () => draw(),
  name: askName,
  publish,
  challenge,
  poster: () => void poster(),
  settings: () => settings(app, apply),
};
const TABS: Record<Tab, [string, (app: App, box: HTMLElement) => void]> = { balap: ['Balap', home], jelajah: ['Jelajah', journey], bareng: ['Bareng', room], juara: ['Juara', champions], sampan: ['Sampan', garage] };

function show(next: Screen) {
  screen = next;
  document.body.dataset.layar = next;
  if (next !== 'balap') {
    hud.hide();
    void wake(false);
  }
  fit();
}

function nav() {
  fill($('menu'), ...(Object.keys(TABS) as Tab[]).map((t) => h('button', { type: 'button', 'aria-current': app.tab === t ? 'page' : null, onclick: () => {
    if (app.tab === t) return;
    sound.tap();
    if (app.tab === 'sampan') stage.paint(lookOf(saved.look));
    app.go(t);
  } }, icon(t), TABS[t][0])));
}

/** Draws the panel again. Whoever moves around with the keyboard stays at the same button. */
function draw() {
  const all = () => [...box.querySelectorAll<HTMLElement>('button, input')];
  const at = all().indexOf(document.activeElement as HTMLElement);
  const top = box.scrollTop;
  if (screen === 'hasil' && outcome) result(app, box, outcome);
  else {
    asked = false;
    TABS[app.tab][1](app, box);
    // Some pages have no river of their own.
    if (!asked && !backdrop) scene(saved.course, saved.weather[saved.course]);
    if (stage) stage.view = app.tab === 'sampan' ? 'garasi' : 'poster';
  }
  box.scrollTop = top;
  if (at >= 0) all()[at]?.focus({ preventScroll: true });
  chip();
  fit();
}

function chip() {
  const l = levelOf(saved.xp);
  $('p-level').textContent = String(l.level);
  $('p-gelar').textContent = saved.name || l.title;
  $('p-xp').style.setProperty('--isi', String(l.into / l.of));
  $('p-jeruk').textContent = saved.wallet.toLocaleString('id');
}

/** Tells the picture how much of it the panel covers, so the sampan stays in the window. */
function fit() {
  const w = innerWidth;
  const h = innerHeight;
  const side = panel.offsetHeight >= h - 2;
  if (screen !== 'balap') {
    const root = document.documentElement.style;
    root.setProperty('--bawah', side ? 'var(--tepi)' : `${panel.offsetHeight}px`);
    root.setProperty('--kiri', side ? `${panel.offsetWidth}px` : 'var(--tepi)');
  }
  if (!stage) return;
  stage.resize(w, h);
  // While racing the sampan sits above the paddle buttons.
  if (screen === 'balap') stage.shift(0, h > w ? 0.03 : h <= 560 ? 0.12 : 0.085);
  else stage.shift(side ? panel.offsetWidth / w / 2 : 0, side ? 0 : (panel.offsetHeight / h / 2) * 0.94);
}

const frame = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)));

/** Building another river takes a moment. A veil hides it. */
async function build(index: number, work: () => void) {
  if (index === stage.shown) return work();
  $('tirai').textContent = COURSES[index].name;
  $('tirai').classList.add('ada');
  await frame();
  await new Promise((done) => setTimeout(done, 130));
  work();
  await frame();
  $('tirai').classList.remove('ada');
}

/** River and weather behind the menu. */
function scene(index: number, weather: number) {
  asked = true;
  wanted = `${index}/${weather}`;
  if (wanted === backdrop || !stage) return;
  clearTimeout(sceneTimer);
  sceneTimer = window.setTimeout(() => {
    if (screen !== 'menu' || wanted === backdrop) return;
    const now = wanted;
    void build(index, () => {
      if (screen !== 'menu' || now !== wanted) return;
      backdrop = now;
      heat = null;
      race = new Race({ course: index, weather, seed: Math.floor(Math.random() * 1000) });
      crew = [];
      stage.view = app.tab === 'sampan' ? 'garasi' : 'poster';
      stage.setRace(race);
    });
  }, backdrop ? 90 : 0);
}

/* ---------- Race ---------- */

let starting = false;
async function start(p: Plan) {
  if (starting) return;
  starting = true;
  sound.wake();
  if (link.active) {
    link.leave();
    history.replaceState(null, '', '/');
  }
  heat = null;
  plan = p;
  const setup = { ...p.setup, seed: p.setup.seed ?? Math.floor(Math.random() * 1000), assist: saved.assist };
  await build(setup.course ?? 0, () => {
    race = new Race(setup);
    const boss = p.trip?.boss;
    crew = race.boats.slice(1).map((_, i) => (boss ? look({ ...TEAMS[1], ...boss }, { head: 0, trail: 0, ...boss }) : look(TEAMS[(i + 1) % TEAMS.length])));
    stage.paint(lookOf(saved.look));
    stage.setRace(race, p.shadows ?? (p.ghost ? [{ run: p.ghost, look: p.look && lookOf(p.look, p.ghost.name) }] : []), crew, p.fest?.key ?? null);
    begin((p.shadows?.map((s) => s.run.name) ?? [p.ghost?.name ?? '']).slice(0, stage.ghostsAt.length));
    race.start();
  });
  starting = false;
}

function begin(ghosts: string[]) {
  stage.view = 'balap';
  backdrop = '';
  outcome = null;
  turned = near = canal = weeds = false;
  streak = rest = resultAt = called = 0;
  show('balap');
  hud.show(race, ghosts, crew);
  hud.share(race.duo, heat?.mate?.name);
  $('obrolan').hidden = !heat;
  $('frasa').hidden = true;
  $('dengar').replaceChildren();
  if (heat) hud.hint('Menunggu sampan yang lain');
  else if (saved.races < 3) hud.hint(HOW());
  else if (plan?.fest && (saved.fests[plan.fest.id] ?? 0) < FEST_RACES) hud.hint(`${plan.fest.name}, balapan ${(saved.fests[plan.fest.id] ?? 0) + 1} dari ${FEST_RACES}`);
  void wake(true);
  (document.activeElement as HTMLElement | null)?.blur();
}
/** Two people in one boat have to know who does what. */
const SHARE = (mate: string) => `Kamu kayuh ${race.duo < 0 ? 'kiri' : 'kanan'}, ${mate} kayuh ${race.duo < 0 ? 'kanan' : 'kiri'}. Bergantian!`;
const HOW = () => (saved.assist ? 'Tahan kiri atau kanan buat belok' : touch ? 'Ketuk kiri dan kanan bergantian, tiap kali lingkarannya penuh' : 'Tekan ← dan → bergantian, tiap kali lingkarannya penuh');

/** What the player did, for missions, medals and stars. `part` is how much of the river, for those who ran out of time. */
function report(mode: Report['mode'], part = 1): Report {
  const t = race.tally;
  const me = race.player;
  const mine = race.finish[0];
  const { course: c, weather, level } = race.setup;
  return {
    mode, course: c, weather, level, kind: me.kind,
    rank: mine ? race.finish.filter((x, i) => i > 0 && x > 0 && x < mine).length + 1 : race.boats.length,
    boats: race.boats.length, time: mine, lead,
    beat: !!plan?.ghost && Math.round(mine * 100) < plan.ghost.time,
    oranges: race.oranges, bumps: t.bumps, near: t.near, gas: t.gas, drinks: t.drinks, canal: t.canal,
    streak: t.best, clean: Math.round((me.clean / Math.max(1, me.strokes)) * 100), draft: t.draft, passed: t.passed, trip: plan?.trip?.id, fest: plan?.fest?.id, duo: !!race.duo, part,
  };
}

function finish() {
  if (heat) return finishHeat();
  const p = plan!;
  const run = race.result(saved.name);
  const key = `${run.course}/${run.level}`;
  const free = p.mode === 'bebas' || p.mode === 'lawan';
  let before = 0;
  let record = false;
  if (p.mode === 'hari' && p.day) {
    if (saved.daily.day !== p.day) saved.days++;
    before = saved.daily.day === p.day ? saved.daily.best : 0;
    record = !before || run.time < before;
    if (record && !race.setup.assist) saved.daily = { day: p.day, best: run.time };
  } else if (free) {
    before = saved.best[key] ?? 0;
    record = !before || run.time < before;
    if (record && !race.setup.assist) saved.best[key] = run.time;
  }
  const r = report(p.mode);
  const gain = finishRace(saved, r, Date.now());
  // The third race of a feast brings its coat.
  let prize = -1;
  if (p.fest && saved.fests[p.fest.id] >= FEST_RACES && !saved.coats.includes(festCoat(p.fest.key))) {
    prize = festCoat(p.fest.key);
    saved.coats = [...saved.coats, prize];
  }
  save();
  const counts = !race.setup.assist && (['hari', 'grup', 'acara'].includes(p.mode) || (free && official(race.setup)));
  outcome = { plan: p, report: r, gain, run, before, record: record && !race.setup.assist, places: null, league: null, prize, counts, name: '', why: counts || p.mode === 'jelajah' ? '' : race.setup.assist ? 'Kayuh otomatis menyala, jadi waktu ini tidak masuk papan juara.' : `Papan juara ${course.name} dihitung waktu cuacanya ${['senja', 'pagi', 'hujan', 'malam'][course.weather]}.` };
  if (counts) publish(outcome);
  show('hasil');
  box.scrollTop = 0;
  draw();
  $('hasil-judul').focus({ preventScroll: true });
  if (prize >= 0 || gain.medals.length || gain.stars || gain.to.level > gain.from.level) sound.prize();
}

/** Sends the strokes of a race; the server works out the time. */
function publish(o: Outcome) {
  const again = () => {
    if (outcome === o && screen === 'hasil') draw();
  };
  submit({ setup: race.setup, log: encodeLog(race.log), day: o.plan?.day, fest: o.plan?.fest?.id, group: o.plan?.group?.code, week: o.plan?.week }).then(
    (sent) => {
      o.places = sent.places;
      o.name = sent.name;
      // The same race sent again, with a name, brings no points a second time.
      o.league = sent.league ?? o.league;
      forget();
      stale();
      again();
    },
    (e: Error & { status?: number }) => {
      o.why = e.status === 0 ? 'Belum tersambung ke internet. Waktumu dikirim begitu tersambung.' : e.message;
      again();
    },
  );
  again();
}

/* ---------- Race in a room ---------- */

/** The room changed: somebody came or went, a race began, somebody arrived. */
function roomNews() {
  settled();
  const r = link.room!;
  if (!r.open && location.pathname !== `/${r.code}`) history.replaceState(null, '', `/${r.code}`);
  const on = r.heat && (r.stage === 'muat' || r.stage === 'balap');
  if (on && heat?.heat.no !== r.heat!.no && app.last?.no !== r.heat!.no && r.heat!.seats.some((s) => s.id === link.id || s.mate === link.id)) return void beginHeat();
  heat?.sync(r);
  if (heat && r.stage === 'hasil' && !race.finish[0]) {
    // The others did not wait any longer. What was picked up on the way still counts.
    const part = Math.min(0.99, Math.max(0, race.player.s / LENGTH));
    finishHeat(part);
    toast(part < 0.15 ? 'Waktunya habis sebelum kamu sampai.' : 'Waktunya habis. Jeruk dan XP-mu tetap masuk.', 4);
  }
  if (screen === 'menu' && app.tab === 'bareng') draw();
}

async function beginHeat() {
  const r = link.room!;
  // Marks the race as begun, so that more news about it does not begin it again.
  heat = new Heatwave(link, r);
  const mine = heat;
  mine.onMate = (here) => {
    if (heat !== mine) return;
    hud.share(race.duo, mine.mate!.name);
    hud.hint(here ? `${mine.mate!.name} balik lagi. ${SHARE(mine.mate!.name)}` : `${mine.mate!.name} putus. Sekarang kamu kayuh dua sisi.`, 4);
  };
  plan = null;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  clearTimeout(sceneTimer);
  race = mine.race;
  await build(race.setup.course, () => {
    if (heat !== mine) return;
    crew = mine.looks.slice(1);
    // In a shared boat both people see the same one.
    stage.paint(mine.mate ? mine.looks[0] : lookOf(saved.look));
    stage.setRace(race, [], crew);
    begin([]);
    if (link.room) mine.sync(link.room);
    link.send({ t: 'ready', no: mine.heat.no });
  });
}

function finishHeat(part = 1) {
  const r = report('bareng', part);
  app.last = { no: heat!.heat.no, gain: finishRace(saved, r, Date.now()) };
  save();
  stale();
  heat = null;
  app.go('bareng');
  if (app.last.gain.medals.length || app.last.gain.to.level > app.last.gain.from.level) sound.prize();
}

fill($('frasa'), ...PHRASES.map((text, k) => h('button', { type: 'button', onclick: () => {
  link.send({ t: 'say', k });
  $('frasa').hidden = true;
  $('obrol-tombol').setAttribute('aria-expanded', 'false');
} }, text)));
$('obrol-tombol').addEventListener('click', () => {
  $('frasa').hidden = !$('frasa').hidden;
  $('obrol-tombol').setAttribute('aria-expanded', String(!$('frasa').hidden));
});

/* ---------- Race events ---------- */

/** Things that are explained once and then never again. */
function once(key: string): boolean {
  if (saved.taught.includes(key)) return false;
  save({ taught: [...saved.taught, key] });
  return true;
}
const buzz = (ms: number | number[]) => {
  if (saved.buzz && touch) navigator.vibrate?.(ms);
};
const SHOUTS = ['Kayoh teros!', 'Laju, laju!', 'Gas teros!'];

function handle(events: Event[]) {
  stage.handle(events);
  for (const e of events) {
    if (e.type === 'kayuh' && e.boat === 0) {
      sound.stroke(e.side, e.timing, race.player.rhythm, race.player.gas > 0);
      if (!race.setup.assist) hud.stroke(e.side, e.timing);
      if (race.player.strokes === 7) hud.hint('');
      if (race.player.rhythm > 0.98 && once('irama')) hud.hint('Irama penuh! Sampanmu melaju paling kencang.', 2.6);
    } else if (e.type === 'meriam') {
      if (heat && e.shot === 1) hud.hint(heat.mate && race.duo ? SHARE(heat.mate.name) : saved.races < 3 ? HOW() : '');
      hud.count(String(4 - e.shot));
      sound.count(false);
    } else if (e.type === 'mulai') {
      hud.count('Kayuh!');
      sound.count(true);
      buzz(40);
    } else if (e.type === 'benturan' && e.boat === 0) {
      sound.bump(e.force, false);
      buzz(Math.min(90, 24 + e.force * 9));
    } else if (e.type === 'eceng') {
      sound.bump(1, true);
      if (!weeds) hud.hint('Eceng gondok bikin sampan berat. Cari air yang bersih.', 2.6);
      weeds = true;
    } else if (e.type === 'tempat') hud.place(PLACES[e.index].name);
    else if (e.type === 'jeruk') {
      const now = performance.now();
      streak = now - lastPick < 1500 ? streak + 1 : 0;
      lastPick = now;
      sound.pick(streak);
      hud.picked();
    } else if (e.type === 'buaya') {
      sound.drink();
      hud.cheer('Es lidah buaya!');
    } else if (e.type === 'gas' && e.boat === 0) {
      once('gas');
      sound.gas();
      buzz(30);
      hud.cheer(SHOUTS[Math.floor(Math.random() * SHOUTS.length)]);
      hud.hint('');
    } else if (e.type === 'bebas') {
      sound.rescue();
      buzz(30);
      hud.cheer('Ke tengah!');
    } else if (e.type === 'nyaris') {
      sound.whoosh();
      hud.cheer('Nyaris!');
    } else if (e.type === 'parit') {
      sound.drink();
      hud.cheer('Lewat parit!');
    } else if (e.type === 'posisi') {
      hud.moved(e.to < e.from);
      if (e.to < e.from && race.time > 6 && e.boat) hud.cheer(`Lewat ${crew[e.boat - 1]?.name ?? 'lawan'}!`);
    } else if (e.type === 'finish' && e.boat === 0) {
      const mine = race.finish[0];
      lead = Math.min(99, ...race.boats.slice(1).map((b, i) => (race.finish[i + 1] ? race.finish[i + 1] - mine : (LENGTH - b.s) / Math.max(4, b.u))));
      sound.finish(e.rank === 1);
      buzz(e.rank === 1 ? [60, 60, 60, 60, 160] : 80);
      race.letGo();
      fingers.clear();
      hud.hide();
      resultAt = performance.now() + 3400;
    }
  }
  const me = race.player;
  if (race.phase !== 'jalan' || screen !== 'balap') return;
  if (!near && LENGTH - me.s < 125) {
    near = true;
    hud.cheer('Sikit agik!');
  }
  // Teach things when they are first needed.
  if (me.energy >= 0.34 && me.s > 90 && once('gas')) hud.hint(touch ? 'Tenaga siap. Ketuk Gas, atau usap ke atas' : 'Tenaga siap. Tekan Spasi buat ngegas', 4.5);
  else if (me.draft > 0.65 && me.s > 230 && once('tempel')) hud.hint('Di belakang lawan, sampanmu lebih enteng', 3.2);
  else if (!canal && me.s > PARIT.from - 82) {
    canal = true;
    if (saved.races < 8) hud.hint('Parit di kiri: sempit, tapi banyak jeruk', 3.6);
  }
  if (me.hold && me.held > 0.4) turned = true;
  if (!turned && me.s > 185) {
    turned = true;
    if (race.duo) {
      if (saved.duos < 3) hud.hint(`Tahan buat belok ke ${race.duo < 0 ? 'kiri' : 'kanan'}. Belok ke ${race.duo < 0 ? 'kanan' : 'kiri'} bagian ${heat?.mate?.name}.`, 4);
    } else if (saved.races < 4) hud.hint(touch ? 'Tahan satu sisi buat belok ke arah itu' : 'Tahan ← atau → buat belok ke arah itu', 4);
  }
}

/** The first one has arrived: says how much time is left for the others. */
function hurry() {
  const { closeAt } = heat!.heat;
  if (!closeAt || race.finish[0]) return;
  const left = Math.ceil((closeAt - link.now()) / 1000);
  if (!called) {
    called = 99;
    if (left > 20) hud.hint(`Yang pertama sudah sampai. Sisa ${left} detik, kayuh terus!`, 4);
  }
  if (left > 5 || left < 1 || left >= called) return;
  called = left;
  hud.count(String(left));
  sound.count(false);
}

/** How many people stand along the bank here, 0 to 1. */
function people(s: number): number {
  const close = (a: number, b: number) => Math.max(0, 1 - Math.max(a - s, s - b, 0) / 45);
  return Math.max(close(-20, 100), close(LENGTH - 60, LENGTH + 40), ...PLACES.map((p) => close(p.at, p.at + 40) * 0.55));
}

/* ---------- Loop ---------- */

let frames: number[] = [];

/** Lowers the picture quality step by step when the device cannot keep up. */
function watchSpeed(ms: number) {
  if (saved.quality !== 'otomatis' || ms > 250 || frames.push(ms) < 75) return;
  // A few long frames are the browser preparing something, not a slow device.
  const steady = frames.sort((a, b) => a - b).slice(0, 69);
  frames = [];
  if (steady.reduce((a, b) => a + b) / steady.length > 21.5) stage.faster();
}

function loop(now: number) {
  requestAnimationFrame(loop);
  const ms = now - last;
  last = now;
  if ((paused && !heat) || document.hidden) return;
  const dt = Math.min(0.1, ms / 1000);
  let mix: number;
  if (heat) mix = heat.advance(() => stage.keep());
  else {
    rest += dt;
    while (rest >= STEP) {
      stage.keep();
      race.step();
      rest -= STEP;
    }
    mix = rest / STEP;
  }
  const events = race.take();
  heat?.report(events);
  heat?.remind();
  if (heat && screen === 'balap') hurry();
  if (events.length || race.phase === 'jalan') handle(events);
  stage.frame(dt, mix);
  if (screen === 'balap' && !resultAt) hud.update(race, stage.ghostsAt);
  const mood = MOODS[race.setup.weather];
  sound.around(race.player.u, screen === 'menu' ? 0 : people(race.player.s), mood.rain, mood.night);
  if (resultAt && now > resultAt) {
    resultAt = 0;
    finish();
  }
  watchSpeed(ms);
}

/** A race in a room goes on for the others; there the box only offers to leave. */
function pause(on: boolean) {
  if (on === paused || (on && (screen !== 'balap' || race.phase === 'selesai'))) return;
  paused = on;
  race.letGo();
  fingers.clear();
  if (!heat) sound.sleep(on);
  $('jeda-judul').textContent = heat ? 'Balapan tetap jalan' : 'Balapan dijeda';
  $('ulang').hidden = !!heat;
  const dialog = $<HTMLDialogElement>('jeda');
  if (on) dialog.showModal();
  else dialog.close();
}

/** Keeps the screen of a phone on during a race. */
let lock: WakeLockSentinel | null = null;
async function wake(on: boolean) {
  try {
    if (on) lock ??= (await navigator.wakeLock?.request('screen')) ?? null;
    else {
      await lock?.release();
      lock = null;
    }
  } catch {
    lock = null;
  }
}

/* ---------- Controls ---------- */

const BURST = new Set(['Space', 'ArrowUp', 'KeyW']);
const KEYS: Record<string, Side> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement && !['radio', 'checkbox'].includes(e.target.type)) return;
  if (e.code === 'KeyM' && !e.repeat) {
    save({ sound: !saved.sound });
    sound.toggle(saved.sound);
    toast(saved.sound ? 'Suara menyala' : 'Suara mati', 1.5);
  }
  if (e.code === 'KeyR' && !e.repeat && !heat && plan && (screen === 'balap' || screen === 'hasil')) {
    pause(false);
    return void start(plan);
  }
  if (screen !== 'balap') return;
  const side = KEYS[e.code];
  if (side) {
    e.preventDefault();
    if (!e.repeat && !paused) race.press(side);
  } else if (BURST.has(e.code)) {
    e.preventDefault();
    if (!e.repeat && !paused) race.gas();
  } else if (e.code === 'KeyT') {
    if (!e.repeat && !paused) free();
  } else if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat && !paused) {
    e.preventDefault();
    pause(true);
  }
});
addEventListener('keyup', (e) => {
  const side = KEYS[e.code];
  if (side) race.release(side);
});
addEventListener('blur', () => race.letGo());

/** Every finger keeps the side on which it came down, and where it was a moment ago. */
const fingers = new Map<number, { side: Side; y: number; at: number; swept: boolean }>();
const holds = (side: Side) => [...fingers.values()].some((f) => f.side === side);
/** Finger that turns the boat in the garage. */
let spin: { id: number; x: number } | null = null;

canvas.addEventListener('pointerdown', (e) => {
  if (screen === 'menu' && app.tab === 'sampan') {
    spin = { id: e.pointerId, x: e.clientX };
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (screen !== 'balap' || paused) return;
  e.preventDefault();
  // In a shared boat the whole picture is the own side.
  const side: Side = race.duo || (e.clientX < innerWidth / 2 ? -1 : 1);
  // A second finger on the same side is a new stroke.
  if (holds(side)) race.release(side);
  fingers.set(e.pointerId, { side, y: e.clientY, at: e.timeStamp, swept: false });
  race.press(side);
});
addEventListener('pointermove', (e) => {
  if (spin?.id === e.pointerId) {
    stage.turn -= (e.clientX - spin.x) * 0.009;
    spin.x = e.clientX;
    return;
  }
  const f = fingers.get(e.pointerId);
  if (!f || f.swept) return;
  if (e.timeStamp - f.at > 260) {
    f.at = e.timeStamp;
    f.y = e.clientY;
  } else if (f.y - e.clientY > 52) {
    // A quick sweep upwards is a burst.
    f.swept = true;
    race.gas();
  }
});
/** Back to the middle of the river, for a boat that hangs somewhere. */
function free() {
  if (race.phase !== 'jalan' || race.free()) return;
  hud.hint(race.player.u < 3 ? 'Tunggu sebentar, baru bisa lagi' : 'Ini buat sampan yang nyangkut atau hampir berhenti', 2.6);
}
$('bebas').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (screen === 'balap' && !paused) free();
});
$('gas').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (screen === 'balap' && !paused) race.gas();
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  addEventListener(type, (e) => {
    if (spin?.id === e.pointerId) spin = null;
    const f = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (f && !holds(f.side)) race.release(f.side);
  });
}
document.addEventListener('contextmenu', (e) => {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
});
document.addEventListener('pointerdown', () => sound.wake(), { once: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'balap' && !resultAt && !heat) pause(true);
    else sound.sleep(true);
  } else {
    if (!paused || heat) sound.sleep(false);
    if (screen === 'balap') void wake(true);
  }
});

/* ---------- Buttons ---------- */

$('jeda-tombol').addEventListener('click', () => pause(true));
$('lanjut').addEventListener('click', () => pause(false));
$('jeda').addEventListener('cancel', (e) => {
  e.preventDefault();
  pause(false);
});
$('tengah').addEventListener('click', () => {
  pause(false);
  free();
});
$('ulang').addEventListener('click', () => {
  pause(false);
  if (plan) void start(plan);
});
$('keluar').addEventListener('click', () => {
  pause(false);
  if (heat) {
    heat = null;
    link.leave();
    history.replaceState(null, '', '/');
    app.go('bareng');
  } else app.go(plan?.mode === 'jelajah' ? 'jelajah' : plan?.group ? 'bareng' : 'balap');
});
$('profil').addEventListener('click', () => {
  sound.tap();
  openShelf('lencana');
  app.go('sampan');
});
$('dompet').addEventListener('click', () => {
  sound.tap();
  openShelf('corak');
  app.go('sampan');
});
$('atur-tombol').addEventListener('click', () => {
  sound.tap();
  app.settings();
});
$('atur').addEventListener('close', () => draw());

function apply(what?: 'sound' | 'music' | 'quality') {
  if (what !== 'quality') {
    sound.toggle(saved.sound);
    sound.music = saved.music;
  }
  if (what !== 'sound' && what !== 'music') stage?.setQuality(saved.quality === 'ringan' ? 4 : saved.quality === 'bagus' ? 0 : undefined);
}

async function poster() {
  if (!outcome) return;
  const picture = stage.snapshot(POSTER_PICTURE.width, POSTER_PICTURE.height);
  const blob = await makePoster(picture, { title: $('hasil-judul').textContent!, time: outcome.run.time, note: `Sampai ${course.goal} lewat ${course.name}, Pontianak` });
  if (blob) await handOver(blob, 'kayuh-kapuas.jpg', touch);
}

async function challenge(run: Outcome['run']) {
  if (!(await askName())) return;
  await sendLink(touch, `${saved.name} sampai ${COURSES[run.course].goal} dalam ${clock(run.time)}. Berani lawan?`, `${location.origin}/#t=${encodeRun({ ...run, name: saved.name })}`);
}

/** Links bring people to a challenge (#t=...), a room (/ABCD), a group (/g/ABCDE), a kampung (#k=...) or their own progress (#p=...). Returns what went wrong. */
function readAddress(): string {
  const own = /^#p=([a-z-]{12,16})$/i.exec(location.hash)?.[1];
  if (own) {
    // The code should not stay in the address, where somebody could copy it by accident.
    history.replaceState(null, '', '/');
    void bring(app, own).then((ok) => {
      if (!ok) return;
      stage?.paint(lookOf(saved.look));
      if (screen !== 'balap') app.go(app.tab);
    });
    return '';
  }
  const kampung = /^#k=(\d)$/.exec(location.hash)?.[1];
  if (kampung && KAMPUNG[+kampung]) {
    history.replaceState(null, '', '/');
    inviteTo(+kampung);
    showBoard(LEAGUE);
    app.tab = 'juara';
    return '';
  }
  const team = /^\/g\/([a-z]{5})\/?$/i.exec(location.pathname)?.[1];
  if (team) {
    openGroup(team.toUpperCase());
    app.tab = 'bareng';
  }
  const code = /^#t=([\w-]+)$/.exec(location.hash)?.[1];
  app.rival = code ? decodeRun(code) : null;
  if (code && !app.rival) return 'Tautan tantangannya terpotong. Minta temanmu kirim ulang.';
  const where = /^\/([a-z]{4})$/i.exec(location.pathname)?.[1];
  if (where && !link.room) {
    invite(where.toUpperCase());
    app.tab = 'bareng';
  }
  return '';
}
addEventListener('hashchange', () => {
  const wrong = readAddress();
  if (screen !== 'balap') app.go(app.rival ? 'balap' : app.tab);
  if (wrong) toast(wrong, 5);
});

/* ---------- Begin ---------- */

function fail(text: string) {
  document.body.append(h('p.gagal', { role: 'alert' }, text));
}

$('ajak').textContent = touch ? 'Gas' : 'Spasi: gas';
$('bebas-kata').textContent = touch ? 'Ke tengah' : 'T: ke tengah';
apply();
const wrong = readAddress();
document.body.dataset.tab = app.tab;
nav();
draw();
$('tirai').classList.add('ada');
void document.fonts.ready.then(fit);
new ResizeObserver(fit).observe(panel);
addEventListener('resize', fit);
addEventListener('online', () => {
  void flush();
  void sync();
});

// Let the panel appear before the river is built.
requestAnimationFrame(() =>
  setTimeout(() => {
    try {
      stage = new Stage(canvas, touch || innerWidth < 760, saved.course, saved.weather[saved.course]);
    } catch (error) {
      console.error(error);
      $('tirai').textContent = '';
      fail('Browser ini belum bisa menampilkan gambar 3D. Coba versi terbaru Chrome, Edge, Firefox, atau Safari.');
      return;
    }
    stage.calm = calm.matches;
    calm.addEventListener('change', () => (stage.calm = calm.matches));
    stage.onBlast = (far) => sound.cannon(far);
    stage.onBurst = (small) => sound.pop(small);
    stage.onThunder = () => sound.thunder();
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      pause(true);
      fail('Gambar 3D terputus. Muat ulang halaman buat main lagi.');
    });
    if (saved.quality !== 'otomatis') apply('quality');
    stage.paint(lookOf(saved.look));
    app.go(app.tab);
    $('tirai').classList.remove('ada');
    document.body.classList.add('siap');
    if (wrong) toast(wrong, 5);
    requestAnimationFrame((now) => {
      last = now;
      loop(now);
    });
    void sync().then(() => {
      if (screen !== 'menu') return;
      if (app.tab !== 'sampan') stage.paint(lookOf(saved.look));
      draw();
    });
    setTimeout(() => {
      void flush();
      void checkCup().then(chip);
    }, 2500);
    if (import.meta.env.PROD) void navigator.serviceWorker?.register('/sw.js').catch(() => {});
    if (import.meta.env.DEV) Object.assign(window, { dev: { stage, sound, app, link, saved, save, LEVELS, start, get race() { return race; }, get heat() { return heat; }, get outcome() { return outcome; } } });
  }, 30),
);
