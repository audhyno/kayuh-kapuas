import * as THREE from 'three';
import { SKY_GLSL, sky } from './light.ts';

const NOISE = /* glsl */ `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
`;

/**
 * Clouds are painted once into a strip around the horizon:
 * red = towers of cumulus, green = how much light their side catches, blue = thin streaks.
 */
function paintClouds(renderer: THREE.WebGLRenderer, width: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, width / 4, { depthBuffer: false, wrapS: THREE.RepeatWrapping, generateMipmaps: false });
  const material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      ${NOISE}
      vec3 ring(float u, float r) { float a = u * 6.2831853; return vec3(cos(a) * r, 0.0, sin(a) * r); }
      // Round lumps: one minus the distance to the nearest of many scattered points.
      float lumps(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        float d = 1.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
          vec3 g = vec3(x, y, z);
          vec3 o = vec3(hash(i + g), hash(i + g + 31.7), hash(i + g + 71.3));
          vec3 r = g + o * 0.8 + 0.1 - f;
          d = min(d, dot(r, r));
        }
        return 1.0 - sqrt(d);
      }
      float tower(vec2 p) {
        // Height of the cloud bank changes around the horizon.
        float tall = 0.1 + 0.62 * pow(noise(ring(p.x, 2.3) + 3.7), 2.0) + 0.26 * pow(noise(ring(p.x, 6.0) + 9.0), 1.6);
        vec3 q = ring(p.x, 7.0) + vec3(0.0, p.y * 7.4, 0.0);
        float puff = lumps(q) * 0.5 + lumps(q * 2.1 + 5.0) * 0.3 + lumps(q * 4.4 + 11.0) * 0.14 + lumps(q * 9.0 + 3.0) * 0.06;
        float base = smoothstep(0.0, 0.03, p.y);
        // A solid body with a lumpy outline.
        return (0.5 - p.y / tall + (puff - 0.46) * 0.95) * base;
      }
      void main() {
        float d = tower(vUv);
        float mask = smoothstep(0.0, 0.012, d);
        float lit = d - tower(vUv + vec2(0.003, 0.034));
        float thin = fbm(ring(vUv.x, 3.2) + vec3(0.0, vUv.y * 26.0, 0.0));
        thin = smoothstep(0.54, 0.62, thin) * smoothstep(0.16, 0.3, vUv.y) * (1.0 - smoothstep(0.62, 0.95, vUv.y));
        gl_FragColor = vec4(mask, clamp(lit * 2.7 + 0.24 + vUv.y * 0.35, 0.0, 1.0), thin, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  const scene = new THREE.Scene();
  scene.add(quad);
  const old = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(old);
  material.dispose();
  quad.geometry.dispose();
  return target;
}

export function makeSky(renderer: THREE.WebGLRenderer, width: number): THREE.Mesh {
  const clouds = paintClouds(renderer, width);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...sky, uClouds: { value: clouds.texture } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform sampler2D uClouds;
      ${SKY_GLSL}
      void main() {
        vec3 dir = normalize(vDir);
        vec3 c = skyColor(dir);
        float s = max(dot(dir, uSun), 0.0);
        float side = max(dot(normalize(dir.xz), normalize(uSun.xz)), 0.0);
        // Rings of light like flat washes around the sun.
        c += uSunColor * (pow(s, 38.0) * 0.32 + pow(s, 7.0) * 0.12) * mix(1.0, 0.5, uNight) * (1.0 - 0.8 * uRain);
        // Stars, fewer near the horizon.
        if (uNight > 0.5 && dir.y > 0.02) {
          vec3 g = dir * 74.0;
          vec3 i = floor(g);
          float h = fract(sin(dot(i, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 o = vec3(fract(h * 71.3), fract(h * 137.9), fract(h * 219.1)) * 0.5 + 0.25;
          float star = smoothstep(0.15 + 0.12 * fract(h * 911.0), 0.02, length(fract(g) - o)) * step(0.8, h);
          c += vec3(0.85, 0.9, 1.0) * star * (0.55 + 0.45 * sin(uTime * (1.0 + h * 3.0) + h * 60.0)) * smoothstep(0.04, 0.3, dir.y);
        }
        if (dir.y > -0.02) {
          // atan has a seam behind the camera of the race; textureLod keeps it invisible.
          vec2 uv = vec2(atan(dir.x, -dir.z) / 6.2831853 + uTime * 0.00035, dir.y / 0.62);
          vec4 t = uv.y < 1.0 ? textureLod(uClouds, uv, 0.0) : vec4(0.0);
          vec3 shade = mix(uTop, uMid, 0.62) * 0.94;
          vec3 half_ = mix(uMid, uLow, 0.5);
          vec3 light = mix(uLow, uSunColor, 0.35) * 1.1 + 0.05;
          float l = t.g + pow(side, 3.0) * 0.12;
          vec3 cloud = mix(shade, half_, smoothstep(0.46, 0.5, l));
          cloud = mix(cloud, light, smoothstep(0.6, 0.64, l));
          // Near the horizon clouds sink into the haze.
          cloud = mix(c, cloud, smoothstep(0.0, 0.16, dir.y) * 0.85);
          float disc = acos(clamp(s, 0.0, 1.0));
          c = mix(c, cloud, t.r * (0.35 + 0.65 * smoothstep(0.07, 0.2, disc)));
          c = mix(c, mix(uGlow, uSunColor, 0.4) * mix(0.9, 1.15, side), t.b * mix(0.25, 0.75, uDusk) * mix(1.0, 0.42, uNight) * (0.35 + 0.65 * side));
          // In the rain clouds close the sky.
          c = mix(c, mix(mix(shade, half_, 0.45), half_, smoothstep(0.3, 0.75, l)) * mix(0.93, 1.02, t.r), uRain * smoothstep(0.02, 0.2, dir.y) * 0.75);
          float size = mix(mix(0.036, 0.06, uDusk), 0.05, uNight);
          vec3 face = uSunColor * 1.5 + vec3(0.5, 0.36, 0.16);
          if (uNight > 0.5) {
            // Seas on the moon.
            vec3 side3 = normalize(cross(uSun, vec3(0.0, 1.0, 0.0)));
            vec2 m = vec2(dot(dir, side3), dot(dir, cross(side3, uSun))) / size;
            float sea = smoothstep(0.5, 0.2, length(m - vec2(-0.3, 0.32))) + smoothstep(0.42, 0.14, length(m - vec2(0.28, 0.1))) + smoothstep(0.36, 0.1, length(m - vec2(-0.12, -0.42)));
            face = vec3(1.25, 1.2, 1.02) * (1.0 - 0.2 * min(sea, 1.0));
          }
          c = mix(c, face, (1.0 - smoothstep(size, size + 0.0022, disc)) * (1.0 - uRain));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
