import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {patchStandard} from './materials';
import {rng} from './util';

// Trees made of leaf cards: many small cut-out quads scattered through the crown. The ragged, see-through outline is
// what makes them read as foliage, and each tree is only a few dozen triangles.

/** atlas regions in uv: [u0, v0, u1, v1] */
const LEAF = [0, 0.5, 0.5, 1];
const NEEDLE = [0.5, 0.5, 1, 1];
const SOLID = [0.1, 0.1, 0.4, 0.4];

/** a 1024² atlas drawn at load: a leaf cluster, a conifer frond, and a solid patch for trunks */
function atlas() {
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d', {willReadFrequently: true})!;
  const r = rng(31);
  const tone = (k: number) => `rgb(${Math.round(222 * k)},${Math.round(255 * k)},${Math.round(200 * k)})`;
  const leaf = (x: number, y: number, len: number, wid: number, ang: number, k: number) => {
    g.fillStyle = tone(k);
    g.beginPath();
    g.ellipse(x, y, len, wid, ang, 0, Math.PI * 2);
    g.fill();
  };
  // leaf cluster (canvas top left = uv LEAF): darker leaves first, sunlit ones on top and toward the upper side
  for (let i = 0; i < 620; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 228;
    const x = 256 + Math.cos(a) * d;
    const y = 256 + Math.sin(a) * d * 0.92;
    const k = Math.min(1, 0.45 + (i / 620) * 0.4 + ((256 - y) / 256) * 0.16 + r() * 0.14);
    leaf(x, y, 17 + r() * 11, 8 + r() * 6, r() * Math.PI, k);
  }
  // frond (canvas top right = uv NEEDLE): a spine with needles, wide at the trunk side, pointed at the tip
  for (let i = 0; i < 900; i++) {
    const t = r();
    const x = 530 + t * 470;
    const half = (1 - t) * 150 + 22;
    const off = (r() * 2 - 1) * half;
    const y = 256 + off + t * 30;
    const k = Math.min(1, 0.45 + r() * 0.4 + (off < 0 ? 0.15 : 0));
    leaf(x, y, 20 + r() * 12, 3.4, (off < 0 ? -0.6 : 0.6) + (r() - 0.5) * 0.5, k);
  }
  g.fillStyle = '#ffffff';
  g.fillRect(0, S / 2, S / 2, S / 2);

  // give the cut-away pixels the average leaf colour, or the mip levels grow dark fringes
  const img = g.getImageData(0, 0, S, S);
  const px = img.data;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const s = (y * S + x) * 4;
      const d = ((S - 1 - y) * S + x) * 4; // flip: uv v runs upward
      const a = px[s + 3];
      data[d] = a > 8 ? px[s] : 170;
      data[d + 1] = a > 8 ? px[s + 1] : 196;
      data[d + 2] = a > 8 ? px[s + 2] : 153;
      data[d + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** shared material for all foliage: cut-out, two-sided, lit with the crown's outward normals */
export function foliageMaterial() {
  const mat = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.92, vertexColors: true, map: atlas(), alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide});
  patchStandard(mat, {});
  const base = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    base(sh, renderer);
    sh.fragmentShader = sh.fragmentShader
      // mip levels thin the cut-out away with distance: raise alpha to keep far crowns full
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= 1.0 + max(0.0, log2(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * 1024.0)) * 0.3;\n#include <alphatest_fragment>')
      // both sides of a card share the crown normal (undo the back-face flip, which would turn half the leaves black)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  mat.customProgramCacheKey = () => 'foliage';
  return mat;
}

/** map a geometry's uv into an atlas region, give it one vertex tone and the given normals */
function dress(g: THREE.BufferGeometry, region: number[], tone: number[], normal?: (v: THREE.Vector3) => THREE.Vector3) {
  const out = g.index ? g.toNonIndexed() : g;
  const pos = out.attributes.position as THREE.BufferAttribute;
  const uv = out.attributes.uv as THREE.BufferAttribute;
  const nrm = out.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, region[0] + uv.getX(i) * (region[2] - region[0]), region[1] + uv.getY(i) * (region[3] - region[1]));
    col.set(tone, i * 3);
    if (normal) {
      const n = normal(v.fromBufferAttribute(pos, i)).normalize();
      nrm.setXYZ(i, n.x, n.y, n.z);
    }
  }
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

const BARK = [0.3, 0.17, 0.11];

/** leaf cards filling an ellipsoid crown; inner and lower cards are darker (self shading) */
function crown(r: () => number, cards: number, cy: number, rx: number, ry: number, size: number) {
  const parts: THREE.BufferGeometry[] = [];
  const centre = new THREE.Vector3(0, cy, 0);
  for (let i = 0; i < cards; i++) {
    // even directions (golden angle) with jittered depth, so no side of the crown is bare
    const h = 1 - (2 * (i + 0.5)) / cards;
    const a = i * 2.39996 + r() * 0.6;
    const s = Math.sqrt(1 - h * h);
    const depth = 0.45 + 0.55 * Math.sqrt(r());
    const at = new THREE.Vector3(Math.cos(a) * s * rx * depth, cy + h * ry * depth, Math.sin(a) * s * rx * depth);
    const w = size * (0.8 + r() * 0.5);
    const card = new THREE.PlaneGeometry(w, w);
    // lean the cards toward lying flat: seen from the air they still cover the crown
    card.rotateZ(r() * Math.PI * 2);
    card.rotateX(-Math.PI / 2 + (r() - 0.5) * 2.2);
    card.rotateY(r() * Math.PI * 2);
    card.translate(at.x, at.y, at.z);
    const k = 0.62 + 0.3 * depth + 0.26 * h;
    parts.push(dress(card, LEAF, [k, k, k], (v) => v.sub(centre).add(new THREE.Vector3(0, ry * 0.45, 0))));
  }
  return parts;
}

/** broadleaf tree, about 2 units tall */
export function broadleaf(seed: number) {
  const r = rng(seed);
  const trunk = dress(new THREE.CylinderGeometry(0.06, 0.12, 1.05, 5).translate(0, 0.52, 0), SOLID, BARK);
  const parts = [trunk, ...crown(r, 14, 1.33, 0.62, 0.55, 0.82)];
  // a couple of side boughs break the round silhouette
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2;
    for (const c of crown(r, 2, 0, 0.2, 0.18, 0.56)) parts.push(c.translate(Math.cos(a) * 0.58, 1.05 + r() * 0.65, Math.sin(a) * 0.58));
  }
  return mergeGeometries(parts)!;
}

/** conifer: whorls of drooping fronds around the trunk */
export function conifer(seed: number) {
  const r = rng(seed);
  const parts = [dress(new THREE.CylinderGeometry(0.03, 0.1, 1.9, 5).translate(0, 0.95, 0), SOLID, BARK)];
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = 0.45 + f * 1.55;
    const len = 0.78 * (1 - f) + 0.2;
    const n = f > 0.7 ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const frond = new THREE.PlaneGeometry(len, len * 0.8);
      frond.translate(len / 2, 0, 0);
      frond.rotateX(-Math.PI / 2 + (r() - 0.5) * 0.5);
      frond.rotateZ(-0.32 - r() * 0.2); // droop
      frond.rotateY((i / n) * Math.PI * 2 + t * 0.9 + r() * 0.3);
      frond.translate(0, y, 0);
      const k = 0.7 + 0.45 * f + r() * 0.1;
      parts.push(dress(frond, NEEDLE, [k, k, k], (v) => v.setY(0.55 + 0.2 * f)));
    }
  }
  // the leader at the very top
  for (const a of [0, Math.PI / 2]) {
    const tip = new THREE.PlaneGeometry(0.5, 0.26).rotateZ(Math.PI / 2).rotateY(a).translate(0, 2.12, 0);
    parts.push(dress(tip, NEEDLE, [1.15, 1.15, 1.15], (v) => v.set(0, 1, 0.2)));
  }
  return mergeGeometries(parts)!;
}

export function shrub(seed: number) {
  const r = rng(seed);
  return mergeGeometries([...crown(r, 8, 0.45, 0.55, 0.38, 0.75), ...crown(r, 4, 0, 0.25, 0.2, 0.55).map((c) => c.translate(0.6, 0.3, 0.3))])!;
}
