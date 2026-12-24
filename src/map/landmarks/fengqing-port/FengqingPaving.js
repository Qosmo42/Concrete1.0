import * as THREE from 'three';
import { paintedMap, makeRandom, promenadeMaterial } from '../../urban/PromenadeMaterials.js';

// 一张 8 m 周期石纹，另用第二套 UV 覆盖整座平台。保持原来开孔、坡度、顶点和碰撞三角形。
const ORIGIN_X = -564, ORIGIN_Z = 380, WIDTH = 204.8, DEPTH = 102.4;
let stone, light;

function limestone(ctx) {
  const random = makeRandom(269);
  ctx.fillStyle = '#938d82';
  ctx.fillRect(0, 0, 1024, 1024);
  const stones = ['#dfd8ca', '#d5d2c8', '#d9d0c4', '#cfcec6', '#e2dbca', '#c9c8c1', '#dfd4c1'];
  for (let j = 0; j < 16; j++) {
    for (let i = -1; i < 8; i++) {
      const x = i * 128 + (j % 2) * 64, y = j * 64;
      ctx.fillStyle = stones[Math.floor(random() * stones.length)];
      ctx.fillRect(x + 1, y + 1, 127, 63);
      ctx.fillStyle = 'rgba(255,248,225,.58)';
      ctx.fillRect(x + 1, y + 1, 126, 1.6);
      ctx.fillRect(x + 1, y + 1, 1.3, 62);
      ctx.fillStyle = 'rgba(67,58,53,.14)';
      ctx.fillRect(x + 2, y + 63, 126, 1);
    }
  }
  // 一次性生成细砂颗粒。保留 mipmap，避免低视角远端的灰色网格闪烁。
  for (let i = 0; i < 22500; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.135)' : 'rgba(78,71,67,.089)';
    ctx.fillRect(random() * 1024, random() * 1024, random() * 2 + .6, 1.3);
  }
}

// R 底色及接触阴影，G 夜间光池，B 青石镶边。通道共用线性纹理，整片只多一次采样。
function lightField(ctx, { trees, carts, lamps, plantedRims }) {
  const random = makeRandom(3823);
  ctx.scale(ctx.canvas.width / WIDTH, ctx.canvas.height / DEPTH);
  ctx.translate(-ORIGIN_X, -ORIGIN_Z);
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(ORIGIN_X, ORIGIN_Z, WIDTH, DEPTH);
  function pool(x, z, w, d, strength, glow = false) {
    ctx.save();
    ctx.translate(x, z);
    ctx.scale(w, d);
    const ramp = ctx.createRadialGradient(0, 0, .04, 0, 0, 1);
    ramp.addColorStop(0, glow ? '#00ff00' : '#000');
    ramp.addColorStop(.47, glow ? '#005a00' : '#770000');
    ramp.addColorStop(1, glow ? '#000' : '#ff0000');
    ctx.globalCompositeOperation = glow ? 'lighter' : 'multiply';
    ctx.globalAlpha = strength;
    ctx.fillStyle = ramp;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  // B 通道存到原曲线的法向距离。保留梯口和坡脚，近景再按米宽还原连续石材镶边。
  for (const { x, z, dx, dz, outX, outZ } of plantedRims) {
    const ramp = ctx.createLinearGradient(x, z, x - 3 * outX, z - 3 * outZ);
    ramp.addColorStop(0, '#bf00ff');
    ramp.addColorStop(.43, '#bf0091');
    ramp.addColorStop(.53, '#ff0078');
    ramp.addColorStop(1, '#ff0000');
    ctx.fillStyle = ramp;
    ctx.fillRect(x - .12, Math.min(z,z + dz) - 3 / outZ - .12, dx + .24, Math.abs(dz) + 3 / outZ + .24);
  }
  for (const tree of trees) {
    const { x, z, sx } = tree;
    pool(x, z, 1.4 * sx, 1.4 * sx, .77);
    pool(x, z, 3.1 * sx, 2.7 * sx, .27);
    ctx.fillStyle = '#b30000';
    for (let j = 0; j < 48; j++) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * 2.16 * sx;
      ctx.beginPath();
      ctx.ellipse(x + r * Math.sin(a), z + r * Math.cos(a), .18 + random() * .38, .13 + random() * .27, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const { x, z } of carts) {
    pool(x, z, 2.4, 1.45, .95);
    pool(x, z, 3.4, 2.3, .42);
  }
  for (const { x, z } of lamps) pool(x, z, 2.45, 2.7, .77, true);
  for (const { x, z } of trees) pool(x, z + .45, 3.6, 3.6, .6, true);
  for (const { x, z } of carts) pool(x - .48, z + .92, 4.2, 3.6, .92, true);
  pool(-430, 434, 7.6, 5.4, .57, true);
  pool(-469.5, 440.2, 14, 5, .56, true);
}

export function addPromenadeFloor(group, lib, floor, layout) {
  if (!stone) {
    stone = paintedMap(1024, 1024, limestone, 'Fengqing_Limestone');
    if (stone) stone.wrapS = stone.wrapT = THREE.RepeatWrapping;
  }
  if (!light) light = paintedMap(2048, 1024, (ctx) => lightField(ctx, layout), 'Fengqing_PromenadeLight', false);
  if (light) light.channel = 1;
  const p = floor.getAttribute('position'), uv = [], uv1 = [], colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    uv.push(x / 8, z / 8);
    if (i < layout.firstAccent) colors.push(1, 1, 1);
    else colors.push(.98, .83, .64);
    uv1.push((x - ORIGIN_X) / WIDTH, 1 - (z - ORIGIN_Z) / DEPTH);
  }
  floor.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  floor.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  floor.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  const mat = promenadeMaterial(lib, { vertex: true, map: stone, emissiveMap: light, rimStrength: 0 });
  const compile = mat.onBeforeCompile, program = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => program() + '_stone';
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #ifdef USE_EMISSIVEMAP
        vec3 fq = texture2D(emissiveMap, vEmissiveMapUv).rgb;
        float shade = (1.0 - fq.r) * uPbrMix;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.16, .28, .46), shade);
        float d = (1. - fq.b) * 3.;
        float aa = clamp(fwidth(d), .016, .4);
        float border = 1. - smoothstep(.133-aa, .133+aa, abs(d - 1.85));
        float brass = 1. - smoothstep(.035-aa, .035+aa, abs(d - 2.14));
        diffuseColor.rgb *= mix(vec3(1.), vec3(.49,.67,.71), border * uPbrMix);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.9,.69,.43), brass * uPbrMix);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(.85,.43,.155)
          * fq.g * uNightFactor * uPbrMix;
      #endif`);
  };
  const mesh = new THREE.Mesh(floor, mat);
  mesh.name = 'FengqingPromenadePaving';
  mesh.receiveShadow = true;
  mesh.userData = { obstacle: false, walkable: true, skipAnimeOutline: true };
  group.add(mesh);
}
