import * as THREE from 'three';

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const range = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const damp = (cur: number, to: number, k: number, dt: number) => lerp(cur, to, 1 - Math.exp(-k * dt));
export const smoothstep = (a: number, b: number, x: number) => smooth(clamp01((x - a) / (b - a)));
export const DEG = Math.PI / 180;

/**
 * Time slicing for the long generators (terrain, town): call `await pace()` inside their loops. It returns at once
 * until ~8 ms have passed since the last break, then lets the page run (scrolling, paint, input) before going on.
 */
let lastBreak = 0;
export async function pace(budget = 8) {
  if (performance.now() - lastBreak < budget) return;
  await new Promise<void>((done) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => done();
    ch.port2.postMessage(0);
  });
  lastBreak = performance.now();
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** sRGB hex → linear working-space colour */
export const col = (hex: string) => new THREE.Color(hex);

/**
 * Monotone cubic (Fritsch–Carlson) keyframe track: passes through every key, never overshoots, and holds flat
 * wherever two neighbouring keys share a value. End tangents are zero so the motion eases in and out of the ends.
 */
export class Track {
  private xs: number[];
  private ys: number[];
  private ms: number[];
  constructor(keys: [number, number][]) {
    const k = [...keys].sort((a, b) => a[0] - b[0]);
    this.xs = k.map((q) => q[0]);
    this.ys = k.map((q) => q[1]);
    const n = k.length;
    const d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push((this.ys[i + 1] - this.ys[i]) / Math.max(1e-9, this.xs[i + 1] - this.xs[i]));
    const m = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) {
        m[i] = 0;
        m[i + 1] = 0;
        continue;
      }
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
    this.ms = m;
  }
  at(x: number) {
    const {xs, ys, ms} = this;
    const n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * ms[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * ms[i + 1];
  }
}
