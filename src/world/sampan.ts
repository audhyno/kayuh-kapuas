import * as THREE from 'three';
import { TEMPO, type Boat } from '../sim/boat.ts';
import { clamp, ease, lerp, smooth } from '../sim/math.ts';
import { Builder, PAINT as C, poster, shape } from './kit.ts';

export const TEAMS = [
  { name: 'Kamu', hull: '#1f7a56', trim: '#f2b632', shirt: '#f5bb2f', hat: '#f8ebc4' },
  { name: 'Arwana', hull: '#c7362a', trim: '#f6e3b4', shirt: '#c7362a', hat: '#f3ecd8' },
  { name: 'Enggang', hull: '#26302c', trim: '#f2b632', shirt: '#26302c', hat: '#e0a83a' },
  { name: 'Tengkawang', hull: '#8a4f7e', trim: '#f3ecd8', shirt: '#8a4f7e', hat: '#efd9a0' },
  { name: 'Belida', hull: '#2c6b8f', trim: '#f3ecd8', shirt: '#2c6b8f', hat: '#d9cba6' },
];

const LENGTH = 6;
const FLOOR = 0.12;

/** Half width and height of the hull along its length; t runs from stern (0) to bow (1). */
const wide = (t: number) => 0.5 * Math.sin(Math.PI * clamp(0.07 + t * 0.9, 0, 1)) ** 0.62;
const rim = (t: number) => 0.4 + 0.62 * Math.abs(t - 0.5) ** 2.7 * 5.2 + (t > 0.5 ? 0.16 * smooth(0.7, 1, t) : 0);
const keel = (t: number) => -0.2 + 0.52 * smooth(0.3, 0.52, Math.abs(t - 0.5));

/** Long narrow sampan with raised ends. Bow points to -z. */
function hull(paint: string, trim: string): THREE.BufferGeometry {
  const b = new Builder(3);
  const rows = 22;
  const strip = (ring: (t: number) => [number, number][], color: string, inward = false) => {
    const pts: [number, number, number][] = [];
    const faces: [number, number, number][] = [];
    const n = ring(0.5).length;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const z = (0.5 - t) * LENGTH;
      for (const [x, y] of ring(t)) pts.push([x, y, z]);
      if (!i) continue;
      for (let k = 1; k < n; k++) {
        const c = i * n + k;
        const a = c - n;
        if (inward) faces.push([a - 1, c, a], [a - 1, c - 1, c]);
        else faces.push([a - 1, a, c], [a - 1, c, c - 1]);
      }
    }
    b.add(shape(pts, faces), color, { round: true, vary: 0 });
  };
  for (const s of [1, -1]) {
    const flip = s < 0;
    const side = (list: [number, number][]) => (flip ? list.map(([x, y]) => [-x, y] as [number, number]) : list);
    strip((t) => side([[0, keel(t)], [wide(t) * 0.66, keel(t) + 0.1], [wide(t) * 0.94, lerp(keel(t), rim(t), 0.66)]]), paint, !flip);
    strip((t) => side([[wide(t) * 0.94, lerp(keel(t), rim(t), 0.66)], [wide(t), rim(t)]]), trim, !flip);
    strip((t) => side([[wide(t), rim(t)], [Math.max(0, wide(t) - 0.09), rim(t) + 0.02]]), C.gading, !flip);
    strip((t) => side([[Math.max(0, wide(t) - 0.09), rim(t) + 0.02], [wide(t) * 0.7, Math.max(FLOOR, keel(t) + 0.12)], [0, Math.max(FLOOR, keel(t) + 0.12)]]), '#8d6240', !flip);
  }
  // Gill marks of corak insang along both sides.
  for (let i = 0; i < 21; i++) {
    const t = 0.2 + i * 0.031;
    for (const s of [-1, 1]) for (const k of [-1, 1]) b.box(0.012, 0.1, 0.026, C.gading, { at: [s * (wide(t) * 0.975 + 0.006), lerp(keel(t), rim(t), 0.83) + k * 0.033, (0.5 - t) * LENGTH + 0.012], turn: [k * 0.62, 0, 0], vary: 0 });
  }
  for (const t of [0.24, 0.68, 0.8]) b.box(wide(t) * 1.86, 0.06, 0.24, C.kayu, { at: [0, rim(t) - 0.07, (0.5 - t) * LENGTH] });
  b.tube(0.03, 0.06, 0.34, C.kuning, { at: [0, rim(1) + 0.13, -LENGTH / 2 + 0.05], sides: 6 });
  return b.build();
}

const limb = (b: Builder, len: number, r0: number, r1: number, paint: string) => b.tube(r1, r0, len, paint, { at: [0, len / 2, 0], sides: 8 });
const part = (make: (b: Builder) => void) => {
  const b = new Builder(2);
  make(b);
  return b.build();
};

const v = () => new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const REST = v();
const tmp = { a: v(), b: v(), c: v(), d: v(), q: new THREE.Quaternion() };

/** A sampan with someone paddling it. */
export class Sampan {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly paddle = new THREE.Group();
  private readonly arms: THREE.Mesh[] = [];
  private roll = 0;
  private pitch = 0;
  private pose = 1;
  private dip = 0;
  private sweep = 0;
  private rest = 1;
  private readonly seed: number;
  /** Where the blade is, for splashes. */
  readonly blade = new THREE.Vector3();

  /** 1 is solid; lower lets the picture through when the boat blocks the view. */
  readonly solid = { value: 1 };

  constructor(team: number, ghost = false) {
    const t = TEAMS[team];
    this.seed = team * 1.9;
    const paint = poster({ ghost, solid: this.solid });
    const add = (g: THREE.BufferGeometry, to: THREE.Object3D) => {
      const m = new THREE.Mesh(g, paint);
      m.castShadow = !ghost;
      m.receiveShadow = !ghost;
      to.add(m);
      return m;
    };
    add(hull(t.hull, t.trim), this.body);
    // Kneeling legs.
    add(part((b) => {
      for (const s of [-1, 1]) {
        b.bar([s * 0.13, 0.36, 0.72], [s * 0.2, 0.3, 0.24], 0.17, '#33424a');
        b.bar([s * 0.2, 0.26, 0.26], [s * 0.17, 0.2, 0.78], 0.13, '#33424a');
      }
      b.ball(0.2, '#33424a', { at: [0, 0.4, 0.78] });
    }), this.body);
    this.torso.position.set(0, 0.42, 0.76);
    add(part((b) => {
      b.tube(0.2, 0.17, 0.56, t.shirt, { at: [0, 0.3, 0], sides: 10, size: [1.12, 1, 0.8] });
      b.ball(0.13, t.shirt, { at: [-0.2, 0.54, 0] });
      b.ball(0.13, t.shirt, { at: [0.2, 0.54, 0] });
      b.box(0.44, 0.07, 0.3, t.trim, { at: [0, 0.2, 0] });
      b.tube(0.06, 0.07, 0.14, '#a8714b', { at: [0, 0.65, 0], sides: 8 });
      b.ball(0.145, '#b07a52', { at: [0, 0.8, -0.01], size: [0.92, 1.1, 1] });
      // Wide sun hat of woven palm leaf.
      b.tube(0.02, 0.44, 0.24, t.hat, { at: [0, 0.98, 0], sides: 18 });
      b.tube(0.24, 0.27, 0.035, t.trim, { at: [0, 0.965, 0], sides: 18 });
      b.tube(0.44, 0.44, 0.02, '#b89a5c', { at: [0, 0.86, 0], sides: 18 });
    }), this.torso);
    this.body.add(this.torso);
    add(part((b) => {
      b.tube(0.026, 0.026, 1.62, '#c98f4e', { at: [0, 0, 0], sides: 7 });
      b.box(0.17, 0.05, 0.05, '#c98f4e', { at: [0, 0.8, 0] });
      b.ball(1, t.trim, { at: [0, -0.98, 0], size: [0.12, 0.34, 0.025], detail: 2 });
      b.box(0.03, 0.5, 0.045, C.gading, { at: [0, -0.95, 0] });
    }), this.paddle);
    this.body.add(this.paddle);
    for (let i = 0; i < 2; i++) {
      this.arms.push(add(part((b) => limb(b, 0.34, 0.085, 0.066, t.shirt)), this.body));
      this.arms.push(add(part((b) => { limb(b, 0.34, 0.06, 0.05, '#b07a52'); b.ball(0.062, '#b07a52', { at: [0, 0.35, 0] }); }), this.body));
    }
    this.group.add(this.body);
  }

  /** `turn` is the turning speed, used to lean into a bend. */
  update(b: Pick<Boat, 'x' | 'z' | 'h' | 'u' | 'r' | 'since' | 'last' | 'hold' | 'held' | 'dazed' | 'rhythm'>, time: number, dt: number) {
    const speed = clamp(b.u / 9, 0, 1.2);
    const pull = b.since < 0.34 ? Math.sin((b.since / 0.34) * Math.PI) : 0;
    this.roll = lerp(this.roll, clamp(b.r, -1, 1) * 0.16 * speed + b.last * pull * 0.045 + (b.dazed > 0 ? Math.sin(time * 24) * 0.14 * b.dazed : 0), ease(9, dt));
    this.pitch = lerp(this.pitch, 0.018 + speed * 0.028 + pull * 0.022, ease(8, dt));
    const wave = Math.sin(time * 1.7 + this.seed) * 0.035 + Math.sin(time * 2.9 + b.x * 0.1) * 0.02;
    this.group.position.set(b.x, wave - 0.03, b.z);
    this.group.rotation.set(0, -b.h, 0);
    this.body.rotation.set(this.pitch + Math.sin(time * 1.9 + this.seed) * 0.012, 0, -this.roll + Math.sin(time * 1.3 + this.seed) * 0.018);

    // Swing over to the other side for the next stroke, unless this side is held as a rudder.
    const steering = b.hold !== 0 && b.held > 0.17 && b.since > 0.3;
    const cross = steering ? b.hold : b.since < 0.36 ? b.last : lerp(b.last, -b.last, smooth(0.36, TEMPO - 0.04, b.since));
    this.pose = lerp(this.pose, cross, ease(26, dt));
    const phase = clamp(b.since / 0.36, 0, 1);
    const dip = steering ? 0.9 : b.since < 0.38 ? Math.sin(Math.PI * clamp(phase * 1.05, 0, 1)) ** 0.5 : 0;
    this.dip = lerp(this.dip, dip, ease(30, dt));
    const sweep = steering ? 0.62 : b.since < 0.38 ? lerp(-0.85, 0.72, smooth(0, 1, phase)) : lerp(0.72, -0.85, smooth(0.38, TEMPO, b.since));
    this.sweep = lerp(this.sweep, sweep, ease(28, dt));

    const side = this.pose;
    // Without strokes the paddle comes to rest across the knees.
    this.rest = lerp(this.rest, steering ? 0 : smooth(1.1, 1.9, b.since), ease(6, dt));
    const rest = this.rest;
    this.torso.rotation.set(-0.12 - this.sweep * -0.2 - (1 - Math.abs(this.sweep)) * 0.03, side * 0.24 * -this.sweep, -side * 0.13);
    // Paddle: blade outside the hull, grip above the other shoulder.
    const blade = tmp.a.set(side * 0.86, 0.36 - this.dip * 0.62 + (1 - Math.abs(side)) * 0.72, 0.36 + this.sweep * 0.86);
    const grip = tmp.b.set(-side * 0.1, 1.2 - this.dip * 0.14, 0.24 + this.sweep * 0.2);
    blade.lerp(REST.set(side * 1.02, 0.5, 0.12), rest);
    grip.lerp(REST.set(-side * 0.42, 0.86, 0.5), rest);
    const axis = tmp.c.copy(grip).sub(blade).normalize();
    this.paddle.quaternion.setFromUnitVectors(Y, axis);
    this.paddle.position.copy(blade).addScaledVector(axis, 1);
    this.body.updateMatrixWorld(true);
    this.blade.copy(blade).applyMatrix4(this.body.matrixWorld);

    const top = this.paddle.position.clone().addScaledVector(axis, 0.72);
    const low = this.paddle.position.clone().addScaledVector(axis, -0.18);
    const near = side >= 0 ? 1 : 0;
    this.reach(0, near ? top : low);
    this.reach(1, near ? low : top);
  }

  /** Two-part arm from the shoulder to a hand. */
  private reach(i: number, hand: THREE.Vector3) {
    const s = i ? 1 : -1;
    const shoulder = tmp.a.set(s * 0.25, 0.54, 0).applyQuaternion(this.torso.quaternion).add(this.torso.position);
    const to = tmp.b.copy(hand).sub(shoulder);
    const len = Math.min(to.length(), 0.68);
    to.normalize();
    const bend = Math.sqrt(Math.max(0, 0.35 ** 2 - (len / 2) ** 2));
    const out = tmp.c.set(s * 0.8, -0.7, 0.35);
    out.addScaledVector(to, -out.dot(to)).normalize();
    const elbow = tmp.d.copy(shoulder).addScaledVector(to, len / 2).addScaledVector(out, bend);
    const upper = this.arms[i * 2];
    const lower = this.arms[i * 2 + 1];
    upper.position.copy(shoulder);
    upper.quaternion.setFromUnitVectors(Y, out.copy(elbow).sub(shoulder).normalize());
    lower.position.copy(elbow);
    lower.quaternion.setFromUnitVectors(Y, out.copy(shoulder).addScaledVector(to, len).sub(elbow).normalize());
  }
}
