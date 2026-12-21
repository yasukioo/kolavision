import * as THREE from 'three';
import {patchStandard} from './materials';

// Procedural vehicles: a twin-tail jet, a frigate and a submarine, built from lathe / extrude primitives.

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

// ------------------------------------------------------------------------------------------------ jet

/** a twin-engine, twin-tail fighter, ~18 m, nose toward −z */
export function buildJet() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({color: '#8a949f', metalness: 0.55, roughness: 0.4});
  const dark = new THREE.MeshStandardMaterial({color: '#3b4148', metalness: 0.6, roughness: 0.5});
  const glass = new THREE.MeshStandardMaterial({color: '#1a2430', metalness: 0.9, roughness: 0.06});

  // fuselage along +y, then turned so the nose points −z
  const body = lathe(
    [
      [0, 0],
      [0.62, 0.05],
      [0.95, 1.2],
      [1.08, 4.5],
      [1.05, 9.5],
      [0.86, 12.6],
      [0.55, 14.8],
      [0.22, 16.6],
      [0.0, 17.6],
    ],
    36,
  );
  body.scale(1.15, 1, 0.78);
  body.rotateX(-Math.PI / 2);
  body.translate(0, 0, 8.8);
  g.add(new THREE.Mesh(body, skin));

  const canopy = new THREE.SphereGeometry(1, 24, 12);
  canopy.scale(0.5, 0.48, 2.0);
  canopy.translate(0, 0.62, -4.6);
  g.add(new THREE.Mesh(canopy, glass));

  // wings: a cranked delta, flat in xz
  const wingR = slab(
    [
      [0.6, -2.6],
      [2.2, -1.6],
      [6.8, 2.3],
      [6.8, 3.4],
      [0.6, 4.6],
    ],
    0.2,
  );
  wingR.rotateX(Math.PI / 2);
  const wingL = wingR.clone().scale(-1, 1, 1);
  for (const w of [wingR, wingL]) {
    w.translate(0, -0.1, 0);
    g.add(new THREE.Mesh(w, skin));
  }
  const stabR = slab(
    [
      [0.9, 5.6],
      [3.6, 7.4],
      [3.6, 8.1],
      [0.9, 8.6],
    ],
    0.14,
  );
  stabR.rotateX(Math.PI / 2);
  const stabL = stabR.clone().scale(-1, 1, 1);
  g.add(new THREE.Mesh(stabR, skin), new THREE.Mesh(stabL, skin));

  // twin canted fins
  for (const side of [-1, 1]) {
    const fin = slab(
      [
        [4.2, 0],
        [7.6, 0],
        [8.4, 2.7],
        [7.3, 2.7],
      ],
      0.14,
    );
    // shape x → z (aft), shape y → up
    fin.rotateY(-Math.PI / 2);
    fin.rotateZ(-side * 0.32);
    fin.translate(side * 1.05, 0.4, 0);
    g.add(new THREE.Mesh(fin, skin));
  }

  // engines + glowing nozzles
  for (const side of [-1, 1]) {
    const nac = new THREE.CylinderGeometry(0.55, 0.62, 5.5, 20, 1, true);
    nac.rotateX(Math.PI / 2);
    nac.translate(side * 0.62, -0.25, 6.4);
    g.add(new THREE.Mesh(nac, dark));
    const glow = new THREE.CircleGeometry(0.4, 24);
    glow.translate(side * 0.62, -0.25, 9.16);
    const gm = new THREE.MeshBasicMaterial({color: new THREE.Color('#ff7a2e').multiplyScalar(2), side: THREE.DoubleSide});
    g.add(new THREE.Mesh(glow, gm));
  }

  // wingtip nav lights
  const red = new THREE.MeshBasicMaterial({color: new THREE.Color('#ff3030').multiplyScalar(8)});
  const green = new THREE.MeshBasicMaterial({color: new THREE.Color('#30ff70').multiplyScalar(8)});
  const lamp = new THREE.SphereGeometry(0.09, 8, 6);
  const l = new THREE.Mesh(lamp, red);
  l.position.set(-6.85, -0.05, 2.9);
  const r = new THREE.Mesh(lamp, green);
  r.position.set(6.85, -0.05, 2.9);
  g.add(l, r);
  return g;
}

// ------------------------------------------------------------------------------------------------ frigate

/** a ~130 m frigate, bow toward +x, waterline at y = 0 */
export function buildShip() {
  const g = new THREE.Group();
  const grey = new THREE.MeshStandardMaterial({color: '#7d8690', metalness: 0.25, roughness: 0.6});
  const deck = new THREE.MeshStandardMaterial({color: '#5d656e', metalness: 0.2, roughness: 0.8});
  const L = 130;
  const hull = new THREE.BoxGeometry(L, 13, 16, 40, 4, 6);
  const pa = hull.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    let y = pa.getY(i);
    let z = pa.getZ(i);
    const t = (x + L / 2) / L; // 0 stern … 1 bow
    const bow = t > 0.6 ? 1 - Math.pow((t - 0.6) / 0.4, 1.7) : 1;
    const keel = (y + 6.5) / 13; // 0 keel … 1 deck
    z *= Math.max(0.02, bow) * (0.55 + 0.45 * Math.sqrt(keel));
    if (t > 0.85 && y > 0) y += (t - 0.85) * 18; // sheer at the bow
    pa.setXYZ(i, x, y, z);
  }
  hull.computeVertexNormals();
  hull.translate(0, 2.5, 0);
  g.add(new THREE.Mesh(hull, grey));
  const blocks: [number, number, number, number, number, number][] = [
    // x, y, z, w, h, d
    [-6, 13, 0, 34, 8, 12.5],
    [2, 19.5, 0, 16, 6, 10],
    [-30, 12.5, 0, 18, 7, 11],
    [26, 10.5, 0, 6, 3, 6],
  ];
  for (const [x, y, z, w, h, d] of blocks) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), grey);
    b.position.set(x, y, z);
    g.add(b);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 18, 8), deck);
  mast.position.set(2, 31, 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 10), new THREE.MeshStandardMaterial({color: '#dfe3e6', roughness: 0.5}));
  dome.position.set(2, 41, 0);
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 9, 8), deck);
  gun.rotation.z = Math.PI / 2 - 0.15;
  gun.position.set(33, 12.8, 0);
  const funnel = new THREE.Mesh(new THREE.BoxGeometry(7, 7, 6), deck);
  funnel.position.set(-20, 19, 0);
  g.add(mast, dome, gun, funnel);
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
