import * as THREE from 'three';
import { streetUniforms } from '../../game/CityRhythm.js';

// 营业过夜以开始时间为跨日原点。整条街共用少量材质，昼夜切换不替换几何或重画文字。
const arcades = /* glsl */ `
  vec2 cell = vMapUv * vec2(2.,4.);
  float style = floor(cell.x) + 2. * floor(4. - cell.y);
  float tea = step(5.5,style);
  float late = 1. - step(1.5,style);
  float start = mix(mix(8., 10., tea),6.,late);
  float duration = mix(mix(14.,13.,tea),20.,late);
  float local = mod(uStreetHour - start + 24.,24.);
  float shutters = 1. - smoothstep(.0,.18, local) * (1. - smoothstep(duration - .18, duration, local));
  float h = fract(cell.y);
  float valance = step(.75,h);
  float open = 1. - shutters;
  float cover = (1.-valance) * step(.751 - .76 * shutters, h);
  float louvers = fract(h * 32.);
  float slat = .53 + .45 * smoothstep(.0,.35,louvers) - .39 * smoothstep(.81,.96,louvers);
  vec3 gate = mix(vec3(.16,.23,.25),vec3(.34,.23,.18),mod(style,2.)) * slat;
  diffuseColor.rgb = mix(diffuseColor.rgb, gate, cover * uPbrMix);
  float light = mix(.014, mix(.85,1.38,valance),open);
`;

// fill 反照强度。夜间只提亮受光的材料或招牌，保留同一模型上的阴影与纹理。
export function streetMaterial(
  lib,
  {
    color = 0xffffff,
    map = null,
    vertex = false,
    day = 0.06,
    fill = 0.43,
    tint = 0xffdec3,
    side = THREE.FrontSide,
    cycle = 'always',
    ...options
  } = {}
) {
  const mat = lib.createAnimeToonMaterial(color, {
    gradient: 'crisp3',
    rimStrength: 0.05,
    side,
    map,
    ...options,
  });
  mat.vertexColors = vertex;
  mat.side = side;
  const uniforms = streetUniforms(lib);
  const compile = mat.onBeforeCompile,
    program = mat.customProgramCacheKey;
  const glow =
    cycle === 'arcades' && map
      ? arcades
      : {
          dayShops: `float row = floor(4. - 4.*vMapUv.y);
      float breakfast = 1. - step(.5,abs(row-2.));
      float bakery = step(.5,fract(2.*vMapUv.x*.5));
      float opens = 9.-3.*breakfast;
      float closes = mix(22., mix(11.,21.,bakery),breakfast);
      float light=.019+.981*smoothstep(opens-.17,opens,uStreetHour)*(1.-smoothstep(closes-.18,closes,uStreetHour));`,
          day: 'float light = .025 + .975 * smoothstep(8.82,9.,uStreetHour) * (1. - smoothstep(21.82,22.,uStreetHour));',
          late: 'float light = .045 + .955 * (1. - smoothstep(1.83,2.,uStreetHour) + smoothstep(5.83,6.,uStreetHour));',
          night:
            'float light = .025 + .975 * (1. - smoothstep(1.83,2.,uStreetHour) + smoothstep(17.9,18.5,uStreetHour));',
        }[cycle] || 'float light = 1.;';
  mat.customProgramCacheKey = () => program() + '_street_' + (cycle === 'arcades' && map ? 'arcades' : cycle);
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.uniforms.uStreetHour = uniforms.hour;
    shader.uniforms.uStorePower = { value: new THREE.Vector2(day, fill) };
    shader.uniforms.uStoreTint = { value: new THREE.Color(tint) };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uStreetHour;
        uniform vec2 uStorePower;
        uniform vec3 uStoreTint;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuse, diffuseColor.rgb, uPbrMix);
        ${glow}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uStoreTint * diffuseColor.rgb * light * uPbrMix
          * mix(uStorePower.x, uStorePower.y, uNightFactor);`
      );
  };
  return mat;
}

// 批量灯晕。落地光斑沿世界切平面展开，灯笼和小灯珠的柔边沿镜头展开。
// 保留深度测试、透视缩小和雾衰减。禁用深度写入，避免透明层切割行人。
export function createLightPools(lib, daylight = 0) {
  const pos = [],
    color = [],
    size = [],
    uv = [],
    indices = [];
  function pool([x, y, z], width, depth, hex, gain = 1, yaw = 0, slope = 0) {
    const base = pos.length / 3,
      c = new THREE.Color(hex).multiplyScalar(gain);
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(x, y, z);
      uv.push(u, v);
      color.push(c.r, c.g, c.b);
      size.push(width, depth, yaw, slope);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return {
    pool,
    halo: (p, r, hex, power) => pool(p, r, 0, hex, power),
    finish(parent, name) {
      if (!pos.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      geo.setAttribute('extent', new THREE.Float32BufferAttribute(size, 4));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(indices);
      geo.computeBoundingSphere();
      geo.boundingSphere.radius += 8;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          night: lib.pbrUniforms.uNightFactor,
          toon: lib.pbrUniforms.uPbrMix,
          hour: streetUniforms(lib).hour,
          rain: streetUniforms(lib).rain,
          daylight: { value: daylight },
        },
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        forceSinglePass: true,
        vertexShader: `
          attribute vec4 extent;
          varying vec2 vCoord;
          varying vec3 vTint;
          uniform float hour, rain, night, toon, daylight;
          void main() {
            vCoord = uv;
            vec3 p = position;
            float c = cos(extent.z), s = sin(extent.z);
            vec2 q = uv * extent.xy;
            p.xz += extent.y > 0. ? mat2(c,-s,s,c)*q : vec2(0.);
            p.y += q.y * extent.w;
            vec4 mv = modelViewMatrix * vec4(p,1.);
            if (extent.y == 0.) {
              mv.xy += uv * extent.x;
              mv.z += min(.18, extent.x * .22);
            }
            gl_Position = projectionMatrix * mv;
            float quiet = smoothstep(1.8,2.,hour)*(1.-smoothstep(5.8,6.,hour));
            vTint = color * max(night,daylight*(1.+rain)) * toon * (1.-.91*quiet)
              * (1.-smoothstep(75.,155.,-mv.z)) * (1.+rain*.22);
          }`,
        fragmentShader: `
          varying vec2 vCoord;
          varying vec3 vTint;
          void main() {
            float l = clamp(1. - dot(vCoord,vCoord),0.,1.);
            gl_FragColor = vec4(vTint * l*l*l, 1.);
          }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.userData = { obstacle: false, walkable: false, skipAnimeOutline: true, noMerge: true };
      mesh.renderOrder = 2;
      parent.add(mesh);
      return mesh;
    },
  };
}
