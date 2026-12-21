import * as THREE from 'three';

// Afterburner plumes: for each nozzle a bright core inside a softer outer flame, both additive cones shaded along
// their length (shock diamonds, flicker), plus a small glow disc in the nozzle mouth.

const VERT = /* glsl */ `
varying float vT;
varying float vFacing;
uniform float uLength;
void main() {
  vT = clamp(position.z / uLength, 0.0, 1.0);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
varying float vT;
varying float vFacing;
uniform float uTime;
uniform vec3 uNear;
uniform vec3 uFar;
uniform float uGain;
uniform float uDiamonds;
uniform float uSolid; // 1: a coloured veil (shows against bright cloud), 0: added light
void main() {
  // multisampling can extrapolate the varyings a little past their range: a negative pow() base is NaN, and bloom
  // spreads a single NaN pixel over the whole frame
  float t = clamp(vT, 0.0, 1.0);
  float facing = clamp(vFacing, 0.0, 1.0);
  float flicker = 0.88 + 0.12 * sin(uTime * 47.0 + vT * 31.0) * sin(uTime * 29.0 - vT * 17.0);
  float body = pow(1.0 - t, 1.4);
  float rings = 1.0 + uDiamonds * pow(max(sin(t * 34.0 - 1.2), 0.0001), 6.0) * (1.0 - t);
  // thin at the silhouette, dense through the middle
  float soft = pow(facing + 0.0001, 1.6);
  vec3 c = mix(uNear, uFar, smoothstep(0.05, 0.7, vT));
  float k = body * rings * soft * flicker;
  gl_FragColor = uSolid > 0.5 ? vec4(c * uGain * (0.6 + 0.4 * rings), clamp(k * 1.5, 0.0, 0.92)) : vec4(c * uGain * k, 1.0);
}
`;

export class Afterburner {
  readonly group = new THREE.Group();
  private time = {value: 0};

  /** nozzle mouths in the jet's own frame (nose −z), and their radius */
  constructor(nozzles: THREE.Vector3[], radius: number) {
    for (const at of nozzles) {
      const g = new THREE.Group();
      g.position.copy(at);
      g.add(this.plume(radius * 1.25, 10, '#ffb45a', '#ff3b0a', 1.6, 0.5, true), this.plume(radius * 0.7, 5.5, '#dbe8ff', '#5f74ff', 3.4, 1.6, false));
      const glow = new THREE.Mesh(
        new THREE.CircleGeometry(radius * 0.7, 24),
        new THREE.MeshBasicMaterial({color: new THREE.Color('#ffb070').multiplyScalar(2.6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide}),
      );
      glow.position.z = 0.02;
      g.add(glow);
      this.group.add(g);
    }
  }

  private plume(radius: number, length: number, near: string, far: string, gain: number, diamonds: number, solid: boolean) {
    // a cone along +z, mouth at the origin
    const geo = new THREE.CylinderGeometry(radius * 0.12, radius, length, 24, 24, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, length / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: {uTime: this.time, uLength: {value: length}, uNear: {value: new THREE.Color(near)}, uFar: {value: new THREE.Color(far)}, uGain: {value: gain}, uDiamonds: {value: diamonds}, uSolid: {value: solid ? 1 : 0}},
      vertexShader: VERT,
      fragmentShader: FRAG,
      blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = solid ? 8 : 9; // after the clouds
    return mesh;
  }

  update(t: number) {
    this.time.value = t;
    // the plume breathes a little in length
    for (const g of this.group.children) g.scale.z = 1 + 0.05 * Math.sin(t * 13 + g.position.x * 7);
  }
}

/**
 * The two nozzle mouths of a loaded model: the rearmost vertices of its engine meshes, split left and right.
 * Null when the model has no recognisable engine material.
 */
export function findNozzles(jet: THREE.Object3D): {at: THREE.Vector3[]; radius: number} | null {
  jet.updateMatrixWorld(true);
  const toJet = jet.matrixWorld.clone().invert();
  const pts: THREE.Vector3[] = [];
  jet.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !/engine/i.test((mesh.material as THREE.Material).name)) return;
    const p = mesh.geometry.attributes.position;
    const m = toJet.clone().multiply(mesh.matrixWorld);
    for (let i = 0; i < p.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
  });
  if (!pts.length) return null;
  const back = Math.max(...pts.map((v) => v.z));
  const at: THREE.Vector3[] = [];
  let radius = 0;
  for (const side of [-1, 1]) {
    const lip = pts.filter((v) => v.z > back - 0.2 && v.x * side > 0.05);
    if (lip.length < 6) return null;
    const box = new THREE.Box3().setFromPoints(lip);
    const c = box.getCenter(new THREE.Vector3());
    at.push(new THREE.Vector3(c.x, c.y, box.max.z - 0.15));
    radius += (box.max.x - box.min.x) / 4;
  }
  return {at, radius};
}
