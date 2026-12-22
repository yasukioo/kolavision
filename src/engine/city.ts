import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {broadleaf, conifer, foliageMaterial, shrub} from './foliage';
import {MU, patchStandard, WIRE_CLEAR_SPAN, WIRE_SIDE} from './materials';
import {coastZ, fbm, perlin, riverX} from './noise';
import type {Terrain} from './terrain';
import {pace, rng, smoothstep} from './util';

// The coastal town: a downtown of towers, suburbs of pitched-roof houses, streets with traffic, bridges over the
// river, and trees everywhere in between. All geometry is generated here.

/** street grid: plots are PLOT apart on axes rotated by ROT; every fifth line is a street */
const PLOT = 46;
const ROT = 0.14;
const toWorld = (gx: number, gz: number): [number, number] => [gx * Math.cos(ROT) + gz * Math.sin(ROT), -gx * Math.sin(ROT) + gz * Math.cos(ROT)];
const isStreetI = (i: number) => (i + 30) % 5 === 0;
const isStreetJ = (j: number) => j % 5 === 4;
const fromRiver = (x: number, z: number) => Math.abs(x - riverX(z));

interface Car {
  path: THREE.Vector3[];
  len: number[];
  total: number;
  s: number;
  speed: number;
}

export class City {
  readonly group = new THREE.Group();
  private cars!: THREE.InstancedMesh;
  private fleet: Car[] = [];
  private trees: THREE.InstancedMesh[] = [];
  private bushes: THREE.InstancedMesh[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private zAxis = new THREE.Vector3(0, 0, 1);

  constructor(private t: Terrain) {}

  /** the town is built in slices (see pace), so the page stays alive while it is made */
  async build() {
    const r = rng(7);
    const roads = this.layRoads();
    await this.buildBlocks(r);
    await this.plant(r);
    this.traffic(r, roads);
    return this;
  }

  /** for slow machines: no shrubs, and only part of every stand of trees */
  lowDetail() {
    for (const m of this.bushes) m.visible = false;
    for (const m of this.trees) m.count = Math.ceil(m.count * 0.55);
  }

  // ------------------------------------------------------------------------------------------- buildings

  private async buildBlocks(r: () => number) {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const gable = gableRoof();
    const glass: Place[] = [];
    const stone: Place[] = [];
    const brick: Place[] = [];
    const walls: Place[] = [];
    const roofs: Place[] = [];
    const flats: Place[] = [];
    const roofTones = ['#8a3f30', '#a4503a', '#3b4048', '#4a4f57', '#6b4a38'];
    const wallTones = ['#e9e4d8', '#d8c7a6', '#8fa3b8', '#b9c4bd', '#c9a27c', '#e6e8ea', '#5f7ea6'];
    const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];

    for (let i = -27; i <= 27; i++) {
      await pace();
      for (let j = 0; j < 30; j++) {
        if (isStreetI(i) || isStreetJ(j)) continue;
        const [x, z] = toWorld(i * PLOT, -160 - j * PLOT);
        const y = this.t.surface(x, z);
        if (coastZ(x) - z < 120 || y < 1.5 || y > 62 || fromRiver(x, z) < 108) continue;
        if (Math.abs(this.t.surface(x + 20, z) - y) + Math.abs(this.t.surface(x, z + 20) - y) > 7) continue;
        const centre = Math.exp(-((x + 300) ** 2) / (2 * 230 * 230) - ((z + 620) ** 2) / (2 * 240 * 240)) + 0.8 * Math.exp(-((x - 480) ** 2) / (2 * 170 * 170) - ((z + 500) ** 2) / (2 * 200 * 200));
        const yaw = ROT;
        if (r() < centre * 1.25 - 0.18) {
          // downtown tower: podium, shaft, setback crown, plant room
          let h = 30 + centre * (30 + r() * r() * 160);
          if (fromRiver(x, z) < 200) h = Math.min(h, 55);
          const w = 22 + r() * 13;
          const d = 22 + r() * 13;
          const kind = r();
          const list = kind < 0.45 ? glass : kind < 0.82 ? stone : brick;
          const tone = kind < 0.45 ? pick(['#5f8fb0', '#4f7f96', '#89a9bd', '#3f6684']) : kind < 0.82 ? pick(['#d9d6cd', '#c9ccce', '#e3ddd0', '#b7bcc2']) : pick(['#7a4636', '#63453c', '#8c5a42']);
          list.push({x, y: y - 3, z, sx: w, sy: h * 0.78 + 3, sz: d, yaw, c: tone});
          list.push({x, y: y + h * 0.78, z, sx: w * 0.74, sy: h * 0.22, sz: d * 0.74, yaw, c: tone});
          flats.push({x: x + (r() - 0.5) * w * 0.3, y: y + h, z: z + (r() - 0.5) * d * 0.3, sx: w * 0.3, sy: 3 + r() * 4, sz: d * 0.28, yaw, c: '#8d9298'});
          continue;
        }
        const edge = 0.5 + 0.5 * Math.exp(-(x * x) / (900 * 900));
        if (r() > edge * (j < 22 ? 0.93 : 0.55)) continue;
        if (centre > 0.25 && r() < 0.6) {
          // mid-rise flats around the core
          const h = 14 + r() * 18;
          const list = r() < 0.55 ? stone : brick;
          const tone = list === stone ? pick(['#d9d6cd', '#cfc4b0', '#bfc5ca']) : pick(['#8a513c', '#9c6a4c', '#6f4a40']);
          list.push({x, y: y - 3, z, sx: 26 + r() * 10, sy: h + 3, sz: 20 + r() * 10, yaw, c: tone});
          flats.push({x, y: y + h, z, sx: 8, sy: 2.5, sz: 6, yaw, c: '#7c8188'});
          continue;
        }
        // two houses per plot, ridges along or across the street
        for (const side of [-1, 1]) {
          if (r() < 0.12) continue;
          const [hx, hz] = toWorld(i * PLOT + side * 11 + (r() - 0.5) * 4, -160 - j * PLOT + (r() - 0.5) * 14);
          const hy = this.t.surface(hx, hz);
          const turn = r() < 0.5 ? 0 : Math.PI / 2;
          const w = 13 + r() * 6;
          const d = 9 + r() * 4;
          const h = r() < 0.7 ? 7 : 4.5;
          walls.push({x: hx, y: hy - 1.5, z: hz, sx: w, sy: h + 1.5, sz: d, yaw: ROT + turn, c: pick(wallTones)});
          roofs.push({x: hx, y: hy + h, z: hz, sx: w * 1.06, sy: 3 + r() * 2, sz: d * 1.14, yaw: ROT + turn, c: pick(roofTones)});
        }
      }
    }

    const std = (o: THREE.MeshStandardMaterialParameters, windows: boolean) => patchStandard(new THREE.MeshStandardMaterial({color: '#ffffff', ...o}), {windows});
    this.group.add(
      ...tiles(box, std({roughness: 0.18, metalness: 0.55}, true), glass),
      ...tiles(box, std({roughness: 0.75, metalness: 0.05}, true), stone),
      ...tiles(box, std({roughness: 0.85, metalness: 0}, true), brick),
      ...tiles(box, std({roughness: 0.8, metalness: 0}, true), walls),
      ...tiles(gable, std({roughness: 0.9, metalness: 0}, false), roofs),
      ...tiles(box, std({roughness: 0.7, metalness: 0.2}, false), flats),
    );
  }

  // ------------------------------------------------------------------------------------------- roads

  private layRoads() {
    const roads: THREE.Vector3[][] = [];
    const decks: Place[] = [];
    const piers: Place[] = [];
    // `layer`: each family of roads sits a few centimetres apart, so that where two cross or run together they do
    // not fight over the same depth and flicker
    const line = (from: (s: number) => [number, number], s0: number, s1: number, bridge: boolean, layer: number) => {
      let run: THREE.Vector3[] = [];
      const flush = () => {
        if (run.length > 2) roads.push(run);
        run = [];
      };
      for (let s = s0; s <= s1; s += 12) {
        const [x, z] = from(s);
        const ground = this.t.surface(x, z);
        const overRiver = fromRiver(x, z) < 92 && coastZ(x) - z > 60;
        if (coastZ(x) - z < 90 || (!overRiver && (ground < 1.6 || ground > 75)) || (overRiver && !bridge)) {
          flush();
          continue;
        }
        const y = (overRiver ? Math.max(ground + 0.8, 6.5) : ground + 0.8) + layer * 0.14;
        run.push(new THREE.Vector3(x, y, z));
        if (overRiver) {
          decks.push({x, y: y - 1.6, z, sx: 15, sy: 1.4, sz: 13, yaw: Math.atan2(from(s + 6)[0] - from(s - 6)[0], from(s + 6)[1] - from(s - 6)[1]), c: '#b9b6ae'});
          if (Math.round(s / 12) % 3 === 0) piers.push({x, y: -6, z, sx: 6, sy: y + 4.5, sz: 4, yaw: ROT, c: '#a9a69e'});
        }
      }
      flush();
    };
    // cross streets (bridging the river at every other one) and avenues
    for (let j = 4; j < 30; j += 5) line((s) => toWorld(s, -160 - j * PLOT), -27 * PLOT, 27 * PLOT, j % 10 === 4, 0);
    for (let i = -25; i <= 25; i += 5) line((s) => toWorld(i * PLOT, s), -160 - 29 * PLOT, -100, false, 1);
    // embankment roads on both banks, and on up the valley
    for (const side of [-1, 1]) line((s) => [riverX(s) + side * 96, s], -5200, 60, false, 2);
    // the shore road
    line((s) => [s, coastZ(s) - 112], -1250, 1250, true, 3);

    for (const path of roads) this.group.add(ribbon(path, 11));
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const concrete = patchStandard(new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.85}), {span: true});
    this.group.add(instanced(box, concrete, decks), instanced(box, concrete, piers));
    return roads;
  }

  private traffic(r: () => number, roads: THREE.Vector3[][]) {
    const body = new THREE.BoxGeometry(2.2, 4.8, 1.1).translate(0, 0, 0.8);
    const cabin = new THREE.BoxGeometry(2, 2.4, 0.9).translate(0, -0.3, 1.75);
    const geo = mergeGeometries([body, cabin])!;
    const N = 160;
    this.cars = new THREE.InstancedMesh(geo, patchStandard(new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.4, metalness: 0.3}), {span: true}), N);
    this.cars.frustumCulled = false;
    const tones = ['#e8ecef', '#20242a', '#b23a32', '#2f5c9e', '#c9ccd0', '#d6a12c'];
    const c = new THREE.Color();
    const weights = roads.map((p) => p.length);
    const sum = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < N; i++) {
      let pick = r() * sum;
      let k = 0;
      while (pick > weights[k]) pick -= weights[k++];
      const forward = r() < 0.5;
      const path = (forward ? roads[k] : roads[k].slice().reverse()).map((p) => p.clone());
      const len = [0];
      for (let n = 1; n < path.length; n++) len.push(len[n - 1] + path[n].distanceTo(path[n - 1]));
      const total = len[len.length - 1];
      this.fleet.push({path, len, total, s: r() * total, speed: 9 + r() * 9});
      c.set(tones[Math.floor(r() * tones.length)]);
      this.cars.setColorAt(i, c);
    }
    this.group.add(this.cars);
    this.update(0);
  }

  update(dt: number) {
    for (let i = 0; i < this.fleet.length; i++) {
      const car = this.fleet[i];
      car.s = (car.s + car.speed * dt) % car.total;
      let n = 1;
      while (n < car.len.length - 1 && car.len[n] < car.s) n++;
      const a = car.path[n - 1];
      const b = car.path[n];
      const k = (car.s - car.len[n - 1]) / Math.max(1e-6, car.len[n] - car.len[n - 1]);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      this.v.lerpVectors(a, b, k);
      this.v.x += (-dz / l) * 2.8; // keep to the right-hand lane
      this.v.z += (dx / l) * 2.8;
      // local y is the car's length, local z its height
      this.q.setFromUnitVectors(this.zAxis, new THREE.Vector3(0, 1, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dx, dz)));
      this.m.compose(this.v, this.q, this.one);
      this.cars.setMatrixAt(i, this.m);
    }
    this.cars.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------------------------------- planting

  private async plant(r: () => number) {
    const broad: Place[] = [];
    const pine: Place[] = [];
    const bush: Place[] = [];
    const greens = ['#5c7f38', '#6e8c3c', '#4b7033', '#7d9443', '#47653a', '#8a9a48', '#667a36'];
    const pines = ['#3d5f3a', '#486b40', '#355336'];
    const c = () => greens[Math.floor(r() * greens.length)];
    const add = (list: Place[], x: number, z: number, s: number, tone: string) => {
      const y = this.t.surface(x, z);
      if (y < 1.4 || y > 520 || fromRiver(x, z) < 62) return;
      list.push({x, y: y - 0.4, z, sx: s, sy: s * (0.85 + r() * 0.35), sz: s, yaw: r() * 6.28, c: tone});
    };
    // town: trees in the gardens between houses and along the streets
    for (let n = 0; n < 30000 && broad.length < 4200; n++) {
      if ((n & 255) === 0) await pace();
      const gx = (r() * 2 - 1) * 27 * PLOT;
      const gz = -130 - r() * 30 * PLOT;
      const i = Math.round(gx / PLOT);
      const j = Math.round((-160 - gz) / PLOT);
      const ex = gx - i * PLOT;
      const ez = gz - (-160 - j * PLOT);
      const onStreet = (isStreetI(i) && Math.abs(ex) < 11) || (isStreetJ(j) && Math.abs(ez) < 11);
      const inPlot = !isStreetI(i) && !isStreetJ(j) && Math.abs(ex) < 19 && Math.abs(ez) < 17; // where buildings stand
      if (onStreet || (inPlot && r() < 0.86)) continue;
      const [x, z] = toWorld(gx, gz);
      if (coastZ(x) - z < 80) continue;
      add(r() < 0.82 ? broad : pine, x, z, 4 + r() * 3.5, c());
    }
    // river banks
    for (let z = -4200; z < -90; z += 12) {
      for (const side of [-1, 1]) if (r() < 0.8) add(broad, riverX(z) + side * (73 + r() * 14), z + r() * 8, 4 + r() * 3, c());
    }
    // forests on the hills around the town and up the valley
    for (let n = 0; n < 130000 && pine.length + broad.length < 11000; n++) {
      if ((n & 255) === 0) await pace();
      const x = (r() * 2 - 1) * 2600;
      const z = 250 - r() * 5200;
      const inTown = Math.abs(x) < 1280 && z > -1600;
      if (coastZ(x) - z < 110 || (inTown && this.t.surface(x, z) < 45)) continue;
      const wood = fbm(x * 0.004 + 9, z * 0.004 - 4, 3);
      if (wood < 0.02) continue;
      const dense = smoothstep(0.02, 0.3, wood);
      if (r() > dense) continue;
      const conifer = perlin(x * 0.002, z * 0.002) > 0;
      add(conifer ? pine : broad, x, z, 8 + r() * 6, conifer ? pines[Math.floor(r() * 3)] : c());
    }
    // shrubs
    for (let n = 0; n < 20000 && bush.length < 2200; n++) {
      if ((n & 255) === 0) await pace();
      const x = (r() * 2 - 1) * 1700;
      const z = 120 - r() * 2600;
      if (coastZ(x) - z < 70 || fbm(x * 0.012, z * 0.012, 2) < 0) continue;
      add(bush, x, z, 1.4 + r() * 1.8, c());
    }
    // two shapes of each, so neighbours are not copies
    const leaf = foliageMaterial();
    const split = (list: Place[], k: number) => list.filter((_, i) => i % 2 === k);
    const woods = [
      tiles(broadleaf(3), leaf, split(broad, 0)),
      tiles(broadleaf(8), leaf, split(broad, 1)),
      tiles(conifer(5), leaf, split(pine, 0)),
      tiles(conifer(12), leaf, split(pine, 1)),
    ];
    this.trees = woods.flat();
    this.bushes = tiles(shrub(21), leaf, bush);
    this.group.add(...this.trees, ...this.bushes);
  }
}

// --------------------------------------------------------------------------------------------- helpers

interface Place {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  c: string;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, list: Place[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  list.forEach((p, i) => {
    q.setFromAxisAngle(up, p.yaw);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.sx, p.sy, p.sz));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.set(p.c));
  });
  mesh.count = list.length;
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** one instanced mesh per 700 m square, so that whatever is out of view is skipped */
function tiles(geo: THREE.BufferGeometry, mat: THREE.Material, list: Place[]) {
  const cells = new Map<string, Place[]>();
  for (const p of list) {
    const key = `${Math.floor(p.x / 700)},${Math.floor(p.z / 700)}`;
    const cell = cells.get(key);
    if (cell) cell.push(p);
    else cells.set(key, [p]);
  }
  return [...cells.values()].map((c) => instanced(geo, mat, c));
}

/** unit gable roof: footprint 1×1, ridge along x at height 1 */
function gableRoof() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.lineTo(0.5, 0);
  s.lineTo(0, 1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {depth: 1, bevelEnabled: false});
  g.translate(0, 0, -0.5);
  g.rotateY(Math.PI / 2);
  return g;
}

/** asphalt strip along a polyline, with centre and edge markings */
function ribbon(path: THREE.Vector3[], width: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let run = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * (width / 2);
    const nz = (dx / l) * (width / 2);
    const p = path[i];
    if (i > 0) run += p.distanceTo(path[i - 1]);
    pos.push(p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz);
    uv.push(1, run, -1, run);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, roadMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

let road: THREE.MeshStandardMaterial | null = null;
function roadMaterial() {
  if (road) return road;
  road = new THREE.MeshStandardMaterial({color: '#3a3f46', roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4});
  road.onBeforeCompile = (sh) => {
    sh.uniforms.uWire = MU.uWire;
    // the ribbons are built in world coordinates, so `position` is the world position
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoad;\nvarying vec3 vWPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = uv;\nvWPos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRoad;\nvarying vec3 vWPos;\nuniform float uWire;\n${WIRE_SIDE}`).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
${WIRE_CLEAR_SPAN}
{
  float ax = abs(vRoad.x);
  float aw = fwidth(vRoad.x);
  // a marking thinner than a pixel is dimmed by the share of the pixel it covers, instead of blinking in and out
  float centre = (1.0 - smoothstep(0.045, 0.045 + aw, ax)) * min(1.0, 0.09 / max(aw, 1e-4));
  float edge = (1.0 - smoothstep(0.035, 0.035 + aw, abs(ax - 0.86))) * min(1.0, 0.07 / max(aw, 1e-4));
  float fade = 1.0 - smoothstep(0.08, 0.35, aw);
  // the dashes need filtering along the road too: once a dash is only a few pixels long, draw its average
  float along = vRoad.y / 9.0;
  float al = fwidth(along);
  float dash = mix(step(0.35, fract(along)), 0.65, smoothstep(0.08, 0.3, al));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.55, 0.08), centre * fade);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7), edge * fade * dash);
}`,
    );
  };
  return road;
}
