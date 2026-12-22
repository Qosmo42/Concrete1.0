import { Color, ShaderChunk, Vector3 } from 'three';

/** Art-directed dusk: one low sun to the gunner's left, cool sky fill, dense ground haze. */
export const SUN_AZIMUTH = (-37 * Math.PI) / 180;
export const SUN_ELEVATION = (6.2 * Math.PI) / 180;
export const SUN_DIR = new Vector3(
  Math.sin(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
  Math.sin(SUN_ELEVATION),
  -Math.cos(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
);
export const SUN_COLOR = new Color().setRGB(1, 0.5, 0.235);
export const SUN_INTENSITY = 5.2;

const v3 = (v: Vector3): string => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;

/** Haze model shared by sky, world fog, water and particles. */
export const HAZE_GLSL = /* glsl */ `
#ifndef HAZE_INCLUDED
#define HAZE_INCLUDED
const vec3 SUN_DIR = ${v3(SUN_DIR)};
vec3 hazeColor(vec3 dir) {
  float s = max(dot(normalize(dir * vec3(1.0, 0.6, 1.0)), SUN_DIR), 0.0);
  vec3 c = mix(vec3(0.105, 0.125, 0.205), vec3(0.50, 0.245, 0.165), pow(s, 2.6));
  return c + vec3(0.85, 0.36, 0.12) * pow(s, 16.0) * 0.75;
}
/** rel: world-space vector from the camera. Analytic exponential height fog. */
vec4 hazeAmount(vec3 rel, float camY) {
  float d = length(rel);
  vec3 dir = rel / max(d, 1e-3);
  const float k = 0.0062;
  float ky = k * rel.y;
  float integral = abs(ky) > 1e-4 ? (1.0 - exp(-ky)) / ky : 1.0;
  float low = 0.00088 * exp(-k * camY) * d * integral;
  float f = 1.0 - exp(-(low + d * 0.000135));
  return vec4(hazeColor(dir), f);
}
#endif
`;

/** Replaces three's fog everywhere, so every built-in and custom material shares one atmosphere. */
export function installAtmosphere(): void {
  // Muzzle and blast lights are dark most of the time: skip their BRDF instead of shading black.
  const direct = 'RE_Direct( directLight,';
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(direct, `if ( directLight.visible ) ${direct}`);
  ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogRel;\n#endif`;
  ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogRel = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif`;
  ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vFogRel;\n${HAZE_GLSL}\n#endif`;
  ShaderChunk.fog_fragment = `#ifdef USE_FOG
    vec4 haze = hazeAmount(vFogRel, cameraPosition.y);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze.rgb, haze.a);
  #endif`;
}
