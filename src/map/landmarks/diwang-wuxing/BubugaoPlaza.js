import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import { BRIDGE_PAVILIONS, PAVILION_DECK, pavilionCore } from './BridgePavilions.js';
import { createAnimeToonMaterial } from '../../../engine/ClayToonMaterials.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';
import {
  resolveCbdDatums,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  isInCbdProtectedRoad,
} from './CbdKit.js';

/**
 * 最高精度实景 + ArcGIS 正射航拍对标重塑 — 柳州步步高广场（地王新天地购物中心）+ 跨广场路宽阔商业景观天桥广场（BubugaoPlaza.js）
 *
 * 严格 1:1 对照用户高精无人机实拍 (`docs/references/real-photos/00-user-diwang-real.webp`) 与
 * ArcGIS World_Imagery 正射航拍 (`docs/references/arcgis-aerials/arcgis-01-diwang-bubugao.jpg`、`arcgis-02-peoples-square.jpg`) 重塑：
 *
 * 导出：export function createBubugaoPlaza(datums, mapCtx, materialLib, geometryData)
 * 返回独立命名根组 `BubugaoPlazaGroup`，内含 4 个独立子组：
 *   1. BubugaoMainMall          — 严贴 b#7228 (X∈[-728,-562], Z∈[-866,-775], H=24m) 香槟暖银灰现代分格商业幕墙 + 底层内退深灰通透玻璃橱窗 + 规整 3D 商业广告灯箱框 + `arcgis-01` 实景分段错落浅暖香槟色折叠扇面坡屋顶 + 北/中东侧流畅弧形白色花池飘带、郁郁葱葱屋顶花园（InstancedMesh 乔灌）与弧形玻璃中庭采光天窗
 *   2. BubugaoCrystalCornerWing — 彻底移除蓝三角网框，1:1 还原 `00-user-diwang-real.webp` 西南圆弧转角暗玻璃主入口 + 两侧从地面一直优雅弯弧抱合至屋顶女儿墙的巨型香槟银灰实心「双弧形月亮门大抱翼」+ 底层曲面入口雨棚与大台阶
 *   3. BubugaoSkybridges        — 双空中连廊：① 东侧 2F 玻璃连廊（跨 X∈[-562.2,-541.5], Z=-812, y=+10.5..+15.2m 严密咬合地王西裙房）；② 严格对齐 `arcgis-01` & `arcgis-02` 的跨广场路宽阔商业景观天桥平台（宽 ~34m, X∈[-570,-534], Z∈[-760,-708], 桥底 yBottom=+4.10m 净空 6.11m >= 6.0m 零撞车，中央分隔带 3 座纤细白色 V 形雕塑中墩，东西两侧白色条形轻商业廊亭/遮阳棚，南端圆形石材拼花中庭 + 18m 宽阔礼仪大踏步直落人民广场北端 Z=-708.5，北侧步梯顺接步步高/地王前场且零撞树）
 *   4. BubugaoForecourt         — 南侧浅暖/浅银灰花岗岩前场 (Z∈[-775.6,-754.2], 零侵广场路) + 实景高大羽状棕榈树阵 (`cbdPalmFrond`) + 景观花台、现代坐凳与街灯（全面清空北天桥步梯净空）
 *
 * 坐标系：+X 东，+Z 南，+Y 上（米）。100% 实心封闭体块、零单面透空、零 Z-fighting、零照片贴图。
 */

// ---------------------------------------------------------------------------
// 实测建筑轮廓与空间常量（严贴 b#7228，避让北侧 b#7248 与南侧广场路）
// ---------------------------------------------------------------------------

/** 步步高主楼 8 边形凸轮廓（+Y 俯视 CCW，西南转角内退为圆弧月亮门留出纯净抱合空间） */
const MAIN_MALL_RING = ensureCCW([
  [-726.6, -794.0], // 0: West edge south end (无缝衔接西南圆弧角翼)
  [-708.0, -775.4], // 1: South edge west end (无缝衔接西南圆弧角翼)
  [-566.5, -775.4], // 2: Main South end
  [-562.2, -779.8], // 3: SE chamfer
  [-562.2, -818.0], // 4: Main East end (东连廊对接面 Z=-812)
  [-598.0, -846.0], // 5: NE chamfer (避让地王公馆 b#7248)
  [-654.0, -865.0], // 6: North-East bend
  [-726.6, -865.0], // 7: NW corner
]);

/** 西南圆弧月亮门转角中心与半径（精准内切西立面 X=-726.6 与南立面 Z=-775.4） */
const CORNER_CX = -708.5;
const CORNER_CZ = -793.5;
const CORNER_R = 18.2;

/** 东侧二层玻璃连廊常量（连接步步高 X=-562.2 与地王西裙房 X=-541.5/-541.8） */
const EAST_BRIDGE_X0 = -562.2;
const EAST_BRIDGE_X1 = -541.5;
const EAST_BRIDGE_EMBED = 0.6;
const EAST_BRIDGE_CZ = -812.0;
const EAST_BRIDGE_W = 7.6;
const EAST_BRIDGE_Y0 = 10.5;
const EAST_BRIDGE_Y1 = 15.2;

/** 跨广场路宽阔商业景观天桥广场常量（严格对齐 arcgis-01 & arcgis-02，严守 >=6.0m 净空） */
const PLAZA_BRIDGE_Y_BOT = 4.10;   // 桥底世界 Y（距广场路沥青顶 -2.012m 净空 6.112m >= 6.0m！）
const PLAZA_BRIDGE_Y_DECK = PAVILION_DECK;  // 桥面商业广场步行标高（实心箱梁厚 0.75m）
const PLAZA_BRIDGE_Y_RAIL = 6.02;  // 东西边缘白色栏板+玻璃护栏顶
const PLAZA_BRIDGE_Z_NORTH = -758.5; // 北端桥台线（严守 <= -756.0 零侵广场路北幅）
const PLAZA_BRIDGE_Z_SOUTH = -708.5; // 南端对接人民广场北口线（严守 >= -709.5 零侵广场路南幅）

/** 南侧棕榈林荫前场常量（严守 Z <= -754.2，绝不侵入广场路北幅） */
const FORECOURT_X0 = -728.0;
const FORECOURT_X1 = -562.0;
const FORECOURT_Z0 = -775.6;
const FORECOURT_Z1 = -754.2;

// ---------------------------------------------------------------------------
// 通用几何与收集器袋辅助工具（全部保证 100% 实心封闭、法线朝外、零退化）
// ---------------------------------------------------------------------------

function createCollectorBag() {
  const map = new Map();
  return {
    get(matKey) {
      let col = map.get(matKey);
      if (!col) {
        col = createCollector();
        map.set(matKey, col);
      }
      return col;
    },
    flushToGroup(group, materialLib, configMap = {}) {
      for (const [matKey, col] of map.entries()) {
        if (col.isEmpty()) continue;
        const geo = col.toGeometry();
        if (!geo) continue;
        const cfg = configMap[matKey] || {};
        const mesh = addMeshWithEdges(group, geo, materialLib.get(matKey), materialLib, {
          name: cfg.name || `${group.name}_${matKey}`,
          castShadow: cfg.castShadow !== false,
          receiveShadow: cfg.receiveShadow !== false,
          edges: cfg.edges !== false,
          softEdges: Boolean(cfg.softEdges),
          edgeAngle: cfg.edgeAngle ?? 26,
          renderOrder: cfg.renderOrder,
          walkable: cfg.walkable,
          obstacle: cfg.obstacle,
          isThinBarrier: cfg.isThinBarrier,
        });
        if (mesh) {
          if (cfg.extraObstacle === true) mesh.userData.extraObstacle = true;
          if (cfg.skipAnimeOutline === true) mesh.userData.skipAnimeOutline = true;
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 共享 CBD 明快日漫植物 / 棕榈环纹树干 / 拼条木凳材质与碰撞工具（供步步高、地王、人民广场复用）
// ---------------------------------------------------------------------------

const CBD_BOTANICAL_MAT_CACHE = new WeakMap();
let _cbdBotanicalFallbackMats = null;

function cbdDetHash(x, z, seed = 0) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + seed * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export function applyCylindricalUVs(geo, yScale = 0.42) {
  if (!geo?.attributes?.position) return geo;
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const u = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = y * yScale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

export function applyBoxPlanarUVs(geo, scale = 0.45) {
  if (!geo?.attributes?.position) return geo;
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = nrm ? Math.abs(nrm.getX(i)) : 0;
    const ay = nrm ? Math.abs(nrm.getY(i)) : 1;
    const az = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (ax >= az) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function makeCanvasTex(w, h, drawFn, repeat = true) {
  const surf = createScaledCanvas2D(w, h);
  if (!surf || !surf.ctx) return null;
  drawFn(surf.ctx, w, h);
  const tex = new THREE.CanvasTexture(surf.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

function createPalmBarkTexture() {
  return makeCanvasTex(256, 512, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#9a846d');
    grad.addColorStop(0.35, '#ae9880');
    grad.addColorStop(0.7, '#8e7862');
    grad.addColorStop(1, '#9a846d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 纵向细腻棕榈树皮纤维纹理
    for (let i = 0; i < 180; i++) {
      const x = (cbdDetHash(i, 3, 11) * w) | 0;
      const y = (cbdDetHash(i, 7, 17) * h) | 0;
      const len = 18 + ((cbdDetHash(i, 13, 23) * 44) | 0);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 72, 54, 0.22)' : 'rgba(220, 202, 180, 0.18)';
      ctx.fillRect(x, y, 2, len);
    }

    // 实景大王棕标志性横向叶痕节环（浅暖脊线 + 深棕阴影沟槽）
    const ringCount = 18;
    const step = h / ringCount;
    for (let r = 0; r < ringCount; r++) {
      const ry = Math.round(r * step + 8);
      ctx.fillStyle = 'rgba(72, 56, 42, 0.52)';
      ctx.fillRect(0, ry, w, 4);
      ctx.fillStyle = 'rgba(116, 94, 74, 0.34)';
      ctx.fillRect(0, ry + 4, w, 3);
      ctx.fillStyle = 'rgba(222, 206, 186, 0.36)';
      ctx.fillRect(0, Math.max(0, ry - 3), w, 3);
      // 环间微斜纤维芽痕
      for (let k = 0; k < 10; k++) {
        const kx = Math.round(((k + (r % 2) * 0.5) / 10) * w);
        ctx.fillStyle = 'rgba(84, 65, 48, 0.28)';
        ctx.fillRect(kx, ry + 2, 8, 2);
      }
    }
  });
}

function createBenchTimberTexture() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c7935c');
    grad.addColorStop(0.5, '#b6804b');
    grad.addColorStop(1, '#c38e57');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 细腻温润柚木横纹 + 微微年轮光泽
    for (let i = 0; i < 95; i++) {
      const y = cbdDetHash(i, 2, 31) * h;
      const th = 1 + cbdDetHash(i, 5, 37) * 2.4;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(128, 78, 38, 0.24)' : 'rgba(242, 208, 162, 0.20)';
      ctx.fillRect(0, y, w, th);
    }
    for (let k = 0; k < 6; k++) {
      const ny = Math.round((k + 0.5) * (h / 6));
      ctx.strokeStyle = 'rgba(114, 68, 32, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, ny);
      ctx.bezierCurveTo(w * 0.3, ny - 6, w * 0.7, ny + 6, w, ny);
      ctx.stroke();
    }
  });
}

function createGardenSoilTexture() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#534132';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 480; i++) {
      const x = cbdDetHash(i, 1, 41) * w;
      const y = cbdDetHash(i, 2, 43) * h;
      const r = 1.2 + cbdDetHash(i, 3, 47) * 3.8;
      ctx.fillStyle = i % 3 === 0 ? '#3f3024' : i % 3 === 1 ? '#64503e' : '#735e4a';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createAnimeShrubLeafTexture(baseHex, midHex, hiHex, shadowHex) {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    const cols = [shadowHex, midHex, hiHex];
    for (let i = 0; i < 340; i++) {
      const x = cbdDetHash(i, 4, 53) * w;
      const y = cbdDetHash(i, 9, 59) * h;
      const rx = 5 + cbdDetHash(i, 11, 61) * 9;
      const ry = 3 + cbdDetHash(i, 15, 67) * 5;
      const ang = cbdDetHash(i, 19, 71) * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = cols[i % 3];
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

function createBlossomClusterTexture() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    // 柔嫩日漫三角梅 / 洋紫荆碎花簇基底（嫩绿花萼衬托多层次珊瑚粉/桃粉/奶油白花瓣，彻底告别塑料蘑菇感！）
    ctx.fillStyle = '#cf6387';
    ctx.fillRect(0, 0, w, h);
    // 底层暖绿小叶缝隙，让花簇与灌木无缝融合
    for (let i = 0; i < 110; i++) {
      const x = cbdDetHash(i, 2, 73) * w;
      const y = cbdDetHash(i, 5, 79) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(54, 118, 52, 0.62)' : 'rgba(78, 148, 66, 0.50)';
      ctx.beginPath();
      ctx.ellipse(x, y, 7.5, 4.2, cbdDetHash(i, 8, 83) * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // 精致五瓣碎花质感（深珊瑚粉、柔桃红、浅樱粉、微暖奶油白，无生硬大白点）
    const petalCols = ['#e66d94', '#f292b0', '#da5a84', '#f8b7cb', '#fbe0e8'];
    for (let i = 0; i < 320; i++) {
      const x = cbdDetHash(i, 12, 89) * w;
      const y = cbdDetHash(i, 17, 97) * h;
      const rx = 2.6 + cbdDetHash(i, 21, 101) * 5.2;
      const ry = 2.0 + cbdDetHash(i, 25, 107) * 3.8;
      const ang = cbdDetHash(i, 29, 113) * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = petalCols[i % petalCols.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

function bindToonMatToLib(mat, tex, toonHex, clayHex, materialLib) {
  if (!materialLib || typeof materialLib.onModeChange !== 'function') return mat;
  const sync = (mode) => {
    const isClay = mode === 'clay';
    mat.map = isClay ? null : tex;
    mat.color.setHex(isClay ? clayHex : toonHex);
    mat.needsUpdate = true;
  };
  sync(materialLib.mode);
  materialLib.onModeChange(sync);
  return mat;
}

export function getCbdBotanicalMaterials(materialLib) {
  if (materialLib && typeof materialLib === 'object') {
    const cached = CBD_BOTANICAL_MAT_CACHE.get(materialLib);
    if (cached) return cached;
  } else if (_cbdBotanicalFallbackMats) {
    return _cbdBotanicalFallbackMats;
  }

  const palmTex = createPalmBarkTexture();
  const benchTex = createBenchTimberTexture();
  const soilTex = createGardenSoilTexture();
  const shrubDeepTex = createAnimeShrubLeafTexture('#2e6c35', '#3d8242', '#529b4d', '#225328');
  const shrubBrightTex = createAnimeShrubLeafTexture('#4da144', '#63ba52', '#82d166', '#387e36');
  const blossomTex = createBlossomClusterTexture();

  const palmBarkMat = bindToonMatToLib(
    createAnimeToonMaterial(0xffffff, {
      map: palmTex,
      gradient: 'soft4',
      rimStrength: 0.16,
      clayColor: 0xc9c0b4,
    }),
    palmTex,
    0xffffff,
    0xc9c0b4,
    materialLib
  );
  palmBarkMat.name = 'CbdRingedPalmBarkMat';

  const benchTimberMat = bindToonMatToLib(
    createAnimeToonMaterial(0xffffff, {
      map: benchTex,
      gradient: 'crisp3',
      specStrength: 0.08,
      rimStrength: 0.16,
      clayColor: 0xd8cfc2,
    }),
    benchTex,
    0xffffff,
    0xd8cfc2,
    materialLib
  );
  benchTimberMat.name = 'CbdBenchHoneyTeakMat';

  const soilMulchMat = bindToonMatToLib(
    createAnimeToonMaterial(0xffffff, {
      map: soilTex,
      gradient: 'soft4',
      rimStrength: 0.06,
      clayColor: 0xbcb6ac,
    }),
    soilTex,
    0xffffff,
    0xbcb6ac,
    materialLib
  );
  soilMulchMat.name = 'CbdPlanterSoilMulchMat';

  const shrubDeepMat = bindToonMatToLib(
    createAnimeToonMaterial(0xffffff, {
      map: shrubDeepTex,
      gradient: 'soft4',
      rimStrength: 0.12,
      clayColor: 0xc2ccb8,
    }),
    shrubDeepTex,
    0xffffff,
    0xc2ccb8,
    materialLib
  );
  shrubDeepMat.name = 'CbdPlanterShrubDeepMat';

  const shrubBrightMat = bindToonMatToLib(
    createAnimeToonMaterial(0xffffff, {
      map: shrubBrightTex,
      gradient: 'soft4',
      rimStrength: 0.15,
      clayColor: 0xd0dac4,
    }),
    shrubBrightTex,
    0xffffff,
    0xd0dac4,
    materialLib
  );
  shrubBrightMat.name = 'CbdPlanterShrubBrightMat';

  const blossomCoralMat = bindToonMatToLib(
    createAnimeToonMaterial(0xffffff, {
      map: blossomTex,
      gradient: 'brightSakura',
      rimStrength: 0.14,
      clayColor: 0xe4dce0,
    }),
    blossomTex,
    0xffffff,
    0xe4dce0,
    materialLib
  );
  blossomCoralMat.name = 'CbdPlanterBlossomClusterMat';

  const bundle = {
    palmBarkMat,
    benchTimberMat,
    soilMulchMat,
    shrubDeepMat,
    shrubBrightMat,
    blossomCoralMat,
  };
  if (materialLib && typeof materialLib === 'object') {
    CBD_BOTANICAL_MAT_CACHE.set(materialLib, bundle);
  } else {
    _cbdBotanicalFallbackMats = bundle;
  }
  return bundle;
}

export function tagSolidMesh(mesh, opts = {}) {
  if (!mesh) return mesh;
  if (typeof opts.obstacle === 'boolean') mesh.userData.obstacle = opts.obstacle;
  if (opts.extraObstacle === true) mesh.userData.extraObstacle = true;
  if (opts.isThinBarrier === true) mesh.userData.isThinBarrier = true;
  if (typeof opts.walkable === 'boolean') mesh.userData.walkable = opts.walkable;
  if (opts.skipAnimeOutline === true) mesh.userData.skipAnimeOutline = true;
  return mesh;
}

export function createSmoothBotanicalCollector(uvScale = 0.45) {
  const positions = [];
  const normals = [];
  const uvs = [];

  const pushTriWithNormals = (a, b, c, na, nb, nc, uA, vA, uB, vB, uC, vC) => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    const avgNx = na[0] + nb[0] + nc[0];
    const avgNy = na[1] + nb[1] + nc[1];
    const avgNz = na[2] + nb[2] + nc[2];
    if (cx * avgNx + cy * avgNy + cz * avgNz >= 0) {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      normals.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
      uvs.push(uA, vA, uB, vB, uC, vC);
    } else {
      positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
      normals.push(na[0], na[1], na[2], nc[0], nc[1], nc[2], nb[0], nb[1], nb[2]);
      uvs.push(uA, vA, uC, vC, uB, vB);
    }
  };

  const planarUV = (p, n) => {
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] * uvScale, p[2] * uvScale];
    if (ax >= az) return [p[2] * uvScale, p[1] * uvScale];
    return [p[0] * uvScale, p[1] * uvScale];
  };

  const pushFlatQuad = (a, b, c, d, n) => {
    const [uA, vA] = planarUV(a, n);
    const [uB, vB] = planarUV(b, n);
    const [uC, vC] = planarUV(c, n);
    const [uD, vD] = planarUV(d, n);
    pushTriWithNormals(a, b, c, n, n, n, uA, vA, uB, vB, uC, vC);
    pushTriWithNormals(a, c, d, n, n, n, uA, vA, uC, vC, uD, vD);
  };

  // 双面垂直内部碰撞肋板（仅 4 三角面，0 水平顶面露馅，完美供 MeshObstacleGrid 栅格化！）
  function pushVerticalBaffle(x0, z0, x1, z1, y0, y1) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4 || y1 <= y0) return;
    const nx = -dz / len;
    const nz = dx / len;
    const a = [x0, y0, z0];
    const b = [x1, y0, z1];
    const c = [x1, y1, z1];
    const d = [x0, y1, z0];
    pushFlatQuad(a, b, c, d, [nx, 0, nz]);
    pushFlatQuad(b, a, d, c, [-nx, 0, -nz]);
  }

  function pushAABB(x0, y0, z0, x1, y1, z1) {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    pushFlatQuad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]);
    pushFlatQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    pushFlatQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    pushFlatQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    pushFlatQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    pushFlatQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  }

  // 解析平滑法线低模球团（等价 SphereGeometry(r, 6, 4) = 36 tris，或 (4, 2) = 8 tris 花簇，丝滑无硬棱！）
  function pushSmoothEllipsoid(cx, cy, cz, rx, ry, rz, lonSegs = 6, latSegs = 4, rotY = 0) {
    const invRx2 = 1 / Math.max(1e-6, rx * rx);
    const invRy2 = 1 / Math.max(1e-6, ry * ry);
    const invRz2 = 1 / Math.max(1e-6, rz * rz);
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);

    const makeVert = (lx, ly, lz) => {
      const wx = cx + lx * cosR + lz * sinR;
      const wy = cy + ly;
      const wz = cz - lx * sinR + lz * cosR;
      const lnx = lx * invRx2;
      const lny = ly * invRy2;
      const lnz = lz * invRz2;
      const rnx = lnx * cosR + lnz * sinR;
      const rny = lny;
      const rnz = -lnx * sinR + lnz * cosR;
      const nLen = Math.hypot(rnx, rny, rnz) || 1;
      const n = [rnx / nLen, rny / nLen, rnz / nLen];
      const p = [wx, wy, wz];
      const uv = planarUV(p, n);
      return { p, n, u: uv[0], v: uv[1] };
    };

    const rings = [];
    for (let lat = 1; lat < latSegs; lat++) {
      const phi = (lat / latSegs) * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const ring = [];
      for (let lon = 0; lon < lonSegs; lon++) {
        const theta = (lon / lonSegs) * Math.PI * 2;
        ring.push(makeVert(Math.cos(theta) * sinP * rx, cosP * ry, Math.sin(theta) * sinP * rz));
      }
      rings.push(ring);
    }
    const topV = makeVert(0, ry, 0);
    const botV = makeVert(0, -ry, 0);
    const firstRing = rings[0];
    const lastRing = rings[rings.length - 1];
    for (let lon = 0; lon < lonSegs; lon++) {
      const next = (lon + 1) % lonSegs;
      const p0 = firstRing[lon], p1 = firstRing[next];
      pushTriWithNormals(topV.p, p1.p, p0.p, topV.n, p1.n, p0.n, topV.u, topV.v, p1.u, p1.v, p0.u, p0.v);
      const b0 = lastRing[lon], b1 = lastRing[next];
      pushTriWithNormals(botV.p, b0.p, b1.p, botV.n, b0.n, b1.n, botV.u, botV.v, b0.u, b0.v, b1.u, b1.v);
    }
    for (let r = 0; r < rings.length - 1; r++) {
      const rA = rings[r];
      const rB = rings[r + 1];
      for (let lon = 0; lon < lonSegs; lon++) {
        const next = (lon + 1) % lonSegs;
        const a = rA[lon], b = rA[next], c = rB[next], d = rB[lon];
        pushTriWithNormals(a.p, b.p, c.p, a.n, b.n, c.n, a.u, a.v, b.u, b.v, c.u, c.v);
        pushTriWithNormals(a.p, c.p, d.p, a.n, c.n, d.n, a.u, a.v, c.u, c.v, d.u, d.v);
      }
    }
  }

  function toGeometry() {
    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  return {
    positions,
    isSmoothCollector: true,
    isEmpty() {
      return positions.length === 0;
    },
    pushVerticalBaffle,
    pushAABB,
    pushSmoothEllipsoid,
    toGeometry,
  };
}

export function pushFacetedEllipsoid(collector, cx, cy, cz, rx, ry, rz, lonSegs = 8, latSegs = 4) {
  if (collector && collector.isSmoothCollector) {
    collector.pushSmoothEllipsoid(cx, cy, cz, rx, ry, rz, lonSegs, latSegs, 0);
    return;
  }
  const rings = [];
  for (let lat = 1; lat < latSegs; lat++) {
    const phi = (lat / latSegs) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const ring = [];
    for (let lon = 0; lon < lonSegs; lon++) {
      const theta = (lon / lonSegs) * Math.PI * 2;
      ring.push([cx + Math.cos(theta) * sinP * rx, cy + cosP * ry, cz + Math.sin(theta) * sinP * rz]);
    }
    rings.push(ring);
  }
  const topPole = [cx, cy + ry, cz];
  const botPole = [cx, cy - ry, cz];
  const firstRing = rings[0];
  const lastRing = rings[rings.length - 1];
  for (let lon = 0; lon < lonSegs; lon++) {
    const next = (lon + 1) % lonSegs;
    const p0 = firstRing[lon];
    const p1 = firstRing[next];
    collector.pushTri(topPole, p1, p0, [(p0[0] + p1[0]) * 0.5 - cx, ry, (p0[2] + p1[2]) * 0.5 - cz]);
    const b0 = lastRing[lon];
    const b1 = lastRing[next];
    collector.pushTri(botPole, b0, b1, [(b0[0] + b1[0]) * 0.5 - cx, -ry, (b0[2] + b1[2]) * 0.5 - cz]);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const rA = rings[r];
    const rB = rings[r + 1];
    for (let lon = 0; lon < lonSegs; lon++) {
      const next = (lon + 1) % lonSegs;
      const a = rA[lon];
      const b = rA[next];
      const c = rB[next];
      const d = rB[lon];
      collector.pushQuad(a, d, c, b, [
        (a[0] + b[0] + c[0] + d[0]) * 0.25 - cx,
        (a[1] + b[1] + c[1] + d[1]) * 0.25 - cy,
        (a[2] + b[2] + c[2] + d[2]) * 0.25 - cz,
      ]);
    }
  }
}

/**
 * 在矩形花池内部构建：下凹深色种植土层 + 隐藏式低面数实体碰撞肋格（仅街景级开启，0.44m 间距、4 tris/片，0 露馅）
 * + 六角错排平滑低模日漫灌木球团（等价 SphereGeometry(r, 6, 4) = 36 tris）+ 低模八面体花簇（8~16 tris/簇）。
 * opts.detail: 'street'（默认，全碰撞+街景细节）| 'roof'（高空屋顶花园极简低面数，省面 95%+）
 */
export function pushOrganicPlanterFoliage(cols, bounds, opts = {}) {
  const { x0, x1, z0, z1, baseY, curbTopY } = bounds;
  const inset = opts.inset ?? 0.46;
  const includeBlossoms = opts.includeBlossoms !== false;
  const isRoof = opts.detail === 'roof';

  const ix0 = x0 + inset;
  const ix1 = x1 - inset;
  const iz0 = z0 + inset;
  const iz1 = z1 - inset;
  const w = ix1 - ix0;
  const d = iz1 - iz0;
  if (w < 0.4 || d < 0.4) return;

  // 1) 下凹深色园艺种植土/树皮覆盖层（顶面低于石沿 9cm，细节真实不穿帮）
  const soilTopY = curbTopY - 0.09;
  if (cols.soil) {
    cols.soil.pushAABB(ix0 - 0.04, baseY - 0.04, iz0 - 0.04, ix1 + 0.04, soilTopY, iz1 + 0.04);
  }

  // 2) 内部实心防穿透碰撞结构：
  //    - 街景花台（detail='street'）：距石沿 0.26m < 玩家半径 0.32m，高 +1.32m > 单跳滑入阈值 +1.142m，
  //      使用 4 三角面双面垂直肋板（比 AABB 省 67% 面数且无顶面露馅），搭配深埋 +1.06m 可行走托板；
  //    - 高空屋顶花园（detail='roof'）：仅需单块内缩实心盒芯（12 tris），零多余内部肋格。
  const bx0 = x0 + 0.26;
  const bx1 = x1 - 0.26;
  const bz0 = z0 + 0.26;
  const bz1 = z1 - 0.26;
  const baffleTopY = isRoof ? curbTopY + 0.48 : Math.max(baseY + 1.32, curbTopY + 0.60);
  const foliageCrestY = isRoof
    ? curbTopY + (opts.maxRise ?? 0.68)
    : Math.max(baffleTopY + 0.24, curbTopY + (opts.maxRise ?? 0.90));

  if (cols.deep && bx1 - bx0 > 0.25 && bz1 - bz0 > 0.25) {
    if (isRoof) {
      cols.deep.pushAABB(ix0 + 0.2, baseY + 0.02, iz0 + 0.2, ix1 - 0.2, baffleTopY, iz1 - 0.2);
    } else {
      const stepB = 0.44;
      const xCount = Math.max(2, Math.ceil((bx1 - bx0) / stepB));
      for (let i = 0; i <= xCount; i++) {
        const fx = bx0 + ((bx1 - bx0) * i) / xCount;
        if (cols.deep.pushVerticalBaffle) {
          cols.deep.pushVerticalBaffle(fx, bz0, fx, bz1, baseY + 0.02, baffleTopY);
        } else {
          cols.deep.pushAABB(fx - 0.02, baseY + 0.02, bz0, fx + 0.02, baffleTopY, bz1);
        }
      }
      const zCount = Math.max(2, Math.ceil((bz1 - bz0) / stepB));
      for (let j = 0; j <= zCount; j++) {
        const fz = bz0 + ((bz1 - bz0) * j) / zCount;
        if (cols.deep.pushVerticalBaffle) {
          cols.deep.pushVerticalBaffle(bx0, fz, bx1, fz, baseY + 0.02, baffleTopY);
        } else {
          cols.deep.pushAABB(bx0, baseY + 0.02, fz - 0.02, bx1, baffleTopY, fz + 0.02);
        }
      }
    }
  }
  if (!isRoof && cols.walkCap && x1 - x0 > 0.8 && z1 - z0 > 0.8) {
    const capTopY = baffleTopY - 0.26;
    cols.walkCap.pushAABB(x0 + 0.34, capTopY - 0.08, z0 + 0.34, x1 - 0.34, capTopY, z1 - 0.34);
  }

  // 3) 六角错排平滑低模日漫灌木球团（SphereGeometry(r, 6, 4) 等效 = 36 tris/团，奇数行半步错排彻底消除四向谷底，省面 75% 且 0 露馅！）
  const fx0 = x0 + (isRoof ? inset : 0.20);
  const fx1 = x1 - (isRoof ? inset : 0.20);
  const fz0 = z0 + (isRoof ? inset : 0.20);
  const fz1 = z1 - (isRoof ? inset : 0.20);
  const fw = fx1 - fx0;
  const fd = fz1 - fz0;
  const targetStepX = isRoof ? 3.6 : 1.24;
  const targetStepZ = isRoof ? 3.2 : 1.12;
  const nx = Math.max(isRoof ? 2 : 3, Math.round(fw / targetStepX));
  const nz = Math.max(2, Math.round(fd / targetStepZ));
  const stepX = fw / nx;
  const stepZ = fd / nz;
  const cxAll = (fx0 + fx1) * 0.5;
  const czAll = (fz0 + fz1) * 0.5;
  const marginX = Math.min(0.28, fw * 0.14);
  const marginZ = Math.min(0.28, fd * 0.14);

  const emitDome = (col, cx, cy, cz, rx, ry, rz, rotY) => {
    if (!col) return;
    if (col.pushSmoothEllipsoid) {
      col.pushSmoothEllipsoid(cx, cy, cz, rx, ry, rz, 6, 4, rotY);
    } else {
      pushFacetedEllipsoid(col, cx, cy, cz, rx, ry, rz, 6, 4);
    }
  };
  const emitBlossomTuft = (col, cx, cy, cz, rx, ry, rz, rotY, smooth = false) => {
    if (!col) return;
    const lon = smooth ? 5 : 4;
    const lat = smooth ? 3 : 2;
    if (col.pushSmoothEllipsoid) {
      col.pushSmoothEllipsoid(cx, cy, cz, rx, ry, rz, lon, lat, rotY);
    } else {
      pushFacetedEllipsoid(col, cx, cy, cz, rx, ry, rz, lon, lat);
    }
  };

  for (let iz = 0; iz < nz; iz++) {
    const isOddRow = iz % 2 === 1;
    const colsInRow = isOddRow ? nx + 1 : nx;
    const gz = fz0 + (iz + 0.5) * stepZ;
    for (let ix = 0; ix < colsInRow; ix++) {
      const gx = isOddRow ? fx0 + ix * stepX : fx0 + (ix + 0.5) * stepX;
      const h1 = cbdDetHash(gx, gz, 13);
      const h2 = cbdDetHash(gx, gz, 29);
      const h3 = cbdDetHash(gx, gz, 53);

      const jx = (h1 - 0.5) * stepX * 0.14;
      const jz = (h2 - 0.5) * stepZ * 0.14;
      const px = Math.max(fx0 + marginX, Math.min(fx1 - marginX, gx + jx));
      const pz = Math.max(fz0 + marginZ, Math.min(fz1 - marginZ, gz + jz));

      const normX = Math.abs(px - cxAll) / Math.max(0.5, fw * 0.5);
      const normZ = Math.abs(pz - czAll) / Math.max(0.5, fd * 0.5);
      const dome = Math.max(0.94, 1.0 - 0.06 * (normX * normX * 0.35 + normZ * normZ * 0.65));

      const rx = Math.max(0.62, stepX * (0.96 + h1 * 0.10));
      const rz = Math.max(0.60, stepZ * (0.96 + h2 * 0.10));
      const moundTop = foliageCrestY + (h3 - 0.35) * 0.10 - (1 - dome) * 0.18;
      const ry = Math.max(0.56, (moundTop - soilTopY) * 0.64);
      const moundCy = moundTop - ry;

      const isBright = (ix + iz) % 2 === 1 || h3 > 0.55;
      const targetCol = isBright && cols.bright ? cols.bright : cols.deep;
      emitDome(targetCol, px, moundCy, pz, rx, ry, rz, h1 * Math.PI);

      // 4) 极简低模八面体花簇（街景 2 瓣重叠 = 16 tris/簇；屋顶 1 瓣稀疏点缀 = 8 tris/簇，彻底砍掉 95%+ 冗余花瓣面数！）
      const blossomChance = isRoof ? h1 > 0.66 : h1 > 0.50 || ((ix + iz) % 4 === 0 && h2 > 0.32);
      if (includeBlossoms && cols.blossom && blossomChance) {
        const clusterAng = h3 * Math.PI * 2;
        const clusterDist = isRoof ? 0.35 : 0.12 + h2 * 0.22;
        const cxF = Math.max(fx0 + 0.34, Math.min(fx1 - 0.34, px + Math.cos(clusterAng) * clusterDist));
        const czF = Math.max(fz0 + 0.34, Math.min(fz1 - 0.34, pz + Math.sin(clusterAng) * clusterDist));
        const baseFY = moundTop - 0.03;
        if (isRoof) {
          emitBlossomTuft(cols.blossom, cxF, baseFY + 0.04, czF, 0.42 + h2 * 0.18, 0.22, 0.38 + h1 * 0.16, clusterAng, false);
        } else {
          for (let f = 0; f < 2; f++) {
            const fh = cbdDetHash(cxF + f * 3.7, czF - f * 2.9, 91 + f * 13);
            const fa = clusterAng + f * 2.4 + fh * 0.6;
            const fdF = f === 0 ? 0.03 : 0.14 + fh * 0.07;
            const fr = f === 0 ? 0.155 + fh * 0.055 : 0.115 + fh * 0.045;
            const fry = f === 0 ? 0.088 + fh * 0.032 : 0.070 + fh * 0.025;
            emitBlossomTuft(
              cols.blossom,
              cxF + Math.cos(fa) * fdF,
              baseFY + (f === 0 ? 0.025 : -0.01) + fh * 0.02,
              czF + Math.sin(fa) * fdF,
              fr,
              fry,
              fr * 0.92,
              fa,
              f === 0
            );
          }
        }
      }
    }
  }
}

/**
 * 构建精致多条分缝现代木石休闲坐凳（切角花岗岩墩腿 + 4 条独立留缝柚木坐板 + 暗炭黑钢框扶手）。
 */
export function pushMultiSlatBench(cols, cx, baseY, cz, width, yaw = 0) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const toWorld = (lx, lz) => [cx + lx * cosY + lz * sinY, cz - lx * sinY + lz * cosY];

  // 1) 双侧切角花岗岩墩座 + 底部微收阴影踢脚
  const legOffX = width * 0.35;
  for (const s of [-1, 1]) {
    const [lx, lz] = toWorld(s * legOffX, 0);
    if (cols.stone) {
      cols.stone.pushBox(lx, baseY + 0.05, lz, 0.42, 0.10, 0.56, yaw);
      cols.stone.pushBox(lx, baseY + 0.24, lz, 0.50, 0.32, 0.66, yaw);
    }
  }
  // 2) 坐板下方暗钢纵梁支架
  if (cols.metal) {
    for (const sz of [-0.22, 0.22]) {
      const [bx, bz] = toWorld(0, sz);
      cols.metal.pushBox(bx, baseY + 0.39, bz, width - 0.16, 0.055, 0.055, yaw);
    }
  }
  // 3) 4 条清晰留缝实木坐凳条（slatD = 0.145m, gap = 0.035m -> 彻底摆脱单片棕色板！）
  const slatZs = [-0.27, -0.09, 0.09, 0.27];
  if (cols.wood) {
    for (const sz of slatZs) {
      const [wx, wz] = toWorld(0, sz);
      cols.wood.pushBox(wx, baseY + 0.455, wz, width, 0.068, 0.145, yaw);
    }
  }
  // 4)  sleek 暗炭黑金属扶手环框（两端 + 中间）
  const armPositions = width >= 3.6 ? [-width * 0.44, 0, width * 0.44] : [-width * 0.44, width * 0.44];
  if (cols.metal) {
    for (const ax of armPositions) {
      // 前后立柱 + 顶部弧平扶手
      const [pxF, pzF] = toWorld(ax, 0.28);
      const [pxB, pzB] = toWorld(ax, -0.28);
      const [pxM, pzM] = toWorld(ax, 0);
      cols.metal.pushBox(pxF, baseY + 0.54, pzF, 0.05, 0.16, 0.05, yaw);
      cols.metal.pushBox(pxB, baseY + 0.54, pzB, 0.05, 0.16, 0.05, yaw);
      cols.metal.pushBox(pxM, baseY + 0.625, pzM, 0.06, 0.04, 0.62, yaw);
    }
  }
}

/** 对严格 CCW 凸多边形做等距法向外扩（delta > 0）或内缩（delta < 0） */
function offsetPolygonCCW(ring, delta) {
  if (!Array.isArray(ring) || ring.length < 3 || Math.abs(delta) < 1e-5) {
    return ring.map((p) => [p[0], p[1]]);
  }
  const n = ring.length;
  const shiftedEdges = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    shiftedEdges.push({ ax: a[0] + nx * delta, az: a[1] + nz * delta, dx, dz });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const e1 = shiftedEdges[(i - 1 + n) % n];
    const e2 = shiftedEdges[i];
    const det = e1.dx * e2.dz - e1.dz * e2.dx;
    if (Math.abs(det) < 1e-7) {
      out.push([e2.ax, e2.az]);
    } else {
      const rx = e2.ax - e1.ax;
      const rz = e2.az - e1.az;
      const t = (rx * e2.dz - rz * e2.dx) / det;
      out.push([e1.ax + e1.dx * t, e1.az + e1.dz * t]);
    }
  }
  return ensureCCW(out);
}

/** 沿任意二维多边形环遍历每条边 */
function forEachRingEdge(ring, fn) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const yaw = Math.atan2(-tz, tx);
    fn({ idx: i, a, b, dx, dz, len, tx, tz, nx, nz, yaw });
  }
}

/** 判断点是否落入西南圆弧月亮门转角区间（防主楼柱网与圆弧角翼穿插） */
function isInMoonGateCornerZone(x, z, pad = 1.2) {
  return x < -694.0 + pad && z > -806.0 - pad;
}

/** 判断点是否落入东侧二层连廊对接口区间 */
function isInEastBridgePortal(x, z, pad = 0.6) {
  return x > EAST_BRIDGE_X0 - 1.5 && Math.abs(z - EAST_BRIDGE_CZ) < EAST_BRIDGE_W * 0.5 + pad;
}

/** 采样平滑 3D 路径的水平切向与水平右向量（right = forwardXZ × up = (-fz, 0, fx)） */
function computePathFrames(pts3D) {
  const n = pts3D.length;
  const frames = [];
  for (let i = 0; i < n; i++) {
    const prev = pts3D[Math.max(0, i - 1)];
    const next = pts3D[Math.min(n - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const dz = next[2] - prev[2];
    const hLen = Math.hypot(dx, dz) || 1;
    const fx = dx / hLen;
    const fz = dz / hLen;
    const len3 = Math.hypot(dx, dy, dz) || 1;
    frames.push({
      p: pts3D[i],
      f: [dx / len3, dy / len3, dz / len3],
      fh: [fx, 0, fz],
      r: [-fz, 0, fx],
    });
  }
  return frames;
}

/**
 * 沿任意 3D 路径扫掠严格 CCW 封闭 2D 断面 profile = [[u, v], ...]（u 沿水平右向 r，v 沿竖直 +Y），
 * 自动封盖首尾端面并保证 100% 朝外法线。
 */
function sweepSolidProfileAlongPath(collector, pts3D, profileOrFn, opts = {}) {
  if (!Array.isArray(pts3D) || pts3D.length < 2) return;
  const frames = computePathFrames(pts3D);
  const n = frames.length;
  const capStart = opts.capStart !== false;
  const capEnd = opts.capEnd !== false;
  const getProf = typeof profileOrFn === 'function' ? profileOrFn : () => profileOrFn;

  const rings = [];
  const profs = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0;
    const rawProf = getProf(t, i);
    let area2 = 0;
    for (let k = 0; k < rawProf.length; k++) {
      const a = rawProf[k];
      const b = rawProf[(k + 1) % rawProf.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    const prof = area2 >= 0 ? rawProf : [...rawProf].reverse();
    profs.push(prof);
    const { p, r } = frames[i];
    rings.push(prof.map(([u, v]) => [p[0] + r[0] * u, p[1] + v, p[2] + r[2] * u]));
  }

  const m = profs[0].length;
  for (let i = 0; i < n - 1; i++) {
    const rA = rings[i];
    const rB = rings[i + 1];
    const pA = profs[i];
    const pB = profs[i + 1];
    const rxMid = (frames[i].r[0] + frames[i + 1].r[0]) * 0.5;
    const rzMid = (frames[i].r[2] + frames[i + 1].r[2]) * 0.5;
    for (let k = 0; k < m; k++) {
      const kn = (k + 1) % m;
      const du = ((pA[kn][0] - pA[k][0]) + (pB[kn][0] - pB[k][0])) * 0.5;
      const dv = ((pA[kn][1] - pA[k][1]) + (pB[kn][1] - pB[k][1])) * 0.5;
      collector.pushQuad(rA[k], rA[kn], rB[kn], rB[k], [rxMid * dv, -du, rzMid * dv]);
    }
  }

  const triangulateCap = (prof2D, ring3D, normalHint) => {
    const v2 = prof2D.map(([u, v]) => new THREE.Vector2(u, v));
    const faces = THREE.ShapeUtils.triangulateShape(v2, []);
    for (const [i0, i1, i2] of faces) {
      collector.pushTri(ring3D[i0], ring3D[i1], ring3D[i2], normalHint);
    }
  };
  if (capStart) {
    const f0 = frames[0].f;
    triangulateCap(profs[0], rings[0], [-f0[0], -f0[1], -f0[2]]);
  }
  if (capEnd) {
    const fn = frames[n - 1].f;
    triangulateCap(profs[n - 1], rings[n - 1], [fn[0], fn[1], fn[2]]);
  }
}

/**
 * 压入一块带有真实坡度、垂直深色高窗退槽与立体金属立边筋条的浅暖香槟色折叠扇面坡屋顶（精准复刻 arcgis-01 屋顶！）。
 */
function pushFoldedChampagneRoofPlate(bag, ringXZ, roofBaseY, topYFn, seamAxis = 'x', seamSpacing = 4.5) {
  const stone = bag.get('cbdBubugaoStone');
  const cream = bag.get('cbdBubugaoCream');
  const silver = bag.get('cbdBubugaoSilver');
  const refuge = bag.get('cbdDiwangRefuge');

  const ccw = ensureCCW(ringXZ);
  if (ccw.length < 3) return;
  const topYs = ccw.map(([x, z]) => topYFn(x, z));
  const botYs = ccw.map(() => roofBaseY - 0.08);
  const eaveYs = topYs.map((y) => Math.max(roofBaseY + 0.12, y - 0.36));

  // 1) 折面屋顶下方实心深灰高窗/阴影退槽（内缩 0.48m，凸显分段交叠金属折板的悬浮阴影层次）
  const innerRing = offsetPolygonCCW(ccw, -0.48);
  const innerBotYs = innerRing.map(() => roofBaseY - 0.12);
  const innerTopYs = innerRing.map(([x, z]) => Math.max(roofBaseY + 0.25, topYFn(x, z) - 0.22));
  refuge.pushPrism(innerRing, innerBotYs, innerRing, innerTopYs);

  // 2) 上层 100% 实心封闭浅暖香槟色金属折叠坡屋顶壳（厚 0.36m）
  stone.pushPrism(ccw, eaveYs, ccw, topYs);

  // 3) 屋面板四周亮白锐利金属挑檐压边条
  for (let i = 0; i < ccw.length; i++) {
    const j = (i + 1) % ccw.length;
    cream.pushStrut(
      [ccw[i][0], topYs[i] - 0.10, ccw[i][1]],
      [ccw[j][0], topYs[j] - 0.10, ccw[j][1]],
      0.28,
      0.34
    );
  }

  // 4) 沿折板表面加设微凸精细金属立边锁缝筋条（+0.07m 零闪面，正射航拍质感瞬间拉满！）
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ccw) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  // 用射线-多边形交点求每条锁缝筋在凸多边形内的精确线段
  const clipScanline = (fixedVal, isConstX) => {
    const hits = [];
    for (let i = 0; i < ccw.length; i++) {
      const a = ccw[i];
      const b = ccw[(i + 1) % ccw.length];
      const va = isConstX ? a[0] : a[1];
      const vb = isConstX ? b[0] : b[1];
      if ((va <= fixedVal && vb > fixedVal) || (vb <= fixedVal && va > fixedVal)) {
        const t = (fixedVal - va) / (vb - va);
        const other = isConstX ? a[1] + (b[1] - a[1]) * t : a[0] + (b[0] - a[0]) * t;
        hits.push(other);
      }
    }
    if (hits.length < 2) return null;
    hits.sort((u, v) => u - v);
    const s0 = hits[0] + 0.65;
    const s1 = hits[hits.length - 1] - 0.65;
    if (s1 - s0 < 2.0) return null;
    return isConstX
      ? [[fixedVal, s0], [fixedVal, s1]]
      : [[s0, fixedVal], [s1, fixedVal]];
  };

  const isConstX = seamAxis === 'x';
  const startV = (isConstX ? minX : minZ) + seamSpacing;
  const endV = (isConstX ? maxX : maxZ) - seamSpacing * 0.6;
  for (let v = startV; v <= endV; v += seamSpacing) {
    const seg = clipScanline(v, isConstX);
    if (!seg) continue;
    const [pA, pB] = seg;
    silver.pushStrut(
      [pA[0], topYFn(pA[0], pA[1]) + 0.06, pA[1]],
      [pB[0], topYFn(pB[0], pB[1]) + 0.06, pB[1]],
      0.14,
      0.10
    );
  }
}

/**
 * 构建屋顶花园多层次实心切面乔灌木原型（供 InstancedMesh 批处理，0 穿帮，航拍绿意浓郁！）
 */
function buildRoofGardenTreePrototypes() {
  const trunkCol = createCollector();
  trunkCol.pushCylinder(0, -0.35, 0, 0.22, 0.14, 1.85, 6);

  const crownCol = createCollector();
  crownCol.pushCylinder(0, 1.35, 0, 1.15, 2.05, 0.95, 7);
  crownCol.pushCylinder(0, 2.25, 0, 2.05, 1.65, 1.15, 7);
  crownCol.pushCylinder(0, 3.35, 0, 1.55, 0.42, 1.05, 7);
  crownCol.pushCylinder(0.85, 1.85, 0.55, 1.15, 0.72, 1.10, 6);
  crownCol.pushCylinder(-0.78, 2.15, -0.52, 1.05, 0.65, 1.05, 6);

  return {
    trunkGeo: trunkCol.toGeometry(),
    crownGeo: crownCol.toGeometry(),
  };
}

// ---------------------------------------------------------------------------
// 1. BubugaoMainMall（香槟暖银灰现代分格立面 + arcgis-01 折叠扇面坡屋顶 & 弧形白色屋顶花园）
// ---------------------------------------------------------------------------

/**
 * 在立面上压入规整现代 3D 商业广告灯箱框（零照片贴图！深邃面板 + 亮白/银灰立体边框 + 克制几何商饰）
 * facing: 'south' (+Z) | 'west' (-X) | 'east' (+X)
 */
function pushCommercialLightbox(bag, cx, y0, y1, cz, spanW, facing, accentMode = 'none') {
  const cream = bag.get('cbdBubugaoCream');
  const silver = bag.get('cbdBubugaoSilver');
  const darkMetal = bag.get('fqMetalDark');
  const screenDark = bag.get('cbdScreenDark');
  const signRed = bag.get('cbdSignRed');
  const accent = bag.get('cbdBubugaoAccent');

  const h = y1 - y0;
  const cy = (y0 + y1) * 0.5;
  const bar = 0.34;
  const frameD = 0.42;

  if (facing === 'south') {
    darkMetal.pushBox(cx, cy, cz + 0.16, spanW, h, 0.32, 0);
    screenDark.pushBox(cx, cy, cz + 0.28, spanW - bar * 1.6, h - bar * 1.6, 0.16, 0);
    cream.pushBox(cx, y1 - bar * 0.5, cz + frameD * 0.5, spanW + 0.16, bar, frameD, 0);
    cream.pushBox(cx, y0 + bar * 0.5, cz + frameD * 0.5, spanW + 0.16, bar, frameD, 0);
    silver.pushBox(cx - spanW * 0.5 + bar * 0.5, cy, cz + frameD * 0.5, bar, h - bar * 2, frameD, 0);
    silver.pushBox(cx + spanW * 0.5 - bar * 0.5, cy, cz + frameD * 0.5, bar, h - bar * 2, frameD, 0);
    if (accentMode === 'red') {
      signRed.pushBox(cx, y1 - bar * 1.5, cz + 0.40, spanW - bar * 2.4, 0.56, 0.12, 0);
    } else if (accentMode === 'gold') {
      accent.pushBox(cx, cy, cz + 0.40, spanW * 0.52, 0.48, 0.12, 0);
    }
  } else if (facing === 'west') {
    darkMetal.pushBox(cx - 0.16, cy, cz, 0.32, h, spanW, 0);
    screenDark.pushBox(cx - 0.28, cy, cz, 0.16, h - bar * 1.6, spanW - bar * 1.6, 0);
    cream.pushBox(cx - frameD * 0.5, y1 - bar * 0.5, cz, frameD, bar, spanW + 0.16, 0);
    cream.pushBox(cx - frameD * 0.5, y0 + bar * 0.5, cz, frameD, bar, spanW + 0.16, 0);
    silver.pushBox(cx - frameD * 0.5, cy, cz - spanW * 0.5 + bar * 0.5, frameD, h - bar * 2, bar, 0);
    silver.pushBox(cx - frameD * 0.5, cy, cz + spanW * 0.5 - bar * 0.5, frameD, h - bar * 2, bar, 0);
    if (accentMode === 'red') {
      signRed.pushBox(cx - 0.40, y1 - bar * 1.5, cz, 0.12, 0.56, spanW - bar * 2.4, 0);
    } else if (accentMode === 'gold') {
      accent.pushBox(cx - 0.40, cy, cz, 0.12, 0.48, spanW * 0.52, 0);
    }
  } else {
    // east (+X)
    darkMetal.pushBox(cx + 0.16, cy, cz, 0.32, h, spanW, 0);
    screenDark.pushBox(cx + 0.28, cy, cz, 0.16, h - bar * 1.6, spanW - bar * 1.6, 0);
    cream.pushBox(cx + frameD * 0.5, y1 - bar * 0.5, cz, frameD, bar, spanW + 0.16, 0);
    cream.pushBox(cx + frameD * 0.5, y0 + bar * 0.5, cz, frameD, bar, spanW + 0.16, 0);
    silver.pushBox(cx + frameD * 0.5, cy, cz - spanW * 0.5 + bar * 0.5, frameD, h - bar * 2, bar, 0);
    silver.pushBox(cx + frameD * 0.5, cy, cz + spanW * 0.5 - bar * 0.5, frameD, h - bar * 2, bar, 0);
  }
}

function buildMainMallGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'BubugaoMainMall';

  const bag = createCollectorBag();
  const stone = bag.get('cbdBubugaoStone');       // 浅暖香槟石材/铝板主色调（严格匹配 00 & arcgis-01！）
  const silver = bag.get('cbdBubugaoSilver');     // 浅银灰现代铝板分格
  const cream = bag.get('cbdBubugaoCream');       // 亮白/米白挑檐与白色弧形屋顶花池飘带
  const accent = bag.get('cbdBubugaoAccent');     // 克制香槟暖金饰线
  const glass = bag.get('cbdDiwangGlass');        // 水平窗带与采光玻璃天窗
  const crystalGlass = bag.get('cbdBubugaoCrystalGlass'); // 底层与商铺深灰通透橱窗
  const refuge = bag.get('cbdDiwangRefuge');      // 实心深灰退进背衬与阴影凹槽
  const trim = bag.get('cbdDiwangTrim');          // 幕墙竖向铝肋
  const screenDark = bag.get('cbdScreenDark');    // 3D 商业广告灯箱屏面
  const signRed = bag.get('cbdSignRed');          // 克制商业红饰带
  const darkMetal = bag.get('fqMetalDark');       // 暗金属门框与细构
  const plazaLight = bag.get('cbdPlazaLight');    // 屋顶花园浅色园路
  const clearGlass = bag.get('glass');            // 入口玻璃雨棚

  const gY = datums.groundY;          // -2.20m
  const baseY = gY - 1.20;            // -3.40m 基底深埋
  const floor0Y = gY + 0.16;          // -2.04m 与前场铺装齐平
  const l1TopY = gY + 5.60;           // +3.40m 底层通高深灰商铺柱廊顶
  const mainRoofY = gY + 24.00;       // +21.80m 主楼 24m 屋面标高

  // 严格等距分层偏移环（层间净距 >= 0.16m，杜绝共面闪面）
  const ringCore = MAIN_MALL_RING;
  const ringArcadeGlass = offsetPolygonCCW(ringCore, -1.42);
  const ringArcadeBack = offsetPolygonCCW(ringCore, -1.75);
  const ringUpperCore = offsetPolygonCCW(ringCore, -0.36);
  const ringUpperGlass = offsetPolygonCCW(ringCore, -0.18);
  const ringChampagneBand = offsetPolygonCCW(ringCore, 0.16);
  const ringCorniceRim = offsetPolygonCCW(ringCore, 0.42);
  const ringParapetIn = offsetPolygonCCW(ringCore, -0.65);

  // (A) 实心深埋基础台基（-3.40m -> -2.04m）
  silver.pushExtrudedPolygon(offsetPolygonCCW(ringCore, 0.18), baseY, floor0Y);

  // (B) 底层 5.6m 内退深灰通透玻璃商铺橱窗（100% 实心背衬零透空，对照 00 实景底商！）
  refuge.pushExtrudedPolygon(ringArcadeBack, baseY, l1TopY + 0.15);
  crystalGlass.pushExtrudedPolygon(ringArcadeGlass, floor0Y + 0.08, l1TopY - 0.12);
  // 底层实心香槟亮白平吊顶
  cream.pushExtrudedPolygon(ringCore, l1TopY - 0.36, l1TopY + 0.14);

  // 底层商铺深色金属细框肋与门头横梁
  forEachRingEdge(ringArcadeGlass, ({ a, len, tx, tz, nx, nz, yaw }) => {
    const count = Math.max(2, Math.round(len / 3.2));
    for (let i = 0; i <= count; i++) {
      const s = (i / count) * len;
      const px = a[0] + tx * s;
      const pz = a[1] + tz * s;
      if (isInMoonGateCornerZone(px, pz, 0.5)) continue;
      darkMetal.pushBox(px + nx * 0.07, (floor0Y + l1TopY - 0.22) * 0.5, pz + nz * 0.07, 0.11, l1TopY - floor0Y - 0.30, 0.16, yaw);
    }
    const segs = Math.max(1, Math.round(len / 9.0));
    for (let i = 0; i < segs; i++) {
      const s0 = (i / segs) * len;
      const s1 = ((i + 1) / segs) * len;
      const sm = (s0 + s1) * 0.5;
      const mx = a[0] + tx * sm;
      const mz = a[1] + tz * sm;
      if (isInMoonGateCornerZone(mx, mz, 0.2)) continue;
      darkMetal.pushBox(mx + nx * 0.08, gY + 3.90, mz + nz * 0.08, s1 - s0 + 0.04, 0.16, 0.18, yaw);
      refuge.pushBox(mx + nx * 0.07, floor0Y + 0.22, mz + nz * 0.07, s1 - s0 + 0.04, 0.44, 0.16, yaw);
    }
  });

  // 底层香槟银灰结构方柱（每 ~9.0m 一跨，避开西南月亮门转角）
  const pilasterAnchors = [];
  forEachRingEdge(ringCore, ({ idx, a, len, tx, tz, nx, nz, yaw }) => {
    const bays = Math.max(1, Math.round(len / 9.0));
    for (let i = 0; i <= bays; i++) {
      if (i === bays && idx < ringCore.length - 1) continue;
      const s = (i / bays) * len;
      const ox = a[0] + tx * s;
      const oz = a[1] + tz * s;
      if (isInMoonGateCornerZone(ox, oz, 1.2)) continue;
      const px = ox - nx * 0.54;
      const pz = oz - nz * 0.54;
      stone.pushBox(px, (baseY + l1TopY + 0.06) * 0.5, pz, 1.12, l1TopY + 0.06 - baseY, 1.06, yaw);
      refuge.pushBox(px, floor0Y + 0.24, pz, 1.24, 0.48, 1.18, yaw);
      cream.pushBox(px, l1TopY - 0.34, pz, 1.24, 0.26, 1.18, yaw);
      pilasterAnchors.push({ x: ox, z: oz, nx, nz, yaw });
    }
  });

  // (C) 2~5 层（主高 24m）香槟暖银灰现代分格商业幕墙（对照 00-user-diwang-real.webp 暖银香槟立面！）
  stone.pushExtrudedPolygon(ringUpperCore, l1TopY, mainRoofY);

  const upperFloors = [
    { y0: gY + 5.60, y1: gY + 10.10 },
    { y0: gY + 10.10, y1: gY + 14.60 },
    { y0: gY + 14.60, y1: gY + 19.20 },
    { y0: gY + 19.20, y1: gY + 24.00 },
  ];

  // 香槟暖银灰与亮白交错水平幕墙分格带
  const spandrelBands = [
    { y0: gY + 5.55, y1: gY + 6.85, mat: 'stone', hasRim: true },
    { y0: gY + 10.02, y1: gY + 11.24, mat: 'silver', hasRim: false },
    { y0: gY + 14.52, y1: gY + 15.80, mat: 'stone', hasRim: true },
    { y0: gY + 19.10, y1: gY + 20.38, mat: 'silver', hasRim: false },
    { y0: gY + 22.75, y1: gY + 24.10, mat: 'stone', hasRim: true },
  ];
  for (const band of spandrelBands) {
    const col = band.mat === 'stone' ? stone : silver;
    col.pushExtrudedPolygon(ringChampagneBand, band.y0, band.y1);
    if (band.hasRim) {
      cream.pushExtrudedPolygon(ringCorniceRim, band.y0 + 0.16, band.y1 - 0.16);
    }
  }

  // 每层水平深灰蓝玻璃窗带与金属分格肋
  for (const fl of upperFloors) {
    const winY0 = fl.y0 + 1.24;
    const winY1 = fl.y1 - 0.88;
    glass.pushExtrudedPolygon(ringUpperGlass, winY0, winY1);

    forEachRingEdge(ringUpperGlass, ({ a, len, tx, tz, nx, nz, yaw }) => {
      const mCount = Math.max(2, Math.round(len / 4.5));
      for (let i = 1; i < mCount; i++) {
        const s = (i / mCount) * len;
        const mx = a[0] + tx * s;
        const mz = a[1] + tz * s;
        if (isInMoonGateCornerZone(mx, mz, 0.8)) continue;
        if (winY1 > EAST_BRIDGE_Y0 - 0.3 && winY0 < EAST_BRIDGE_Y1 + 0.3 && isInEastBridgePortal(mx, mz, 0.6)) {
          continue;
        }
        trim.pushBox(mx + nx * 0.08, (winY0 + winY1) * 0.5, mz + nz * 0.08, 0.11, winY1 - winY0, 0.18, yaw);
      }
    });
  }

  // 2~5 层香槟暖银灰几何立柱分隔块
  for (const p of pilasterAnchors) {
    const inPortal = isInEastBridgePortal(p.x, p.z, 0.9);
    for (const fl of upperFloors) {
      if (inPortal && fl.y1 > EAST_BRIDGE_Y0 - 0.2 && fl.y0 < EAST_BRIDGE_Y1 + 0.2) continue;
      const yLo = fl.y0 + 1.16;
      const yHi = fl.y1 - 0.82;
      stone.pushBox(p.x - p.nx * 0.05, (yLo + yHi) * 0.5, p.z - p.nz * 0.05, 0.94, yHi - yLo, 0.56, p.yaw);
    }
  }

  // (D) 西立面 (X=-726.6) 与南立面 (Z=-775.4) 对照 00-user-diwang-real.webp 精雕香槟银灰实心幕墙块 + 规整 3D 商业广告灯箱框
  const southZ = -775.4;
  const westX = -726.6;

  // 1) 西立面（月亮门西翼以北 X=-726.6, Z∈[-845,-798]）：暖香槟银灰分格商业实墙 + 3 座竖向规整 3D 商广灯箱框（见 00 左侧！）
  stone.pushBox(westX - 0.28, gY + 14.5, -821.0, 0.56, 16.8, 42.0, 0);
  // 浅银灰竖向铝合金分缝装饰框条
  for (let lz = -840.0; lz <= -802.0; lz += 5.4) {
    silver.pushBox(westX - 0.58, gY + 14.5, lz, 0.16, 16.4, 0.26, 0);
  }
  pushCommercialLightbox(bag, westX - 0.56, gY + 7.2, gY + 17.8, -809.0, 7.2, 'west', 'gold');
  pushCommercialLightbox(bag, westX - 0.56, gY + 7.2, gY + 17.8, -821.0, 7.2, 'west', 'red');
  pushCommercialLightbox(bag, westX - 0.56, gY + 7.2, gY + 17.8, -833.0, 7.2, 'west', 'none');

  // 2) 南立面中西段（月亮门南翼以东 X∈[-692,-642]）：香槟银灰大跨度商业实墙 + 规整 3D 竖排商业广告灯箱阵（对照 00 底部正中！）
  silver.pushBox(-667.0, gY + 14.8, southZ + 0.34, 48.0, 17.2, 0.68, 0);
  // 上檐香槟暖金横饰带
  accent.pushBox(-667.0, gY + 22.8, southZ + 0.72, 48.4, 0.48, 0.26, 0);
  // 4 座高低错落规整 3D 商业广告灯箱框（零照片贴图，还原 00 图中丰富的商业灯箱立面节奏！）
  pushCommercialLightbox(bag, -683.5, gY + 7.0, gY + 18.8, southZ + 0.68, 9.2, 'south', 'gold');
  pushCommercialLightbox(bag, -671.5, gY + 7.0, gY + 18.8, southZ + 0.68, 10.2, 'south', 'red');
  pushCommercialLightbox(bag, -659.0, gY + 7.0, gY + 18.8, southZ + 0.68, 10.4, 'south', 'none');
  pushCommercialLightbox(bag, -647.5, gY + 7.0, gY + 16.8, southZ + 0.68, 8.6, 'south', 'gold');

  // 2b) VR 实景对标：南立面中央标志性「梯形外倾深色玻璃中庭主门头」+ 顶部立体红金「W / 地王新天地」商徽（X ≈ -652.0）
  {
    const px = -652.0;
    const pZ = southZ + 1.05;
    // 梯形外挑阶梯式暗色玻璃门斗（底部宽 15.6m 向上收窄至 10.4m，紧贴主墙不侵占前广场）
    for (let st = 0; st < 4; st++) {
      const t = st / 3;
      const sw = 15.6 - t * 5.2;
      const sd = 4.2 - t * 2.2;
      const sy0 = gY + 1.4 + st * 3.0;
      const sy1 = sy0 + 3.05;
      crystalGlass.pushBox(px, (sy0 + sy1) * 0.5, pZ + sd * 0.45, sw - 0.7, sy1 - sy0, sd, 0);
      darkMetal.pushBox(px, sy1 - 0.14, pZ + sd * 0.45, sw, 0.28, sd + 0.16, 0);
      silver.pushBox(px - sw * 0.5, (sy0 + sy1) * 0.5, pZ + sd * 0.45, 0.48, sy1 - sy0, sd + 0.12, 0);
      silver.pushBox(px + sw * 0.5, (sy0 + sy1) * 0.5, pZ + sd * 0.45, 0.48, sy1 - sy0, sd + 0.12, 0);
    }
    // 顶部暖红金色立体「W」商业冠徽
    const wy = gY + 20.6;
    const wz = southZ + 1.15;
    signRed.pushBox(px - 2.2, wy, wz, 0.68, 2.55, 0.44, 0);
    signRed.pushBox(px + 2.2, wy, wz, 0.68, 2.55, 0.44, 0);
    accent.pushBox(px - 0.85, wy - 0.2, wz, 0.62, 2.15, 0.44, 0);
    accent.pushBox(px + 0.85, wy - 0.2, wz, 0.62, 2.15, 0.44, 0);
    signRed.pushBox(px, wy - 1.15, wz, 5.2, 0.56, 0.44, 0);
  }

  // 3) 南立面中段主屏与东商业体块（X∈[-639,-568]）：宽幅现代香槟银灰框体 + 大型 3D LED 主商业屏 + 通高玻璃橱窗
  stone.pushBox(-603.5, gY + 15.0, southZ + 0.36, 68.0, 16.8, 0.72, 0);
  // 中央醒目 3D 矩形 LED 商业屏框架（宽 24m × 高 11.4m，零照片贴图）
  pushCommercialLightbox(bag, -622.0, gY + 7.8, gY + 19.2, southZ + 0.72, 24.0, 'south', 'none');
  // 东侧亮白框深蓝灰通高橱窗与克制红白商饰带
  cream.pushBox(-591.5, gY + 15.2, southZ + 0.76, 26.5, 11.2, 0.26, 0);
  crystalGlass.pushBox(-591.5, gY + 15.2, southZ + 0.90, 24.4, 9.4, 0.14, 0);
  for (let gx = -601.5; gx <= -581.5; gx += 4.0) {
    trim.pushBox(gx, gY + 15.2, southZ + 0.98, 0.12, 9.4, 0.14, 0);
  }
  // 二层水平精致商业门眉饰带
  cream.pushBox(-628.0, gY + 6.18, southZ + 0.54, 118.0, 0.92, 0.34, 0);
  signRed.pushBox(-622.0, gY + 6.18, southZ + 0.74, 32.0, 0.30, 0.16, 0);

  // 4) 南立面底层两座悬挑玻璃入口雨棚（X=-622 & X=-591）
  for (const [entX, entW] of [
    [-622.0, 15.5],
    [-591.5, 13.0],
  ]) {
    const canD = 4.4;
    const canZ0 = southZ - 0.35;
    const canZ1 = southZ + canD;
    const canCz = (canZ0 + canZ1) * 0.5;
    const canY = l1TopY - 0.16;
    cream.pushBox(entX, canY, canZ1 - 0.22, entW, 0.42, 0.44, 0);
    cream.pushBox(entX - entW * 0.5 + 0.20, canY, canCz, 0.40, 0.42, canD, 0);
    cream.pushBox(entX + entW * 0.5 - 0.20, canY, canCz, 0.40, 0.42, canD, 0);
    clearGlass.pushBox(entX, canY + 0.14, canCz, entW - 0.85, 0.10, canD - 0.65, 0);
    for (let rx = entX - entW * 0.36; rx <= entX + entW * 0.36 + 0.01; rx += 2.6) {
      silver.pushBox(rx, canY - 0.04, canCz, 0.14, 0.24, canD - 0.5, 0);
    }
    for (const s of [-1, 1]) {
      const tx = entX + s * (entW * 0.35);
      darkMetal.pushTube([tx, canY + 3.0, southZ + 0.12], [tx, canY + 0.20, canZ1 - 0.40], 0.055, 6);
    }
    darkMetal.pushBox(entX, (floor0Y + gY + 4.35) * 0.5, southZ - 1.30, 6.0, gY + 4.35 - floor0Y, 0.40, 0);
  }

  // 5) 东立面副屏（X = -562.2, Z = -793.5，避让东连廊 Z=-812）
  pushCommercialLightbox(bag, -562.2, gY + 8.6, gY + 18.4, -793.5, 14.5, 'east', 'none');

  // =========================================================================
  // (E) 屋顶形态 1:1 严格对齐 `arcgis-01-diwang-bubugao.jpg` 正射航拍！
  //     ① 西南/中段：分段错落的浅暖香槟色折叠扇面坡屋顶（4 块标志性交叠梯形/三角形折面屋盖！）
  //     ② 北侧与中东侧：流畅弧形白色花池飘带 + 郁郁葱葱屋顶花园绿化带 + 弧形白肋玻璃中庭天窗！
  // =========================================================================
  const roofTop = mainRoofY + 0.10; // +21.90m

  // 屋面整板基座与整圈 100% 实心女儿墙（浅暖香槟 + 亮白压顶）
  silver.pushExtrudedPolygon(ringParapetIn, mainRoofY - 0.05, roofTop);
  stone.pushExtrudedPolygon(ringCore, mainRoofY + 0.02, mainRoofY + 1.15, { holes: [ringParapetIn] });
  cream.pushExtrudedPolygon(offsetPolygonCCW(ringCore, 0.12), mainRoofY + 1.15, mainRoofY + 1.36, {
    holes: [offsetPolygonCCW(ringParapetIn, -0.06)],
  });

  // 1) 四块分段错落浅暖香槟色折叠扇面坡屋顶（精准复刻 arcgis-01 左下至正中标志性交叠扇面屋盖！）
  // 折板 ①：西北角宽幅缓坡香槟折面屋盖（Z∈[-860,-831], X∈[-723,-672]）
  pushFoldedChampagneRoofPlate(
    bag,
    [
      [-723.5, -859.0],
      [-723.5, -831.5],
      [-672.0, -831.5],
      [-686.0, -859.0],
    ],
    roofTop,
    (x, z) => roofTop + 0.95 + ((-831.5 - z) / 27.5) * 1.15 + ((-672.0 - x) / 51.5) * 0.45,
    'z',
    4.6
  );

  // 折板 ②：西中段抬高梯形交叠金属折面屋盖（Z∈[-830,-805], X∈[-723,-656]，高于折板①形成清晰阶梯阴影！）
  pushFoldedChampagneRoofPlate(
    bag,
    [
      [-723.0, -830.2],
      [-723.0, -805.5],
      [-655.0, -805.5],
      [-670.5, -830.2],
    ],
    roofTop,
    (x, z) => roofTop + 1.20 + ((-805.5 - z) / 24.7) * 1.45 + ((-655.0 - x) / 68.0) * 0.50,
    'z',
    4.4
  );

  // 折板 ③：西南扇面梯形折板屋盖（Z∈[-804,-781], X∈[-717,-654]，东斜边与中央大三角屋盖完美咬合！）
  pushFoldedChampagneRoofPlate(
    bag,
    [
      [-717.5, -804.2],
      [-714.5, -782.0],
      [-677.5, -780.5],
      [-654.0, -804.2],
    ],
    roofTop,
    (x, z) => roofTop + 1.05 + ((-781.0 - z) / 23.0) * 1.35 + ((-654.0 - x) / 63.5) * 0.40,
    'z',
    4.4
  );

  // 折板 ④：南中段标志性巨型三角形香槟色折叠坡屋顶（arcgis-01 画面下中极醒目大三角折面屋盖！）
  pushFoldedChampagneRoofPlate(
    bag,
    [
      [-676.0, -779.2],
      [-620.0, -779.2],
      [-646.5, -808.5],
      [-655.5, -808.5],
    ],
    roofTop,
    (x, z) => {
      // 沿南北向中心脊线 X = -649 隆起至 +2.95m，向东西两侧顺坡展开
      const ridgeDrop = Math.min(1, Math.abs(x - -649.0) / 29.0) * 1.15;
      const northBoost = Math.max(0, (-779.2 - z) / 29.3) * 0.85;
      return roofTop + 2.15 - ridgeDrop + northBoost;
    },
    'x',
    4.2
  );

  // 西沿与南沿亮白条形屋面收边光带/天窗（精准呼应 arcgis-01 环绕香槟屋盖的醒目亮白条块！）
  cream.pushAABB(-725.4, roofTop - 0.05, -816.0, -718.6, roofTop + 1.48, -785.0);
  cream.pushAABB(-698.0, roofTop - 0.05, -780.6, -658.0, roofTop + 1.42, -776.2);
  cream.pushAABB(-644.0, roofTop - 0.05, -780.6, -612.0, roofTop + 1.42, -776.2);

  // 2) 北侧与中东侧（紧邻地王公馆塔楼下方）：流畅弧形白色花池飘带 + 郁郁葱葱屋顶花园绿化带 + 弧形玻璃中庭采光天窗！
  // (a) 流畅大弧形白色花池/遮阳飘带（arcgis-01 中上那条极醒目的纯白弯弧飘带！）
  const whiteRibbonPts = [];
  const ribbonSegs = 18;
  for (let i = 0; i <= ribbonSegs; i++) {
    const t = i / ribbonSegs;
    // 二次弧线从 (-662, -856) 经控制点 (-618, -844) 弯弧至 (-592, -818)
    const mt = 1 - t;
    const rx = mt * mt * -662.0 + 2 * mt * t * -618.0 + t * t * -592.0;
    const rz = mt * mt * -856.0 + 2 * mt * t * -844.0 + t * t * -818.0;
    whiteRibbonPts.push([rx, roofTop, rz]);
  }
  // 飘带下方实心白色花池矮墙 + 顶部宽阔流畅白色弧形飘檐（100% 实心封闭双面！）
  sweepSolidProfileAlongPath(cream, whiteRibbonPts, [
    [-1.4, -0.06],
    [1.4, -0.06],
    [1.4, 0.72],
    [-1.4, 0.72],
  ]);
  sweepSolidProfileAlongPath(cream, whiteRibbonPts, [
    [-2.4, 2.55],
    [2.4, 2.55],
    [2.1, 2.95],
    [-2.1, 2.95],
  ]);
  // 白色弧形飘檐支撑圆立柱
  for (let i = 0; i <= ribbonSegs; i += 3) {
    const pt = whiteRibbonPts[i];
    silver.pushCylinder(pt[0], roofTop + 0.68, pt[2], 0.22, 0.18, 1.92, 8);
  }

  // (b) 弧形白色肋条玻璃中庭采光天窗（arcgis-01 花园西侧那条明快白肋弧形采光天窗！）
  const skylightPts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const sx = -636.0 + t * 28.0;
    const sz = -818.0 + t * 24.0 - Math.sin(t * Math.PI) * 3.5;
    skylightPts.push([sx, roofTop, sz]);
  }
  sweepSolidProfileAlongPath(silver, skylightPts, [
    [-4.4, -0.08],
    [4.4, -0.08],
    [4.2, 0.56],
    [-4.2, 0.56],
  ]);
  sweepSolidProfileAlongPath(refuge, skylightPts, [
    [-3.8, 0.50],
    [3.8, 0.50],
    [0, 1.85],
  ]);
  sweepSolidProfileAlongPath(glass, skylightPts, [
    [-4.1, 0.56],
    [4.1, 0.56],
    [1.2, 2.22],
    [-1.2, 2.22],
  ]);
  const skFrames = computePathFrames(skylightPts);
  for (let i = 0; i < skFrames.length; i++) {
    const fr = skFrames[i];
    const pL = [fr.p[0] - fr.r[0] * 4.25, roofTop + 0.58, fr.p[2] - fr.r[2] * 4.25];
    const pR = [fr.p[0] + fr.r[0] * 4.25, roofTop + 0.58, fr.p[2] + fr.r[2] * 4.25];
    const pTop = [fr.p[0], roofTop + 2.32, fr.p[2]];
    cream.pushStrut(pL, pTop, 0.28, 0.28);
    cream.pushStrut(pR, pTop, 0.28, 0.28);
  }

  // (c) 郁郁葱葱屋顶花园绿化平台与错落花台（X∈[-648,-568], Z∈[-845,-783]）
  // 浅色花岗岩屋顶花园漫步平台
  plazaLight.pushExtrudedPolygon(
    ensureCCW([
      [-646.0, -844.0],
      [-644.0, -818.0],
      [-612.0, -783.0],
      [-568.5, -783.0],
      [-568.5, -816.0],
      [-600.0, -842.0],
    ]),
    roofTop - 0.02,
    roofTop + 0.14
  );

  // 5 组流畅几何梯级绿色种植花池（实心浅白池壁 + 有机雕塑深浅翠绿灌木团 + 柔和点缀花簇）
  const gardenBeds = [
    { x0: -644.0, x1: -618.0, z0: -842.0, z1: -826.0 },
    { x0: -616.0, x1: -592.0, z0: -832.0, z1: -814.0 },
    { x0: -610.0, x1: -576.0, z0: -812.0, z1: -796.0 },
    { x0: -604.0, x1: -574.0, z0: -793.5, z1: -784.5 },
    { x0: -642.0, x1: -626.0, z0: -822.0, z1: -810.0 },
  ];
  const botMats = getCbdBotanicalMaterials(materialLib);
  const roofSoil = createCollector();
  const roofDeep = createSmoothBotanicalCollector(0.32);
  const roofBright = createSmoothBotanicalCollector(0.36);
  const roofBlossom = createSmoothBotanicalCollector(0.75);
  for (const gb of gardenBeds) {
    cream.pushAABB(gb.x0, roofTop + 0.08, gb.z0, gb.x1, roofTop + 0.56, gb.z1);
    pushOrganicPlanterFoliage(
      { soil: roofSoil, deep: roofDeep, bright: roofBright, blossom: roofBlossom },
      { x0: gb.x0, x1: gb.x1, z0: gb.z0, z1: gb.z1, baseY: roofTop + 0.14, curbTopY: roofTop + 0.56 },
      { inset: 0.48, includeBlossoms: true, maxRise: 0.68, detail: 'roof' }
    );
  }

  // 输出主楼与屋顶静态网格
  bag.flushToGroup(group, materialLib, {
    cbdBubugaoStone: { name: 'MainMall_ChampagneCladdingAndFoldedRoofs', edgeAngle: 24 },
    cbdBubugaoSilver: { name: 'MainMall_SilverGridPanelsAndRoofSeams', edgeAngle: 26 },
    cbdBubugaoCream: { name: 'MainMall_WhiteCornicesRibbonAndSkylightRibs', edgeAngle: 24 },
    cbdBubugaoAccent: { name: 'MainMall_ChampagneGoldTrim', edgeAngle: 26 },
    cbdDiwangGlass: { name: 'MainMall_RibbonGlazingAndAtriumSkylight', edges: false },
    cbdBubugaoCrystalGlass: { name: 'MainMall_ArcadeAndFeatureGlazing', edges: false },
    cbdDiwangRefuge: { name: 'MainMall_SolidBackingAndClerestoryReveals', edges: false },
    cbdDiwangTrim: { name: 'MainMall_CurtainMullions', edges: false },
    cbdScreenDark: { name: 'MainMall_3DCommercialLightboxes', edges: false },
    cbdSignRed: { name: 'MainMall_RedCommercialAccents', edgeAngle: 26 },
    fqMetalDark: { name: 'MainMall_StorefrontAndLightboxBezels', edges: false },
    cbdPlazaLight: { name: 'MainMall_RoofGardenWalkway', edgeAngle: 28, softEdges: true, walkable: true },
    glass: { name: 'MainMall_EntranceCanopyGlass', edges: false, castShadow: false },
  });

  // 屋顶花园极简低模平滑灌木、种植土与稀疏花簇（castShadow=false 零阴影开销，面数压降 >95%）
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(roofSoil.toGeometry(), 0.65), botMats.soilMulchMat, materialLib, {
      name: 'MainMall_RoofGardenSoil',
      edges: false,
      castShadow: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, roofDeep.toGeometry(), botMats.shrubDeepMat, materialLib, {
      name: 'MainMall_RoofGardenDeepFoliage',
      edges: false,
      castShadow: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, roofBright.toGeometry(), botMats.shrubBrightMat, materialLib, {
      name: 'MainMall_RoofGardenMidFoliage',
      edges: false,
      castShadow: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, roofBlossom.toGeometry(), botMats.blossomCoralMat, materialLib, {
      name: 'MainMall_RoofGardenFlowers',
      edges: false,
      castShadow: false,
      // collision-allow-passthrough: small decorative blossom tufts perched atop solid roof garden shrubs
      obstacle: false,
      walkable: false,
    }),
    { obstacle: false, walkable: false, skipAnimeOutline: true }
  );

  // (F) 屋顶花园郁郁葱葱多层次乔灌木（InstancedMesh 批处理：42 株深浅翠绿乔木覆满东北屋顶花园区！）
  const roofTreeCoords = [
    // 弧形白飘带沿线密植大乔木
    [-642, -839, 1.35], [-635, -837, 1.20], [-628, -835, 1.40], [-622, -833, 1.15],
    [-639, -831, 1.18], [-631, -829, 1.32], [-623, -828, 1.25], [-614, -828, 1.38],
    [-608, -826, 1.22], [-601, -823, 1.35], [-596, -818, 1.28], [-611, -820, 1.16],
    [-604, -817, 1.30], [-598, -813, 1.18], [-591, -810, 1.32], [-585, -808, 1.24],
    [-579, -805, 1.36], [-574, -802, 1.15], [-606, -808, 1.22], [-600, -804, 1.34],
    [-594, -801, 1.18], [-588, -799, 1.28], [-582, -798, 1.22], [-576, -798, 1.16],
    [-601, -790, 1.15], [-594, -789, 1.26], [-587, -788, 1.20], [-580, -789, 1.24],
    [-575, -788, 1.12], [-638, -818, 1.18], [-632, -816, 1.28], [-628, -813, 1.14],
    [-651, -848, 1.25], [-646, -846, 1.18], [-622, -840, 1.22], [-614, -836, 1.30],
    [-605, -831, 1.24], [-589, -814, 1.16], [-582, -810, 1.22], [-573, -808, 1.18],
    [-590, -793, 1.15], [-583, -792, 1.18],
  ];

  const { trunkGeo, crownGeo } = buildRoofGardenTreePrototypes();
  const roofTrunks = [];
  const roofDarkCrowns = [];
  const roofMidCrowns = [];

  roofTreeCoords.forEach(([x, z, s], idx) => {
    const item = {
      x,
      y: roofTop + 0.68,
      z,
      rotY: (idx * 1.37) % (Math.PI * 2),
      sx: s,
      sy: s * (0.92 + (idx % 3) * 0.08),
      sz: s,
    };
    roofTrunks.push(item);
    if (idx % 2 === 0) roofDarkCrowns.push(item);
    else roofMidCrowns.push(item);
  });

  createInstancedProps(trunkGeo, materialLib.get('fqWood'), roofTrunks, 'MainMall_RoofGardenTreeTrunks', { group });
  createInstancedProps(crownGeo, materialLib.get('ybForestDark'), roofDarkCrowns, 'MainMall_RoofGardenDarkCrowns', { group });
  createInstancedProps(crownGeo, materialLib.get('ybForestMid'), roofMidCrowns, 'MainMall_RoofGardenMidCrowns', { group });

  return group;
}

// ---------------------------------------------------------------------------
// 2. BubugaoCrystalCornerWing（1:1 还原 00-user-diwang-real.webp 西南圆弧暗玻璃角 + 巨型香槟银灰「双弧形月亮门大抱翼」！）
// ---------------------------------------------------------------------------

/**
 * 雕塑单片从地面优雅弯弧抱合至屋顶女儿墙的巨型实心香槟银灰弯月弧翼（100% 实心封闭 6 面流线翼片！）。
 * side = 'west'（左侧 `(` 弯月翼）或 'south'（右侧 `)` 弯月翼）。
 */
function pushSculpturalCrescentWing(bag, side, gY, baseY, crownTopY) {
  const stone = bag.get('cbdBubugaoStone');
  const cream = bag.get('cbdBubugaoCream');
  const silver = bag.get('cbdBubugaoSilver');
  const darkMetal = bag.get('fqMetalDark');

  const slices = 18;
  const isWest = side === 'west';

  // 圆弧转角范围：ang = PI（正西）到 ang = PI*0.5（正南）
  // West wing 位于西侧（ang ≈ 0.87*PI -> 0.99*PI -> 0.85*PI，形成向左凸出的巨大 `(` 弯月抱弧！）
  // South wing 位于南侧（ang ≈ 0.63*PI -> 0.51*PI -> 0.65*PI，形成向右凸出的巨大 `)` 弯月抱弧！）
  const sampleWingSlice = (t) => {
    const y = baseY + t * (crownTopY - baseY);
    // 弯月拱腹函数：底端 t=0 贴近暗玻璃转角门侧，中腰 t=0.5 优雅向外弯弧敞开，顶端 t=1.0 再次向中轴抱合收拢！
    const belly = Math.sin(t * Math.PI);
    const topMerge = Math.pow(t, 2.2);

    const ang = isWest
      ? Math.PI * (0.86 + 0.145 * belly - 0.03 * topMerge)
      : Math.PI * (0.64 - 0.145 * belly + 0.03 * topMerge);

    // 径向微外凸（使巨型弯月弧翼比圆弧暗玻璃幕墙骄傲地向外挑出 2.6m！）
    const rCenter = CORNER_R + 0.95 + 1.35 * Math.sin(t * Math.PI * 0.92);
    // 翼片切向宽厚（中腰宽达 4.4m，上下优雅收尖至 2.2m，极具雕塑张力！）
    const halfTangW = 1.15 + 1.10 * belly + 0.35 * topMerge;
    // 径向翼片厚度（1.7m 厚实建筑体块，绝不单薄！）
    const halfRadT = 0.78 + 0.32 * belly;

    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    // 径向单位外向量 (ca, sa)，切向单位向量 (-sa, ca)
    const cx = CORNER_CX + ca * rCenter;
    const cz = CORNER_CZ + sa * rCenter;
    const tx = -sa;
    const tz = ca;

    // 6 点切角机翼断面（严格逆时针顺序，围绕 (cx, cz) 在水平面展开）
    // 外立面微鼓，内缘贴紧圆弧暗玻璃幕墙形成利落阴角！
    const localPts = [
      [-halfRadT, -halfTangW * 0.72], // 0: 内后
      [halfRadT * 0.65, -halfTangW],  // 1: 外侧角 A
      [halfRadT, -halfTangW * 0.35],  // 2: 外正棱 A
      [halfRadT, halfTangW * 0.35],   // 3: 外正棱 B
      [halfRadT * 0.65, halfTangW],   // 4: 外侧角 B
      [-halfRadT, halfTangW * 0.72],  // 5: 内前
    ];

    const worldRing = localPts.map(([dr, dt]) => [
      cx + ca * dr + tx * dt,
      y,
      cz + sa * dr + tz * dt,
    ]);
    return { y, cx, cz, ca, sa, tx, tz, halfRadT, halfTangW, ring: worldRing };
  };

  const rings = [];
  for (let i = 0; i <= slices; i++) {
    rings.push(sampleWingSlice(i / slices));
  }

  // 逐层缝合 100% 实心封闭弯月雕塑翼体
  for (let i = 0; i < slices; i++) {
    const rA = rings[i];
    const rB = rings[i + 1];
    const m = rA.ring.length;
    const midCx = (rA.cx + rB.cx) * 0.5;
    const midCz = (rA.cz + rB.cz) * 0.5;

    for (let k = 0; k < m; k++) {
      const kn = (k + 1) % m;
      const a0 = rA.ring[k];
      const a1 = rA.ring[kn];
      const b1 = rB.ring[kn];
      const b0 = rB.ring[k];
      const fx = (a0[0] + a1[0] + b0[0] + b1[0]) * 0.25 - midCx;
      const fz = (a0[2] + a1[2] + b0[2] + b1[2]) * 0.25 - midCz;
      stone.pushQuad(a0, a1, b1, b0, [fx, 0, fz]);
    }
  }

  // 封盖底面与顶面（100% 水密闭合！）
  const capRing = (slice, normalY) => {
    const cPt = [slice.cx, slice.y, slice.cz];
    const m = slice.ring.length;
    for (let k = 0; k < m; k++) {
      const kn = (k + 1) % m;
      stone.pushTri(cPt, slice.ring[k], slice.ring[kn], [0, normalY, 0]);
    }
  };
  capRing(rings[0], -1);
  capRing(rings[slices], 1);

  // 沿弯月翼最外棱加设一道锐利亮白高光折边脊线与暗灰内勾边（对照 00 图中弯月翼犀利的立体金属高光！）
  const outerSpinePts = rings.map((r) => [
    r.cx + r.ca * (r.halfRadT + 0.08),
    r.y,
    r.cz + r.sa * (r.halfRadT + 0.08),
  ]);
  const innerRimEdge = isWest ? 1 : 4; // 朝向中央暗玻璃月亮门一侧的锋利折角线
  const innerSpinePts = rings.map((r) => {
    const p = r.ring[innerRimEdge];
    return [p[0] + r.ca * 0.08, p[1], p[2] + r.sa * 0.08];
  });
  cream.pushPolylineTube(outerSpinePts, 0.24, 6);
  silver.pushPolylineTube(innerSpinePts, 0.16, 6);

  // 弯月翼外表面 4 道精致水平铝板分格暗缝环（呼应 2~5 层楼层线，质感极真！）
  for (const frac of [0.24, 0.44, 0.64, 0.84]) {
    const idx = Math.round(frac * slices);
    const r = rings[idx];
    for (let k = 1; k <= 3; k++) {
      const p0 = r.ring[k];
      const p1 = r.ring[k + 1];
      darkMetal.pushStrut(
        [p0[0] + r.ca * 0.06, p0[1], p0[2] + r.sa * 0.06],
        [p1[0] + r.ca * 0.06, p1[1], p1[2] + r.sa * 0.06],
        0.08,
        0.10
      );
    }
  }
}

function buildCrystalCornerWingGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'BubugaoCrystalCornerWing';

  const bag = createCollectorBag();
  const stone = bag.get('cbdBubugaoStone');
  const silver = bag.get('cbdBubugaoSilver');
  const cream = bag.get('cbdBubugaoCream');
  const accent = bag.get('cbdBubugaoAccent');
  const crystalGlass = bag.get('cbdBubugaoCrystalGlass');
  const refuge = bag.get('cbdDiwangRefuge');
  const screenDark = bag.get('cbdScreenDark');
  const signRed = bag.get('cbdSignRed');
  const darkMetal = bag.get('fqMetalDark');
  const plazaWarm = bag.get('cbdPlazaWarm');
  const clearGlass = bag.get('glass');

  const gY = datums.groundY;          // -2.20m
  const baseY = gY - 1.20;            // -3.40m 基底深埋
  const paveY = gY + 0.16;            // -2.04m 前场铺装标高
  const entryY = gY + 0.56;           // -1.64m 入口大堂门槛（3 级花岗岩台阶）
  const l1TopY = gY + 5.60;           // +3.40m 底层入口雨棚标高
  const mainRoofY = gY + 24.00;       // +21.80m 主楼屋面标高
  const crownTopY = mainRoofY + 1.48; // +23.28m 月亮门顶部抱合冠檐

  // =========================================================================
  // (A) 西南圆弧转角暗玻璃主入口幕墙体（100% 实心封闭扇形弧鼓，深咬入主楼零露缝！）
  // =========================================================================
  const makeCornerDrumRing = (radius, segs = 20) => {
    const pts = [];
    // 从正南 ang = PI/2 顺弧扫至正西 ang = PI（+Z 朝南，-X 朝西）
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * 0.5 + (i / segs) * (Math.PI * 0.5);
      pts.push([CORNER_CX + Math.cos(a) * radius, CORNER_CZ + Math.sin(a) * radius]);
    }
    // 闭合进主楼内部（深入主楼内部 2.5m，100% 杜绝缝隙）
    pts.push([CORNER_CX - radius, CORNER_CZ - 2.5]);
    pts.push([CORNER_CX + 2.5, CORNER_CZ - 2.5]);
    pts.push([CORNER_CX + 2.5, CORNER_CZ + radius]);
    return ensureCCW(pts);
  };

  // 1) 深埋实心弧形台基（-3.40m -> entryY）
  silver.pushExtrudedPolygon(makeCornerDrumRing(CORNER_R + 0.65, 22), baseY, entryY);

  // 2) 内部实心深色核心墙（内退 0.55m，360° 绝对零透空穿帮）
  refuge.pushExtrudedPolygon(makeCornerDrumRing(CORNER_R - 0.55, 22), baseY, mainRoofY + 0.15);

  // 3) 标志性深暗色圆弧玻璃幕墙（从入口台基直冲屋顶檐口，与双侧香槟弯月翼形成强烈明暗雕塑对比！）
  crystalGlass.pushExtrudedPolygon(makeCornerDrumRing(CORNER_R, 24), entryY + 0.04, mainRoofY - 0.10);

  // 4) 圆弧暗玻璃幕墙精致纵横网格框肋（水平楼层暗金属横梁 + 径向细密竖挺，复刻 00 图中沉稳利落的暗玻璃转角格网！）
  const cornerMullions = 14;
  for (let i = 1; i < cornerMullions; i++) {
    const a = Math.PI * 0.5 + (i / cornerMullions) * (Math.PI * 0.5);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const rx = CORNER_CX + ca * (CORNER_R + 0.12);
    const rz = CORNER_CZ + sa * (CORNER_R + 0.12);
    const yaw = Math.atan2(ca, sa);
    darkMetal.pushBox(rx, (entryY + mainRoofY) * 0.5, rz, 0.16, mainRoofY - entryY - 0.2, 0.30, yaw);
  }
  // 4 道圆弧水平结构环梁（对齐 2~5 层标高）
  const arcSegs = 20;
  for (const ry of [gY + 5.60, gY + 10.10, gY + 14.60, gY + 19.20]) {
    const beamPts = [];
    for (let i = 0; i <= arcSegs; i++) {
      const a = Math.PI * 0.5 + (i / arcSegs) * (Math.PI * 0.5);
      beamPts.push([CORNER_CX + Math.cos(a) * (CORNER_R + 0.18), ry, CORNER_CZ + Math.sin(a) * (CORNER_R + 0.18)]);
    }
    darkMetal.pushPolylineTube(beamPts, 0.16, 6);
  }

  // 5) 暗玻璃转角中轴精致竖向 3D 商业标识光带框（对照 00 图中西南圆弧暗玻璃内的克制品牌灯箱阵，零贴图！）
  for (const angFrac of [0.38, 0.50, 0.62]) {
    const a = Math.PI * 0.5 + angFrac * (Math.PI * 0.5);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const sx = CORNER_CX + ca * (CORNER_R + 0.26);
    const sz = CORNER_CZ + sa * (CORNER_R + 0.26);
    const yaw = Math.atan2(ca, sa);
    // 规整暗框 + 精致银白/红金几何横条
    screenDark.pushBox(sx, gY + 13.5, sz, 2.45, 11.8, 0.24, yaw);
    cream.pushBox(sx + ca * 0.14, gY + 18.6, sz + sa * 0.14, 2.25, 0.36, 0.14, yaw);
    if (angFrac === 0.50) {
      signRed.pushBox(sx + ca * 0.14, gY + 16.4, sz + sa * 0.14, 1.95, 0.65, 0.14, yaw);
      accent.pushBox(sx + ca * 0.14, gY + 12.2, sz + sa * 0.14, 1.80, 0.42, 0.14, yaw);
    } else {
      silver.pushBox(sx + ca * 0.14, gY + 14.5, sz + sa * 0.14, 1.85, 0.34, 0.14, yaw);
    }
  }

  // 6) 圆弧顶部连续香槟暖银灰冠檐与实心封闭屋面（承接两侧弯月弧翼顶部完美合龙！）
  stone.pushExtrudedPolygon(makeCornerDrumRing(CORNER_R + 1.15, 24), mainRoofY - 0.15, crownTopY - 0.22);
  cream.pushExtrudedPolygon(makeCornerDrumRing(CORNER_R + 1.42, 24), crownTopY - 0.22, crownTopY + 0.06);
  // 顶部实心退进女儿墙（保证航拍视角下西南角屋顶与香槟折板 100% 闭合无穿帮）
  silver.pushExtrudedPolygon(makeCornerDrumRing(CORNER_R - 0.35, 20), crownTopY - 0.20, crownTopY + 0.08);

  // =========================================================================
  // (B) 标志性「双弧形月亮门大抱翼」（00-user-diwang-real.webp 核心灵魂！）
  //     左侧 West Crescent Wing `(` 与右侧 South Crescent Wing `)` 从地面优雅弯弧抱合至顶冠！
  // =========================================================================
  pushSculpturalCrescentWing(bag, 'west', gY, baseY, crownTopY);
  pushSculpturalCrescentWing(bag, 'south', gY, baseY, crownTopY);

  // =========================================================================
  // (C) 底层西南圆弧主入口门廊、悬挑弧形玻璃雨棚与宽阔入口大台阶（严守 Z <= -766 零侵路！）
  // =========================================================================
  // 中轴 SW 45° 主入口玻璃双门套与旋转门鼓
  const swAng = Math.PI * 0.75;
  const swCa = Math.cos(swAng);
  const swSa = Math.sin(swAng);
  const swYaw = Math.atan2(swCa, swSa);
  const doorX = CORNER_CX + swCa * (CORNER_R + 0.12);
  const doorZ = CORNER_CZ + swSa * (CORNER_R + 0.12);
  darkMetal.pushBox(doorX, (entryY + l1TopY - 0.25) * 0.5, doorZ, 8.6, l1TopY - entryY - 0.30, 0.56, swYaw);
  darkMetal.pushCylinder(doorX + swCa * 0.55, entryY, doorZ + swSa * 0.55, 1.85, 1.85, 3.55, 14);
  silver.pushCylinder(doorX + swCa * 0.55, entryY + 3.52, doorZ + swSa * 0.55, 1.98, 1.98, 0.32, 14);

  // 优雅悬挑曲面玻璃入口雨棚（沿 SW 主入口弧度扫掠 100% 实心厚框架 + 玻璃采光顶）
  const canPts = [];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (0.63 + (i / 10) * 0.24);
    canPts.push([CORNER_CX + Math.cos(a) * (CORNER_R + 2.45), l1TopY - 0.10, CORNER_CZ + Math.sin(a) * (CORNER_R + 2.45)]);
  }
  sweepSolidProfileAlongPath(cream, canPts, [
    [-2.55, -0.22],
    [2.55, -0.22],
    [2.65, 0.20],
    [-2.45, 0.20],
  ]);
  sweepSolidProfileAlongPath(clearGlass, canPts, [
    [-2.10, 0.16],
    [2.10, 0.16],
    [2.10, 0.28],
    [-2.10, 0.28],
  ]);
  // 4 根斜拉不锈钢拉杆锚入暗玻璃幕墙
  for (const aFrac of [0.66, 0.72, 0.78, 0.84]) {
    const a = Math.PI * aFrac;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    darkMetal.pushTube(
      [CORNER_CX + ca * (CORNER_R + 0.18), l1TopY + 3.45, CORNER_CZ + sa * (CORNER_R + 0.18)],
      [CORNER_CX + ca * (CORNER_R + 4.45), l1TopY + 0.14, CORNER_CZ + sa * (CORNER_R + 4.45)],
      0.06,
      6
    );
  }

  // 西南主入口 3 级实心花岗岩大台阶（面向 SW 45° 主街角，顺畅接入前场铺装 -2.04m）
  buildStairFlight(plazaWarm, {
    start: [CORNER_CX + swCa * (CORNER_R + 3.6), CORNER_CZ + swSa * (CORNER_R + 3.6)],
    end: [CORNER_CX + swCa * (CORNER_R + 0.6), CORNER_CZ + swSa * (CORNER_R + 0.6)],
    y0: paveY,
    y1: entryY,
    width: 14.0,
    stepCount: 3,
    solidBase: true,
    baseY: gY - 0.35,
    cheekWidth: 0.56,
    cheekHeight: 0.20,
  });

  bag.flushToGroup(group, materialLib, {
    cbdBubugaoStone: { name: 'MoonGateCorner_ChampagneCrescentWings', edgeAngle: 22 },
    cbdBubugaoSilver: { name: 'MoonGateCorner_PlinthAndInnerTrim', edgeAngle: 24 },
    cbdBubugaoCream: { name: 'MoonGateCorner_HighlightSpinesAndCanopy', edgeAngle: 22 },
    cbdBubugaoAccent: { name: 'MoonGateCorner_WarmGoldSignAccents', edgeAngle: 26 },
    cbdBubugaoCrystalGlass: { name: 'MoonGateCorner_CurvedDarkGlassFacade', edges: false },
    cbdDiwangRefuge: { name: 'MoonGateCorner_SolidInnerBacking', edges: false },
    cbdScreenDark: { name: 'MoonGateCorner_CommercialSignPanels', edges: false },
    cbdSignRed: { name: 'MoonGateCorner_RedSignAccents', edgeAngle: 26 },
    fqMetalDark: { name: 'MoonGateCorner_CurtainGridAndDoors', edges: false },
    cbdPlazaWarm: { name: 'MoonGateCorner_EntranceGraniteSteps', edgeAngle: 26 },
    glass: { name: 'MoonGateCorner_CanopyGlassPanels', edges: false, castShadow: false },
  });

  return group;
}

// ---------------------------------------------------------------------------
// 3. BubugaoSkybridges（东侧 2F 玻璃连廊 + 严格对齐 arcgis-01/02 的 34m 宽阔商业景观天桥广场！）
// ---------------------------------------------------------------------------

/**
 * 东侧二层玻璃连廊（跨 X∈[-562.2,-541.5], Z=-812.0, y=+10.5..+15.2m，两端深插 0.6m 严密咬合步步高与地王西裙房）
 */
function appendEastDiwangSkybridge(bag) {
  const stone = bag.get('cbdBubugaoStone');
  const silver = bag.get('cbdBubugaoSilver');
  const cream = bag.get('cbdBubugaoCream');
  const glass = bag.get('cbdDiwangGlass');
  const refuge = bag.get('cbdDiwangRefuge');
  const trim = bag.get('cbdDiwangTrim');
  const darkMetal = bag.get('fqMetalDark');
  const plazaLight = bag.get('cbdPlazaLight');

  const xMin = EAST_BRIDGE_X0 - EAST_BRIDGE_EMBED; // -562.8
  const xMax = EAST_BRIDGE_X1 + EAST_BRIDGE_EMBED; // -540.9
  const spanLen = xMax - xMin;
  const midX = (xMin + xMax) * 0.5;
  const cz = EAST_BRIDGE_CZ;
  const halfW = EAST_BRIDGE_W * 0.5;

  const yBot = EAST_BRIDGE_Y0;
  const deckTopY = yBot + 0.62;
  const roofBotY = EAST_BRIDGE_Y1 - 0.52;
  const yTop = EAST_BRIDGE_Y1;

  // 实心底板与顶板结构箱梁（香槟银灰配色无缝融入步步高与地王）
  silver.pushAABB(xMin, yBot, cz - halfW, xMax, deckTopY, cz + halfW);
  plazaLight.pushAABB(xMin + 0.1, deckTopY, cz - halfW + 0.45, xMax - 0.1, deckTopY + 0.05, cz + halfW - 0.45);
  for (const dz of [-halfW + 0.95, halfW - 0.95]) {
    refuge.pushAABB(xMin + 0.2, yBot - 0.22, cz + dz - 0.24, xMax - 0.2, yBot + 0.02, cz + dz + 0.24);
  }
  for (let rx = EAST_BRIDGE_X0 + 1.8; rx <= EAST_BRIDGE_X1 - 1.5; rx += 3.2) {
    refuge.pushBox(rx, yBot - 0.11, cz, 0.22, 0.22, EAST_BRIDGE_W - 1.6, 0);
  }

  cream.pushAABB(xMin, roofBotY, cz - halfW - 0.12, xMax, yTop, cz + halfW + 0.12);
  stone.pushAABB(xMin + 0.15, yTop, cz - halfW + 0.28, xMax - 0.15, yTop + 0.14, cz + halfW - 0.28);

  const glassH = roofBotY - deckTopY;
  const glassCy = (deckTopY + roofBotY) * 0.5;
  for (const side of [-1, 1]) {
    glass.pushBox(midX, glassCy, cz + side * (halfW - 0.26), spanLen - 0.2, glassH, 0.14, 0);
  }

  const bays = 8;
  const xSpan0 = EAST_BRIDGE_X0 - 0.10;
  const xSpan1 = EAST_BRIDGE_X1 + 0.10;
  const bayLen = (xSpan1 - xSpan0) / bays;
  const chordBotY = deckTopY + 0.08;
  const chordTopY = roofBotY - 0.08;

  for (const side of [-1, 1]) {
    const trussZ = cz + side * (halfW - 0.06);
    trim.pushBox(midX, chordBotY, trussZ, spanLen - 0.1, 0.22, 0.22, 0);
    trim.pushBox(midX, chordTopY, trussZ, spanLen - 0.1, 0.22, 0.22, 0);
    for (let i = 0; i <= bays; i++) {
      const bx = xSpan0 + i * bayLen;
      trim.pushBox(bx, glassCy, trussZ, 0.18, chordTopY - chordBotY, 0.22, 0);
      if (i < bays) {
        const bxNext = xSpan0 + (i + 1) * bayLen;
        const pBotA = [bx, chordBotY, trussZ];
        const pTopA = [bx, chordTopY, trussZ];
        const pBotB = [bxNext, chordBotY, trussZ];
        const pTopB = [bxNext, chordTopY, trussZ];
        if (i % 2 === 0) {
          trim.pushStrut(pBotA, pTopB, 0.15, 0.18);
          darkMetal.pushStrut(pTopA, pBotB, 0.09, 0.11);
        } else {
          trim.pushStrut(pTopA, pBotB, 0.15, 0.18);
          darkMetal.pushStrut(pBotA, pTopB, 0.09, 0.11);
        }
      }
    }
    const railZ = cz + side * (halfW - 0.54);
    buildRailingRun(darkMetal, [[xMin + 0.3, railZ], [xMax - 0.3, railZ]], deckTopY + 0.04, {
      height: 1.05,
      bars: 2,
      postSpacing: 2.6,
      railRadius: 0.028,
      topRailRadius: 0.038,
      postRadius: 0.032,
    });
  }

  for (const dockX of [EAST_BRIDGE_X0, EAST_BRIDGE_X1]) {
    const collarDepth = dockX === EAST_BRIDGE_X0 ? 1.48 : 1.32;
    const collarH = yTop - yBot + 0.85;
    const collarCy = (yBot + yTop) * 0.5;
    for (const side of [-1, 1]) {
      stone.pushBox(dockX, collarCy, cz + side * (halfW + 0.38), collarDepth, collarH, 0.82, 0);
    }
    stone.pushBox(dockX, yTop + 0.26, cz, collarDepth + 0.04, 0.56, EAST_BRIDGE_W + 1.60, 0);
    stone.pushBox(dockX, yBot - 0.22, cz, collarDepth + 0.04, 0.52, EAST_BRIDGE_W + 1.60, 0);
    cream.pushBox(dockX, yTop + 0.52, cz, collarDepth + 0.12, 0.14, EAST_BRIDGE_W + 1.72, 0);
    const dirToMid = dockX < midX ? 1 : -1;
    for (const dz of [-halfW + 0.95, halfW - 0.95]) {
      darkMetal.pushStrut(
        [dockX - dirToMid * 0.25, yBot - 1.55, cz + dz],
        [dockX + dirToMid * 1.45, yBot - 0.10, cz + dz],
        0.34,
        0.36
      );
    }
  }
}

/**
 * 辅助压入一座桥面白色条形轻商业廊亭/遮阳棚（100% 实心双面白色平顶棚 + 内退玻璃轻商业亭 + 细白钢柱）
 */
function pushBridgeCommercialPavilion(bag, cx, cz, w, d, deckY, yaw = 0) {
  const white = bag.get('bridgeTowerWhite');
  const silver = bag.get('cbdBubugaoSilver');
  const crystalGlass = bag.get('cbdBubugaoCrystalGlass');
  const refuge = bag.get('cbdDiwangRefuge');
  const darkMetal = bag.get('fqMetalDark');

  const roofBotY = deckY + 3.25;
  const roofTopY = deckY + 3.72; // 100% 实心厚 0.47m 双面白色顶棚，绝不透空！
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const toW = (lx, lz) => [cx + lx * cosY + lz * sinY, cz - lx * sinY + lz * cosY];

  // 1) 轻盈实心纯白悬挑平板顶棚（四周挑出 0.55m，正射航拍呈现 arcgis-01 标志性洁白条形廊亭！）
  white.pushBox(cx, (roofBotY + roofTopY) * 0.5, cz, w + 1.10, roofTopY - roofBotY, d + 1.10, yaw);
  silver.pushBox(cx, roofTopY + 0.05, cz, w + 0.55, 0.10, d + 0.55, yaw);

  // 2) 内退实心轻商业玻璃亭体（留足两头遮阳灰空间，零单面墙！）
  const { coreW, coreD } = pavilionCore(w, d);
  refuge.pushBox(cx, (deckY + roofBotY) * 0.5, cz, coreW - 0.36, roofBotY - deckY, coreD - 0.36, yaw);
  crystalGlass.pushBox(cx, (deckY + 0.12 + roofBotY) * 0.5, cz, coreW, roofBotY - deckY - 0.12, coreD, yaw);
  darkMetal.pushBox(cx, deckY + 0.14, cz, coreW + 0.08, 0.28, coreD + 0.08, yaw);

  // 3) 四角及长边纤细白色钢柱支撑挑檐
  for (const lx of [-w * 0.48, w * 0.48]) {
    // 两幅画之间留一根中柱。面向道路的外侧仍按原有间距支撑。
    const exhibition = (cx < -551.5 && lx > 0) || (cx > -551.5 && lx < 0);
    const zCount = exhibition ? 2 : Math.max(2, Math.round(d / 4.5));
    for (let i = 0; i <= zCount; i++) {
      const lz = -d * 0.48 + (i / zCount) * (d * 0.96);
      const [px, pz] = toW(lx, lz);
      white.pushBox(px, (deckY + roofBotY) * 0.5, pz, 0.22, roofBotY - deckY, 0.22, yaw);
    }
  }
}

/**
 * 跨广场路宽阔商业景观天桥广场（严格对齐 arcgis-01 & arcgis-02！）
 * - 总宽 ~34m（X ∈ [-570, -534], Z ∈ [-758.5, -708.5]，西沿略微优美弧收，东沿规整平直！）
 * - 桥底严格 yBottom = +4.10m（距广场路沥青顶 -2.012m 净空 6.112m >= 6.0m，零车行道侵入！）
 * - 中央分隔带 Z = -732.0 设 3 座纤细白色 V 形雕塑中墩（完全避开南北车道）
 * - 东西两侧排布简洁白色条形轻商业廊亭/遮阳棚，中央开阔景观漫步广场
 * - 南端桥台（Z ∈ [-724, -708.5]）设标志性圆形石材拼花中庭 + 18m 宽阔礼仪大踏步顺接入人民广场北端 (-2.04m)
 * - 北端桥台（Z = -758.5）设双路宽阔石阶顺接入步步高东前场与中央礼仪广场通道（零侵占广场路、零撞地王棕榈树！）
 */
function appendWideCommercialPlazaSkybridge(bag, datums, smoothCols) {
  const white = bag.get('bridgeTowerWhite');
  const cream = bag.get('cbdBubugaoCream');
  const silver = bag.get('cbdBubugaoSilver');
  const plazaLight = bag.get('cbdPlazaLight');
  const plazaWarm = bag.get('cbdPlazaWarm');
  const foliageDark = smoothCols.deep;
  const foliageMid = smoothCols.bright;
  const flower = smoothCols.blossom;
  const darkMetal = bag.get('fqMetalDark');
  const clearGlass = bag.get('glass');

  const gY = datums.groundY; // -2.20m
  const sqY = datums.sqY;    // -2.04m
  const yBot = PLAZA_BRIDGE_Y_BOT;   // +4.10m
  const yDeck = PLAZA_BRIDGE_Y_DECK; // +4.85m
  const yRail = PLAZA_BRIDGE_Y_RAIL; // +6.02m

  // (A) 宽阔商业天桥主体平面轮廓（100% 对照 arcgis-01 & arcgis-02：东侧沿 X=-535.0 平直，西侧自北 -571.5 优雅弧收至南 -567.0）
  const deckTopRing = ensureCCW([
    [-571.5, PLAZA_BRIDGE_Z_NORTH], // NW（衔接步步高东南角前场）
    [-569.6, -746.0],               // W 弧段 1
    [-568.0, -733.0],               // W 弧段 2（跨广场路中段）
    [-567.2, -720.0],               // W 弧段 3
    [-567.0, PLAZA_BRIDGE_Z_SOUTH], // SW（对接人民广场北口西翼）
    [-535.0, PLAZA_BRIDGE_Z_SOUTH], // SE（对接人民广场北口东翼）
    [-535.0, PLAZA_BRIDGE_Z_NORTH], // NE（对接步步高-地王通道东缘，不越界侵占树阵）
  ]);

  // 桥底略内缩 0.75m 形成雕塑感白色倒梯形斜腹箱梁（yBottom 严守 +4.10m，净空 6.112m >= 6.0m！）
  const deckBotRing = offsetPolygonCCW(deckTopRing, -0.75);
  white.pushPrism(deckBotRing, yBot, deckTopRing, yDeck);

  // 桥面浅色花岗岩商业广场主铺装（高于箱梁顶 +0.05m，内缩 0.50m 杜绝边缘闪面）
  const paveRing = offsetPolygonCCW(deckTopRing, -0.50);
  plazaLight.pushExtrudedPolygon(paveRing, yDeck - 0.01, yDeck + 0.05);
  const paveTop = yDeck + 0.05;

  // 桥面东西纵贯暖砂岩石材几何拼花引导带（微凸 +0.025m 零闪面，呼应人民广场北轴）
  for (const bx of [-560.2, -551.5, -542.8]) {
    plazaWarm.pushAABB(bx - 0.55, paveTop - 0.01, -756.5, bx + 0.55, paveTop + 0.025, -724.5);
  }
  for (const bz of [-750.0, -738.0, -726.0]) {
    plazaWarm.pushAABB(-566.0, paveTop - 0.01, bz - 0.50, -536.8, paveTop + 0.025, bz + 0.50);
  }

  // (B) 桥面东西两侧简洁白色流线实心栏板 + 通透安全玻璃护栏（+4.85..+6.02m）
  const westEdgePts = [
    [-571.2, PLAZA_BRIDGE_Z_NORTH],
    [-569.3, -746.0],
    [-567.7, -733.0],
    [-566.9, -720.0],
    [-566.7, PLAZA_BRIDGE_Z_SOUTH],
  ].map(([x, z]) => [x, 0, z]);
  const eastEdgePts = [
    [-535.3, PLAZA_BRIDGE_Z_NORTH],
    [-535.3, PLAZA_BRIDGE_Z_SOUTH],
  ].map(([x, z]) => [x, 0, z]);

  for (const edgePts of [westEdgePts, eastEdgePts]) {
    sweepSolidProfileAlongPath(white, edgePts, [
      [-0.22, yDeck - 0.04],
      [0.22, yDeck - 0.04],
      [0.22, yDeck + 0.54],
      [-0.22, yDeck + 0.54],
    ]);
    sweepSolidProfileAlongPath(clearGlass, edgePts, [
      [-0.05, yDeck + 0.54],
      [0.05, yDeck + 0.54],
      [0.05, yRail - 0.08],
      [-0.05, yRail - 0.08],
    ]);
    sweepSolidProfileAlongPath(cream, edgePts, [
      [-0.14, yRail - 0.08],
      [0.14, yRail - 0.08],
      [0.14, yRail + 0.04],
      [-0.14, yRail + 0.04],
    ]);
  }

  // 南北端两侧非楼梯口处的白色封边栏板（留出中央 18m 南大踏步口与北口双梯道口）
  for (const [x0, x1] of [[-566.7, -560.6], [-542.4, -535.3]]) {
    white.pushAABB(x0, yDeck - 0.04, PLAZA_BRIDGE_Z_SOUTH - 0.42, x1, yDeck + 0.54, PLAZA_BRIDGE_Z_SOUTH);
    clearGlass.pushAABB(x0 + 0.1, yDeck + 0.54, PLAZA_BRIDGE_Z_SOUTH - 0.26, x1 - 0.1, yRail - 0.08, PLAZA_BRIDGE_Z_SOUTH - 0.16);
    cream.pushAABB(x0, yRail - 0.08, PLAZA_BRIDGE_Z_SOUTH - 0.34, x1, yRail + 0.04, PLAZA_BRIDGE_Z_SOUTH - 0.08);
  }
  for (const [x0, x1] of [[-543.5, -535.3]]) {
    white.pushAABB(x0, yDeck - 0.04, PLAZA_BRIDGE_Z_NORTH, x1, yDeck + 0.54, PLAZA_BRIDGE_Z_NORTH + 0.42);
    clearGlass.pushAABB(x0 + 0.1, yDeck + 0.54, PLAZA_BRIDGE_Z_NORTH + 0.16, x1 - 0.1, yRail - 0.08, PLAZA_BRIDGE_Z_NORTH + 0.26);
    cream.pushAABB(x0, yRail - 0.08, PLAZA_BRIDGE_Z_NORTH + 0.08, x1, yRail + 0.04, PLAZA_BRIDGE_Z_NORTH + 0.34);
  }

  // (C) 桥面东西两侧标志性白色条形轻商业廊亭/遮阳棚（1:1 复刻 arcgis-01 & arcgis-02 中桥面两侧洁白条形轻建筑！）
  for (const [x, z, w, d, yaw] of BRIDGE_PAVILIONS) {
    pushBridgeCommercialPavilion(bag, x, z, w, d, paveTop, yaw);
  }

  // 桥面中北景观步行廊内两座精致长条绿化花台坐凳（有机多瓣日漫灌木 + 柔和碎花簇 + 实心防陷膝碰撞）
  const bridgeSoil = bag.get('cbdBridgeSoil');
  const bridgeWalkCap = bag.get('cbdBridgeWalkCap');
  for (const px of [-555.5, -547.5]) {
    cream.pushAABB(px - 1.35, paveTop, -749.5, px + 1.35, paveTop + 0.48, -735.5);
    pushOrganicPlanterFoliage(
      { soil: bridgeSoil, deep: foliageDark, bright: foliageMid, blossom: flower, walkCap: bridgeWalkCap },
      { x0: px - 1.35, x1: px + 1.35, z0: -749.5, z1: -735.5, baseY: paveTop, curbTopY: paveTop + 0.48 },
      { inset: 0.28, includeBlossoms: true, maxRise: 0.90 }
    );
  }

  // (D) 南端桥台标志性「圆形石材拼花中庭」（center (-551.5, -716.0), R = 7.4m — 1:1 复刻 arcgis-01 & arcgis-02 底部清晰圆环！）
  const atrCx = -551.5;
  const atrCz = -716.0;
  // 外暖色花岗岩圆环（R = 7.4m，非重叠分层微凸 +0.025m 零 Z-fighting）
  plazaWarm.pushCylinder(atrCx, paveTop - 0.005, atrCz, 7.40, 7.40, 0.030, 36);
  // 中圈浅色花岗岩圆盘（R = 5.4m，微凸 +0.012m）
  plazaLight.pushCylinder(atrCx, paveTop + 0.020, atrCz, 5.35, 5.35, 0.024, 32);
  // 空中全景的中轴是平坦的圆形拼花。保留两侧坐凳，把中央留给通行和合照。
  plazaWarm.pushCylinder(atrCx, paveTop + 0.035, atrCz, 2.89, 2.89, 0.024, 40);
  plazaLight.pushCylinder(atrCx, paveTop + 0.057, atrCz, 2.55, 2.55, 0.021, 40);
  for (let k = 0; k < 8; k++) {
    const angle = (k / 8) * Math.PI * 2;
    const x = atrCx + Math.sin(angle) * 1.45;
    const z = atrCz + Math.cos(angle) * 1.45;
    plazaWarm.pushBox(x, paveTop + 0.086, z, 0.18, 0.025, 1.61, angle);
  }
  plazaWarm.pushCylinder(atrCx, paveTop + 0.074, atrCz, 0.463, 0.463, 0.024, 16);
  // 圆形中庭东西两侧微弧白石休憩花坛坐凳（有机多瓣灌木丛）
  for (const sx of [-1, 1]) {
    const bx = atrCx + sx * 10.6;
    cream.pushBox(bx, paveTop + 0.28, atrCz, 3.4, 0.56, 7.8, 0);
    pushOrganicPlanterFoliage(
      { soil: bridgeSoil, deep: foliageDark, bright: foliageMid, blossom: flower, walkCap: bridgeWalkCap },
      { x0: bx - 1.7, x1: bx + 1.7, z0: atrCz - 3.9, z1: atrCz + 3.9, baseY: paveTop, curbTopY: paveTop + 0.56 },
      { inset: 0.32, includeBlossoms: true, maxRise: 0.88 }
    );
  }

  // (E) 南端 18m 宽阔礼仪大踏步直落人民广场北端（Z = -708.5 -> -693.5，无缝衔接 PeoplesSquare sqY = -2.04m！）
  //     分上下两段各 12 级 + 中间宽敞 2.6m 休息平台，100% 实心基座零悬空，严守 Z >= -708.5 零侵广场路南幅！
  const stairW = 18.0;
  const stairCx = -551.5;
  const sZ0 = PLAZA_BRIDGE_Z_SOUTH; // -708.5 (顶)
  const sZMid0 = -702.2;
  const sZMid1 = -699.6;
  const sZEnd = -693.2;             // 落地人民广场北广场
  const yMidStair = (paveTop + sqY) * 0.5;

  // 上半段 12 级大踏步
  buildStairFlight(plazaLight, {
    start: [stairCx, sZMid0],
    end: [stairCx, sZ0],
    y0: yMidStair,
    y1: paveTop,
    width: stairW,
    stepCount: 12,
    solidBase: true,
    baseY: gY - 0.65,
    cheekWidth: 0.72,
    cheekHeight: 0.34,
  });
  // 中间休息大平台（实心深埋基座）
  white.pushAABB(stairCx - stairW * 0.5 - 0.72, gY - 0.65, sZMid0 - 0.1, stairCx + stairW * 0.5 + 0.72, yMidStair, sZMid1 + 0.1);
  plazaWarm.pushAABB(stairCx - stairW * 0.5, yMidStair - 0.01, sZMid0, stairCx + stairW * 0.5, yMidStair + 0.03, sZMid1);
  // 下半段 12 级大踏步落地至 sqY = -2.04m
  buildStairFlight(plazaLight, {
    start: [stairCx, sZEnd],
    end: [stairCx, sZMid1],
    y0: sqY,
    y1: yMidStair,
    width: stairW,
    stepCount: 12,
    solidBase: true,
    baseY: gY - 0.65,
    cheekWidth: 0.72,
    cheekHeight: 0.34,
  });

  // 大踏步两侧与中央 4 道简洁不锈钢扶手栏杆
  for (const rx of [stairCx - stairW * 0.5 - 0.36, stairCx - 4.5, stairCx + 4.5, stairCx + stairW * 0.5 + 0.36]) {
    darkMetal.pushPolylineTube(
      [
        [rx, paveTop + 1.05, sZ0],
        [rx, yMidStair + 1.05, sZMid0],
        [rx, yMidStair + 1.05, sZMid1],
        [rx, sqY + 1.05, sZEnd],
      ],
      0.045,
      6
    );
    for (const [pz, py] of [[sZ0, paveTop], [sZMid0, yMidStair], [sZMid1, yMidStair], [sZEnd, sqY]]) {
      darkMetal.pushCylinder(rx, py, pz, 0.04, 0.04, 1.05, 6);
    }
  }

  // (F) 北端双路宽阔大踏步（全部严格落在 Z <= -758.5 且 X ∈ [-578, -544] 内，零侵广场路、零撞地王棕榈树！）
  // 1) 中北主大踏步：沿步步高与地王之间宽阔步行广场轴线（X = -552.0, 宽 12.0m）直落至 Z = -772.5 (-2.04m)
  const nStairCx = -552.0;
  const nZ0 = PLAZA_BRIDGE_Z_NORTH; // -758.5
  const nZMid0 = -764.4;
  const nZMid1 = -766.8;
  const nZEnd = -772.6;
  buildStairFlight(plazaLight, {
    start: [nStairCx, nZMid0],
    end: [nStairCx, nZ0],
    y0: yMidStair,
    y1: paveTop,
    width: 11.6,
    stepCount: 12,
    solidBase: true,
    baseY: gY - 0.65,
    cheekWidth: 0.62,
    cheekHeight: 0.30,
  });
  white.pushAABB(nStairCx - 6.42, gY - 0.65, nZMid1 - 0.1, nStairCx + 6.42, yMidStair, nZMid0 + 0.1);
  plazaWarm.pushAABB(nStairCx - 5.8, yMidStair - 0.01, nZMid1, nStairCx + 5.8, yMidStair + 0.03, nZMid0);
  buildStairFlight(plazaLight, {
    start: [nStairCx, nZEnd],
    end: [nStairCx, nZMid1],
    y0: sqY,
    y1: yMidStair,
    width: 11.6,
    stepCount: 12,
    solidBase: true,
    baseY: gY - 0.65,
    cheekWidth: 0.62,
    cheekHeight: 0.30,
  });

  // 2) 北西步梯：从天桥西北口 (-567.0, -759.2) 平顺斜降接入步步高东前场 (-577.5, -767.5)，零侵入任何棕榈花坛！
  buildStairFlight(plazaLight, {
    start: [-577.5, -767.5],
    end: [-566.5, -759.0],
    y0: sqY,
    y1: paveTop,
    width: 5.2,
    stepCount: 22,
    solidBase: true,
    baseY: gY - 0.65,
    cheekWidth: 0.48,
    cheekHeight: 0.28,
  });

  // (G) 桥下雕塑结构墩柱系统（100% 避让南北车行道！）
  // 1) 中央分隔带 Z = -732.0 设 3 座纤细白色 V 形雕塑中墩（X = -562.0, -551.5, -541.0）
  for (const px of [-562.0, -551.5, -541.0]) {
    const pz = -732.0;
    if (isInCbdProtectedRoad(px, pz, 0.5)) continue;
    silver.pushCylinder(px, gY - 1.1, pz, 1.25, 1.08, 1.60, 14);
    white.pushCylinder(px, gY + 0.46, pz, 1.02, 0.80, 0.42, 14);
    const foot = [px, gY + 0.72, pz];
    for (const [dx, dz] of [[-1.55, -1.15], [1.55, -1.15], [1.55, 1.15], [-1.55, 1.15]]) {
      white.pushStrut(foot, [px + dx, yBot + 0.18, pz + dz], 0.46, 0.50);
    }
    silver.pushCylinder(px, (foot[1] + yBot) * 0.5, pz, 1.02, 1.02, 0.18, 12);
  }

  // 2) 北端（Z = -757.5 <= -756）与南端（Z = -709.0 >= -709.5）双排纤细白色圆墩
  for (const pz of [-757.5, -708.8]) {
    for (const px of [-564.0, -551.5, -539.0]) {
      if (isInCbdProtectedRoad(px, pz, 0.5)) continue;
      white.pushCylinder(px, gY - 1.1, pz, 0.78, 0.66, yBot - (gY - 1.1) + 0.16, 14);
      silver.pushCylinder(px, sqY - 0.06, pz, 0.98, 0.90, 0.30, 14);
    }
  }
}

function buildSkybridgesGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'BubugaoSkybridges';

  const bag = createCollectorBag();
  const bridgeDeepCol = createSmoothBotanicalCollector(0.42);
  const bridgeBrightCol = createSmoothBotanicalCollector(0.48);
  const bridgeBlossomCol = createSmoothBotanicalCollector(0.85);
  appendEastDiwangSkybridge(bag);
  appendWideCommercialPlazaSkybridge(bag, datums, {
    deep: bridgeDeepCol,
    bright: bridgeBrightCol,
    blossom: bridgeBlossomCol,
  });

  const botMats = getCbdBotanicalMaterials(materialLib);
  const bridgeSoilCol = bag.get('cbdBridgeSoil');
  const bridgeWalkCapCol = bag.get('cbdBridgeWalkCap');

  const emitBotanicalMesh = (col, mat, name, opts = {}) => {
    if (!col || col.isEmpty()) return null;
    const rawGeo = col.toGeometry();
    const geo = col.isSmoothCollector ? rawGeo : applyBoxPlanarUVs(rawGeo, opts.uvScale ?? 0.42);
    const mesh = addMeshWithEdges(group, geo, mat, materialLib, {
      name,
      edges: false,
      castShadow: opts.castShadow !== false,
      receiveShadow: true,
      obstacle: opts.obstacle,
      walkable: opts.walkable,
      isThinBarrier: opts.isThinBarrier,
    });
    return tagSolidMesh(mesh, {
      obstacle: opts.obstacle,
      extraObstacle: opts.extraObstacle,
      isThinBarrier: opts.isThinBarrier,
      walkable: opts.walkable,
      skipAnimeOutline: opts.skipAnimeOutline,
    });
  };

  emitBotanicalMesh(bridgeSoilCol, botMats.soilMulchMat, 'Skybridges_PlanterSoilBeds', {
    obstacle: true,
    extraObstacle: true,
    walkable: false,
    castShadow: false,
    uvScale: 0.65,
  });
  emitBotanicalMesh(bridgeDeepCol, botMats.shrubDeepMat, 'Skybridges_PlanterBaseFoliage', {
    obstacle: true,
    extraObstacle: true,
    isThinBarrier: true,
    walkable: false,
    castShadow: false,
    skipAnimeOutline: true,
  });
  emitBotanicalMesh(bridgeBrightCol, botMats.shrubBrightMat, 'Skybridges_AtriumAndPlanterShrubs', {
    obstacle: true,
    extraObstacle: true,
    isThinBarrier: true,
    walkable: false,
    castShadow: false,
    skipAnimeOutline: true,
  });
  emitBotanicalMesh(bridgeBlossomCol, botMats.blossomCoralMat, 'Skybridges_PlanterFlowers', {
    // collision-allow-passthrough: small decorative blossom tufts perched atop solid obstacle shrubs
    obstacle: false,
    walkable: false,
    castShadow: false,
    skipAnimeOutline: true,
    uvScale: 0.85,
  });

  emitBotanicalMesh(bridgeWalkCapCol, botMats.soilMulchMat, 'Skybridges_PlanterWalkCaps', {
    // collision-allow-passthrough: embedded walkable safety cap buried inside solid obstacle shrubs
    obstacle: false,
    walkable: true,
    castShadow: false,
    skipAnimeOutline: true,
    uvScale: 0.65,
  });

  // 从 bag 清空已单独使用定制日漫植物材质装配的 2 个收集器，避免重复合批
  bridgeSoilCol.clear();
  bridgeWalkCapCol.clear();

  bag.flushToGroup(group, materialLib, {
    bridgeTowerWhite: { name: 'Skybridges_WidePlazaDeckAndWhitePavilions', edgeAngle: 24 },
    cbdBubugaoStone: { name: 'Skybridges_EastBridgeChampagneCollars', edgeAngle: 24 },
    cbdBubugaoSilver: { name: 'Skybridges_StructureTrimAndPlinths', edgeAngle: 26 },
    cbdBubugaoCream: { name: 'Skybridges_RailCapsAndPlanterCurbs', edgeAngle: 24, obstacle: true, extraObstacle: true, isThinBarrier: true },
    cbdDiwangGlass: { name: 'Skybridges_EastBridgeGlazing', edges: false },
    cbdBubugaoCrystalGlass: { name: 'Skybridges_BridgeKioskGlazing', edges: false },
    cbdDiwangRefuge: { name: 'Skybridges_UnderdeckGirdersAndKioskCores', edges: false },
    cbdDiwangTrim: { name: 'Skybridges_EastWarrenTruss', edges: false },
    fqMetalDark: { name: 'Skybridges_HandrailsAndBracing', edges: false, obstacle: true, extraObstacle: true, isThinBarrier: true },
    cbdPlazaLight: { name: 'Skybridges_PlazaPavingAndGrandStairs', edgeAngle: 28, softEdges: true, walkable: true },
    cbdPlazaWarm: { name: 'Skybridges_AtriumRingsAndInlays', edgeAngle: 26, softEdges: true, walkable: true },
    glass: { name: 'Skybridges_EdgeGlassBalustrades', edges: false, castShadow: false, obstacle: true, extraObstacle: true, isThinBarrier: true },
  });

  return group;
}

// ---------------------------------------------------------------------------
// 4. BubugaoForecourt（南侧花岗岩前场 + 实景高大羽状棕榈树阵 + 花台坐凳）
// ---------------------------------------------------------------------------

/** 构建 100% 实心封闭 3D 热带羽状大王棕榈树原型（10 棱环纹柱干 + 圆柱 UV + 12 片双层实心弧形羽叶） */
function buildPalmTreePrototypes() {
  const trunkCol = createCollector();
  const frondCol = createCollector();

  const trunkPts = [
    [0.0, -0.45, 0.0],
    [0.04, 1.20, 0.02],
    [0.10, 2.85, 0.05],
    [0.12, 4.45, 0.04],
    [0.08, 5.95, 0.01],
    [0.02, 7.05, 0.0],
  ];
  trunkCol.pushPolylineTube(trunkPts, (u) => 0.30 * (1 - u * 0.44), 10);
  trunkCol.pushCylinder(0, -0.45, 0, 0.39, 0.29, 0.88, 10);
  // 细密物理叶痕环节（与棕榈环纹贴图叠加，近景质感立体清晰！）
  for (let r = 1; r <= 10; r++) {
    const t = r / 11;
    const ry = -0.10 + t * 6.85;
    const rad = 0.29 * (1 - t * 0.42);
    const ox = 0.10 * Math.sin(t * Math.PI);
    const oz = 0.04 * Math.sin(t * Math.PI);
    trunkCol.pushCylinder(ox, ry, oz, rad + 0.028, rad + 0.014, 0.09, 10);
  }

  const crownY = 6.95;
  frondCol.pushCylinder(0.02, crownY - 0.55, 0.0, 0.19, 0.24, 1.05, 10);

  const addPalmFrond = (azimuth, reach, rise, droop, maxHalfW) => {
    const ca = Math.cos(azimuth);
    const sa = Math.sin(azimuth);
    const segs = 5;
    const frondSpine = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const dist = 0.12 + t * reach;
      const yOff = Math.sin(t * Math.PI * 0.82) * rise - t * t * droop;
      frondSpine.push([0.02 + ca * dist, crownY + 0.35 + yOff, sa * dist]);
    }
    sweepSolidProfileAlongPath(frondCol, frondSpine, (t) => {
      const widthEnv = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const hw = Math.max(0.05, maxHalfW * (0.18 + 0.82 * widthEnv));
      const thick = 0.07 + 0.06 * (1 - t);
      const wingDrop = hw * 0.24;
      return [
        [-hw, -wingDrop],
        [0, -thick * 0.5],
        [hw, -wingDrop],
        [0, thick],
      ];
    });
  };

  for (let i = 0; i < 7; i++) {
    addPalmFrond((i / 7) * Math.PI * 2, 3.25, 1.15, 1.55, 0.58);
  }
  for (let i = 0; i < 5; i++) {
    addPalmFrond(((i + 0.5) / 5) * Math.PI * 2, 2.35, 1.85, 0.75, 0.46);
  }
  frondCol.pushCylinder(0.02, crownY + 0.35, 0.0, 0.16, 0.04, 1.55, 6);

  return {
    trunkGeo: applyCylindricalUVs(trunkCol.toGeometry(), 0.42),
    frondGeo: frondCol.toGeometry(),
  };
}

/** 构建实例化现代银灰双臂广场灯杆原型 */
function buildModernLampPrototypes() {
  const baseCol = createCollector();
  baseCol.pushCylinder(0, -0.25, 0, 0.30, 0.24, 0.60, 8);
  const poleCol = createCollector();
  poleCol.pushCylinder(0, 0.34, 0, 0.095, 0.065, 5.10, 8);
  for (const s of [-1, 1]) {
    poleCol.pushTube([0, 5.15, 0], [s * 0.82, 5.45, 0], 0.040, 6);
    poleCol.pushCylinder(s * 0.82, 5.40, 0, 0.15, 0.22, 0.10, 8);
  }
  poleCol.pushCylinder(0, 5.40, 0, 0.10, 0.04, 0.22, 8);
  const headCol = createCollector();
  for (const s of [-1, 1]) {
    headCol.pushCylinder(s * 0.82, 5.50, 0, 0.20, 0.14, 0.30, 8);
  }
  return {
    baseGeo: baseCol.toGeometry(),
    poleGeo: poleCol.toGeometry(),
    headGeo: headCol.toGeometry(),
  };
}

function buildForecourtGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'BubugaoForecourt';

  const botMats = getCbdBotanicalMaterials(materialLib);
  const bag = createCollectorBag();
  const plazaLight = bag.get('cbdPlazaLight');
  const plazaWarm = bag.get('cbdPlazaWarm');
  const silver = bag.get('cbdBubugaoSilver');

  // 独立拆分的实体障碍收集器（花池石壁/压顶 + 土壤 + 隐埋防沉托板 + 平滑低模灌木 + 柔和花簇 + 拼条木凳）
  const planterWallCol = createCollector();
  const planterCopingCol = createCollector();
  const soilCol = createCollector();
  const planterWalkCapCol = createCollector();
  const shrubDeepCol = createSmoothBotanicalCollector(0.42);
  const shrubBrightCol = createSmoothBotanicalCollector(0.48);
  const blossomCol = createSmoothBotanicalCollector(0.85);
  const benchStoneCol = createCollector();
  const benchWoodCol = createCollector();
  const benchMetalCol = createCollector();

  const gY = datums.groundY;   // -2.20m
  const paveY = gY + 0.16;     // -2.04m
  const curbBotY = gY - 0.38;

  // (A) 主前场花岗岩铺装板（X∈[-728,-562], Z∈[-775.6,-754.2] + 东通道连接铺装至 X=-540.0）
  plazaLight.pushAABB(FORECOURT_X0, curbBotY, FORECOURT_Z0, FORECOURT_X1, paveY, FORECOURT_Z1);
  // 东侧与地王前场 (-540.0) 精准无缝拼接，严禁侵入 X > -540.0 造成 0.000m 共面重叠
  plazaLight.pushAABB(-562.0, curbBotY, -775.6, -540.0, paveY, -755.5);

  const curbW = 0.42;
  plazaWarm.pushAABB(FORECOURT_X0, curbBotY, FORECOURT_Z1 - curbW, FORECOURT_X1, paveY + 0.04, FORECOURT_Z1);
  plazaWarm.pushAABB(-562.0, curbBotY, -755.92, -540.0, paveY + 0.04, -755.5);
  plazaWarm.pushAABB(FORECOURT_X0, curbBotY, FORECOURT_Z0, FORECOURT_X0 + curbW, paveY + 0.04, FORECOURT_Z1);

  for (let x = -720.0; x <= -586.0; x += 9.2) {
    if (x > -716.0 && x < -694.0) continue;
    silver.pushAABB(x - 0.36, paveY - 0.01, -775.0, x + 0.36, paveY + 0.025, FORECOURT_Z1 - curbW - 0.15);
  }
  plazaWarm.pushAABB(FORECOURT_X0 + 0.8, paveY - 0.01, -756.4, -583.0, paveY + 0.025, -755.5);
  plazaWarm.pushAABB(-634.0, paveY - 0.01, -775.0, -610.0, paveY + 0.028, FORECOURT_Z1 - curbW - 0.06);

  // (B) 5 座花岗岩景观花台（全部位于 X <= -584.5，独立障碍池壁 + 下凹土层 + 有机多瓣灌木 + 柔和碎花簇！）
  const planterSpecs = [
    { x0: -725.5, x1: -714.5, z0: -763.0, z1: -757.4 },
    { x0: -684.0, x1: -665.0, z0: -763.2, z1: -757.4 },
    { x0: -658.5, x1: -640.5, z0: -763.2, z1: -757.4 },
    { x0: -616.0, x1: -598.0, z0: -763.2, z1: -757.4 },
    { x0: -594.5, x1: -584.5, z0: -763.2, z1: -757.4 },
  ];

  for (const fp of planterSpecs) {
    const outerRing = ensureCCW([
      [fp.x0, fp.z0],
      [fp.x0, fp.z1],
      [fp.x1, fp.z1],
      [fp.x1, fp.z0],
    ]);
    const innerHole = ensureCCW([
      [fp.x0 + 0.46, fp.z0 + 0.46],
      [fp.x0 + 0.46, fp.z1 - 0.46],
      [fp.x1 - 0.46, fp.z1 - 0.46],
      [fp.x1 - 0.46, fp.z0 + 0.46],
    ]);
    planterWallCol.pushExtrudedPolygon(outerRing, paveY - 0.12, paveY + 0.46, { holes: [innerHole] });
    planterCopingCol.pushExtrudedPolygon(offsetPolygonCCW(outerRing, 0.08), paveY + 0.46, paveY + 0.56, {
      holes: [offsetPolygonCCW(innerHole, -0.06)],
    });
    pushOrganicPlanterFoliage(
      { soil: soilCol, deep: shrubDeepCol, bright: shrubBrightCol, blossom: blossomCol, walkCap: planterWalkCapCol },
      { x0: fp.x0, x1: fp.x1, z0: fp.z0, z1: fp.z1, baseY: paveY, curbTopY: paveY + 0.56 },
      { inset: 0.46, includeBlossoms: true, maxRise: 0.92 }
    );
  }

  // (C) 5 座现代多条分缝柚木石材休闲坐凳（obstacle=true, isThinBarrier=true）
  const benches = [
    { x: -720.0, z: -763.7, w: 4.4 },
    { x: -674.5, z: -763.9, w: 5.2 },
    { x: -649.5, z: -763.9, w: 5.2 },
    { x: -607.0, z: -763.9, w: 5.2 },
    { x: -589.5, z: -763.9, w: 4.2 },
  ];
  for (const b of benches) {
    addBench(group,b.x,paveY+.49,b.z,0,b.w,'广场木凳',{count:b.w>=3.6?4:2});
    pushMultiSlatBench(
      { stone: benchStoneCol, wood: benchWoodCol, metal: benchMetalCol },
      b.x,
      paveY,
      b.z,
      b.w,
      0
    );
  }

  // 铺装底层严格 walkable=true, obstacle=false
  bag.flushToGroup(group, materialLib, {
    cbdPlazaLight: { name: 'Forecourt_LightGranitePaving', edgeAngle: 28, softEdges: true, walkable: true, obstacle: false },
    cbdPlazaWarm: { name: 'Forecourt_WarmGraniteCurbsAndInlays', edgeAngle: 26, softEdges: true, walkable: true, obstacle: false },
    cbdBubugaoSilver: { name: 'Forecourt_SilverGridStrips', edgeAngle: 26, walkable: true, obstacle: false },
  });

  // 独立装配花台墙体、压顶、土层、有机雕塑灌木与柔和花簇（100% 实心防陷膝障碍！）
  tagSolidMesh(
    addMeshWithEdges(group, planterWallCol.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
      name: 'Forecourt_PlanterStoneWalls',
      edgeAngle: 26,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, planterCopingCol.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
      name: 'Forecourt_PlanterStoneCopings',
      edgeAngle: 26,
      softEdges: true,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(soilCol.toGeometry(), 0.65), botMats.soilMulchMat, materialLib, {
      name: 'Forecourt_PlanterSoilBeds',
      edges: false,
      castShadow: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, shrubDeepCol.toGeometry(), botMats.shrubDeepMat, materialLib, {
      name: 'Forecourt_TropicalPlanterBaseFoliage',
      edges: false,
      castShadow: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, shrubBrightCol.toGeometry(), botMats.shrubBrightMat, materialLib, {
      name: 'Forecourt_PlanterShrubs',
      edges: false,
      castShadow: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(planterWalkCapCol.toGeometry(), 0.65), botMats.soilMulchMat, materialLib, {
      name: 'Forecourt_PlanterWalkCaps',
      edges: false,
      castShadow: false,
      // collision-allow-passthrough: embedded walkable safety cap buried inside solid obstacle shrubs
      obstacle: false,
      walkable: true,
    }),
    { obstacle: false, walkable: true, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, blossomCol.toGeometry(), botMats.blossomCoralMat, materialLib, {
      name: 'Forecourt_PlanterFlowers',
      edges: false,
      castShadow: false,
      // collision-allow-passthrough: small decorative blossom tufts perched atop solid obstacle shrubs
      obstacle: false,
      walkable: false,
    }),
    { obstacle: false, walkable: false, skipAnimeOutline: true }
  );

  // 独立装配多条木石坐凳（obstacle=true, extraObstacle=true, isThinBarrier=true）
  tagSolidMesh(
    addMeshWithEdges(group, benchStoneCol.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
      name: 'Forecourt_BenchStoneSupports',
      edgeAngle: 26,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(benchWoodCol.toGeometry(), 0.55), botMats.benchTimberMat, materialLib, {
      name: 'Forecourt_BenchTimberSlats',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, benchMetalCol.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
      name: 'Forecourt_BenchArmrests',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );

  // (D) 沿街密植高大实景羽状棕榈树阵（24 棵，环纹树皮质感 + 实心树干 obstacle=true！）
  const palmCandidates = [
    { x: -723.5, z: -760.8, s: 1.08 },
    { x: -719.2, z: -760.2, s: 0.96 },
    { x: -715.8, z: -761.0, s: 1.04 },
    { x: -713.5, z: -758.6, s: 1.12 },
    { x: -685.5, z: -758.6, s: 1.10 },
    { x: -680.5, z: -760.6, s: 1.06 },
    { x: -675.2, z: -760.0, s: 1.15 },
    { x: -670.0, z: -760.8, s: 0.95 },
    { x: -666.2, z: -760.2, s: 1.08 },
    { x: -656.2, z: -760.6, s: 1.12 },
    { x: -650.8, z: -760.0, s: 0.98 },
    { x: -645.2, z: -760.8, s: 1.10 },
    { x: -641.8, z: -759.8, s: 1.02 },
    { x: -639.0, z: -758.6, s: 1.12 },
    { x: -617.0, z: -758.6, s: 1.12 },
    { x: -613.5, z: -760.6, s: 1.06 },
    { x: -608.2, z: -760.0, s: 1.14 },
    { x: -603.0, z: -760.8, s: 0.96 },
    { x: -599.2, z: -760.0, s: 1.08 },
    { x: -592.2, z: -760.6, s: 1.10 },
    { x: -586.5, z: -760.2, s: 1.00 },
    { x: -723.8, z: -769.2, s: 1.05 },
    { x: -676.0, z: -769.5, s: 0.94 },
    { x: -606.0, z: -769.5, s: 0.96 },
  ];

  const { trunkGeo, frondGeo } = buildPalmTreePrototypes();
  const palmMatrices = [];
  palmCandidates.forEach((pc, idx) => {
    if (pc.z > -756.2 || isInCbdProtectedRoad(pc.x, pc.z, 0.8)) return;
    palmMatrices.push({
      x: pc.x,
      y: paveY + 0.16,
      z: pc.z,
      rotY: (idx * 1.43) % (Math.PI * 2),
      sx: pc.s,
      sy: pc.s * (0.94 + ((idx % 3) * 0.06)),
      sz: pc.s,
    });
  });

  const palmTrunks = createInstancedProps(trunkGeo, botMats.palmBarkMat, palmMatrices, 'Forecourt_InstancedPalmTrunks', { group });
  tagSolidMesh(palmTrunks, { obstacle: true, extraObstacle: true, walkable: false });
  const palmFronds = createInstancedProps(frondGeo, materialLib.get('cbdPalmFrond'), palmMatrices, 'Forecourt_InstancedPalmFronds', { group });
  // collision-allow-passthrough: elevated palm crown >= 6.5m above plaza deck
  tagSolidMesh(palmFronds, { obstacle: false, walkable: false, skipAnimeOutline: true });

  // (E) 实例化现代银灰双臂广场灯杆（实心灯杆底座与杆体 obstacle=true, isThinBarrier=true）
  const lampXs = [-722.0, -706.0, -690.5, -672.0, -654.0, -636.0, -620.0, -604.0, -588.0];
  const lampZ = -755.9;
  const lampMatrices = [];
  for (const lx of lampXs) {
    if (isInCbdProtectedRoad(lx, lampZ, 0.6)) continue;
    lampMatrices.push({ x: lx, y: paveY, z: lampZ, rotY: 0, scale: 1 });
  }

  const { baseGeo, poleGeo, headGeo } = buildModernLampPrototypes();
  const lampBases = createInstancedProps(baseGeo, materialLib.get('cbdBubugaoSilver'), lampMatrices, 'Forecourt_InstancedLampBases', { group });
  tagSolidMesh(lampBases, { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false });
  const lampPoles = createInstancedProps(poleGeo, materialLib.get('fqMetalDark'), lampMatrices, 'Forecourt_InstancedLampPoles', { group });
  tagSolidMesh(lampPoles, { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false });
  const lampHeads = createInstancedProps(headGeo, materialLib.get('roadLampHead'), lampMatrices, 'Forecourt_InstancedLampHeads', {
    group,
    castShadow: false,
  });
  // collision-allow-passthrough: overhead street lamp luminaires at +5.5m
  tagSolidMesh(lampHeads, { obstacle: false, walkable: false });

  return group;
}

// ---------------------------------------------------------------------------
// 主入口导出函数
// ---------------------------------------------------------------------------

/**
 * 构建最高精度实景 + ArcGIS 正射航拍对标版柳州「步步高广场（地王新天地购物中心）+ 跨广场路宽阔商业景观天桥广场」。
 * @param {object | null} datums resolveCbdDatums(mapCtx) 返回的统一标高字典（缺省时自动计算）
 * @param {object | null} mapCtx createMapContext 返回的地形上下文
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object | null} geometryData public/data/geometry.json 数据（保留统一接口签名）
 * @returns {THREE.Group} BubugaoPlazaGroup（含 4 个独立命名子组）
 */
export function createBubugaoPlaza(datums, mapCtx, materialLib, geometryData) {
  void geometryData;
  const resolvedDatums = datums || resolveCbdDatums(mapCtx);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'BubugaoPlazaGroup';

  const mainMall = buildMainMallGroup(resolvedDatums, materialLib);
  const crystalCornerWing = buildCrystalCornerWingGroup(resolvedDatums, materialLib);
  const skybridges = buildSkybridgesGroup(resolvedDatums, materialLib);
  const forecourt = buildForecourtGroup(resolvedDatums, materialLib);

  rootGroup.add(mainMall, crystalCornerWing, skybridges, forecourt);

  return rootGroup;
}
