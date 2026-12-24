import * as THREE from 'three';

// 每格约 5 cm。只取房间建好时的固定家具占地，不读取可换装饰、照片或存档。
// R 地面接触遮蔽，G 灯罩下的暖光。夜色、雨量和窗外阳光另走已有时钟。
function roomField(obstacles, cx, cz, width, depth) {
  const w = 208, h = 152;
  const data = new Uint8Array(w * h * 4);
  function stamp(channel, x, z, rx, rz, feather, strength) {
    const centerX = (.5 + x / width) * w, centerZ = (.5 + z / depth) * h;
    const left = Math.max(0, Math.floor(centerX - (rx + feather) * w / width));
    const right = Math.min(w, Math.ceil(centerX + (rx + feather) * w / width));
    const top = Math.max(0, Math.floor(centerZ - (rz + feather) * h / depth));
    const bottom = Math.min(h, Math.ceil(centerZ + (rz + feather) * h / depth));
    for (let j = top; j < bottom; j++) {
      const dz = Math.max(0, Math.abs(j + .5 - centerZ) * depth / h - rz);
      for (let i = left; i < right; i++) {
        const dx = Math.max(0, Math.abs(i + .5 - centerX) * width / w - rx);
        const t = Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz) / feather);
        const k = (j * w + i) * 4 + channel;
        data[k] = Math.max(data[k], Math.round(255 * strength * t * t * (3 - 2 * t)));
      }
    }
  }
  for (const { minX, maxX, minZ, maxZ, tag } of obstacles) {
    const x = (minX + maxX) / 2 - cx, z = (minZ + maxZ) / 2 - cz;
    const airy = tag === 'living_ergo_chair' || tag === 'living_creator_desk' || tag === 'living_coffee_table';
    const r = airy ? .26 : .45;
    stamp(0, x, z, (maxX - minX) * r, (maxZ - minZ) * r, airy ? .48 : .33, airy ? .68 : .98);
  }
  for (const dir of [-1, 1]) {
    stamp(0, dir * width / 2, 0, .11, depth / 2, .42, .91);
    stamp(0, 0, dir * depth / 2, width / 2, dir < 0 ? .1 : .39, .42, .93);
  }
  // 客厅吊灯、书桌灯、入户筒灯、落地灯和床头灯的地面漫反射区域。
  for (const [x, z, r] of [[.84,.52,2.36], [3.55,1.55,1.85], [3.55,-2.55,1.72],
    [-.65,-.19,1.17], [-3.45,2.25,1.86], [-.4,-1.85,1.64], [-3.45,-2.15,1.75]]) {
    stamp(1, x, z, 0, 0, r, 1);
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.name = 'Apartment1802_FixedFurnitureShade';
  map.needsUpdate = true;
  return map;
}

export function createIndoorLightField(materials, obstacles, cx, cz, width, depth) {
  const shared = materials?.pbrUniforms;
  return {
    uIndoorNight: { value: 0 },
    uIndoorRain: { value: 0 },
    uIndoorSun: shared?.uSunDir || { value: new THREE.Vector3(-.28, .78, .56) },
    uIndoorPaint: shared?.uPbrMix || { value: 1 },
    uIndoorRoom: { value: new THREE.Vector4(cx, cz, width, depth) },
    uIndoorField: { value: roomField(obstacles, cx, cz, width, depth) },
  };
}

// 原墙体、家具、实木地板和浴室瓷砖共用同一套光。太阳方向取自窗外天空，窗棂阴影随时间移动。
const LIGHTING = `
  vec3 lzN = normalize(vIndoorWorldNormal) * (gl_FrontFacing ? 1. : -1.);
  float lzUp = clamp(lzN.y * .5 + .5, .0, 1.);
  float lzCeil = 1. - smoothstep(-.92, -.15, lzN.y);
  float lzSide = .08 * abs(lzN.x) + .05 * lzN.z;
  float lzSculpt = clamp(.64 + .34 * lzUp + .18 * lzCeil + lzSide, .44, 1.18);
  float h = vIndoorWorldPos.y - uIndoorFloorY;
  float lzHeightLift = mix(.88,1.10,smoothstep(.0, .85, h / uIndoorRoomH));
  vec3 fill = uIndoorFillColor * (uIndoorFillStrength * lzSculpt * lzHeightLift);
  vec2 local = vIndoorWorldPos.xz - uIndoorRoom.xy;
  vec2 field = texture2D(uIndoorField, local / uIndoorRoom.zw + .5).rg;
  float feet = 1. - smoothstep(.04, .37, h);
  float ao = clamp(field.r * (.59 * feet + .10 * (1. - lzUp)), 0., .77);
  float night = uIndoorNight;
  float lit = 1. - night;
  float rain = smoothstep(.0, .34, uIndoorRain);
  float distanceToGlass = uIndoorRoom.w * .5 - .10 - local.y;
  vec2 hit = vec2(local.x, h) + uIndoorSun.xy * (distanceToGlass / max(.12, uIndoorSun.z));
  float sun = smoothstep(.09,.38,uIndoorSun.z) * smoothstep(.02,.26,uIndoorSun.y);
  float glass = smoothstep(.38,.51,hit.y) * (1. - smoothstep(2.69,2.84,hit.y))
    * (1. - smoothstep(4.15,4.39,abs(hit.x)));
  float frame = smoothstep(.036,.114,abs(hit.x - 2.75)) * smoothstep(.03,.092,abs(hit.y - 2.49))
    * smoothstep(.24,.37,abs(hit.x + 1.29));
  float windowPatch = sun * glass * frame * max(.0, dot(lzN,uIndoorSun))
    * lit * (1. - .94 * rain) * (1. - field.r * feet);
  float bounce = 1. - smoothstep(.0, 3.8, distanceToGlass);
  vec3 day = (.70 + .20 * bounce) * fill + vec3(.062,.104,.145) * bounce;
  vec3 evening = (.64 + .36 * field.g) * fill + vec3(.22,.152,.084) * field.g
    + vec3(.012,.048,.086) * bounce;
  vec3 interior = mix(day, evening, night) + vec3(1.,.77,.42) * windowPatch;
  diffuseColor.rgb *= 1. - ao * uIndoorPaint;
  totalEmissiveRadiance += diffuseColor.rgb * mix(fill, interior, uIndoorPaint);
`;

export function injectWarmIndoorLighting(material, uniforms) {
  material.customProgramCacheKey = () => 'lz_indoor_window_light_v2';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vIndoorWorldNormal;
        varying vec3 vIndoorWorldPos;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vIndoorWorldPos = (modelMatrix * vec4(transformed,1.)).xyz;
        vIndoorWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uIndoorFillColor;
        uniform float uIndoorFillStrength, uIndoorFloorY, uIndoorRoomH;
        uniform float uIndoorNight, uIndoorRain, uIndoorPaint;
        uniform vec3 uIndoorSun;
        uniform vec4 uIndoorRoom;
        uniform sampler2D uIndoorField;
        varying vec3 vIndoorWorldNormal;
        varying vec3 vIndoorWorldPos;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + LIGHTING);
  };
  return material;
}
