import { addLocalBench } from '../RestSpots.js';
import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  safeDisposeInstance,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { getGxustFlagTexture } from './gxust/GxustTextures.js';
import {
  CAMPUS_PALETTES,
  emitGalleryTeachingBlock,
  emitDormitoryBlock,
  emitCampusHallOrLab,
} from './SchoolBuildingKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 《网上柳州》全市公办实测校园精雕构建器（src/map/schools/SurveyedPublicSchoolBuilder.js）
 *
 * 为全部非 1:1 旗舰的 ~23 所柳州公办中小学、职校与高职院校提供市长级实测精雕校园构建：
 * 1. 100% 读取真实测绘数据（`urbanDistrict.ring` 围墙、`geometryData.buildings` 实测楼宇、
 *    `urbanDistrict.pitches` 实测操场、`school.mainGate` / `urbanDistrict.gates` 真实沿街校门）；
 * 2. 闭合 3D 米白石基+铁艺校园围墙与端庄柳州校门两侧翼墙无缝直连（0 悬浮孤门、0 缝隙、10.2m 畅通主车道、
 *    平整花岗岩入校前坪无缝衔接市政人行道，防 Z-fighting 抬升与深裙接地）；
 * 3. 校内每一栋实测建筑（含 L/U/合院复杂多边形自动拆翼）100% 经 `SchoolBuildingKit.js` 升级为立体外廊教学楼、
 *    广西分间阳台+屋顶太阳能宿舍楼与格栅幕墙食堂/实验馆（0 平板灰盒子！）；
 * 4. 真实红塑胶跑道/足球场/绿红篮球场 + 升旗台国旗杆 + 朴素校训石 + 校园广播杆 + 互动「教学楼正门」+
 *    真实露天可走观景天台（`SchoolRooftopWalkableDeck_<school.id>`）+ 榕树与洋紫荆花树；
 * 5. 极致性能红线：每校严格合批为 `<= 7` 个常驻可见 Mesh（`solidArch / glass / groundWalkable /
 *    rooftopWalkable / signAtlas / flag / trees`）、0 动态光源、0 NaN 顶点、`<= 720m` 自动距离裁剪。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const SIGN_MAT_CACHE = new Map();

const CULL_DISTANCE_M = 720;

/* ============================================================================
 * 1. 数学、多边形、OBB 拟合与复杂楼宇最大矩形拆翼工具
 * ============================================================================ */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hashString(str) {
  let h = 2166136261;
  const s = String(str || 'school');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sampleGroundY(mapCtx, x, z, fallback = -2.0) {
  if (mapCtx) {
    if (typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    if (typeof mapCtx.getTerrainHeight === 'function') {
      const y = mapCtx.getTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    if (typeof mapCtx.sampleTerrainHeight === 'function') {
      const y = mapCtx.sampleTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
  }
  return Number.isFinite(fallback) ? fallback : -2.0;
}

function localToWorldXZ(cx, cz, rotY, lx, lz) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

function worldToLocalXZ(cx, cz, rotY, wx, wz) {
  const dx = wx - cx;
  const dz = wz - cz;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

function cleanRing(rawRing) {
  if (!Array.isArray(rawRing) || rawRing.length < 3) return [];
  const pts = [];
  for (let i = 0; i < rawRing.length; i++) {
    const p = rawRing[i];
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const z = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      if (Math.hypot(x - prev[0], z - prev[1]) < 0.25) continue;
    }
    pts.push([x, z]);
  }
  while (pts.length > 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.25) pts.pop();
    else break;
  }
  return pts.length >= 3 ? pts : [];
}

function signedArea2D(ring) {
  let area = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % n];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

function pointInPoly(px, pz, ring) {
  if (!ring || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSegmentSq(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-8) return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
  const t = clamp(((px - x1) * dx + (pz - z1) * dz) / len2, 0, 1);
  const qx = x1 + dx * t;
  const qz = z1 + dz * t;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

function distanceToRingBoundary(px, pz, ring) {
  let best2 = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % n];
    const d2 = distToSegmentSq(px, pz, x1, z1, x2, z2);
    if (d2 < best2) best2 = d2;
  }
  return Math.sqrt(best2);
}

function signedDistToRing(px, pz, ring) {
  const d = distanceToRingBoundary(px, pz, ring);
  return pointInPoly(px, pz, ring) ? d : -d;
}

function ringCentroid(ring) {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < ring.length; i++) {
    sx += ring[i][0];
    sz += ring[i][1];
  }
  const inv = 1 / Math.max(1, ring.length);
  return { x: sx * inv, z: sz * inv };
}

function ringBounds(ring) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function fitMinAreaOBB(ring) {
  if (!ring || ring.length < 3) return null;
  let bestArea = Infinity;
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    const dx = x2 - x1;
    const dz = z2 - z1;
    if (dx * dx + dz * dz < 0.25) continue;
    const ang = Math.atan2(dx, dz);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let j = 0; j < ring.length; j++) {
      const [rx, rz] = ring[j];
      const lx = rx * c - rz * s;
      const lz = rx * s + rz * c;
      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      if (lz < minZ) minZ = lz;
      if (lz > maxZ) maxZ = lz;
    }
    const w = maxX - minX;
    const d = maxZ - minZ;
    const area = w * d;
    if (area > 1 && area < bestArea) {
      bestArea = area;
      const lcx = (minX + maxX) * 0.5;
      const lcz = (minZ + maxZ) * 0.5;
      best = {
        cx: lcx * c + lcz * s,
        cz: -lcx * s + lcz * c,
        w,
        d,
        rotY: ang,
        area,
      };
    }
  }
  if (!best) return null;
  if (best.d > best.w) {
    const tmp = best.w;
    best.w = best.d;
    best.d = tmp;
    best.rotY += Math.PI * 0.5;
  }
  return best;
}

/**
 * 将复杂非矩形多边形楼宇（如德润中学 39 顶点合院教学楼、L/U/H 形教学楼）在 OBB 局部网格上
 * 做贪心最大矩形拆翼，确保每一翼 100% 严格落于实测建筑轮廓内，绝不吞噬中庭或堵门！
 */
function decomposeBuildingFootprint(ring, obb) {
  const polyArea = Math.abs(signedArea2D(ring));
  const fillRatio = polyArea / Math.max(1, obb.w * obb.d);
  if (fillRatio >= 0.72 || obb.w < 22 || obb.d < 16) {
    return [{ cx: obb.cx, cz: obb.cz, w: obb.w, d: obb.d, rotY: obb.rotY }];
  }

  const cell = clamp(Math.min(obb.w, obb.d) / 14, 4.0, 7.2);
  const cols = clamp(Math.round(obb.w / cell), 6, 30);
  const rows = clamp(Math.round(obb.d / cell), 4, 24);
  const cw = obb.w / cols;
  const cd = obb.d / rows;

  const grid = new Uint8Array(cols * rows);
  let totalFilled = 0;
  for (let r = 0; r < rows; r++) {
    const lz = -obb.d * 0.5 + (r + 0.5) * cd;
    for (let c = 0; c < cols; c++) {
      const lx = -obb.w * 0.5 + (c + 0.5) * cw;
      const wpt = localToWorldXZ(obb.cx, obb.cz, obb.rotY, lx, lz);
      if (pointInPoly(wpt.x, wpt.z, ring)) {
        grid[r * cols + c] = 1;
        totalFilled++;
      }
    }
  }

  if (totalFilled < 4) {
    return [{ cx: obb.cx, cz: obb.cz, w: obb.w, d: obb.d, rotY: obb.rotY }];
  }

  const wings = [];
  let remaining = totalFilled;
  const maxWings = 6;

  for (let iter = 0; iter < maxWings && remaining >= Math.max(3, totalFilled * 0.10); iter++) {
    // 直方图法寻找当前二值网格中的最大全 1 矩形
    const heights = new Int32Array(cols);
    let bestRect = null;
    let bestScore = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        heights[c] = grid[r * cols + c] ? heights[c] + 1 : 0;
      }
      for (let c1 = 0; c1 < cols; c1++) {
        if (heights[c1] === 0) continue;
        let minH = heights[c1];
        for (let c2 = c1; c2 < cols && heights[c2] > 0; c2++) {
          if (heights[c2] < minH) minH = heights[c2];
          const rw = (c2 - c1 + 1) * cw;
          const rd = minH * cd;
          const area = rw * rd;
          if (area > bestScore) {
            bestScore = area;
            bestRect = { c1, c2, r1: r - minH + 1, r2: r, rw, rd };
          }
        }
      }
    }

    if (!bestRect || Math.max(bestRect.rw, bestRect.rd) < 9.0 || Math.min(bestRect.rw, bestRect.rd) < 5.0) {
      break;
    }

    for (let r = bestRect.r1; r <= bestRect.r2; r++) {
      for (let c = bestRect.c1; c <= bestRect.c2; c++) {
        if (grid[r * cols + c]) {
          grid[r * cols + c] = 0;
          remaining--;
        }
      }
    }

    const lcx = -obb.w * 0.5 + ((bestRect.c1 + bestRect.c2 + 1) * 0.5) * cw;
    const lcz = -obb.d * 0.5 + ((bestRect.r1 + bestRect.r2 + 1) * 0.5) * cd;
    const worldCenter = localToWorldXZ(obb.cx, obb.cz, obb.rotY, lcx, lcz);
    let w = bestRect.rw;
    let d = bestRect.rd;
    let rotY = obb.rotY;
    if (d > w) {
      const tmp = w;
      w = d;
      d = tmp;
      rotY += Math.PI * 0.5;
    }
    wings.push({ cx: worldCenter.x, cz: worldCenter.z, w, d, rotY });
  }

  return wings.length > 0 ? wings : [{ cx: obb.cx, cz: obb.cz, w: obb.w, d: obb.d, rotY: obb.rotY }];
}

function pointDistToOBB(wx, wz, b) {
  const { lx, lz } = worldToLocalXZ(b.cx, b.cz, b.rotY, wx, wz);
  const dx = Math.max(0, Math.abs(lx) - b.w * 0.5);
  const dz = Math.max(0, Math.abs(lz) - b.d * 0.5);
  return Math.hypot(dx, dz);
}

/* ============================================================================
 * 2. 共享几何体与材质缓存池（全城 ~23 所校园零重复编译、暖阳高明度不发蓝灰！）
 * ============================================================================ */

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'surveyedSchoolGeos', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
    const cyl14 = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
    const taperedPole = new THREE.CylinderGeometry(0.42, 1.0, 1.0, 8, 1, false);
    const coneHorn = new THREE.CylinderGeometry(1.0, 0.25, 1.0, 8, 1, false);
    const sphere = new THREE.SphereGeometry(0.5, 10, 6);
    const torus = new THREE.TorusGeometry(1.0, 0.14, 6, 16);
    torus.rotateX(Math.PI * 0.5);

    // 校园校训石自然石块原型（温和方正、不浮夸）
    const boulder = new THREE.BoxGeometry(1, 1, 1, 3, 2, 2);
    const bp = boulder.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      let vx = bp.getX(i);
      let vy = bp.getY(i);
      let vz = bp.getZ(i);
      const topT = clamp(vy + 0.5, 0, 1);
      vx *= 1.0 - topT * 0.14;
      vz *= 1.0 - topT * 0.16;
      if (vy > 0.35) vy += Math.sin(vx * 3.0) * 0.08 - Math.abs(vx) * 0.10;
      bp.setXYZ(i, vx, vy, vz);
    }
    boulder.computeVertexNormals();

    // 迎风飘扬波浪国旗原型
    const flagGeo = new THREE.BoxGeometry(2.15, 1.42, 0.04, 6, 3, 1);
    const fp = flagGeo.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i) + 1.075;
      const y = fp.getY(i);
      const z = fp.getZ(i);
      const u = x / 2.15;
      const wave = Math.sin(u * Math.PI * 2.2) * 0.11 * u + Math.sin(u * Math.PI * 1.1 + y * 0.8) * 0.035 * u;
      fp.setXYZ(i, x, y, z + wave);
    }
    flagGeo.computeVertexNormals();

    // 校园乔木低面原型（6 边树干 + 柔和十二面体冠层，单棵仅 48 三角面！）
    const treeTrunk = new THREE.CylinderGeometry(0.16, 0.30, 3.4, 6, 1, false);
    treeTrunk.translate(0, 1.7, 0);
    const treeCrown = new THREE.DodecahedronGeometry(2.45, 0);
    treeCrown.scale(1.14, 0.80, 1.14);
    treeCrown.translate(0, 4.65, 0);

    return {
      box,
      cyl8,
      cyl14,
      taperedPole,
      coneHorn,
      sphere,
      torus,
      boulder,
      flagGeo,
      treeTrunk,
      treeCrown,
    };
  });
}

function getSharedMaterials() {
  return getOrCreateCached(MAT_CACHE, 'surveyedSchoolMats', () => {
    // 暖阳 brightSakura + shadowLift + indirectShadowTint（彻底告别背阴面冷泥蓝灰！）
    const solidMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.24, 0.22, 0.16),
      indirectShadowTint: new THREE.Color(1.02, 0.98, 0.91),
      emissive: 0x3b3529,
      emissiveIntensity: 0.18,
      specStrength: 0.10,
      specThreshold: 0.90,
      rimStrength: 0.24,
      clayColor: 0xf2ebe0,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'SurveyedSchoolSolidArchVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.18, 0.17, 0.13),
      indirectShadowTint: new THREE.Color(1.01, 0.99, 0.94),
      specStrength: 0.04,
      rimStrength: 0.08,
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'SurveyedSchoolWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0x3b7ca8,
      opacity: 0.64,
      roughness: 0.08,
      metalness: 0.20,
      envMapIntensity: 1.7,
      side: THREE.DoubleSide,
      clayColor: 0xc2d4de,
      clayOpacity: 0.42,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'SurveyedSchoolGlassVC';

    const treesMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.16, 0.18, 0.14),
      indirectShadowTint: new THREE.Color(1.0, 1.0, 0.95),
      specStrength: 0.04,
      rimStrength: 0.22,
      clayColor: 0xd0d8ca,
    });
    treesMat.vertexColors = true;
    treesMat.name = 'SurveyedSchoolTreesVC';

    const flagMat = createAnimeToonMaterial(0xffffff, {
      map: getGxustFlagTexture(),
      emissive: 0x3b0b08,
      emissiveIntensity: 0.12,
      rimStrength: 0.24,
      clayColor: 0xd6cbc2,
    });
    flagMat.name = 'SurveyedSchoolFlagMat';

    const paPulseMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    paPulseMat.name = 'SurveyedSchoolPaPulseMat';
    paPulseMat.userData.skipAnimeOutline = true;

    return {
      solidMat,
      walkableMat,
      glassMat,
      treesMat,
      flagMat,
      paPulseMat,
    };
  });
}

/* ============================================================================
 * 3. 每校专属 CanvasTexture 招牌图集（校名牌 + 校训石 + 教学楼正门 + 公告栏，0 Emoji）
 * ============================================================================ */

const SIGN_ATLAS_UV = Object.freeze({
  gateMain: { u0: 0, u1: 1, v0: 0.56, v1: 1.0 },
  doorSign: { u0: 0, u1: 0.55, v0: 0.26, v1: 0.56 },
  mottoStone: { u0: 0.55, u1: 1.0, v0: 0.26, v1: 0.56 },
  noticeBoard: { u0: 0, u1: 1, v0: 0.0, v1: 0.26 },
});

const SIGN_LOAD_DIST_M = 800;
const SIGN_UNLOAD_DIST_M = 1400;

function makeFallbackTex(hexStr = '#244568') {
  const c = new THREE.Color(hexStr);
  // 柔和占位底色（与校牌基色柔和融合，未贴字前远看自然无突兀黑块）
  c.lerp(new THREE.Color(0xe6dfd2), 0.18);
  const r = Math.round(clamp(c.r * 255, 0, 255));
  const g = Math.round(clamp(c.g * 255, 0, 255));
  const b = Math.round(clamp(c.b * 255, 0, 255));
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData = { isFallbackPlaceholder: true };
  return tex;
}

function buildSchoolSignCanvasTexture(school) {
  const pal = school?.palette || {};
  const plaqueBg = pal.plaqueBg || '#1e4266';
  const plaqueText = pal.plaqueText || '#f8eed2';
  const accent = pal.accent || '#d69c3e';
  const schoolName = String(school?.name || '柳州公办中学');
  const shortName = String(school?.shortName || schoolName);
  const englishName = String(school?.englishName || 'LIUZHOU PUBLIC SCHOOL').toUpperCase();
  const motto = String(school?.motto || '立德树人，知行合一');
  const founded = school?.founded ? `始建于 ${school.founded}` : '柳州公办名校';
  const district = school?.district || '柳州市';

  const surf = createScaledCanvas2D(1024, 512);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#f2ede3';
  ctx.fillRect(0, 0, 1024, 512);

  // 1) 主校门大校名牌 [y: 0..225] (v: 0.56..1.0)
  const gGate = ctx.createLinearGradient(0, 0, 1024, 225);
  gGate.addColorStop(0, plaqueBg);
  gGate.addColorStop(0.5, plaqueBg);
  gGate.addColorStop(1, '#182432');
  ctx.fillStyle = gGate;
  ctx.fillRect(0, 0, 1024, 225);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 996, 197);
  ctx.strokeStyle = 'rgba(255,244,210,0.30)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 976, 177);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const nameSize = schoolName.length > 13 ? 52 : schoolName.length > 9 ? 62 : 76;
  ctx.font = `900 ${nameSize}px "STKaiti", "Kaiti SC", "STZhongsong", "Songti SC", "PingFang SC", serif`;
  ctx.fillStyle = 'rgba(12, 16, 22, 0.45)';
  ctx.fillText(schoolName, 515, 98, 920);
  ctx.fillStyle = plaqueText;
  ctx.fillText(schoolName, 512, 94, 920);

  ctx.font = '700 20px "Helvetica Neue", Arial, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(englishName, 512, 166, 900);

  // 2) 教学楼互动正门牌匾 [x: 0..563, y: 225..379] (v: 0.26..0.56)
  ctx.fillStyle = '#182b42';
  ctx.fillRect(0, 225, 563, 154);
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(8, 233, 10, 138);
  ctx.fillRect(545, 233, 10, 138);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 233, 515, 138);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`${shortName} · 教学楼正门`, 281, 278, 490);
  ctx.fillStyle = '#ccf73a';
  ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('按 F 进入多媒体教室 · 校园广播站 · 露天观景天台', 281, 330, 490);

  // 3) 校园校训石铭文 [x: 563..1024, y: 225..379] (v: 0.26..0.56)
  const gStone = ctx.createLinearGradient(563, 225, 1024, 379);
  gStone.addColorStop(0, '#ddd5c5');
  gStone.addColorStop(0.5, '#d1c7b4');
  gStone.addColorStop(1, '#c7bca8');
  ctx.fillStyle = gStone;
  ctx.fillRect(563, 225, 461, 154);
  ctx.strokeStyle = 'rgba(120, 96, 68, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(574, 236, 439, 132);
  const mottoSize = motto.length > 12 ? 32 : motto.length > 8 ? 40 : 48;
  ctx.font = `900 ${mottoSize}px "STKaiti", "Kaiti SC", "Songti SC", serif`;
  ctx.fillStyle = '#7e221b';
  ctx.fillText(motto, 793, 294, 415);
  ctx.font = '700 18px "PingFang SC", sans-serif';
  ctx.fillStyle = '#574a3a';
  ctx.fillText(`${shortName} · 校训`, 793, 344, 400);

  // 4) 校门荣誉/校园概况宣传栏 [x: 0..1024, y: 379..512] (v: 0.0..0.26)
  ctx.fillStyle = '#f6f2e8';
  ctx.fillRect(0, 379, 1024, 133);
  ctx.fillStyle = plaqueBg;
  ctx.fillRect(0, 379, 1024, 42);
  ctx.fillStyle = plaqueText;
  ctx.font = '800 22px "PingFang SC", sans-serif';
  ctx.fillText(`${schoolName} · ${district} · ${founded}`, 512, 400, 960);
  ctx.fillStyle = '#24303e';
  ctx.font = '700 26px "PingFang SC", sans-serif';
  ctx.fillText(`校训：${motto}`, 512, 462, 940);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

function getSchoolSignMaterial(school) {
  const key = school?.id || school?.name || 'default_school';
  return getOrCreateCached(SIGN_MAT_CACHE, key, () => {
    const pal = school?.palette || {};
    const plaqueBg = pal.plaqueBg || '#1e4266';
    const fallbackTex = makeFallbackTex(plaqueBg);

    const mat = new THREE.MeshStandardMaterial({
      map: fallbackTex,
      emissive: new THREE.Color(0xffe9bf),
      emissiveMap: fallbackTex,
      emissiveIntensity: 0.12,
      roughness: 0.44,
      metalness: 0.10,
    });
    mat.name = `SurveyedSchoolSignMat_${key}`;
    mat.userData.skipAnimeOutline = true;

    let liveTex = null;
    mat.userData.ensureSignTexture = () => {
      if (liveTex) return;
      const built = buildSchoolSignCanvasTexture(school);
      if (!built) return;
      liveTex = built;
      mat.map = liveTex;
      mat.emissiveMap = liveTex;
    };
    mat.userData.releaseSignTexture = () => {
      if (!liveTex) return;
      const old = liveTex;
      liveTex = null;
      mat.map = fallbackTex;
      mat.emissiveMap = fallbackTex;
      old.dispose();
    };
    return mat;
  });
}

function makeAtlasQuad(w, h, slotKey) {
  const uv = SIGN_ATLAS_UV[slotKey];
  const geo = new THREE.PlaneGeometry(w, h);
  if (uv) {
    const attr = geo.attributes.uv;
    attr.setXY(0, uv.u0, uv.v1);
    attr.setXY(1, uv.u1, uv.v1);
    attr.setXY(2, uv.u0, uv.v0);
    attr.setXY(3, uv.u1, uv.v0);
    attr.needsUpdate = true;
  }
  return geo;
}

/* ============================================================================
 * 4. 本地几何收集器与暖阳校园色板派生器
 * ============================================================================ */

function createLocalCollector(originX, originY, originZ, rotY = 0) {
  const entries = [];
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const qParent = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const qLocal = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  function add(geo, colorHex, lx, ly, lz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, disposeGeo = false) {
    const wx = originX + lx * c + lz * s;
    const wz = originZ - lx * s + lz * c;
    const wy = originY + ly;
    if (
      !Number.isFinite(wx) ||
      !Number.isFinite(wy) ||
      !Number.isFinite(wz) ||
      !Number.isFinite(sx) ||
      !Number.isFinite(sy) ||
      !Number.isFinite(sz) ||
      Math.abs(sx) < 0.004 ||
      Math.abs(sy) < 0.004 ||
      Math.abs(sz) < 0.004
    ) {
      return;
    }
    pos.set(wx, wy, wz);
    euler.set(rx || 0, ry || 0, rz || 0, 'XYZ');
    qLocal.setFromEuler(euler);
    const q = qParent.clone().multiply(qLocal);
    scl.set(sx, sy, sz);
    const matrix = new THREE.Matrix4().compose(pos, q, scl);
    entries.push({ geo, matrix, color: colorHex, _disposeGeo: disposeGeo });
  }

  function box(geos, colorHex, lx, ly, lz, w, h, d, rx = 0, ry = 0, rz = 0) {
    add(geos.box, colorHex, lx, ly, lz, w, h, d, rx, ry, rz, false);
  }

  function groundedBox(geos, colorHex, lx, yBase, lz, w, h, d, skirt = 0.85, rx = 0, ry = 0, rz = 0) {
    const totalH = h + skirt;
    add(geos.box, colorHex, lx, yBase + h * 0.5 - skirt * 0.5, lz, w, totalH, d, rx, ry, rz, false);
  }

  function cyl(geos, colorHex, lx, yBase, lz, r, h, smooth = false, rx = 0, ry = 0, rz = 0) {
    add(smooth ? geos.cyl14 : geos.cyl8, colorHex, lx, yBase + h * 0.5, lz, r, h, r, rx, ry, rz, false);
  }

  return { entries, add, box, groundedBox, cyl };
}

function disposeTempGeos(entries) {
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e && e._disposeGeo && e.geo) e.geo.dispose();
  }
}

function parseHexColor(hex, fallback) {
  if (typeof hex === 'number' && Number.isFinite(hex)) return hex;
  if (typeof hex === 'string' && hex.trim()) {
    try {
      return new THREE.Color(hex.trim()).getHex();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function blendWarmHex(hexA, hexB, t) {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  cA.lerp(cB, clamp(t, 0, 1));
  return cA.getHex();
}

function deriveSchoolPalettes(school) {
  const p = school?.palette || {};
  const sec = parseHexColor(p.secondary, 0x325a82);
  const acc = parseHexColor(p.accent, 0xd4963e);
  const pri = parseHexColor(p.primary, 0xf3ece0);

  // 确保主墙面与校门石材始终暖阳明亮（绝不出现冷灰/暗泥）
  const warmStone = blendWarmHex(0xf4ede0, pri, 0.35);
  const warmTrim = 0xfaf6ee;
  const isWarmClassic = school?.gateStyle === 'classic-brick-portal' || school?.tier === 'high_school';

  const teachPalette = {
    ...CAMPUS_PALETTES.gxustAcademic,
    wall: isWarmClassic ? 0xf4ece0 : warmStone,
    trim: warmTrim,
    accent: blendWarmHex(sec, 0x456b8e, 0.25),
    parapet: 0xe6dfd2,
    plinth: 0xcbc4b8,
  };

  const dormPalette = {
    ...CAMPUS_PALETTES.gxustDormWarm,
    wall: 0xf5ede0,
    trim: 0xfbf7f0,
    accent: blendWarmHex(0xd08e6d, acc, 0.30),
    parapet: 0xe6dac9,
    plinth: 0xc8beb0,
  };

  const hallPalette = {
    ...CAMPUS_PALETTES.campusHallModern,
    wall: 0xf3eee6,
    trim: warmTrim,
    accent: blendWarmHex(sec, 0x3b6382, 0.30),
    parapet: 0xe4dfd4,
  };

  return {
    warmStone,
    warmTrim,
    gateBase: isWarmClassic ? blendWarmHex(0xe8d7c6, pri, 0.40) : warmStone,
    gateAccent: sec,
    gateGold: blendWarmHex(0xd6a044, acc, 0.50),
    ironDark: 0x323f4d,
    plaqueBgHex: parseHexColor(p.plaqueBg, 0x1e4266),
    teachPalette,
    dormPalette,
    hallPalette,
  };
}

/* ============================================================================
 * 5. 校园多边形解析、实测建筑提取与防重叠布局引擎
 * ============================================================================ */

function resolveCampusRing(school, urbanDistrict) {
  const cleaned = cleanRing(urbanDistrict?.ring);
  if (cleaned.length >= 3) return cleaned;

  const cx = Number(school?.center?.x) || 0;
  const cz = Number(school?.center?.z) || 0;
  const rot = Number(school?.mainGate?.rotY) || 0;
  const halfW = 48;
  const halfD = 38;
  const corners = [
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
  ];
  return corners.map(([lx, lz]) => {
    const p = localToWorldXZ(cx, cz, rot, lx, lz);
    return [p.x, p.z];
  });
}

function buildArcLengthTable(ring) {
  const n = ring.length;
  const cum = new Float64Array(n + 1);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % n];
    total += Math.hypot(x2 - x1, z2 - z1);
    cum[i + 1] = total;
  }
  return { cum, total };
}

function pointAtArcLen(ring, arcTable, sRaw) {
  const total = arcTable.total;
  if (total <= 1e-6) return { x: ring[0][0], z: ring[0][1] };
  let s = sRaw % total;
  if (s < 0) s += total;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const s0 = arcTable.cum[i];
    const s1 = arcTable.cum[i + 1];
    if (s <= s1 || i === n - 1) {
      const seg = Math.max(1e-6, s1 - s0);
      const t = clamp((s - s0) / seg, 0, 1);
      const [x1, z1] = ring[i];
      const [x2, z2] = ring[(i + 1) % n];
      return { x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t };
    }
  }
  return { x: ring[0][0], z: ring[0][1] };
}

function projectOntoRingArcLen(px, pz, ring, arcTable) {
  let bestD2 = Infinity;
  let bestS = 0;
  let bestPt = { x: ring[0][0], z: ring[0][1] };
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % n];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-8) continue;
    const t = clamp(((px - x1) * dx + (pz - z1) * dz) / len2, 0, 1);
    const qx = x1 + dx * t;
    const qz = z1 + dz * t;
    const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestS = arcTable.cum[i] + Math.sqrt(len2) * t;
      bestPt = { x: qx, z: qz };
    }
  }
  return { s: bestS, dist: Math.sqrt(bestD2), pt: bestPt };
}

function normalizePitch(p) {
  if (!p || !Number.isFinite(p.cx) || !Number.isFinite(p.cz)) return null;
  let w = Number(p.w) || 0;
  let d = Number(p.d) || 0;
  let rotY = Number(p.rotY) || 0;
  if (w < 6 || d < 6) return null;
  if (d > w) {
    const tmp = w;
    w = d;
    d = tmp;
    rotY += Math.PI * 0.5;
  }
  return {
    sport: String(p.sport || 'basketball').toLowerCase(),
    cx: p.cx,
    cz: p.cz,
    w,
    d,
    rotY,
  };
}

function calibrateCampusHeight(rawH, w, d, isHero, tbAnchorH, idx) {
  const hRaw = Number(rawH) || 8;
  if (isHero) {
    const baseTarget = hRaw >= 12 ? hRaw : Math.max(13.8, Number(tbAnchorH) || 16.0);
    const floors = clamp(Math.round(baseTarget / 3.45), 3, 7);
    return { floors, h: +(floors * 3.45).toFixed(2) };
  }
  if (hRaw <= 5.5) {
    return { floors: 1, h: clamp(hRaw, 4.2, 5.2) };
  }
  if (hRaw <= 9.2) {
    // OSM 默认 8m 轮廓按实际平面体量温和还原为 2–4 层真实校舍
    if (w >= 28 && d >= 10) {
      const floors = (idx % 2 === 0) ? 4 : 3;
      return { floors, h: +(floors * 3.45).toFixed(2) };
    }
    const floors = w >= 18 ? 3 : 2;
    return { floors, h: +(floors * 3.45).toFixed(2) };
  }
  const floors = clamp(Math.round(clamp(hRaw, 10.0, 25.0) / 3.45), 3, 7);
  return { floors, h: +(floors * 3.45).toFixed(2) };
}

function extractCampusBuildings(mapCtx, school, geometryData, ring, pitches, mainGate, openRects, footprints) {
  const rawBuildings = Array.isArray(geometryData?.buildings) ? geometryData.buildings : [];
  const tbIdx = Number.isInteger(school?.teachingBuildingAnchor?.buildingIdx)
    ? school.teachingBuildingAnchor.buildingIdx
    : -1;
  const tbAnchorH = school?.teachingBuildingAnchor?.buildingHeight || 16.0;
  const bounds = ringBounds(ring);
  const pad = 25;

  const blocks = [];
  for (let i = 0; i < rawBuildings.length; i++) {
    const b = rawBuildings[i];
    if (!b || !Array.isArray(b.ring) || b.ring.length < 3) continue;
    let footprint = footprints?.get(b.ring);
    if (!footprint) {
      const cleaned = cleanRing(b.ring);
      if (cleaned.length < 3) continue;
      footprint = { cleaned, centroid: ringCentroid(cleaned) };
      footprints?.set(b.ring, footprint);
    }
    const { cleaned, centroid: c } = footprint;
    if (c.x < bounds.minX - pad || c.x > bounds.maxX + pad || c.z < bounds.minZ - pad || c.z > bounds.maxZ + pad) {
      continue;
    }
    if (!pointInPoly(c.x, c.z, ring)) continue;

    const obb = fitMinAreaOBB(cleaned);
    if (!obb || obb.w < 5.0 || obb.d < 4.0) continue;

    const wings = decomposeBuildingFootprint(cleaned, obb);
    const isHeroSource = i === tbIdx;

    for (let wi = 0; wi < wings.length; wi++) {
      const wg = wings[wi];
      let w = clamp(wg.w, 6.0, 96.0);
      let d = clamp(wg.d, 5.0, 48.0);
      let cx = wg.cx;
      let cz = wg.cz;

      // 市长总规防挡门清障：若非主教学楼紧贴主校门正后方车道（|lx| <= 5.4, lz ∈ [-8.5, +2.0]），
      // 沿该楼长轴向远离校门方向温和退让/裁短，确保主校门进校通道 100% 畅通无挡！
      if (!isHeroSource) {
        const gLocal = worldToLocalXZ(mainGate.x, mainGate.z, mainGate.rotY, cx, cz);
        if (Math.hypot(gLocal.lx, gLocal.lz) < Math.max(w, d) * 0.65 + 10.0) {
          // 采样主校门内侧 0..-8.5m 车道中心线是否与该楼相交
          let hit = false;
          for (let gd = -1.0; gd >= -8.5; gd -= 1.5) {
            const gp = localToWorldXZ(mainGate.x, mainGate.z, mainGate.rotY, 0, gd);
            if (pointDistToOBB(gp.x, gp.z, { cx, cz, w, d, rotY: wg.rotY }) < 2.2) {
              hit = true;
              break;
            }
          }
          if (hit && w >= 16) {
            // 将楼体沿其自身长轴背离门心方向缩短 8m（始终留在原实测建筑红线内！）
            const axisX = Math.cos(wg.rotY);
            const axisZ = -Math.sin(wg.rotY);
            const toBldgX = cx - mainGate.x;
            const toBldgZ = cz - mainGate.z;
            const dir = (toBldgX * axisX + toBldgZ * axisZ) >= 0 ? 1 : -1;
            const trim = Math.min(w - 10.0, 9.5);
            if (trim > 1.0) {
              w -= trim;
              cx += axisX * dir * (trim * 0.5);
              cz += axisZ * dir * (trim * 0.5);
            }
          }
        }
      }

      const cal = calibrateCampusHeight(b.height, w, d, isHeroSource && wi === 0, tbAnchorH, i + wi);
      const baseY = sampleGroundY(mapCtx, cx, cz, Number.isFinite(b.base) ? b.base : -2.0);
      blocks.push({
        idx: i,
        wingIndex: wi,
        isHeroSource,
        cx,
        cz,
        w,
        d,
        rotY: wg.rotY,
        h: cal.h,
        floors: cal.floors,
        baseY,
        area: w * d,
      });
    }
  }

  // 针对边缘 0 实测建筑校区（如东北部边缘马鹿山中学）在真实校地与 openRects 内规整生成 3 栋标准校舍
  if (blocks.length === 0) {
    const fallbackSpecs = [];
    const rot = mainGate.rotY;
    const candidates = [];
    if (Array.isArray(openRects)) {
      for (const r of openRects) {
        if (r && Number.isFinite(r.cx) && Number.isFinite(r.cz)) {
          candidates.push({ x: r.cx, z: r.cz, rotY: Number.isFinite(r.rotY) ? r.rotY : rot });
        }
      }
    }
    const c = ringCentroid(ring);
    candidates.push({ x: c.x, z: c.z, rotY: rot });
    for (const dIn of [34, 52, 26, 68]) {
      for (const lx of [0, -28, 28, -42, 42]) {
        const pt = localToWorldXZ(mainGate.x, mainGate.z, rot, lx, -dIn);
        candidates.push({ x: pt.x, z: pt.z, rotY: rot });
      }
    }

    const desired = [
      { w: 42, d: 13.5, floors: 4, h: 13.8, kind: 'teaching', isHeroSource: true },
      { w: 32, d: 11.5, floors: 4, h: 13.8, kind: 'dorm', isHeroSource: false },
      { w: 22, d: 14.5, floors: 2, h: 8.0, kind: 'hall', isHeroSource: false },
    ];

    for (const spec of desired) {
      for (const cand of candidates) {
        if (!pointInPoly(cand.x, cand.z, ring)) continue;
        // 确认四角均在围墙内且避开运动场与主大门
        let ok = true;
        const hw = spec.w * 0.5 + 2.0;
        const hd = spec.d * 0.5 + 2.0;
        for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]]) {
          const wp = localToWorldXZ(cand.x, cand.z, cand.rotY, lx, lz);
          if (!pointInPoly(wp.x, wp.z, ring)) { ok = false; break; }
          if (Math.hypot(wp.x - mainGate.x, wp.z - mainGate.z) < 16.0) { ok = false; break; }
          for (const p of pitches) {
            if (pointDistToOBB(wp.x, wp.z, p) < 4.0) { ok = false; break; }
          }
          if (!ok) break;
          for (const ex of fallbackSpecs) {
            if (pointDistToOBB(wp.x, wp.z, ex) < 6.5) { ok = false; break; }
          }
          if (!ok) break;
        }
        if (ok) {
          fallbackSpecs.push({
            idx: -1 - fallbackSpecs.length,
            wingIndex: 0,
            isHeroSource: spec.isHeroSource,
            cx: cand.x,
            cz: cand.z,
            w: spec.w,
            d: spec.d,
            rotY: cand.rotY,
            h: spec.h,
            floors: spec.floors,
            baseY: sampleGroundY(mapCtx, cand.x, cand.z, -2.0),
            area: spec.w * spec.d,
            forcedKind: spec.kind,
          });
          break;
        }
      }
    }
    blocks.push(...fallbackSpecs);
  }

  // 选定可玩教学楼（优先 teachingBuildingAnchor 对应楼宇的最宽翼，否则全校最大教学体块）
  let heroBlock = null;
  let bestHeroScore = -1;
  for (const b of blocks) {
    if (b.w < 12 || b.d < 7) continue;
    const heroBonus = b.isHeroSource ? 100000 : 0;
    const score = heroBonus + b.area * (b.floors >= 3 ? 1.4 : 0.7);
    if (score > bestHeroScore) {
      bestHeroScore = score;
      heroBlock = b;
    }
  }
  if (!heroBlock && blocks.length > 0) heroBlock = blocks[0];
  if (heroBlock) {
    heroBlock.isHero = true;
    // 确保可玩教学主楼至少 3 层高，露天观景天台视野开阔
    if (heroBlock.floors < 3) {
      heroBlock.floors = 4;
      heroBlock.h = 13.8;
    }
  }

  return { blocks, heroBlock };
}

function classifyBuildingKind(b, campusCenter, mainGate) {
  if (b.forcedKind) return b.forcedKind;
  if (b.isHero) return 'teaching';
  const aspect = b.w / Math.max(1, b.d);
  if (b.floors <= 2 || (aspect <= 1.72 && b.d >= 14.2)) {
    return 'hall';
  }
  const distToGate = Math.hypot(b.cx - mainGate.x, b.cz - mainGate.z);
  const centerToGate = Math.hypot(campusCenter.x - mainGate.x, campusCenter.z - mainGate.z);
  if (b.d <= 13.8 && b.floors >= 3 && (distToGate > centerToGate * 1.05 || (aspect >= 2.45 && (Math.abs(b.idx) % 2 === 1)))) {
    return 'dorm';
  }
  return 'teaching';
}

/* ============================================================================
 * 6. 闭合 3D 校园围墙 + 无缝齐平柳州实景校门 + 平整入校前坪
 * ============================================================================ */

function emitWallRun(mapCtx, colSolid, colFence, geos, pal, x1, z1, x2, z2, skipStartPier = false, skipEndPier = false) {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  if (dist < 0.45) return;
  const ang = Math.atan2(x2 - x1, z2 - z1);
  const segCount = Math.max(1, Math.round(dist / 5.4));
  const segLen = dist / segCount;

  for (let s = 0; s < segCount; s++) {
    const t0 = s / segCount;
    const t1 = (s + 1) / segCount;
    const tm = (t0 + t1) * 0.5;
    const mx = x1 + (x2 - x1) * tm;
    const mz = z1 + (z2 - z1) * tm;
    const gy = sampleGroundY(mapCtx, mx, mz, -2.0);

    // 1.05m 暖米白石材实心底座 + 压顶 + 深灰通透铁艺栅栏（总高 2.35m；铁艺横纵栏入 colFence 保留细栏杆碰撞）
    colSolid.groundedBox(geos, pal.warmStone, mx, gy, mz, 0.36, 1.05, segLen, 0.72, 0, ang, 0);
    colSolid.box(geos, pal.warmTrim, mx, gy + 1.12, mz, 0.46, 0.14, segLen + 0.04, 0, ang, 0);
    colFence.box(geos, pal.ironDark, mx, gy + 2.30, mz, 0.08, 0.08, segLen, 0, ang, 0);
    colFence.box(geos, pal.ironDark, mx, gy + 1.48, mz, 0.06, 0.06, segLen, 0, ang, 0);

    // 立体竖向铁艺栅条（每 ~1.1m 一根，真实 3D 厚度绝非纸片！）
    const picketCount = Math.max(2, Math.min(5, Math.floor(segLen / 1.15)));
    for (let k = 1; k < picketCount; k++) {
      const tp = t0 + (k / picketCount) * (t1 - t0);
      const px = x1 + (x2 - x1) * tp;
      const pz = z1 + (z2 - z1) * tp;
      colFence.box(geos, pal.ironDark, px, gy + 1.74, pz, 0.045, 1.12, 0.045, 0, ang, 0);
    }

    // 围墙混凝土分段立柱与压顶帽
    if (!(s === 0 && skipStartPier)) {
      const px = x1 + (x2 - x1) * t0;
      const pz = z1 + (z2 - z1) * t0;
      const pgy = sampleGroundY(mapCtx, px, pz, gy);
      colSolid.groundedBox(geos, pal.warmStone, px, pgy, pz, 0.48, 2.42, 0.48, 0.72, 0, ang, 0);
      colSolid.box(geos, pal.warmTrim, px, pgy + 2.48, pz, 0.58, 0.14, 0.58, 0, ang, 0);
    }
  }

  if (!skipEndPier) {
    const egy = sampleGroundY(mapCtx, x2, z2, -2.0);
    colSolid.groundedBox(geos, pal.warmStone, x2, egy, z2, 0.48, 2.42, 0.48, 0.72, 0, ang, 0);
    colSolid.box(geos, pal.warmTrim, x2, egy + 2.48, z2, 0.58, 0.14, 0.58, 0, ang, 0);
  }
}

// 地图首次打开和校园建成后必须使用同一落脚点。只算门向与建筑间距，不构造网格。
export function surveyedSchoolEntry(school, urbanDistrict, geometryData, ring = resolveCampusRing(school, urbanDistrict)) {
  const mgRaw = school?.mainGate || (urbanDistrict?.gates && urbanDistrict.gates[0]) || {
    x: ring[0][0],
    z: ring[0][1],
    nx: 0,
    nz: 1,
    rotY: 0,
  };
  const nLen = Math.hypot(mgRaw.nx || 0, mgRaw.nz || 1) || 1;
  let nx = (mgRaw.nx || 0) / nLen;
  let nz = (mgRaw.nz || 1) / nLen;
  let rotY = Number.isFinite(mgRaw.rotY) ? mgRaw.rotY : Math.atan2(nx, nz);

  // 确保 (nx, nz) 指向校外
  if (pointInPoly(mgRaw.x + nx * 4.5, mgRaw.z + nz * 4.5, ring) && !pointInPoly(mgRaw.x - nx * 4.5, mgRaw.z - nz * 4.5, ring)) {
    nx = -nx;
    nz = -nz;
    rotY = Math.atan2(nx, nz);
  }

  const gx = mgRaw.x, gz = mgRaw.z;
  // 校外优先退 9.5 米，遇到建筑时缩短距离。
  const allBuildings = Array.isArray(geometryData?.buildings) ? geometryData.buildings : [];
  let chosenDist = 9.5;
  for (const candDist of [9.5, 7.8, 6.2, 4.6]) {
    const tx = gx + nx * candDist;
    const tz = gz + nz * candDist;
    let clear = true;
    for (let i = 0; i < allBuildings.length; i++) {
      const b = allBuildings[i];
      if (!b || !Array.isArray(b.ring) || b.ring.length < 3) continue;
      const b0 = b.ring[0];
      if (Math.abs(b0[0] - tx) > 95 || Math.abs(b0[1] - tz) > 95) continue;
      if (pointInPoly(tx, tz, b.ring) || distanceToRingBoundary(tx, tz, b.ring) < 1.8) {
        clear = false;
        break;
      }
    }
    if (clear) {
      chosenDist = candDist;
      break;
    }
  }

  const tpX = gx + nx * chosenDist;
  const tpZ = gz + nz * chosenDist;
  return { gx, gz, nx, nz, rotY, tpX, tpZ };
}

function buildMainGateAndPerimeterWall(mapCtx, school, urbanDistrict, ring, blocks, geometryData, geos, pal, buckets) {
  const { gx, gz, nx, nz, rotY, tpX, tpZ } = surveyedSchoolEntry(school, urbanDistrict, geometryData, ring);
  const arcTable = buildArcLengthTable(ring);
  const mgProj = projectOntoRingArcLen(gx, gz, ring, arcTable);
  // 若实测门位紧贴围墙（<= 6m），使用精准门心；同时记录两侧齐平围墙锚点
  const gy = sampleGroundY(mapCtx, gx, gz, -2.0);

  // 采样大门前后 26m 地形最高点，建激光平整花岗岩入校前坪与门槛通道（0 地形穿模、0 突坎！）
  let maxGateY = gy;
  for (let lz = -14; lz <= 12; lz += 4) {
    for (let lx = -10; lx <= 10; lx += 5) {
      const p = localToWorldXZ(gx, gz, rotY, lx, lz);
      maxGateY = Math.max(maxGateY, sampleGroundY(mapCtx, p.x, p.z, maxGateY));
    }
  }
  const deckDy = maxGateY - gy + 0.08;

  const colS = createLocalCollector(gx, gy, gz, rotY);
  const colG = createLocalCollector(gx, gy, gz, rotY);
  const colW = createLocalCollector(gx, gy, gz, rotY);
  const colSign = createLocalCollector(gx, gy, gz, rotY);

  // 1) 平整石铺入校前坪（门外 +11.5m 平滑接街面，门内 -14.5m 平顺接入校园主道）
  colW.groundedBox(geos, 0xd4cfc6, 0, deckDy, 5.2, 24.0, 0.08, 13.0, 0.85);
  colW.box(geos, 0xe1dcd3, 0, deckDy + 0.05, 5.2, 11.4, 0.03, 12.2);
  colW.groundedBox(geos, 0xcfcac1, 0, deckDy, -7.2, 13.6, 0.08, 15.0, 0.85);
  colW.box(geos, 0xdad5cc, 0, deckDy + 0.05, -7.2, 10.6, 0.03, 14.2);

  // 2) 主校门建筑主体（10.2m 绝对畅通主车道：lx ∈ [-5.1, +5.1]，净高 >= 5.8m，两侧翼墙延展至 ±8.6m）
  const clearHalf = 5.1;
  const style = school?.gateStyle || (school?.tier === 'university' ? 'university-arch' : 'modern-cantilever');
  const pierX = clearHalf + 0.85; // ±5.95m
  const wingEndX = 8.6;

  if (style === 'classic-brick-portal') {
    // 风格 A：老牌名校暖石/砖石门墩 + 厚重水平横额 + 两侧翼墙
    for (const side of [-1, 1]) {
      const px = side * pierX;
      colS.groundedBox(geos, 0xbab3a6, px, deckDy, 0, 1.95, 0.65, 1.80, 0.90);
      colS.groundedBox(geos, pal.gateBase, px, deckDy + 0.62, 0, 1.65, 6.20, 1.48, 0.35);
      colS.box(geos, pal.warmTrim, px, deckDy + 6.90, 0, 1.92, 0.24, 1.72);
      colS.box(geos, pal.gateAccent, px, deckDy + 3.70, 0.78, 0.26, 5.20, 0.10);
      // 翼墙实体连接段（无缝衔接到 ±8.6m 围墙端柱）
      colS.groundedBox(geos, pal.gateBase, side * 7.45, deckDy, 0, 2.30, 2.38, 0.56, 0.85);
      colS.box(geos, pal.warmTrim, side * 7.45, deckDy + 2.44, 0, 2.42, 0.16, 0.68);
      colS.groundedBox(geos, pal.warmStone, side * wingEndX, deckDy, 0, 0.58, 2.58, 0.58, 0.85);
      colS.box(geos, pal.warmTrim, side * wingEndX, deckDy + 2.64, 0, 0.70, 0.16, 0.70);
      // 收起态不锈钢伸缩门立柱（贴紧内墩壁，不侵入 10.2m 净宽）
      colS.groundedBox(geos, pal.ironDark, side * (clearHalf - 0.12), deckDy, 0, 0.24, 1.45, 0.40, 0.45);
    }
    // 门楼水平梁额（底部净高 5.95m，大巴畅通）
    colS.box(geos, pal.gateBase, 0, deckDy + 6.62, 0, 14.2, 1.35, 1.24);
    colS.box(geos, pal.warmTrim, 0, deckDy + 7.42, 0, 14.8, 0.26, 1.56);
    colS.box(geos, pal.gateAccent, 0, deckDy + 5.92, 0, 11.4, 0.14, 1.18);
    // 前后双面高清校名牌匾
    for (const fz of [0.66, -0.66]) {
      const signGeo = makeAtlasQuad(8.6, 1.18, 'gateMain');
      if (fz < 0) signGeo.rotateY(Math.PI);
      colSign.add(signGeo, 0xffffff, 0, deckDy + 6.62, fz, 1, 1, 1, 0, 0, 0, true);
    }
  } else if (style === 'university-arch' || style === 'academic-twin-wing') {
    // 风格 B：双柱石材书院/高职校门 + 双层檐口 + 宽幅校名横匾
    for (const side of [-1, 1]) {
      const px = side * pierX;
      colS.groundedBox(geos, 0xbab3a6, px, deckDy, 0, 1.92, 0.58, 1.72, 0.90);
      colS.groundedBox(geos, pal.warmStone, px, deckDy + 0.55, 0, 1.58, 5.95, 1.40, 0.35);
      colS.box(geos, pal.gateAccent, px, deckDy + 6.25, 0, 1.76, 0.38, 1.58);
      // 外翼辅助石墩与镂空铁艺隔栅
      colS.groundedBox(geos, pal.warmStone, side * 7.45, deckDy, 0, 2.35, 1.35, 0.52, 0.85);
      colS.box(geos, pal.warmTrim, side * 7.45, deckDy + 1.42, 0, 2.45, 0.14, 0.64);
      colS.box(geos, pal.ironDark, side * 7.45, deckDy + 2.32, 0, 2.20, 0.08, 0.08);
      for (const rx of [-0.6, 0, 0.6]) {
        colS.box(geos, pal.ironDark, side * 7.45 + rx, deckDy + 1.88, 0, 0.05, 0.88, 0.05);
      }
      colS.groundedBox(geos, pal.warmStone, side * wingEndX, deckDy, 0, 0.62, 2.65, 0.62, 0.85);
      colS.box(geos, pal.warmTrim, side * wingEndX, deckDy + 2.72, 0, 0.74, 0.16, 0.74);
      colS.groundedBox(geos, pal.ironDark, side * (clearHalf - 0.12), deckDy, 0, 0.24, 1.45, 0.40, 0.45);
    }
    colS.box(geos, pal.warmStone, 0, deckDy + 6.55, 0, 15.2, 1.18, 1.65);
    colS.box(geos, pal.warmTrim, 0, deckDy + 7.28, 0, 15.8, 0.28, 1.92);
    colS.box(geos, pal.gateGold, 0, deckDy + 5.92, 0, 14.6, 0.10, 1.50);
    for (const fz of [0.87, -0.87]) {
      const signGeo = makeAtlasQuad(9.2, 1.12, 'gateMain');
      if (fz < 0) signGeo.rotateY(Math.PI);
      colSign.add(signGeo, 0xffffff, 0, deckDy + 6.56, fz, 1, 1, 1, 0, 0, 0, true);
    }
  } else {
    // 风格 C（modern-cantilever）：现代简约大挑檐校园正门
    for (const side of [-1, 1]) {
      const px = side * pierX;
      colS.groundedBox(geos, 0xb8b2a6, px, deckDy, 0, 2.02, 0.55, 1.68, 0.90);
      colS.groundedBox(geos, pal.warmStone, px, deckDy + 0.52, 0, 1.72, 5.75, 1.38, 0.35);
      colS.box(geos, pal.gateAccent, px - side * 0.62, deckDy + 3.40, 0.72, 0.24, 5.40, 0.14);
      colS.groundedBox(geos, pal.warmStone, side * 7.45, deckDy, 0, 2.35, 2.25, 0.54, 0.85);
      colS.box(geos, pal.warmTrim, side * 7.45, deckDy + 2.32, 0, 2.45, 0.14, 0.66);
      colS.groundedBox(geos, pal.warmStone, side * wingEndX, deckDy, 0, 0.60, 2.55, 0.60, 0.85);
      colS.box(geos, pal.warmTrim, side * wingEndX, deckDy + 2.62, 0, 0.72, 0.16, 0.72);
      colS.groundedBox(geos, pal.ironDark, side * (clearHalf - 0.12), deckDy, 0, 0.24, 1.45, 0.40, 0.45);
    }
    // 宽体现代大挑檐雨棚（悬挑 16.4m × 深 2.6m，底部净高 6.0m）
    colS.box(geos, pal.warmStone, 0, deckDy + 6.38, 0, 16.4, 0.74, 2.60);
    colS.box(geos, pal.gateAccent, 0, deckDy + 6.84, 0, 16.8, 0.22, 2.76);
    colS.box(geos, pal.ironDark, 0, deckDy + 5.96, 0, 15.8, 0.10, 2.36);
    // 挑檐上方居中校名牌匾框
    colS.box(geos, pal.plaqueBgHex, 0, deckDy + 7.56, 0, 9.6, 1.24, 0.42);
    for (const fz of [0.24, -0.24]) {
      const signGeo = makeAtlasQuad(9.2, 1.12, 'gateMain');
      if (fz < 0) signGeo.rotateY(Math.PI);
      colSign.add(signGeo, 0xffffff, 0, deckDy + 7.56, fz, 1, 1, 1, 0, 0, 0, true);
    }
  }

  // 门外左翼嵌入校园宣传栏（0 挡道）
  const noticeGeo = makeAtlasQuad(1.95, 0.78, 'noticeBoard');
  colSign.add(noticeGeo, 0xffffff, -7.45, deckDy + 1.55, 0.32, 1, 1, 1, 0, 0, 0, true);

  // 3) 门后侧置门卫值班室（自动检测避让校内最近建筑，绝不穿楼或侵入主车道！）
  let boothSide = -1;
  const leftBoothW = localToWorldXZ(gx, gz, rotY, -7.1, -2.0);
  const rightBoothW = localToWorldXZ(gx, gz, rotY, 7.1, -2.0);
  let minLeftD = Infinity;
  let minRightD = Infinity;
  for (const b of blocks) {
    minLeftD = Math.min(minLeftD, pointDistToOBB(leftBoothW.x, leftBoothW.z, b));
    minRightD = Math.min(minRightD, pointDistToOBB(rightBoothW.x, rightBoothW.z, b));
  }
  if (minRightD > minLeftD) boothSide = 1;
  if (Math.max(minLeftD, minRightD) >= 2.2) {
    const bx = boothSide * 7.1;
    const bz = -2.1;
    colS.groundedBox(geos, pal.warmStone, bx, deckDy, bz, 2.6, 2.75, 2.3, 0.75);
    colS.box(geos, pal.gateAccent, bx, deckDy + 2.86, bz, 3.05, 0.24, 2.75);
    colG.box(geos, 0x3b6c92, bx - boothSide * 1.32, deckDy + 1.55, bz, 0.08, 1.18, 1.45);
    colG.box(geos, 0x3b6c92, bx, deckDy + 1.55, bz + 1.17, 1.55, 1.18, 0.08);
  }

  buckets.solid.push(...colS.entries);
  buckets.glass.push(...colG.entries);
  buckets.groundWalkable.push(...colW.entries);
  buckets.signAtlas.push(...colSign.entries);

  // 4) 闭合 3D 校园周界围墙：沿 `urbanDistrict.ring` 精确留出主大门与侧门缺口，并用返折墙将围墙两端无缝咬合到主大门 ±8.6m 端柱！
  const colWall = createLocalCollector(0, 0, 0, 0);
  const colFence = createLocalCollector(0, 0, 0, 0);
  const openings = [];
  const mainHalfArc = Math.min(9.5, arcTable.total * 0.12);
  openings.push({ sCenter: mgProj.s, half: mainHalfArc, isMain: true });

  // 收集去重后的次要侧门（距主门 >= 24m）
  const rawGates = Array.isArray(urbanDistrict?.gates) ? urbanDistrict.gates : [];
  const secGates = [];
  for (const g of rawGates) {
    if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.z)) continue;
    if (Math.hypot(g.x - gx, g.z - gz) < 24) continue;
    if (secGates.some((sg) => Math.hypot(sg.x - g.x, sg.z - g.z) < 22)) continue;
    const proj = projectOntoRingArcLen(g.x, g.z, ring, arcTable);
    if (proj.dist > 14) continue;
    secGates.push({ ...g, s: proj.s, pt: proj.pt });
    openings.push({ sCenter: proj.s, half: 4.8, isMain: false });
  }

  // 把主大门的左右端点精确连到围墙缺口两端（ZERO 缝隙！ZERO 悬浮孤门！）
  const ringEndA = pointAtArcLen(ring, arcTable, mgProj.s - mainHalfArc);
  const ringEndB = pointAtArcLen(ring, arcTable, mgProj.s + mainHalfArc);
  const gateLeftW = localToWorldXZ(gx, gz, rotY, -wingEndX, 0);
  const gateRightW = localToWorldXZ(gx, gz, rotY, wingEndX, 0);

  // 交叉距离匹配：避免围墙顺逆时针方向导致连线交叉！
  const directDist =
    Math.hypot(ringEndA.x - gateLeftW.x, ringEndA.z - gateLeftW.z) +
    Math.hypot(ringEndB.x - gateRightW.x, ringEndB.z - gateRightW.z);
  const crossDist =
    Math.hypot(ringEndA.x - gateRightW.x, ringEndA.z - gateRightW.z) +
    Math.hypot(ringEndB.x - gateLeftW.x, ringEndB.z - gateLeftW.z);

  if (directDist <= crossDist) {
    emitWallRun(mapCtx, colWall, colFence, geos, pal, gateLeftW.x, gateLeftW.z, ringEndA.x, ringEndA.z, true, false);
    emitWallRun(mapCtx, colWall, colFence, geos, pal, gateRightW.x, gateRightW.z, ringEndB.x, ringEndB.z, true, false);
  } else {
    emitWallRun(mapCtx, colWall, colFence, geos, pal, gateRightW.x, gateRightW.z, ringEndA.x, ringEndA.z, true, false);
    emitWallRun(mapCtx, colWall, colFence, geos, pal, gateLeftW.x, gateLeftW.z, ringEndB.x, ringEndB.z, true, false);
  }

  // 次要侧门朴素门柱
  for (const sg of secGates) {
    const pA = pointAtArcLen(ring, arcTable, sg.s - 4.8);
    const pB = pointAtArcLen(ring, arcTable, sg.s + 4.8);
    for (const pp of [pA, pB]) {
      const pgy = sampleGroundY(mapCtx, pp.x, pp.z, gy);
      colWall.groundedBox(geos, pal.warmStone, pp.x, pgy, pp.z, 0.85, 3.65, 0.85, 0.75);
      colWall.box(geos, pal.gateAccent, pp.x, pgy + 3.74, pp.z, 1.02, 0.22, 1.02);
    }
  }

  // 合并所有缺口区间（环状 [0, total)）后逐段生成实心围墙
  const total = arcTable.total;
  const blockedIntervals = [];
  for (const op of openings) {
    let a = op.sCenter - op.half;
    let b = op.sCenter + op.half;
    if (a < 0) {
      blockedIntervals.push([0, b]);
      blockedIntervals.push([a + total, total]);
    } else if (b > total) {
      blockedIntervals.push([a, total]);
      blockedIntervals.push([0, b - total]);
    } else {
      blockedIntervals.push([a, b]);
    }
  }
  blockedIntervals.sort((u, v) => u[0] - v[0]);
  const mergedBlocked = [];
  for (const iv of blockedIntervals) {
    if (!mergedBlocked.length || iv[0] > mergedBlocked[mergedBlocked.length - 1][1]) {
      mergedBlocked.push([iv[0], iv[1]]);
    } else {
      mergedBlocked[mergedBlocked.length - 1][1] = Math.max(mergedBlocked[mergedBlocked.length - 1][1], iv[1]);
    }
  }

  const isArcBlocked = (sMid) => {
    for (const [a, b] of mergedBlocked) {
      if (sMid >= a && sMid <= b) return true;
    }
    return false;
  };

  // 按环边切分并跳过被门洞占用的部分
  for (let i = 0; i < ring.length; i++) {
    const s0 = arcTable.cum[i];
    const s1 = arcTable.cum[i + 1];
    if (s1 - s0 < 0.6) continue;
    const cuts = [s0, s1];
    for (const [a, b] of mergedBlocked) {
      if (a > s0 && a < s1) cuts.push(a);
      if (b > s0 && b < s1) cuts.push(b);
    }
    cuts.sort((u, v) => u - v);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const ca = cuts[k];
      const cb = cuts[k + 1];
      if (cb - ca < 0.45) continue;
      if (isArcBlocked((ca + cb) * 0.5)) continue;
      const pA = pointAtArcLen(ring, arcTable, ca);
      const pB = pointAtArcLen(ring, arcTable, cb);
      emitWallRun(mapCtx, colWall, colFence, geos, pal, pA.x, pA.z, pB.x, pB.z, false, false);
    }
  }

  buckets.solid.push(...colWall.entries);
  buckets.fence.push(...colFence.entries);

  const tpY = sampleGroundY(mapCtx, tpX, tpZ, gy + deckDy);
  const tpYaw = Math.atan2(-nx, -nz);

  return {
    mainGate: { x: gx, z: gz, y: gy + deckDy, rotY, nx, nz },
    gatePos: { x: +gx.toFixed(2), y: +(gy + deckDy).toFixed(2), z: +gz.toFixed(2) },
    gateYaw: +rotY.toFixed(4),
    teleportPos: { x: +tpX.toFixed(2), y: +tpY.toFixed(2), z: +tpZ.toFixed(2) },
    teleportYaw: +tpYaw.toFixed(4),
    secGates,
  };
}

/* ============================================================================
 * 7. 实测校舍全面升级（SchoolBuildingKit.js）+ 互动教学楼正门 + 露天观景天台
 * ============================================================================ */

function buildSurveyedBuildingsAndPlayableHero(
  mapCtx,
  school,
  ring,
  blocks,
  heroBlock,
  mainGate,
  pal,
  geos,
  buckets,
  group
) {
  const campusCenter = ringCentroid(ring);
  const emit = { solid: buckets.solid, glass: buckets.glass, boxGeo: geos.box };

  // 先确定主教学楼哪一面朝向校园内部空地（最开阔、无邻楼与围墙遮挡）
  let heroEntranceSide = 1;
  if (heroBlock) {
    let bestScore = -Infinity;
    for (const side of [1, -1]) {
      const frontPt = localToWorldXZ(heroBlock.cx, heroBlock.cz, heroBlock.rotY, 0, side * (heroBlock.d * 0.5 + 3.2));
      const farPt = localToWorldXZ(heroBlock.cx, heroBlock.cz, heroBlock.rotY, 0, side * (heroBlock.d * 0.5 + 7.0));
      let minOtherBldg = 50;
      for (const ob of blocks) {
        if (ob === heroBlock) continue;
        minOtherBldg = Math.min(minOtherBldg, pointDistToOBB(frontPt.x, frontPt.z, ob));
        minOtherBldg = Math.min(minOtherBldg, pointDistToOBB(farPt.x, farPt.z, ob));
      }
      const inRingBonus = (pointInPoly(frontPt.x, frontPt.z, ring) ? 30 : -80) + (pointInPoly(farPt.x, farPt.z, ring) ? 20 : -40);
      const wallMargin = Math.min(18, signedDistToRing(frontPt.x, frontPt.z, ring));
      const gateDistPenalty = Math.hypot(frontPt.x - mainGate.x, frontPt.z - mainGate.z) * 0.12;
      const score = inRingBonus + Math.min(18, minOtherBldg) * 3.0 + wallMargin - gateDistPenalty;
      if (score > bestScore) {
        bestScore = score;
        heroEntranceSide = side;
      }
    }
  }

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const kind = classifyBuildingKind(b, campusCenter, mainGate);

    if (kind === 'hall') {
      emitCampusHallOrLab(emit, {
        cx: b.cx,
        cz: b.cz,
        baseY: b.baseY,
        w: b.w,
        d: b.d,
        h: b.h,
        rotY: b.rotY,
        floors: b.floors,
        slopeSkirt: 1.0,
        hasEntrance: !b.isHero,
        entranceSide: b.isHero ? heroEntranceSide : 1,
        hasLouvers: true,
        palette: pal.hallPalette,
      });
    } else if (kind === 'dorm') {
      emitDormitoryBlock(emit, {
        cx: b.cx,
        cz: b.cz,
        baseY: b.baseY,
        w: b.w,
        d: b.d,
        h: b.h,
        rotY: b.rotY,
        floors: b.floors,
        slopeSkirt: 1.0,
        hasEntrance: !b.isHero,
        entranceSide: 1,
        balconyBothSides: b.d >= 9.5,
        hasSolarHeaters: true,
        hasStairwell: b.w >= 20,
        palette: pal.dormPalette,
      });
    } else {
      emitGalleryTeachingBlock(emit, {
        cx: b.cx,
        cz: b.cz,
        baseY: b.baseY,
        w: b.w,
        d: b.d,
        h: b.h,
        rotY: b.rotY,
        floors: b.floors,
        slopeSkirt: 1.0,
        hasEntrance: !b.isHero,
        entranceSide: b.isHero ? heroEntranceSide : 1,
        doubleGallery: false,
        hasStairwell: b.w >= 18,
        stairSide: -1,
        palette: pal.teachPalette,
      });
    }
  }

  // 若极端情况无 heroBlock，构建一个兜底虚拟点防止 meta 缺字段
  if (!heroBlock) {
    const fallbackPos = localToWorldXZ(mainGate.x, mainGate.z, mainGate.rotY, 0, -18);
    const fy = sampleGroundY(mapCtx, fallbackPos.x, fallbackPos.z, mainGate.y);
    return {
      doorPos: { x: +fallbackPos.x.toFixed(2), y: +fy.toFixed(2), z: +fallbackPos.z.toFixed(2) },
      doorYaw: mainGate.rotY,
      rooftopSpawnPos: { x: +fallbackPos.x.toFixed(2), y: +(fy + 14).toFixed(2), z: +fallbackPos.z.toFixed(2) },
      rooftopSpawnYaw: mainGate.rotY,
      rooftopExitPos: { x: +fallbackPos.x.toFixed(2), y: +(fy + 14).toFixed(2), z: +fallbackPos.z.toFixed(2) },
      rooftopExitYaw: mainGate.rotY + Math.PI,
      rooftopBounds: { cx: fallbackPos.x, cz: fallbackPos.z, halfW: 8, halfD: 6, rotY: mainGate.rotY, y: fy + 14 },
    };
  }

  // -------------------------------------------------------------------------
  // A. 互动「教学楼正门」门廊（紧贴 heroBlock 开阔立面，按 F 进教室/广播站/天台）
  // -------------------------------------------------------------------------
  const doorRotY = heroEntranceSide > 0 ? heroBlock.rotY : heroBlock.rotY + Math.PI;
  const doorFaceXZ = localToWorldXZ(heroBlock.cx, heroBlock.cz, heroBlock.rotY, 0, heroEntranceSide * (heroBlock.d * 0.5));
  const doorGy = sampleGroundY(mapCtx, doorFaceXZ.x, doorFaceXZ.z, heroBlock.baseY);

  const colDW = createLocalCollector(doorFaceXZ.x, doorGy, doorFaceXZ.z, doorRotY);
  const colDS = createLocalCollector(doorFaceXZ.x, doorGy, doorFaceXZ.z, doorRotY);
  const colDG = createLocalCollector(doorFaceXZ.x, doorGy, doorFaceXZ.z, doorRotY);
  const colDSign = createLocalCollector(doorFaceXZ.x, doorGy, doorFaceXZ.z, doorRotY);

  // 两级迎宾石阶与平地基台（walkable）
  colDW.groundedBox(geos, 0xe4ded2, 0, 0.02, 1.30, 6.8, 0.16, 2.7, 0.72);
  colDW.box(geos, 0xf2ede2, 0, 0.24, 0.65, 5.8, 0.14, 1.45);
  colDW.box(geos, 0x9c2822, 0, 0.325, 0.80, 2.8, 0.025, 0.95);

  // 门厅立柱 + 挑檐雨棚 + 玻璃双开门 + 高亮顶条
  for (const side of [-1, 1]) {
    colDS.groundedBox(geos, pal.warmTrim, side * 2.45, 0, 1.55, 0.48, 3.85, 0.48, 0.70);
    colDS.box(geos, pal.gateAccent, side * 2.45, 3.78, 1.55, 0.60, 0.16, 0.60);
  }
  colDS.box(geos, pal.warmStone, 0, 4.10, 0.96, 6.2, 0.50, 2.45);
  colDS.box(geos, pal.gateAccent, 0, 4.44, 0.96, 6.4, 0.20, 2.62);
  colDS.box(geos, pal.ironDark, 0, 1.72, 0.06, 3.3, 2.95, 0.30);
  colDG.box(geos, 0x8fd6f8, 0, 1.65, 0.14, 2.80, 2.65, 0.08);
  colDS.box(geos, pal.ironDark, 0, 1.65, 0.19, 0.08, 2.65, 0.08);
  colDS.box(geos, pal.gateGold, -0.18, 1.38, 0.24, 0.06, 0.50, 0.07);
  colDS.box(geos, pal.gateGold, 0.18, 1.38, 0.24, 0.06, 0.50, 0.07);
  colDS.box(geos, 0xccf73a, 0, 3.22, 0.22, 3.35, 0.10, 0.08);

  const dSignQuad = makeAtlasQuad(5.4, 0.86, 'doorSign');
  colDSign.add(dSignQuad, 0xffffff, 0, 4.22, 2.24, 1, 1, 1, 0, 0, 0, true);

  buckets.groundWalkable.push(...colDW.entries);
  buckets.solid.push(...colDS.entries);
  buckets.glass.push(...colDG.entries);
  buckets.signAtlas.push(...colDSign.entries);

  const doorFrontXZ = localToWorldXZ(doorFaceXZ.x, doorFaceXZ.z, doorRotY, 0, 2.25);
  const doorPos = {
    x: +doorFrontXZ.x.toFixed(2),
    y: +sampleGroundY(mapCtx, doorFrontXZ.x, doorFrontXZ.z, doorGy).toFixed(2),
    z: +doorFrontXZ.z.toFixed(2),
  };

  // -------------------------------------------------------------------------
  // B. 真实可走露天观景天台（SchoolRooftopWalkableDeck_<id>，与主教学楼顶面无缝贴合！）
  //    - 宽度 <= 46m 时整顶覆盖并复用 SchoolBuildingKit 既有楼梯间顶屋挂天台铁门；
  //    - 超长楼宇（w > 46m，如 78m 长教学楼）在避开既有顶屋的洁净 +X 半幅构建 42m 观景天台与独立铁门楼梯间，
  //      彻底杜绝铁门/出口撞栏杆或双顶屋穿模！
  // -------------------------------------------------------------------------
  const roofRotY = heroBlock.rotY;
  const useOffsetDeck = heroBlock.w > 46.0;
  const roofW = useOffsetDeck ? Math.min(heroBlock.w * 0.56, 42.0) : clamp(heroBlock.w - 1.0, 10.0, 45.0);
  const roofD = clamp(heroBlock.d - 1.0, 6.5, 22.0);
  const roofOffX = useOffsetDeck ? heroBlock.w * 0.14 : 0;
  const roofCenterW = localToWorldXZ(heroBlock.cx, heroBlock.cz, roofRotY, roofOffX, 0);
  const deckTopY = heroBlock.baseY + heroBlock.h + 0.14;
  const hw = roofW * 0.5;
  const hd = roofD * 0.5;

  const colDeck = createLocalCollector(roofCenterW.x, deckTopY, roofCenterW.z, roofRotY);
  const colRProp = createLocalCollector(roofCenterW.x, deckTopY, roofCenterW.z, roofRotY);

  // 实心可走天台地板 + 分格防滑砖纹（下扎 0.95m 紧贴主楼屋面板）
  colDeck.box(geos, 0xcac5bb, 0, -0.45, 0, roofW, 0.90, roofD);
  const nxTiles = clamp(Math.round(roofW / 4.4), 3, 9);
  const nzTiles = clamp(Math.round(roofD / 3.8), 2, 5);
  const tw = (roofW - 0.8) / nxTiles;
  const td = (roofD - 0.8) / nzTiles;
  for (let ix = 0; ix < nxTiles; ix++) {
    for (let iz = 0; iz < nzTiles; iz++) {
      const tx = -((roofW - 0.8) * 0.5) + (ix + 0.5) * tw;
      const tz = -((roofD - 0.8) * 0.5) + (iz + 0.5) * td;
      colDeck.box(geos, (ix + iz) % 2 === 0 ? 0xd9d4ca : 0xcfc9be, tx, 0.015, tz, tw - 0.08, 0.03, td - 0.08);
    }
  }

  // 四周安全护栏（叠加在实心女儿墙上至 1.56m 总高，立柱+三道横杆真实 3D！）
  const wallT = 0.24;
  const fenceTopY = 1.56;
  const sides = [
    { len: roofW, x: 0, z: hd - wallT * 0.5, alongX: true },
    { len: roofW, x: 0, z: -hd + wallT * 0.5, alongX: true },
    { len: roofD - wallT * 2, x: hw - wallT * 0.5, z: 0, alongX: false },
    { len: roofD - wallT * 2, x: -hw + wallT * 0.5, z: 0, alongX: false },
  ];
  for (const s of sides) {
    for (const ry of [1.14, 1.36, fenceTopY]) {
      colRProp.box(geos, 0x5c6b7c, s.x, ry, s.z, s.alongX ? s.len : 0.075, 0.065, s.alongX ? 0.075 : s.len);
    }
    const postCount = Math.max(2, Math.round(s.len / 3.0));
    for (let pi = 0; pi <= postCount; pi++) {
      const t = pi / postCount - 0.5;
      const px = s.alongX ? s.x + t * (s.len - 0.25) : s.x;
      const pz = s.alongX ? s.z : s.z + t * (s.len - 0.25);
      colRProp.box(geos, 0x465464, px, 1.18, pz, 0.085, 0.82, 0.085);
    }
  }

  // 天台楼梯间铁门（整顶时直接挂在 SchoolBuildingKit 既有顶屋 +X 面；偏置天台或无顶屋时在西端新建独立楼梯间）
  const hasKitPenthouse =
    !useOffsetDeck &&
    heroBlock.w >= 14 &&
    heroBlock.d >= 8 &&
    classifyBuildingKind(heroBlock, campusCenter, mainGate) !== 'hall';
  const kitPw = clamp(heroBlock.w * 0.14, 3.6, 5.8);
  const kitPd = clamp(heroBlock.d * 0.34, 3.2, 5.2);
  const ownPw = Math.min(3.6, roofW * 0.26);
  const ownPd = Math.min(3.2, roofD * 0.44);
  const cabX = hasKitPenthouse
    ? clamp(-heroBlock.w * 0.32, -heroBlock.w * 0.5 + kitPw * 0.5 + 1.4, heroBlock.w * 0.5 - kitPw * 0.5 - 1.4)
    : -hw + ownPw * 0.5 + 1.4;
  const cabZ = 0;
  const actualPw = hasKitPenthouse ? kitPw : ownPw;

  if (!hasKitPenthouse) {
    colRProp.box(geos, pal.warmStone, cabX, 1.28, cabZ, ownPw, 2.56, ownPd);
    colRProp.box(geos, pal.gateAccent, cabX, 2.66, cabZ, ownPw + 0.4, 0.22, ownPd + 0.4);
  }

  // 铁门装在楼梯间朝向宽阔天台中央的 +X 立面
  const doorLocalX = cabX + actualPw * 0.5 + 0.05;
  colRProp.box(geos, 0x3b4856, doorLocalX, 1.12, cabZ, 0.14, 2.22, 1.24);
  colRProp.box(geos, 0x4c6b86, doorLocalX + 0.05, 1.08, cabZ, 0.08, 2.04, 1.04);
  colRProp.box(geos, 0xccf73a, doorLocalX + 0.08, 2.34, cabZ, 0.10, 0.12, 1.08);

  // 日落观景木长椅（置天台远端靠栏杆处，0 遮挡出生点与第三人称相机！）
  const benchX = Math.min(hw - 2.6, Math.max(2.0, hw * 0.55));
  const benchZ = hd - 1.35;
  if (roofW >= 14 && roofD >= 7.5) {
    addLocalBench(group,roofCenterW.x,deckTopY,roofCenterW.z,roofRotY,benchX,.52,benchZ,0,2.05,'天台长椅');
    colRProp.box(geos, 0x3b4450, benchX - 0.85, 0.24, benchZ, 0.12, 0.48, 0.50);
    colRProp.box(geos, 0x3b4450, benchX + 0.85, 0.24, benchZ, 0.12, 0.48, 0.50);
    colRProp.box(geos, 0xb87640, benchX, 0.48, benchZ, 2.05, 0.08, 0.52);
    colRProp.box(geos, 0xa86834, benchX, 0.74, benchZ - 0.22, 2.05, 0.40, 0.08, -0.18, 0, 0);
  }

  buckets.rooftopWalkable.push(...colDeck.entries);
  buckets.solid.push(...colRProp.entries);

  // 出生点位于楼梯间另一侧完全开阔的天台中央偏右（0 障碍、0 相机穿模！）
  const exitLocalX = Math.min(hw - 1.6, doorLocalX + 1.35);
  const spawnLocalX = clamp(Math.max(exitLocalX + 2.8, hw * 0.25), -hw + 2.0, hw - 2.2);
  const spawnLocalZ = 0;

  const spawnXZ = localToWorldXZ(roofCenterW.x, roofCenterW.z, roofRotY, spawnLocalX, spawnLocalZ);
  const exitXZ = localToWorldXZ(roofCenterW.x, roofCenterW.z, roofRotY, exitLocalX, cabZ);

  return {
    doorPos,
    doorYaw: +doorRotY.toFixed(4),
    rooftopSpawnPos: { x: +spawnXZ.x.toFixed(2), y: +deckTopY.toFixed(2), z: +spawnXZ.z.toFixed(2) },
    rooftopSpawnYaw: +doorRotY.toFixed(4),
    rooftopExitPos: { x: +exitXZ.x.toFixed(2), y: +deckTopY.toFixed(2), z: +exitXZ.z.toFixed(2) },
    rooftopExitYaw: +(roofRotY - Math.PI * 0.5).toFixed(4),
    rooftopBounds: {
      cx: +roofCenterW.x.toFixed(2),
      cz: +roofCenterW.z.toFixed(2),
      halfW: +(hw - 0.45).toFixed(2),
      halfD: +(hd - 0.45).toFixed(2),
      rotY: +roofRotY.toFixed(4),
      y: +deckTopY.toFixed(2),
    },
  };
}

/* ============================================================================
 * 8. 实测运动场（田径跑道/足球场/绿红篮球场/网球场）+ 升旗台国旗杆 + 校训石 + 绿地与校园树
 * ============================================================================ */

function emitBasketballCourt(colW, colS, geos, lx, lz, L, W) {
  colW.groundedBox(geos, 0xb8483c, lx, 0.02, lz, L, 0.10, W, 0.78);
  colW.box(geos, 0x3b8658, lx, 0.135, lz, Math.max(4, L - 2.4), 0.03, Math.max(4, W - 2.0));
  colW.box(geos, 0xf4f6f8, lx, 0.155, lz, 0.14, 0.015, Math.max(4, W - 2.0));
  colW.add(geos.torus, 0xf4f6f8, lx, 0.16, lz, 1.8, 0.06, 1.8);
  const hoopX = Math.max(3.5, L * 0.5 - 1.0);
  for (const side of [-1, 1]) {
    colS.cyl(geos, 0x3a4858, lx + side * hoopX, 0.12, lz, 0.08, 3.25);
    colS.box(geos, 0xf2f4f6, lx + side * (hoopX - 0.75), 3.12, lz, 0.08, 1.02, 1.68);
    colS.box(geos, 0xd85234, lx + side * (hoopX - 0.92), 2.90, lz, 0.34, 0.05, 0.34);
  }
}

function buildSportsPitches(mapCtx, pitches, geos, buckets) {
  const TRACK_RED = 0xa64638;
  const PITCH_GREEN = 0x5c8d45;
  const PITCH_STRIPE = 0x679a4e;

  for (let i = 0; i < pitches.length; i++) {
    const p = pitches[i];
    let maxY = sampleGroundY(mapCtx, p.cx, p.cz, -2.0);
    const hw = p.w * 0.42;
    const hd = p.d * 0.42;
    for (const lx of [-hw, 0, hw]) {
      for (const lz of [-hd, 0, hd]) {
        const wp = localToWorldXZ(p.cx, p.cz, p.rotY, lx, lz);
        maxY = Math.max(maxY, sampleGroundY(mapCtx, wp.x, wp.z, maxY));
      }
    }
    const py = maxY + 0.09;
    const colW = createLocalCollector(p.cx, py, p.cz, p.rotY);
    const colS = createLocalCollector(p.cx, py, p.cz, p.rotY);

    if (p.sport === 'soccer' || (p.w >= 68 && p.d >= 40 && p.sport !== 'basketball')) {
      // 标准红塑胶跑道 + 真草条纹足球场 + 球门
      const trackR = clamp(p.d * 0.49, 18, 44);
      const straightL = Math.max(12, p.w - trackR * 2);
      colW.groundedBox(geos, TRACK_RED, 0, 0.02, 0, straightL, 0.12, trackR * 2, 0.85);
      colW.cyl(geos, TRACK_RED, -straightL * 0.5, -0.72, 0, trackR, 0.86, true);
      colW.cyl(geos, TRACK_RED, straightL * 0.5, -0.72, 0, trackR, 0.86, true);

      const grassR = Math.max(10, trackR - 7.5);
      colW.box(geos, PITCH_GREEN, 0, 0.16, 0, straightL, 0.05, grassR * 2);
      colW.cyl(geos, PITCH_GREEN, -straightL * 0.5, 0.135, 0, grassR, 0.05, true);
      colW.cyl(geos, PITCH_GREEN, straightL * 0.5, 0.135, 0, grassR, 0.05, true);

      const stripeCount = Math.min(7, Math.max(3, Math.floor(straightL / 12)));
      const stripeW = straightL / stripeCount;
      for (let s = 0; s < stripeCount; s += 2) {
        const sx = -straightL * 0.5 + (s + 0.5) * stripeW;
        colW.box(geos, PITCH_STRIPE, sx, 0.19, 0, stripeW * 0.92, 0.02, grassR * 1.9);
      }
      // 白线 + 中圈 + 球门
      colW.box(geos, 0xf4f6f8, 0, 0.205, 0, 0.20, 0.02, grassR * 1.9);
      colW.add(geos.torus, 0xf4f6f8, 0, 0.215, 0, Math.min(8.5, grassR * 0.28), 0.08, Math.min(8.5, grassR * 0.28));
      const goalX = straightL * 0.5 + grassR * 0.35;
      for (const gx of [-goalX, goalX]) {
        colS.box(geos, 0xf2f4f6, gx, 1.22, -3.4, 0.12, 2.44, 0.12);
        colS.box(geos, 0xf2f4f6, gx, 1.22, 3.4, 0.12, 2.44, 0.12);
        colS.box(geos, 0xf2f4f6, gx, 2.44, 0, 0.12, 0.12, 6.92);
      }
    } else if (p.sport === 'tennis') {
      colW.groundedBox(geos, 0x3b6c94, 0, 0.02, 0, p.w, 0.10, p.d, 0.78);
      colW.box(geos, 0x2f7d58, 0, 0.135, 0, Math.max(6, p.w - 2.2), 0.03, Math.max(4, p.d - 2.0));
      colS.cyl(geos, 0x384654, 0, 0.12, -p.d * 0.42, 0.06, 1.05);
      colS.cyl(geos, 0x384654, 0, 0.12, p.d * 0.42, 0.06, 1.05);
      colS.box(geos, 0xebeff2, 0, 0.65, 0, 0.05, 0.85, p.d * 0.82);
    } else if (p.w >= 46 || p.d >= 30) {
      // 大片多连片篮球场（如十五中、铁五中）：整齐切分为标准 26m×14m 并排球场！
      const cols = clamp(Math.floor(p.w / 28), 1, 3);
      const rows = clamp(Math.floor(p.d / 16), 1, 3);
      const cellW = p.w / cols;
      const cellD = p.d / rows;
      colW.groundedBox(geos, 0xcac5bc, 0, -0.02, 0, p.w + 1.0, 0.08, p.d + 1.0, 0.80);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lx = -p.w * 0.5 + (c + 0.5) * cellW;
          const lz = -p.d * 0.5 + (r + 0.5) * cellD;
          emitBasketballCourt(colW, colS, geos, lx, lz, Math.min(26.5, cellW - 1.8), Math.min(14.0, cellD - 1.6));
        }
      }
    } else {
      emitBasketballCourt(colW, colS, geos, 0, 0, p.w, p.d);
    }

    buckets.groundWalkable.push(...colW.entries);
    buckets.solid.push(...colS.entries);
  }
}

function buildFlagPlazaMottoAndLawns(mapCtx, school, ring, blocks, pitches, openRects, mainGate, doorPos, pal, geos, buckets) {
  // 1) 在校园真实空地中寻找 0 建筑/0 操场重叠的升旗广场坐标
  const candidates = [];
  if (school?.plazaAnchor && Number.isFinite(school.plazaAnchor.x) && Number.isFinite(school.plazaAnchor.z)) {
    candidates.push({ x: school.plazaAnchor.x, z: school.plazaAnchor.z, bonus: 25 });
  }
  if (Array.isArray(openRects)) {
    for (const r of openRects) {
      if (r && Number.isFinite(r.cx) && Number.isFinite(r.cz)) {
        candidates.push({ x: r.cx, z: r.cz, bonus: 15 });
      }
    }
  }
  for (const distIn of [18, 26, 34, 14, 42]) {
    for (const lx of [0, -14, 14, -24, 24]) {
      const p = localToWorldXZ(mainGate.x, mainGate.z, mainGate.rotY, lx, -distIn);
      candidates.push({ x: p.x, z: p.z, bonus: 10 });
    }
  }
  const c = ringCentroid(ring);
  candidates.push({ x: c.x, z: c.z, bonus: 0 });

  let bestPlaza = null;
  let bestScore = -Infinity;
  for (const cand of candidates) {
    if (!pointInPoly(cand.x, cand.z, ring)) continue;
    let minBldg = 50;
    for (const b of blocks) {
      minBldg = Math.min(minBldg, pointDistToOBB(cand.x, cand.z, b));
    }
    let minPitch = 50;
    for (const p of pitches) {
      minPitch = Math.min(minPitch, pointDistToOBB(cand.x, cand.z, p));
    }
    const wallClear = signedDistToRing(cand.x, cand.z, ring);
    const gateClear = Math.hypot(cand.x - mainGate.x, cand.z - mainGate.z);
    const doorClear = doorPos ? Math.hypot(cand.x - doorPos.x, cand.z - doorPos.z) : 20;

    if (minBldg < 3.8 || gateClear < 9.0 || doorClear < 4.5) continue;
    const score =
      cand.bonus +
      Math.min(14, minBldg) * 3.0 +
      Math.min(10, minPitch) * 2.5 +
      Math.min(12, wallClear) * 1.5 -
      Math.abs(gateClear - 24) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestPlaza = { x: cand.x, z: cand.z, clearR: Math.min(minBldg, minPitch, wallClear) };
    }
  }

  if (!bestPlaza) {
    const fb = localToWorldXZ(mainGate.x, mainGate.z, mainGate.rotY, 0, -14);
    bestPlaza = { x: fb.x, z: fb.z, clearR: 5.5 };
  }

  const plRot = mainGate.rotY;
  const compact = bestPlaza.clearR < 7.5;
  const padW = compact ? 10.5 : 15.0;
  const padD = compact ? 8.5 : 11.5;

  let plMaxY = sampleGroundY(mapCtx, bestPlaza.x, bestPlaza.z, -2.0);
  for (const lx of [-padW * 0.4, 0, padW * 0.4]) {
    for (const lz of [-padD * 0.4, 0, padD * 0.4]) {
      const wp = localToWorldXZ(bestPlaza.x, bestPlaza.z, plRot, lx, lz);
      plMaxY = Math.max(plMaxY, sampleGroundY(mapCtx, wp.x, wp.z, plMaxY));
    }
  }
  const plY = plMaxY + 0.09;

  const colW = createLocalCollector(bestPlaza.x, plY, bestPlaza.z, plRot);
  const colS = createLocalCollector(bestPlaza.x, plY, bestPlaza.z, plRot);
  const colSign = createLocalCollector(bestPlaza.x, plY, bestPlaza.z, plRot);

  // 升旗广场石铺底板 + 四周清爽草坪边带
  colW.groundedBox(geos, 0x6d9647, 0, -0.02, 0, padW + 3.2, 0.08, padD + 3.2, 0.80);
  colW.groundedBox(geos, 0xd8d3c9, 0, 0.03, 0, padW, 0.08, padD, 0.78);
  colW.box(geos, 0xe6e1d7, 0, 0.085, 0, padW - 1.2, 0.025, padD - 1.2);

  // 两级白石升旗台（居中偏左）+ 汉白玉矮护栏柱 + 13.8m 锥形不锈钢国旗杆 + 金顶珠
  const flagLx = compact ? -1.4 : -2.2;
  const flagLz = 0;
  colW.groundedBox(geos, 0xebe6dc, flagLx, 0.08, flagLz, 4.4, 0.22, 4.4, 0.55);
  colW.box(geos, 0xf6f2ea, flagLx, 0.36, flagLz, 3.2, 0.20, 3.2);
  for (const sx of [-1.42, 1.42]) {
    for (const sz of [-1.42, 1.42]) {
      colS.box(geos, 0xf2ede3, flagLx + sx, 0.72, flagLz + sz, 0.16, 0.54, 0.16);
    }
  }
  colS.cyl(geos, 0xa2aab2, flagLx, 0.46, flagLz, 0.28, 0.22, true);
  colS.add(geos.taperedPole, 0xe0e7ee, flagLx, 0.46 + 6.9, flagLz, 0.11, 13.8, 0.11);
  colS.add(geos.sphere, 0xe8be46, flagLx, 0.46 + 13.95, flagLz, 0.28, 0.28, 0.28);

  // 朴素真实校园校训石（置升旗台右侧，刻该校真实校训，0 虚构怪雕像！）
  const stoneLx = compact ? 2.8 : 3.8;
  const stoneLz = 0.2;
  colS.groundedBox(geos, 0xcac4b8, stoneLx, 0.08, stoneLz, 3.4, 0.38, 1.35, 0.55);
  colS.add(geos.boulder, 0xd6cebf, stoneLx, 1.38, stoneLz, 2.95, 1.85, 0.92);
  const mottoQuad = makeAtlasQuad(2.45, 0.88, 'mottoStone');
  colSign.add(mottoQuad, 0xffffff, stoneLx, 1.42, stoneLz + 0.47, 1, 1, 1, 0, 0, 0, true);

  // 校园广播杆（置广场后角，支持全校广播声波脉冲与下课铃）
  const paLx = compact ? 3.8 : 5.4;
  const paLz = compact ? -2.8 : -3.8;
  colS.groundedBox(geos, 0x86909c, paLx, 0.08, paLz, 0.62, 0.46, 0.62, 0.55);
  colS.add(geos.taperedPole, 0xd4dce4, paLx, 0.52 + 4.2, paLz, 0.095, 8.4, 0.095);
  colS.box(geos, 0x455364, paLx, 8.75, paLz, 1.15, 0.09, 0.09);
  for (const side of [-1, 1]) {
    colS.add(geos.coneHorn, 0xeaf0f5, paLx + side * 0.54, 8.78, paLz + 0.20, 0.24, 0.58, 0.24, Math.PI * 0.56, side * 0.36, 0);
  }

  buckets.groundWalkable.push(...colW.entries);
  buckets.solid.push(...colS.entries);
  buckets.signAtlas.push(...colSign.entries);

  // 2) 在其余未占用 openRects 中铺设整洁校园草坪（绝不穿楼、绝不压操场、绝不盖前坪！）
  if (Array.isArray(openRects)) {
    const colLawn = createLocalCollector(0, 0, 0, 0);
    let lawnsAdded = 0;
    for (const r of openRects) {
      if (lawnsAdded >= 2) break;
      if (!r || !Number.isFinite(r.cx) || !Number.isFinite(r.cz)) continue;
      if (Math.hypot(r.cx - bestPlaza.x, r.cz - bestPlaza.z) < 16) continue;
      if (Math.hypot(r.cx - mainGate.x, r.cz - mainGate.z) < 18) continue;
      const lw = clamp(Number(r.w) * 0.55 || 16, 10, 26);
      const ld = clamp(Number(r.d) * 0.55 || 12, 8, 22);
      const lrot = Number(r.rotY) || 0;
      let clear = true;
      for (const [lx, lz] of [[0, 0], [-lw * 0.48, -ld * 0.48], [lw * 0.48, -ld * 0.48], [lw * 0.48, ld * 0.48], [-lw * 0.48, ld * 0.48]]) {
        const wp = localToWorldXZ(r.cx, r.cz, lrot, lx, lz);
        if (!pointInPoly(wp.x, wp.z, ring)) { clear = false; break; }
        for (const b of blocks) if (pointDistToOBB(wp.x, wp.z, b) < 2.2) { clear = false; break; }
        if (!clear) break;
        for (const p of pitches) if (pointDistToOBB(wp.x, wp.z, p) < 2.2) { clear = false; break; }
        if (!clear) break;
      }
      if (!clear) continue;
      const ly = sampleGroundY(mapCtx, r.cx, r.cz, -2.0) + 0.06;
      colLawn.groundedBox(geos, 0x6a9346, r.cx, ly, r.cz, lw, 0.08, ld, 0.72, 0, lrot, 0);
      lawnsAdded++;
    }
    buckets.groundWalkable.push(...colLawn.entries);
  }

  const flagW = localToWorldXZ(bestPlaza.x, bestPlaza.z, plRot, flagLx, flagLz);
  const paW = localToWorldXZ(bestPlaza.x, bestPlaza.z, plRot, paLx, paLz);

  return {
    plazaPos: { x: +bestPlaza.x.toFixed(2), y: +(plY + 0.10).toFixed(2), z: +bestPlaza.z.toFixed(2) },
    flagAnchor: { x: flagW.x, y: plY + 0.46 + 12.75, z: flagW.z, rotY: plRot + 0.35 },
    paSpeakerPos: { x: +paW.x.toFixed(2), y: +(plY + 8.75).toFixed(2), z: +paW.z.toFixed(2) },
  };
}

function buildCampusTrees(mapCtx, school, ring, blocks, pitches, mainGate, secGates, plazaPos, doorPos, geos, buckets) {
  const spots = [];
  const seed = hashString(school?.id || school?.name || 'trees');
  const maxTrees = 26;

  const tryAddTree = (tx, tz, isBauhinia, scale) => {
    if (spots.length >= maxTrees) return;
    if (!pointInPoly(tx, tz, ring)) return;
    if (signedDistToRing(tx, tz, ring) < 2.2) return;
    if (Math.hypot(tx - mainGate.x, tz - mainGate.z) < 12.5) {
      // 严禁落入主门前坪与车道中轴
      const loc = worldToLocalXZ(mainGate.x, mainGate.z, mainGate.rotY, tx, tz);
      if (Math.abs(loc.lx) < 7.2 && loc.lz > -15 && loc.lz < 14) return;
    }
    for (const sg of secGates) {
      if (Math.hypot(tx - sg.x, tz - sg.z) < 9.0) return;
    }
    if (doorPos && Math.hypot(tx - doorPos.x, tz - doorPos.z) < 5.5) return;
    if (plazaPos && Math.hypot(tx - plazaPos.x, tz - plazaPos.z) < 6.0) return;
    for (const b of blocks) {
      if (pointDistToOBB(tx, tz, b) < 4.2) return;
    }
    for (const p of pitches) {
      if (pointDistToOBB(tx, tz, p) < 3.2) return;
    }
    for (const sp of spots) {
      if (Math.hypot(tx - sp.x, tz - sp.z) < 7.2) return;
    }
    spots.push({ x: tx, z: tz, isBauhinia, scale });
  };

  // 1) 主校门内侧左右对称浓荫榕树与柳州洋紫荆花树
  for (const [lx, lz, bau, sc] of [
    [-8.6, -6.0, false, 1.18],
    [8.6, -6.0, false, 1.18],
    [-8.4, -14.5, true, 1.05],
    [8.4, -14.5, true, 1.05],
  ]) {
    const p = localToWorldXZ(mainGate.x, mainGate.z, mainGate.rotY, lx, lz);
    tryAddTree(p.x, p.z, bau, sc);
  }

  // 2) 沿校园闭合围墙内侧退距 3.8m 整齐列植绿荫树与洋紫荆
  const areaSign = signedArea2D(ring) >= 0 ? 1 : -1;
  let treeIdx = 0;
  for (let i = 0; i < ring.length && spots.length < maxTrees; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 12) continue;
    // 法向朝向多边形内部
    let inX = (-((z2 - z1) / len)) * areaSign;
    let inZ = (((x2 - x1) / len)) * areaSign;
    const midX = (x1 + x2) * 0.5;
    const midZ = (z1 + z2) * 0.5;
    if (!pointInPoly(midX + inX * 3.0, midZ + inZ * 3.0, ring)) {
      inX = -inX;
      inZ = -inZ;
    }
    const count = Math.max(1, Math.floor(len / 20));
    for (let k = 0; k < count && spots.length < maxTrees; k++) {
      const t = (k + 0.5) / count;
      const wx = x1 + (x2 - x1) * t + inX * 3.8;
      const wz = z1 + (z2 - z1) * t + inZ * 3.8;
      const isBau = ((treeIdx + seed) % 4) === 0;
      const sc = 0.92 + ((treeIdx * 37 + seed) % 5) * 0.07;
      tryAddTree(wx, wz, isBau, sc);
      treeIdx++;
    }
  }

  if (spots.length === 0) return;

  const colT = createLocalCollector(0, 0, 0, 0);
  const colTrunks = createLocalCollector(0, 0, 0, 0);
  const banyanColors = [0x3d7e42, 0x478a49, 0x52944c];
  const bauhiniaColors = [0xe889ae, 0xee9ec0, 0xdf78a2];

  for (let i = 0; i < spots.length; i++) {
    const t = spots[i];
    const gy = sampleGroundY(mapCtx, t.x, t.z, -2.0);
    const sc = t.scale || 1.0;
    const rotY = (i * 1.37) % (Math.PI * 2);
    const crownHex = t.isBauhinia
      ? bauhiniaColors[i % bauhiniaColors.length]
      : banyanColors[i % banyanColors.length];
    colTrunks.add(geos.treeTrunk, 0x725942, t.x, gy - 0.15, t.z, sc, sc, sc, 0, rotY, 0, false);
    colT.add(geos.treeCrown, crownHex, t.x, gy - 0.15, t.z, sc, sc * (0.94 + (i % 3) * 0.06), sc, 0, rotY, 0, false);
  }

  buckets.treeTrunks.push(...colTrunks.entries);
  buckets.trees.push(...colT.entries);
}

/* ============================================================================
 * 9. 主导出工厂：createSurveyedPublicSchoolCampus({ mapCtx, school, geometryData, urbanDistrict })
 * ============================================================================ */

export function createSurveyedPublicSchoolCampus({
  footprints = null,
  mapCtx = null,
  school = null,
  geometryData = null,
  urbanDistrict = null,
} = {}) {
  const safeSchool = school || {
    id: urbanDistrict?.id || 'surveyed-school',
    districtId: urbanDistrict?.id || 'school_unknown',
    name: urbanDistrict?.name || '柳州公办中学',
    shortName: urbanDistrict?.name || '柳州中学',
    tier: 'middle_school',
    district: '柳州市',
    motto: '立德树人，知行合一',
    center: { x: Number(urbanDistrict?.cx) || 0, z: Number(urbanDistrict?.cz) || 0 },
  };

  const schoolId = String(safeSchool.id || safeSchool.districtId || 'surveyed-school');
  const group = new THREE.Group();
  group.name = `PublicSchoolCampus_${schoolId}`;

  const geos = getSharedGeos();
  const mats = getSharedMaterials();
  const signMat = getSchoolSignMaterial(safeSchool);
  const pal = deriveSchoolPalettes(safeSchool);

  const ring = resolveCampusRing(safeSchool, urbanDistrict);
  const pitches = Array.isArray(urbanDistrict?.pitches)
    ? urbanDistrict.pitches.map(normalizePitch).filter(Boolean)
    : [];
  const openRects = Array.isArray(urbanDistrict?.openRects) ? urbanDistrict.openRects : [];

  // 严格 7 桶合批（常驻可见 Mesh 严格 <= 7！）
  const buckets = {
    solid: [],
    fence: [],
    glass: [],
    groundWalkable: [],
    rooftopWalkable: [],
    signAtlas: [],
    treeTrunks: [],
    trees: [],
  };

  // 先预解析主大门信息供建筑朝向与兜底生成使用
  const rawMg = safeSchool.mainGate || (urbanDistrict?.gates && urbanDistrict.gates[0]) || {
    x: ring[0][0],
    z: ring[0][1],
    nx: 0,
    nz: 1,
    rotY: 0,
  };
  const preGate = {
    x: Number(rawMg.x) || 0,
    z: Number(rawMg.z) || 0,
    rotY: Number.isFinite(rawMg.rotY) ? rawMg.rotY : Math.atan2(rawMg.nx || 0, rawMg.nz || 1),
  };

  // 1) 提取并拆翼校内全部实测建筑
  const { blocks, heroBlock } = extractCampusBuildings(
    mapCtx,
    safeSchool,
    geometryData,
    ring,
    pitches,
    preGate,
    openRects,
    footprints
  );

  // 2) 构建无缝齐平柳州实景校门 + 闭合 3D 校园围墙 + 平整入校前坪
  const gateRes = buildMainGateAndPerimeterWall(
    mapCtx,
    safeSchool,
    urbanDistrict,
    ring,
    blocks,
    geometryData,
    geos,
    pal,
    buckets
  );

  // 3) 构建全校 SchoolBuildingKit 立体校舍 + 互动教学楼正门 + 露天可走观景天台
  const tbRes = buildSurveyedBuildingsAndPlayableHero(
    mapCtx,
    safeSchool,
    ring,
    blocks,
    heroBlock,
    gateRes.mainGate,
    pal,
    geos,
    buckets,
    group
  );

  // 4) 构建实测运动场（田径跑道/足球场/绿红篮球场）
  buildSportsPitches(mapCtx, pitches, geos, buckets);

  // 5) 构建升旗台国旗杆 + 校训石 + 校园广播杆 + 校园草坪
  const plazaRes = buildFlagPlazaMottoAndLawns(
    mapCtx,
    safeSchool,
    ring,
    blocks,
    pitches,
    openRects,
    gateRes.mainGate,
    tbRes.doorPos,
    pal,
    geos,
    buckets
  );

  // 6) 构建零重叠校园大榕树与洋紫荆花树（1 合批 Mesh）
  buildCampusTrees(
    mapCtx,
    safeSchool,
    ring,
    blocks,
    pitches,
    gateRes.mainGate,
    gateRes.secGates,
    plazaRes.plazaPos,
    tbRes.doorPos,
    geos,
    buckets
  );

  function mountMerged(entries, mat, name, opts = {}) {
    if (!entries || entries.length === 0) return null;
    if (opts.keepUv) {
      for (let i = 0; i < entries.length; i++) {
        entries[i].keepUv = true;
        entries[i].bakeVertexColor = false;
      }
    }
    const mergedGeo = mergeWithVertexColors(entries, { name: `${name}_Geo` });
    disposeTempGeos(entries);
    if (!mergedGeo) return null;
    const mesh = new THREE.Mesh(mergedGeo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) mesh.userData.skipAnimeOutline = true;
    group.add(mesh);
    return mesh;
  }

  // 1) solidArch
  mountMerged(buckets.solid, mats.solidMat, `SurveyedSchoolSolidArch_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: false,
    obstacle: true,
  });
  // 1b) perimeter iron fence rails & pickets（细铁艺栅栏显式 isThinBarrier 防止被 MIN_WALL_HEIGHT 过滤）
  mountMerged(buckets.fence, mats.solidMat, `SurveyedSchoolPerimeterFence_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: false,
    obstacle: true,
    isThinBarrier: true,
  });
  // 2) glass
  mountMerged(buckets.glass, mats.glassMat, `SurveyedSchoolGlass_${schoolId}`, {
    castShadow: false,
    receiveShadow: false,
    walkable: false,
    obstacle: false,
    skipOutline: true,
  });
  // 3) groundWalkable
  mountMerged(buckets.groundWalkable, mats.walkableMat, `SurveyedSchoolGroundWalkable_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: true,
    obstacle: false,
  });
  // 4) rooftopWalkable
  mountMerged(buckets.rooftopWalkable, mats.walkableMat, `SchoolRooftopWalkableDeck_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: true,
    obstacle: false,
  });
  // 5) signAtlas
  mountMerged(buckets.signAtlas, signMat, `SurveyedSchoolSignAtlas_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: false,
    obstacle: false,
    skipOutline: true,
    keepUv: true,
  });
  // 6) flag（迎风飘动红旗）
  const flagPivot = new THREE.Group();
  flagPivot.name = `SchoolFlagPivot_${schoolId}`;
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = `SchoolFlagMesh_${schoolId}`;
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  group.add(flagPivot);
  // 7) tree trunks (solid obstacle) & canopies (non-obstacle)
  mountMerged(buckets.treeTrunks, mats.treesMat, `SurveyedSchoolTreeTrunks_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: false,
    obstacle: true,
  });
  mountMerged(buckets.trees, mats.treesMat, `SurveyedSchoolTrees_${schoolId}`, {
    castShadow: false,
    receiveShadow: true,
    walkable: false,
    obstacle: false,
  });

  // 默认隐藏的校园广播声波脉冲光环（平时 visible = false，0 常驻 Draw Call！）
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = `SchoolPaPulseRing_${schoolId}`;
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  group.add(paPulseRing);

  // 距离裁剪中心与包围盒（<= 720m 激活，超出立即隐藏 0 GPU Draw Call！）
  const centroid = ringCentroid(ring);
  const centerX = Number.isFinite(safeSchool.center?.x) ? safeSchool.center.x : centroid.x;
  const centerZ = Number.isFinite(safeSchool.center?.z) ? safeSchool.center.z : centroid.z;
  let elapsed = 0;
  let lastNight = -1;
  let pulseTimer = 0;

  function triggerBroadcastPulse(durationSec = 9.0) {
    pulseTimer = Math.max(pulseTimer, durationSec);
    return true;
  }

  function update(dt = 0.016, nightFactor = 0, cameraPos = null, isBroadcastActive = false) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    elapsed += safeDt;
    const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);

    let show = true;
    let dist = 0;
    const hasCam = Boolean(cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z));
    if (hasCam) {
      dist = Math.hypot(cameraPos.x - centerX, cameraPos.z - centerZ);
      show = Boolean(isBroadcastActive) || dist <= CULL_DISTANCE_M;
    }

    // 宽半径距离懒创建/回收校牌 1024×512 贴图（<800m 按需绘制，>1400m 回收显存，避免启动 23 所全量占 107MB）
    if (!hasCam || Boolean(isBroadcastActive) || dist < SIGN_LOAD_DIST_M) {
      if (typeof signMat.userData.ensureSignTexture === 'function') {
        signMat.userData.ensureSignTexture();
      }
    } else if (dist > SIGN_UNLOAD_DIST_M) {
      if (typeof signMat.userData.releaseSignTexture === 'function') {
        signMat.userData.releaseSignTexture();
      }
    }

    group.visible = show;
    if (!show) {
      if (pulseTimer > 0) pulseTimer = Math.max(0, pulseTimer - safeDt);
      return;
    }

    if (Math.abs(nf - lastNight) > 0.01) {
      lastNight = nf;
      mats.solidMat.emissiveIntensity = 0.18 * (1 - nf * 0.72);
      signMat.emissiveIntensity = 0.12 + nf * 0.62;
    }

    const phase = elapsed * 2.05;
    flagPivot.rotation.y = plazaRes.flagAnchor.rotY + Math.sin(phase) * 0.15 + Math.sin(phase * 2.2) * 0.04;
    flagMesh.rotation.z = Math.sin(phase * 1.5) * 0.032;

    const pulsing = Boolean(isBroadcastActive) || pulseTimer > 0;
    if (pulseTimer > 0) pulseTimer = Math.max(0, pulseTimer - safeDt);
    if (pulsing) {
      paPulseRing.visible = true;
      const p = (elapsed * 1.45) % 1.0;
      const s = 0.7 + p * 4.4;
      paPulseRing.scale.set(s, s, s);
      paPulseRing.rotation.x = Math.sin(elapsed * 2.4) * 0.28;
      paPulseRing.rotation.z = Math.cos(elapsed * 1.9) * 0.28;
    } else if (paPulseRing.visible) {
      paPulseRing.visible = false;
    }
  }

  const meta = {
    id: schoolId,
    districtId: safeSchool.districtId || urbanDistrict?.id || schoolId,
    name: safeSchool.name || urbanDistrict?.name || schoolId,
    shortName: safeSchool.shortName || safeSchool.name || schoolId,
    englishName: safeSchool.englishName || 'LIUZHOU PUBLIC SCHOOL',
    tier: safeSchool.tier || 'middle_school',
    district: safeSchool.district || '柳州市',
    crafted: true,
    isFlagship: false,
    gateStyle: safeSchool.gateStyle || 'modern-cantilever',
    motto: safeSchool.motto || '立德树人，知行合一',
    founded: safeSchool.founded || '',
    landmarkTag: safeSchool.landmarkTag || '',
    trivia: safeSchool.trivia || '',
    palette: safeSchool.palette || {},
    gatePos: gateRes.gatePos,
    gateYaw: gateRes.gateYaw,
    teleportPos: gateRes.teleportPos,
    teleportYaw: gateRes.teleportYaw,
    plazaPos: plazaRes.plazaPos,
    paSpeakerPos: plazaRes.paSpeakerPos,
    doorPos: tbRes.doorPos,
    doorYaw: tbRes.doorYaw,
    rooftopSpawnPos: tbRes.rooftopSpawnPos,
    rooftopSpawnYaw: tbRes.rooftopSpawnYaw,
    rooftopExitPos: tbRes.rooftopExitPos,
    rooftopExitYaw: tbRes.rooftopExitYaw,
    rooftopBounds: tbRes.rooftopBounds,
  };

  const assetMetrics = measureAsset(group);

  return {
    id: meta.id,
    group,
    meta,
    update,
    triggerBroadcastPulse,
    stats: assetMetrics,
    metrics: assetMetrics,
    dispose() {
      if (typeof signMat.userData.releaseSignTexture === 'function') {
        signMat.userData.releaseSignTexture();
      }
      safeDisposeInstance(group, { removeFromParent: true });
    },
  };
}
