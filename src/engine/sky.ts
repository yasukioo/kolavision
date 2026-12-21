import * as THREE from 'three';
import {SKY, SKY_PARS} from './glsl';
import {U} from './uniforms';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
  gl_Position.z = gl_Position.w * 0.99999; // pinned to the far plane
}
`;

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform float uSkyFog;
uniform vec3 uFogCol;
${SKY_PARS}
${SKY}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColor(d);
  c = mix(c, uFogCol, uSkyFog);
  gl_FragColor = vec4(c, 1.0);
}
`;

/** sky dome, re-centred on the camera every frame */
export function createSky() {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(30000, 48, 24),
    new THREE.ShaderMaterial({uniforms: {...U}, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false}),
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** PMREM environment from the same sky, for the metal of the jet, ship and submarine */
export function buildEnvironment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(50, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: {...U},
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; ${SKY_PARS} ${SKY} void main() { gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0); }`,
      side: THREE.BackSide,
    }),
  );
  scene.add(mesh);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0, 0.1, 100);
  pmrem.dispose();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
  return rt.texture;
}
