import * as THREE from 'three';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {NOISE} from './glsl';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Over-under compose. Near the surface the scene is rendered twice (above / below); a virtual lens port
 * `uPort` metres in front of the eye decides, per pixel, which half it sees, with a dark meniscus line where
 * the swell crosses the port. Away from the surface only one image is used.
 */
const COMPOSE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tA;
uniform sampler2D tB;
uniform float uDual;
uniform float uUnder;
uniform mat4 uInvVP;
uniform vec3 uCam;
uniform float uTime;
uniform float uPort;
${NOISE}
void main() {
  vec2 uv = vUv;
  float under = uUnder;
  float d = 1.0;
  if (uDual > 0.5) {
    vec4 a = uInvVP * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
    vec4 b = uInvVP * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
    vec3 port = uCam + dir * uPort;
    float wave = sin(port.x * 1.7 + uTime * 1.9) * 0.05 + sin(port.x * 4.1 - uTime * 2.7) * 0.022 + (vnoise(port.xz * 3.0 + uTime) - 0.5) * 0.03;
    d = port.y - wave;
    under = smoothstep(0.006, -0.006, d);
  }
  vec2 wob = vec2(sin(uv.y * 23.0 + uTime * 1.3), cos(uv.x * 17.0 + uTime * 1.05)) * 0.0016 * under;
  vec3 ca = texture2D(tA, uv).rgb;
  vec3 cb = texture2D(tB, uv + wob).rgb;
  vec3 c = mix(ca, cb, under);
  if (uDual > 0.5) {
    float m = exp(-pow(d / 0.012, 2.0));
    c = mix(c, c * 0.25 + vec3(0.01, 0.05, 0.06), m * 0.85);
    // droplets of water smeared on the upper half just after breaking the surface
  }
  gl_FragColor = vec4(c, 1.0);
}
`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tC;
uniform float uExposure;
uniform float uTime;
uniform float uFade;
uniform float uUnder;
uniform vec2 uRes;
${NOISE}
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 c) {
  const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = IN * (c / 0.6);
  c = RRTAndODTFit(c);
  return clamp(OUT * c, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 uv = vUv;
  vec3 c = texture2D(tC, uv).rgb * uExposure;
  c = aces(c);
  vec2 q = uv - 0.5;
  q.x *= uRes.x / uRes.y;
  float vig = 1.0 - smoothstep(0.35, 1.25, length(q)) * mix(0.16, 0.5, uUnder);
  c *= vig;
  c = toSRGB(c);
  float g = hash12(uv * uRes + fract(uTime * 7.31) * 100.0) - 0.5;
  c += g * 0.018;
  c *= uFade;
  gl_FragColor = vec4(c, 1.0);
}
`;

export class Post {
  readonly compose: THREE.ShaderMaterial;
  readonly final: THREE.ShaderMaterial;
  readonly rtC: THREE.WebGLRenderTarget;
  private bloom: UnrealBloomPass;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;

  constructor() {
    this.compose = new THREE.ShaderMaterial({
      uniforms: {
        tA: {value: null},
        tB: {value: null},
        uDual: {value: 0},
        uUnder: {value: 0},
        uInvVP: {value: new THREE.Matrix4()},
        uCam: {value: new THREE.Vector3()},
        uTime: {value: 0},
        uPort: {value: 1.2},
      },
      vertexShader: VERT,
      fragmentShader: COMPOSE,
      depthTest: false,
      depthWrite: false,
    });
    this.final = new THREE.ShaderMaterial({
      uniforms: {tC: {value: null}, uExposure: {value: 1}, uTime: {value: 0}, uFade: {value: 0}, uUnder: {value: 0}, uRes: {value: new THREE.Vector2(1, 1)}},
      vertexShader: VERT,
      fragmentShader: FINAL,
      depthTest: false,
      depthWrite: false,
    });
    this.rtC = new THREE.WebGLRenderTarget(2, 2, {type: THREE.HalfFloatType, depthBuffer: false});
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 1.6);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compose);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  setSize(w: number, h: number) {
    this.rtC.setSize(w, h);
    this.bloom.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    (this.final.uniforms.uRes.value as THREE.Vector2).set(w, h);
  }

  render(r: THREE.WebGLRenderer, a: THREE.Texture, b: THREE.Texture) {
    this.compose.uniforms.tA.value = a;
    this.compose.uniforms.tB.value = b;
    this.quad.material = this.compose;
    r.setRenderTarget(this.rtC);
    r.render(this.scene, this.cam);
    this.bloom.render(r, null as unknown as THREE.WebGLRenderTarget, this.rtC, 0, false);
    this.final.uniforms.tC.value = this.rtC.texture;
    this.quad.material = this.final;
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }

  dispose() {
    this.rtC.dispose();
    this.bloom.dispose();
  }
}
