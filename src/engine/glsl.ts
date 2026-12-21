// Shared GLSL chunks.

export const NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm3(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s / 0.875;
}
`;

/** tileable animated water caustic (one tile per unit), returns ~0 … 1 with bright webbed lines */
export const CAUSTIC = /* glsl */ `
float causticTile(vec2 uv, float time) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.5);
}
`;

export const SKY_PARS = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform float uTime;
uniform vec3 uCam;
`;

/** sky radiance along a direction (linear HDR); also used for reflections on the water */
export const SKY = /* glsl */ `
vec3 skyColor(vec3 d) {
  float y = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.55));
  // a warm band low over the horizon, toward the sun
  float s = max(dot(d, uSunDir), 0.0);
  float low = exp(-max(y, 0.0) * 9.0);
  c += uSunCol * 0.05 * low * pow(s, 3.0);
  c += uSunCol * (pow(s, 14.0) * 0.07 + pow(s, 140.0) * 0.4);
  c += uSunCol * smoothstep(0.99955, 0.99975, s) * 14.0;
  // below the horizon the far field is pure haze, the same colour the fog fades to
  if (y < 0.0) c = mix(c, uHorizon, smoothstep(0.0, -0.03, y));
  return c;
}
`;
