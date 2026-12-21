import * as THREE from 'three';
import {CAUSTIC, NOISE} from './glsl';

/** uniforms the patched standard materials share */
export const MU = {
  uTime: {value: 0},
  uGrid: {value: 0},
  uScan: {value: new THREE.Vector3(0, -2000, 0)}, // x, z, radius of the sweeping scan ring
  uGridCol: {value: new THREE.Color('#5fd4ff')},
  uCausticK: {value: 1},
};

/**
 * Patch a MeshStandardMaterial: world position varying, caustics on everything below the waterline,
 * and (optionally) the geographic grid / contour / scan overlay on dry land.
 */
export function patchStandard(mat: THREE.MeshStandardMaterial, opts: {grid?: boolean; windows?: boolean; causticScale?: number} = {}) {
  const grid = !!opts.grid;
  const windows = !!opts.windows;
  const cs = (opts.causticScale ?? 22).toFixed(1);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, MU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
#ifdef USE_INSTANCING
  vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWPos;
uniform float uTime;
uniform float uGrid;
uniform vec3 uScan;
uniform vec3 uGridCol;
uniform float uCausticK;
${NOISE}
${CAUSTIC}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
${
  grid
    ? `{
  // ground cover finer than the mesh: fields, scrub, broken rock
  float a = fbm3(vWPos.xz * 0.011);
  float b = fbm3(vWPos.xz * 0.07 + 31.0);
  float near = 1.0 - smoothstep(0.5, 9.0, fwidth(vWPos.x) + fwidth(vWPos.z));
  diffuseColor.rgb *= 0.55 + 0.9 * mix(0.5, a, 0.8) * mix(1.0, 0.6 + 0.8 * b, near);
}`
    : ''
}
${
  windows
    ? `{
  // glazing: storeys and bays from world position, faded to its average where it gets sub-pixel
  vec3 fnw = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
  if (abs(fnw.y) < 0.5) {
    vec2 tang = normalize(vec2(-fnw.z, fnw.x));
    vec2 q = vec2(dot(vWPos.xz, tang) / 4.6, vWPos.y / 4.0);
    vec2 w = abs(fract(q) - 0.5);
    float win = step(w.x, 0.36) * step(w.y, 0.31);
    float px = max(fwidth(q.x), fwidth(q.y));
    win = mix(win, 0.45, smoothstep(0.25, 0.8, px));
    vec3 pane = vec3(0.05, 0.085, 0.12) * (0.7 + 0.9 * hash12(floor(q)));
    diffuseColor.rgb = mix(diffuseColor.rgb, pane, win * 0.85);
  }
}`
    : ''
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
${
  grid
    ? `{
  float e = 6.0;
  vec2 bp = vWPos.xz * 0.03;
  float h0 = fbm3(bp);
  vec2 bg = vec2(fbm3(bp + vec2(e * 0.03, 0.0)) - h0, fbm3(bp + vec2(0.0, e * 0.03)) - h0);
  float bn = 1.0 - smoothstep(2.0, 24.0, fwidth(vWPos.x) + fwidth(vWPos.z));
  normal = normalize(normal - (viewMatrix * vec4(bg.x, 0.0, bg.y, 0.0)).xyz * 1.5 * bn);
}`
    : ''
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  float under = smoothstep(0.3, -1.5, vWPos.y);
  if (under > 0.0) {
    vec2 cuv = vWPos.xz / ${cs};
    float ca = causticTile(cuv, uTime * 0.55);
    float cb = causticTile(cuv * 1.31 + 0.37, uTime * 0.47 + 3.0);
    // light comes from above: only up-facing surfaces catch it (and the xz projection never smears down a side)
    float upN = abs(normalize(cross(dFdx(vWPos), dFdy(vWPos))).y);
    float k = exp(vWPos.y * 0.022) * smoothstep(0.3, 0.85, upN);
    totalEmissiveRadiance += diffuseColor.rgb * (ca * 0.7 + cb * 0.5) * k * under * uCausticK * 1.6;
  }
}
${
  grid
    ? `if (uGrid > 0.001 && vWPos.y > 5.0) {
  vec2 g = abs(fract(vWPos.xz / 500.0 - 0.5) - 0.5) * 500.0;
  vec2 gw = fwidth(vWPos.xz);
  float line = 1.0 - smoothstep(0.0, 1.0, min(g.x / (gw.x * 1.4 + 1.2), g.y / (gw.y * 1.4 + 1.2)));
  float ch = abs(fract(vWPos.y / 50.0 - 0.5) - 0.5) * 50.0;
  float cw = fwidth(vWPos.y);
  float contour = 1.0 - smoothstep(0.0, 1.0, ch / (cw * 1.2 + 0.15));
  float r = length(vWPos.xz - uScan.xy);
  float ring = exp(-pow((r - uScan.z) / 55.0, 2.0)) * (1.0 - smoothstep(2200.0, 3400.0, uScan.z));
  float trail = smoothstep(uScan.z - 600.0, uScan.z, r) * step(r, uScan.z) * 0.12 * (1.0 - smoothstep(2200.0, 3400.0, uScan.z));
  totalEmissiveRadiance += uGridCol * (line * 1.1 + contour * 0.28 + ring * 1.6 + trail) * uGrid;
}`
    : ''
}`,
      );
  };
  mat.customProgramCacheKey = () => `patched-${grid ? 'g' : 'n'}-${windows ? 'w' : 'n'}-${cs}`;
  return mat;
}
