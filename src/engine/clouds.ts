import * as THREE from 'three';
import {fbm} from './noise';
import {U} from './uniforms';
import {rng} from './util';

/** the cloud deck the camera dives through */
export const DECK = {minX: -10000, maxX: 10000, minZ: -13000, maxZ: -1500, base: 1480, top: 1820};

const VERT = /* glsl */ `
attribute vec3 aPos;
attribute float aSize;
attribute float aSeed;
uniform float uDrift;
varying vec2 vUv;
varying float vAlpha;
varying float vHeight;
varying float vSeed;
varying vec3 vViewDir;
#include <fog_pars_vertex>
void main() {
  vec3 c = aPos;
  float spanZ = ${(DECK.maxZ - DECK.minZ).toFixed(1)};
  c.z = ${DECK.minZ.toFixed(1)} + mod(c.z - ${DECK.minZ.toFixed(1)} - uDrift, spanZ);
  vec4 mvPosition = viewMatrix * vec4(c, 1.0);
  float a = aSeed * 6.2831;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy;
  mvPosition.xy += q * aSize * vec2(1.0, 0.72);
  vUv = uv;
  vSeed = aSeed;
  float d = length(mvPosition.xyz);
  float edge = smoothstep(0.0, 900.0, c.z - ${DECK.minZ.toFixed(1)}) * smoothstep(0.0, 900.0, ${DECK.maxZ.toFixed(1)} - c.z);
  vAlpha = smoothstep(aSize * 0.25, aSize * 0.95, d) * edge;
  // height of this corner of the puff inside the deck → self-shadowing
  vHeight = clamp((c.y + position.y * aSize * 0.6 - ${DECK.base.toFixed(1)}) / ${(DECK.top - DECK.base + 200).toFixed(1)}, 0.0, 1.0);
  vViewDir = normalize(c - cameraPosition);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uOpacity;
varying vec2 vUv;
varying float vAlpha;
varying float vHeight;
varying float vSeed;
varying vec3 vViewDir;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uTex, vUv);
  float a = t.r * vAlpha * uOpacity;
  if (a < 0.004) discard;
  vec3 shadow = vec3(0.50, 0.57, 0.68);
  vec3 lit = vec3(1.18, 1.14, 1.08);
  vec3 col = mix(shadow, lit, clamp(vHeight * 0.85 + t.g * 0.45 - 0.08, 0.0, 1.0));
  // silver lining looking toward the sun
  float s = max(dot(vViewDir, uSunDir), 0.0);
  col += uSunCol * pow(s, 8.0) * (1.0 - t.r) * 0.9;
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
}
`;

function puffTexture() {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S - 0.5;
      const y = (j + 0.5) / S - 0.5;
      const r = Math.sqrt(x * x + y * y) * 2;
      const n = fbm(x * 5 + 3, y * 5 - 7, 5);
      const a = Math.max(0, Math.min(1, (1 - r + n * 0.45 - 0.05) * 1.6));
      const lightUp = Math.max(0, Math.min(1, 0.5 + y * 1.1 + n * 0.4)); // brighter toward the top (uv.y up)
      const k = (j * S + i) * 4;
      data[k] = Math.round(a * a * (3 - 2 * a) * 255);
      data[k + 1] = Math.round(lightUp * 255);
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export class Clouds {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  private base: Float32Array; // x, y, z, size, seed per puff
  private n: number;
  private aPos: THREE.InstancedBufferAttribute;
  private aSize: THREE.InstancedBufferAttribute;
  private aSeed: THREE.InstancedBufferAttribute;
  private order: Int32Array;
  private dist: Float32Array;

  constructor() {
    const r = rng(11);
    const puffs: number[] = [];
    const clusters: [number, number][] = [];
    // a few clusters right on the flight path so the dive goes through cloud, not a gap
    clusters.push([0, -6100], [-300, -5650], [380, -5350], [-120, -6600]);
    for (let i = 0; i < 230; i++) clusters.push([DECK.minX + r() * (DECK.maxX - DECK.minX), DECK.minZ + r() * (DECK.maxZ - DECK.minZ)]);
    for (const [cx, cz] of clusters) {
      const big = 0.75 + r() * 0.85;
      const count = 6 + Math.floor(r() * 6);
      for (let k = 0; k < count; k++) {
        const a = r() * Math.PI * 2;
        const rad = Math.sqrt(r()) * 520 * big;
        const fall = 1 - rad / (520 * big + 1);
        const y = DECK.base + 60 + r() * 140 + fall * 220 * big;
        const size = (320 + r() * 420) * (0.6 + 0.6 * fall) * big;
        puffs.push(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad * 0.8, size, r());
      }
    }
    this.n = puffs.length / 5;
    this.base = new Float32Array(puffs);
    this.order = new Int32Array(this.n);
    this.dist = new Float32Array(this.n);

    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 3), 3);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(this.n), 1);
    this.aSeed = new THREE.InstancedBufferAttribute(new Float32Array(this.n), 1);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);
    this.aSeed.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aSeed', this.aSeed);
    geo.instanceCount = this.n;

    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTex: {value: puffTexture()},
      uSunDir: U.uSunDir,
      uSunCol: U.uSunCol,
      uDrift: {value: 0},
      uOpacity: {value: 1},
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.sort(new THREE.Vector3(0, 2500, -7400));
  }

  setDrift(d: number) {
    this.uniforms.uDrift.value = d;
  }

  /** back-to-front order for the alpha blend (cheap: ~2–3k puffs) */
  sort(cam: THREE.Vector3) {
    const b = this.base;
    const drift = this.uniforms.uDrift.value as number;
    const span = DECK.maxZ - DECK.minZ;
    for (let i = 0; i < this.n; i++) {
      const z = DECK.minZ + ((((b[i * 5 + 2] - DECK.minZ - drift) % span) + span) % span);
      const dx = b[i * 5] - cam.x;
      const dy = b[i * 5 + 1] - cam.y;
      const dz = z - cam.z;
      this.dist[i] = dx * dx + dy * dy + dz * dz;
      this.order[i] = i;
    }
    const d = this.dist;
    this.order.sort((a, c) => d[c] - d[a]);
    const P = this.aPos.array as Float32Array;
    const Sz = this.aSize.array as Float32Array;
    const Sd = this.aSeed.array as Float32Array;
    for (let k = 0; k < this.n; k++) {
      const i = this.order[k];
      P[k * 3] = b[i * 5];
      P[k * 3 + 1] = b[i * 5 + 1];
      P[k * 3 + 2] = b[i * 5 + 2];
      Sz[k] = b[i * 5 + 3];
      Sd[k] = b[i * 5 + 4];
    }
    this.aPos.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aSeed.needsUpdate = true;
  }
}
