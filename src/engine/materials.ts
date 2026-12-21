import * as THREE from 'three';
import {CAUSTIC, NOISE} from './glsl';

/** uniforms the patched standard materials share */
export const MU = {
  uTime: {value: 0},
  uCausticK: {value: 1},
  /** 0..1: how far the wireframe has spread over the land on one side of the river */
  uWire: {value: 0},
};

/**
 * Patch a MeshStandardMaterial: world position varying, caustics on everything below the waterline,
 * and (optionally) fine ground cover on the terrain or glazing on buildings.
 */
/**
 * Where the wireframe has taken over, as a GLSL function of the world position: > 0 is that far inside the wire side.
 * The centre line matches riverX() in noise.ts; the wire side is the one on the right of the screen (−x).
 */
export const WIRE_SIDE = /* glsl */ `
float wireSide(vec3 p, float amount) {
  float rx = 70.0 + 150.0 * sin(p.z * 0.0019 + 0.4) + 60.0 * sin(p.z * 0.0047);
  return rx - (1.0 - amount) * 2600.0 - p.x;
}`;

/** buildings, trees and the rest stand aside on the wire side (bridges keep their span over the water) */
export const WIRE_CLEAR = 'if (uWire > 0.001 && vWPos.y > 0.3 && wireSide(vWPos, uWire) > 55.0) discard;';

/** the same for whatever crosses the river (bridges, their road and cars): once the sweep arrives it goes whole */
export const WIRE_CLEAR_SPAN = `${WIRE_CLEAR}
if (uWire > 0.9 && wireSide(vWPos, uWire) + (1.0 - uWire) * 2600.0 > -90.0) discard;`;

export function patchStandard(mat: THREE.MeshStandardMaterial, opts: {grid?: boolean; windows?: boolean; span?: boolean; causticScale?: number} = {}) {
  const grid = !!opts.grid;
  const windows = !!opts.windows;
  const clear = opts.span ? WIRE_CLEAR_SPAN : WIRE_CLEAR;
  const cs = (opts.causticScale ?? 22).toFixed(1);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, MU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;${grid ? '\nattribute vec2 aCell;\nvarying vec2 vCell;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${grid ? '\nvCell = aCell;' : ''}`)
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
${grid ? 'varying vec2 vCell;' : ''}
uniform float uWire;
${WIRE_SIDE}
uniform float uTime;
uniform float uCausticK;
${NOISE}
${CAUSTIC}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
${
  grid
    ? `// wire side: nothing but the triangle edges, the water below shows through everywhere else
bool onWire = uWire > 0.001 && wireSide(vWPos, uWire) > 0.0;
if (onWire) {
  // far away, keep only every 2nd, 4th, 8th … grid line so the net stays open instead of closing into a black sheet
  float stride = exp2(ceil(log2(max(max(fwidth(vCell.x), fwidth(vCell.y)) * 7.0, 1.0))));
  vec2 c = vCell / stride;
  vec3 g = vec3(c, c.x + c.y); // the two grid directions and the cell diagonal
  vec3 d = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec3(1e-4));
  float line = 1.0 - smoothstep(0.25, 1.0, min(min(d.x, d.y), d.z));
  if (line < 0.25) discard;
  diffuseColor = vec4(0.0, 0.0, 0.0, line);
}
{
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
      .replace('#include <opaque_fragment>', `${grid ? 'if (onWire) outgoingLight = vec3(0.0);' : ''}\n#include <opaque_fragment>`)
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
${
  grid
    ? ''
    : clear
}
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
`,
      );
  };
  // the wire edges are thinner than a pixel: let multisampling soften them
  if (grid) mat.alphaToCoverage = true;
  mat.customProgramCacheKey = () => `patched-${grid ? 'g' : 'n'}-${windows ? 'w' : 'n'}${opts.span ? 's' : ''}-${cs}`;
  return mat;
}
