// Facade shader v2: procedural windows with interior mapping (fake 3D rooms
// behind the glass), blinds, frames, weathering and night lighting, injected
// into MeshStandardMaterial so shadows, fog and reflections keep working.

import * as THREE from 'three';
import { FLOOR_H, GROUND_EXTRA } from '../../src/mapping.js';

const GF = (GROUND_EXTRA + FLOOR_H).toFixed(4); // storefront height
const GE = GROUND_EXTRA.toFixed(4);
const FH = FLOOR_H.toFixed(4);

export function facadeUniforms() {
  return {
    uNight: { value: 0 },
    uInteriors: { value: 1 },
    uWin: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    uLit: { value: new THREE.Color('#ffcf7a') },
    uRoof: { value: new THREE.Color() },
  };
}

export function createFacadeMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSize; attribute vec4 aParams;
        varying vec3 vLocal; varying vec3 vObjN; varying vec4 vParams; varying vec3 vSize; varying vec3 vWP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLocal = vec3(transformed.x * aSize.x, transformed.y * aSize.y, transformed.z * aSize.z);
        vObjN = normal; vParams = aParams; vSize = aSize;
        vec4 wpI = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpI = instanceMatrix * wpI;
        #endif
        vWP = (modelMatrix * wpI).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight; uniform float uInteriors; uniform vec3 uWin[4]; uniform vec3 uLit; uniform vec3 uRoof;
        varying vec3 vLocal; varying vec3 vObjN; varying vec4 vParams; varying vec3 vSize; varying vec3 vWP;
        float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

        // Ray-march a box room behind a window. p = position on the window (0..1),
        // dir = view ray in room units. Returns the room colour at the hit point.
        vec3 roomColor(vec2 p, vec3 dir, float roomId) {
          vec3 pos = vec3(p, 0.0);
          vec3 tt = (step(0.0, dir) - pos) / dir;
          float tmin = min(min(tt.x, tt.y), tt.z);
          vec3 hit = pos + dir * tmin;
          vec3 wall = mix(vec3(0.78, 0.74, 0.67), vec3(0.58, 0.66, 0.74), h12(vec2(roomId, 9.0)));
          wall = mix(wall, vec3(0.86, 0.84, 0.8), step(0.7, h12(vec2(roomId, 2.0))));
          vec3 c;
          if (tmin == tt.z) {
            c = wall;
            // furniture / desks along the back wall, and the odd picture frame
            if (hit.y < 0.32) c *= 0.5 + 0.2 * step(0.5, fract(hit.x * 3.0 + roomId * 7.0));
            if (hit.y > 0.55 && hit.y < 0.8 && abs(hit.x - 0.5) < 0.18 && h12(vec2(roomId, 4.0)) > 0.5) c = vec3(0.25, 0.32, 0.4);
          } else if (tmin == tt.y) {
            c = dir.y < 0.0 ? mix(vec3(0.36, 0.28, 0.21), vec3(0.42, 0.42, 0.44), step(0.5, h12(vec2(roomId, 7.0)))) : vec3(0.88, 0.87, 0.84);
            if (dir.y > 0.0 && fract(hit.x * 2.0 + 0.25) < 0.12) c = vec3(1.3, 1.25, 1.1); // ceiling light strip
          } else {
            c = wall * 0.82;
          }
          return c * (1.0 - 0.45 * hit.z); // deeper is darker
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float winMask = 0.0; float isGlass = 0.0; vec3 winEmissive = vec3(0.0);
        int matId = int(vParams.x + 0.5);
        float kind = vParams.y; float seed = vParams.z;
        vec3 V = normalize(vWP - cameraPosition);
        diffuseColor.rgb *= 0.9 + 0.2 * h12(vec2(seed, 3.1)); // per-building tint
        if (vObjN.y > 0.5 && kind < 2.5) {
          float g = h12(floor(vLocal.xz * 70.0) + seed);
          diffuseColor.rgb = uRoof * (0.8 + 0.32 * g);
        } else if (abs(vObjN.y) < 0.5 && (kind == 0.0 || kind == 2.0)) {
          bool alongZ = abs(vObjN.x) > 0.5;
          float u = alongZ ? vLocal.z : vLocal.x;
          float halfW = (alongZ ? vSize.z : vSize.x) * 0.5;
          float yAbs = vParams.w + vLocal.y;
          isGlass = (matId == 0 || kind == 2.0) ? 1.0 : 0.0;
          float colW = isGlass > 0.5 ? 0.075 : 0.095;
          bool shop = yAbs < ${GF};
          float fu = (u + halfW) / (shop ? colW * 2.0 : colW);
          float col = floor(fu); float fx = fract(fu);
          bool edge = abs(u) > halfW - 0.025;
          float fl; float fy; float cellH;
          if (shop) { fl = -1.0; fy = yAbs / ${GF}; cellH = ${GF}; }
          else { float fv = (yAbs - ${GE}) / ${FH}; fl = floor(fv); fy = fract(fv); cellH = ${FH}; }
          vec2 lo = shop ? vec2(0.05, 0.06) : (isGlass > 0.5 ? vec2(0.05, 0.14) : vec2(0.22, 0.24));
          vec2 hi = shop ? vec2(0.95, 0.78) : (isGlass > 0.5 ? vec2(0.95, 0.94) : vec2(0.78, 0.82));

          // Weathering: grime near the street, faint column streaks, slab lines.
          float grime = (1.0 - smoothstep(0.0, 0.55, yAbs)) * 0.25 + h12(vec2(col, floor(yAbs * 5.0) + seed)) * 0.06;
          diffuseColor.rgb *= 1.0 - grime;
          if (!shop && isGlass < 0.5) {
            if (fy < 0.06) diffuseColor.rgb *= 0.78;
            bool aboveWin = !edge && fx > lo.x - 0.05 && fx < hi.x + 0.05 && fy > hi.y && fy < hi.y + 0.06;
            if (aboveWin) diffuseColor.rgb *= 0.62; // lintel
            bool sill = !edge && fx > lo.x - 0.06 && fx < hi.x + 0.06 && fy < lo.y && fy > lo.y - 0.05;
            if (sill) diffuseColor.rgb *= 1.12;
          }
          if (shop && fy > 0.84 && fy < 0.95) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.18, 0.2), 0.8); // fascia band

          bool inWin = !edge && fx > lo.x && fx < hi.x && fy > lo.y && fy < hi.y;
          if (inWin) {
            winMask = 1.0;
            vec2 p = vec2((fx - lo.x) / (hi.x - lo.x), (fy - lo.y) / (hi.y - lo.y));
            float roomId = h12(vec2(col * 1.7 + seed, fl * 3.1 + (alongZ ? 7.0 : 0.0)));
            float lit = step(roomId, shop ? 0.85 : 0.32);
            vec3 nrm = alongZ ? vec3(sign(vObjN.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(vObjN.z));
            vec3 tU = alongZ ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
            float roomW = (shop ? colW * 2.0 : colW) * (hi.x - lo.x);
            float roomH = cellH * (hi.y - lo.y);
            vec3 interior = vec3(0.3, 0.29, 0.27);
            if (uInteriors > 0.5) {
              vec3 dir = vec3(dot(V, tU) / roomW, V.y / roomH, dot(V, -nrm) / (shop ? 0.16 : 0.1));
              interior = roomColor(p, dir, roomId);
            }
            float blind = shop ? 0.0 : (h12(vec2(roomId, 5.0)) < 0.38 ? 0.15 + 0.7 * h12(vec2(roomId, 6.0)) : 0.0);
            bool underBlind = p.y > 1.0 - blind;
            if (underBlind) interior = vec3(0.84, 0.81, 0.74) * (0.92 + 0.08 * step(0.5, fract(p.y * 18.0)));
            vec3 glass = uWin[kind == 2.0 ? 0 : matId];
            diffuseColor.rgb = glass * 0.1;
            winEmissive = interior * 0.16 * (1.0 - uNight)
              + interior * uLit * lit * uNight * (underBlind ? 0.8 : 1.7)
              + interior * 0.02 * uNight;
            float fe = min(min(p.x, 1.0 - p.x), min(p.y, 1.0 - p.y));
            float mull = (isGlass > 0.5 && !shop) ? step(abs(p.x - 0.5), 0.012) : 0.0;
            if (fe < 0.035 || mull > 0.5) { diffuseColor.rgb = vec3(0.1, 0.11, 0.12); winEmissive = vec3(0.0); winMask = 0.25; }
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.04, winMask);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.25 * isGlass, winMask);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += winEmissive;`);
  };
  mat.customProgramCacheKey = () => 'isleforge-facade-v2';
  return mat;
}
