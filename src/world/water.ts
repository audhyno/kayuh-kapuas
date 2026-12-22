import * as THREE from 'three';
import { AFTER, BEFORE, LENGTH, course, crossCurrent, current, slice, thalweg } from '../sim/river.ts';
import { inset } from './shore.ts';
import { SKY_GLSL, sky } from './light.ts';

const COLUMNS = 32;
const ROW = 5;
/** Objects on this layer are not mirrored in the water. */
export const ABOVE = 1;

function ribbon(): THREE.BufferGeometry {
  const from = -BEFORE + 2;
  const to = LENGTH + AFTER - 4;
  const rows = Math.floor((to - from) / ROW) + 1;
  const position: number[] = [];
  const river: number[] = [];
  const flow: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < rows; i++) {
    const s = from + i * ROW;
    const c = slice(s);
    const main = thalweg(s);
    for (let j = 0; j <= COLUMNS; j++) {
      const d = -c.left - 11 + ((c.left + c.right + 22) * j) / COLUMNS;
      position.push(c.x + Math.cos(c.h) * d, 0, c.z + Math.sin(c.h) * d);
      // Along, across, distance to the nearest bank.
      river.push(s, d, Math.min(d + c.left + inset(s, -1), c.right + inset(s, 1) - d));
      flow.push(main, c.h, current(s, d) + Math.abs(crossCurrent(s)));
      if (i && j) {
        const b = i * (COLUMNS + 1) + j;
        const a = b - COLUMNS - 1;
        index.push(a - 1, a, b, a - 1, b, b - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('river', new THREE.Float32BufferAttribute(river, 3));
  g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
  g.setIndex(index);
  return g;
}

/** The brown, tea-like water of the Kapuas with a real mirror image of the banks and the sky. */
export class Water {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly mirror = new THREE.PerspectiveCamera();
  private readonly matrix = new THREE.Matrix4();
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly look = new THREE.Vector3();
  private scale = 0;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      lights: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), uMirror: { value: null }, uMatrix: { value: this.matrix }, uHasMirror: { value: 0 }, uLine: { value: LENGTH }, uWide: { value: 6.5 }, uGold: { value: 1 } },
      vertexShader: `
        attribute vec3 river;
        attribute vec3 flow;
        uniform mat4 uMatrix;
        varying vec3 vRiver;
        varying vec3 vFlow;
        varying vec3 vWorld;
        varying vec4 vMirror;
        #include <common>
        #include <shadowmap_pars_vertex>
        void main() {
          vRiver = river;
          vFlow = flow;
          vec3 transformed = position;
          vec3 transformedNormal = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
          vec3 objectNormal = vec3(0.0, 1.0, 0.0);
          #include <project_vertex>
          #include <worldpos_vertex>
          #include <shadowmap_vertex>
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          vMirror = uMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vRiver;
        varying vec3 vFlow;
        varying vec3 vWorld;
        varying vec4 vMirror;
        uniform sampler2D uMirror;
        uniform float uHasMirror;
        uniform float uLine;
        uniform float uWide;
        uniform float uGold;
        #include <common>
        #include <packing>
        #include <lights_pars_begin>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        ${SKY_GLSL}
        float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        // Value and slope of soft noise.
        vec3 wave(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
          float a = h2(i), b = h2(i + vec2(1, 0)), c = h2(i + vec2(0, 1)), d = h2(i + vec2(1, 1));
          return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
        }
        // Rings of falling drops, as a slope.
        vec2 drops(vec2 p) {
          vec2 i = floor(p), f = fract(p) - 0.5;
          float h = h2(i);
          float t = fract(uTime * 1.3 + h * 7.0);
          vec2 q = f - (vec2(h2(i + 3.1), h2(i + 7.7)) - 0.5) * 0.45;
          float r = length(q);
          float w = r - t * 0.4;
          return q / max(r, 0.001) * sin(w * 46.0) * smoothstep(0.07, 0.0, abs(w)) * (1.0 - t);
        }
        void main() {
          vec3 ray = vWorld - cameraPosition;
          float dist = length(ray);
          vec3 view = ray / dist;
          float s = vRiver.x, d = vRiver.y;
          float run = s - uTime * 1.3;
          // Ripples lie across the river; three sizes drift past each other.
          vec2 slope = wave(vec2(run * 0.16, d * 0.1 + uTime * 0.12)).yz * vec2(0.16, 0.1) * 0.55;
          slope += wave(vec2(run * 0.62 + 7.0, d * 0.27 - uTime * 0.21)).yz * vec2(0.62, 0.27) * 0.16;
          float near = 1.0 / (1.0 + dist * dist * 0.0009);
          slope += wave(vec2(run * 1.9 - uTime * 0.6, d * 0.8 + uTime * 0.33)).yz * vec2(1.9, 0.8) * 0.045 * near;
          if (uRain > 0.0) slope += (drops(vWorld.xz * 1.5) + drops(vWorld.xz * 2.7 + 9.0)) * uRain * 0.42 * smoothstep(46.0, 8.0, dist);
          float ch = cos(vFlow.y), sh = sin(vFlow.y);
          vec3 n = normalize(vec3(-(slope.x * sh + slope.y * ch), 1.0, -(-slope.x * ch + slope.y * sh)));
          // Far away the surface smooths out instead of flickering.
          n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(60.0, 320.0, dist) * 0.72));

          float facing = max(dot(-view, n), 0.0);
          float fresnel = 0.05 + 0.95 * pow(1.0 - facing, 4.2);
          vec3 r = reflect(view, n);
          r.y = abs(r.y);
          vec3 mirror = skyColor(r);
          if (uHasMirror > 0.5) {
            vec2 uv = vMirror.xy / vMirror.w;
            // Images stretch downwards into long wavering bars.
            uv += vec2(n.x * ch + n.z * sh, 0.0) * 0.055 + vec2(0.0, (n.x * sh - n.z * ch) * 0.16) * mix(1.0, 0.45, smoothstep(20.0, 160.0, dist));
            mirror = texture2D(uMirror, clamp(uv, 0.002, 0.998)).rgb;
          } else {
            // Without a mirror the trees still leave a dark band.
            float bank = smoothstep(0.02, 0.0, r.y - 0.16 * exp(-max(vRiver.z, 0.0) * 0.05));
            mirror = mix(mirror, mix(uTop, vec3(0.05, 0.12, 0.08), 0.75), bank * 0.5);
          }

          float light = getShadowMask();
          float shine = max(uSun.y, 0.0) * 0.8 + 0.34;
          vec3 deep = vec3(0.105, 0.05, 0.026);
          vec3 tea = vec3(0.47, 0.225, 0.085);
          float shallow = 1.0 - smoothstep(0.0, 7.0, vRiver.z);
          float body = 0.42 + 0.5 * (slope.x * -1.6) + shallow * 0.28;
          vec3 c = mix(deep, tea, clamp(body, 0.0, 1.0)) * (mix(uMid, uSunColor, 0.45) * 0.9 + 0.18) * (0.6 + 0.62 * light * shine);

          c = mix(c, mirror, clamp(fresnel * 0.98, 0.0, 0.94));

          // Path of light under the sun, cut into flat flakes.
          vec3 h = normalize(uSun - view);
          float spark = pow(max(dot(n, h), 0.0), 190.0) * 2.6;
          vec2 az = normalize(view.xz), sz = normalize(uSun.xz);
          float path = pow(max(dot(az, sz), 0.0), 46.0);
          float flake = wave(vec2(run * 2.3, d * 0.95 + uTime * 0.2)).x * 0.55 + wave(vec2(run * 5.1 + 3.0, d * 1.9)).x * 0.45;
          flake = mix(flake, wave(vec2(run * 1.1, d * 0.42)).x, smoothstep(30.0, 90.0, dist));
          float low = 1.0 - smoothstep(0.12, 0.5, uSun.y);
          spark = max(spark * mix(0.3, 0.8, low), path * smoothstep(mix(0.7, 0.6, low), mix(0.76, 0.66, low), flake + n.z * 0.12) * (1.0 - facing) * smoothstep(3.0, 16.0, dist) * mix(0.55, 1.2, low));
          c += uSunColor * smoothstep(0.16, 0.5, spark) * uSunLight * mix(0.42, 0.5, uNight) * (1.0 - 0.75 * uRain) * mix(0.35, 1.0, light);

          // Fast water shows as long pale threads that run along with it.
          float off = (d - vFlow.x) / uWide;
          float strong = exp(-off * off);
          float speed = 3.4;
          float along = s - uTime * speed;
          float bent = d + sin(along * 0.17) * 0.7 + sin(along * 0.05 + d) * 0.5;
          float thread = wave(vec2(along * 0.3, bent * 6.5 + 40.0)).x;
          float gap = wave(vec2(along * 0.13 + 9.0, d * 0.7)).x;
          float foam = smoothstep(0.76, 0.86, thread) * smoothstep(0.46, 0.66, gap) * smoothstep(0.15, 0.7, strong) * 0.62;
          foam *= (1.0 - smoothstep(60.0, 170.0, dist)) * smoothstep(9.0, 22.0, dist);
          // Lapping edge along the bank.
          float lap = vRiver.z + sin(s * 0.8 + uTime * 0.7) * 0.16 + wave(vec2(s * 0.7, uTime * 0.35)).x * 0.5;
          foam = max(foam, (1.0 - smoothstep(0.32, 0.42, abs(lap - 0.75))) * 0.55);
          c = mix(c, mix(uLow, vec3(1.0), 0.25) * (0.5 + 0.5 * light), foam * 0.6);

          // The finish line, drawn on the water. On the equator it is gold.
          float line = abs(s - uLine + slope.x * 1.6);
          float dash = step(0.36, fract(d / 3.2 + 0.18));
          float mark = (1.0 - smoothstep(0.5, 0.62, line)) * dash;
          vec3 ink = mix(vec3(1.0, 0.34, 0.2), vec3(1.0, 0.68, 0.1), uGold);
          c = mix(c, ink * 1.35, mark * 0.95);
          c += ink * vec3(1.0, 0.74, 0.8) * exp(-line * 0.42) * 0.34;

          c = withHaze(c, vWorld, cameraPosition);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    // Keep the shared values shared: ShaderMaterial copies the uniforms it is given.
    Object.assign(this.material.uniforms, sky);
    this.mesh = new THREE.Mesh(ribbon(), this.material);
    this.mesh.receiveShadow = true;
    // Drawn after the hulls have covered their inside.
    this.mesh.renderOrder = 0.6;
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(ABOVE);
  }

  /** Follows the river that is set now. */
  lay() {
    this.mesh.geometry.dispose();
    this.mesh.geometry = ribbon();
    this.material.uniforms.uLine.value = LENGTH;
    this.material.uniforms.uWide.value = course.stream.wide;
    this.material.uniforms.uGold.value = course.id === 'parit' ? 0 : 1;
  }

  /** Size of the mirror image as a part of the picture, 0 to turn it off. */
  resize(width: number, height: number, scale: number) {
    this.scale = scale;
    this.target?.dispose();
    this.target = scale ? new THREE.WebGLRenderTarget(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)), { type: THREE.HalfFloatType, samples: 0 }) : null;
    this.material.uniforms.uMirror.value = this.target?.texture ?? null;
    this.material.uniforms.uHasMirror.value = scale ? 1 : 0;
  }

  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    if (!this.target || !this.scale) return;
    const m = this.mirror;
    camera.updateMatrixWorld();
    m.position.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.look).add(m.position);
    m.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    m.up.y *= -1;
    m.position.y *= -1;
    this.look.y *= -1;
    m.lookAt(this.look);
    m.updateMatrixWorld();
    m.projectionMatrix.copy(camera.projectionMatrix);
    // The mirror image is flipped sideways, so a shifted picture has to shift the other way.
    m.projectionMatrix.elements[8] *= -1;
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);

    // Tilt the near plane onto the water, so nothing below it shows up (Lengyel).
    this.plane.set(UP, -0.02).applyMatrix4(m.matrixWorldInverse);
    const p = m.projectionMatrix.elements;
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const q = new THREE.Vector4((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    c.multiplyScalar(2 / c.dot(q));
    p[2] = c.x;
    p[6] = c.y;
    p[10] = c.z + 1;
    p[14] = c.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();

    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, m);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
