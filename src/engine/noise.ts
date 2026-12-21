// Deterministic 2D gradient noise + fractal sums for the terrain, built on the CPU once at load.

function hash(ix: number, iz: number) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function grad(ix: number, iz: number, x: number, z: number) {
  const a = hash(ix, iz) * Math.PI * 2;
  return Math.cos(a) * x + Math.sin(a) * z;
}

/** gradient noise, roughly −1 … 1 */
export function perlin(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const n00 = grad(ix, iz, fx, fz);
  const n10 = grad(ix + 1, iz, fx - 1, fz);
  const n01 = grad(ix, iz + 1, fx, fz - 1);
  const n11 = grad(ix + 1, iz + 1, fx - 1, fz - 1);
  const a = n00 + (n10 - n00) * ux;
  const b = n01 + (n11 - n01) * ux;
  return (a + (b - a) * uz) * 1.41;
}

/** fractal sum, roughly −1 … 1 */
export function fbm(x: number, z: number, oct = 5) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * perlin(x * f + i * 17.3, z * f - i * 9.1);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

/** ridged multifractal, 0 … 1: sharp crests, soft valleys */
export function ridged(x: number, z: number, oct = 6) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let n = 0;
  let w = 1;
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(perlin(x * f + i * 31.7, z * f + i * 11.9));
    r *= r;
    r *= w;
    w = Math.min(1, Math.max(0, r * 1.6));
    s += a * r;
    n += a;
    a *= 0.5;
    f *= 2.07;
  }
  return s / n;
}

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---- the world: land to the north (−z), a coastline near z = 0, open sea to the south (+z)

export const SEA_FLOOR = -88;

/** wavy coastline: z of the shore at a given x */
export function coastZ(x: number) {
  return 240 * perlin(x * 0.00045, 3.1) + 110 * perlin(x * 0.0013, 7.7);
}

/** a river valley the flight follows inland, meandering around x = 0 */
export function valleyX(z: number) {
  return 260 * Math.sin(z * 0.00055 + 0.6) + 120 * Math.sin(z * 0.0013 + 2.1);
}

/** centre line of the river that runs through the middle of the city into the sea */
export function riverX(z: number) {
  return 70 + 150 * Math.sin(z * 0.0019 + 0.4) + 60 * Math.sin(z * 0.0047);
}

/** terrain height (m) at a world position */
export function height(x: number, z: number) {
  const d = coastZ(x) - z; // > 0 inland
  // a broad valley along the flight path, so the camera can fly low between the ranges
  const vx = (x - valleyX(z)) / 820;
  const valley = Math.exp(-vx * vx);
  const mtnMask = ss(1100, 3300, d);
  const mtn = Math.pow(ridged(x * 0.00034 + 11, z * 0.00034 - 5), 1.55) * 1250 * mtnMask * (1 - 0.82 * valley);
  const hills = (fbm(x * 0.0009, z * 0.0009, 5) * 0.5 + 0.5) * 150 * ss(0, 900, d) * (1 - 0.6 * valley);
  let land = 3 + Math.max(0, d) * 0.011 + hills + mtn + fbm(x * 0.006, z * 0.006, 3) * 6 * ss(0, 300, d);
  // a flat flood plain along the river, which peters out in the mountains
  const rd = Math.abs(x - riverX(z));
  const run = 1 - ss(4800, 6500, d);
  const flood = (1 - ss(130, 620, rd)) * run * ss(-60, 120, d);
  land += (3.6 + Math.max(0, d) * 0.0012 - land) * flood;
  const shelf = Math.max(SEA_FLOOR, -5 - Math.max(0, -d) * 0.12);
  const sea = shelf + fbm(x * 0.0035, z * 0.0035, 4) * 7 * ss(0, 400, -d);
  const t = ss(-140, 170, d);
  let h = sea + (land - sea) * t;
  const channel = (1 - ss(34, 72, rd)) * run * ss(-220, -40, d);
  if (h > -5) h += (-5 - h) * channel;
  return h;
}
