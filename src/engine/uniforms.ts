import * as THREE from 'three';

const c = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);

/** Colour palette (sRGB hex; THREE.Color converts to linear). */
export const PAL = {
  zenith: '#1a52a6',
  horizon: '#a6c6e0',
  ground: '#5b6870',
  sun: '#fff1dc',
  hazeAbove: '#a6c6e0',
  cloudFog: '#e6ecf2',
  underShallow: '#0f6a86',
  underDeep: '#04283c',
  grid: '#5fd4ff',
};

/**
 * One set of uniform objects shared by reference by every custom material ({...U} spreads keep the references).
 * The engine writes `.value` once per frame (or per pass) and every shader sees it.
 */
export const U = {
  uTime: {value: 0},
  uCam: {value: new THREE.Vector3()},
  uSunDir: {value: new THREE.Vector3(-0.3, 0.36, 0.88).normalize()},
  uSunCol: {value: c(PAL.sun, 1.0)},
  uZenith: {value: c(PAL.zenith)},
  uHorizon: {value: c(PAL.horizon)},
  uGround: {value: c(PAL.ground)},
  /** +1 rendering the above-water view, −1 the underwater view */
  uSide: {value: 1},
  /** 0..1: how much the sky / far field is swallowed by cloud fog */
  uSkyFog: {value: 0},
  uFogCol: {value: c(PAL.hazeAbove)},
};
