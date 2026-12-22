import * as THREE from 'three';
import { poster } from './kit.ts';

const INK = '#0f3a31';
const YELLOW = '#f2b632';
const CREAM = '#fff3d2';

/** Text, background and letter color. Twice as many names as shops, so that a street does not repeat itself. */
const LABELS = {
  caping: ['KAMPUNG CAPING', YELLOW, INK],
  jembatan: ['JEMBATAN KAPUAS I', INK, YELLOW],
  keraton: ['KERATON KADRIYAH', INK, YELLOW],
  masjid: ['MASJID JAMI’', INK, CREAM],
  alun: ['ALUN-ALUN KAPUAS', YELLOW, INK],
  bardan: ['DERMAGA BARDAN', '#2c5f86', CREAM],
  siantan: ['DERMAGA SIANTAN', '#2c5f86', CREAM],
  dwikora: ['PELABUHAN DWIKORA', CREAM, '#2c5f86'],
  tugu: ['TUGU KHATULISTIWA', INK, YELLOW],
  parit: ['◄  PARIT, JALAN PINTAS', '#b3271d', CREAM],
  kebun: ['KEBUN LIDAH BUAYA', '#2f7d3a', CREAM],
  jembatanlandak: ['JEMBATAN LANDAK', INK, YELLOW],
  tanjunghulu: ['TANJUNG HULU', YELLOW, INK],
  tanjunghilir: ['TANJUNG HILIR', YELLOW, INK],
  beting: ['KAMPUNG BETING', '#1f7a56', YELLOW],
  gangkopi: ['GANG WARUNG KOPI', '#4c3230', YELLOW],
  pasar: ['PASAR TENGAH', '#b3271d', YELLOW],
  kelenteng: ['KELENTENG', '#b3271d', YELLOW],
  radakng: ['RUMAH RADAKNG', '#26201c', YELLOW],
  capgomeh: ['SELAMAT CAP GO MEH', '#b3271d', YELLOW],
  kopi: ['WARUNG KOPI', '#4c3230', CREAM],
  kopi2: ['KOPI & PISANG GORENG', YELLOW, '#4c3230'],
  chaikue: ['CHAI KUE PANAS', '#b3271d', CREAM],
  buaya: ['ES LIDAH BUAYA', '#1f7a56', CREAM],
  jeruk: ['JERUK PONTIANAK', '#e07a1f', CREAM],
  pedas: ['BUBUR PEDAS', '#1f7a56', YELLOW],
  sotong: ['SOTONG PANGKONG', '#2c5f86', YELLOW],
  kwetiau: ['KWETIAU SAPI', YELLOW, '#b3271d'],
  songket: ['CORAK INSANG & SONGKET', '#5b2a63', YELLOW],
  bengkel: ['BENGKEL MOTOR AIR', CREAM, INK],
  sembako: ['SEMBAKO', '#2f9c94', CREAM],
  ikan: ['IKAN SEGAR', '#2c6b8f', CREAM],
  pancong: ['KOPI SUSU PANCONG', '#5a3a24', YELLOW],
  obat: ['TOKO OBAT', '#b3271d', CREAM],
  emas: ['TOKO EMAS', YELLOW, '#b3271d'],
  kain: ['TOKO KAIN', '#2c5f86', CREAM],
  pengkang: ['PENGKANG BAKAR', '#1f7a56', CREAM],
  lampion: ['LAMPION & KUE BULAN', '#b3271d', YELLOW],
} as const;
export type Label = keyof typeof LABELS;
export const SHOPS: Label[] = ['kopi', 'chaikue', 'buaya', 'jeruk', 'kwetiau', 'kopi2', 'pedas', 'songket', 'sotong', 'sembako', 'bengkel', 'ikan'];
export const TOWN: Label[] = ['kopi', 'obat', 'chaikue', 'pancong', 'emas', 'kwetiau', 'kain', 'kopi2', 'lampion', 'pengkang', 'buaya', 'sembako'];

const NAMES = Object.keys(LABELS) as Label[];
const COLUMNS = 2;
const ROWS = Math.ceil(NAMES.length / COLUMNS);
/** Width of a sign for each metre of height. */
export const SHAPE = 6;
const CELL = { w: 768, h: 128 };

/** All lettering in one picture. Without a page, as in the tests, there is nothing to draw on. */
function lettering(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = CELL.w * COLUMNS;
  c.height = CELL.h * ROWS;
  const g = c.getContext('2d')!;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = () => {
    NAMES.forEach((name, i) => {
      const [text, back, ink] = LABELS[name];
      const x = (i % COLUMNS) * CELL.w;
      const y = Math.floor(i / COLUMNS) * CELL.h;
      g.fillStyle = back;
      g.fillRect(x, y, CELL.w, CELL.h);
      g.strokeStyle = ink;
      g.lineWidth = 6;
      g.strokeRect(x + 9, y + 9, CELL.w - 18, CELL.h - 18);
      g.fillStyle = ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let size = 84;
      do g.font = `800 ${size}px "League Spartan Variable", "Arial Narrow", sans-serif`;
      while (g.measureText(text).width > CELL.w - 60 && (size -= 3) > 20);
      g.fillText(text, x + CELL.w / 2, y + CELL.h / 2 + size * 0.07);
    });
    texture.needsUpdate = true;
  };
  draw();
  void document.fonts.load('800 80px "League Spartan Variable"', 'KAPUAS').then(draw, () => {});
  return texture;
}

/** One repeat of corak insang, the gill weave of Pontianak. */
function weave(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = INK;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = YELLOW;
  g.fillRect(0, 0, 256, 16);
  g.fillRect(0, 240, 256, 16);
  // Gills: arcs that open to both sides from a slender leaf.
  g.lineCap = 'round';
  [YELLOW, CREAM, '#d9512e'].forEach((paint, i) => {
    g.strokeStyle = paint;
    g.lineWidth = 13;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(128 + s * (20 + i * 32), 44 + i * 9);
      g.quadraticCurveTo(128 + s * (66 + i * 34), 128, 128 + s * (20 + i * 32), 212 - i * 9);
      g.stroke();
    }
  });
  g.fillStyle = CREAM;
  g.beginPath();
  g.ellipse(128, 128, 11, 56, 0, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

class Sheets {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];

  /** Four corners: bottom left, bottom right, top right, top left. */
  quad(p: THREE.Vector3[], uv: [number, number, number, number]) {
    const n = p[1].clone().sub(p[0]).cross(p[3].clone().sub(p[0])).normalize();
    const [u0, v0, u1, v1] = uv;
    const st = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...p[i].toArray());
      this.normal.push(...n.toArray());
      this.uv.push(...st[i]);
    }
  }

  mesh(map: THREE.Texture | null, glow: number, name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    const n = this.position.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(glow), 1));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
    let paint = paints.get(name);
    if (!paint) paints.set(name, (paint = poster({ map, lit: true })));
    const m = new THREE.Mesh(g, paint);
    m.receiveShadow = true;
    m.name = name;
    return m;
  }
}

// Drawn once, for every river.
let text: THREE.Texture | null = null;
let cloth: THREE.Texture | null = null;
const paints = new Map<string, THREE.Material>();

/** Collects all name boards, and all bands of woven pattern, into two meshes. */
export class Signs {
  private readonly boards = new Sheets();
  private readonly bands = new Sheets();

  /** A board whose middle is at the origin of `place`, facing +z. */
  add(name: Label, place: THREE.Matrix4, wide: number, offset: [number, number, number] = [0, 0, 0]) {
    const i = NAMES.indexOf(name);
    const h = wide / SHAPE / 2;
    const w = wide / 2;
    const [x, y, z] = offset;
    const u = (i % COLUMNS) / COLUMNS;
    const v = 1 - (Math.floor(i / COLUMNS) + 1) / ROWS;
    this.boards.quad([[-w, -h], [w, -h], [w, h], [-w, h]].map(([a, b]) => new THREE.Vector3(x + a, y + b, z).applyMatrix4(place)), [u + 0.002, v + 0.002, u + 1 / COLUMNS - 0.002, v + 1 / ROWS - 0.002]);
  }

  /** Woven band between two upright lines. `from` and `to` count repeats. */
  band(a: THREE.Vector3, b: THREE.Vector3, high: number, from: number, to: number) {
    const up = new THREE.Vector3(0, high, 0);
    this.bands.quad([a, b, b.clone().add(up), a.clone().add(up)], [from, 0, to, 1]);
  }

  addTo(group: THREE.Object3D) {
    group.add(this.boards.mesh((text ??= lettering()), 0.8, 'papan nama'), this.bands.mesh((cloth ??= weave()), 0.3, 'corak insang'));
  }
}
