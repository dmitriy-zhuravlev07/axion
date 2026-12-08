// Shaders for the lines and overlays around the Earth: orbits, footprint, link.

/** Orbit path: dotted, quieter on the far side; the selected one carries a lit trail behind the craft. */
export const orbitVert = /* glsl */ `
attribute float aU;
varying float vU;
varying float vFacing;
void main() {
  vU = aU;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vFacing = dot(normalize(wp.xyz), normalize(cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

export const orbitFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uHead;
uniform float uTrail;
varying float vU;
varying float vFacing;
void main() {
  float dash = step(0.5, fract(vU * 150.0));
  float far = mix(0.3, 1.0, smoothstep(-0.35, 0.15, vFacing));
  // distance behind the craft along the orbit, 0 at the craft
  float behind = fract(uHead - vU);
  float trail = uTrail * pow(1.0 - smoothstep(0.0, 0.24, behind), 1.6);
  float a = (uOpacity * dash + trail * 0.85) * far;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`

/**
 * Footprint: the area that sees the craft above 10° elevation, as a spherical cap.
 * Weighted to its rim like the status orbs, with a slow ping running outwards.
 */
export const capVert = /* glsl */ `
attribute float aT;
attribute float aPhi;
uniform float uLambda;
varying float vT;
varying vec3 vPos;
void main() {
  float th = aT * uLambda;
  vec3 p = vec3(sin(th) * cos(aPhi), cos(th), sin(th) * sin(aPhi)) * 1.004;
  vT = aT;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

export const capFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying float vT;
varying vec3 vPos;
void main() {
  float fill = 0.012 + 0.085 * pow(vT, 5.0);
  float rim = smoothstep(0.972, 0.996, vT);
  float ping = fract(uTime / 3.4);
  float wave = exp(-pow((vT - ping) / 0.025, 2.0)) * (1.0 - ping) * 0.2;
  float facing = smoothstep(0.0, 0.35, dot(normalize(vPos), normalize(cameraPosition - vPos)));
  float a = (fill + rim * 0.42 + wave) * uOpacity * facing;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`

/** Ground link: dashes flowing from the craft down to the station. */
export const linkVert = /* glsl */ `
attribute float aU;
varying float vU;
void main() {
  vU = aU;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

export const linkFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
varying float vU;
void main() {
  float flow = fract(vU * 16.0 + uTime * 1.4);
  float dash = smoothstep(0.0, 0.15, flow) * (1.0 - smoothstep(0.45, 0.6, flow));
  gl_FragColor = vec4(uColor, 0.22 + 0.6 * dash);
}`
