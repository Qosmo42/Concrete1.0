import { MeshStandardMaterial, Vector2, type DataTexture, type IUniform, type Matrix4, type Texture } from 'three';
import { HAZE_GLSL } from './lighting';
import type { FacadeTextures } from './textures';

export interface HullOptions {
  detail: DataTexture;
  /** Detail repeats per metre. */
  scale: number;
  normalStrength?: number;
  /** Per-instance vec4: x flash, y damage 0..1, z charge, w seed. */
  instanced?: boolean;
  /** Adds blackbody glow along -Z, for barrels. */
  heat?: IUniform<number>;
  glowScale?: IUniform<number>;
}

/**
 * Hard-surface material. Colour, roughness, metalness and glow come from vertices;
 * a single object-space projected texture supplies scratches, grime and micro-normals.
 */
export function createHullMaterial(o: HullOptions): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  const glow = o.glowScale ?? { value: 1 };
  mat.defines = { ...mat.defines, ...(o.instanced ? { HULL_INSTANCED: '' } : {}), ...(o.heat ? { HULL_HEAT: '' } : {}) };
  mat.customProgramCacheKey = () => `hull-${!!o.instanced}-${!!o.heat}`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uDetail: { value: o.detail },
      uDetailParams: { value: new Vector2(o.scale, o.normalStrength ?? 0.55) },
      uHeat: o.heat ?? { value: 0 },
      uGlow: glow,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aSurf; varying vec4 vSurf; varying vec3 vObj; varying vec3 vObjN; varying vec3 vHT; varying vec3 vHB;
        #ifdef HULL_INSTANCED
          attribute vec4 aState; varying vec4 vState;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurf = aSurf; vObj = position; vObjN = normal;
        vec3 hA = abs(normal);
        vHT = hA.x > hA.y && hA.x > hA.z ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
        vHB = hA.y >= hA.x && hA.y > hA.z ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
        #ifdef USE_INSTANCING
          vHT = mat3(instanceMatrix) * vHT; vHB = mat3(instanceMatrix) * vHB;
        #endif
        vHT = normalize(normalMatrix * vHT + 1e-6); vHB = normalize(normalMatrix * vHB + 1e-6);
        #ifdef HULL_INSTANCED
          vState = aState;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uDetail; uniform vec2 uDetailParams; uniform float uHeat, uGlow;
        varying vec4 vSurf; varying vec3 vObj; varying vec3 vObjN; varying vec3 vHT; varying vec3 vHB;
        #ifdef HULL_INSTANCED
          varying vec4 vState;
        #endif`)
      .replace('#include <color_fragment>', `
        vec3 hAxis = abs(vObjN);
        vec2 hUv = hAxis.x > hAxis.y && hAxis.x > hAxis.z ? vObj.zy : hAxis.y > hAxis.z ? vObj.xz : vObj.xy;
        vec4 hDetail = texture2D(uDetail, hUv * uDetailParams.x);
        vec4 hBroad = texture2D(uDetail, hUv * uDetailParams.x * 0.23 + 0.37);
        float hGrime = hBroad.a * 0.65 + hDetail.a * 0.35;
        diffuseColor.rgb = vColor.rgb * mix(0.62, 1.3, hGrime);
        float hBurn = 0.0;
        #ifdef HULL_INSTANCED
          hBurn = smoothstep(1.02 - vState.y, 1.25 - vState.y, hBroad.a + 0.22) * step(0.02, vState.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), hBurn * 0.9);
        #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vSurf.x + (hDetail.b - 0.5) * 0.34 + (hBroad.a - 0.5) * 0.25 + hBurn * 0.4, 0.07, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vSurf.y * (1.0 - hBurn * 0.8);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 hN = (hDetail.rg * 2.0 - 1.0) * uDetailParams.y;
        normal = normalize(normal + vHT * hN.x + vHB * hN.y);`)
      .replace('#include <emissivemap_fragment>', `
        float hPulse = 1.0;
        #ifdef HULL_INSTANCED
          hPulse = 0.75 + vState.z * 3.2;
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.3) * vState.x * 0.9;
          totalEmissiveRadiance += vec3(2.4, 0.5, 0.08) * hBurn * smoothstep(0.5, 0.75, hDetail.b) * vState.y * 2.0;
        #endif
        totalEmissiveRadiance += vColor.rgb * vSurf.z * 9.0 * uGlow * hPulse;
        #ifdef HULL_HEAT
          float hh = smoothstep(0.3, 1.0, uHeat) * smoothstep(-0.8, -2.3, vObj.z);
          float hCore = mix(1.0, 0.16, smoothstep(0.056, 0.078, length(vObj.xy)));
          totalEmissiveRadiance += vec3(2.6, 0.5 * hh, 0.06 * hh * hh) * hh * hCore * (0.55 + hDetail.a * 0.7);
        #endif`);
  };
  return mat;
}

export interface CityUniforms {
  uPower: IUniform<number>;
  uTime: IUniform<number>;
  uShadowMap: IUniform<Texture | null>;
  uShadowMatrix: IUniform<Matrix4>;
}

/** Merged-city material: facade texture arrays, per-district power and a baked long-shadow map. */
export function createCityMaterial(tex: FacadeTextures, u: CityUniforms): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  mat.customProgramCacheKey = () => 'city';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uAlbedo: { value: tex.albedo }, uLit: { value: tex.emissive } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aData; attribute vec2 aUv; uniform mat4 uShadowMatrix;
        varying vec3 vUvL; flat varying vec4 vData; varying vec3 vShadow; varying vec4 vHaze;
        ${HAZE_GLSL}`)
      .replace('#include <fog_pars_vertex>', '')
      .replace('#include <fog_vertex>', 'vHaze = hazeAmount((vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz, cameraPosition.y);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUvL = vec3(aUv, aData.x); vData = aData / 255.0;
        vShadow = (uShadowMatrix * vec4(position + normal * 1.2, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray uAlbedo, uLit; uniform highp sampler2D uShadowMap; uniform float uPower, uTime;
        varying vec3 vUvL; flat varying vec4 vData; varying vec3 vShadow;
        float citySun() {
          vec2 px = 0.7 / vec2(4096.0, 2048.0);
          vec3 p = vShadow; p.z -= 0.0004;
          float l = 0.0;
          l += step(p.z, textureLod(uShadowMap, p.xy + px * vec2(-1.,-.4), 0.).r);
          l += step(p.z, textureLod(uShadowMap, p.xy + px * vec2(.4,-1.), 0.).r);
          l += step(p.z, textureLod(uShadowMap, p.xy + px * vec2(1.,.4), 0.).r);
          l += step(p.z, textureLod(uShadowMap, p.xy + px * vec2(-.4,1.), 0.).r);
          return l * 0.25;
        }`)
      .replace('#include <color_fragment>', `
        vec3 cUv = vec3(vUvL.xy, floor(vUvL.z + 0.5));
        vec4 cAlb = texture(uAlbedo, cUv);
        diffuseColor.rgb = cAlb.rgb * vColor.rgb * 1.5;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, 0.2, cAlb.a);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
      .replace('#include <emissivemap_fragment>', `
        float cEdge = uPower - vData.y;
        float cOn = smoothstep(-0.004, 0.004, cEdge);
        if (abs(cEdge) < 0.035) cOn *= step(0.35, fract(sin(floor(uTime * 17.0) + vData.y * 91.7) * 43758.5));
        totalEmissiveRadiance = texture(uLit, cUv).rgb * vData.z * 4.0 * cOn;
        totalEmissiveRadiance += vColor.rgb * vData.w * 10.0 * cOn;`)
      .replace('#include <lights_fragment_begin>', CITY_LIGHTS)
      .replace('#include <lights_physical_fragment>', '')
      .replace('#include <lights_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', '')
      .replace('#include <fog_pars_fragment>', `varying vec4 vHaze;\n${HAZE_GLSL}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vHaze.rgb, vHaze.a);');
  };
  return mat;
}

/**
 * Purpose-built lighting for the largest surface on screen: Lambert everywhere, and an
 * analytic dusk reflection with a sun glint on glass only. Replaces the stock PBR loop.
 */
const CITY_LIGHTS = /* glsl */ `
  vec3 cV = normalize(vViewPosition);
  vec3 cL = directionalLights[0].direction;
  float cNL = dot(normal, cL);
  float cLit = cNL > 0.0 ? citySun() : 0.0;
  vec3 cIrr = directionalLights[0].color * max(cNL, 0.0) * cLit;
  #if NUM_POINT_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      if (pointLights[i].color != vec3(0.0)) {
        vec3 d = pointLights[i].position + vViewPosition;
        float r = length(d);
        cIrr += pointLights[i].color * max(dot(normal, d / r), 0.0) * getDistanceAttenuation(r, pointLights[i].distance, pointLights[i].decay);
      }
    }
    #pragma unroll_loop_end
  #endif
  vec3 cN = (vec4(normal, 0.0) * viewMatrix).xyz;
  float cSide = max(dot(cN, normalize(vec3(SUN_DIR.x, 0.0, SUN_DIR.z))), 0.0);
  vec3 cAmb = mix(vec3(0.035, 0.036, 0.052), vec3(0.135, 0.125, 0.185), cN.y * 0.5 + 0.5) + vec3(0.30, 0.135, 0.07) * cSide * cSide;
  reflectedLight.directDiffuse = diffuseColor.rgb * cIrr * RECIPROCAL_PI;
  reflectedLight.indirectDiffuse = diffuseColor.rgb * cAmb;
  if (cAlb.a > 0.05) {
    vec3 rv = reflect(-cV, normal);
    vec3 cR = (vec4(rv, 0.0) * viewMatrix).xyz;
    float f = 0.04 + 0.96 * pow(1.0 - saturate(dot(normal, cV)), 5.0);
    vec3 env = mix(hazeColor(normalize(vec3(cR.x, 0.05, cR.z))) * 1.15, vec3(0.05, 0.07, 0.15), smoothstep(0.02, 0.6, cR.y)) * smoothstep(-0.25, 0.02, cR.y);
    reflectedLight.indirectSpecular = (env + directionalLights[0].color * pow(max(dot(rv, cL), 0.0), 90.0) * cLit * 1.5) * f * cAlb.a;
  }
`;
