import type { App } from '../app.ts';
import { adopt, forget, keep, peek } from '../cloud.ts';
import { $, choice, fill, h, toast } from '../dom.ts';
import { levelOf } from '../progress.ts';
import { sendLink } from '../share.ts';
import { cleanName } from '../sim/ghost.ts';
import { save, saved, showCode, type Saved } from '../store.ts';

/** Chrome offers the installation once; it is kept until somebody asks for it. */
let offer: (Event & { prompt: () => Promise<unknown> }) | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as typeof offer;
});

export function settings(app: App, changed: (what: 'sound' | 'music' | 'quality') => void) {
  const box = $<HTMLDialogElement>('atur');
  const toggle = (key: 'sound' | 'music' | 'buzz' | 'assist', text: string, note = '') => h('label.saklar', null, h('span', null, text, note ? h('small', null, note) : null), h('input', { type: 'checkbox', role: 'switch', checked: saved[key], onchange: (e: Event) => {
    save({ [key]: (e.target as HTMLInputElement).checked });
    if (key === 'sound' || key === 'music') changed(key);
    app.sound.tap();
  } }));
  const name = h('input', { id: 'atur-nama', maxlength: '18', autocomplete: 'nickname', value: saved.name, placeholder: 'Namamu', onchange: () => save({ name: cleanName(name.value) }) });
  const draw = () => fill(box,
    h('h2', { id: 'atur-judul' }, 'Pengaturan'),
    h('label.isian', null, h('span', null, 'Nama di papan juara'), name),
    toggle('sound', 'Suara'),
    toggle('music', 'Musik kayuhan'),
    'vibrate' in navigator ? toggle('buzz', 'Getar') : null,
    toggle('assist', 'Kayuh otomatis', 'Kamu tinggal belok dan ngegas. Waktunya tidak masuk papan juara.'),
    h('div.isian', null, h('span', null, 'Gambar'), choice('Gambar', 'pilah', [{ value: 'otomatis', face: ['Otomatis'] }, { value: 'bagus', face: ['Bagus'] }, { value: 'ringan', face: ['Ringan'] }], saved.quality, (v) => {
      save({ quality: v as typeof saved.quality });
      changed('quality');
    })),
    copy(app, draw),
    offer ? h('button.kedua', { type: 'button', onclick: async () => {
      await offer?.prompt();
      offer = null;
      draw();
    } }, 'Pasang di layar utama') : /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ? h('p.kecil', null, 'Biar main layar penuh: ketuk Bagikan di Safari, lalu Tambah ke Layar Utama.') : null,
    h('button.utama', { type: 'button', onclick: () => box.close() }, 'Selesai'));
  draw();
  box.showModal();
}

/** The code with which the progress can be taken along to another phone. */
function copy(app: App, draw: () => void) {
  const busy = async (e: Event, work: () => Promise<unknown>) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      await work();
    } catch (error) {
      toast((error as Error).message, 5);
    }
    b.disabled = false;
    draw();
  };
  if (!saved.code) {
    const field = h('input', { maxlength: '16', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD-EFGH-JKLM', 'aria-label': 'Kode dari HP lain' });
    return h('section.cadangan', null, h('h3', null, 'Pindah HP'),
      h('p.kecil', null, 'Level, corak, dan jerukmu cuma ada di browser ini. Dengan kode, semuanya bisa dibuka di HP lain.'),
      h('button.kedua', { type: 'button', onclick: (e: Event) => void busy(e, keep) }, 'Buat kode'),
      h('form.kode.panjang', { onsubmit: (e: Event) => {
        e.preventDefault();
        void bring(app, field.value).then((ok) => ok && draw());
      } }, field, h('button.kedua', { type: 'submit' }, 'Ambil')));
  }
  return h('section.cadangan', null, h('h3', null, 'Pindah HP'),
    h('p.kode-panjang', null, showCode(saved.code)),
    h('p.kecil', null, 'Ketik kode ini di Pengaturan HP lain. Setelah itu dua-duanya jalan dengan progres yang sama. Jangan dibagikan: siapa pun yang punya kode ini bisa main sebagai kamu.'),
    h('button.kedua', { type: 'button', onclick: () => void sendLink(app.touch, 'Progres Kayuh Kapuas punyaku, jangan diteruskan ke orang lain:', `${location.origin}/#p=${saved.code}`) }, 'Kirim ke HP-ku sendiri'),
    h('button.tautan', { type: 'button', onclick: (e: Event) => void busy(e, forget) }, 'Hapus kode dan cadangannya'));
}

const sum = (s: Saved) => {
  const l = levelOf(s.xp);
  return `${s.name || 'Tanpa nama'}, level ${l.level}, ${s.wallet.toLocaleString('id')} jeruk, ${s.medals.length} lencana`;
};
/** Shows what lies behind a code and puts it together with the progress of this phone. */
export async function bring(app: App, text: string): Promise<boolean> {
  const code = text.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 12) {
    toast('Kodenya dua belas huruf. Periksa lagi.');
    return false;
  }
  if (code === saved.code) {
    toast('Progres ini sudah ada di HP ini.');
    return false;
  }
  let there: Saved;
  try {
    there = await peek(code);
  } catch (e) {
    toast((e as Error).message, 5);
    return false;
  }
  const box = $<HTMLDialogElement>('siapa');
  return new Promise((ok) => {
    fill(box, h('h2', { id: 'siapa-judul' }, 'Pakai progres ini?'),
      h('p', null, h('b', null, 'Di kode: '), sum(there)),
      saved.races ? h('p', null, h('b', null, 'Di HP ini: '), sum(saved)) : null,
      saved.races ? h('p.kecil', null, 'Keduanya digabung. Level, bintang, dan corak yang paling banyak yang dipakai, tidak ada yang hilang.') : null,
      h('button.utama', { type: 'button', onclick: async (e: Event) => {
        (e.currentTarget as HTMLButtonElement).disabled = true;
        await adopt(there);
        box.close('ok');
        app.sound.prize();
        toast('Progresmu sudah ada di HP ini.');
      } }, 'Pakai di HP ini'),
      h('button.kedua', { type: 'button', onclick: () => box.close('') }, 'Batal'));
    box.returnValue = '';
    box.addEventListener('close', () => ok(box.returnValue === 'ok'), { once: true });
    box.showModal();
  });
}

/** Asks for a name once. Resolves to false when somebody changes their mind. */
export function askName(): Promise<boolean> {
  if (saved.name) return Promise.resolve(true);
  const box = $<HTMLDialogElement>('siapa');
  return new Promise((ok) => {
    const field = h('input', { maxlength: '18', autocomplete: 'nickname', placeholder: 'Namamu', required: true, 'aria-label': 'Namamu' });
    fill(box, h('h2', { id: 'siapa-judul' }, 'Siapa namamu?'), h('p', null, 'Nama ini kelihatan di papan juara dan di sampanmu.'),
      h('form', { onsubmit: (e: Event) => {
        e.preventDefault();
        const name = cleanName(field.value);
        if (!name) return;
        save({ name });
        box.close('ok');
      } }, field, h('button.utama', { type: 'submit' }, 'Simpan nama'), h('button.kedua', { type: 'button', onclick: () => box.close('') }, 'Nanti saja')));
    box.returnValue = '';
    box.addEventListener('close', () => ok(box.returnValue === 'ok'), { once: true });
    box.showModal();
  });
}
