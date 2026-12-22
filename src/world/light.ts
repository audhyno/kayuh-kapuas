import * as THREE from 'three';
import { clamp, lerp, smooth } from '../sim/math.ts';
import { FINAL_HEADING } from '../sim/river.ts';

/**
 * The race starts in the late afternoon and ends as the sun touches the horizon.
 * The river runs north-west there, so the setting sun really stands ahead.
 */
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

const HOURS: Hour[] = [
  { at: 0, elevation: 25, top: '#2f8a9c', mid: '#8fcdbf', low: '#f8e6ae', glow: '#ffdf94', sun: '#ffe7ae', strength: 3.1, above: '#a9d6d6', below: '#a2794c', ambient: 1.75, haze: 0.0034, dusk: 0 },
  { at: 0.42, elevation: 13, top: '#2b7391', mid: '#a9c9a8', low: '#fcd583', glow: '#ffb44e', sun: '#ffce7a', strength: 3.2, above: '#9cbfcb', below: '#a0703f', ambient: 1.6, haze: 0.0037, dusk: 0 },
  { at: 0.7, elevation: 6.2, top: '#2b578a', mid: '#dfa27c', low: '#ffb250', glow: '#ff8a30', sun: '#ffa552', strength: 3.1, above: '#93a3c4', below: '#96603c', ambient: 1.5, haze: 0.004, dusk: 0.25 },
  { at: 0.9, elevation: 2.6, top: '#2a3f7c', mid: '#c9707a', low: '#ff9142', glow: '#ff5f22', sun: '#ff7f3c', strength: 2.5, above: '#7f84b8', below: '#84503f', ambient: 1.4, haze: 0.0042, dusk: 0.75 },
  { at: 1, elevation: 1.1, top: '#202f68', mid: '#a0527c', low: '#fb7a3c', glow: '#ff4a1c', sun: '#ff6330', strength: 1.7, above: '#6c70ab', below: '#6e4448', ambient: 1.35, haze: 0.0042, dusk: 1 },
  { at: 1.12, elevation: -0.7, top: '#172350', mid: '#6d4180', low: '#e8663f', glow: '#f23f22', sun: '#e8532e', strength: 0.7, above: '#5a61a0', below: '#4f3750', ambient: 1.3, haze: 0.0042, dusk: 1 },
];

/** Direction in which the sun goes down, a little left of the last straight. */
export const SUN_HEADING = FINAL_HEADING - 0.085;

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
  return c;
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

  /** Sets the hour from the progress of the race: 0 at the start, 1 on the equator. */
  set(progress: number, time: number, heading = SUN_HEADING, lift = 0) {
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
    this.ambient.intensity = lerp(x.ambient, y.ambient, t);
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
