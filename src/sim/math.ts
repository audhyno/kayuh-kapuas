export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 1 between a and b, easing to 0 over `edge` on both sides. */
export const bump = (a: number, b: number, edge: number, v: number) => smooth(a - edge, a, v) * (1 - smooth(b, b + edge, v));
/** Shortest signed angle. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Frame-rate independent easing factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Small seeded generator, so the river looks and plays the same for everyone. */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
