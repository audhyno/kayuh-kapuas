import * as THREE from 'three';
import { ABOVE } from './water.ts';
import { SKY_GLSL, sky } from './light.ts';

/** Rings on the water. Many of them behind a moving hull add up to a wake, as on a real river. */
export class Ripples {
  readonly mesh: THREE.InstancedMesh;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly life: THREE.InstancedBufferAttribute;
  private next = 0;
  private readonly count: number;

  constructor(count: number) {
    this.count = count;
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.life = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-99), 4).setUsage(THREE.DynamicDrawUsage);
    plane.setAttribute('place', this.place);
    plane.setAttribute('life', this.life);
    const material = new THREE.ShaderMaterial({
      uniforms: sky,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 place; // x, z, start size, end size
        attribute vec4 life;  // birth, seconds, strength, seed; from 10 on a wake with its heading
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorld;
        varying vec3 vLife;
        void main() {
          float t = clamp((uTime - life.x) / life.y, 0.0, 1.0);
          float size = mix(place.z, place.w, 1.0 - (1.0 - t) * (1.0 - t));
          vUv = position.xz;
          vLife = vec3(t, life.z * step(0.0001, 1.0 - t), life.w);
          vWorld = vec3(place.x, 0.025, place.y) + position * size;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vWorld;
        varying vec3 vLife;
        ${SKY_GLSL}
        void main() {
          float r = length(vUv);
          float a = atan(vUv.y, vUv.x);
          float t = vLife.x;
          if (vLife.z < 10.0) r += sin(a * 5.0 + vLife.z * 9.0) * 0.022 + sin(a * 11.0 + vLife.z * 23.0) * 0.012;
          float w = mix(0.085, 0.016, t);
          float ring = 1.0 - smoothstep(w * 0.55, w, abs(r - 0.84 + w));
          float inner = (1.0 - smoothstep(w * 0.4, w * 0.7, abs(r - 0.52))) * 0.5 * (1.0 - t);
          if (vLife.z >= 10.0) {
            // A moving hull only leaves the two arms of its wake.
            float h = vLife.z - 14.0;
            float across = abs(vUv.x * cos(h) + vUv.y * sin(h)) / max(r, 0.001);
            float ahead = (vUv.x * sin(h) - vUv.y * cos(h)) / max(r, 0.001);
            ring *= smoothstep(0.62, 0.95, across) * smoothstep(-0.75, -0.1, ahead);
            inner = 0.0;
          }
          // Rings break up as they fade.
          float gap = smoothstep(t * 1.5 - 0.6, t * 1.5 - 0.1, 0.5 + 0.5 * sin(a * 3.0 + vLife.z * 31.0));
          float near = smoothstep(2.0, 10.0, distance(vWorld, cameraPosition));
          float alpha = max(ring, inner) * gap * (1.0 - t) * vLife.y * near;
          if (alpha < 0.01) discard;
          vec3 c = mix(mix(uLow, uSunColor, 0.3), vec3(1.0), 0.35);
          gl_FragColor = vec4(withHaze(c, vWorld, cameraPosition), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(plane, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.layers.set(ABOVE);
  }

  add(x: number, z: number, from: number, to: number, seconds: number, strength: number, heading?: number) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.place.setXYZW(i, x, z, from, to);
    this.life.setXYZW(i, sky.uTime.value, seconds, strength, heading === undefined ? Math.random() : 14 + heading);
    this.place.needsUpdate = this.life.needsUpdate = true;
  }
}

export type Bit = 'air' | 'asap' | 'api' | 'kertas' | 'bunga';
const KIND: Record<Bit, number> = { air: 0, asap: 1, api: 2, kertas: 3, bunga: 4 };

/** Drops, cannon smoke, muzzle flash, paper scraps and sparks. All motion happens on the graphics card. */
export class Particles {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly at: THREE.BufferAttribute;
  private readonly speed: THREE.BufferAttribute;
  private readonly life: THREE.BufferAttribute;
  private readonly paint: THREE.BufferAttribute;
  private next = 0;
  private readonly count: number;
  private readonly color = new THREE.Color();

  constructor(count: number) {
    this.count = count;
    const g = new THREE.BufferGeometry();
    const make = (n: number, fill = 0) => new THREE.BufferAttribute(new Float32Array(count * n).fill(fill), n).setUsage(THREE.DynamicDrawUsage);
    this.at = make(3);
    this.speed = make(4);
    this.life = make(4, -99);
    this.paint = make(3, 1);
    g.setAttribute('position', this.at);
    g.setAttribute('speed', this.speed);
    g.setAttribute('life', this.life);
    g.setAttribute('paint', this.paint);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 speed; // metres per second, kind
        attribute vec4 life;  // birth, seconds, start size, end size
        attribute vec3 paint;
        uniform float uTime;
        uniform float uScale;
        varying vec3 vPaint;
        varying vec3 vWorld;
        varying vec3 vInfo;
        void main() {
          float age = uTime - life.x;
          float t = clamp(age / life.y, 0.0, 1.0);
          float kind = speed.w;
          vec3 p = position;
          if (kind < 0.5) p += speed.xyz * age + vec3(0.0, -4.6, 0.0) * age * age;
          else if (kind < 1.5) p += speed.xyz * (1.0 - exp(-age * 1.9)) / 1.9 + vec3(0.25, 0.5, 0.1) * age;
          else if (kind < 2.5) p += speed.xyz * age;
          else if (kind > 3.5) p += speed.xyz * (1.0 - exp(-age * 1.7)) / 1.7 + vec3(0.0, -1.3, 0.0) * age * age;
          else p += speed.xyz * (1.0 - exp(-age * 1.3)) / 1.3 + vec3(sin(age * 3.0 + position.x), -0.9 * age, cos(age * 2.6 + position.z)) * 0.8;
          float size = mix(life.z, life.w, 1.0 - (1.0 - t) * (1.0 - t));
          if (age < 0.0 || t >= 1.0 || (kind < 0.5 && p.y < -0.05)) size = 0.0;
          vPaint = paint;
          vWorld = p;
          vInfo = vec3(kind, t, age + position.x);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = size > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = size * uScale / max(0.1, -mv.z);
        }`,
      fragmentShader: `
        varying vec3 vPaint;
        varying vec3 vWorld;
        varying vec3 vInfo;
        ${SKY_GLSL}
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          vec3 c = vPaint;
          float alpha = 1.0;
          if (vInfo.x < 0.5) {
            if (r > 0.9) discard;
            c = mix(mix(uLow, vec3(1.0), 0.5), uSunColor, 0.25);
            alpha = 0.92;
          } else if (vInfo.x < 1.5) {
            float a = atan(p.y, p.x);
            r += sin(a * 5.0 + vInfo.z * 0.6 + vWorld.x) * 0.07 + sin(a * 9.0 + vWorld.z) * 0.035;
            if (r > 0.9) discard;
            vec3 s = (viewMatrix * vec4(uSun, 0.0)).xyz;
            float lit = dot(vec3(p.x, -p.y, sqrt(max(0.0, 1.0 - r * r))), normalize(s + vec3(0.0, 0.5, 0.3)));
            vec3 pale = mix(uLow, vec3(1.0, 0.95, 0.88), 0.45);
            c = mix(mix(pale, uMid, 0.5) * 0.8, pale, smoothstep(0.05, 0.4, lit));
            alpha = smoothstep(1.0, 0.35, vInfo.y) * smoothstep(0.9, 0.62, r) * 0.9;
          } else if (vInfo.x < 2.5) {
            alpha = pow(max(0.0, 1.0 - r), 1.6) * (1.0 - vInfo.y);
            c = mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.95, 0.7), 1.0 - r) * 2.2;
          } else if (vInfo.x > 3.5) {
            // Sparks burn out one after the other.
            alpha = pow(max(0.0, 1.0 - r), 1.1) * (1.0 - vInfo.y * vInfo.y) * (0.72 + 0.28 * sin(vInfo.z * 38.0));
            c = mix(c * 1.35, vec3(1.5), pow(max(0.0, 1.0 - r), 5.0));
          } else {
            float flip = cos(vInfo.z * 7.0);
            if (abs(p.x) > 0.8 || abs(p.y) > 0.8 * abs(flip)) discard;
            c *= 0.7 + 0.3 * sign(flip) + 0.2;
            alpha = 1.0 - smoothstep(0.8, 1.0, vInfo.y);
          }
          gl_FragColor = vec4(withHaze(c, vWorld, cameraPosition), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    Object.assign(this.material.uniforms, sky);
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  /** Height of the picture in pixels and the field of view set how large a metre looks. */
  resize(height: number, fov: number) {
    this.material.uniforms.uScale.value = height / Math.tan((fov * Math.PI) / 360);
  }

  add(kind: Bit, p: THREE.Vector3, speed: [number, number, number], seconds: number, from: number, to: number, paint = '#ffffff') {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.at.setXYZ(i, p.x, p.y, p.z);
    this.speed.setXYZW(i, ...speed, KIND[kind]);
    this.life.setXYZW(i, sky.uTime.value, seconds, from, to);
    this.color.set(paint);
    this.paint.setXYZ(i, this.color.r, this.color.g, this.color.b);
    this.at.needsUpdate = this.speed.needsUpdate = this.life.needsUpdate = this.paint.needsUpdate = true;
  }
}

/** `tint`: 0 for a warm lamp, 1 for a red lantern, 2 for a firefly. */
export interface Lamp {
  at: THREE.Vector3;
  tint: number;
}

let glow: THREE.ShaderMaterial | null = null;

/** Warm glow around every lamp once it gets dark, and fireflies in the trees. */
export function makeLamps(list: Lamp[]): { points: THREE.Points; resize: (height: number, fov: number) => void } {
  const g = new THREE.BufferGeometry().setFromPoints(list.map((l) => l.at));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(list.map((l) => l.tint), 1));
  const material = (glow ??= new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float tint;
      uniform float uScale;
      uniform float uDusk;
      uniform float uNight;
      uniform float uTime;
      varying vec3 vPower;
      void main() {
        vec3 p = position;
        float power = smoothstep(0.2, 0.9, uDusk) * (0.93 + 0.07 * sin(uTime * 7.0 + position.x * 3.0));
        float size = 2.5;
        vec3 color = mix(vec3(1.0, 0.58, 0.2), vec3(1.0, 0.2, 0.06), step(0.5, tint));
        if (tint > 1.5) {
          float seed = position.x * 1.7 + position.z * 2.3;
          p += vec3(sin(uTime * 0.7 + seed), sin(uTime * 0.9 + seed * 2.0) * 0.6, cos(uTime * 0.6 + seed * 1.3)) * 1.1;
          // Fireflies in one tree blink almost together.
          power = uNight * smoothstep(0.15, 0.95, sin(uTime * 2.4 + position.x * 0.12 + sin(seed) * 0.7));
          size = 0.62;
          color = vec3(0.72, 1.0, 0.25);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // Long rows of lanterns must not add up to one white cloud.
        if (tint > 0.5 && tint < 1.5) {
          size = 1.9;
          power *= mix(0.12, 0.5, smoothstep(75.0, 12.0, -mv.z));
        }
        power *= smoothstep(330.0, 90.0, -mv.z) * mix(1.0, 0.45, uNight * smoothstep(25.0, 110.0, -mv.z));
        vPower = color * power;
        gl_PointSize = power > 0.01 ? size * uScale / max(1.0, -mv.z) : 0.0;
      }`,
    fragmentShader: `
      varying vec3 vPower;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        float a = pow(max(0.0, 1.0 - r), 2.6);
        gl_FragColor = vec4(vPower * a * 1.1, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  Object.assign(material.uniforms, sky);
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return { points, resize: (height, fov) => (material.uniforms.uScale.value = height / Math.tan((fov * Math.PI) / 360)) };
}

/** Falling rain in a box that travels with the camera. */
export function makeRain(count: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 seed;
      uniform float uTime;
      varying float vFade;
      void main() {
        vec3 box = vec3(34.0, 15.0, 34.0);
        float speed = 15.0 + seed.w * 5.0;
        vec3 p = seed.xyz * box + vec3(uTime * 2.2, -uTime * speed, uTime * 0.8);
        vec3 low = vec3(cameraPosition.x - box.x * 0.5, 0.0, cameraPosition.z - box.z * 0.5);
        p = low + mod(p - low, box);
        vec3 fall = normalize(vec3(2.2, -speed, 0.8));
        vec3 to = normalize(cameraPosition - p);
        vec3 side = normalize(cross(fall, to));
        float dist = distance(p, cameraPosition);
        p += side * position.x * (0.006 + dist * 0.00045) - fall * position.y * (0.55 + seed.w * 0.4);
        vFade = smoothstep(1.0, 4.0, dist) * smoothstep(20.0, 9.0, dist) * (0.35 + 0.65 * position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying float vFade;
      uniform vec3 uLow;
      void main() {
        gl_FragColor = vec4(mix(uLow, vec3(1.0), 0.55), vFade * 0.34);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  Object.assign(material.uniforms, sky);
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.layers.set(ABOVE);
  return mesh;
}

/** Egrets flying home over the river. */
export class Birds {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor() {
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.2, 0.95, 0.05, -0.05, 0, 0, 0.22, 0.95, 0.05, -0.05, 1.5, 0, 0.2, 0, 0, 0.22], 3));
    this.mesh = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: '#fff3dc', side: THREE.DoubleSide }), 26);
    this.mesh.frustumCulled = false;
  }

  update(time: number, x: number, z: number, heading: number) {
    const loop = (time * 7.5) % 240;
    const sh = Math.sin(heading);
    const ch = Math.cos(heading);
    for (let i = 0; i < 13; i++) {
      const rank = Math.ceil(i / 2);
      const along = 150 - loop - rank * 2.1;
      const across = -26 + loop * 0.2 + (i % 2 ? 1 : -1) * rank * 1.9;
      const y = 15 + Math.sin(time * 0.6 + i) * 0.5 + rank * 0.15;
      this.p.set(x + sh * along + ch * across, y, z - ch * along + sh * across);
      const flap = Math.sin(time * 6.4 + i * 1.3) * 0.62 + 0.12;
      for (const s of [0, 1]) {
        this.e.set(0, -heading + Math.PI + (s ? Math.PI : 0) * 0, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p, this.q, this.one);
        FLIP.makeScale(s ? -1 : 1, 1, 1).multiply(ROLL.makeRotationZ(flap));
        this.mesh.setMatrixAt(i * 2 + s, this.m.multiply(FLIP));
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const FLIP = new THREE.Matrix4();
const ROLL = new THREE.Matrix4();
