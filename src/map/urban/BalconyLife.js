import * as THREE from 'three';
import { streetParts, streetFrame } from './StreetKit.js';
import { streetUniforms } from '../../game/CityRhythm.js';
import { mountFlowerSprays } from './BlossomBorder.js';
import { APARTMENT_TOWER_CONFIG } from '../landmarks/PlayerApartmentExterior.js';

const DUST = 0xa8a29c,
  DARK = 0x4b5a5a,
  LINEN = 0xf5edcf;
const COTTON = [0xf5f4e4, 0x6a8ea7, 0xe59058, 0x297974, 0xebb24e, 0xc65b49, 0xdbddd4, 0x639895];

// 标准一匹机的百叶、盘管、支架和接管。原点取支架与墙交点。
export function condenser(rack, p, tint = 0xe2dbcb) {
  p.box(rack(tint), 0, 0.374, 0.32, 0.941, 0.617, 0.476);
  p.box(rack(0xcccebf), 0, 0.7, 0.32, 1.002, 0.054, 0.535);
  p.box(rack(0x6a777d), 0.32, 0.388, 0.561, 0.208, 0.454, 0.012);
  for (let j = 0; j < 6; j++) p.box(rack(tint), 0.32, 0.18 + 0.077 * j, 0.573, 0.205, 0.025, 0.027);
  const vent = (c, z, r) => rack(c).pushTube(p(-0.115, 0.355, 0.54), p(-0.115, 0.355, z), r, 12);
  vent(DARK, 0.568, 0.271);
  vent(0x7b8480, 0.578, 0.193);
  vent(DUST, 0.592, 0.072);
  for (let j = 0; j < 7; j++)
    p.box(
      rack(0xa6b0a7),
      -0.115,
      0.355 + 0.069 * (j - 3),
      0.601,
      Math.sqrt(0.281 ** 2 - (0.069 * (j - 3)) ** 2) * 2,
      0.015,
      0.021
    );
  for (const k of [-1, 1]) {
    p.box(rack(DARK), 0.34 * k, 0.043, 0.292, 0.055, 0.053, 0.582);
    rack(DARK).pushTube(p(0.34 * k, 0.026, 0.461), p(0.34 * k, -0.284, 0), 0.025, 5);
  }
  rack(0x93887c).pushTube(p(0.461, 0.488, 0.155), p(0.663, 0.519, 0.138), 0.036, 6);
  rack(0x93887c).pushTube(p(0.663, 0.519, 0.138), p(0.766, 0.754, -0.126), 0.036, 6);
}

export function drying(rack, cloth, p, seed) {
  const y = 2.454;
  for (const u of [-1.12, 1.12]) rack(DARK).pushTube(p(u, 3.16, 0.86), p(u, y, 0.86), 0.022, 5);
  rack(0xc4cccc).pushTube(p(-1.248, y, 0.86), p(1.248, y, 0.86), 0.024, 7);
  for (let i = 0; i < 3; i++) {
    const u = (i - 1) * 0.748 + 0.031 * Math.sin(seed * i + 3),
      coat = cloth(COTTON[(i + seed) % COTTON.length]);
    const z = 0.864 + (i - 1) * 0.047;
    // 衣架三角与挂钩，衣服保留袖子、袖口和领口。
    rack(DARK).pushTube(p(u, y + 0.012, 0.86), p(u, y - 0.154, z), 0.013, 5);
    for (const side of [-1, 1]) rack(LINEN).pushTube(p(u, y - 0.128, z), p(u + side * 0.232, y - 0.254, z), 0.016, 5);
    if ((seed + i) % 3 === 0) {
      p.box(coat, u, y - 0.629, z, 0.463, 0.882, 0.069);
      p.box(cloth(LINEN), u, y - 1.002, z, 0.455, 0.045, 0.077);
      continue;
    }
    p.box(coat, u, y - 0.546, z, 0.441, 0.664, 0.067);
    for (const side of [-1, 1]) {
      coat.pushOrientedBox(...p(u + side * 0.265, y - 0.342, z), 0.186, 0.271, 0.065, 0, p.yaw, 0.49 * side);
    }
    p.box(cloth(LINEN), u, y - 0.221, z, 0.209, 0.044, 0.079);
    if ((i + seed) % 7 < 2)
      for (let k = 0; k < 4; k++) p.box(cloth(0xf7e7cd), u, y - 0.397 - 0.107 * k, z + 0.036, 0.434, 0.039, 0.011);
  }
}

// 只为有外挑板的层数晾衣，避开 1802 室开窗、首层雨棚和室内镜头。
// 摆动从衣架下方开始，雨天把衣服收回。冷凝机和挂杆保留。
export function apartmentLife(ctx) {
  const { SITE_X: x, SITE_Z: z, LOBBY_H, PLINTH_H, TOWER_W, TOWER_D, STOREY_H, PLAYER_FLOOR } = APARTMENT_TOWER_CONFIG;
  const { lib } = ctx;
  const front = z + TOWER_D * 0.5,
    base = ctx.mapCtx.sampleHeight(x, z) + PLINTH_H + LOBBY_H;
  const near = ctx.zone('BaysideLaundry', x, z, 172, 119);
  const rack = streetParts(),
    cloth = streetParts(),
    garden = [];
  for (let i = 2; i < PLAYER_FLOOR; i++) {
    const y = base + (i - 2) * STOREY_H;
    for (const side of [-1, 1]) {
      const seed = i * 3 + side;
      const p = streetFrame(x + side * 6.72, y, front, 0);
      if (seed % 7 === 0 || seed % 7 === 5 || seed === 10) drying(rack, cloth, p, seed);
      else if (seed % 3 === 2 || i < 4) {
        p.box(rack(seed % 4 ? 0xb15b3a : LINEN), 0, 0.314, 1.131, 1.712, 0.361, 0.264);
        p.box(rack(0x50362c), 0, 0.495, 1.131, 1.654, 0.024, 0.239);
        for (let j = -2; j <= 2; j++) {
          const [a, b, c] = p(j * 0.331, 0.496, 1.102);
          garden.push({ x: a, y: b, z: c, yaw: j + 0.343 * seed, scale: 0.733, h: 1.33 + 0.29 * Math.cos(j + seed) });
        }
      }
      if (seed % 4 !== 0) {
        const frame = streetFrame(x + side * TOWER_W * 0.5, y + 0.57, z + 1.78, side * Math.PI * 0.5);
        condenser(rack, frame, i % 3 ? 0xe6e5d7 : 0xb9c8c7);
      }
    }
  }
  rack.finish(near, 'BayWindowHardware', lib, { day: 0.088, fill: 0.27 });
  const mesh = cloth.finish(near, 'BayWindowLaundry', lib, { day: 0.14, fill: 0.237 });
  const attr = mesh.geometry.attributes.position,
    w = [];
  for (let i = 0; i < attr.count; i++) {
    const dy = 2.217 - ((attr.getY(i) - base) % STOREY_H);
    w.push(Math.max(0, Math.min(1, dy / 0.83)));
  }
  mesh.geometry.setAttribute('hem', new THREE.Float32BufferAttribute(w, 1));
  const mat = mesh.material,
    compile = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key() + '_balcony';
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.uniforms.windClock = streetUniforms(lib).seconds;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hem; uniform float windClock;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase=position.x*2.3+position.y*.386+1.89*windClock;
        transformed.z+=hem*hem*(sin(phase)+.33*sin(phase*2.36))*.15;
        transformed.y+=hem*abs(sin(phase))*.031;`
      );
  };
  const hook = new THREE.Group();
  hook.name = 'ClothesInSun';
  hook.userData.noMerge = true;
  near.add(hook);
  hook.add(mesh);
  streetUniforms(lib).outdoors.push(hook);
  mountFlowerSprays(near, lib, garden, 'WindowsillFlowers');
}
