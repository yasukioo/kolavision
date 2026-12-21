import * as THREE from 'three';
import {patchStandard} from './materials';
import {coastZ, fbm, height, perlin} from './noise';
import {rng, smoothstep} from './util';

export const TERRAIN = {minX: -9000, maxX: 9000, minZ: -14000, maxZ: 6000, segX: 420, segZ: 470};
/** the water reads its depth from this window around the coast */
export const DEPTH_REGION = new THREE.Vector4(-9000, -2600, 18000, 6400);

const C = (hex: string) => new THREE.Color(hex);
const COL = {
  seabedDeep: C('#3f544f'),
  seabed: C('#8a8566'),
  sand: C('#d9cba2'),
  grass: C('#66733f'),
  meadow: C('#8c8a55'),
  forest: C('#34472d'),
  paved: C('#7b7a72'),
  rock: C('#6e6a63'),
  rockDark: C('#4d4a46'),
  snow: C('#f1f4f7'),
};

export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly depthTex: THREE.DataTexture;
  readonly city: THREE.InstancedMesh;
  readonly rocks: THREE.InstancedMesh;

  constructor() {
    const {minX, maxX, minZ, maxZ, segX, segZ} = TERRAIN;
    const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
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
        c.lerp(COL.paved, urban * 0.75);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = patchStandard(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.96, metalness: 0}), {grid: true});
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;

    // water depth (0 … 100 m in 8 bits) over the coastal window
    const W = 1024;
    const H = 512;
    const data = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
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

    this.city = buildCity();
    this.rocks = buildRocks();
  }
}

/** a coastal city at the mouth of the valley: towers in the centre, low blocks at the edges */
function buildCity() {
  const r = rng(7);
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const mat = patchStandard(new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.6, metalness: 0.1}), {windows: true});
  const N = 900;
  const mesh = new THREE.InstancedMesh(box, mat, N);
  const m = new THREE.Matrix4();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const col = new THREE.Color();
  const tones = ['#cfd3d6', '#b9bfc4', '#ddd6c8', '#a8a49c', '#c9b9a4', '#8d979f'];
  const rot = 0.14;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
  let n = 0;
  // plots on a rotated street grid; every fifth line is left open as an avenue
  for (let i = -26; i <= 26; i++) {
    for (let j = 0; j < 26 && n < N; j++) {
      if ((i + 30) % 5 === 0 || j % 5 === 4 || r() < 0.14) continue;
      const gx = i * 46;
      const gz = -160 - j * 46;
      const x = gx * Math.cos(rot) + gz * Math.sin(rot);
      const z = -gx * Math.sin(rot) + gz * Math.cos(rot);
      const y = height(x, z);
      if (coastZ(x) - z < 130 || y < 2.5 || y > 60) continue;
      if (Math.abs(height(x + 25, z) - y) + Math.abs(height(x, z + 25) - y) > 9) continue;
      const centre = Math.exp(-((x + 260) ** 2) / (2 * 260 * 260) - ((z + 560) ** 2) / (2 * 260 * 260)) + 0.7 * Math.exp(-((x - 480) ** 2) / (2 * 170 * 170) - ((z + 480) ** 2) / (2 * 200 * 200));
      if (r() > 0.45 + centre * 1.2 + 0.4 * Math.exp(-(x * x) / 640000)) continue;
      let h = 8 + r() * 16 + centre * (25 + r() * r() * 150);
      if (Math.abs(x - 60) < 130) h = Math.min(h, 42); // the flight line stays clear
      p.set(x, y - 4, z);
      s.set(22 + r() * 15, h + 4, 22 + r() * 15);
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
      col.set(tones[Math.floor(r() * tones.length)]);
      mesh.setColorAt(n, col);
      n++;
    }
  }
  mesh.count = n;
  mesh.frustumCulled = false;
  return mesh;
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
