import * as THREE from 'three';
import {NOISE, SKY, SKY_PARS} from './glsl';
import {MU, WIRE_SIDE} from './materials';
import {U} from './uniforms';

const VERT = /* glsl */ `
varying vec3 vW;
#include <fog_pars_vertex>
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
varying vec3 vW;
uniform float uSide;
uniform sampler2D uDepthTex;
uniform vec4 uDepthRegion;
uniform vec4 uShip;       // x, z, heading dir x, z
uniform float uShipOn;
uniform float uSkyFog;
${SKY_PARS}
${NOISE}
${SKY}
#include <fog_pars_fragment>

float gPix = 0.0; // metres of water covered by one pixel

// one directional sine wave: returns the slope (dh/dx, dh/dz)
// (faded out once a wavelength covers only a few pixels, so the far sea never turns into moire)
vec2 wave(vec2 p, vec2 d, float L, float A, float t) {
  A *= 1.0 - smoothstep(0.08, 0.35, gPix / L);
  float k = 6.28318 / L;
  float ph = dot(d, p) * k + t * sqrt(9.8 * k);
  return A * k * cos(ph) * d;
}

float detail(vec2 p) {
  return vnoise(p * 0.55 + vec2(uTime * 0.35, -uTime * 0.21)) * 0.12 + vnoise(p * 1.9 + vec2(-uTime * 0.6, uTime * 0.5)) * 0.04;
}

uniform float uWire;
${WIRE_SIDE}

/** 1 where the land has been taken away for the wireframe: the water there behaves like the river */
float onWire(vec2 p) {
  return uWire > 0.001 ? smoothstep(-40.0, 0.0, wireSide(vec3(p.x, 0.0, p.y), uWire)) * (1.0 - smoothstep(-20.0, 260.0, p.y)) : 0.0;
}

// same centre line as riverX() in noise.ts
float inRiver(vec2 p) {
  float rx = 70.0 + 150.0 * sin(p.y * 0.0019 + 0.4) + 60.0 * sin(p.y * 0.0047);
  return max((1.0 - smoothstep(70.0, 150.0, abs(p.x - rx))) * (1.0 - smoothstep(-20.0, 260.0, p.y)), onWire(p));
}

vec3 surfaceNormal(vec2 p, float dist) {
  float calmRiver = inRiver(p);
  float t = uTime;
  vec2 fw = fwidth(p);
  gPix = max(fw.x, fw.y);
  p += (vec2(vnoise(p * 0.011), vnoise(p * 0.011 + 40.0)) - 0.5) * 42.0; // break up the regular crests
  vec2 g = vec2(0.0);
  float far = 1.0 - smoothstep(1500.0, 9000.0, dist);
  g += wave(p, normalize(vec2(0.2, 1.0)), 95.0, 0.55, t) * far;
  g += wave(p, normalize(vec2(-0.6, 0.8)), 41.0, 0.28, t) * far;
  g += wave(p, normalize(vec2(0.9, 0.45)), 23.0, 0.14, t);
  g += wave(p, normalize(vec2(-0.3, -0.95)), 11.0, 0.06, t);
  g += wave(p, normalize(vec2(0.75, -0.4)), 5.3, 0.025, t);
  float fd = 1.0 - smoothstep(30.0, 600.0, dist);
  if (fd > 0.0) {
    float e = 0.15;
    float h0 = detail(p);
    // ripples smaller than a few pixels only sparkle: fade them by pixel size too
    g += vec2(detail(p + vec2(e, 0.0)) - h0, detail(p + vec2(0.0, e)) - h0) / e * fd * (1.0 - smoothstep(0.08, 0.3, gPix));
  }
  g *= 1.0 - 0.9 * calmRiver;
  // flatten the far field toward the horizon so it doesn't alias into noise
  g *= mix(0.35, 1.0, 1.0 - smoothstep(2000.0, 14000.0, dist));
  return normalize(vec3(-g.x, 1.0, -g.y));
}

float waterDepth(vec2 xz) {
  vec2 uv = (xz - uDepthRegion.xy) / uDepthRegion.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 100.0;
  return texture2D(uDepthTex, uv).r * 100.0;
}

float wakeFoam(vec2 xz) {
  if (uShipOn < 0.01) return 0.0;
  vec2 l = xz - uShip.xy;
  vec2 dir = uShip.zw;
  float along = -dot(l, dir);              // metres behind the stern side
  float across = dot(l, vec2(-dir.y, dir.x));
  if (along < -82.0 || along > 900.0) return 0.0;
  float behind = max(along - 40.0, 0.0);
  float fade = 1.0 - smoothstep(80.0, 900.0, behind);
  float n = vnoise(xz * 0.18 + uTime * 0.4) * 0.6 + vnoise(xz * 0.7 - uTime * 0.7) * 0.4;
  // turbulent centre trail
  float trail = (1.0 - smoothstep(4.0 + behind * 0.035, 12.0 + behind * 0.06, abs(across))) * step(-50.0, along);
  // Kelvin arms at ~19.5°
  float arm = exp(-pow((abs(across) - behind * 0.354) / (3.0 + behind * 0.02), 2.0)) * step(0.0, behind);
  // bow wave along the hull
  float hull = (1.0 - smoothstep(9.0, 15.0, abs(across))) * smoothstep(-82.0, -66.0, along) * (1.0 - smoothstep(40.0, 58.0, along));
  return clamp((trail * 0.9 + arm * 0.6) * fade * smoothstep(0.25, 0.65, n) + hull * 0.5 * n, 0.0, 1.0) * uShipOn;
}

void main() {
  vec3 toC = uCam - vW;
  float dist = length(toC);
  vec3 V = toC / dist;
  vec3 N = surfaceNormal(vW.xz, dist);
  vec3 col;
  if (uSide > 0.0) {
    // ---- seen from above: fresnel between the water body and the reflected sky
    float NdV = clamp(dot(N, V), 0.0, 1.0);
    float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    vec3 refl = skyColor(R);
    // the narrow river does not mirror the sun itself: that glint flickers on every ripple
    refl = mix(refl, min(refl, uHorizon), inRiver(vW.xz));
    float depth = max(waterDepth(vW.xz), 5.0 * onWire(vW.xz));
    vec3 deep = vec3(0.004, 0.028, 0.06);
    vec3 shallow = vec3(0.03, 0.26, 0.27);
    vec3 body = mix(shallow, deep, smoothstep(0.5, 32.0, depth));
    body *= 0.75 + 0.5 * max(dot(N, normalize(uSunDir + vec3(0.0, 0.4, 0.0))), 0.0);
    // light scattered up through the wave crests (subsurface glow toward the sun)
    float sss = pow(max(dot(V, -uSunDir), 0.0), 3.0) * max(N.x * -uSunDir.x + N.z * -uSunDir.z, 0.0);
    body += vec3(0.02, 0.12, 0.11) * sss * 2.0;
    col = mix(body, refl, F);
    float rs = max(dot(R, uSunDir), 0.0);
    col += uSunCol * (pow(rs, 1400.0) * 90.0 + pow(rs, 120.0) * 0.9) * (1.0 - uSkyFog) * (1.0 - inRiver(vW.xz));
    // shore foam: bands that wash in and out on the beach
    float sh = 1.0 - smoothstep(0.0, 3.2, depth);
    float bands = smoothstep(0.55, 1.0, sin(depth * 2.2 - uTime * 1.3 + vnoise(vW.xz * 0.05) * 6.0));
    float fn = vnoise(vW.xz * 0.12 + uTime * 0.2);
    float foam = sh * (bands * 0.8 + (1.0 - smoothstep(0.0, 0.6, depth))) * smoothstep(0.25, 0.7, fn);
    foam *= 1.0 - inRiver(vW.xz);
    foam = max(foam, wakeFoam(vW.xz));
    col = mix(col, vec3(0.92, 0.95, 0.96) * (0.6 + 0.5 * max(uSunDir.y, 0.0)), foam * 0.85);
  } else {
    // ---- seen from below: Snell's window overhead, total internal reflection outside it
    vec3 up = -V; // ray from the eye up to the surface
    vec3 Nd = N;
    float cosI = dot(up, Nd);
    float win = smoothstep(0.64, 0.70, cosI);
    vec3 tr = refract(up, -Nd, 1.333);
    vec3 skyIn = skyColor(normalize(tr + vec3(0.0, 0.05, 0.0)));
    float sunIn = pow(max(dot(normalize(tr), uSunDir), 0.0), 60.0);
    vec3 tir = vec3(0.012, 0.075, 0.1);
    col = mix(tir, skyIn * vec3(0.55, 0.85, 0.9) + uSunCol * sunIn * 3.0, win);
    // the rim of the window shimmers
    col += vec3(0.05, 0.12, 0.13) * exp(-pow((cosI - 0.67) / 0.03, 2.0));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}
`;

export class Water {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(depthTex: THREE.Texture, region: THREE.Vector4) {
    this.uniforms = {
      ...U,
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uDepthTex: {value: depthTex},
      uDepthRegion: {value: region},
      uShip: {value: new THREE.Vector4(0, 0, -1, 0)},
      uShipOn: {value: 0},
      uWire: MU.uWire,
    };
    const mat = new THREE.ShaderMaterial({uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: true});
    // finely divided near the centre, coarse far out: two 80 km triangles interpolate depth so poorly that the
    // shoreline jumps about as the camera moves
    const geo = new THREE.PlaneGeometry(2, 2, 130, 130);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const spread = (t: number) => t * t * t * 40000;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, spread(p.getX(i)), 0, spread(p.getZ(i)));
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }
  /** keep the plane under the camera (it is effectively infinite) */
  follow(cam: THREE.Vector3) {
    this.mesh.position.set(Math.round(cam.x / 100) * 100, 0, Math.round(cam.z / 100) * 100);
  }
}
