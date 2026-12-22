import type { Side } from './sim/boat.ts';
import { cleanName, decodeRun, encodeRun, type Run } from './sim/ghost.ts';
import { LEVELS, Race, STEP, type Event } from './sim/race.ts';
import { LENGTH, PARIT, PLACES } from './sim/river.ts';
import { Sound } from './sound.ts';
import { POSTER_PICTURE, download, makePoster } from './share.ts';
import { save, saved } from './store.ts';
import { clock, gap } from './text.ts';
import { $, Hud } from './ui.ts';
import { LIVERIES, TEAMS } from './world/sampan.ts';
import { Stage } from './world/stage.ts';

type Screen = 'judul' | 'balap' | 'hasil';

const canvas = $<HTMLCanvasElement>('sungai');
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const sound = new Sound();
const hud = new Hud();

let stage: Stage;
let race = new Race(saved.level);
let screen: Screen = 'judul';
let rival: Run | null = null;
let result: Run | null = null;
let paused = false;
let last = 0;
let rest = 0;
let resultAt = 0;
let turned = false;
let sang = false;
let near = false;
let canal = false;
/** Things that are explained once per visit. */
const taught = { gas: false, draft: false };
let streak = 0;
let lastPick = 0;

/* ---------- Screens ---------- */

function go(next: Screen) {
  screen = next;
  document.body.dataset.layar = next;
  $('mulai').hidden = next !== 'judul';
  $('hasil').hidden = next !== 'hasil';
  if (next !== 'balap') hud.hide();
  fit();
}

/** Tells the picture how much of it the poster text covers, so the sampan stays in the window. */
function fit() {
  const w = innerWidth;
  const h = innerHeight;
  const side = w > h && h <= 560;
  const panel = document.querySelector<HTMLElement>('.papan')!;
  const root = document.documentElement.style;
  if (screen !== 'balap') {
    root.setProperty('--bawah', side ? 'var(--tepi)' : `${panel.offsetHeight}px`);
    root.setProperty('--kiri', side ? `${panel.offsetWidth}px` : 'var(--tepi)');
  }
  if (!stage) return;
  stage.resize(w, h);
  // While racing the sampan sits above the paddle buttons.
  if (screen === 'balap') stage.shift(0, h > w ? 0.03 : h <= 560 ? 0.12 : 0.085);
  else stage.shift(side ? panel.offsetWidth / w / 2 : 0, side ? 0 : (panel.offsetHeight / h / 2) * 0.94);
}

function title() {
  race = new Race(rival?.level ?? saved.level, Math.floor(Math.random() * 1000));
  stage.view = 'poster';
  stage.setRace(race, null);
  liveries();
  const button = $<HTMLButtonElement>('tombol-mulai');
  const text = $('ajakan');
  $('tingkat').hidden = !!rival;
  $('tanpa').hidden = !rival;
  if (rival) {
    text.replaceChildren(strong(rival.name), ` menantangmu. Waktunya ${clock(rival.time)} lawan ${LEVELS[rival.level].name}. Sampannya ikut balapan sebagai bayangan.`);
    button.textContent = `Lawan ${rival.name}`;
  } else {
    const best = saved.best[saved.level];
    text.textContent = best ? `Rekormu di ${LEVELS[saved.level].name}: ${clock(best)}. Garis khatulistiwa menunggu lagi.` : INTRO;
    button.textContent = 'Mulai balapan';
  }
  go('judul');
}
const INTRO = $('ajakan').textContent!;

const SHAPE = '<svg viewBox="0 0 60 30" aria-hidden="true"><path d="M3 4Q12 16 30 16T57 4Q53 27 38 27H22Q7 27 3 4Z" fill="HULL"/><path d="M3 4Q12 16 30 16T57 4Q55 14 50 18Q40 22 30 22T10 18Q5 14 3 4Z" fill="TRIM"/></svg>';

/** Fills the picker with every coat of paint and the price of those that are still locked. */
function liveries() {
  if (!LIVERIES[saved.livery] || LIVERIES[saved.livery].price > saved.oranges) saved.livery = 0;
  const box = $('corak');
  box.querySelectorAll('label').forEach((l) => l.remove());
  LIVERIES.forEach((l, i) => {
    const locked = l.price > saved.oranges;
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'corak', value: String(i), checked: i === saved.livery, disabled: locked });
    input.setAttribute('aria-label', locked ? `${l.name}, terbuka dengan ${l.price} jeruk` : l.name);
    const face = document.createElement('span');
    face.innerHTML = SHAPE.replace('HULL', l.hull).replace('TRIM', l.trim);
    if (locked) face.append(String(l.price));
    label.title = l.name;
    label.append(input, face);
    box.append(label);
  });
  wear();
}

function wear() {
  stage.paint(saved.livery);
  const next = LIVERIES.find((l) => l.price > saved.oranges);
  $('simpanan').textContent = `Corak ${LIVERIES[saved.livery].name}. ${next ? `Jerukmu ${saved.oranges}, corak ${next.name} terbuka di ${next.price}\u00a0jeruk.` : `Semua corak sudah terbuka, jerukmu ${saved.oranges}.`}`;
}

const strong = (text: string) => {
  const el = document.createElement('strong');
  el.textContent = text;
  return el;
};

function start() {
  sound.wake();
  race = new Race(rival?.level ?? saved.level, Math.floor(Math.random() * 1000));
  stage.setRace(race, rival);
  stage.view = 'balap';
  result = null;
  turned = false;
  sang = false;
  near = false;
  canal = false;
  streak = 0;
  rest = 0;
  resultAt = 0;
  go('balap');
  hud.show(race, !!rival);
  hud.hint(touch ? 'Ketuk kiri dan kanan bergantian, tiap kali lingkarannya penuh' : 'Tekan ← dan → bergantian, tiap kali lingkarannya penuh');
  race.start();
  (document.activeElement as HTMLElement | null)?.blur();
}

function finish() {
  const run = race.result(saved.name);
  result = run;
  const best = saved.best[run.level];
  const record = !best || run.time < best;
  if (record) {
    const all = [...saved.best];
    all[run.level] = run.time;
    save({ best: all });
  }
  const rank = race.finish.filter((t) => t > 0 && t < race.finish[0]).length + 1;
  $('hasil-judul').textContent = rank === 1 ? 'Juara 1' : `Posisi ${rank}`;
  $('hasil-waktu').textContent = clock(run.time);
  const clean = Math.round((race.player.clean / Math.max(1, race.player.strokes)) * 100);
  const parts = [];
  if (rival) parts.push(run.time < rival.time ? `Kamu ${gap(rival.time - run.time)} detik lebih cepat dari ${rival.name}.` : `${rival.name} masih unggul ${gap(run.time - rival.time)} detik.`);
  if (best) parts.push(record ? `Rekor baru, ${gap(best - run.time)} detik lebih cepat.` : `Rekormu ${clock(best)}.`);
  parts.push(`${clean}% kayuhanmu pas.`);
  const before = saved.oranges;
  save({ oranges: before + race.oranges });
  if (race.oranges) parts.push(`Dapat ${race.oranges} jeruk.`);
  const opened = LIVERIES.filter((l) => l.price > before && l.price <= saved.oranges).map((l) => l.name);
  if (opened.length) parts.push(`Corak ${opened.join(' dan ')} terbuka, pilih di halaman judul.`);
  $('hasil-kabar').textContent = parts.join(' ');
  $<HTMLInputElement>('nama').value = saved.name;
  $('tantang-kabar').textContent = '';
  go('hasil');
  $('hasil-judul').focus({ preventScroll: true });
}

/* ---------- Race events ---------- */

function handle(events: Event[]) {
  stage.handle(events);
  for (const e of events) {
    if (e.type === 'kayuh' && e.boat === 0) {
      sound.stroke(e.side, e.timing, race.player.rhythm, race.player.gas > 0);
      hud.stroke(e.side, e.timing);
      if (race.player.strokes === 7) hud.hint('');
      if (!sang && race.player.rhythm > 0.98) {
        sang = true;
        hud.hint('Irama penuh! Sampanmu melaju paling kencang.', 2.4);
      }
    } else if (e.type === 'meriam') {
      hud.count(String(4 - e.shot));
      sound.count(false);
    } else if (e.type === 'mulai') {
      hud.count('Kayuh!');
      sound.count(true);
    } else if (e.type === 'benturan' && e.boat === 0) sound.bump(e.force, false);
    else if (e.type === 'eceng') {
      sound.bump(1, true);
      hud.hint('Eceng gondok bikin sampan berat. Cari air yang bersih.', 2.6);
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
      taught.gas = true;
      sound.gas();
      hud.cheer(SHOUTS[Math.floor(Math.random() * SHOUTS.length)]);
      hud.hint('');
    } else if (e.type === 'nyaris') {
      sound.whoosh();
      hud.cheer('Nyaris!');
    } else if (e.type === 'parit') {
      sound.drink();
      hud.cheer('Lewat parit!');
    } else if (e.type === 'posisi') {
      hud.moved(e.to < e.from);
      if (e.to < e.from && race.time > 6) hud.cheer(`Lewat ${TEAMS[e.boat].name}!`);
    }
    else if (e.type === 'finish' && e.boat === 0) {
      sound.finish(e.rank === 1);
      race.letGo();
      hud.hide();
      resultAt = performance.now() + 3400;
    }
  }
  const me = race.player;
  if (race.phase !== 'jalan') return;
  if (!near && LENGTH - me.s < 125) {
    near = true;
    hud.cheer('Sikit agik!');
  }
  // Teach things when they are first needed.
  if (!taught.gas && me.energy >= 0.34 && me.s > 90) {
    taught.gas = true;
    hud.hint(touch ? 'Tenaga siap. Ketuk tombol tengah buat ngegas' : 'Tenaga siap. Tekan Spasi buat ngegas', 4.5);
  } else if (!taught.draft && me.draft > 0.65 && me.s > 230) {
    taught.draft = true;
    hud.hint('Di belakang lawan, sampanmu lebih enteng', 3.2);
  } else if (!canal && me.s > PARIT.from - 82) {
    canal = true;
    hud.hint('Parit di kiri: sempit, tapi banyak jeruk', 3.6);
  }
  if (me.hold && me.held > 0.4) turned = true;
  if (!turned && me.s > 185) {
    turned = true;
    hud.hint(touch ? 'Tahan satu sisi buat belok ke arah itu' : 'Tahan ← atau → buat belok ke arah itu', 4);
  }
}

const SHOUTS = ['Kayoh teros!', 'Laju, laju!', 'Gas teros!'];

/** How many people stand along the bank here, 0 to 1. */
function people(s: number): number {
  const close = (a: number, b: number) => Math.max(0, 1 - Math.max(a - s, s - b, 0) / 45);
  return Math.max(close(-20, 116), close(350, 594) * 0.75, close(690, 711) * 0.5, close(1146, LENGTH + 40));
}

/* ---------- Loop ---------- */

let frames: number[] = [];

/** Lowers the picture quality step by step when the device cannot keep up. */
function watchSpeed(ms: number) {
  if (ms > 250 || frames.push(ms) < 75) return;
  // A few long frames are the browser preparing something, not a slow device.
  const steady = frames.sort((a, b) => a - b).slice(0, 69);
  frames = [];
  if (steady.reduce((a, b) => a + b) / steady.length > 21.5) stage.faster();
}

function loop(now: number) {
  requestAnimationFrame(loop);
  const ms = now - last;
  last = now;
  if (paused || document.hidden) return;
  const dt = Math.min(0.1, ms / 1000);
  rest += dt;
  while (rest >= STEP) {
    stage.keep();
    race.step();
    rest -= STEP;
  }
  const events = race.take();
  if (events.length || race.phase === 'jalan') handle(events);
  stage.frame(dt, rest / STEP);
  if (screen === 'balap') hud.update(race, stage.ghostAt);
  sound.around(race.player.u, screen === 'judul' ? 0 : people(race.player.s));
  if (resultAt && now > resultAt) {
    resultAt = 0;
    finish();
  }
  watchSpeed(ms);
}

function pause(on: boolean) {
  if (on === paused || (on && (screen !== 'balap' || race.phase === 'selesai'))) return;
  paused = on;
  race.letGo();
  sound.sleep(on);
  const box = $<HTMLDialogElement>('jeda');
  if (on) box.showModal();
  else box.close();
}

/* ---------- Controls ---------- */

const BURST = new Set(['Space', 'ArrowUp', 'KeyW']);
const KEYS: Record<string, Side> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement && e.target.type !== 'radio') return;
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if (screen !== 'balap') return;
  const side = KEYS[e.code];
  if (side) {
    e.preventDefault();
    if (!e.repeat && !paused) race.press(side);
  } else if (BURST.has(e.code)) {
    e.preventDefault();
    if (!e.repeat && !paused) race.gas();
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

/** Every finger keeps the side on which it came down. */
const fingers = new Map<number, Side>();
canvas.addEventListener('pointerdown', (e) => {
  if (screen !== 'balap' || paused) return;
  e.preventDefault();
  const side: Side = e.clientX < innerWidth / 2 ? -1 : 1;
  // A second finger on the same side is a new stroke.
  if ([...fingers.values()].includes(side)) race.release(side);
  fingers.set(e.pointerId, side);
  race.press(side);
});
$('gas').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (screen === 'balap' && !paused) race.gas();
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  addEventListener(type, (e) => {
    const side = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (side && ![...fingers.values()].includes(side)) race.release(side);
  });
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'balap' && !resultAt) pause(true);
    else sound.sleep(true);
  } else if (!paused) sound.sleep(false);
});

/* ---------- Buttons ---------- */

function toggleSound(on = !sound.on) {
  sound.toggle(on);
  save({ sound: on });
  const b = $('suara');
  b.setAttribute('aria-pressed', String(on));
}

$('suara').addEventListener('click', () => {
  sound.wake();
  toggleSound();
});
$('mulai').addEventListener('submit', (e) => {
  e.preventDefault();
  start();
});
$('tingkat').addEventListener('change', (e) => {
  save({ level: Number((e.target as HTMLInputElement).value) });
  const best = saved.best[saved.level];
  $('ajakan').textContent = best ? `Rekormu di ${LEVELS[saved.level].name}: ${clock(best)}. Garis khatulistiwa menunggu lagi.` : INTRO;
});
$('corak').addEventListener('change', (e) => {
  save({ livery: Number((e.target as HTMLInputElement).value) });
  wear();
});
$('tanpa').addEventListener('click', () => {
  rival = null;
  history.replaceState(null, '', location.pathname);
  title();
});
$('jeda-tombol').addEventListener('click', () => pause(true));
$('lanjut').addEventListener('click', () => pause(false));
$('jeda').addEventListener('cancel', (e) => {
  e.preventDefault();
  pause(false);
});
$('ulang').addEventListener('click', () => {
  pause(false);
  start();
});
$('keluar').addEventListener('click', () => {
  pause(false);
  title();
});
$('lagi').addEventListener('click', start);
$('ganti').addEventListener('click', title);

$('poster').addEventListener('click', async () => {
  if (!result) return;
  const picture = stage.snapshot(POSTER_PICTURE.width, POSTER_PICTURE.height);
  const blob = await makePoster(picture, { title: $('hasil-judul').textContent!, time: result.time, note: 'Sampai garis khatulistiwa lewat Sungai Kapuas, Pontianak' });
  if (blob) download(blob, 'kayuh-kapuas.jpg');
});

$('tantang').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!result) return;
  const name = cleanName($<HTMLInputElement>('nama').value);
  const status = $('tantang-kabar');
  if (!name) {
    status.textContent = 'Isi namamu dulu, biar temanmu tahu siapa yang menantang.';
    return;
  }
  save({ name });
  const url = `${location.origin}${location.pathname}#t=${encodeRun({ ...result, name })}`;
  const text = `${name} sampai garis khatulistiwa dalam ${clock(result.time)}. Berani lawan?`;
  if (touch && navigator.share) {
    try {
      await navigator.share({ title: 'Kayuh Kapuas', text, url });
      return;
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    status.textContent = 'Tautan tantangan disalin. Tempel di chat temanmu.';
  } catch {
    prompt('Salin tautan tantangan ini:', url);
  }
});

function readChallenge() {
  const code = /^#t=([\w-]+)$/.exec(location.hash)?.[1];
  rival = code ? decodeRun(code) : null;
  return !!code && !rival;
}
addEventListener('hashchange', () => {
  readChallenge();
  if (screen !== 'balap') title();
});

/* ---------- Begin ---------- */

$('cara').textContent = touch ? 'Ketuk kiri dan kanan layar bergantian buat mengayuh, tahan satu sisi buat belok. Tombol tengah buat ngegas.' : 'Tekan ← dan → bergantian buat mengayuh, tahan satu sisi buat belok. Spasi buat ngegas.';
$('ajak').textContent = touch ? 'Gas' : 'Spasi: gas';
document.querySelector<HTMLInputElement>(`#tingkat input[value="${saved.level}"]`)!.checked = true;
toggleSound(saved.sound);
fit();
void document.fonts.ready.then(fit);
new ResizeObserver(fit).observe(document.querySelector('.papan')!);
addEventListener('resize', fit);

function fail(text: string) {
  const p = document.createElement('p');
  p.className = 'gagal';
  p.setAttribute('role', 'alert');
  p.textContent = text;
  document.body.append(p);
}

// Let the poster text appear before the river is built.
requestAnimationFrame(() =>
  setTimeout(() => {
    try {
      stage = new Stage(canvas, touch || innerWidth < 760);
    } catch (error) {
      console.error(error);
      $('tombol-mulai').textContent = 'Belum bisa dimainkan';
      fail('Browser ini belum bisa menampilkan gambar 3D. Coba versi terbaru Chrome, Edge, Firefox, atau Safari.');
      return;
    }
    stage.calm = calm.matches;
    calm.addEventListener('change', () => (stage.calm = calm.matches));
    stage.onBlast = (far) => sound.cannon(far);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      pause(true);
      fail('Gambar 3D terputus. Muat ulang halaman buat main lagi.');
    });
    const broken = readChallenge();
    title();
    if (broken) $('ajakan').textContent = 'Tautan tantangannya terpotong. Minta temanmu kirim ulang, atau main dulu sekarang.';
    $<HTMLButtonElement>('tombol-mulai').disabled = false;
    document.body.classList.add('siap');
    requestAnimationFrame((now) => {
      last = now;
      loop(now);
    });
    if (import.meta.env.DEV) Object.assign(window, { dev: { stage, sound, start, get race() { return race; }, handle } });
  }, 30),
);
