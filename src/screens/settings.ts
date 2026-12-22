import type { App } from '../app.ts';
import { $, choice, fill, h } from '../dom.ts';
import { cleanName } from '../sim/ghost.ts';
import { save, saved } from '../store.ts';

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
    offer ? h('button.kedua', { type: 'button', onclick: async () => {
      await offer?.prompt();
      offer = null;
      draw();
    } }, 'Pasang di layar utama') : /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ? h('p.kecil', null, 'Biar main layar penuh: ketuk Bagikan di Safari, lalu Tambah ke Layar Utama.') : null,
    h('button.utama', { type: 'button', onclick: () => box.close() }, 'Selesai'));
  draw();
  box.showModal();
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
