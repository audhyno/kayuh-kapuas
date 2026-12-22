import * as THREE from 'three';
import type { Boat } from '../sim/boat.ts';
import { follow, type Run } from '../sim/ghost.ts';
import { clamp, ease, lerp, smooth, wrap } from '../sim/math.ts';
import { locateObstacle, type Obstacle } from '../sim/obstacles.ts';
import type { Event, Race } from '../sim/race.ts';
import { LENGTH, at, slice } from '../sim/river.ts';
import * as built from './buildings.ts';
import { Birds, Particles, Ripples, makeLamps } from './effects.ts';
import { Builder, PAINT, poster } from './kit.ts';
import { Light, SUN_HEADING } from './light.ts';
import { hyacinth } from './plants.ts';
import { Sampan } from './sampan.ts';
import { makeScenery, type Scenery } from './scenery.ts';
import { makeSky } from './sky.ts';
import { ABOVE, Water } from './water.ts';

/** From best looking to fastest. */
const QUALITY = [
  { ratio: 2, shadow: 2048, mirror: 0.5 },
  { ratio: 1.5, shadow: 2048, mirror: 0.4 },
  { ratio: 1.25, shadow: 1024, mirror: 0.33 },
  { ratio: 1, shadow: 1024, mirror: 0 },
  { ratio: 1, shadow: 0, mirror: 0 },
  { ratio: 0.8, shadow: 0, mirror: 0 },
];

export type View = 'poster' | 'balap' | 'finish';
/** Hour of the day on the title poster, and hour of the start. */
const POSTER = { hour: 0.72, heading: -0.13, lift: 2.4 };

type Pose = Pick<Boat, 'x' | 'z' | 'h' | 'u' | 'r' | 's' | 'd' | 'since' | 'last' | 'hold' | 'held' | 'dazed' | 'rhythm'>;
const copy = (b: Boat): Pose => ({ x: b.x, z: b.z, h: b.h, u: b.u, r: b.r, s: b.s, d: b.d, since: b.since, last: b.last, hold: b.hold, held: b.held, dazed: b.dazed, rhythm: b.rhythm });

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 620);
  view: View = 'poster';
  calm = false;
  quality: number;
  private readonly light: Light;
  private readonly water = new Water();
  private readonly scenery: Scenery;
  private readonly sky: THREE.Mesh;
  private readonly ripples = new Ripples(420);
  private readonly bits = new Particles(900);
  private readonly lamps: ReturnType<typeof makeLamps>;
  private readonly birds = new Birds();
  private readonly boats: Sampan[] = [];
  private readonly shade = new THREE.Group();
  private ghost: { boat: Sampan; run: Run; pose: Pose } | null = null;
  private readonly things: { mesh: THREE.Object3D; o: Obstacle }[] = [];
  private race: Race | null = null;
  private before: Pose[] = [];
  private poses: Pose[] = [];
  private trail: number[] = [];
  private time = 0;
  private hour = POSTER.hour;
  /** 1 while the title poster is shown, 0 during the race. */
  private still = 1;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private fresh = true;
  private shake = 0;
  private lean = 0;
  private finishTime = 0;
  private readonly wantShift = new THREE.Vector2();
  private readonly nowShift = new THREE.Vector2();
  private width = 1;
  private height = 1;
  private readonly smoke: { p: THREE.Vector3; at: number; toward: THREE.Vector3 }[] = [];

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.quality = small ? 1 : 0;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.layers.enable(ABOVE);
    this.light = new Light(this.scene);
    this.sky = makeSky(this.renderer, small ? 2048 : 4096);
    this.scenery = makeScenery(small ? 0 : 1);
    this.lamps = makeLamps(this.scenery.lamps);
    this.scene.add(this.sky, this.scenery.group, this.water.mesh, this.ripples.mesh, this.bits.points, this.lamps.points, this.birds.mesh, this.shade);
    for (let i = 0; i < 5; i++) {
      const boat = new Sampan(i);
      this.boats.push(boat);
      this.scene.add(boat.group);
      this.shade.add(underside());
    }
    this.applyQuality();
  }

  private applyQuality() {
    const q = QUALITY[this.quality];
    this.light.sun.shadow.map?.dispose();
    this.light.sun.shadow.map = null;
    this.light.shadows(q.shadow);
    this.resize(this.width, this.height);
  }

  /** Next faster setting. Returns false when there is none left. */
  faster(): boolean {
    if (this.quality >= QUALITY.length - 1) return false;
    // On a plain screen the first step would change next to nothing.
    this.quality += this.quality === 0 && devicePixelRatio <= 1.25 ? 2 : 1;
    this.applyQuality();
    return true;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const q = QUALITY[this.quality];
    const ratio = Math.min(globalThis.devicePixelRatio || 1, q.ratio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    // Tall screens see further up and down, so both banks stay in the picture.
    this.camera.fov = aspect > 1.2 ? 52 : lerp(74, 52, clamp((aspect - 0.45) / 0.75, 0, 1));
    this.camera.updateProjectionMatrix();
    this.water.resize(this.width * ratio, this.height * ratio, q.mirror);
    this.bits.resize(this.height * ratio, this.camera.fov);
    this.lamps.resize(this.height * ratio, this.camera.fov);
  }

  setRace(race: Race, rival: Run | null) {
    this.race = race;
    this.before = race.boats.map(copy);
    this.poses = race.boats.map(copy);
    this.trail = race.boats.map(() => 0);
    this.fresh = true;
    this.finishTime = 0;
    this.smoke.length = 0;
    for (const t of this.things) this.scene.remove(t.mesh);
    this.things.length = 0;
    const solid = poster();
    const leafy = poster({ sway: true, side: THREE.DoubleSide });
    for (const o of race.obstacles) {
      const mesh = obstacle(o, solid, leafy);
      if (!mesh) continue;
      this.scene.add(mesh);
      this.things.push({ mesh, o });
    }
    if (this.ghost) this.scene.remove(this.ghost.boat.group);
    this.ghost = null;
    if (rival) {
      const boat = new Sampan(0, true);
      this.scene.add(boat.group);
      this.ghost = { boat, run: rival, pose: { ...copy(race.player) } };
    }
  }

  /** Moves the middle of the picture, for when a panel covers part of it. In parts of the screen, right and up. */
  shift(right: number, up: number) {
    this.wantShift.set(right, up);
  }

  /** The current picture at any size, for the souvenir poster. */
  snapshot(width: number, height: number): HTMLCanvasElement {
    const { width: w, height: h } = this;
    const ratio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    const { aspect, fov } = this.camera;
    this.camera.aspect = width / height;
    this.camera.fov = 58;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.water.resize(width, height, 0.5);
    this.bits.resize(height, 58);
    this.lamps.resize(height, 58);
    this.water.reflect(this.renderer, this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    out.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0);
    this.camera.aspect = aspect;
    this.camera.fov = fov;
    this.renderer.setPixelRatio(ratio);
    this.resize(w, h);
    return out;
  }

  /** Remember where everybody was before the next step, to draw smoothly in between. */
  keep() {
    if (this.race) this.before = this.race.boats.map(copy);
  }

  get ghostAt(): number | null {
    return this.ghost ? this.ghost.pose.s : null;
  }

  handle(events: Event[]) {
    for (const e of events) {
      if (e.type === 'kayuh') this.splash(e.boat, e.timing === 'awal' ? 4 : 8);
      else if (e.type === 'meriam') this.fire(this.scenery.cannons.start.slice((e.shot - 1) * 2, e.shot * 2));
      else if (e.type === 'benturan') {
        if (e.boat === 0) this.shake = Math.min(1, 0.3 + e.force * 0.09);
        this.splash(e.boat, 14);
      } else if (e.type === 'finish' && e.boat === 0) {
        this.finishTime = this.time;
        this.view = 'finish';
        const all = this.scenery.cannons.finish;
        all.forEach((_, i) => this.smokeLater(all[(i * 5) % all.length], 0.25 + i * 0.32));
        this.paper();
      }
    }
  }

  private splash(boat: number, count: number) {
    const p = this.boats[boat].blade;
    const b = this.poses[boat];
    const far = Math.hypot(p.x - this.eye.x, p.z - this.eye.z) > 60;
    this.ripples.add(p.x, p.z, 0.12, 1.1, 1.5, 0.6);
    if (far) return;
    const sh = Math.sin(b.h);
    const ch = Math.cos(b.h);
    TMP.set(p.x, 0.05, p.z);
    for (let i = 0; i < count; i++) {
      const back = 0.4 + Math.random() * 1.6;
      const out = b.last * (0.2 + Math.random() * 1.5);
      this.bits.add('air', TMP, [sh * (b.u * 0.5 - back) + ch * out, 1.3 + Math.random() * 1.9, -ch * (b.u * 0.5 - back) + sh * out], 0.8, 0.05 + Math.random() * 0.07, 0.03);
    }
  }

  private smokeLater(p: THREE.Vector3, delay: number) {
    const c = at(LENGTH, 0);
    this.smoke.push({ p, at: this.time + delay, toward: new THREE.Vector3(c.x - p.x, 0, c.z - p.z).normalize() });
  }

  private fire(mouths: THREE.Vector3[]) {
    for (const p of mouths) {
      const c = slice(30);
      this.blast(p, new THREE.Vector3(Math.cos(c.h), 0, Math.sin(c.h)));
    }
  }

  /** Called with each shot, so the sound can follow. */
  onBlast: (near: number) => void = () => {};

  private blast(p: THREE.Vector3, to: THREE.Vector3) {
    this.bits.add('api', p, [to.x * 3, 0.6, to.z * 3], 0.2, 3, 8.5);
    for (let i = 0; i < 15; i++) {
      const v = 3 + i * 1.05;
      this.bits.add('asap', p, [to.x * v + (Math.random() - 0.5) * 3.4, 0.7 + Math.random() * 2, to.z * v + (Math.random() - 0.5) * 3.4], 2.6 + Math.random() * 2, 0.5, 2.1 + Math.random() * 2);
    }
    this.shake = Math.max(this.shake, 0.34);
    this.onBlast(p.distanceTo(this.eye));
  }

  private paper() {
    const colors = [PAINT.kuning, PAINT.hijau, PAINT.merah, PAINT.putih];
    for (let i = 0; i < 190; i++) {
      const p = at(LENGTH + 2 + Math.random() * 14, (Math.random() - 0.5) * 34);
      TMP.set(p.x, 10.5 + Math.random() * 3, p.z);
      this.bits.add('kertas', TMP, [(Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5], 5 + Math.random() * 3, 0.24, 0.24, colors[i % 4]);
    }
  }

  frame(dt: number, mix: number) {
    const race = this.race;
    if (!race) return;
    const first = this.fresh;
    this.time += dt;
    const now = race.boats;
    this.poses = now.map((b, i) => {
      const a = this.before[i];
      const p = copy(b);
      p.x = lerp(a.x, b.x, mix);
      p.z = lerp(a.z, b.z, mix);
      p.h = a.h + wrap(b.h - a.h) * mix;
      p.s = lerp(a.s, b.s, mix);
      return p;
    });
    const me = this.poses[0];

    const target = this.view === 'poster' ? POSTER.hour : clamp(me.s / LENGTH, 0, 1.12);
    this.hour = this.fresh && this.view !== 'poster' ? this.hour : lerp(this.hour, target, race.phase === 'hitung' ? ease(1.5, dt) : ease(3, dt));
    this.still = lerp(this.still, this.view === 'poster' ? 1 : 0, ease(1.5, dt));
    this.light.set(this.hour, this.time, lerp(SUN_HEADING, POSTER.heading, this.still), POSTER.lift * this.still);

    this.poses.forEach((p, i) => {
      this.boats[i].update(p, this.time, dt);
      // A boat right in front of the camera turns see-through.
      this.boats[i].solid.value = i && this.view === 'balap' ? smooth(3.2, 6.4, Math.hypot(p.x - this.eye.x, p.z - this.eye.z)) * 0.82 + 0.18 : 1;
      const under = this.shade.children[i];
      under.position.set(p.x, 0.018, p.z);
      under.rotation.y = -p.h;
      this.trail[i] += p.u * dt;
      if (this.trail[i] > 0.85) {
        this.trail[i] = 0;
        const sh = Math.sin(p.h);
        const ch = Math.cos(p.h);
        const strength = clamp(p.u / 9, 0.1, 1);
        this.ripples.add(p.x + sh * 1.9, p.z - ch * 1.9, 0.45, 2.6 + p.u * 0.24, 2.3, strength * 0.6, p.h);
        this.ripples.add(p.x - sh * 2.8, p.z + ch * 2.8, 0.3, 1.9, 1.3, strength * 0.42, p.h);
      }
    });

    const clock = race.time;
    for (const t of this.things) {
      const near = t.o.s > me.s - 60 && t.o.s < me.s + 420;
      t.mesh.visible = near;
      if (!near) continue;
      const p = locateObstacle(t.o, clock);
      const w = at(p.s, p.d);
      t.mesh.position.set(w.x, Math.sin(this.time * 1.2 + t.o.seed * 9) * 0.05, w.z);
      t.mesh.rotation.y = -w.h - t.o.turn;
    }

    if (this.ghost) {
      const g = this.ghost;
      const f = follow(g.run, Math.max(0, clock));
      const f2 = follow(g.run, Math.max(0, clock) + 0.25);
      const p = at(f.s, f.d);
      const q = at(f2.s, f2.d);
      const speed = Math.hypot(q.x - p.x, q.z - p.z) * 4;
      const beat = this.time % 1.12;
      Object.assign(g.pose, { x: p.x, z: p.z, s: f.s, d: f.d, h: speed > 0.5 ? Math.atan2(q.x - p.x, -(q.z - p.z)) : p.h, u: speed, since: beat % 0.56, last: beat < 0.56 ? 1 : -1, hold: 0, held: 0, dazed: 0, r: 0 });
      g.boat.group.visible = this.view !== 'poster' && race.phase !== 'hitung';
      g.boat.update(g.pose, this.time, dt);
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      if (this.smoke[i].at > this.time) continue;
      this.blast(this.smoke[i].p, this.smoke[i].toward);
      this.smoke.splice(i, 1);
    }

    this.nowShift.lerp(this.wantShift, first ? 1 : ease(4, dt));
    this.camera.setViewOffset(this.width, this.height, -this.nowShift.x * this.width, this.nowShift.y * this.height, this.width, this.height);
    this.moveCamera(me, dt);
    const c = slice(me.s + 40);
    this.birds.update(this.time, c.x, c.z, c.h);
    this.light.follow(lerp(me.x, slice(me.s + 34).x, 0.95), lerp(me.z, slice(me.s + 34).z, 0.95));
    this.sky.position.copy(this.camera.position);
    this.water.reflect(this.renderer, this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  private moveCamera(me: Pose, dt: number) {
    const tall = clamp((1.2 - this.camera.aspect) / 0.75, 0, 1);
    const eye = E;
    const aim = A;
    let rate = 7;
    if (this.view === 'poster') {
      // Low over the water behind the paddler, with the sun and the bridge ahead.
      const sway = this.calm ? 0 : Math.sin(this.time * 0.16) * 0.55;
      const h = me.h - 0.2 + tall * 0.02;
      const sh = Math.sin(h);
      const ch = Math.cos(h);
      const back = lerp(6.4, 7.6, tall);
      const side = lerp(2.5, 0.85, tall) + sway * 0.5;
      eye.set(me.x - sh * back + ch * side, 1.75 + sway * 0.12, me.z + ch * back + sh * side);
      aim.set(me.x + sh * 30 + ch * lerp(1.4, 0.2, tall), lerp(4.3, 2.6, tall), me.z - ch * 30 + sh * lerp(1.4, 0.2, tall));
      rate = 1.6;
    } else if (this.view === 'balap') {
      const ahead = slice(me.s + 16).h;
      const h = me.h + wrap(ahead - me.h) * 0.42;
      const sh = Math.sin(h);
      const ch = Math.cos(h);
      const speed = clamp(me.u / 11, 0, 1.1);
      const back = lerp(6.7, 8.2, tall) + speed * 1.1;
      eye.set(me.x - sh * back, lerp(2.85, 3.7, tall), me.z + ch * back);
      aim.set(me.x + sh * 12, lerp(1.75, 1.5, tall), me.z - ch * 12);
      rate = 6.5;
    } else {
      // Stay in front of the line: the boat lies under the big 0 degrees with the sun behind it.
      const t = smooth(0, 2.6, this.time - this.finishTime);
      const p = at(LENGTH - lerp(22, 24, tall), lerp(3.6, 1.2, tall));
      const c = at(LENGTH + 20, lerp(-0.6, 0.4, tall));
      eye.set(p.x, 1.95, p.z);
      aim.set(lerp(me.x, c.x, t), lerp(2.2, lerp(5.4, 4.8, tall), t), lerp(me.z, c.z, t));
      rate = 2.6;
    }
    if (this.fresh) {
      this.eye.copy(eye);
      this.aim.copy(aim);
      this.fresh = false;
    } else {
      const k = ease(rate, dt);
      this.eye.lerp(eye, k);
      this.aim.lerp(aim, ease(rate * 1.25, dt));
    }
    this.shake = Math.max(0, this.shake - dt * 1.7);
    const j = this.calm ? 0 : this.shake * this.shake * 0.3;
    this.camera.position.set(this.eye.x + Math.sin(this.time * 47) * j, Math.max(0.7, this.eye.y + Math.sin(this.time * 61) * j), this.eye.z + Math.cos(this.time * 53) * j);
    this.lean = lerp(this.lean, this.view === 'balap' && !this.calm ? clamp(me.r, -1, 1) * -0.05 : 0, ease(4, dt));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.aim);
    this.camera.rotateZ(this.lean);
  }
}

const TMP = new THREE.Vector3();
const E = new THREE.Vector3();
const A = new THREE.Vector3();

/** Dark water right under a hull. */
function underside(): THREE.Mesh {
  const g = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2).scale(0.8, 1, 3.15);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#1c0d06', transparent: true, opacity: 0.42, depthWrite: false }));
  m.renderOrder = 1;
  m.layers.set(ABOVE);
  return m;
}

function obstacle(o: Obstacle, solid: THREE.Material, leafy: THREE.Material): THREE.Object3D | null {
  if (o.kind === 'tiang') return null;
  let geometry: THREE.BufferGeometry;
  if (o.kind === 'eceng') geometry = hyacinth(Math.round(o.seed * 99), o.radius);
  else {
    const b = new Builder(Math.round(o.seed * 99));
    if (o.kind === 'kayu') {
      b.tube(0.42, 0.52, 5.2, '#6b4732', { at: [0, 0.1, 0], turn: [Math.PI / 2, 0, 0], sides: 9 });
      for (const z of [-2.62, 2.62]) b.tube(0.4, 0.4, 0.06, '#d2a46c', { at: [0, 0.1, z], turn: [Math.PI / 2, 0, 0], sides: 9 });
      b.bar([0.1, 0.4, 0.8], [0.75, 1.15, 1.3], 0.17, '#5b3a2a');
      b.bar([-0.1, 0.4, -1], [-0.55, 0.95, -1.6], 0.13, '#5b3a2a');
      b.ball(0.3, '#7da143', { at: [-0.2, 0.5, 0.2], size: [1.5, 0.4, 1.8] });
    } else if (o.kind === 'feri') {
      geometry = built.ferry().rotateY(Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, solid);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    } else {
      b.within([0, 0, 0], Math.PI / 2, () => {
        b.box(21, 1.8, 6, '#5d3a34', { at: [0, 0.5, 0] });
        b.box(21.3, 0.3, 6.3, PAINT.kuning, { at: [0, 1.3, 0] });
        for (let x = -8; x <= 5; x += 1.15) for (let r = 0; r < 3; r++) b.tube(0.5, 0.5, 5.2 - r * 0.2, r % 2 ? '#a06a42' : '#8a5636', { at: [x + (r % 2) * 0.55, 1.95 + r * 0.86, 0], turn: [Math.PI / 2, 0, 0], sides: 8 });
        b.box(3, 2.4, 3.4, PAINT.putih, { at: [8.4, 2.6, 0] });
        b.box(3.1, 0.7, 3.5, '#35545e', { at: [8.4, 3, 0], glow: 1 });
        b.box(3.6, 0.2, 4, PAINT.merah, { at: [8.4, 3.9, 0] });
      });
    }
    geometry = b.build();
  }
  const mesh = new THREE.Mesh(geometry, o.kind === 'eceng' ? leafy : solid);
  mesh.castShadow = o.kind !== 'eceng';
  mesh.receiveShadow = true;
  return mesh;
}
