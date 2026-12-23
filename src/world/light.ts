import * as THREE from 'three';
import { clamp, lerp, smooth } from '../sim/math.ts';

interface Hour {
  at: number;
  elevation: number;
  top: string;
  mid: string;
  low: string;
  glow: string;
  sun: string;
  strength: number;
  above: string;
  below: string;
  ambient: number;
  haze: number;
  dusk: number;
}

/** The race starts in the late afternoon and ends as the sun touches the horizon, straight ahead. */
const SENJA: Hour[] = [
  { at: 0, elevation: 25, top: '#2f8a9c', mid: '#8fcdbf', low: '#f8e6ae', glow: '#ffdf94', sun: '#ffe7ae', strength: 3.1, above: '#a9d6d6', below: '#a2794c', ambient: 1.75, haze: 0.0034, dusk: 0 },
  { at: 0.42, elevation: 13, top: '#2b7391', mid: '#a9c9a8', low: '#fcd583', glow: '#ffb44e', sun: '#ffce7a', strength: 3.2, above: '#9cbfcb', below: '#a0703f', ambient: 1.6, haze: 0.0037, dusk: 0 },
  { at: 0.7, elevation: 6.2, top: '#2b578a', mid: '#dfa27c', low: '#ffb250', glow: '#ff8a30', sun: '#ffa552', strength: 3.1, above: '#93a3c4', below: '#96603c', ambient: 1.5, haze: 0.004, dusk: 0.25 },
  { at: 0.9, elevation: 2.6, top: '#2a3f7c', mid: '#c9707a', low: '#ff9142', glow: '#ff5f22', sun: '#ff7f3c', strength: 2.5, above: '#7f84b8', below: '#84503f', ambient: 1.4, haze: 0.0042, dusk: 0.75 },
  { at: 1, elevation: 1.1, top: '#202f68', mid: '#a0527c', low: '#fb7a3c', glow: '#ff4a1c', sun: '#ff6330', strength: 1.7, above: '#6c70ab', below: '#6e4448', ambient: 1.35, haze: 0.0042, dusk: 1 },
  { at: 1.12, elevation: -0.7, top: '#172350', mid: '#6d4180', low: '#e8663f', glow: '#f23f22', sun: '#e8532e', strength: 0.7, above: '#5a61a0', below: '#4f3750', ambient: 1.3, haze: 0.0042, dusk: 1 },
];

/** Mist lies on the river at sunrise and lifts a little on the way. */
const PAGI: Hour[] = [
  { at: 0, elevation: 5, top: '#4f8fa8', mid: '#b9cfc4', low: '#ffd9b0', glow: '#ffb27a', sun: '#ffc48a', strength: 2.3, above: '#b4cbd6', below: '#8d7a5e', ambient: 1.9, haze: 0.0072, dusk: 0.3 },
  { at: 0.4, elevation: 11, top: '#4b9db3', mid: '#bfdccb', low: '#ffe6b8', glow: '#ffd08c', sun: '#ffdca0', strength: 2.8, above: '#b9d6dc', below: '#9a8258', ambient: 1.85, haze: 0.0061, dusk: 0 },
  { at: 1, elevation: 21, top: '#3c9bb8', mid: '#a5d9d2', low: '#fff0c8', glow: '#ffe6a8', sun: '#fff0c4', strength: 3.2, above: '#b3dbe0', below: '#a3875a', ambient: 1.8, haze: 0.0046, dusk: 0 },
  { at: 1.12, elevation: 22, top: '#3c9bb8', mid: '#a5d9d2', low: '#fff0c8', glow: '#ffe6a8', sun: '#fff0c4', strength: 3.2, above: '#b3dbe0', below: '#a3875a', ambient: 1.8, haze: 0.0044, dusk: 0 },
];

/** Tropical rain: low clouds, green light, lamps on. It clears up towards the finish. */
const HUJAN: Hour[] = [
  { at: 0, elevation: 38, top: '#3f5f68', mid: '#6f8f8e', low: '#a9bcae', glow: '#b9c7ae', sun: '#d8e2cf', strength: 0.95, above: '#9db7ba', below: '#6f6a52', ambient: 1.95, haze: 0.0058, dusk: 0.55 },
  { at: 0.6, elevation: 34, top: '#385660', mid: '#64868a', low: '#9db3ab', glow: '#b3c2a6', sun: '#d2dcc6', strength: 0.85, above: '#94b0b6', below: '#6a654e', ambient: 1.95, haze: 0.0064, dusk: 0.7 },
  { at: 1, elevation: 16, top: '#40626f', mid: '#8a9f98', low: '#dcc9a0', glow: '#ffcf86', sun: '#ffe0a4', strength: 1.7, above: '#9fb6bb', below: '#7c6a4c', ambient: 1.85, haze: 0.005, dusk: 0.6 },
  { at: 1.12, elevation: 15, top: '#40626f', mid: '#8a9f98', low: '#dcc9a0', glow: '#ffcf86', sun: '#ffe0a4', strength: 1.8, above: '#9fb6bb', below: '#7c6a4c', ambient: 1.85, haze: 0.0048, dusk: 0.6 },
];

/** A clear night with a full moon. */
const MALAM: Hour[] = [
  { at: 0, elevation: 17, top: '#0b1a3e', mid: '#1f3a69', low: '#54588c', glow: '#8b7fae', sun: '#c3d2ff', strength: 1.5, above: '#6277b8', below: '#4a3a4e', ambient: 1.85, haze: 0.0038, dusk: 1 },
  { at: 1, elevation: 23, top: '#081536', mid: '#1a3360', low: '#494f85', glow: '#7d78ab', sun: '#cbd8ff', strength: 1.6, above: '#5c72b4', below: '#463850', ambient: 1.85, haze: 0.0036, dusk: 1 },
  { at: 1.12, elevation: 23, top: '#081536', mid: '#1a3360', low: '#494f85', glow: '#7d78ab', sun: '#cbd8ff', strength: 1.6, above: '#5c72b4', below: '#463850', ambient: 1.85, haze: 0.0036, dusk: 1 },
];

/** The sun stands straight above the equator: hard light, and shadows that hide under their things. */
const TERIK: Hour[] = [
  { at: 0, elevation: 79, top: '#1784b4', mid: '#74c8d8', low: '#e4f2dc', glow: '#fff6d2', sun: '#fffbe6', strength: 3.9, above: '#b8e2ea', below: '#a88b58', ambient: 1.7, haze: 0.0028, dusk: 0 },
  { at: 1, elevation: 87, top: '#107db2', mid: '#62c0d6', low: '#e0f1de', glow: '#fff8dc', sun: '#fffdf0', strength: 4.1, above: '#b4e2ec', below: '#ac8f5a', ambient: 1.7, haze: 0.0026, dusk: 0 },
  { at: 1.12, elevation: 87.5, top: '#107db2', mid: '#62c0d6', low: '#e0f1de', glow: '#fff8dc', sun: '#fffdf0', strength: 4.1, above: '#b4e2ec', below: '#ac8f5a', ambient: 1.7, haze: 0.0026, dusk: 0 },
];

/** `side`: how far the sun or moon stands from the last straight. `poster`: hour, side and height of it behind the title. */
interface Mood {
  hours: Hour[];
  side: number;
  poster: { hour: number; side: number; lift: number };
  night: number;
  rain: number;
}
/** In the order of WEATHERS. */
export const MOODS: Mood[] = [
  { hours: SENJA, side: -0.085, poster: { hour: 0.72, side: -0.13, lift: 2.4 }, night: 0, rain: 0 },
  { hours: PAGI, side: 0.5, poster: { hour: 0.12, side: -0.16, lift: 3 }, night: 0, rain: 0 },
  { hours: HUJAN, side: 0.3, poster: { hour: 0.3, side: 0.5, lift: 0 }, night: 0, rain: 1 },
  { hours: MALAM, side: 0.16, poster: { hour: 0.2, side: -0.17, lift: -2 }, night: 1, rain: 0 },
  { hours: TERIK, side: 0.1, poster: { hour: 0.4, side: -0.1, lift: 0 }, night: 0, rain: 0 },
];

const color = (v = '#000') => ({ value: new THREE.Color(v) });

/** Shared by every material, so the whole picture changes its light at once. */
export const sky = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uTop: color(),
  uMid: color(),
  uLow: color(),
  uGlow: color(),
  uSunColor: color(),
  uSunLight: { value: 1 },
  uHaze: { value: 0.003 },
  uDusk: { value: 0 },
  /** 1 when the moon shines instead of the sun. */
  uNight: { value: 0 },
  uRain: { value: 0 },
  /** Lightning. */
  uFlash: { value: 0 },
};

export const SKY_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uGlow;
uniform vec3 uSunColor;
uniform float uSunLight;
uniform float uHaze;
uniform float uDusk;
uniform float uNight;
uniform float uRain;
uniform float uFlash;

vec3 skyColor(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.2, y));
  c = mix(c, uTop, smoothstep(0.14, 0.62, y));
  vec2 f = normalize(dir.xz + vec2(1e-5));
  vec2 g = normalize(uSun.xz + vec2(1e-5));
  float side = max(dot(f, g), 0.0);
  c = mix(c, uGlow, pow(side, 5.0) * exp(-y * 6.5) * 0.85);
  // The sky opposite of the sun turns cooler.
  c = mix(c, mix(uMid, uTop, 0.45), (1.0 - smoothstep(-0.9, 0.35, dot(f, g))) * 0.45 * exp(-y * 3.0));
  return c + vec3(0.34, 0.4, 0.5) * uFlash;
}

vec3 withHaze(vec3 c, vec3 world, vec3 eye) {
  vec3 ray = world - eye;
  float dist = length(ray);
  vec3 dir = ray / max(dist, 0.001);
  // Mist lies on the water and thins out above.
  float low = exp(-max(world.y, 0.0) * 0.05);
  float amount = 1.0 - exp(-pow(dist * uHaze * mix(0.62, 1.0, low), 1.45));
  vec3 far = skyColor(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.5 + 0.015, dir.z)));
  return mix(c, far, clamp(amount, 0.0, 1.0));
}
`;

const a = new THREE.Color();
const b = new THREE.Color();
const mix = (out: THREE.Color, from: string, to: string, t: number) => out.copy(a.set(from)).lerp(b.set(to), t);

export class Light {
  readonly sun = new THREE.DirectionalLight('#fff', 1);
  readonly ambient = new THREE.HemisphereLight('#fff', '#fff', 1);
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly center = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.sun, this.sun.target, this.ambient);
  }

  shadows(size: number) {
    const s = this.sun.shadow;
    // Turning shadows off for real would make the browser prepare every material again, right in the middle of a race.
    s.intensity = size ? 1 : 0;
    s.autoUpdate = size > 0;
    this.sun.castShadow = true;
    if (!size) return;
    s.mapSize.set(size, size);
    s.bias = -0.0006;
    s.normalBias = 0.06;
    s.radius = 1.6;
    const c = s.camera;
    c.left = -78;
    c.right = 78;
    c.top = 60;
    c.bottom = -40;
    c.near = 1;
    c.far = 420;
    c.updateProjectionMatrix();
  }

  private flash = 0;
  private nextFlash = 0;
  /** Called when lightning strikes, so that thunder can follow. */
  onFlash: () => void = () => {};

  /** Sets the hour from the progress of the race: 0 at the start, 1 at the finish. */
  set(weather: number, progress: number, time: number, heading: number, lift = 0, calm = false) {
    const mood = MOODS[weather];
    const HOURS = mood.hours;
    sky.uNight.value = mood.night;
    sky.uRain.value = mood.rain;
    if (mood.rain && time > this.nextFlash) {
      if (this.nextFlash) {
        this.flash = time;
        this.onFlash();
      }
      this.nextFlash = time + 9 + Math.random() * 14;
    }
    // A soft glow in the clouds, never a hard flicker.
    const since = time - this.flash;
    sky.uFlash.value = mood.rain && this.flash && since < 1.4 && !calm ? Math.min(1, since * 7) * Math.exp(-since * 3.4) * 0.75 : 0;
    const p = clamp(progress, 0, HOURS[HOURS.length - 1].at);
    let i = 0;
    while (i < HOURS.length - 2 && p > HOURS[i + 1].at) i++;
    const x = HOURS[i];
    const y = HOURS[i + 1];
    const t = smooth(x.at, y.at, p) * 0.4 + ((p - x.at) / (y.at - x.at)) * 0.6;
    sky.uTime.value = time;
    mix(sky.uTop.value, x.top, y.top, t);
    mix(sky.uMid.value, x.mid, y.mid, t);
    mix(sky.uLow.value, x.low, y.low, t);
    mix(sky.uGlow.value, x.glow, y.glow, t);
    mix(sky.uSunColor.value, x.sun, y.sun, t);
    sky.uHaze.value = lerp(x.haze, y.haze, t);
    sky.uDusk.value = lerp(x.dusk, y.dusk, t);
    sky.uSunLight.value = lerp(x.strength, y.strength, t);
    const e = ((lerp(x.elevation, y.elevation, t) + lift) * Math.PI) / 180;
    sky.uSun.value.set(Math.sin(heading) * Math.cos(e), Math.sin(e), -Math.cos(heading) * Math.cos(e));
    this.sun.color.copy(sky.uSunColor.value);
    this.sun.intensity = sky.uSunLight.value;
    mix(this.ambient.color, x.above, y.above, t);
    mix(this.ambient.groundColor, x.below, y.below, t);
    this.ambient.intensity = lerp(x.ambient, y.ambient, t) + sky.uFlash.value * 1.6;
  }

  /** Keeps the shadows around what the camera sees, in steps of whole texels so they do not crawl. */
  follow(x: number, z: number) {
    if (!this.sun.castShadow) return;
    const dir = a3.copy(sky.uSun.value);
    // A sun below four degrees would stretch shadows over the whole map.
    dir.y = Math.max(dir.y, 0.09);
    dir.normalize();
    this.right.set(0, 1, 0).cross(dir).normalize();
    this.up.copy(dir).cross(this.right);
    const texel = 156 / this.sun.shadow.mapSize.x;
    this.center.set(x, 0, z);
    const r = this.center.dot(this.right);
    const u = this.center.dot(this.up);
    this.center.addScaledVector(this.right, Math.round(r / texel) * texel - r).addScaledVector(this.up, Math.round(u / texel) * texel - u);
    this.sun.target.position.copy(this.center);
    this.sun.position.copy(this.center).addScaledVector(dir, 210);
    this.sun.target.updateMatrixWorld();
  }
}
const a3 = new THREE.Vector3();
