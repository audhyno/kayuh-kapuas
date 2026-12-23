import { toast } from './dom.ts';
import { clock } from './text.ts';

/** Prints the picture of the finish with the result under it, sized for a phone screen. */
export async function makePoster(picture: HTMLCanvasElement, lines: { title: string; time: number; note: string }): Promise<Blob | null> {
  const w = 1080;
  const h = 1350;
  const edge = 36;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  const ink = '#0f3a31';
  const yellow = '#f2b632';
  g.fillStyle = yellow;
  g.fillRect(0, 0, w, h);
  g.drawImage(picture, edge, edge, w - edge * 2, POSTER_PICTURE.height);

  // Word mark from the same outlines as the title.
  let y = edge + POSTER_PICTURE.height + 34;
  const wide = w - edge * 2;
  const words = [...document.querySelectorAll<SVGSVGElement>('.kata')];
  const units = words.reduce((a, s) => a + s.viewBox.baseVal.width, 0) + 44;
  const k = wide / units;
  let x = edge;
  for (const word of words) {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.fillStyle = ink;
    for (const p of word.querySelectorAll<SVGPathElement>('.huruf path')) {
      const move = Number(/translate\((\d+)/.exec(p.getAttribute('transform') ?? '')?.[1] ?? 0);
      g.save();
      g.translate(move, 0);
      g.fill(new Path2D(p.getAttribute('d')!), 'evenodd');
      g.restore();
    }
    g.beginPath();
    g.rect(-2, 0, word.viewBox.baseVal.width + 4, 102);
    g.clip();
    g.strokeStyle = yellow;
    g.lineWidth = 4.5;
    g.stroke(new Path2D(word.querySelector('.ombak')!.getAttribute('d')!));
    g.restore();
    x += (word.viewBox.baseVal.width + 44) * k;
  }
  y += 100 * k + 38;

  const font = (size: number, weight: number) => `${weight} ${size}px "League Spartan Variable", sans-serif`;
  await document.fonts.load(font(100, 800), '0123').catch(() => {});
  g.fillStyle = ink;
  g.textBaseline = 'alphabetic';
  g.font = font(112, 800);
  g.letterSpacing = '-5px';
  g.fillText(lines.title, edge - 4, y + 84);
  g.textAlign = 'right';
  g.fillText(clock(lines.time), w - edge, y + 84);
  g.textAlign = 'left';
  g.letterSpacing = '0px';
  g.font = font(30, 550);
  g.fillText(lines.note, edge, y + 142);

  // The maker's mark, bottom right.
  const mark = document.querySelector<HTMLElement>('.tanda')!;
  const maker = mark.textContent!.trim();
  g.font = font(32, 700);
  const left = w - edge - g.measureText(maker).width;
  g.fillText(maker, left, y + 142);
  g.translate(left - 42, y + 113);
  g.scale(2, 2);
  g.fill(new Path2D(mark.querySelector('path')!.getAttribute('d')!));
  return new Promise((done) => c.toBlob(done, 'image/jpeg', 0.92));
}

export const POSTER_PICTURE = { width: 1008, height: 930 };

/** Sends a link: with the share sheet on a phone, otherwise by way of the clipboard. */
export async function sendLink(touch: boolean, text: string, url: string) {
  if (touch && navigator.share) {
    try {
      return await navigator.share({ title: 'Kayuh Kapuas', text, url });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Tautan disalin. Tempel di chat temanmu.');
  } catch {
    prompt('Salin tautan ini:', url);
  }
}

/** On a phone a picture goes to the share sheet, from where it can also be saved. */
export async function handOver(blob: Blob, name: string, touch: boolean) {
  const file = new File([blob], name, { type: blob.type });
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  download(blob, name);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
