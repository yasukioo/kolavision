import * as THREE from 'three';
import {patchStandard} from './materials';
import {coastZ, fbm, height, perlin} from './noise';
import {pace, rng, smoothstep} from './util';

export const TERRAIN = {minX: -9000, maxX: 9000, minZ: -14000, maxZ: 6000};
/** the water reads its depth from this window around the coast and up the river */
export const DEPTH_REGION = new THREE.Vector4(-9000, -9000, 18000, 12800);

/** grid lines: `fine` metres apart inside [a, b], opening out to 90 m far away */
function axis(min: number, max: number, a: number, b: number, fine: number) {
  const v: number[] = [];
  let x = min;
  while (x < max) {
    v.push(x);
    const away = x < a ? a - x : x > b ? x - b : 0;
    x += Math.min(90, fine + away * 0.06);
  }
  v.push(max);
  return v;
}

const C = (hex: string) => new THREE.Color(hex);
const COL = {
  seabedDeep: C('#3f544f'),
  seabed: C('#8a8566'),
  sand: C('#d9cba2'),
  grass: C('#557036'),
  meadow: C('#77884a'),
  forest: C('#34472d'),
  paved: C('#7b7a72'),
  rock: C('#6e6a63'),
  rockDark: C('#4d4a46'),
  snow: C('#f1f4f7'),
};

export class Terrain {
  // filled in by build()
  mesh!: THREE.Mesh;
  depthTex!: THREE.DataTexture;
  rocks!: THREE.InstancedMesh;

  private xs: number[] = [];
  private zs: number[] = [];
  private ys = new Float32Array(0);

  /** height of the rendered mesh (not the analytic field), so things stand exactly on it */
  surface(x: number, z: number) {
    const find = (a: number[], v: number) => {
      let lo = 0;
      let hi = a.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (a[m] <= v) lo = m;
        else hi = m;
      }
      return lo;
    };
    const i = find(this.xs, x);
    const j = find(this.zs, z);
    const u = (x - this.xs[i]) / (this.xs[i + 1] - this.xs[i]);
    const v = (z - this.zs[j]) / (this.zs[j + 1] - this.zs[j]);
    const n = this.xs.length;
    const a = this.ys[j * n + i];
    const b = this.ys[(j + 1) * n + i];
    const c = this.ys[(j + 1) * n + i + 1];
    const d = this.ys[j * n + i + 1];
    return u + v <= 1 ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
  }

  async build() {
    const {minX, maxX, minZ, maxZ} = TERRAIN;
    const xs = (this.xs = axis(minX, maxX, -1700, 1700, 20));
    const zs = (this.zs = axis(minZ, maxZ, -2400, 350, 20));
    const geo = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    this.ys = new Float32Array(pos.count);
    const cell = new Float32Array(pos.count * 2); // grid indices: the shader draws the triangle edges from them
    for (let j = 0; j < zs.length; j++) {
      await pace();
      for (let i = 0; i < xs.length; i++) {
        const k = j * xs.length + i;
        const y = height(xs[i], zs[j]);
        this.ys[k] = y;
        cell[k * 2] = i;
        cell[k * 2 + 1] = j;
        pos.setXYZ(k, xs[i], y, zs[j]);
      }
    }
    geo.setAttribute('aCell', new THREE.BufferAttribute(cell, 2));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      if ((i & 1023) === 0) await pace();
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const ny = nrm.getY(i);
      const n = perlin(x * 0.004, z * 0.004) * 0.5 + 0.5;
      const n2 = perlin(x * 0.0045 + 5, z * 0.0045 - 3) * 0.5 + 0.5;
      if (y < -1.5) {
        c.copy(COL.seabed).lerp(COL.seabedDeep, smoothstep(-20, -80, y) * 0.7);
        c.lerp(COL.rockDark, smoothstep(0.75, 0.55, ny) * 0.6 + n2 * 0.15);
      } else if (y < 6) {
        c.copy(COL.sand).lerp(COL.grass, smoothstep(3, 6, y));
      } else {
        c.copy(COL.grass).lerp(COL.meadow, n * 0.6).lerp(COL.forest, smoothstep(0.45, 0.7, n2) * 0.8);
        // rock on steep slopes and high up, snow on the high, flatter faces
        const rock = Math.max(smoothstep(0.86, 0.68, ny), smoothstep(520, 760, y));
        c.lerp(n2 > 0.5 ? COL.rock : COL.rockDark, rock);
        const snow = smoothstep(760 + n * 160, 900 + n * 160, y) * smoothstep(0.55, 0.75, ny);
        c.lerp(COL.snow, snow);
        // paved ground under the city
        const inl = coastZ(x) - z;
        const urban = smoothstep(1350, 1050, Math.abs(x)) * smoothstep(90, 170, inl) * smoothstep(1450, 1150, inl) * smoothstep(75, 50, y);
        c.lerp(COL.paved, urban * 0.22);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = patchStandard(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.96, metalness: 0}), {grid: true});
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;

    // water depth (0 … 100 m in 8 bits) over the coastal window
    const W = 1024;
    const H = 1024;
    const data = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
      await pace();
      for (let i = 0; i < W; i++) {
        const x = DEPTH_REGION.x + ((i + 0.5) / W) * DEPTH_REGION.z;
        const z = DEPTH_REGION.y + ((j + 0.5) / H) * DEPTH_REGION.w;
        const d = Math.min(100, Math.max(0, -height(x, z)));
        data[j * W + i] = Math.round((d / 100) * 255);
      }
    }
    this.depthTex = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.UnsignedByteType);
    this.depthTex.magFilter = THREE.LinearFilter;
    this.depthTex.minFilter = THREE.LinearFilter;
    this.depthTex.wrapS = this.depthTex.wrapT = THREE.ClampToEdgeWrapping;
    this.depthTex.needsUpdate = true;

    this.rocks = buildRocks();
    return this;
  }
}

/** boulders on the seabed around the submarine */
function buildRocks() {
  const r = rng(21);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pa = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa, i);
    const k = 1 + fbm(v.x * 1.3 + 4, v.z * 1.3 + v.y * 0.7, 3) * 0.35;
    v.multiplyScalar(k);
    pa.setXYZ(i, v.x, v.y * 0.7, v.z);
  }
  geo.computeVertexNormals();
  const mat = patchStandard(new THREE.MeshStandardMaterial({color: '#59605a', roughness: 0.95}));
  const N = 160;
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2;
    const rad = 60 + Math.sqrt(r()) * 520;
    const x = Math.cos(a) * rad;
    const z = 1900 + Math.sin(a) * rad;
    const sc = 2 + Math.pow(r(), 2.2) * 16;
    e.set(r() * 6, r() * 6, r() * 6);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(x, height(x, z) + sc * 0.15, z), q, new THREE.Vector3(sc, sc, sc));
    mesh.setMatrixAt(i, m);
  }
  mesh.frustumCulled = false;
  return mesh;
}
