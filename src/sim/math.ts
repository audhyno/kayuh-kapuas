/*
 * Browsers may round sines and the like differently in the last digit. In a race those digits grow into another
 * finish time, and then the server would disagree with the phone. These versions only use operations that every
 * device rounds in the same way.
 */
const PI = 3.141592653589793;
const TAU = 2 * PI;
const HALF_HIGH = 1.5707963267341256;
const HALF_LOW = 6.077100506506192e-11;

/** Sine of a small angle, up to a quarter of pi. */
function near(x: number): number {
  const z = x * x;
  return x + x * z * (-0.16666666666666632 + z * (0.00833333333332249 + z * (-0.0001984126982985795 + z * (2.7557313707070068e-6 + z * (-2.5050760253406863e-8 + z * 1.58969099521155e-10)))));
}
/** Cosine of a small angle. */
function level(x: number): number {
  const z = x * x;
  return 1 - 0.5 * z + z * z * (0.0416666666666666 + z * (-0.001388888888887411 + z * (2.480158728947673e-5 + z * (-2.7557314351390663e-7 + z * (2.087572321298175e-9 + z * -1.1359647557788195e-11)))));
}
export function sin(a: number): number {
  const n = Math.round(a / (PI / 2));
  const x = a - n * HALF_HIGH - n * HALF_LOW;
  const q = n & 3;
  return q === 0 ? near(x) : q === 1 ? level(x) : q === 2 ? -near(x) : -level(x);
}
export const cos = (a: number) => {
  const n = Math.round(a / (PI / 2));
  const x = a - n * HALF_HIGH - n * HALF_LOW;
  const q = n & 3;
  return q === 0 ? level(x) : q === 1 ? -near(x) : q === 2 ? -level(x) : near(x);
};
/** Angle between 0 and 1 for a slope between 0 and 1: halved twice, then a short series. */
function arc(t: number): number {
  let x = t / (1 + Math.sqrt(1 + t * t));
  x = x / (1 + Math.sqrt(1 + x * x));
  const z = x * x;
  let sum = 0;
  for (let k = 21; k > 0; k -= 2) sum = 1 / k - z * sum;
  return 4 * x * sum;
}
export function atan2(y: number, x: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (!ax && !ay) return 0;
  let a = ay <= ax ? arc(ay / ax) : PI / 2 - arc(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}
export function exp(v: number): number {
  if (v < -700) return 0;
  let n = Math.round(v / 0.6931471805599453);
  const x = v - n * 0.6931471803691238 - n * 1.9082149292705877e-10;
  let sum = 1;
  for (let k = 13; k > 0; k--) sum = 1 + (x * sum) / k;
  for (; n > 0; n--) sum *= 2;
  for (; n < 0; n++) sum *= 0.5;
  return sum;
}
export const hypot = (x: number, y: number) => Math.sqrt(x * x + y * y);
export const sq = (v: number) => v * v;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 1 between a and b, easing to 0 over `edge` on both sides. */
export const bump = (a: number, b: number, edge: number, v: number) => smooth(a - edge, a, v) * (1 - smooth(b, b + edge, v));
/** Shortest signed angle. */
export const wrap = (a: number) => a - TAU * Math.round(a / TAU);
/** Frame-rate independent easing factor. */
export const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);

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
