import * as THREE from 'three';
import {NOISE} from './glsl';
import {rng} from './util';

/** light shafts slanting down from the surface: camera-facing (about y) additive planes */
export class Shafts {
  readonly group = new THREE.Group();
  readonly uniforms = {uTime: {value: 0}, uOn: {value: 1}};
  constructor(centre: THREE.Vector3) {
    const r = rng(5);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
varying vec2 vUv;
varying float vDist;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vUv;
varying float vDist;
uniform float uTime;
uniform float uOn;
${NOISE}
void main() {
  float x = vUv.x;
  float s = vnoise(vec2(x * 5.0 + uTime * 0.12, 0.5)) * 0.65 + vnoise(vec2(x * 12.0 - uTime * 0.2, 3.1)) * 0.35;
  s = smoothstep(0.3, 0.95, s);
  float edge = smoothstep(0.0, 0.45, x) * smoothstep(1.0, 0.55, x);
  float depth = pow(vUv.y, 1.3) * smoothstep(1.0, 0.62, vUv.y);
  float near = smoothstep(8.0, 60.0, vDist) * (1.0 - smoothstep(320.0, 650.0, vDist));
  float a = s * edge * depth * near * uOn;
  gl_FragColor = vec4(vec3(0.42, 0.78, 0.86) * a * 0.32, 1.0);
}`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    for (let i = 0; i < 14; i++) {
      const w = 60 + r() * 90;
      const h = 150;
      const geo = new THREE.PlaneGeometry(w, h);
      geo.translate(0, -h / 2, 0);
      const m = new THREE.Mesh(geo, mat);
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 380;
      m.position.set(centre.x + Math.cos(a) * d, 0, centre.z + Math.sin(a) * d - 120);
      m.rotation.order = 'YXZ';
      m.userData.tilt = (r() - 0.5) * 0.25 + 0.12;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }
  face(cam: THREE.Vector3) {
    for (const m of this.group.children) {
      m.rotation.y = Math.atan2(cam.x - m.position.x, cam.z - m.position.z);
      m.rotation.z = m.userData.tilt as number;
    }
  }
}

/** suspended particles ("marine snow") wrapped in a box around the camera */
export class Snow {
  readonly points: THREE.Points;
  readonly uniforms = {uTime: {value: 0}, uCam: {value: new THREE.Vector3()}, uScale: {value: 600}, uOn: {value: 1}};
  constructor() {
    const r = rng(9);
    const N = 3200;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = r() * 120;
      pos[i * 3 + 1] = r() * 120;
      pos[i * 3 + 2] = r() * 120;
      seed[i] = r();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform float uScale;
varying float vA;
void main() {
  vec3 p = position + vec3(sin(uTime * 0.2 + aSeed * 40.0) * 1.5, -uTime * (0.4 + aSeed * 0.6), cos(uTime * 0.17 + aSeed * 31.0) * 1.5);
  p = mod(p - uCam + 60.0, 120.0) - 60.0 + uCam;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  gl_PointSize = clamp(uScale * (0.06 + aSeed * 0.1) / max(d, 0.5), 1.0, 9.0);
  vA = smoothstep(60.0, 20.0, d) * smoothstep(0.5, 3.0, d) * (0.35 + aSeed * 0.65);
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
uniform float uOn;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.1, length(c)) * vA * uOn;
  gl_FragColor = vec4(vec3(0.75, 0.9, 0.95) * a * 0.9, 1.0);
}`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
}

/** bubbles streaming from the submarine's propeller (positions in the submarine's local frame) */
export class Bubbles {
  readonly points: THREE.Points;
  readonly uniforms = {uTime: {value: 0}, uScale: {value: 600}};
  constructor() {
    const r = rng(17);
    const N = 420;
    const seed = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) seed[i] = r();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform float uScale;
varying float vA;
void main() {
  float life = fract(uTime * (0.08 + aSeed.x * 0.06) + aSeed.y);
  float ang = aSeed.z * 6.2831;
  float rad = 2.0 + life * 5.0 + aSeed.x * 2.0;
  vec3 p = vec3(-58.0 - life * 55.0, cos(ang) * rad + life * life * 18.0, sin(ang) * rad);
  p.y += sin(uTime * 2.0 + aSeed.z * 30.0) * 0.4;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  gl_PointSize = clamp(uScale * (0.15 + aSeed.x * 0.25) / max(d, 1.0), 1.0, 14.0);
  vA = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.6, 1.0, life));
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  float ring = smoothstep(0.5, 0.38, r) * (0.35 + 0.65 * smoothstep(0.15, 0.42, r));
  float hi = smoothstep(0.16, 0.0, length(c - vec2(-0.14, -0.14)));
  float a = (ring * 0.5 + hi) * vA;
  gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * a, 1.0);
}`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
}
