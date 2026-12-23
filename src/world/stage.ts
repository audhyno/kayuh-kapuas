import * as THREE from 'three';
import type { Boat } from '../sim/boat.ts';
import type { FestKey } from '../sim/events.ts';
import { follow, type Run } from '../sim/ghost.ts';
import { clamp, ease, lerp, smooth, wrap } from '../sim/math.ts';
import { gap, locateObstacle, span, type Obstacle, type Pose as Place } from '../sim/obstacles.ts';
import type { Event, Race } from '../sim/race.ts';
import { LENGTH, at, course, inParit, shore, slice, useRiver, type Contact } from '../sim/river.ts';
import { Birds, Particles, Ripples, makeLamps, makeRain } from './effects.ts';
import { floating } from './floats.ts';
import { PAINT, poster } from './kit.ts';
import { Light, MOODS } from './light.ts';
import { plate } from './names.ts';
import { Sampan, TEAMS, look, type Look } from './sampan.ts';
import { makeScenery, type Scenery } from './scenery.ts';
import { makeSky } from './sky.ts';
import { Treats } from './treats.ts';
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

/** Somebody's way to race against, and how that boat looks. */
export interface Shadow {
  run: Run;
  look?: Look;
}
export type View = 'poster' | 'balap' | 'finish' | 'garasi';
const SPARKS = [['#ff5a3c', '#ffb02e'], ['#ffd876', '#fff3d2'], ['#5fe0b0', '#c8ff9a'], ['#ff8fd0', '#ffd3ec'], ['#7fb4ff', '#dce8ff']];

type Pose = Pick<Boat, 'x' | 'z' | 'h' | 'u' | 'r' | 's' | 'd' | 'since' | 'last' | 'hold' | 'held' | 'dazed' | 'rhythm' | 'gas'>;
const copy = (b: Boat): Pose => ({ x: b.x, z: b.z, h: b.h, u: b.u, r: b.r, s: b.s, d: b.d, since: b.since, last: b.last, hold: b.hold, held: b.held, dazed: b.dazed, rhythm: b.rhythm, gas: b.gas });

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 620);
  view: View = 'poster';
  calm = false;
  quality: number;
  private readonly light: Light;
  private readonly water = new Water();
  private scenery!: Scenery;
  private plants: THREE.InstancedMesh[] = [];
  private frames = 0;
  private readonly rain = makeRain(1500);
  /** River and weather that are on the stage now. */
  private course = -1;
  private weather = 0;
  private readonly small: boolean;
  private readonly sky: THREE.Mesh;
  private readonly ripples = new Ripples(520);
  private readonly bits = new Particles(2000);
  private lamps!: ReturnType<typeof makeLamps>;
  private readonly birds = new Birds();
  private readonly boats: Sampan[] = [];
  private readonly looks: string[] = [];
  private readonly shade = new THREE.Group();
  private ghosts: { boat: Sampan; run: Run; pose: Pose; name: THREE.Sprite | null }[] = [];
  private fest: FestKey | null = null;
  private nextShot = 0;
  private readonly names: (THREE.Sprite | null)[] = [];
  private readonly treats = new Treats();
  private mine: Look = look(TEAMS[0]);
  private crowdKey = '';
  private readonly solid = poster();
  private readonly leafy = poster({ sway: true, side: THREE.DoubleSide });
  private things: { mesh: THREE.Object3D; o: Obstacle; place: Place; trail: number }[] = [];
  /** Solid things that the camera has to stay out of. */
  private walls: Obstacle[] = [];
  /** Cannons along the way that have not been fired in this race. */
  private loaded: Scenery['cannons']['way'] = [];
  private wide = 0;
  private spray = 0;
  private race: Race | null = null;
  private before: Pose[] = [];
  private poses: Pose[] = [];
  private trail: number[] = [];
  private time = 0;
  private hour = 0;
  /** Direction from which the garage shows the boat, moved by a finger. */
  turn = 0;
  /** Fireworks still to come: when, and how far along the river. */
  private readonly rockets: { at: number; s: number; d: number; up: number; size?: number }[] = [];
  private squibs = false;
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
  private fov = 55;
  private width = 1;
  private height = 1;
  private readonly smoke: { p: THREE.Vector3; at: number; toward: THREE.Vector3 }[] = [];

  constructor(canvas: HTMLCanvasElement, small: boolean, first = 0, weather = 0) {
    this.quality = small ? 1 : 0;
    this.small = small;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.layers.enable(ABOVE);
    this.light = new Light(this.scene);
    this.sky = makeSky(this.renderer, small ? 2048 : 4096);
    this.scene.add(this.sky, this.water.mesh, this.ripples.mesh, this.bits.points, this.birds.mesh, this.shade, this.treats.group, this.rain);
    this.load(first, weather);
    this.applyQuality();
  }

  /** River that is built now. */
  get shown() {
    return this.course;
  }

  /** Builds another river, or only changes the weather. */
  load(index: number, weather: number) {
    this.weather = weather;
    this.rain.visible = MOODS[weather].rain > 0;
    this.birds.mesh.visible = !MOODS[weather].night && !MOODS[weather].rain;
    if (index === this.course) return;
    this.course = index;
    useRiver(index, weather);
    if (this.scenery) {
      this.scene.remove(this.scenery.group, this.lamps.points);
      this.lamps.points.geometry.dispose();
      drop(this.scenery.group);
    }
    this.scenery = makeScenery(this.small ? 0 : 1);
    this.lamps = makeLamps([...this.scenery.lamps, ...this.scenery.flies.map((p) => ({ at: p, tint: 2 }))]);
    this.scene.add(this.scenery.group, this.lamps.points);
    this.plants = this.scenery.group.children.filter((m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh && m.userData.full > 0);
    this.water.lay();
    this.race = null;
    this.clearTraffic();
    this.fresh = true;
    this.resize(this.width, this.height);
  }

  private clearTraffic() {
    for (const t of this.things) {
      this.scene.remove(t.mesh);
      drop(t.mesh);
    }
    this.things = [];
    this.crowdKey = '';
  }

  private applyQuality() {
    const q = QUALITY[this.quality];
    this.light.sun.shadow.map?.dispose();
    this.light.sun.shadow.map = null;
    this.light.shadows(q.shadow);
    this.resize(this.width, this.height);
  }

  /** Look of the player's own boat. */
  paint(mine: Look) {
    this.mine = mine;
    if (this.race) this.man(0, mine);
  }

  /** Puts a boat with this look at a seat, and keeps the one that is there when nothing changed. */
  private man(i: number, l: Look) {
    const key = JSON.stringify(l);
    if (this.looks[i] === key) return;
    this.looks[i] = key;
    if (this.boats[i]) {
      this.scene.remove(this.boats[i].group);
      this.boats[i].dispose();
    }
    this.boats[i] = new Sampan(l, i);
    this.scene.add(this.boats[i].group);
    const old = this.names[i];
    if (old) {
      this.scene.remove(old);
      old.material.map?.dispose();
      old.material.dispose();
    }
    this.names[i] = i ? plate(l) : null;
    if (this.names[i]) this.scene.add(this.names[i]!);
    if (!this.shade.children[i]) this.shade.add(underside());
  }

  /** Picture quality, 0 is best. Without a number the usual one for this device. */
  setQuality(n = this.small ? 1 : 0) {
    if (n === this.quality) return;
    this.quality = n;
    this.applyQuality();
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
    this.fov = aspect > 1.2 ? 52 : lerp(74, 52, clamp((aspect - 0.45) / 0.75, 0, 1));
    this.camera.fov = this.fov + this.wide;
    this.camera.updateProjectionMatrix();
    this.water.resize(this.width * ratio, this.height * ratio, q.mirror);
    this.bits.resize(this.height * ratio, this.fov);
    this.lamps.resize(this.height * ratio, this.fov);
  }

  /** `crew`: looks of the other boats, in the order of the race. `fest`: what is celebrated along the banks. */
  setRace(race: Race, shadows: Shadow[] = [], crew: Look[] = [], fest: FestKey | null = null) {
    this.fest = fest;
    this.nextShot = 0;
    this.load(race.setup.course, race.setup.weather);
    this.race = race;
    race.boats.forEach((_, i) => this.man(i, i ? (crew[i - 1] ?? look(TEAMS[i % TEAMS.length], { kind: 0 })) : this.mine));
    this.boats.forEach((b, i) => {
      b.group.visible = i < race.boats.length;
      if (this.names[i]) this.names[i]!.visible = false;
      this.shade.children[i].visible = i < race.boats.length;
    });
    this.before = race.boats.map(copy);
    this.poses = race.boats.map(copy);
    this.trail = race.boats.map(() => 0);
    this.fresh = true;
    this.finishTime = 0;
    this.smoke.length = 0;
    this.rockets.length = 0;
    this.squibs = false;
    this.loaded = [...this.scenery.cannons.way];
    this.treats.set(race.treats);
    // The same layout keeps its shapes from one race to the next.
    const key = `${race.setup.course}/${race.setup.layout}`;
    if (this.crowdKey !== key) {
      this.clearTraffic();
      this.crowdKey = key;
      this.things = race.obstacles.filter((o) => !o.aside && o.kind !== 'tiang').map((o) => {
        const mesh = new THREE.Mesh(floating(o), o.soft ? this.leafy : this.solid);
        mesh.castShadow = !o.soft;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        return { mesh, o, place: locateObstacle(o, 0), trail: 0 };
      });
      this.walls = race.obstacles.filter((o) => !o.soft && o.kind !== 'kayu' && o.kind !== 'tambat');
    }
    for (const g of this.ghosts) {
      this.scene.remove(g.boat.group);
      g.boat.dispose();
      if (!g.name) continue;
      this.scene.remove(g.name);
      g.name.material.map?.dispose();
      g.name.material.dispose();
    }
    // Weak phones get fewer of them.
    this.ghosts = shadows.slice(0, this.quality > 2 ? 3 : 6).map(({ run, look: l }, i) => {
      const boat = new Sampan(l ?? look(TEAMS[0]), i, true);
      const name = plate({ ...(l ?? TEAMS[0]), name: run.name, hull: '#fff3d2', trim: '#0f3a31' });
      name.visible = false;
      this.scene.add(boat.group, name);
      return { boat, run, pose: { ...copy(race.player) }, name };
    });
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

  /** How far the ghosts have come. */
  get ghostsAt(): number[] {
    return this.ghosts.map((g) => g.pose.s);
  }

  handle(events: Event[]) {
    for (const e of events) {
      if (e.type === 'kayuh') this.splash(e.boat, e.timing === 'awal' ? 4 : 8);
      else if (e.type === 'meriam') this.fire(this.scenery.cannons.start.slice((e.shot - 1) * 2, e.shot * 2));
      else if (e.type === 'benturan') {
        if (e.boat === 0) this.shake = Math.min(1, 0.3 + e.force * 0.09);
        this.splash(e.boat, 14);
      } else if (e.type === 'jeruk' || e.type === 'buaya') {
        this.treats.spot(e.index, TMP);
        const colors = e.type === 'jeruk' ? ['#ff9a2e', '#f07f13', '#ffd876'] : ['#bfe6a0', '#7fb443', '#ffffff'];
        const count = e.type === 'jeruk' ? 9 : 34;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const v = 1.6 + Math.random() * (e.type === 'jeruk' ? 1.6 : 4);
          this.bits.add('kertas', TMP, [Math.cos(a) * v, 2.6 + Math.random() * 2.4, Math.sin(a) * v], 0.6 + Math.random() * 0.3, 0.1, 0.03, colors[i % 3]);
        }
        this.ripples.add(TMP.x, TMP.z, 0.3, 2.2, 0.9, 0.9);
      } else if (e.type === 'bebas') {
        const b = this.race!.player;
        this.ripples.add(e.x, e.z, 0.6, 5, 1.2, 1);
        this.ripples.add(b.x, b.z, 0.6, 6, 1.4, 1);
        this.shake = 0;
        // Too far to swing over in one go.
        if (Math.hypot(e.x - b.x, e.z - b.z) > 12) this.fresh = true;
      } else if (e.type === 'gas') {
        this.splash(e.boat, 18);
        const p = this.poses[e.boat];
        this.ripples.add(p.x, p.z, 0.6, 5, 1.2, 1);
      } else if (e.type === 'finish' && e.boat === 0) {
        this.finishTime = this.time;
        this.view = 'finish';
        const all = this.scenery.cannons.finish;
        all.forEach((_, i) => this.smokeLater(all[(i * 5) % all.length], 0.25 + i * 0.32));
        this.paper();
        if (MOODS[this.weather].night) for (let i = 0; i < 22; i++) this.rockets.push({ at: this.time + 0.5 + i * 0.42 + Math.random() * 0.3, s: LENGTH + 46 + Math.random() * 44, d: (Math.random() - 0.5) * 74, up: 19 + Math.random() * 17 });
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
  /** Called with each rocket; `small` for a firecracker. */
  onBurst: (small: boolean) => void = () => {};
  set onThunder(call: () => void) {
    this.light.onFlash = call;
  }

  private blast(p: THREE.Vector3, to: THREE.Vector3) {
    this.bits.add('api', p, [to.x * 3, 0.6, to.z * 3], 0.2, 3, 8.5);
    for (let i = 0; i < 15; i++) {
      const v = 3 + i * 1.05;
      this.bits.add('asap', p, [to.x * v + (Math.random() - 0.5) * 3.4, 0.7 + Math.random() * 2, to.z * v + (Math.random() - 0.5) * 3.4], 2.6 + Math.random() * 2, 0.5, 2.1 + Math.random() * 2);
    }
    // Those far away only rumble.
    this.shake = Math.max(this.shake, 0.34 * smooth(120, 20, p.distanceTo(this.eye)));
    this.onBlast(p.distanceTo(this.eye));
  }

  /** One rocket opens over the river. */
  private burst(p: THREE.Vector3, size: number, colors: readonly string[]) {
    const count = Math.round(24 + 48 * Math.min(1.25, size));
    // Big ones hang in the air a little longer.
    const long = Math.max(1, size);
    for (let i = 0; i < count; i++) {
      // Evenly over a ball.
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996;
      const r = Math.sqrt(1 - y * y);
      const v = (13 + Math.random() * 3) * size;
      this.bits.add('bunga', p, [Math.cos(a) * r * v, y * v + 1, Math.sin(a) * r * v], (1.5 + Math.random() * 0.8) * long, 1.5 * size + 0.1, 0.3 * size * long + 0.05, colors[i % colors.length]);
    }
    this.bits.add('api', p, [0, 0, 0], 0.25, 4 * size, 11 * size);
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
      // Somebody was put elsewhere: do not slide there.
      if (Math.hypot(a.x - b.x, a.z - b.z) > 2.5) return p;
      p.x = lerp(a.x, b.x, mix);
      p.z = lerp(a.z, b.z, mix);
      p.h = a.h + wrap(b.h - a.h) * mix;
      p.s = lerp(a.s, b.s, mix);
      return p;
    });
    const me = this.poses[0];

    const mood = MOODS[this.weather];
    const shown = this.view === 'poster' || this.view === 'garasi';
    const target = shown ? mood.poster.hour : clamp(me.s / LENGTH, 0, 1.12);
    if (first && shown) this.hour = target;
    this.hour = this.fresh && this.view !== 'poster' ? this.hour : lerp(this.hour, target, race.phase === 'hitung' ? ease(1.5, dt) : ease(3, dt));
    this.still = first && shown ? 1 : lerp(this.still, shown ? 1 : 0, ease(1.5, dt));
    // The sun stands ahead of the last straight; behind the title it stands ahead of the start.
    const last = slice(LENGTH - 20).h + mood.side;
    this.light.set(this.weather, this.hour, this.time, last + wrap(slice(0).h + mood.poster.side - last) * this.still, mood.poster.lift * this.still, this.calm);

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
        const colors = this.boats[i].trail;
        if (colors.length && p.u > 3 && Math.hypot(p.x - this.eye.x, p.z - this.eye.z) < 60) {
          const spark = colors.length === 2 || colors[0] === '#ff9a2e';
          for (let k = 0; k < (p.gas > 0 ? 4 : 2); k++) {
            const side = (Math.random() - 0.5) * 1.5;
            TMP.set(p.x - sh * 2.7 + ch * side, 0.3 + Math.random() * 0.3, p.z + ch * 2.7 + sh * side);
            this.bits.add(spark ? 'bunga' : 'kertas', TMP, [(Math.random() - 0.5) * 1.4, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 1.4], 1.1 + Math.random() * 0.9, spark ? 0.22 : 0.12, spark ? 0.05 : 0.09, colors[k % colors.length]);
          }
        }
      }
    });

    // Spray from the bow, thicker during a burst.
    this.spray += dt * clamp((me.u - 7) * 9, 0, 40) * (me.gas > 0 ? 2.4 : 1);
    for (; this.spray > 1; this.spray--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const sh = Math.sin(me.h);
      const ch = Math.cos(me.h);
      TMP.set(me.x + sh * 2.2 + ch * side * 0.3, 0.12, me.z - ch * 2.2 + sh * side * 0.3);
      const out = side * (1 + Math.random() * 1.7);
      const on = me.u * 0.55;
      this.bits.add('air', TMP, [sh * on + ch * out, 0.9 + Math.random() * 1.5, -ch * on + sh * out], 0.6, 0.045 + Math.random() * 0.05, 0.02);
    }
    this.poses.forEach((p, i) => {
      if (!i) return;
      const name = this.names[i]!;
      const far = Math.hypot(p.x - this.eye.x, p.z - this.eye.z);
      name.visible = this.view === 'balap' && far > 7 && far < 70;
      name.position.set(p.x, 2.45 + far * 0.012, p.z);
      const size = 1 + far * 0.022;
      name.scale.set(2.3 * size, 0.575 * size, 1);
      name.material.opacity = smooth(7, 11, far) * smooth(70, 52, far);
    });

    const clock = race.time;
    this.treats.update(this.time, dt, me.s, race.taken);
    for (const w of this.loaded) {
      if (this.view !== 'balap' || me.s < w.s - 34) continue;
      this.loaded = this.loaded.filter((x) => x !== w);
      if (me.s < w.s + 10) w.mouths.forEach((p, i) => this.smoke.push({ p, at: this.time + i * 0.24, toward: w.toward }));
    }
    // Strings of firecrackers hang from the dragon gate.
    if (course.id === 'parit' && !this.squibs && this.view === 'balap' && me.s > 548) {
      this.squibs = true;
      for (let i = 0; i < 9; i++) this.rockets.push({ at: this.time + i * 0.13, s: 588, d: (i % 2 ? 1 : -1) * (6 + (i % 3) * 3.5), up: 6.2 + (i % 4) * 0.7 });
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      if (r.at > this.time) continue;
      this.rockets.splice(i, 1);
      const p = at(r.s, r.d);
      TMP.set(p.x, r.up, p.z);
      this.burst(TMP, r.size ?? (r.up < 12 ? 0.22 : 1), SPARKS[Math.floor(Math.random() * SPARKS.length)]);
      this.onBurst(r.up < 12);
    }
    if (this.fest && this.view === 'balap' && race.phase === 'jalan') this.celebrate(me);
    let swell = 0;
    for (const t of this.things) {
      const s = t.o.s + t.o.speed * clock;
      const near = s > me.s - 60 && s < me.s + 420;
      t.mesh.visible = near;
      if (!near) continue;
      const p = (t.place = locateObstacle(t.o, clock));
      t.mesh.position.set(p.x, Math.sin(this.time * 1.2 + t.o.seed * 9) * 0.05, p.z);
      t.mesh.rotation.set(0, -p.h, t.o.soft ? 0 : Math.sin(this.time * 0.9 + t.o.seed * 7) * 0.012);
      const speed = Math.hypot(p.vx, p.vz);
      if (speed < 1.2 || race.phase === 'hitung') continue;
      swell = Math.max(swell, smooth(17, 5, Math.hypot(p.x - me.x, p.z - me.z)) * (t.o.wide > 1 ? 1 : 0.5));
      t.trail += speed * dt;
      if (t.trail < 1.3) continue;
      t.trail = 0;
      const go = Math.atan2(p.vx, -p.vz);
      const long = t.o.kind === 'feri' ? t.o.wide : t.o.long;
      const wide = t.o.kind === 'feri' ? t.o.long : t.o.wide;
      const sh = Math.sin(go);
      const ch = Math.cos(go);
      this.ripples.add(p.x + sh * long * 0.7, p.z - ch * long * 0.7, 0.7 + wide * 0.8, 4 + wide * 2.6, 3.4, 0.62, go);
      this.ripples.add(p.x - sh * long, p.z + ch * long, 0.5 + wide * 0.4, 2.4 + wide, 1.6, 0.5, go);
    }
    this.boats[0].swell = lerp(this.boats[0].swell, this.calm ? 0 : swell, ease(2, dt));

    for (const g of this.ghosts) {
      const f = follow(g.run, Math.max(0, clock));
      const f2 = follow(g.run, Math.max(0, clock) + 0.25);
      const p = at(f.s, f.d);
      const q = at(f2.s, f2.d);
      const speed = Math.hypot(q.x - p.x, q.z - p.z) * 4;
      const beat = this.time % 1.12;
      Object.assign(g.pose, { x: p.x, z: p.z, s: f.s, d: f.d, h: speed > 0.5 ? Math.atan2(q.x - p.x, -(q.z - p.z)) : p.h, u: speed, since: beat % 0.56, last: beat < 0.56 ? 1 : -1, hold: 0, held: 0, dazed: 0, r: 0, gas: 0 });
      const far = Math.hypot(p.x - this.eye.x, p.z - this.eye.z);
      g.boat.group.visible = !shown && race.phase !== 'hitung' && far < 260;
      if (g.boat.group.visible) g.boat.update(g.pose, this.time, dt);
      if (!g.name) continue;
      g.name.visible = this.view === 'balap' && race.phase === 'jalan' && far > 9 && far < 80;
      g.name.position.set(p.x, 2.45 + far * 0.012, p.z);
      const size = 0.85 + far * 0.02;
      g.name.scale.set(2.3 * size, 0.575 * size, 1);
      g.name.material.opacity = 0.85 * smooth(9, 13, far) * smooth(80, 60, far);
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      if (this.smoke[i].at > this.time) continue;
      this.blast(this.smoke[i].p, this.smoke[i].toward);
      this.smoke.splice(i, 1);
    }

    this.nowShift.lerp(this.wantShift, first ? 1 : ease(4, dt));
    this.camera.setViewOffset(this.width, this.height, -this.nowShift.x * this.width, this.nowShift.y * this.height, this.width, this.height);
    this.moveCamera(me, dt);
    if (first || this.frames++ % 8 === 0) this.thin();
    const c = slice(me.s + 40);
    this.birds.update(this.time, c.x, c.z, c.h);
    this.light.follow(lerp(me.x, slice(me.s + 34).x, 0.95), lerp(me.z, slice(me.s + 34).z, 0.95));
    this.sky.position.copy(this.camera.position);
    this.water.reflect(this.renderer, this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  /** What the people on the banks set off during a feast. */
  private celebrate(me: Pose) {
    if (this.time < this.nextShot || LENGTH - me.s < 30) return;
    const any = Math.random;
    const side = any() < 0.5 ? -1 : 1;
    if (this.fest === 'akhir-tahun') {
      // Small salvos, near enough to fill the sky over the river and its reflection.
      this.nextShot = this.time + 1.5 + any() * 1.3;
      const s = me.s + 85 + any() * 45;
      for (let i = 0; i < 4; i++) this.rockets.push({ at: this.time + i * 0.42 + any() * 0.2, s: s + i * 10, d: side * (i - 1.5) * (9 + any() * 5) + (any() - 0.5) * 6, up: 15 + any() * 8, size: 1.25 + any() * 0.55 });
    } else if (this.fest === 'cap-go-meh') {
      // A string of firecrackers goes off, one after the other.
      this.nextShot = this.time + 2.4 + any() * 1.6;
      const s = me.s + 24 + any() * 16;
      const edge = side < 0 ? -slice(s).left : slice(s).right;
      for (let i = 0; i < 12; i++) this.rockets.push({ at: this.time + i * 0.11, s: s + i * 0.9, d: edge - side * 1.2, up: 5.8 - i * 0.32, size: 0.3 });
    } else if (this.fest === 'meriam-karbit') {
      // Kampungs on both banks answer each other.
      this.nextShot = this.time + 1.7 + any() * 1.5;
      const s = me.s + 26 + any() * 30;
      for (const [way, wait] of [[side, 0], [-side, 0.55 + any() * 0.4]] as const) {
        const e = slice(s);
        const from = at(s, way < 0 ? -e.left - 1.4 : e.right + 1.4);
        const to = at(s, 0);
        const p = new THREE.Vector3(from.x, 2.1, from.z);
        this.smoke.push({ p, at: this.time + wait, toward: new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize() });
      }
    } else {
      // Daylight: paper from the crowd instead of fire.
      this.nextShot = this.time + 4 + any() * 3;
      const s = me.s + 26;
      const edge = side < 0 ? -slice(s).left : slice(s).right;
      for (let i = 0; i < 34; i++) {
        const p = at(s + any() * 10, edge - side * any() * 5);
        TMP.set(p.x, 5 + any() * 3, p.z);
        this.bits.add('kertas', TMP, [(any() - 0.5) * 4, 1 + any() * 3, (any() - 0.5) * 4], 3.5 + any() * 2, 0.2, 0.2, [PAINT.kuning, PAINT.merah, PAINT.putih, PAINT.hijau][i % 4]);
      }
    }
  }

  /** Draws fewer plants the farther away they stand, and the slower the device is. */
  private thin() {
    const [near, least] = this.quality < 1 ? [150, 0.6] : this.quality < 2 ? [50, 0.36] : [30, 0.2];
    for (const m of this.plants) {
      const far = m.boundingSphere!.center.distanceTo(this.eye) - 70;
      const part = lerp(1, least, smooth(near, near + 230, far));
      m.count = Math.max(1, Math.ceil(m.userData.full * part));
    }
  }

  /** Moves the camera out of houses, quays and ships. */
  private keepClear(eye: THREE.Vector3, s: number) {
    for (let i = 0; i < 2; i++) {
      for (const o of this.walls) {
        if (Math.abs(o.s + o.speed * this.race!.time - s) > span(o) + 14) continue;
        const over = -gap(o, locateObstacle(o, this.race!.time), eye.x, eye.z, 1.1, OUT);
        if (over <= 0) continue;
        eye.x += OUT.nx * over;
        eye.z += OUT.nz * over;
      }
      const land = shore(eye.x, eye.z, s, 0.9);
      if (!land) continue;
      eye.x += land.nx * land.depth;
      eye.z += land.nz * land.depth;
    }
  }

  private moveCamera(me: Pose, dt: number) {
    const tall = clamp((1.2 - this.camera.aspect) / 0.75, 0, 1);
    const eye = E;
    const aim = A;
    let rate = 7;
    if (this.view === 'garasi') {
      // Close beside the boat, with room to turn around it.
      const h = me.h + 2.45 + this.turn + (this.calm ? 0 : Math.sin(this.time * 0.22) * 0.12);
      const far = lerp(5.6, 7.4, tall);
      eye.set(me.x + Math.sin(h) * far, 1.75, me.z - Math.cos(h) * far);
      aim.set(me.x, 0.62, me.z);
      rate = 5;
    } else if (this.view === 'poster') {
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
      // Lower where footbridges cross the water.
      const low = course.gertak.length > 0;
      eye.set(me.x - sh * back, inParit(me.s, me.d) ? 2.5 : low ? lerp(2.5, 2.95, tall) : lerp(2.85, 3.7, tall), me.z + ch * back);
      this.keepClear(eye, me.s);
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
    if (this.view === 'balap') this.keepClear(this.eye, me.s);
    // A burst opens the view, which makes everything rush past.
    this.wide = lerp(this.wide, this.view === 'balap' && !this.calm ? (me.gas > 0 ? 9 : clamp(me.u - 8, 0, 3)) : 0, ease(me.gas > 0 ? 5 : 2, dt));
    if (Math.abs(this.camera.fov - this.fov - this.wide) > 0.05) {
      this.camera.fov = this.fov + this.wide;
      this.camera.updateProjectionMatrix();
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

/** Frees the memory of everything below, except for shared paint. */
function drop(o: THREE.Object3D) {
  o.traverse((m) => {
    if (m instanceof THREE.InstancedMesh) m.dispose();
    if (m instanceof THREE.Mesh) m.geometry.dispose();
  });
}

const TMP = new THREE.Vector3();
const E = new THREE.Vector3();
const A = new THREE.Vector3();

const OUT: Contact = { nx: 0, nz: 0, depth: 0 };

/** Soft dark water around a hull. */
function underside(): THREE.Mesh {
  const g = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2).scale(0.92, 1, 3.3);
  const n = g.getAttribute('position').count;
  const color = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) color.set([0.1, 0.05, 0.03, i ? 0 : 0.85], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  m.renderOrder = 1;
  m.layers.set(ABOVE);
  return m;
}
