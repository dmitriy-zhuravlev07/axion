/** Each marker's arc opens at its own angle (golden-angle steps), so the fleet doesn't look stamped. */
export const markerPhase = (i: number) => (i * 2.39996) % (Math.PI * 2)

export const markerVert = /* glsl */ `
attribute float aKind;
attribute float aPhase;
uniform float uPixelRatio;
varying float vKind;
varying float vPhase;
void main() {
  vKind = aKind;
  vPhase = aPhase;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = (aKind > 2.5 ? 26.0 : aKind > 1.5 ? 10.0 : 18.0) * uPixelRatio;
  gl_Position = projectionMatrix * mv;
}`

// 0 nominal · 1 attention · 2 standby · 3 selected
// A dot inside an open arc; the arc's colour carries the state, the selected one slowly turns.
export const markerFrag = /* glsl */ `
uniform vec3 uAccent;
uniform vec3 uWarn;
uniform float uTime;
varying float vKind;
varying float vPhase;
const float TAU = 6.2831853;
float band(float r, float a, float b, float aa) {
  return smoothstep(a - aa, a + aa, r) * (1.0 - smoothstep(b - aa, b + aa, r));
}
// open arc: about 3/4 of a turn, starting at the given angle
float arc(vec2 c, float start, float aa) {
  float ang = mod(atan(c.y, c.x) - start, TAU);
  float w = aa * 6.0;
  return smoothstep(0.0, w, ang) * (1.0 - smoothstep(TAU * 0.74 - w, TAU * 0.74, ang));
}
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  float aa = fwidth(r);

  if (vKind > 2.5) {
    // selected: lit core, soft bloom, a turning arc and a faint full circle
    float core = 1.0 - smoothstep(0.2 - aa, 0.2 + aa, r);
    float bloom = exp(-r * r * 22.0) * 0.55;
    float ring = band(r, 0.8, 0.9, aa);
    float a = max(max(core, bloom), ring * (0.16 + 0.84 * arc(c, uTime * 0.9 + vPhase, aa)));
    if (a < 0.01) discard;
    gl_FragColor = vec4(uAccent, a);
    return;
  }

  if (vKind > 1.5) {
    // standby: a quiet hollow dot, no arc
    float ring = band(r, 0.45, 0.75, aa);
    if (ring < 0.01) discard;
    gl_FragColor = vec4(vec3(0.6), ring * 0.8);
    return;
  }

  bool warn = vKind > 0.5;
  vec3 col = warn ? uWarn : vec3(0.92, 0.94, 0.95);
  float core = 1.0 - smoothstep(0.3 - aa, 0.3 + aa, r);
  float bloom = exp(-r * r * (warn ? 9.0 : 20.0)) * (warn ? 0.6 : 0.3);
  float ring = band(r, 0.74, 0.86, aa) * arc(c, vPhase, aa) * (warn ? 0.95 : 0.4);
  float a = max(max(core, bloom), ring);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}`

export const stationVert = /* glsl */ `
uniform float uPixelRatio;
varying vec3 vN;
varying vec3 vPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(wp.xyz);
  vPos = wp.xyz;
  gl_PointSize = 7.0 * uPixelRatio;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

// small diamond, so stations never read as spacecraft
export const stationFrag = /* glsl */ `
varying vec3 vN;
varying vec3 vPos;
void main() {
  vec2 c = abs(gl_PointCoord - 0.5) * 2.0;
  float d = c.x + c.y;
  if (d > 1.0) discard;
  float facing = dot(vN, normalize(cameraPosition - vPos));
  float edge = 1.0 - smoothstep(0.55, 0.75, d) + (smoothstep(0.75, 0.8, d) - smoothstep(0.92, 1.0, d));
  gl_FragColor = vec4(vec3(0.92, 0.94, 0.95), clamp(edge, 0.0, 1.0) * 0.75 * smoothstep(0.0, 0.25, facing));
}`
