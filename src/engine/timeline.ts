import {range, smooth, Track} from './util';

/**
 * Scroll choreography, p ∈ [0, 1]: one unbroken camera move, metres throughout.
 *   0.00–0.10  云端   above a sea of cloud, a jet flying alongside
 *   0.10–0.26  穿云   the jet peels off, the camera dives through the deck
 *   0.26–0.45  大地   down a river valley between ranges, toward a coastal city; geo grid on the terrain
 *   0.45–0.64  海面   over the beach and out to sea, skimming the swell; a frigate on the horizon
 *   0.64–0.86  水下   through the surface (over-under), down into blue, a submarine emerges
 *   0.86–1.00  平台   the submarine hangs beside the platform card
 */
type Key = [number, number, number, number, number, number, number];
// p, camera x y z, look-at x y z
const PATH: Key[] = [
  [0.0, 0, 2500, -7400, 0, 2440, -6400],
  [0.07, 0, 2470, -7050, 0, 2380, -6050],
  [0.13, 0, 2080, -6420, 0, 1500, -5300],
  [0.19, 0, 1380, -5720, 0, 1060, -4600],
  [0.26, 40, 1020, -4850, 80, 640, -3450],
  [0.34, 150, 600, -3100, 40, 200, -1800],
  [0.42, 20, 270, -1900, 40, 30, -700],
  [0.5, 40, 130, -800, 30, 20, 500],
  [0.57, 0, 28, 700, 0, 7, 2200],
  [0.62, 0, 9, 1120, 0, 1.2, 2200],
  [0.655, 0, 0.55, 1300, 0, -7, 1900],
  [0.675, 0, -0.55, 1325, 0, -11, 1900],
  [0.71, 0, -13, 1420, 0, -38, 1900],
  [0.78, -70, -35, 1690, 0, -45, 1900],
  [0.86, -45, -42, 1748, 0, -44, 1900],
  [1.0, 0, -42, 1722, 0, -43, 1900],
];

const col = (i: number) => new Track(PATH.map((k) => [k[0], k[i]] as [number, number]));
const T = {
  cx: col(1),
  cy: col(2),
  cz: col(3),
  tx: col(4),
  ty: col(5),
  tz: col(6),
  fov: new Track([
    [0, 38],
    [0.2, 44],
    [0.45, 42],
    [0.6, 40],
    [0.72, 46],
    [1, 40],
  ]),
  // horizontal lens shift (fraction of width): subject right of the copy, then left of the platform card
  shiftX: new Track([
    [0, -0.07],
    [0.1, -0.07],
    [0.2, -0.02],
    [0.45, -0.04],
    [0.64, -0.02],
    [0.72, -0.07],
    [0.86, -0.06],
    [0.94, 0.2],
    [1, 0.2],
  ]),
  // the jet, in camera space (x right, y up, z forward = −z)
  jetX: new Track([
    [0, 5.5],
    [0.07, 5.0],
    [0.15, 30],
    [0.2, 60],
  ]),
  jetY: new Track([
    [0, -3.2],
    [0.07, -3.6],
    [0.15, -70],
    [0.2, -220],
  ]),
  jetZ: new Track([
    [0, -40],
    [0.07, -38],
    [0.15, -260],
    [0.2, -700],
  ]),
  jetRoll: new Track([
    [0, 0.06],
    [0.07, 0.1],
    [0.12, -0.9],
    [0.2, -0.6],
  ]),
  jetPitch: new Track([
    [0, 0],
    [0.07, 0],
    [0.12, -0.25],
    [0.2, -0.45],
  ]),
};

export interface Frame {
  cx: number;
  cy: number;
  cz: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
  shiftX: number;
  wire: number; // 0..1 how far the wireframe half has slid in over the land
  jet: number; // 0..1 jet present
  jx: number;
  jy: number;
  jz: number;
  jRoll: number;
  jPitch: number;
  jYaw: number; // nose turned left of the flight line, so the plume is seen at an angle
  ship: number; // 0..1 how far the frigate has steamed
  card: number; // 0..1 platform card
}

export function makeFrame(): Frame {
  return {cx: 0, cy: 0, cz: 0, tx: 0, ty: 0, tz: 0, fov: 40, shiftX: 0, wire: 0, jet: 1, jx: 0, jy: 0, jz: 0, jRoll: 0, jPitch: 0, jYaw: 0, ship: 0, card: 0};
}

export function sample(p: number, f: Frame): Frame {
  f.cx = T.cx.at(p);
  f.cy = T.cy.at(p);
  f.cz = T.cz.at(p);
  f.tx = T.tx.at(p);
  f.ty = T.ty.at(p);
  f.tz = T.tz.at(p);
  f.fov = T.fov.at(p);
  f.shiftX = T.shiftX.at(p);
  // held all the way over the land; dropped only once the camera is out at sea, before it can see the seabed
  f.wire = smooth(range(p, 0.27, 0.34)) * (1 - smooth(range(p, 0.6, 0.63)));
  f.jet = 1 - smooth(range(p, 0.16, 0.2));
  f.jx = T.jetX.at(p);
  f.jy = T.jetY.at(p);
  f.jz = T.jetZ.at(p);
  f.jRoll = T.jetRoll.at(p);
  f.jPitch = T.jetPitch.at(p);
  f.jYaw = 0.42 * (1 - smooth(range(p, 0.09, 0.15)));
  f.ship = range(p, 0.45, 0.68);
  f.card = smooth(range(p, 0.88, 0.95));
  return f;
}

/** camera path keys, exported for the terrain-clearance check */
export const PATH_KEYS = PATH;
