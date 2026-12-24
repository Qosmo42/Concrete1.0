import * as THREE from 'three';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { PETS_CATALOG, PET_ACCESSORIES } from '../game/EconomyCatalog.js';
import {
  buildMergedByMaterial,
  createBlobShadow,
  getOrCreateCached,
  markShared,
  safeDisposeInstance,
} from './ProceduralAssetUtils.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 潮玩手办级 3D 随身萌宠系统（CompanionPetSystem.js）
 *
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md 与 .agents/rules/collision-contract.md：
 * - 单宠精雕面数 1,800–2,800 tris（LatheGeometry 柔和体态 + TubeGeometry 灵动尾/螺壳 + 多层高光动漫眼 + 橘猫虎斑 CanvasTexture）
 * - 独立头部/耳朵/尾巴关节驱动平滑跟随、俏皮歪头、摇尾、停步坐下与摸摸旋跳互动
 * - 100% 模块级共享原型缓存池（getOrCreateCached + markShared），第 2–100 只零重复构建，<= 5 Draw Calls
 * - 0 盏动态 PointLight / SpotLight
 * - 全部网格显式标记 obstacle = false; // collision-allow-passthrough: cosmetic companion
 * - 导出 createPetPreviewModel(petId, { accessoryId }) 供 LiveStudioViewport 360° 实时旋转展台使用
 */

export const DEFAULT_PET_CATALOG = Object.freeze([
  Object.freeze({
    id: 'pet_orange_cat',
    aliases: Object.freeze(['orange_cat', 'cat', 'ju_cat']),
    name: '柳州街巷大橘猫',
    defaultNick: '大橘',
    price: 2800,
    tagline: '圆滚滚虎斑额头「M」纹橘座，红项圈金铃铛一路蹭腿',
    accentHex: '#f59e0b',
    soundKind: 'meow',
    headPivot: Object.freeze([0, 0.37, 0.17]),
    tailPivot: Object.freeze([0, 0.25, -0.22]),
    accAnchor: Object.freeze({ y: 0.05, z: 0.02, shadeW: 0.21, shadeZ: 0.175, bowPos: [0.095, 0.165, 0.02], helmY: 0.105, helmScale: 1.02 }),
  }),
  Object.freeze({
    id: 'pet_corgi',
    aliases: Object.freeze(['corgi', 'keji']),
    name: '滨江短腿柯基',
    defaultNick: '小短腿',
    price: 4800,
    tagline: '招牌大竖耳、雪白蓬松围脖与吐司电臀，滨江散步焦点',
    accentHex: '#e08b3e',
    soundKind: 'woof',
    headPivot: Object.freeze([0, 0.33, 0.22]),
    tailPivot: Object.freeze([0, 0.24, -0.28]),
    accAnchor: Object.freeze({ y: 0.04, z: 0.04, shadeW: 0.20, shadeZ: 0.18, bowPos: [0.088, 0.16, 0.01], helmY: 0.095, helmScale: 0.96 }),
  }),
  Object.freeze({
    id: 'pet_shiba',
    aliases: Object.freeze(['shiba', 'chaiquan']),
    name: '五星潮牌柴犬',
    defaultNick: '阿柴',
    price: 6800,
    tagline: '笑眼豆豆眉赤柴配荧光青柠潮牌三角巾与卷卷甜甜圈尾',
    accentHex: '#d97706',
    soundKind: 'woof',
    headPivot: Object.freeze([0, 0.40, 0.20]),
    tailPivot: Object.freeze([0, 0.31, -0.21]),
    accAnchor: Object.freeze({ y: 0.05, z: 0.03, shadeW: 0.21, shadeZ: 0.185, bowPos: [0.09, 0.17, 0.01], helmY: 0.105, helmScale: 0.98 }),
  }),
  Object.freeze({
    id: 'pet_luosi_sprite',
    aliases: Object.freeze(['pet_luosifen_sprite', 'luosifen_sprite', 'snail_sprite', 'luosi_sprite', 'luosifen']),
    name: '迷你螺蛳小怪',
    defaultNick: '螺仔',
    price: 9800,
    tagline: '旋纹翡翠青柠螺壳 + Q弹麻薯小身板与俏皮眼柄，柳州独家原创',
    accentHex: '#00b894',
    soundKind: 'chirp',
    headPivot: Object.freeze([0, 0.24, 0.16]),
    tailPivot: Object.freeze([0, 0.31, -0.10]),
    accAnchor: Object.freeze({ y: 0.03, z: 0.01, shadeW: 0.22, shadeZ: 0.145, bowPos: [0.085, 0.16, -0.02], helmY: 0.095, helmScale: 0.95 }),
  }),
]);

export const DEFAULT_PET_ACCESSORIES = Object.freeze([
  Object.freeze({ id: 'none', aliases: Object.freeze(['acc_none', '']), name: '无配饰', price: 0 }),
  Object.freeze({ id: 'lime_shades', aliases: Object.freeze(['acc_lime_shades', 'shades']), name: '荧光青柠墨镜', price: 480 }),
  Object.freeze({ id: 'bauhinia_bow', aliases: Object.freeze(['acc_bauhinia_bow', 'bow']), name: '洋紫荆蝴蝶结', price: 680 }),
  Object.freeze({ id: 'mini_helmet', aliases: Object.freeze(['acc_mini_helmet', 'helmet']), name: '复古机车小头盔', price: 980 }),
]);

export { PETS_CATALOG, PET_ACCESSORIES };

const _petProtoCache = new Map();
const _accProtoCache = new Map();
const _petMaterialCache = new Map();
const _namePillCache = new Map();

export function normalizePetId(rawId) {
  const s = String(rawId || '').trim().toLowerCase();
  if (!s) return '';
  for (const def of DEFAULT_PET_CATALOG) {
    if (def.id === s || def.aliases.includes(s)) return def.id;
  }
  return '';
}

export function normalizePetAccessoryId(rawId) {
  const s = String(rawId || '').trim().toLowerCase();
  if (!s || s === 'none' || s === 'acc_none') return 'none';
  for (const def of DEFAULT_PET_ACCESSORIES) {
    if (def.id === s || def.aliases.includes(s)) return def.id;
  }
  return 'none';
}

export function getPetDef(rawId) {
  const id = normalizePetId(rawId);
  return DEFAULT_PET_CATALOG.find((p) => p.id === id) || null;
}

function createTabbyStripeTexture() {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([240, 160, 74, 255]);
    const t = new THREE.DataTexture(data, 1, 1);
    t.needsUpdate = true;
    return t;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 256);
    // Warm tiger tabby wave bands modulated cleanly with vertexColors
    ctx.fillStyle = '#d98842';
    for (let y = 22; y < 236; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) {
        ctx.quadraticCurveTo(x + 16, y + (x % 64 === 0 ? -9 : 9), x + 32, y);
      }
      ctx.lineTo(256, y + 12);
      for (let x = 256; x >= 0; x -= 32) {
        ctx.quadraticCurveTo(x - 16, y + 12 + (x % 64 === 0 ? -7 : 7), x - 32, y + 12);
      }
      ctx.closePath();
      ctx.fill();
    }
    // Forehead 'M' tabby mark band near upper-center UV
    ctx.strokeStyle = '#a85318';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(96, 62);
    ctx.lineTo(108, 34);
    ctx.lineTo(128, 54);
    ctx.lineTo(148, 34);
    ctx.lineTo(160, 62);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function getSharedPetMaterials() {
  return getOrCreateCached(_petMaterialCache, 'pet_figurine_mats_v2', () => {
    const toon = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    const tabbyTex = createTabbyStripeTexture();
    const tabbyToon = new THREE.MeshToonMaterial({
      color: 0xffffff,
      map: tabbyTex,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    const gloss = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.18,
    });
    return { toon, tabbyToon, gloss };
  });
}

function pushGeo(entries, geo, matKey, pos, color, { rot = null, scale = null, keepUv = false } = {}) {
  entries.push({
    geo,
    matKey,
    pos,
    rot: rot || undefined,
    scale: scale || undefined,
    color,
    keepUv,
    disposeSource: true,
  });
}

function makeLatheProfile(points2d, segs = 11) {
  const s = Math.max(8, Math.min(12, Math.round(segs * 0.78)));
  const pts = points2d.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const geo = new THREE.LatheGeometry(pts, s);
  geo.computeVertexNormals();
  return geo;
}

function makeEarGeometry(w = 0.068, h = 0.135, depth = 0.028, bevel = true) {
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.5, 0);
  shape.quadraticCurveTo(-w * 0.54, h * 0.58, 0, h);
  shape.quadraticCurveTo(w * 0.54, h * 0.58, w * 0.5, 0);
  shape.quadraticCurveTo(0, -h * 0.08, -w * 0.5, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel,
    bevelThickness: bevel ? depth * 0.28 : 0,
    bevelSize: bevel ? w * 0.06 : 0,
    bevelSegments: 1,
    curveSegments: 3,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function pushAnimeEye(entries, x, y, z, irisHex, size = 0.029, side = 1) {
  // Glossy dark sclera + rich iris + bright primary & secondary anime catchlight pearls
  pushGeo(entries, new THREE.SphereGeometry(size, 7, 5), 'gloss', [x, y, z], 0x161922, { scale: [0.95, 1.08, 0.65] });
  pushGeo(entries, new THREE.SphereGeometry(size * 0.72, 6, 5), 'gloss', [x, y - size * 0.12, z + size * 0.32], irisHex, { scale: [0.92, 0.96, 0.45] });
  pushGeo(entries, new THREE.SphereGeometry(size * 0.30, 5, 4), 'gloss', [x - side * size * 0.24, y + size * 0.34, z + size * 0.56], 0xffffff);
  pushGeo(entries, new THREE.SphereGeometry(size * 0.15, 5, 4), 'gloss', [x + side * size * 0.24, y - size * 0.24, z + size * 0.54], 0xfff8e6);
}

function pushPawLeg(entries, matKey, x, yBot, z, legH, legR, legCol, pawCol, padCol = 0xf4a4b4) {
  // Tapered smooth leg + rounded paw cushion + cute little toes
  const legGeo = makeLatheProfile(
    [
      [legR * 0.85, 0],
      [legR * 0.98, legH * 0.45],
      [legR * 1.10, legH * 0.86],
      [legR * 0.92, legH],
    ],
    8
  );
  pushGeo(entries, legGeo, matKey, [x, yBot + 0.025, z], legCol);
  pushGeo(entries, new THREE.SphereGeometry(legR * 1.18, 7, 5), 'toon', [x, yBot + 0.028, z + 0.018], pawCol, {
    scale: [1.02, 0.62, 1.24],
  });
  for (const tx of [-0.014, 0.014]) {
    pushGeo(entries, new THREE.SphereGeometry(legR * 0.42, 5, 4), 'toon', [x + tx, yBot + 0.022, z + legR * 1.20], pawCol);
  }
}

function buildPetPrototype(petId) {
  const bodyEntries = [];
  const headEntries = [];
  const tailEntries = [];

  if (petId === 'pet_orange_cat') {
    const ginger = 0xee953f;
    const stripeDark = 0xc9691c;
    const cream = 0xfff5e4;
    const pink = 0xf7a2b5;
    const collarRed = 0xd9383a;
    const gold = 0xf7c948;

    // 1) Plump sculpted feline torso (LatheGeometry rotated horizontally) with tabby CanvasTexture!
    const torsoGeo = makeLatheProfile(
      [
        [0.01, -0.24],
        [0.125, -0.21],
        [0.175, -0.12],
        [0.185, 0.0],
        [0.172, 0.13],
        [0.128, 0.21],
        [0.02, 0.24],
      ],
      14
    );
    torsoGeo.rotateX(Math.PI / 2);
    pushGeo(bodyEntries, torsoGeo, 'tabby', [0, 0.22, -0.02], ginger, { scale: [1.0, 0.92, 1.0], keepUv: true });
    // Fluffy cream chest bib & belly
    pushGeo(bodyEntries, new THREE.SphereGeometry(0.135, 10, 7), 'toon', [0, 0.21, 0.13], cream, { scale: [0.95, 0.92, 0.78] });
    pushGeo(bodyEntries, new THREE.SphereGeometry(0.142, 10, 7), 'toon', [0, 0.16, -0.02], cream, { scale: [0.88, 0.65, 1.15] });
    // Crimson collar + gleaming golden bell
    const collarGeo = new THREE.TorusGeometry(0.118, 0.018, 6, 12);
    pushGeo(bodyEntries, collarGeo, 'toon', [0, 0.31, 0.14], collarRed, { rot: [Math.PI * 0.34, 0, 0] });
    pushGeo(bodyEntries, new THREE.SphereGeometry(0.032, 7, 5), 'toon', [0, 0.255, 0.235], gold);
    pushGeo(bodyEntries, new THREE.BoxGeometry(0.022, 0.008, 0.012), 'toon', [0, 0.248, 0.264], 0x3b2608);
    // 4 rounded paws with white mittens
    for (const [lx, lz] of [[-0.095, 0.115], [0.095, 0.115], [-0.102, -0.145], [0.102, -0.145]]) {
      pushPawLeg(bodyEntries, 'toon', lx, 0, lz, 0.15, 0.042, ginger, cream, pink);
    }

    // 2) Articulated head (local origin = headPivot [0, 0.37, 0.17])
    const headGeo = makeLatheProfile(
      [
        [0.01, -0.13],
        [0.125, -0.11],
        [0.168, -0.03],
        [0.164, 0.055],
        [0.125, 0.125],
        [0.055, 0.155],
        [0.008, 0.162],
      ],
      14
    );
    pushGeo(headEntries, headGeo, 'tabby', [0, 0.04, 0.01], ginger, { scale: [1.08, 0.96, 0.98], keepUv: true });
    // Cute puffy cat ":3" muzzle cheeks + pink heart nose + chin
    for (const side of [-1, 1]) {
      pushGeo(headEntries, new THREE.SphereGeometry(0.054, 8, 6), 'toon', [side * 0.044, -0.012, 0.142], cream, { scale: [1.08, 0.85, 0.78] });
      // Sculpted cat ears with pink concave inner pad
      pushGeo(headEntries, makeEarGeometry(0.088, 0.13, 0.026), 'toon', [side * 0.105, 0.135, 0.0], ginger, { rot: [0.12, side * 0.16, side * -0.28] });
      pushGeo(headEntries, makeEarGeometry(0.052, 0.082, 0.014, false), 'toon', [side * 0.102, 0.138, 0.016], pink, { rot: [0.15, side * 0.16, side * -0.28] });
      // Glossy amber anime eyes + rosy cheek blush
      pushAnimeEye(headEntries, side * 0.072, 0.048, 0.138, 0xf59e0b, 0.030, side);
      pushGeo(headEntries, new THREE.SphereGeometry(0.022, 6, 5), 'toon', [side * 0.112, 0.008, 0.122], pink, { scale: [1.25, 0.55, 0.45] });
      // Cute sculpted whiskers (2 per cheek)
      for (const wy of [-0.006, -0.022]) {
        pushGeo(headEntries, new THREE.CylinderGeometry(0.0032, 0.0022, 0.085, 5), 'toon', [side * 0.12, wy, 0.135], 0x3b2e26, {
          rot: [0, side * -0.22, Math.PI / 2 + side * (wy > -0.015 ? 0.12 : -0.10)],
        });
      }
    }
    pushGeo(headEntries, new THREE.SphereGeometry(0.017, 7, 5), 'gloss', [0, 0.012, 0.175], pink, { scale: [1.15, 0.85, 0.85] });
    // Sculpted forehead 'M' accent bars
    pushGeo(headEntries, new THREE.BoxGeometry(0.022, 0.048, 0.012), 'toon', [0, 0.125, 0.145], stripeDark);
    pushGeo(headEntries, new THREE.BoxGeometry(0.018, 0.042, 0.012), 'toon', [-0.038, 0.118, 0.138], stripeDark, { rot: [0, 0, 0.25] });
    pushGeo(headEntries, new THREE.BoxGeometry(0.018, 0.042, 0.012), 'toon', [0.038, 0.118, 0.138], stripeDark, { rot: [0, 0, -0.25] });

    // 3) Graceful S-curved swaying cat tail (local origin = tailPivot)
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.09, -0.11),
      new THREE.Vector3(0, 0.24, -0.14),
      new THREE.Vector3(0, 0.34, -0.07),
    ]);
    pushGeo(tailEntries, new THREE.TubeGeometry(tailCurve, 10, 0.032, 6, false), 'toon', [0, 0, 0], ginger);
    pushGeo(tailEntries, new THREE.SphereGeometry(0.035, 8, 6), 'toon', [0, 0.345, -0.068], cream);
  } else if (petId === 'pet_corgi') {
    const biscuit = 0xe39649;
    const warmGold = 0xeea95f;
    const white = 0xfefbf4;
    const pink = 0xf79cb0;
    const noseBlack = 0x1c1f26;

    // 1) Iconic smooth bread-loaf Corgi torso + fluffy white chest ruff + plump peach-rump!
    const loafGeo = makeLatheProfile(
      [
        [0.01, -0.30],
        [0.145, -0.27],
        [0.182, -0.16],
        [0.178, 0.0],
        [0.180, 0.16],
        [0.142, 0.26],
        [0.02, 0.29],
      ],
      14
    );
    loafGeo.rotateX(Math.PI / 2);
    pushGeo(bodyEntries, loafGeo, 'toon', [0, 0.205, -0.02], biscuit, { scale: [0.98, 0.84, 1.0] });
    // Fluffy sculpted chest ruff & white collar scarf
    pushGeo(bodyEntries, new THREE.SphereGeometry(0.155, 11, 8), 'toon', [0, 0.225, 0.185], white, { scale: [1.05, 0.94, 0.78] });
    pushGeo(bodyEntries, new THREE.SphereGeometry(0.14, 10, 7), 'toon', [0, 0.145, -0.02], white, { scale: [0.92, 0.56, 1.38] });
    // Iconic sculpted twin-cheek fluffy corgi bread-rump
    for (const side of [-1, 1]) {
      pushGeo(bodyEntries, new THREE.SphereGeometry(0.092, 9, 7), 'toon', [side * 0.068, 0.21, -0.255], warmGold, { scale: [0.96, 1.02, 0.88] });
      pushGeo(bodyEntries, new THREE.SphereGeometry(0.056, 7, 5), 'toon', [side * 0.058, 0.175, -0.295], white);
    }
    // Cute teal-lime walking harness band
    pushGeo(bodyEntries, new THREE.TorusGeometry(0.155, 0.015, 5, 12), 'toon', [0, 0.21, 0.09], 0x00b894, { scale: [1.0, 0.86, 1.0] });
    // 4 short adorable white corgi legs
    for (const [lx, lz] of [[-0.098, 0.16], [0.098, 0.16], [-0.098, -0.20], [0.098, -0.20]]) {
      pushPawLeg(bodyEntries, 'toon', lx, 0, lz, 0.115, 0.039, white, white, pink);
    }

    // 2) Expressive Corgi head with signature huge curved upright ears + smiling muzzle & tongue!
    const headGeo = makeLatheProfile(
      [
        [0.01, -0.115],
        [0.12, -0.095],
        [0.154, -0.015],
        [0.148, 0.065],
        [0.105, 0.125],
        [0.01, 0.146],
      ],
      14
    );
    pushGeo(headEntries, headGeo, 'toon', [0, 0.045, 0.0], biscuit, { scale: [1.04, 0.96, 1.0] });
    // Classic white facial blaze & sculpted tapered corgi muzzle
    pushGeo(headEntries, new THREE.SphereGeometry(0.036, 7, 5), 'toon', [0, 0.095, 0.132], white, { scale: [0.68, 1.65, 0.55] });
    pushGeo(headEntries, new THREE.SphereGeometry(0.088, 10, 7), 'toon', [0, 0.008, 0.135], white, { scale: [1.14, 0.78, 1.08] });
    pushGeo(headEntries, new THREE.SphereGeometry(0.023, 8, 6), 'gloss', [0, 0.036, 0.228], noseBlack, { scale: [1.12, 0.85, 0.85] });
    // Joyful happy pink tongue peeking out!
    const tongueGeo = makeEarGeometry(0.036, 0.048, 0.009);
    pushGeo(headEntries, tongueGeo, 'toon', [0, -0.008, 0.195], pink, { rot: [2.72, 0, 0] });
    for (const side of [-1, 1]) {
      // Big iconic curved upright Corgi fox-ears!
      pushGeo(headEntries, makeEarGeometry(0.112, 0.195, 0.030), 'toon', [side * 0.105, 0.115, -0.01], biscuit, {
        rot: [0.08, side * 0.18, side * -0.34],
      });
      pushGeo(headEntries, makeEarGeometry(0.068, 0.135, 0.015, false), 'toon', [side * 0.102, 0.122, 0.008], pink, {
        rot: [0.11, side * 0.18, side * -0.34],
      });
      pushAnimeEye(headEntries, side * 0.066, 0.062, 0.128, 0x7c4a21, 0.027, side);
      pushGeo(headEntries, new THREE.SphereGeometry(0.020, 6, 5), 'toon', [side * 0.105, 0.022, 0.112], pink, { scale: [1.2, 0.55, 0.45] });
    }

    // 3) Fluffy white heart-nub tail
    pushGeo(tailEntries, new THREE.SphereGeometry(0.055, 9, 7), 'toon', [0, 0.02, -0.03], white, { scale: [1.05, 0.92, 1.15] });
  } else if (petId === 'pet_shiba') {
    const sesameRed = 0xd97b32;
    const cream = 0xfcf2df;
    const limeBandana = 0xccf73a;
    const inkTrim = 0x14181f;
    const pink = 0xf49dad;

    // 1) Sleek athletic Shiba torso + cream underside + Neo-Pop electric-lime street bandana!
    const torsoGeo = makeLatheProfile(
      [
        [0.01, -0.25],
        [0.125, -0.22],
        [0.165, -0.10],
        [0.168, 0.04],
        [0.158, 0.16],
        [0.122, 0.23],
        [0.02, 0.25],
      ],
      14
    );
    torsoGeo.rotateX(Math.PI / 2);
    pushGeo(bodyEntries, torsoGeo, 'toon', [0, 0.275, -0.02], sesameRed, { scale: [0.92, 0.90, 1.0] });
    pushGeo(bodyEntries, new THREE.SphereGeometry(0.132, 10, 7), 'toon', [0, 0.24, 0.04], cream, { scale: [0.88, 0.78, 1.16] });
    // Electric-lime street bandana + charcoal trim + back knot tails
    pushGeo(bodyEntries, new THREE.TorusGeometry(0.118, 0.020, 6, 12), 'toon', [0, 0.34, 0.15], limeBandana, { rot: [Math.PI * 0.36, 0, 0] });
    pushGeo(bodyEntries, makeEarGeometry(0.145, 0.13, 0.016, false), 'toon', [0, 0.33, 0.22], limeBandana, { rot: [2.78, 0, 0] });
    pushGeo(bodyEntries, makeEarGeometry(0.11, 0.095, 0.018, false), 'toon', [0, 0.325, 0.224], inkTrim, { rot: [2.78, 0, 0] });
    // 4 athletic Shiba legs with cream socks
    for (const [lx, lz] of [[-0.088, 0.135], [0.088, 0.135], [-0.092, -0.165], [0.092, -0.165]]) {
      pushPawLeg(bodyEntries, 'toon', lx, 0, lz, 0.19, 0.036, sesameRed, cream, pink);
    }

    // 2) Smiling Shiba head with classic cream cheek mask & maro bean eyebrows!
    const headGeo = makeLatheProfile(
      [
        [0.01, -0.125],
        [0.125, -0.105],
        [0.165, -0.02],
        [0.158, 0.06],
        [0.112, 0.125],
        [0.01, 0.15],
      ],
      14
    );
    pushGeo(headEntries, headGeo, 'toon', [0, 0.045, 0.0], sesameRed, { scale: [1.08, 0.96, 0.96] });
    // Cream Shiba cheek puffs + tapered fox muzzle + glossy dark nose
    pushGeo(headEntries, new THREE.SphereGeometry(0.122, 10, 7), 'toon', [0, 0.005, 0.062], cream, { scale: [1.24, 0.72, 0.78] });
    pushGeo(headEntries, new THREE.SphereGeometry(0.072, 9, 7), 'toon', [0, 0.012, 0.145], cream, { scale: [0.98, 0.76, 1.12] });
    pushGeo(headEntries, new THREE.SphereGeometry(0.021, 8, 6), 'gloss', [0, 0.034, 0.222], 0x161922, { scale: [1.1, 0.85, 0.85] });
    for (const side of [-1, 1]) {
      pushGeo(headEntries, makeEarGeometry(0.082, 0.138, 0.026), 'toon', [side * 0.10, 0.13, 0.0], sesameRed, {
        rot: [0.08, side * 0.14, side * -0.24],
      });
      pushGeo(headEntries, makeEarGeometry(0.048, 0.088, 0.014, false), 'toon', [side * 0.098, 0.134, 0.016], cream, {
        rot: [0.11, side * 0.14, side * -0.24],
      });
      // Iconic cream maro bean eyebrows!
      pushGeo(headEntries, new THREE.SphereGeometry(0.019, 7, 5), 'toon', [side * 0.052, 0.098, 0.142], cream, { scale: [1.25, 0.78, 0.55] });
      pushAnimeEye(headEntries, side * 0.068, 0.056, 0.132, 0x6b3d16, 0.026, side);
      pushGeo(headEntries, new THREE.SphereGeometry(0.019, 6, 5), 'toon', [side * 0.105, 0.015, 0.122], pink, { scale: [1.2, 0.52, 0.45] });
    }

    // 3) Plush curled Shiba cinnamon-roll donut tail!
    const shibaTailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.07, -0.09),
      new THREE.Vector3(0.01, 0.16, -0.08),
      new THREE.Vector3(0.015, 0.18, 0.01),
      new THREE.Vector3(0.01, 0.11, 0.04),
    ]);
    pushGeo(tailEntries, new THREE.TubeGeometry(shibaTailCurve, 12, 0.042, 6, false), 'toon', [0, 0, 0], sesameRed);
    pushGeo(tailEntries, new THREE.SphereGeometry(0.045, 8, 6), 'toon', [0.01, 0.11, 0.042], cream);
  } else {
    // pet_luosi_sprite — 迷你螺蛳小怪（LatheGeometry + 螺旋螺壳 + Q弹麻薯小体 + 灵动双眼柄 + 小辣椒呆毛！）
    const mochiCream = 0xfaf4e1;
    const mochiShadow = 0xe9dfc2;
    const shellDeep = 0x1e5c50;
    const shellJade = 0x2f947e;
    const shellLime = 0xccf73a;
    const chiliRed = 0xff4d5a;
    const blush = 0xff89a8;

    // 1) Plump mochi-cream bouncy body + 4 cute nub feet
    const bodyGeo = makeLatheProfile(
      [
        [0.01, 0.0],
        [0.145, 0.02],
        [0.188, 0.085],
        [0.175, 0.17],
        [0.125, 0.23],
        [0.01, 0.25],
      ],
      14
    );
    pushGeo(bodyEntries, bodyGeo, 'toon', [0, 0.035, 0.04], mochiCream, { scale: [1.06, 0.96, 1.18] });
    for (const [fx, fz] of [[-0.10, 0.13], [0.10, 0.13], [-0.095, -0.06], [0.095, -0.06]]) {
      pushGeo(bodyEntries, new THREE.SphereGeometry(0.052, 8, 6), 'toon', [fx, 0.042, fz], mochiShadow, { scale: [1.05, 0.65, 1.25] });
    }
    // Electric-lime belly bandana trim
    pushGeo(bodyEntries, new THREE.TorusGeometry(0.152, 0.014, 6, 16), 'toon', [0, 0.12, 0.06], shellLime, { rot: [Math.PI * 0.48, 0, 0] });

    // 2) Expressive kawaii face + bouncy curved eye-stalks + sparkling anime eyes + tiny chili sprout!
    pushGeo(headEntries, new THREE.SphereGeometry(0.126, 11, 8), 'toon', [0, 0.015, 0.0], mochiCream, { scale: [1.14, 0.90, 0.92] });
    for (const side of [-1, 1]) {
      const stalkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.052, 0.08, 0.02),
        new THREE.Vector3(side * 0.075, 0.155, 0.045),
        new THREE.Vector3(side * 0.086, 0.215, 0.055),
      ]);
      pushGeo(headEntries, new THREE.TubeGeometry(stalkCurve, 8, 0.020, 7, false), 'toon', [0, 0, 0], mochiCream);
      pushGeo(headEntries, new THREE.SphereGeometry(0.046, 10, 7), 'toon', [side * 0.088, 0.23, 0.058], 0xffffff);
      pushAnimeEye(headEntries, side * 0.088, 0.23, 0.088, 0x00b894, 0.030, side);
      // Rosy kawaii cheek blushes
      pushGeo(headEntries, new THREE.SphereGeometry(0.028, 7, 5), 'toon', [side * 0.105, -0.01, 0.095], blush, { scale: [1.22, 0.62, 0.48] });
    }
    // Happy curved ":3" smile
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.034, -0.008, 0.114),
      new THREE.Vector3(0, -0.026, 0.118),
      new THREE.Vector3(0.034, -0.008, 0.114),
    ]);
    pushGeo(headEntries, new THREE.TubeGeometry(smileCurve, 8, 0.006, 5, false), 'toon', [0, 0, 0], 0x14181f);
    // Cute curved red chili sprout on crown!
    const chiliCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.115, 0.01),
      new THREE.Vector3(0.012, 0.165, 0.025),
      new THREE.Vector3(0.042, 0.195, 0.03),
    ]);
    pushGeo(headEntries, new THREE.TubeGeometry(chiliCurve, 8, 0.016, 7, false), 'gloss', [0, 0, 0], chiliRed);
    pushGeo(headEntries, new THREE.SphereGeometry(0.016, 6, 5), 'toon', [0, 0.118, 0.01], 0x22c55e);

    // 3) Multi-whorl LatheGeometry + helical spiral Liuzhou river-snail shell on tailPivot (gently rocks!)
    const shellGeo = makeLatheProfile(
      [
        [0.01, 0.0],
        [0.14, 0.02],
        [0.195, 0.08],
        [0.185, 0.16],
        [0.132, 0.21],
        [0.150, 0.25],
        [0.118, 0.31],
        [0.082, 0.35],
        [0.092, 0.38],
        [0.046, 0.43],
        [0.006, 0.48],
      ],
      16
    );
    shellGeo.rotateX(-0.78);
    pushGeo(tailEntries, shellGeo, 'gloss', [0, -0.06, 0.03], shellDeep);
    // Glossy helical jade & neon-lime ridges coiling up the river-snail shell!
    const spiralPts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const ang = t * Math.PI * 5.2;
      const rad = THREE.MathUtils.lerp(0.188, 0.026, t);
      const h = THREE.MathUtils.lerp(0.06, 0.43, t);
      spiralPts.push(new THREE.Vector3(Math.cos(ang) * rad, h, Math.sin(ang) * rad));
    }
    const spiralGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiralPts), 22, 0.018, 5, false);
    spiralGeo.rotateX(-0.78);
    pushGeo(tailEntries, spiralGeo, 'toon', [0, -0.06, 0.03], shellJade);
    // Bright neon-lime shell aperture rim
    pushGeo(tailEntries, new THREE.TorusGeometry(0.165, 0.018, 6, 12), 'gloss', [0, 0.01, 0.05], shellLime, { rot: [0.78, 0, 0] });
  }

  return {
    bodyGeos: buildMergedByMaterial(bodyEntries),
    headGeos: buildMergedByMaterial(headEntries),
    tailGeos: buildMergedByMaterial(tailEntries),
  };
}

function getCachedPetPrototype(petId) {
  const normId = normalizePetId(petId) || 'pet_orange_cat';
  return getOrCreateCached(_petProtoCache, `figurine_${normId}_v2`, () => {
    const proto = buildPetPrototype(normId);
    for (const m of [proto.bodyGeos, proto.headGeos, proto.tailGeos]) {
      for (const g of m.values()) markShared(g);
    }
    return proto;
  });
}

function getCachedAccessoryPrototype(petId, accessoryId) {
  const normPet = normalizePetId(petId) || 'pet_orange_cat';
  const normAcc = normalizePetAccessoryId(accessoryId);
  if (normAcc === 'none') return null;

  return getOrCreateCached(_accProtoCache, `acc_${normPet}_${normAcc}_v2`, () => {
    const def = getPetDef(normPet) || DEFAULT_PET_CATALOG[0];
    const a = def.accAnchor;
    const entries = [];

    if (normAcc === 'lime_shades') {
      const lime = 0xccf73a;
      const lens = 0x14181f;
      const y = a.y;
      const z = a.shadeZ;
      const half = a.shadeW * 0.30;
      // Beveled Wayfarer neo-pop shades
      pushGeo(entries, new THREE.BoxGeometry(a.shadeW * 0.34, 0.022, 0.018), 'toon', [0, y + 0.012, z], lime);
      for (const side of [-1, 1]) {
        pushGeo(entries, new THREE.BoxGeometry(0.092, 0.066, 0.018), 'toon', [side * half, y, z], lime);
        pushGeo(entries, new THREE.BoxGeometry(0.070, 0.046, 0.022), 'gloss', [side * half, y, z + 0.004], lens);
        // Gloss highlight diagonal accent
        pushGeo(entries, new THREE.BoxGeometry(0.012, 0.036, 0.006), 'gloss', [side * half - 0.016, y + 0.004, z + 0.015], 0x38bdf8, { rot: [0, 0, -0.45] });
        pushGeo(entries, new THREE.BoxGeometry(0.014, 0.016, 0.145), 'toon', [side * (half + 0.044), y + 0.006, z - 0.068], lime);
      }
    } else if (normAcc === 'bauhinia_bow') {
      const pink = 0xff6fa8;
      const pinkDeep = 0xd93a7a;
      const gold = 0xf7c948;
      const [bx, by, bz] = a.bowPos;
      pushGeo(entries, new THREE.SphereGeometry(0.026, 8, 6), 'gloss', [bx, by, bz], gold);
      for (const side of [-1, 1]) {
        const loop = new THREE.SphereGeometry(0.048, 8, 6);
        pushGeo(entries, loop, 'toon', [bx + side * 0.048, by + side * -0.005, bz], pink, {
          scale: [1.18, 0.72, 0.44],
          rot: [0, side * -0.22, side * -0.24],
        });
        pushGeo(entries, new THREE.BoxGeometry(0.026, 0.074, 0.012), 'toon', [bx + side * 0.024, by - 0.048, bz - 0.004], pinkDeep, {
          rot: [0, 0, side * -0.26],
        });
      }
    } else if (normAcc === 'mini_helmet') {
      const shell = 0x1e2532;
      const lime = 0xccf73a;
      const visor = 0x38bdf8;
      const sc = a.helmScale || 1.0;
      const hy = a.helmY;
      // Sculpted LatheGeometry open-face racing helmet dome + rubber trim + bubble visor!
      const domeGeo = makeLatheProfile(
        [
          [0.162 * sc, -0.03 * sc],
          [0.172 * sc, 0.01 * sc],
          [0.165 * sc, 0.065 * sc],
          [0.132 * sc, 0.115 * sc],
          [0.072 * sc, 0.145 * sc],
          [0.006 * sc, 0.155 * sc],
        ],
        16
      );
      pushGeo(entries, domeGeo, 'gloss', [0, hy, 0.0], shell);
      pushGeo(entries, new THREE.TorusGeometry(0.165 * sc, 0.012 * sc, 6, 16), 'toon', [0, hy - 0.024 * sc, 0.0], 0x0f131a, { rot: [Math.PI / 2, 0, 0] });
      pushGeo(entries, new THREE.BoxGeometry(0.036 * sc, 0.026 * sc, 0.28 * sc), 'toon', [0, hy + 0.142 * sc, 0.0], lime);
      // Curved tinted visor
      const visorGeo = new THREE.CylinderGeometry(0.175 * sc, 0.175 * sc, 0.065 * sc, 12, 1, true, -0.78, 1.56);
      pushGeo(entries, visorGeo, 'gloss', [0, hy + 0.015 * sc, 0.01], visor);
    }

    const merged = buildMergedByMaterial(entries);
    for (const g of merged.values()) markShared(g);
    return merged;
  });
}

function attachPartMeshes(container, geoMap, mats, prefix, castShadow) {
  const created = [];
  for (const [matKey, geo] of geoMap.entries()) {
    const mat = matKey === 'tabby' ? mats.tabbyToon : matKey === 'gloss' ? mats.gloss : mats.toon;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${prefix}_${matKey}`;
    mesh.castShadow = castShadow && matKey !== 'gloss';
    mesh.receiveShadow = false;
    mesh.userData.obstacle = false; // collision-allow-passthrough: cosmetic companion
    mesh.userData.walkable = false;
    container.add(mesh);
    created.push(mesh);
  }
  return created;
}

function clearGroupChildren(grp) {
  while (grp.children.length > 0) {
    grp.remove(grp.children[0]);
  }
}

function createNamePillSprite(nameText) {
  const clean = String(nameText || '').trim().slice(0, 12);
  if (!clean || typeof document === 'undefined') return null;

  const tex = getOrCreateCached(_namePillCache, clean, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 64);
      const x = 18;
      const y = 11;
      const w = 220;
      const h = 42;
      const r = 21;
      ctx.fillStyle = '#14181f';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x + 3, y + 3, w, h, r) : ctx.rect(x + 3, y + 3, w, h);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
      ctx.fill();
      ctx.strokeStyle = '#14181f';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#ccf73a';
      ctx.beginPath();
      ctx.arc(x + 24, y + h * 0.5, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#14181f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#14181f';
      ctx.font = '900 22px "DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(clean, x + w * 0.5 + 10, y + h * 0.5 + 1);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  });

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.name = 'CompanionPet_NamePill';
  sprite.scale.set(0.76, 0.19, 1);
  sprite.position.set(0, 0.88, 0);
  sprite.userData.obstacle = false; // collision-allow-passthrough: cosmetic companion
  sprite.userData.walkable = false;
  sprite.userData.skipAnimeOutline = true;
  return sprite;
}

/**
 * 独立潮玩手办级萌宠 3D 实例工厂（本机、远端联机与 3D 展台共用，1,800–2,800 tris，0 动态光）
 */
export function createCompanionPetInstance(petId, opts = {}) {
  const normPet = normalizePetId(petId) || 'pet_orange_cat';
  const normAcc = normalizePetAccessoryId(opts.accessoryId);
  const isRemote = Boolean(opts.isRemote);
  const showShadow = opts.showShadow !== false;
  const showName = opts.showName !== false;

  const root = new THREE.Group();
  root.name = `CompanionPet_${normPet}`;
  root.userData.petId = normPet;
  root.userData.accessoryId = normAcc;
  root.userData.obstacle = false; // collision-allow-passthrough: cosmetic companion
  root.userData.walkable = false;

  const animPivot = new THREE.Group();
  animPivot.name = 'CompanionPet_AnimPivot';
  root.add(animPivot);

  const bodyContainer = new THREE.Group();
  bodyContainer.name = 'CompanionPet_BodyGroup';
  animPivot.add(bodyContainer);

  const headPivot = new THREE.Group();
  headPivot.name = 'CompanionPet_HeadPivot';
  animPivot.add(headPivot);

  const headMeshGroup = new THREE.Group();
  headPivot.add(headMeshGroup);

  const accMeshGroup = new THREE.Group();
  accMeshGroup.name = 'CompanionPet_AccessoryGroup';
  headPivot.add(accMeshGroup);

  const tailPivot = new THREE.Group();
  tailPivot.name = 'CompanionPet_TailPivot';
  animPivot.add(tailPivot);

  const shadow = createBlobShadow(0.58, 0.70, { opacity: 0.34, yOffset: 0.015 });
  shadow.name = 'CompanionPet_BlobShadow';
  shadow.visible = showShadow;
  shadow.userData.obstacle = false; // collision-allow-passthrough: cosmetic companion
  shadow.userData.walkable = false;
  shadow.userData.skipAnimeOutline = true;
  root.add(shadow);

  let currentPetId = '';
  let currentAccId = '';
  let bodyMesh = null;
  let nameSprite = null;

  function setName(nextName) {
    if (nameSprite) {
      if (nameSprite.parent) nameSprite.parent.remove(nameSprite);
      nameSprite.material?.dispose?.();
      nameSprite = null;
    }
    if (!showName) return;
    const label = String(nextName || '').trim();
    if (label) {
      nameSprite = createNamePillSprite(label);
      if (nameSprite) root.add(nameSprite);
    }
  }

  function rebuildParts(pid, aid) {
    const def = getPetDef(pid) || DEFAULT_PET_CATALOG[0];
    const mats = getSharedPetMaterials();
    const proto = getCachedPetPrototype(pid);

    clearGroupChildren(bodyContainer);
    clearGroupChildren(headMeshGroup);
    clearGroupChildren(tailPivot);
    clearGroupChildren(accMeshGroup);

    const bMeshes = attachPartMeshes(bodyContainer, proto.bodyGeos, mats, `Pet_${pid}_Body`, !isRemote);
    bodyMesh = bMeshes[0] || null;
    attachPartMeshes(headMeshGroup, proto.headGeos, mats, `Pet_${pid}_Head`, false);
    attachPartMeshes(tailPivot, proto.tailGeos, mats, `Pet_${pid}_Tail`, false);

    headPivot.position.set(def.headPivot[0], def.headPivot[1], def.headPivot[2]);
    tailPivot.position.set(def.tailPivot[0], def.tailPivot[1], def.tailPivot[2]);

    const accProto = getCachedAccessoryPrototype(pid, aid);
    if (accProto) {
      attachPartMeshes(accMeshGroup, accProto, mats, `Pet_${pid}_Acc_${aid}`, false);
    }
  }

  function setAppearance(nextPetId, nextAccId, nextName) {
    const p = normalizePetId(nextPetId) || currentPetId || 'pet_orange_cat';
    const a = normalizePetAccessoryId(nextAccId);
    if (p !== currentPetId || a !== currentAccId) {
      currentPetId = p;
      currentAccId = a;
      rebuildParts(p, a);
      root.userData.petId = p;
      root.userData.accessoryId = a;
    }
    if (nextName !== undefined) setName(nextName);
  }

  const initDef = getPetDef(normPet) || DEFAULT_PET_CATALOG[0];
  setAppearance(normPet, normAcc, opts.petName || initDef.defaultNick);

  let phase = Math.random() * Math.PI * 2;
  let sitBlend = 0;
  let happyTimer = 0;
  let activeTrick = '';
  let trickTimer = 0;
  let trickDuration = 1.5;

  function triggerHappy() {
    happyTimer = 1.4;
  }

  function triggerTrick(trickId = 'spin') {
    const clean = String(trickId || 'spin').trim().toLowerCase();
    const durations = { sit: 1.9, spin: 1.5, hop: 1.45, zoomies: 2.1 };
    activeTrick = durations[clean] ? clean : 'spin';
    trickDuration = durations[activeTrick];
    trickTimer = trickDuration;
    happyTimer = 0;
    return activeTrick;
  }

  function animate(dt, { speed = 0, sitting = false, seatedInCar = false, distToCam = 6, studioShowcase = false, stairHop = 0 } = {}) {
    const safeDt = Math.min(0.08, Math.max(0.001, Number(dt) || 0.016));
    const isSpritePet = currentPetId === 'pet_luosi_sprite';
    const moveFactor = THREE.MathUtils.clamp(speed / 3.6, 0, 1.35);
    phase += safeDt * (3.2 + moveFactor * 9.8);

    const targetSit = sitting || seatedInCar || (trickTimer > 0 && activeTrick === 'sit') ? 1 : 0;
    sitBlend += (targetSit - sitBlend) * Math.min(1, safeDt * 6.5);

    let xOff = 0;
    let yOff = 0;
    let zOff = 0;
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;
    let sy = 1;
    let sxz = 1;
    let headTiltZ = Math.sin(phase * 0.55) * 0.09;
    let headNodX = Math.cos(phase * 0.85) * 0.05;
    let tailWagY = Math.sin(phase * (1.8 + moveFactor * 1.4)) * (isSpritePet ? 0.07 : 0.34);

    if (trickTimer > 0 && !seatedInCar) {
      trickTimer = Math.max(0, trickTimer - safeDt);
      const t = 1 - trickTimer / Math.max(0.01, trickDuration);
      if (activeTrick === 'sit') {
        // 坐下歪头摇尾卖萌
        const env = Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 4) * Math.PI * 0.5);
        yOff = -0.058 * env + Math.abs(Math.sin(t * Math.PI * 4)) * 0.032 * env;
        rotX = -0.24 * env;
        sy = 1 - 0.06 * env + Math.sin(t * Math.PI * 6) * 0.035;
        sxz = 1 + 0.045 * env;
        headTiltZ = Math.sin(t * Math.PI * 4) * 0.28;
        headNodX = -0.14 * env + Math.sin(t * Math.PI * 8) * 0.06;
        tailWagY = Math.sin(t * Math.PI * 14) * (isSpritePet ? 0.14 : 0.62);
      } else if (activeTrick === 'hop') {
        // 元气三连跳（弹性压缩落地）
        const hopWave = Math.abs(Math.sin(t * Math.PI * 3));
        yOff = Math.pow(hopWave, 0.82) * 0.38;
        rotX = -0.16 * hopWave + 0.08 * (1 - hopWave);
        sy = 1 + (hopWave - 0.42) * 0.24;
        sxz = 1 / Math.sqrt(Math.max(0.78, sy));
        headNodX = -0.20 * hopWave;
        headTiltZ = Math.sin(t * Math.PI * 6) * 0.16;
        tailWagY = Math.sin(t * Math.PI * 12) * 0.54;
      } else if (activeTrick === 'zoomies') {
        // 撒欢冲刺贴地兜圈（局部坐标微环绕，绝不越过室内墙界！）
        const env = Math.sin(t * Math.PI);
        const orbitAng = t * Math.PI * 4;
        const rad = 0.34 * env;
        xOff = Math.sin(orbitAng) * rad;
        zOff = (Math.cos(orbitAng) - 1) * rad * 0.72;
        yOff = Math.abs(Math.sin(t * Math.PI * 10)) * 0.12 * env;
        rotY = orbitAng + Math.PI * 0.5;
        rotZ = -0.28 * env;
        rotX = 0.14 * env;
        sy = 1 + Math.sin(t * Math.PI * 10) * 0.09;
        sxz = 1 / Math.sqrt(Math.max(0.84, sy));
        headTiltZ = 0.22 * env;
        tailWagY = Math.sin(t * Math.PI * 20) * 0.68;
      } else {
        // spin：华尔兹欢快旋跳
        yOff = Math.abs(Math.sin(t * Math.PI * 2)) * 0.32;
        rotY = t * Math.PI * 4;
        sy = 1 + Math.sin(t * Math.PI * 4) * 0.12;
        sxz = 1 / Math.sqrt(Math.max(0.82, sy));
        tailWagY = Math.sin(t * Math.PI * 12) * 0.62;
        headTiltZ = Math.sin(t * Math.PI * 4) * 0.22;
      }
      if (trickTimer <= 0) activeTrick = '';
    } else if (happyTimer > 0) {
      happyTimer = Math.max(0, happyTimer - safeDt);
      const t = 1 - happyTimer / 1.4;
      yOff = Math.abs(Math.sin(t * Math.PI * 2)) * 0.34;
      rotY = t * Math.PI * 2;
      sy = 1 + Math.sin(t * Math.PI * 4) * 0.11;
      sxz = 1 / Math.sqrt(Math.max(0.82, sy));
      tailWagY = Math.sin(t * Math.PI * 10) * 0.58;
      headTiltZ = Math.sin(t * Math.PI * 4) * 0.18;
    } else if (studioShowcase) {
      const bounce = isSpritePet ? Math.abs(Math.sin(phase * 1.05)) * 0.065 : Math.sin(phase * 0.9) * 0.014;
      yOff = bounce;
      sy = 1 + Math.sin(phase * 0.9) * 0.025;
      sxz = 1 - Math.sin(phase * 0.9) * 0.012;
      headTiltZ = Math.sin(phase * 0.45) * 0.12;
      headNodX = Math.sin(phase * 0.7) * 0.06;
      tailWagY = Math.sin(phase * 2.2) * (isSpritePet ? 0.06 : 0.38);
    } else if (moveFactor > 0.08 && !seatedInCar) {
      const bounceAmp = isSpritePet ? 0.145 : 0.07;
      yOff = Math.abs(Math.sin(phase)) * bounceAmp * Math.min(1, moveFactor + 0.25);
      rotZ = Math.sin(phase) * (isSpritePet ? 0.11 : 0.095) * Math.min(1, moveFactor);
      rotX = 0.06 * Math.min(1, moveFactor);
      sy = 1 + Math.sin(phase * 2) * 0.05;
      sxz = 1 - Math.sin(phase * 2) * 0.025;
    } else {
      const breath = Math.sin(phase * 0.75);
      yOff = -0.052 * sitBlend;
      rotX = -0.20 * sitBlend;
      rotZ = breath * 0.025 * (1 - sitBlend * 0.4);
      sy = 1 + breath * 0.024 - sitBlend * 0.055;
      sxz = 1 + sitBlend * 0.035;
    }

    const hopLift = seatedInCar || studioShowcase ? 0 : Math.max(0, Number(stairHop) || 0);
    if (hopLift > 0.002) {
      yOff += hopLift;
      rotX -= Math.min(0.18, hopLift * 1.15);
    }

    animPivot.position.set(xOff, yOff, zOff);
    animPivot.rotation.set(rotX, rotY, rotZ);
    animPivot.scale.set(sxz, sy, sxz);
    headPivot.rotation.set(headNodX, 0, headTiltZ);
    tailPivot.rotation.set(isSpritePet ? Math.sin(phase * 1.4) * 0.05 : 0, tailWagY, isSpritePet ? Math.cos(phase * 1.2) * 0.05 : tailWagY * 0.35);

    shadow.visible = showShadow && !seatedInCar && !studioShowcase;
    if (nameSprite) {
      nameSprite.visible = showName && !seatedInCar && !studioShowcase && distToCam < 18;
      nameSprite.position.y = 0.86 + yOff * 0.5;
    }
  }

  function dispose() {
    if (nameSprite) {
      nameSprite.material?.dispose?.();
      nameSprite = null;
    }
    safeDisposeInstance(root, { removeFromParent: true });
  }

  return {
    group: root,
    get bodyMesh() {
      return bodyMesh;
    },
    headPivot,
    tailPivot,
    shadow,
    setAppearance,
    setName,
    triggerHappy,
    triggerTrick,
    animate,
    dispose,
  };
}

/**
 * 3D 实时互动展台（LiveStudioViewport）专用萌宠手办模型工厂
 */
export function createPetPreviewModel(petId = 'pet_orange_cat', { accessoryId = 'none' } = {}) {
  const inst = createCompanionPetInstance(petId, {
    accessoryId,
    isRemote: true,
    showShadow: false,
    showName: false,
  });
  return {
    group: inst.group,
    setAppearance: (pid, aid) => inst.setAppearance(pid, aid),
    triggerHappy: () => inst.triggerHappy(),
    update: (dt) => inst.animate(dt, { studioShowcase: true }),
    dispose: () => inst.dispose(),
  };
}

function createHeartBurstFX(parent) {
  const COUNT = 8;
  const geo = markShared(new THREE.OctahedronGeometry(0.042, 0));
  const mat = markShared(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.name = 'CompanionPet_HappyBurst';
  mesh.visible = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.obstacle = false; // collision-allow-passthrough: cosmetic companion
  mesh.userData.walkable = false;
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.skipPlanarReflection = true;

  const palette = [0xff6fa8, 0xccf73a, 0xffd166, 0x38bdf8];
  const col = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    col.setHex(palette[i % palette.length]);
    mesh.setColorAt(i, col);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);

  const dummy = new THREE.Object3D();
  let timer = 0;
  const origin = new THREE.Vector3();

  function trigger(worldPos) {
    origin.copy(worldPos);
    timer = 1.15;
    mesh.visible = true;
  }

  function update(dt) {
    if (timer <= 0) return;
    timer = Math.max(0, timer - dt);
    if (timer <= 0) {
      mesh.visible = false;
      return;
    }
    const p = 1 - timer / 1.15;
    for (let i = 0; i < COUNT; i++) {
      const ang = (i / COUNT) * Math.PI * 2 + p * 2.2;
      const rad = 0.14 + p * 0.58;
      const y = 0.35 + p * 0.72 + Math.sin(p * Math.PI + i) * 0.12;
      const sc = Math.max(0.01, (1 - p) * (0.75 + (i % 3) * 0.2));
      dummy.position.set(origin.x + Math.cos(ang) * rad, origin.y + y, origin.z + Math.sin(ang) * rad);
      dummy.rotation.set(p * 4 + i, p * 5, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    if (mesh.parent) mesh.parent.remove(mesh);
    mesh.dispose();
  }

  return { trigger, update, dispose };
}

/**
 * 萌宠寻宝/嗅探指向金色波纹光环 VFX（0 动态光源，skipAnimeOutline & skipPlanarReflection）
 */
function createSniffPingFX(parent) {
  const grp = new THREE.Group();
  grp.name = 'CompanionPet_SniffPingFX';
  grp.visible = false;
  grp.userData.obstacle = false; // collision-allow-passthrough: pet sniff ping vfx
  grp.userData.walkable = false;

  const ringGeo = markShared((() => {
    const g = new THREE.RingGeometry(0.28, 0.42, 24);
    g.rotateX(-Math.PI * 0.5);
    return g;
  })());
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd54f,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.name = 'CompanionPet_SniffRing';
  ringMesh.position.y = 0.05;
  ringMesh.userData.obstacle = false; // collision-allow-passthrough: pet sniff ping vfx
  ringMesh.userData.walkable = false;
  ringMesh.userData.skipAnimeOutline = true;
  ringMesh.userData.skipPlanarReflection = true;
  grp.add(ringMesh);

  // 指向目标方向的金色小箭头（沿 +Z 指向目标）
  const arrowGeo = markShared((() => {
    const g = new THREE.ConeGeometry(0.11, 0.24, 3);
    g.rotateX(Math.PI * 0.5);
    g.scale(1, 0.16, 1);
    return g;
  })());
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xccf73a,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
  arrowMesh.name = 'CompanionPet_SniffPointer';
  arrowMesh.position.set(0, 0.07, 0.58);
  arrowMesh.userData.obstacle = false; // collision-allow-passthrough: pet sniff ping vfx
  arrowMesh.userData.walkable = false;
  arrowMesh.userData.skipAnimeOutline = true;
  arrowMesh.userData.skipPlanarReflection = true;
  grp.add(arrowMesh);

  const SPARK_COUNT = 4;
  const sparkGeo = markShared(new THREE.OctahedronGeometry(0.036, 0));
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
  sparkMesh.name = 'CompanionPet_SniffSparks';
  sparkMesh.castShadow = false;
  sparkMesh.receiveShadow = false;
  sparkMesh.userData.obstacle = false; // collision-allow-passthrough: pet sniff ping vfx
  sparkMesh.userData.walkable = false;
  sparkMesh.userData.skipAnimeOutline = true;
  sparkMesh.userData.skipPlanarReflection = true;
  grp.add(sparkMesh);

  parent.add(grp);

  const dummy = new THREE.Object3D();
  let timer = 0;
  const DURATION = 2.6;

  function trigger(worldPos, targetYaw = 0) {
    grp.position.set(worldPos.x, worldPos.y, worldPos.z);
    grp.rotation.set(0, targetYaw, 0);
    timer = DURATION;
    grp.visible = true;
  }

  function update(dt) {
    if (timer <= 0) return;
    timer = Math.max(0, timer - dt);
    if (timer <= 0) {
      grp.visible = false;
      return;
    }
    const p = 1 - timer / DURATION;
    const pulse = (p * 2.2) % 1;
    const fade = Math.min(1, (1 - p) * 3.0);
    const sc = 0.72 + pulse * 1.45;
    ringMesh.scale.set(sc, 1, sc);
    ringMat.opacity = (1 - pulse) * 0.74 * fade;
    arrowMesh.position.z = 0.54 + Math.sin(p * Math.PI * 8) * 0.11;
    arrowMat.opacity = 0.85 * fade;

    for (let i = 0; i < SPARK_COUNT; i++) {
      const ang = (i / SPARK_COUNT) * Math.PI * 2 + p * 5.2;
      const rad = 0.34 + pulse * 0.36;
      const sy = 0.24 + ((p * 1.6 + i * 0.25) % 1) * 0.52;
      const ssc = Math.max(0.05, fade * (0.65 + (i % 2) * 0.35));
      dummy.position.set(Math.cos(ang) * rad, sy, Math.sin(ang) * rad);
      dummy.rotation.set(p * 5 + i, p * 6, 0);
      dummy.scale.setScalar(ssc);
      dummy.updateMatrix();
      sparkMesh.setMatrixAt(i, dummy.matrix);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    ringMat.dispose();
    arrowMat.dispose();
    sparkMat.dispose();
    sparkMesh.dispose();
    if (grp.parent) grp.parent.remove(grp);
  }

  return { trigger, update, dispose, group: grp };
}

const PET_BOND_LOCAL_KEY = 'lz_pet_bond_v1';
const PET_BOND_TIERS = Object.freeze([
  Object.freeze({ level: 1, minAffection: 0, tierName: '初遇伙伴', luckBonusPct: 8, discoveryRadiusBonus: 4 }),
  Object.freeze({ level: 2, minAffection: 30, tierName: '默契拍档', luckBonusPct: 10, discoveryRadiusBonus: 5.5 }),
  Object.freeze({ level: 3, minAffection: 80, tierName: '贴心萌友', luckBonusPct: 12, discoveryRadiusBonus: 7 }),
  Object.freeze({ level: 4, minAffection: 160, tierName: '灵魂伴侣', luckBonusPct: 14, discoveryRadiusBonus: 8.5 }),
  Object.freeze({ level: 5, minAffection: 280, tierName: '龙城守护神宠', luckBonusPct: 15, discoveryRadiusBonus: 10 }),
]);

const PET_TRICK_CYCLE = Object.freeze([
  Object.freeze({ id: 'spin', label: '原地华尔兹转圈' }),
  Object.freeze({ id: 'hop', label: '元气三连跳' }),
  Object.freeze({ id: 'sit', label: '乖巧坐下歪头' }),
  Object.freeze({ id: 'zoomies', label: '开心撒欢兜圈' }),
]);

function resolveLocalBondTier(affection = 0) {
  const val = Math.max(0, Number(affection) || 0);
  let tier = PET_BOND_TIERS[0];
  let nextMin = PET_BOND_TIERS[1].minAffection;
  for (let i = 0; i < PET_BOND_TIERS.length; i++) {
    if (val >= PET_BOND_TIERS[i].minAffection) {
      tier = PET_BOND_TIERS[i];
      nextMin = PET_BOND_TIERS[i + 1] ? PET_BOND_TIERS[i + 1].minAffection : tier.minAffection;
    }
  }
  return { ...tier, nextLevelAffection: nextMin };
}

function readLocalBondMap() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PET_BOND_LOCAL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeLocalBondMap(map) {
  try {
    globalThis.localStorage?.setItem(PET_BOND_LOCAL_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function compassLabelForVector(dx, dz) {
  // 游戏坐标系：-Z 为北，+Z 为南，+X 为东，-X 为西
  const ang = Math.atan2(dx, -dz); // 0 = 正北, +PI/2 = 正东, -PI/2 = 正西
  const dirs = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return dirs[idx];
}

function playSoftPetChirp(soundKind) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = playSoftPetChirp._ctx || (playSoftPetChirp._ctx = new AudioCtx());
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = soundKind === 'woof' ? 'triangle' : 'sine';
    if (soundKind === 'meow') {
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(510, now + 0.32);
    } else if (soundKind === 'woof') {
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    } else {
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(1120, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.22);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    /* ignore audio errors in headless mode */
  }
}

function readPetsStateFromStore(progressStore) {
  if (!progressStore) {
    return { owned: [], activePetId: '', accessoryId: 'none', names: {}, stowed: false };
  }
  const prof = typeof progressStore.getProfile === 'function' ? progressStore.getProfile() : null;
  const raw =
    (typeof progressStore.getPetsState === 'function' ? progressStore.getPetsState() : null) ||
    prof?.pets ||
    {};
  const owned = Array.isArray(raw.owned) ? raw.owned.map(normalizePetId).filter(Boolean) : [];
  const activePetId = normalizePetId(raw.activePetId || raw.active || raw.activeId || raw.equipped || '');
  const accessoryId = normalizePetAccessoryId(
    raw.accessory || raw.accessoryId || raw.equippedAccessory || (raw.accessoriesByPet && activePetId ? raw.accessoriesByPet[activePetId] : '')
  );
  const rawNames = raw.customNames || raw.names;
  const names = rawNames && typeof rawNames === 'object' ? { ...rawNames } : {};
  const stowed = Boolean(raw.stowed);
  return { owned, activePetId, accessoryId, names, stowed };
}

/**
 * 创建本机随身 3D 萌宠控制器
 */
export function createCompanionPetSystem({
  scene = null,
  engine = null,
  progressStore = null,
  collision = null,
  obstacleGrid = null,
  mapCtx = null,
  sound = null,
  onToast = null,
} = {}) {
  const hostScene = scene || engine?.scene || null;
  const rootGroup = new THREE.Group();
  rootGroup.name = 'CompanionPetSystemRoot';
  rootGroup.userData.isDynamicOutlineRoot = true;
  rootGroup.userData.obstacle = false; // collision-allow-passthrough: cosmetic companion
  rootGroup.userData.walkable = false;
  if (hostScene) hostScene.add(rootGroup);

  const burstFX = createHeartBurstFX(rootGroup);
  const sniffPingFX = createSniffPingFX(rootGroup);

  let petInstance = null;
  let activePetId = '';
  let activeAccessoryId = 'none';
  let activePetName = '';
  let stowedByUser = false;
  let attachedToVehicle = null;
  let lastPetInteractAt = 0;
  let lastFeedAt = 0;
  let lastTrickAt = 0;
  let trickCursor = 0;
  const FEED_COOLDOWN_MS = 45_000;
  const TRICK_COOLDOWN_MS = 2_400;

  let sniffTargetsProvider = null;
  let sniffScanAccum = 0;
  let sniffToastCooldown = 0;
  let sniffFocusTimer = 0;
  let sniffLookYaw = 0;
  let lastSniffTargetKey = '';
  let lastSniffResult = null;
  let walkBondAccum = 0;
  const localBondCache = readLocalBondMap();

  const PET_COLLISION_RADIUS = 0.24;
  const PET_OBS_RADIUS = 0.22;
  const PET_STEP_UP = 0.85;
  const PET_WALK_OPTS = Object.freeze({ stepUp: 0.95 });
  const PET_MOVE_OPTS = Object.freeze({ bodyH: 0.72, ignoreDynamicTag: 'npc' });
  const PET_SPOT_OFFSETS = Object.freeze([
    [1.05, 0.92],
    [-1.05, 0.92],
    [0, 1.05],
    [1.05, 0],
    [-1.05, 0],
    [0.92, -0.75],
    [-0.92, -0.75],
    [0, 0.55],
  ]);

  const petPos = new THREE.Vector3();
  const petVel = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const tmpPlayerPos = new THREE.Vector3();
  let petYaw = 0;
  let initializedPos = false;
  let playerIdleSec = 0;
  let lastPlayerX = 0;
  let lastPlayerZ = 0;
  let petStuckSec = 0;
  let stairHopTimer = 0;
  let stairHopPeak = 0;
  let disposed = false;

  function sampleGroundY(x, z, fallbackY, allowOnWatercraft = false) {
    if (collision && typeof collision.sampleWalkableY === 'function') {
      try {
        const res = collision.sampleWalkableY(x, z, fallbackY + 0.45, PET_WALK_OPTS);
        if (
          res &&
          Number.isFinite(res.y) &&
          (!res.inWaterBlocked || allowOnWatercraft) &&
          Math.abs(res.y - fallbackY) < 4.5
        ) {
          return res.y;
        }
        if (res && res.inWaterBlocked && !allowOnWatercraft) {
          return fallbackY;
        }
      } catch {
        /* ignore */
      }
    }
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h) && Math.abs(h - fallbackY) < 4.5) return h;
    }
    return fallbackY;
  }

  function isPetMeshBlocked(x, z, groundY) {
    if (!obstacleGrid || typeof obstacleGrid.blockedAt !== 'function') return false;
    return Boolean(obstacleGrid.blockedAt(x, z, PET_OBS_RADIUS, groundY + 0.24, groundY + 0.85));
  }

  function findSafePetSpotNearPlayer(outVec, px, py, pz, rightX, rightZ, backX, backZ, allowOnWatercraft) {
    const canResolve = Boolean(collision && typeof collision.resolveMove === 'function');
    for (let i = 0; i < PET_SPOT_OFFSETS.length; i++) {
      const side = PET_SPOT_OFFSETS[i][0];
      const back = PET_SPOT_OFFSETS[i][1];
      const cx = px + rightX * side + backX * back;
      const cz = pz + rightZ * side + backZ * back;
      let rx = cx;
      let rz = cz;
      if (canResolve) {
        const res = collision.resolveMove(px, py, pz, cx, cz, PET_COLLISION_RADIUS, PET_STEP_UP, PET_MOVE_OPTS);
        if (!res) continue;
        if (res.inWaterBlocked && !allowOnWatercraft) continue;
        rx = Number.isFinite(res.x) ? res.x : px;
        rz = Number.isFinite(res.z) ? res.z : pz;
        if (Math.hypot(rx - cx, rz - cz) > 0.45) continue;
      }
      const gy = sampleGroundY(rx, rz, py, allowOnWatercraft);
      if (Math.abs(gy - py) > 2.2) continue;
      if (isPetMeshBlocked(rx, rz, gy)) continue;
      outVec.set(rx, gy, rz);
      return true;
    }
    const fallbackGy = sampleGroundY(px, pz, py, allowOnWatercraft);
    outVec.set(px, fallbackGy, pz);
    return false;
  }

  function detachFromVehicle() {
    if (!petInstance) return;
    if (attachedToVehicle && petInstance.group.parent !== rootGroup) {
      rootGroup.add(petInstance.group);
      petInstance.group.scale.setScalar(1);
    }
    attachedToVehicle = null;
  }

  function ensurePetInstance() {
    if (!activePetId || stowedByUser) {
      if (petInstance) {
        detachFromVehicle();
        petInstance.group.visible = false;
      }
      return null;
    }
    const def = getPetDef(activePetId) || DEFAULT_PET_CATALOG[0];
    const displayName = activePetName || def.defaultNick;
    if (!petInstance) {
      petInstance = createCompanionPetInstance(activePetId, {
        accessoryId: activeAccessoryId,
        petName: displayName,
        isRemote: false,
      });
      rootGroup.add(petInstance.group);
      initializedPos = false;
    } else {
      petInstance.setAppearance(activePetId, activeAccessoryId, displayName);
    }
    petInstance.group.visible = true;
    return petInstance;
  }

  function setPetConfig({ petId = '', accessoryId = 'none', petName = '', stowed = false } = {}) {
    activePetId = normalizePetId(petId);
    activeAccessoryId = normalizePetAccessoryId(accessoryId);
    const def = getPetDef(activePetId);
    activePetName = String(petName || '').trim().slice(0, 12) || (def ? def.defaultNick : '');
    stowedByUser = Boolean(stowed);
    ensurePetInstance();
    return getState();
  }

  function syncFromStore() {
    const st = readPetsStateFromStore(progressStore);
    const def = getPetDef(st.activePetId);
    const customName = st.activePetId ? (st.names[st.activePetId] || '') : '';
    return setPetConfig({
      petId: st.activePetId,
      accessoryId: st.accessoryId,
      petName: customName || def?.defaultNick || '',
      stowed: st.stowed,
    });
  }

  function getPetBondState(petId = activePetId) {
    const pid = normalizePetId(petId) || activePetId;
    if (!pid) {
      return {
        petId: '',
        level: 0,
        tierName: '',
        affection: 0,
        nextLevelAffection: 30,
        mood: 0,
        luckBonusPct: 0,
        luckMult: 1,
        discoveryRadiusBonus: 0,
      };
    }

    const storeBond = typeof progressStore?.getPetBond === 'function' ? progressStore.getPetBond(pid) : null;
    const storeBonus = typeof progressStore?.getActivePetBonus === 'function' && pid === activePetId
      ? progressStore.getActivePetBonus()
      : null;

    if (storeBond && typeof storeBond === 'object') {
      const affection = Math.max(0, Number(storeBond.affection ?? storeBond.points ?? 0) || 0);
      const tier = resolveLocalBondTier(affection);
      const level = Number(storeBond.level ?? storeBonus?.level ?? tier.level) || tier.level;
      const mood = THREE.MathUtils.clamp(Number(storeBond.mood ?? storeBonus?.mood ?? 78) || 78, 0, 100);
      const luckBonusPct = Number(storeBonus?.luckBonusPct ?? storeBond.luckBonusPct ?? tier.luckBonusPct) || tier.luckBonusPct;
      const luckMult = Number(storeBonus?.luckMult ?? (1 + luckBonusPct / 100)) || 1 + luckBonusPct / 100;
      const discoveryRadiusBonus = Number(storeBonus?.discoveryRadiusBonus ?? tier.discoveryRadiusBonus) || tier.discoveryRadiusBonus;
      const tierName = String(storeBonus?.tierName || storeBond.tierName || tier.tierName);
      return {
        petId: pid,
        level,
        tierName,
        affection,
        nextLevelAffection: tier.nextLevelAffection,
        mood,
        luckBonusPct,
        luckMult,
        discoveryRadiusBonus,
      };
    }

    const rec = localBondCache[pid] || { affection: 0, mood: 78 };
    const affection = Math.max(0, Number(rec.affection) || 0);
    const mood = THREE.MathUtils.clamp(Number(rec.mood ?? 78) || 78, 0, 100);
    const tier = resolveLocalBondTier(affection);
    return {
      petId: pid,
      level: tier.level,
      tierName: tier.tierName,
      affection,
      nextLevelAffection: tier.nextLevelAffection,
      mood,
      luckBonusPct: tier.luckBonusPct,
      luckMult: 1 + tier.luckBonusPct / 100,
      discoveryRadiusBonus: tier.discoveryRadiusBonus,
    };
  }

  function applyBondProgress(action = 'pet', affectionDelta = 5, moodDelta = 6) {
    if (!activePetId) return getPetBondState('');
    if (typeof progressStore?.interactPetBond === 'function') {
      progressStore.interactPetBond(activePetId, action);
      return getPetBondState(activePetId);
    }
    if (typeof progressStore?.updatePetBond === 'function') {
      progressStore.updatePetBond(activePetId, { affectionDelta, moodDelta, action });
      return getPetBondState(activePetId);
    }
    const prev = localBondCache[activePetId] || { affection: 0, mood: 78 };
    localBondCache[activePetId] = {
      affection: Math.max(0, (Number(prev.affection) || 0) + affectionDelta),
      mood: THREE.MathUtils.clamp((Number(prev.mood ?? 78) || 78) + moodDelta, 0, 100),
      updatedAt: Date.now(),
    };
    writeLocalBondMap(localBondCache);
    return getPetBondState(activePetId);
  }

  function getActiveSynergyBonus() {
    if (!activePetId || stowedByUser) {
      return {
        active: false,
        petId: '',
        level: 0,
        tierName: '',
        affection: 0,
        mood: 0,
        luckBonusPct: 0,
        luckMult: 1,
        discoveryRadiusBonus: 0,
        label: '',
      };
    }
    const bond = getPetBondState(activePetId);
    const def = getPetDef(activePetId);
    const labelName = activePetName || def?.defaultNick || '萌宠';
    return {
      active: true,
      ...bond,
      label: `${labelName} Lv.${bond.level} · 幸运+${bond.luckBonusPct}% 嗅探+${bond.discoveryRadiusBonus}m`,
    };
  }

  function setSniffTargetsProvider(fn) {
    sniffTargetsProvider = typeof fn === 'function' ? fn : null;
  }

  function runSniffScan({ forceToast = false } = {}) {
    if (!activePetId || stowedByUser || !petInstance || !petInstance.group.visible || attachedToVehicle) {
      return null;
    }
    if (typeof sniffTargetsProvider !== 'function') return null;

    let targets = null;
    try {
      targets = sniffTargetsProvider();
    } catch {
      return null;
    }
    if (!Array.isArray(targets) || targets.length === 0) return null;

    const bond = getPetBondState(activePetId);
    const maxRange = 36 + Math.max(0, (bond.discoveryRadiusBonus || 4) - 4);
    const maxRangeSq = maxRange * maxRange;

    let bestTarget = null;
    let bestDistSq = maxRangeSq;
    let bestDx = 0;
    let bestDz = 0;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!t || typeof t !== 'object') continue;
      const tx = Number(t.x ?? t.pos?.[0] ?? t.position?.x);
      const tz = Number(t.z ?? t.pos?.[2] ?? t.position?.z);
      if (!Number.isFinite(tx) || !Number.isFinite(tz)) continue;
      const dx = tx - petPos.x;
      const dz = tz - petPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestTarget = t;
        bestDx = dx;
        bestDz = dz;
      }
    }

    if (!bestTarget) return null;

    const dist = Math.max(1, Math.round(Math.sqrt(bestDistSq)));
    const yaw = Math.atan2(bestDx, bestDz);
    const dirLabel = compassLabelForVector(bestDx, bestDz);
    const kind = String(bestTarget.kind || 'surprise').toLowerCase();
    const kindFallback = kind === 'redpacket' ? '街头红包雨' : kind === 'fishing' || kind === 'fish' ? '稀珍鱼群点' : '附近惊喜点';
    const targetLabel = String(bestTarget.label || kindFallback).trim().slice(0, 22);
    const targetKey = `${kind}:${Math.round((bestTarget.x ?? bestTarget.pos?.[0] ?? 0) / 4)}:${Math.round((bestTarget.z ?? bestTarget.pos?.[2] ?? 0) / 4)}`;

    const isNewTarget = targetKey !== lastSniffTargetKey;
    const result = {
      kind,
      label: targetLabel,
      distance: dist,
      direction: dirLabel,
      yaw,
      x: Number(bestTarget.x ?? bestTarget.pos?.[0] ?? bestTarget.position?.x),
      z: Number(bestTarget.z ?? bestTarget.pos?.[2] ?? bestTarget.position?.z),
    };
    lastSniffResult = result;

    if (forceToast || sniffToastCooldown <= 0 || (isNewTarget && sniffToastCooldown < 12)) {
      lastSniffTargetKey = targetKey;
      sniffToastCooldown = 20;
      sniffFocusTimer = 3.2;
      sniffLookYaw = yaw;
      petInstance.triggerTrick('hop');
      sniffPingFX.trigger(petPos, yaw);
      const def = getPetDef(activePetId) || DEFAULT_PET_CATALOG[0];
      playSoftPetChirp(def.soundKind);
      const petLabel = activePetName || def.defaultNick;
      onToast?.(`「${petLabel}」竖起耳朵嗅到${dirLabel}方向 ${dist}m 处有【${targetLabel}】，金色光环已指路！`, 3000);
    }

    return result;
  }

  function feedPet() {
    if (!activePetId || stowedByUser || !petInstance || !petInstance.group.visible || attachedToVehicle) {
      return { ok: false, error: '当前萌宠未在身边', cooldownRemainingSec: 0 };
    }
    const now = Date.now();
    if (now - lastFeedAt < FEED_COOLDOWN_MS) {
      const rem = Math.max(1, Math.ceil((FEED_COOLDOWN_MS - (now - lastFeedAt)) / 1000));
      const label = activePetName || getPetDef(activePetId)?.defaultNick || '萌宠';
      onToast?.(`「${label}」刚刚吃饱啦，${rem} 秒后再投喂零食吧！`, 2000);
      return { ok: false, cooldownRemainingSec: rem, bond: getPetBondState(activePetId) };
    }
    lastFeedAt = now;
    const prevLevel = getPetBondState(activePetId).level;
    const bond = applyBondProgress('feed', 12, 20);
    petInstance.triggerTrick('hop');
    burstFX.trigger(petPos);
    const def = getPetDef(activePetId) || DEFAULT_PET_CATALOG[0];
    if (sound?.playUiClick) sound.playUiClick();
    playSoftPetChirp(def.soundKind);
    const label = activePetName || def.defaultNick;
    const leveledMsg = bond.level > prevLevel ? ` · 羁绊升至 Lv.${bond.level}「${bond.tierName}」！` : '';
    const msg = `投喂「${label}」一份香喷喷萌宠加餐！好感 +12，当前 Lv.${bond.level}（幸运 +${bond.luckBonusPct}%）${leveledMsg}`;
    onToast?.(msg, 2800);
    return {
      ok: true,
      cooldownRemainingSec: Math.round(FEED_COOLDOWN_MS / 1000),
      bond,
      synergy: getActiveSynergyBonus(),
      message: msg,
    };
  }

  function playTrick(trickId = '') {
    if (!activePetId || stowedByUser || !petInstance || !petInstance.group.visible || attachedToVehicle) {
      return { ok: false, error: '当前萌宠未在身边' };
    }
    const now = Date.now();
    if (now - lastTrickAt < TRICK_COOLDOWN_MS) {
      return { ok: false, cooldownRemainingSec: Math.max(1, Math.ceil((TRICK_COOLDOWN_MS - (now - lastTrickAt)) / 1000)) };
    }
    lastTrickAt = now;

    const clean = String(trickId || '').trim().toLowerCase();
    const spec = PET_TRICK_CYCLE.find((t) => t.id === clean) || PET_TRICK_CYCLE[trickCursor++ % PET_TRICK_CYCLE.length];
    const prevLevel = getPetBondState(activePetId).level;
    const bond = applyBondProgress('trick', 6, 8);
    petInstance.triggerTrick(spec.id);
    burstFX.trigger(petPos);
    const def = getPetDef(activePetId) || DEFAULT_PET_CATALOG[0];
    if (sound?.playUiClick) sound.playUiClick();
    playSoftPetChirp(def.soundKind);
    const label = activePetName || def.defaultNick;
    const leveledMsg = bond.level > prevLevel ? ` · 羁绊进阶 Lv.${bond.level}「${bond.tierName}」！` : '';
    const msg = `「${label}」开心地表演了【${spec.label}】！羁绊 Lv.${bond.level} · 幸运 +${bond.luckBonusPct}%${leveledMsg}`;
    onToast?.(msg, 2600);
    return {
      ok: true,
      trickId: spec.id,
      trickLabel: spec.label,
      bond,
      synergy: getActiveSynergyBonus(),
      message: msg,
    };
  }

  function getState() {
    const def = getPetDef(activePetId);
    const bond = getPetBondState(activePetId);
    return {
      activePetId,
      petName: activePetName || def?.defaultNick || '',
      accessoryId: activeAccessoryId,
      stowed: stowedByUser,
      visible: Boolean(petInstance?.group?.visible),
      position: { x: petPos.x, y: petPos.y, z: petPos.z },
      bond,
      synergy: getActiveSynergyBonus(),
    };
  }

  function getSyncPayload() {
    if (!activePetId || stowedByUser) return null;
    return {
      id: activePetId,
      acc: activeAccessoryId === 'none' ? '' : activeAccessoryId,
      name: activePetName,
    };
  }

  function interactPet() {
    if (!petInstance || !petInstance.group.visible || attachedToVehicle) return false;
    const now = Date.now();
    if (now - lastPetInteractAt < 1400) return false;
    lastPetInteractAt = now;
    const spec = PET_TRICK_CYCLE[trickCursor++ % PET_TRICK_CYCLE.length];
    const petIdSnapshot = activePetId;
    const nameSnapshot = activePetName;
    const prevLevel = getPetBondState(petIdSnapshot).level;
    const bond = applyBondProgress('pet', 5, 7);
    petInstance.triggerTrick(spec.id);
    burstFX.trigger(petPos);
    const def = getPetDef(petIdSnapshot) || DEFAULT_PET_CATALOG[0];
    if (sound?.playUiClick) sound.playUiClick();
    playSoftPetChirp(def.soundKind);
    const label = nameSnapshot || def.defaultNick;
    const levelTag = bond.level > prevLevel
      ? `（羁绊升级 Lv.${bond.level} ${bond.tierName}！）`
      : `（Lv.${bond.level} · 幸运+${bond.luckBonusPct}%）`;
    const lines = [
      `「${label}」开心地表演了${spec.label}并蹭了蹭你！${levelTag}`,
      `「${label}」晃着尾巴回应你的抚摸，活力满满！${levelTag}`,
      `「${label}」向你撒娇卖萌，羁绊值悄然升温！${levelTag}`,
    ];
    onToast?.(lines[Math.floor(Math.random() * lines.length)], 2600);
    return true;
  }

  function getNearbyPrompt(playerPos, opts = null) {
    if (!petInstance || !petInstance.group.visible || attachedToVehicle || stowedByUser || !activePetId) return null;
    if (opts && (opts.isDriving || opts.isRiding || opts.inMiniGame || opts.modalOpen)) return null;
    const px = Number(playerPos?.x ?? playerPos?.[0]);
    const py = Number(playerPos?.y ?? playerPos?.[1]);
    const pz = Number(playerPos?.z ?? playerPos?.[2]);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    if (Number.isFinite(py) && Math.abs(py - petPos.y) > 2.2) return null;
    const dist = Math.hypot(px - petPos.x, pz - petPos.z);
    if (dist > 2.25) return null;
    const label = activePetName || getPetDef(activePetId)?.defaultNick || '萌宠';
    const bond = getPetBondState(activePetId);
    return {
      id: 'companion-pet-pat',
      key: 'J',
      label: `抚摸「${label}」· Lv.${bond.level}`,
      distance: dist,
      onTrigger: () => interactPet(),
    };
  }

  function clampPointToIndoorBounds(vec, bounds, refY) {
    if (!bounds || typeof bounds !== 'object') return;
    const pad = 0.34;
    if (Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX) && bounds.maxX - bounds.minX > pad * 2) {
      vec.x = THREE.MathUtils.clamp(vec.x, bounds.minX + pad, bounds.maxX - pad);
    }
    if (Number.isFinite(bounds.minZ) && Number.isFinite(bounds.maxZ) && bounds.maxZ - bounds.minZ > pad * 2) {
      vec.z = THREE.MathUtils.clamp(vec.z, bounds.minZ + pad, bounds.maxZ - pad);
    }
    if (Array.isArray(bounds.obstacles)) {
      const r = 0.24;
      for (let i = 0; i < bounds.obstacles.length; i++) {
        const ob = bounds.obstacles[i];
        if (!ob) continue;
        if (Number.isFinite(ob.yMin) && Number.isFinite(ob.yMax) && Number.isFinite(refY)) {
          if (refY + 0.55 < ob.yMin || refY > ob.yMax) continue;
        }
        if (vec.x > ob.minX - r && vec.x < ob.maxX + r && vec.z > ob.minZ - r && vec.z < ob.maxZ + r) {
          const dxMin = Math.abs(vec.x - (ob.minX - r));
          const dxMax = Math.abs((ob.maxX + r) - vec.x);
          const dzMin = Math.abs(vec.z - (ob.minZ - r));
          const dzMax = Math.abs((ob.maxZ + r) - vec.z);
          const m = Math.min(dxMin, dxMax, dzMin, dzMax);
          if (m === dxMin) vec.x = ob.minX - r;
          else if (m === dxMax) vec.x = ob.maxX + r;
          else if (m === dzMin) vec.z = ob.minZ - r;
          else vec.z = ob.maxZ + r;
        }
      }
    }
  }

  function update(dt, playerState = {}) {
    if (disposed) return;
    const safeDt = Math.min(0.08, Math.max(0.001, Number(dt) || 0.016));
    burstFX.update(safeDt);
    sniffPingFX.update(safeDt);
    if (sniffToastCooldown > 0) sniffToastCooldown = Math.max(0, sniffToastCooldown - safeDt);
    if (sniffFocusTimer > 0) sniffFocusTimer = Math.max(0, sniffFocusTimer - safeDt);

    if (!activePetId || stowedByUser || playerState.hidden) {
      if (petInstance) {
        detachFromVehicle();
        petInstance.group.visible = false;
      }
      return;
    }

    const inst = ensurePetInstance();
    if (!inst) return;

    const pRaw = playerState.position || playerState.pos;
    if (!pRaw) return;
    tmpPlayerPos.set(
      Number(pRaw.x ?? pRaw[0]) || 0,
      Number(pRaw.y ?? pRaw[1]) || 0,
      Number(pRaw.z ?? pRaw[2]) || 0
    );
    const pYaw = Number.isFinite(playerState.yaw) ? playerState.yaw : 0;
    const isDriving = Boolean(playerState.isDriving);
    const allowOnWatercraft = Boolean(playerState.isWalkableWatercraft || playerState.allowPetOnWatercraft);
    const isCompactWatercraft = Boolean(playerState.isWatercraft && !allowOnWatercraft);
    const isRidingTwoWheeler = Boolean(playerState.isRiding || playerState.isBike || isCompactWatercraft);
    const vehicleGroup = playerState.vehicleGroup || null;
    const camPos = engine?.camera?.position || null;

    if (isDriving && vehicleGroup && !isRidingTwoWheeler && !allowOnWatercraft && playerState.hasPassengerSeat !== false) {
      if (attachedToVehicle !== vehicleGroup) {
        attachedToVehicle = vehicleGroup;
        vehicleGroup.add(inst.group);
      }
      const seat = playerState.passengerSeatOffset || { x: -0.42, y: 0.56, z: 0.12 };
      inst.group.visible = true;
      inst.group.position.set(seat.x, seat.y, seat.z);
      inst.group.rotation.set(0, 0, 0);
      inst.group.scale.setScalar(0.76);
      inst.group.getWorldPosition(petPos);
      inst.animate(safeDt, { speed: 0, sitting: true, seatedInCar: true, distToCam: 4 });
      return;
    }

    if ((isDriving && !allowOnWatercraft) || isRidingTwoWheeler) {
      detachFromVehicle();
      inst.group.visible = false;
      initializedPos = false;
      return;
    }

    detachFromVehicle();
    inst.group.visible = true;

    const isIndoors = Boolean(playerState.isIndoors);
    const indoorBounds = playerState.indoorBounds || playerState.bounds || null;
    const tightFollow = isIndoors || allowOnWatercraft;
    const rightX = Math.cos(pYaw);
    const rightZ = -Math.sin(pYaw);
    const backX = -Math.sin(pYaw);
    const backZ = -Math.cos(pYaw);
    const sideDist = tightFollow ? 0.72 : 1.05;
    const backDist = tightFollow ? 0.64 : 0.92;
    desiredPos.set(
      tmpPlayerPos.x + rightX * sideDist + backX * backDist,
      tmpPlayerPos.y,
      tmpPlayerPos.z + rightZ * sideDist + backZ * backDist
    );
    if (isIndoors && indoorBounds) {
      clampPointToIndoorBounds(desiredPos, indoorBounds, tmpPlayerPos.y);
      desiredPos.y = tmpPlayerPos.y;
    } else if (tightFollow) {
      desiredPos.y = tmpPlayerPos.y;
    } else {
      const primaryGroundY = sampleGroundY(desiredPos.x, desiredPos.z, tmpPlayerPos.y, allowOnWatercraft);
      let primaryClear =
        Math.abs(primaryGroundY - tmpPlayerPos.y) <= 2.2 &&
        !isPetMeshBlocked(desiredPos.x, desiredPos.z, primaryGroundY);
      if (primaryClear && collision && typeof collision.resolveMove === 'function') {
        const probe = collision.resolveMove(
          tmpPlayerPos.x,
          tmpPlayerPos.y,
          tmpPlayerPos.z,
          desiredPos.x,
          desiredPos.z,
          PET_COLLISION_RADIUS,
          PET_STEP_UP,
          PET_MOVE_OPTS
        );
        if (
          probe &&
          ((probe.inWaterBlocked && !allowOnWatercraft) ||
            Math.hypot(probe.x - desiredPos.x, probe.z - desiredPos.z) > 0.45)
        ) {
          primaryClear = false;
        }
      }
      if (primaryClear) {
        desiredPos.y = primaryGroundY;
      } else {
        findSafePetSpotNearPlayer(
          desiredPos,
          tmpPlayerPos.x,
          tmpPlayerPos.y,
          tmpPlayerPos.z,
          rightX,
          rightZ,
          backX,
          backZ,
          allowOnWatercraft
        );
      }
    }

    const warpToPlayer = () => {
      if (tightFollow) {
        petPos.copy(desiredPos);
      } else {
        findSafePetSpotNearPlayer(
          petPos,
          tmpPlayerPos.x,
          tmpPlayerPos.y,
          tmpPlayerPos.z,
          rightX,
          rightZ,
          backX,
          backZ,
          allowOnWatercraft
        );
      }
      petVel.set(0, 0, 0);
      petYaw = pYaw;
      petStuckSec = 0;
      stairHopTimer = 0;
      stairHopPeak = 0;
      initializedPos = true;
    };

    const preVertDiff = Math.abs(petPos.y - tmpPlayerPos.y);
    if (
      !initializedPos ||
      petPos.distanceToSquared(tmpPlayerPos) > (tightFollow ? 64 : 324) ||
      (!tightFollow && preVertDiff > 3.2)
    ) {
      warpToPlayer();
    }

    const pMoveDist = Math.hypot(tmpPlayerPos.x - lastPlayerX, tmpPlayerPos.z - lastPlayerZ);
    lastPlayerX = tmpPlayerPos.x;
    lastPlayerZ = tmpPlayerPos.z;
    if (pMoveDist > 0.015) {
      playerIdleSec = 0;
    } else {
      playerIdleSec += safeDt;
    }

    const dx = desiredPos.x - petPos.x;
    const dz = desiredPos.z - petPos.z;
    const horizDist = Math.hypot(dx, dz);

    if (horizDist > 0.34) {
      const targetSpd = THREE.MathUtils.clamp((horizDist - 0.25) * (allowOnWatercraft ? 5.2 : 3.6), 0.8, allowOnWatercraft ? 12.0 : 7.6);
      const vx = (dx / horizDist) * targetSpd;
      const vz = (dz / horizDist) * targetSpd;
      const blend = Math.min(1, safeDt * 7.5);
      petVel.x += (vx - petVel.x) * blend;
      petVel.z += (vz - petVel.z) * blend;
    } else {
      const drag = Math.exp(-safeDt * 10);
      petVel.x *= drag;
      petVel.z *= drag;
    }

    const prevX = petPos.x;
    const prevY = petPos.y;
    const prevZ = petPos.z;
    const nextX = prevX + petVel.x * safeDt;
    const nextZ = prevZ + petVel.z * safeDt;
    let groundY = tmpPlayerPos.y;
    let moveBlocked = false;

    if (tightFollow) {
      petPos.x = nextX;
      petPos.z = nextZ;
      if (isIndoors && indoorBounds) {
        clampPointToIndoorBounds(petPos, indoorBounds, tmpPlayerPos.y);
      }
      groundY = tmpPlayerPos.y;
      petStuckSec = 0;
    } else {
      let rx = nextX;
      let rz = nextZ;
      if (collision && typeof collision.resolveMove === 'function') {
        const moveRes = collision.resolveMove(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextZ,
          PET_COLLISION_RADIUS,
          PET_STEP_UP,
          PET_MOVE_OPTS
        );
        if (moveRes) {
          rx = Number.isFinite(moveRes.x) ? moveRes.x : prevX;
          rz = Number.isFinite(moveRes.z) ? moveRes.z : prevZ;
          if (moveRes.blocked || (moveRes.inWaterBlocked && !allowOnWatercraft)) {
            moveBlocked = true;
          }
        }
      }
      groundY = sampleGroundY(rx, rz, prevY, allowOnWatercraft);

      if (isPetMeshBlocked(rx, rz, groundY)) {
        moveBlocked = true;
        const dxTry = rx - prevX;
        const dzTry = rz - prevZ;
        const tryFirstX = Math.abs(dxTry) >= Math.abs(dzTry);
        let slid = false;
        for (let pass = 0; pass < 2; pass++) {
          const useX = (pass === 0) === tryFirstX;
          const cx = useX ? rx : prevX;
          const cz = useX ? prevZ : rz;
          if (Math.hypot(cx - prevX, cz - prevZ) < 1e-4) continue;
          let sx = cx;
          let sz = cz;
          if (collision && typeof collision.resolveMove === 'function') {
            const subRes = collision.resolveMove(
              prevX,
              prevY,
              prevZ,
              cx,
              cz,
              PET_COLLISION_RADIUS,
              PET_STEP_UP,
              PET_MOVE_OPTS
            );
            if (!subRes || (subRes.inWaterBlocked && !allowOnWatercraft)) continue;
            sx = Number.isFinite(subRes.x) ? subRes.x : prevX;
            sz = Number.isFinite(subRes.z) ? subRes.z : prevZ;
          }
          const sy = sampleGroundY(sx, sz, prevY, allowOnWatercraft);
          if (!isPetMeshBlocked(sx, sz, sy)) {
            rx = sx;
            rz = sz;
            groundY = sy;
            slid = true;
            break;
          }
        }
        if (!slid) {
          rx = prevX;
          rz = prevZ;
          groundY = sampleGroundY(prevX, prevZ, prevY, allowOnWatercraft);
        }
      }

      const actualMove = Math.hypot(rx - prevX, rz - prevZ);
      const intendedMove = Math.hypot(nextX - prevX, nextZ - prevZ);
      if (moveBlocked && intendedMove > 1e-4 && actualMove < intendedMove * 0.45) {
        petVel.x = (rx - prevX) / safeDt;
        petVel.z = (rz - prevZ) / safeDt;
      }
      petPos.x = rx;
      petPos.z = rz;

      if (horizDist > 1.2 && (moveBlocked || (intendedMove > 0.01 && actualMove < intendedMove * 0.25))) {
        petStuckSec += safeDt;
      } else {
        petStuckSec = Math.max(0, petStuckSec - safeDt * 2.5);
      }

      if (groundY > petPos.y + 0.08 && stairHopTimer <= 0.04) {
        stairHopTimer = 0.22;
        stairHopPeak = THREE.MathUtils.clamp((groundY - petPos.y) * 0.45 + 0.04, 0.06, 0.16);
      }
    }

    petPos.y += (groundY - petPos.y) * Math.min(1, safeDt * 16);

    if (!tightFollow) {
      const playerHorizDist = Math.hypot(petPos.x - tmpPlayerPos.x, petPos.z - tmpPlayerPos.z);
      const playerVertDiff = Math.abs(petPos.y - tmpPlayerPos.y);
      if (
        playerVertDiff > 3.2 ||
        (playerHorizDist > 9.5 && (moveBlocked || petStuckSec > 0.65)) ||
        (petStuckSec > 2.8 && playerHorizDist > 4.5)
      ) {
        warpToPlayer();
      }
    }

    let stairHopOffset = 0;
    if (stairHopTimer > 0) {
      stairHopTimer = Math.max(0, stairHopTimer - safeDt);
      const hopU = 1 - stairHopTimer / 0.22;
      stairHopOffset = Math.sin(hopU * Math.PI) * stairHopPeak;
    }

    const spd = Math.hypot(petVel.x, petVel.z);
    if (sniffFocusTimer > 0 && spd < 0.85) {
      let diff = ((sniffLookYaw - petYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      petYaw += diff * Math.min(1, safeDt * 8.0);
    } else if (spd > 0.16) {
      const targetYaw = Math.atan2(petVel.x, petVel.z);
      let diff = ((targetYaw - petYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      petYaw += diff * Math.min(1, safeDt * 9.0);
    } else if (playerIdleSec > 1.2) {
      const lookYaw = Math.atan2(tmpPlayerPos.x - petPos.x, tmpPlayerPos.z - petPos.z);
      let diff = ((lookYaw - petYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      petYaw += diff * Math.min(1, safeDt * 3.5);
    }

    inst.group.position.copy(petPos);
    inst.group.rotation.set(0, petYaw, 0);

    // 随行遛宠累计好感（每活跃同行 45 秒自动 +1 羁绊值）
    if (spd > 0.35 && !isIndoors) {
      walkBondAccum += safeDt;
      if (walkBondAccum >= 45) {
        walkBondAccum = 0;
        applyBondProgress('walk', 1, 2);
      }
    }

    // 室外/甲板零 GC 定期嗅探扫描（每 1.5s 侦测 36–42m 内珍稀鱼点 / 红包雨）
    if (!isIndoors && sniffTargetsProvider) {
      sniffScanAccum += safeDt;
      if (sniffScanAccum >= 1.5) {
        sniffScanAccum = 0;
        runSniffScan();
      }
    }

    const distToCam = camPos ? camPos.distanceTo(petPos) : 6;
    const isSitting = playerIdleSec > 2.6 && spd < 0.15 && sniffFocusTimer <= 0;
    inst.animate(safeDt, { speed: spd, sitting: isSitting, seatedInCar: false, distToCam, stairHop: stairHopOffset });
  }

  let unsubStore = null;
  if (typeof progressStore?.onChange === 'function') {
    unsubStore = progressStore.onChange(() => {
      syncFromStore();
    });
  }
  syncFromStore();

  function dispose() {
    if (disposed) return;
    disposed = true;
    unsubStore?.();
    detachFromVehicle();
    petInstance?.dispose?.();
    petInstance = null;
    burstFX.dispose();
    sniffPingFX.dispose();
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    root: rootGroup,
    syncFromStore,
    setPetConfig,
    getState,
    getSyncPayload,
    interactPet,
    feedPet,
    playTrick,
    getPetBondState,
    getActiveSynergyBonus,
    setSniffTargetsProvider,
    triggerSniffScanNow: () => runSniffScan({ forceToast: true }),
    getLastSniffResult: () => (lastSniffResult ? { ...lastSniffResult } : null),
    getNearbyPrompt,
    update,
    dispose,
  };
}
