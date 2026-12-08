export const earthVert = /* glsl */ `
varying vec3 vN;
varying vec3 vPos;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

export const earthFrag = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uAccent;
varying vec3 vN;
varying vec3 vPos;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vPos);
  float d = dot(N, uSun);
  float day = smoothstep(-0.18, 0.4, d);
  vec3 night = vec3(0.028, 0.034, 0.042);
  vec3 dayc  = vec3(0.07, 0.083, 0.097);
  vec3 col = mix(night, dayc, day);
  // a hairline of light along the terminator
  col += uAccent * 0.035 * exp(-pow(d / 0.06, 2.0));
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += uAccent * fres * (0.05 + 0.12 * day);
  gl_FragColor = vec4(col, 1.0);
}`

export const dotsVert = /* glsl */ `
uniform float uSize;
uniform float uPixelRatio;
varying vec3 vN;
varying vec3 vPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(wp.xyz);
  vPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  gl_PointSize = uSize * uPixelRatio / -mv.z;
  gl_Position = projectionMatrix * mv;
}`

export const dotsFrag = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uAccent;
varying vec3 vN;
varying vec3 vPos;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float edge = smoothstep(0.5, 0.32, r);
  vec3 V = normalize(cameraPosition - vPos);
  float facing = dot(vN, V);
  float day = smoothstep(-0.15, 0.3, dot(vN, uSun));
  // the night side stays legible: cooler and fainter than day, but the continents still read
  vec3 col = mix(vec3(0.46, 0.53, 0.6), mix(vec3(0.9, 0.93, 0.94), uAccent, 0.35), day);
  float a = mix(0.4, 0.85, day) * smoothstep(0.0, 0.4, facing) * edge;
  gl_FragColor = vec4(col, a);
}`

export const atmoVert = /* glsl */ `
varying vec3 vN;
varying vec3 vPos;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

export const atmoFrag = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uAccent;
varying vec3 vN;
varying vec3 vPos;
// Back faces of a shell around the Earth. Brightness depends on how close the view ray
// passes to the planet: strongest at the limb, gone by the shell's edge.
void main() {
  vec3 dir = normalize(vPos - cameraPosition);
  float b = length(cross(dir, -cameraPosition));
  float t = clamp((b - 1.0) / 0.1, 0.0, 1.0);
  float glow = pow(1.0 - t, 3.5);
  float lit = smoothstep(-0.5, 0.7, dot(normalize(vPos), uSun));
  gl_FragColor = vec4(mix(vec3(0.85, 0.9, 0.95), uAccent, 0.4), glow * (0.04 + 0.24 * lit));
}`
