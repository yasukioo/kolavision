import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {NOISE} from './glsl';
import {patchStandard} from './materials';

// Procedural vehicles: an F/A-18 Hornet, an Arleigh Burke destroyer and a submarine, built from lathe / extrude primitives.

const V2 = (x: number, y: number) => new THREE.Vector2(x, y);

function lathe(profile: [number, number][], seg = 40) {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => V2(r, y)),
    seg,
  );
}

function shapeFrom(pts: [number, number][]) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

function slab(pts: [number, number][], depth: number, bevel = 0.06) {
  const g = new THREE.ExtrudeGeometry(shapeFrom(pts), {depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4});
  g.translate(0, 0, -depth / 2);
  return g;
}

// ------------------------------------------------------------------------------------------------ F/A-18 Hornet

/**
 * Surface detail for the airframe without any image file: irregular panels with their own shade and a fine joint
 * line, a darker camouflage patch on top, speckled wear, and soot around the engines. Positions are the jet's own.
 */
function paintedSkin(m: THREE.MeshStandardMaterial, toJet = new THREE.Matrix4()) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uToJet = {value: toJet}; // model files store positions in their own units
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkin;\nuniform mat4 uToJet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = (uToJet * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSkin;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 p = vSkin;
  // panel layout: rows along the fuselage, staggered across
  float row = floor(p.z / 1.55);
  vec2 cell = vec2((p.x + hash12(vec2(row, 3.0)) * 1.7) / 1.3, p.z / 1.55);
  float shade = hash12(floor(cell) + floor(p.y * 2.0) * 7.0);
  vec2 edge = min(fract(cell), 1.0 - fract(cell)) * vec2(1.3, 1.55);
  vec2 w = fwidth(p.xz);
  float joint = max(1.0 - smoothstep(0.008, 0.008 + w.x, edge.x), 1.0 - smoothstep(0.008, 0.008 + w.y, edge.y));
  float fine = 1.0 - smoothstep(0.05, 0.3, max(w.x, w.y));
  float camo = smoothstep(0.5, 0.56, fbm3(p.xz * 0.34 + 11.0));
  diffuseColor.rgb *= (0.95 + 0.1 * shade) * (1.0 - 0.2 * camo) * (0.9 + 0.2 * vnoise(p.xz * 9.0 + p.y * 5.0));
  diffuseColor.rgb *= 1.0 - 0.24 * joint * fine;
  float soot = smoothstep(4.5, 8.2, p.z) * (1.0 - smoothstep(0.7, 2.0, abs(p.x))) * (0.4 + 0.6 * vnoise(p.xz * vec2(5.0, 1.2)));
  diffuseColor.rgb *= 1.0 - 0.55 * soot;
}`,
      );
  };
  m.customProgramCacheKey = () => 'airframe';
  return m;
}

/**
 * A Hornet exhaust nozzle, its front at (x, y, z): a ring of overlapping petals that close in toward the back, each
 * ending in its own tip, around a dark hollow barrel with the flame holder deep inside.
 */
function buildNozzle(g: THREE.Group, x: number, y: number, z: number) {
  const metal = (color: string, roughness: number) => new THREE.MeshStandardMaterial({color, metalness: 0.85, roughness, side: THREE.DoubleSide, flatShading: true});
  const petal = metal('#5a544e', 0.42);
  const seam = metal('#2b2926', 0.55);
  const liner = metal('#17150f', 0.7);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, dz: number) => {
    geo.translate(x, y, z + dz);
    g.add(new THREE.Mesh(geo, m));
  };
  const tube = (front: number, back: number, len: number, seg: number) => new THREE.CylinderGeometry(back, front, len, seg, 1, true).rotateX(Math.PI / 2);

  add(tube(0.52, 0.5, 0.3, 28), seam, 0.1); // the fixed collar
  const N = 14;
  const len = 0.95;
  for (let i = 0; i < N; i++) {
    // one petal: a slightly open slice of the converging cone, so a dark gap shows between neighbours
    const geo = new THREE.CylinderGeometry(0.4, 0.5, len, 2, 1, true, (i / N) * Math.PI * 2, (Math.PI * 2 * 0.86) / N);
    geo.rotateX(Math.PI / 2);
    add(geo, petal, 0.2 + len / 2);
    // its pointed tip, continuing the taper
    const mid = ((i + 0.43) / N) * Math.PI * 2;
    const tip = new THREE.ConeGeometry(0.075, 0.2, 3, 1, true).rotateX(Math.PI / 2).scale(1, 0.35, 1);
    tip.rotateZ(-mid);
    tip.translate(Math.sin(mid) * 0.395, -Math.cos(mid) * 0.395, 0);
    add(tip, petal, 0.2 + len + 0.08);
  }
  add(tube(0.44, 0.36, 1.1, 28), liner, 0.6); // inner barrel
  add(new THREE.CircleGeometry(0.43, 28), new THREE.MeshBasicMaterial({color: '#050403', side: THREE.DoubleSide}), 0.12);
  add(new THREE.TorusGeometry(0.22, 0.022, 6, 24), liner, 0.2); // flame holder
  add(new THREE.ConeGeometry(0.09, 0.3, 12).rotateX(Math.PI / 2), seam, 0.28);
}

/**
 * F/A-18 Hornet, about 17 m long and 12.3 m span, nose toward −z: leading-edge root extensions, trapezoid wing
 * with wingtip Sidewinders, side intakes, twin outward-canted fins set ahead of the stabilators, close-set engines.
 * Planforms are written as [x = out from the centre line, z = aft].
 */
export function buildJet() {
  const g = new THREE.Group();
  const mat = (color: string, metalness = 0.35, roughness = 0.55) => paintedSkin(new THREE.MeshStandardMaterial({color, metalness, roughness}));
  const skin = mat('#8d969f');
  const belly = mat('#a7afb6');
  const dark = mat('#4b535b', 0.5, 0.5);
  const black = mat('#15181c', 0.6, 0.5);
  const white = mat('#e6e8ea', 0.2, 0.4);
  const glass = mat('#7a6a3c', 1.0, 0.08);

  /** a flat surface from a planform, mirrored to both sides */
  const pair = (pts: [number, number][], thick: number, y: number, m: THREE.Material) => {
    for (const side of [1, -1]) {
      const geo = slab(
        pts.map(([x, z]) => [x * side, z] as [number, number]),
        thick,
        thick * 0.3,
      );
      geo.rotateX(Math.PI / 2);
      geo.translate(0, y, 0);
      g.add(new THREE.Mesh(geo, m));
    }
  };
  /** body of revolution along z from [radius, z] stations, squashed to an ellipse */
  const tube = (stations: [number, number][], sx: number, sy: number, x: number, y: number, m: THREE.Material, seg = 28) => {
    const geo = lathe(
      stations.map(([r, z]) => [r, z] as [number, number]),
      seg,
    );
    geo.rotateX(Math.PI / 2);
    geo.scale(sx, sy, 1);
    geo.translate(x, y, 0);
    const mesh = new THREE.Mesh(geo, m);
    g.add(mesh);
    return mesh;
  };

  // radome + forward fuselage, then the wide mid body
  tube([[0.02, -8.55], [0.2, -8.0], [0.38, -7.2], [0.55, -6.0]], 1, 1, 0, 0, dark);
  tube([[0.55, -6.0], [0.68, -4.6], [0.76, -2.6], [0.8, -0.5], [0.74, 1.5]], 1, 1.02, 0, 0, skin);
  tube([[0.35, -2.8], [0.95, -1.0], [1.05, 1.5], [1.02, 4.5], [0.9, 6.4], [0.72, 7.2]], 1.45, 0.62, 0, -0.08, skin);
  // canopy and dorsal spine
  const canopy = new THREE.SphereGeometry(1, 28, 14);
  canopy.scale(0.45, 0.55, 1.75);
  canopy.translate(0, 0.58, -4.1);
  g.add(new THREE.Mesh(canopy, glass));
  tube([[0.3, -3.0], [0.46, -1.0], [0.4, 2.0], [0.18, 4.8], [0.02, 5.6]], 1.1, 0.9, 0, 0.45, skin, 16);

  // leading-edge root extensions, wing, stabilators
  pair([[0.55, -5.0], [0.95, -3.6], [1.75, -0.6], [1.85, 0.4], [0.6, 0.6]], 0.1, 0.16, skin);
  pair([[1.2, -0.5], [6.05, 2.25], [6.05, 3.85], [1.2, 4.0]], 0.17, 0.08, skin);
  pair([[0.85, 5.3], [3.35, 7.25], [3.35, 8.2], [1.55, 8.35], [0.85, 7.6]], 0.11, -0.12, skin);

  // twin fins, canted out, ahead of the stabilators
  for (const side of [-1, 1]) {
    const fin = slab(
      [
        [2.6, 0],
        [6.0, 0],
        [6.55, 2.95],
        [5.15, 2.95],
      ],
      0.11,
      0.035,
    );
    fin.rotateY(-Math.PI / 2); // shape x → z (aft), shape y → up
    fin.rotateZ(-side * 0.35);
    fin.translate(side * 0.98, 0.28, 0);
    g.add(new THREE.Mesh(fin, skin));
  }

  for (const side of [-1, 1]) {
    // intake trunk under the root extension, with a dark mouth and splitter plate
    tube([[0.5, -1.9], [0.56, -0.5], [0.6, 2.0], [0.55, 4.6]], 0.85, 1.05, side * 1.02, -0.42, belly, 20);
    const mouth = new THREE.CircleGeometry(0.46, 20);
    mouth.scale(0.85, 1.05, 1);
    mouth.rotateY(Math.PI);
    mouth.translate(side * 1.02, -0.42, -1.91);
    g.add(new THREE.Mesh(mouth, black));
    // engine and nozzle petals
    tube([[0.55, 4.4], [0.55, 6.8], [0.5, 7.5]], 1, 1, side * 0.55, -0.22, dark);
    buildNozzle(g, side * 0.55, -0.22, 7.45);
    // wingtip AIM-9 on its rail, and an AIM-120 under each wing
    for (const [x, y, z0, len] of [
      [side * 6.17, 0.08, 1.4, 3.0],
      [side * 3.4, -0.45, 1.2, 3.4],
    ]) {
      tube([[0.01, z0], [0.1, z0 + 0.45], [0.1, z0 + len], [0.01, z0 + len + 0.05]], 1, 1, x, y, white, 10);
      for (const roll of [Math.PI / 4, -Math.PI / 4]) {
        const tail = new THREE.BoxGeometry(0.62, 0.025, 0.34);
        tail.rotateZ(roll);
        tail.translate(x, y, z0 + len - 0.2);
        g.add(new THREE.Mesh(tail, dark));
      }
    }
    const pylon = new THREE.BoxGeometry(0.12, 0.45, 1.6);
    pylon.translate(side * 3.4, -0.2, 2.6);
    g.add(new THREE.Mesh(pylon, skin));
  }

  // wingtip nav lights
  const lamp = new THREE.SphereGeometry(0.08, 8, 6);
  for (const [x, c] of [
    [-6.3, '#ff3030'],
    [6.3, '#30ff70'],
  ] as const) {
    const m = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(8)}));
    m.position.set(x, 0.08, 3.9);
    g.add(m);
  }
  return g;
}

/**
 * Swap the built-in airframe for `models/fa18f.glb` when that file is present (it is not part of the repository:
 * see .gitignore). The model is turned nose to −z, scaled to the Super Hornet's 18.3 m and centred.
 * Resolves false, leaving the built-in jet, when there is no file.
 */
export async function loadJetModel(jet: THREE.Group) {
  const res = await fetch(`${import.meta.env.BASE_URL}models/fa18ef.glb`);
  // a dev server answers a missing file with its HTML page
  if (!res.ok || res.headers.get('content-type')?.includes('text/html')) return false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const {scene} = await loader.parseAsync(await res.arrayBuffer(), '');
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  // the canopy sits forward of the middle: that end is the nose
  const glass = new THREE.Box3();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).name.toLowerCase() === 'glass') glass.expandByObject(mesh);
  });
  const nose = glass.getCenter(new THREE.Vector3()).sub(centre).setY(0);
  if (Math.abs(nose.x) > Math.abs(nose.z)) nose.set(Math.sign(nose.x), 0, 0);
  else nose.set(0, 0, Math.sign(nose.z));
  scene.position.sub(centre);
  const turn = new THREE.Group();
  turn.add(scene);
  turn.quaternion.setFromUnitVectors(nose, new THREE.Vector3(0, 0, -1));
  turn.scale.setScalar(18.3 / Math.max(size.x, size.z));
  jet.clear();
  jet.add(turn);
  // the file carries flat colours only; paint the grey surfaces with the same skin as the built-in airframe
  jet.updateMatrixWorld(true);
  const toJet = jet.matrixWorld.clone().invert();
  turn.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (/glass|side_color|engine/i.test(m.name) || m.color.r < 0.1) return;
    mesh.material = paintedSkin(m.clone(), toJet.clone().multiply(mesh.matrixWorld));
  });
  return true;
}

// ------------------------------------------------------------------------------------------------ Arleigh Burke

/** lofted hull: stations along x (stern → bow) with deck height, deck half-beam and waterline half-beam */
function loftHull(mat: THREE.Material) {
  // x, deck y, deck half-beam, waterline half-beam
  const st: [number, number, number, number][] = [
    [-77, 5.6, 8.6, 7.6],
    [-60, 5.6, 9.6, 8.6],
    [-30, 5.8, 10, 9],
    [-4, 8.6, 10, 8.9],
    [20, 8.8, 9.8, 8.2],
    [42, 9.4, 8.2, 5.6],
    [58, 10.4, 5.6, 2.9],
    [70, 11.6, 2.6, 0.9],
    [77, 12.4, 0.12, 0.05],
  ];
  const ring = ([x, dy, db, wb]: [number, number, number, number]) => {
    const rake = x > 40 ? (x - 40) * 0.12 : 0; // the stem rakes forward toward the deck
    return [
      [x + rake, dy, db],
      [x, 0.6, wb],
      [x - rake, -5, wb * 0.45],
      [x - rake, -5, -wb * 0.45],
      [x, 0.6, -wb],
      [x + rake, dy, -db],
    ];
  };
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < st.length - 1; i++) {
    const p = ring(st[i]);
    const q = ring(st[i + 1]);
    for (let k = 0; k < 6; k++) quad(p[k], q[k], q[(k + 1) % 6], p[(k + 1) % 6]);
  }
  const s = ring(st[0]);
  quad(s[0], s[1], s[4], s[5]);
  quad(s[1], s[2], s[3], s[4]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/** a deckhouse whose walls lean in (stealth tumblehome): footprint polygon [x, z], scaled at the top */
function deckhouse(plan: [number, number][], y0: number, y1: number, taper: number, mat: THREE.Material) {
  const cx = plan.reduce((a, p) => a + p[0], 0) / plan.length;
  const top = plan.map(([x, z]) => [cx + (x - cx) * taper, z * taper]);
  const pos: number[] = [];
  const n = plan.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = [plan[i][0], y0, plan[i][1]];
    const b = [plan[j][0], y0, plan[j][1]];
    const c = [top[j][0], y1, top[j][1]];
    const d = [top[i][0], y1, top[i][1]];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    pos.push(cx, y1, 0, ...d, ...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/**
 * Arleigh Burke class destroyer, about 155 m, bow toward +x, waterline at y = 0: raised forecastle, 127 mm gun,
 * fore and aft missile cells, four flat SPY-1 array faces, raked mast, two funnel blocks, aft flight deck.
 */
export function buildShip() {
  const g = new THREE.Group();
  const mat = (color: string, roughness = 0.62, metalness = 0.25) => new THREE.MeshStandardMaterial({color, roughness, metalness, side: THREE.DoubleSide, flatShading: true});
  const grey = mat('#6d7680');
  const deck = mat('#555c64', 0.85);
  const dark = mat('#2f343a', 0.8);
  const array = mat('#b9b3a4', 0.55);
  const white = mat('#e3e6e8', 0.5);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  const rod = (a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material) => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, va.distanceTo(vb), 8), m);
    c.position.lerpVectors(va, vb, 0.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    g.add(c);
  };
  g.add(loftHull(grey));

  // foredeck: gun and the forward missile cells
  g.add(deckhouse([[40, -2.6], [46, -2], [46, 2], [40, 2.6]], 9.2, 12.4, 0.62, grey));
  rod([45, 11.3, 0], [52.5, 12.1, 0], 0.28, dark);
  box(9, 0.5, 7, 32, 9.4, 0, dark);
  for (let i = 0; i < 4; i++) box(0.25, 0.65, 7, 28.6 + i * 2.3, 9.4, 0, grey);

  // forward deckhouse: octagonal in plan, so the four corner faces carry the SPY-1 arrays
  const fwd: [number, number][] = [[-2, -5.5], [2, -9.4], [16, -9.4], [24, -4], [24, 4], [16, 9.4], [2, 9.4], [-2, 5.5]];
  g.add(deckhouse(fwd, 8.4, 19, 0.82, grey));
  for (const side of [-1, 1]) {
    for (const [ax, az, bx, bz] of [
      [16, 9.4, 24, 4],
      [2, 9.4, -2, 5.5],
    ]) {
      const face = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.3, 8), array);
      const nx = Math.abs(bz - az);
      const nz = Math.abs(bx - ax);
      const dir = new THREE.Vector3(ax > bx ? -nx : nx, 0, nz * side).normalize();
      face.position.set((ax + bx) / 2, 14.4, ((az + bz) / 2) * 0.93 * side).addScaledVector(dir, 0.35);
      face.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.setY(0.22).normalize());
      g.add(face);
    }
  }
  g.add(deckhouse([[6, -5], [20, -4], [20, 4], [6, 5]], 19, 23, 0.85, grey));
  box(0.3, 1.3, 7.4, 19.4, 21.6, 0, dark); // bridge windows
  box(3, 2.2, 3, 16, 24.2, 0, grey);

  // raked tripod mast with yards and radars
  rod([8, 23, 0], [0, 41, 0], 0.75, grey);
  rod([-1, 19, -4.5], [1.2, 37, 0], 0.4, grey);
  rod([-1, 19, 4.5], [1.2, 37, 0], 0.4, grey);
  rod([3.4, 33.4, -6.5], [3.4, 33.4, 6.5], 0.18, dark);
  rod([1.2, 37.6, -4], [1.2, 37.6, 4], 0.14, dark);
  box(4.6, 0.5, 1.2, 4.6, 36.2, 0, dark);
  rod([0, 41, 0], [-0.6, 47, 0], 0.16, dark);

  // two funnel blocks
  for (const x of [-12, -33]) {
    g.add(deckhouse([[x - 8, -6.5], [x + 7, -6.5], [x + 7, 6.5], [x - 8, 6.5]], x > -20 ? 8 : 5.7, 15.5, 0.78, grey));
    for (const z of [-2.2, 2.2]) {
      box(5.4, 3.6, 2.8, x - 1, 17, z, grey);
      box(5.0, 0.9, 2.4, x - 1.2, 19.1, z, dark);
    }
  }
  // aft deckhouse and hangar, aft missile cells, flight deck
  g.add(deckhouse([[-55, -8], [-43, -8.6], [-43, 8.6], [-55, 8]], 5.6, 13, 0.9, grey));
  for (let i = 0; i < 3; i++) box(0.25, 0.5, 6, -51 + i * 2.4, 13.2, 0, dark);
  box(21, 0.25, 17.4, -66.3, 5.75, 0, deck);
  box(12, 0.08, 0.35, -66, 5.92, 0, white);
  box(0.35, 0.08, 9, -66, 5.92, 0, white);

  // close-in weapon mounts and the small satellite domes
  for (const [x, y] of [
    [24.5, 19],
    [-47, 13],
  ]) {
    box(2, 1.6, 2, x, y + 0.8, 0, grey);
    const dome = new THREE.Mesh(new THREE.CapsuleGeometry(0.9, 1.4, 6, 12), white);
    dome.position.set(x, y + 3, 0);
    g.add(dome);
  }
  for (const z of [-4, 4]) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), white);
    d.position.set(-22, 16.8, z * 1.2);
    g.add(d);
  }
  rod([76, 12.2, 0], [76.6, 16.5, 0], 0.12, dark); // jackstaff
  return g;
}

// ------------------------------------------------------------------------------------------------ submarine

/** a ~110 m submarine, bow toward +x, centred on its hull axis */
export function buildSubmarine() {
  const g = new THREE.Group();
  const hullMat = patchStandard(new THREE.MeshStandardMaterial({color: '#3b454f', metalness: 0.45, roughness: 0.55}), {causticScale: 9});
  const finMat = patchStandard(new THREE.MeshStandardMaterial({color: '#313a43', metalness: 0.4, roughness: 0.6}), {causticScale: 9});
  const propMat = new THREE.MeshStandardMaterial({color: '#8a6a3c', metalness: 0.9, roughness: 0.32});

  const hull = lathe(
    [
      [0, 0],
      [1.0, 0.6],
      [2.2, 5],
      [3.8, 14],
      [5.3, 26],
      [6.1, 38],
      [6.3, 48],
      [6.3, 86],
      [6.05, 95],
      [5.2, 101.5],
      [3.7, 106],
      [1.9, 108.8],
      [0, 110],
    ],
    56,
  );
  hull.rotateZ(-Math.PI / 2);
  hull.translate(-55, 0, 0);
  g.add(new THREE.Mesh(hull, hullMat));

  // the sail: a foil plan extruded upward
  const foil: [number, number][] = [];
  const Ls = 15;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = Ls / 2 - t * Ls; // t = 0 at the rounded leading edge (toward the bow, +x)
    const w = 1.45 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - t * 1.0, 2))) * (1 - Math.pow(t, 6) * 0.6);
    foil.push([x, w]);
  }
  const plan = [...foil, ...foil.slice().reverse().map(([x, w]) => [x, -w] as [number, number])];
  const sail = new THREE.ExtrudeGeometry(shapeFrom(plan), {depth: 9.5, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 3});
  sail.rotateX(-Math.PI / 2);
  sail.translate(24, 4.6, 0);
  g.add(new THREE.Mesh(sail, hullMat));
  // sail planes
  const sp = slab(
    [
      [0, 0],
      [3.2, 0],
      [2.6, 4.4],
      [0.8, 4.4],
    ],
    0.32,
  );
  sp.rotateX(Math.PI / 2);
  const spR = sp.clone().translate(19.5, 11.2, 1.3);
  const spL = sp.clone().scale(1, 1, -1).translate(19.5, 11.2, -1.3);
  g.add(new THREE.Mesh(spR, finMat), new THREE.Mesh(spL, finMat));

  // cruciform stern fins
  const fin = slab(
    [
      [0, 0],
      [9, 0],
      [7.5, 5.6],
      [2.5, 5.6],
    ],
    0.45,
  );
  for (let k = 0; k < 4; k++) {
    const f = fin.clone();
    f.translate(-46, 2.2, 0);
    f.rotateX((k * Math.PI) / 2);
    g.add(new THREE.Mesh(f, finMat));
  }
  // propeller: hub + seven skewed blades
  const prop = new THREE.Group();
  const hub = new THREE.ConeGeometry(1.0, 2.6, 20);
  hub.rotateZ(Math.PI / 2);
  prop.add(new THREE.Mesh(hub, propMat));
  const blade = new THREE.SphereGeometry(1, 12, 8);
  blade.scale(0.18, 2.4, 0.75);
  blade.translate(0, 2.6, 0);
  for (let k = 0; k < 7; k++) {
    const b = new THREE.Mesh(blade, propMat);
    b.rotation.set((k / 7) * Math.PI * 2, 0, 0);
    b.rotateY(0.55);
    prop.add(b);
  }
  prop.position.set(-56.2, 0, 0);
  g.add(prop);
  return {group: g, prop};
}
