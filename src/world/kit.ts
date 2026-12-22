import * as THREE from 'three';
import { random } from '../sim/math.ts';
import { SKY_GLSL, sky } from './light.ts';

interface PosterOptions {
  /** Leaves and flags move in the wind. */
  sway?: boolean;
  /** People on the bank jump. */
  jump?: boolean;
  side?: THREE.Side;
  /** Draws every point at its full size but lets the picture through in a fine raster. */
  ghost?: boolean;
  /** Same raster, but stepless: 1 is solid. */
  solid?: { value: number };
  /** Lettering and patterns. */
  map?: THREE.Texture | null;
  /** Glowing parts keep their own color, like a sign with a lamp on it, instead of lighting up like a window. */
  lit?: boolean;
}

/**
 * One paint for everything that is not water or sky: flat areas of light and shade like on a
 * printed travel poster, lamps that turn on at dusk, and haze that takes the color of the sky.
 */
export function poster({ sway = false, jump = false, side = THREE.FrontSide, ghost = false, solid, map = null, lit = false }: PosterOptions = {}): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, side, map });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sky, solid ? { uSolid: solid } : {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float glow;\nattribute float sway;\nuniform float uTime;\nvarying float vGlow;\nvarying vec3 vWorld;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlow = glow;
        ${sway || jump ? `
        #ifdef USE_INSTANCING
          vec3 origin = instanceMatrix[3].xyz;
        #else
          vec3 origin = position;
        #endif` : ''}
        ${sway ? `
        float gust = sin(uTime * 1.3 + origin.x * 0.09 + origin.z * 0.07) * 0.6 + sin(uTime * 2.9 + origin.x * 0.4 + position.y) * 0.25;
        transformed.x += gust * sway * 0.34;
        transformed.z += cos(uTime * 1.1 + origin.z * 0.11) * sway * 0.2;
        transformed.y += sin(uTime * 2.3 + position.x * 1.7 + origin.x) * sway * 0.05;` : ''}
        ${jump ? `transformed.y += abs(sin(uTime * (4.0 + fract(origin.x * 7.3) * 2.5) + origin.z * 3.0)) * 0.34 * step(0.35, fract(origin.x * 3.7 + origin.z));
        transformed.x += sin(uTime * 6.0 + origin.x * 9.0) * sway * 0.3;` : ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 placed = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
        #endif
        vWorld = (modelMatrix * placed).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vGlow;\nvarying vec3 vWorld;\n${solid ? 'uniform float uSolid;' : ''}\n${SKY_GLSL}`)
      .replace(
        '#include <gradientmap_pars_fragment>',
        `vec3 getGradientIrradiance(vec3 n, vec3 l) {
          float d = dot(n, l);
          return vec3(smoothstep(-0.03, 0.07, d) * 0.6 + smoothstep(0.42, 0.52, d) * 0.4);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Low sun shines through leaves and along edges.
        vec3 look = normalize(vWorld - cameraPosition);
        float rim = pow(max(dot(look, uSun), 0.0), 4.0) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
        outgoingLight += diffuseColor.rgb * uSunColor * rim * uSunLight * 0.32;
        outgoingLight = mix(outgoingLight, ${lit ? 'diffuseColor.rgb * 1.05' : 'vec3(1.0, 0.62, 0.22) * 1.7'}, vGlow * uDusk);
        outgoingLight = withHaze(outgoingLight, vWorld, cameraPosition);
        ${ghost ? 'if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5) discard; outgoingLight = mix(outgoingLight, vec3(0.95, 1.0, 0.92), 0.6);' : ''}
        ${solid ? 'if (uSolid < 0.99 && fract(dot(floor(gl_FragCoord.xy), vec2(0.7548777, 0.5698403))) > uSolid) discard;' : ''}
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `poster-${sway}-${jump}-${ghost}-${!!solid}-${lit}`;
  return m;
}

export interface Paint {
  at?: [number, number, number];
  turn?: [number, number, number];
  size?: [number, number, number] | number;
  glow?: number;
  /** Movement in the wind: a fixed amount, or by height above the ground. */
  sway?: number | ((x: number, y: number, z: number) => number);
  /** Keep rounded shading instead of flat faces. */
  round?: boolean;
  /** Random difference in brightness. */
  vary?: number;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const cache = new Map<string, THREE.BufferGeometry>();
const keep = (key: string, make: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
};

/** Collects painted shapes into one geometry, so that a whole village is a single draw. */
export class Builder {
  private position: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private glow: number[] = [];
  private sway: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private rnd: () => number;

  constructor(seed = 5) {
    this.rnd = random(seed);
  }

  get empty() {
    return this.position.length === 0;
  }

  /** Everything added inside `draw` is placed relative to the given spot. */
  within(at: [number, number, number], turn: number, draw: () => void, size = 1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(size, size, size));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    draw();
    this.stack.pop();
  }

  /** The same with any placement, such as a spot on the bank. */
  on(place: THREE.Matrix4, draw: () => void) {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(place));
    draw();
    this.stack.pop();
  }

  add(geometry: THREE.BufferGeometry, paint: THREE.ColorRepresentation, o: Paint = {}): this {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn ?? [0, 0, 0]))),
      typeof o.size === 'number' ? new THREE.Vector3(o.size, o.size, o.size) : new THREE.Vector3(...(o.size ?? [1, 1, 1])),
    );
    const m = this.stack[this.stack.length - 1].clone().multiply(local);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const c = new THREE.Color(paint);
    const vary = o.vary ?? 0.05;
    c.multiplyScalar(1 + (this.rnd() - 0.5) * 2 * vary);
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    const own = geometry.getAttribute('color');
    const index = geometry.getIndex();
    const count = index ? index.count : p.count;
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const q = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    for (let i = 0; i < count; i += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      ids.forEach((id, k) => v[k].fromBufferAttribute(p, id));
      const sways = v.map((w) => (typeof o.sway === 'function' ? o.sway(w.x, w.y, w.z) : (o.sway ?? 0)));
      v.forEach((w) => w.applyMatrix4(m));
      e1.subVectors(v[1], v[0]);
      e2.subVectors(v[2], v[0]);
      e1.cross(e2).normalize();
      for (let k = 0; k < 3; k++) {
        this.position.push(v[k].x, v[k].y, v[k].z);
        if (o.round && n) {
          q.fromBufferAttribute(n, ids[k]).applyMatrix3(nm).normalize();
          this.normal.push(q.x, q.y, q.z);
        } else this.normal.push(e1.x, e1.y, e1.z);
        if (own) this.color.push(c.r * own.getX(ids[k]), c.g * own.getY(ids[k]), c.b * own.getZ(ids[k]));
        else this.color.push(c.r, c.g, c.b);
        this.glow.push(o.glow ?? 0);
        this.sway.push(sways[k]);
      }
    }
    return this;
  }

  box(w: number, h: number, d: number, paint: THREE.ColorRepresentation, o: Paint = {}) {
    return this.add(BOX, paint, { ...o, size: [w, h, d] });
  }

  /** Cylinder or cone standing on its middle. */
  tube(top: number, bottom: number, h: number, paint: THREE.ColorRepresentation, o: Paint & { sides?: number } = {}) {
    const sides = o.sides ?? 8;
    const g = keep(`t${top}/${bottom}/${h}/${sides}`, () => new THREE.CylinderGeometry(top, bottom, h, sides));
    return this.add(g, paint, { round: sides > 7, ...o });
  }

  ball(r: number, paint: THREE.ColorRepresentation, o: Paint & { detail?: number } = {}) {
    const g = keep(`b${o.detail ?? 1}`, () => new THREE.IcosahedronGeometry(1, o.detail ?? 1));
    const s = typeof o.size === 'object' ? o.size : ([1, 1, 1] as const);
    return this.add(g, paint, { round: true, ...o, size: [s[0] * r, s[1] * r, s[2] * r] });
  }

  /** Straight bar between two points. */
  bar(a: [number, number, number], b: [number, number, number], width: number, paint: THREE.ColorRepresentation, o: Paint & { depth?: number } = {}) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const dir = to.clone().sub(from);
    const len = dir.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
    return this.add(BOX, paint, { ...o, at: from.add(to).multiplyScalar(0.5).toArray(), turn: [e.x, e.y, e.z], size: [width, len, o.depth ?? width] });
  }

  /** Roof with a ridge along x. `hip` pulls the ends of the ridge inwards. */
  roof(w: number, h: number, d: number, paint: THREE.ColorRepresentation, o: Paint & { hip?: number } = {}) {
    const hip = o.hip ?? 0;
    const g = keep(`r${hip}`, () => shape([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5 + hip, 1, 0], [0.5 - hip, 1, 0]], [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4], [0, 3, 2], [0, 2, 1]]));
    return this.add(g, paint, { ...o, size: [w, h, d] });
  }

  /** Flat-topped pyramid. */
  skirt(bottom: [number, number], top: [number, number], h: number, paint: THREE.ColorRepresentation, o: Paint = {}) {
    const [a, b] = [bottom[0] / 2, bottom[1] / 2];
    const [c, d] = [top[0] / 2, top[1] / 2];
    const g = shape([[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b], [-c, h, d], [c, h, d], [c, h, -d], [-c, h, -d]], [[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7], [4, 5, 6], [4, 6, 7], [0, 3, 2], [0, 2, 1]]);
    return this.add(g, paint, o);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

export function shape(points: [number, number, number][], faces: [number, number, number][]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setIndex(faces.flat());
  g.computeVertexNormals();
  return g;
}

/** Colors of the picture: palace yellow, window-frame green, ironwood shingle, river tea. */
export const PAINT = {
  kuning: '#f2b632',
  gading: '#f6e3b4',
  hijau: '#1f7a56',
  hijauTua: '#12463c',
  toska: '#2f9c94',
  sirap: '#5b3b3c',
  kayu: '#8a5a3a',
  kayuTua: '#4c3230',
  seng: '#b0533a',
  sengBiru: '#4f7f98',
  sengPucat: '#b9b8a6',
  merah: '#c7362a',
  tanah: '#7b5a3c',
  lumpur: '#5f4634',
  beton: '#c9bfa9',
  daun: '#4f8a3f',
  daunTerang: '#8fb046',
  daunTua: '#1f5a43',
  nipah: '#3f7f45',
  putih: '#f3ecd8',
  biru: '#2c5f86',
};
