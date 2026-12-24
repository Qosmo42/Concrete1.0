import * as THREE from 'three';
import { shadeFromSill } from '../../player/VehicleDetails.js';
import { enamel, coachGlass } from '../../player/VehicleFinish.js';
import { tileEaves } from '../../game/WatercraftFittings.js';
import { fitWaterBus, fitFeifan, fitPavilion } from './RiverboatFittings.js';
import { box, cylinder, decal, quad, rod as cappedRod, shell } from '../../player/ShopTruckModel.js';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import { markShared, mergeWithVertexColors, safeDisposeInstance } from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 百里柳江真实地标游船船队原型库（BailiLiujiangFleet · 实拍 1:1 复刻版）
 *
 * 严格遵循 `.agents/rules/art-style-contract.md`（含 Rule 4 实景照片考据铁律）与 `LiujiangNightBus.js` 视觉基因：
 * - 100% `THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })`（0 塑料 MeshStandardMaterial）
 * - 真实中空透明玻璃船舱（`transparent: true`, `opacity <= 0.34`, 夜间柔暖过渡）+ 可见内饰座椅/餐桌/楼梯/舵轮
 * - 1024×512 高清 Canvas 2D 铭牌图集（0 系统 Emoji）+ `uVanLights` 夜间轮廓灯带/宫灯（0 动态 PointLight/SpotLight）
 * - 共享羽化动态 GLSL 凯尔文波纹白沫尾浪（z = 0..-26 紧贴船尾后方，零硬边，纯白模彻底隐藏）
 *
 * 三艘严格对照实拍照片 1:1 建模的柳州实景标志船型（+Z 船首，+Y 向上，吃水线 y = 0.0）：
 * 1. `waterBus`    — 真实「柳州水上公交 302」（钢蓝船壳 + 5 垂挂黑护舷 + 芒果金黄车厢 + 两条向前大弧弯肋拱 + 黄色鲨鱼鳍尾翼 + 蓝底白字 `水上公交302` 顶牌）13.6m × 3.5m
 * 2. `feifanYacht` — 真实「百里柳江 · 非凡1号」（纯珍珠白超艇 + 30% 超长开放前甲板 + 两组前倾多边形暗玻带 + 飞桥悬挑白硬顶 + 夜间冰青 LED 轮廓线与 `非凡1号` 发光字）26.5m × 7.2m
 * 3. `jinlongBoat` — 真实「柳州 · 泰升金龙号」（深红褐木船体 + 船首鎏金龙头 & 船尾金龙翘尾 + 二层前亭/后亭金瓦飞檐翘角 + 标志性中空露天二层观景平台）24.0m × 6.6m
 */

// ---------------------------------------------------------------------------
// 1. 实拍考据 × 日漫赛璐璐和谐色板
// ---------------------------------------------------------------------------
const PAL = Object.freeze({
  // 水上公交 302
  wbYellow: 0xe8a82e,     // 标志性芒果/校车金黄车厢与肋拱、鲨鱼鳍
  wbYellowDeep: 0xd28f20, // 深金黄凹槽与饰条
  wbBlueHull: 0x36648b,   // 中深钢蓝船体干舷
  wbBlueDeep: 0x264968,   // 吃水线深海蓝
  wbCurtain: 0x9bb7cc,    // 客舱内浅蓝窗帘
  wbDoorWhite: 0xf1f3f5,  // 后舱门白框
  wbFlagRed: 0xc2423a,    // 船尾小三角红旗
  wbSignBlue: 0x2c558e,   // 顶牌蓝底

  // 非凡1号 纯白豪华游艇
  yachtWhite: 0xe4ebf1,   // 纯珍珠白船壳与上层建筑
  yachtShade: 0xc3d0dc,   // 柔和冷白阴影结构层
  yachtDark: 0x2b333d,    // 吃水炭黑细线与暗窗框
  yachtSeatBlue: 0x3b699e,// 三层露天飞桥蓝色观景座
  yachtFender: 0xeff2f6,  // 垂挂白色椭圆护舷

  // 泰升金龙号 金瓦双亭画舫
  jlHull: 0x582622,       // 深红褐木质画舫船体
  jlHullDeep: 0x3e1a18,   // 船底吃水暗红木
  jlPillar: 0x8e2924,     // 暗朱红廊柱与雕栏
  jlLattice: 0x5e251e,    // 深红木雕花窗棂
  jlGoldTile: 0xe2b238,   // 标志性皇室明黄琉璃金瓦屋顶
  jlGoldTrim: 0xc99628,   // 屋脊/翘角深金边
  jlGoldBright: 0xedd060, // 龙头/龙尾高光鎏金
  jlUnderEave: 0x6c3b1e,  // 金瓦檐下暗木
  jlGreenPanel: 0x2e6f5e, // 中段露天护栏青绿雕饰嵌板
  jlLanternRed: 0xc83a30, // 檐下宫灯朱红

  // 共用实木/内饰/金属（呼应 LiujiangNightBus.js）
  ink: 0x303937,
  steel: 0xa2b0b8,
  ivory: 0xf4dfaf,
  ochre: 0xd59f54,
  deckWood: 0x8b7960,
  deckPlank: 0x77654d,
  canvasSeat: 0x427f76,
  seatBack: 0x946747,
  creamCloth: 0xf4ead2,
  lifeRingRed: 0xc25542,
});

const REGIONS = Object.freeze({
  blind: [0, 0, 700, 148],
  fleet: [704, 0, 320, 148],
  side: [0, 154, 624, 120],
  dash: [630, 154, 390, 120],
  plate: [0, 283, 320, 82],
  route: [328, 284, 690, 82],
  light: [0, 379, 32, 32],
  entrance: [40, 377, 170, 74],
  exit: [224, 377, 170, 74],
});

let cachedFleet = null;

// ---------------------------------------------------------------------------
// 2. 放样 / 曲线肋拱挤出 / 金瓦飞檐 / 宫灯 / GLSL 尾浪工具
// ---------------------------------------------------------------------------
const _tmpC = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();

function loftClosedHullRings(rings, pointColorFn) {
  const S = rings.length;
  const N = rings[0].length;
  const positions = new Float32Array(S * N * 3);
  const colors = new Float32Array(S * N * 3);

  let cx = 0;
  let cy = 0;
  let cz = 0;
  let count = 0;
  for (let s = 0; s < S; s++) {
    for (let i = 0; i < N; i++) {
      const p = rings[s][i];
      const idx = (s * N + i) * 3;
      positions[idx] = p[0];
      positions[idx + 1] = p[1];
      positions[idx + 2] = p[2];
      cx += p[0];
      cy += p[1];
      cz += p[2];
      count++;
      _tmpC.setHex(pointColorFn(s, i, p, S, N));
      colors[idx] = _tmpC.r;
      colors[idx + 1] = _tmpC.g;
      colors[idx + 2] = _tmpC.b;
    }
  }
  cx /= Math.max(1, count);
  cy /= Math.max(1, count);
  cz /= Math.max(1, count);

  const midS = Math.min(S - 2, Math.floor(S * 0.5));
  let votes = 0;
  for (let i = 0; i < N; i++) {
    const ni = (i + 1) % N;
    const p00 = rings[midS][i];
    const p01 = rings[midS][ni];
    const p10 = rings[midS + 1][i];
    _vA.set(p00[0], p00[1], p00[2]);
    _vB.set(p01[0], p01[1], p01[2]);
    _vC.set(p10[0], p10[1], p10[2]);
    _e1.subVectors(_vB, _vA);
    _e2.subVectors(_vC, _vA);
    _e1.cross(_e2);
    const rx = (p00[0] + p01[0] + p10[0]) / 3 - cx;
    const ry = (p00[1] + p01[1] + p10[1]) / 3 - cy;
    const rz = (p00[2] + p01[2] + p10[2]) / 3 - cz;
    votes += _e1.x * rx + _e1.y * ry + _e1.z * rz;
  }
  const flip = votes < 0;

  const indices = [];
  for (let s = 0; s < S - 1; s++) {
    for (let i = 0; i < N; i++) {
      const ni = (i + 1) % N;
      const a = s * N + i;
      const b = s * N + ni;
      const c = (s + 1) * N + ni;
      const d = (s + 1) * N + i;
      if (!flip) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const out = [{ geo, bakeVertexColor: false, disposeSource: true }];

  const pushCap = (ringIdx, isEnd) => {
    const ring = rings[ringIdx];
    let mcx = 0;
    let mcy = 0;
    let mcz = 0;
    for (let i = 0; i < N; i++) {
      mcx += ring[i][0];
      mcy += ring[i][1];
      mcz += ring[i][2];
    }
    mcx /= N;
    mcy /= N;
    mcz /= N;
    let capFlip = false;
    const wantZ = isEnd ? 1 : -1;
    for (let i = 0; i < N; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % N];
      _e1.set(p1[0] - mcx, p1[1] - mcy, p1[2] - mcz);
      _e2.set(p2[0] - mcx, p2[1] - mcy, p2[2] - mcz);
      _e1.cross(_e2);
      if (_e1.lengthSq() > 1e-8) {
        capFlip = _e1.z * wantZ < 0;
        break;
      }
    }
    const capPos = [];
    const capCol = [];
    for (let i = 0; i < N; i++) {
      const ni = (i + 1) % N;
      const a = capFlip ? ring[ni] : ring[i];
      const b = capFlip ? ring[i] : ring[ni];
      capPos.push(mcx, mcy, mcz, a[0], a[1], a[2], b[0], b[1], b[2]);
      _tmpC.setHex(pointColorFn(ringIdx, i, ring[i], S, N));
      for (let k = 0; k < 3; k++) capCol.push(_tmpC.r, _tmpC.g, _tmpC.b);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(capCol, 3));
    cg.computeVertexNormals();
    out.push({ geo: cg, bakeVertexColor: false, disposeSource: true });
  };

  pushCap(0, false);
  pushCap(S - 1, true);
  return out;
}

/**
 * 在 Z-Y 侧视平面构建顺滑曲线剪影并沿 X 挤出（用于水巴前弯双肋拱、鲨鱼鳍尾翼、非凡1号斜翼支柱！）
 * buildShapeFn(shape) 中，点 (z, y) 统一传 (-z, y) 以精确对齐 rotateY(+PI/2) 后的世界 +Z！
 */
function extrudeSideZY(parts, color, xCenter, thickness, buildShapeFn, { curveSegments = 10, bevel = 0 } = {}) {
  const shape = new THREE.Shape();
  const pt = (z, y) => [-z, y];
  buildShapeFn(shape, pt);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(xCenter - thickness * 0.5, 0, 0);
  geo.computeVertexNormals();
  parts.push({ geo, color, disposeSource: true });
}

// Thin handrails and light tubes meet another fitting at both ends.
function rod(parts, color, a, b, radius) {
  cappedRod(parts, color, a, b, radius, radius <= 0.065);
}

function addPolylineTube(parts, color, pts, radius) {
  for (let i = 1; i < pts.length; i++) {
    rod(parts, color, pts[i - 1], pts[i], radius);
  }
}

function addLathe(parts, color, profile, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
  const pts = profile.map(([r, h]) => new THREE.Vector2(Math.max(0.0005, r), h));
  const geo = new THREE.LatheGeometry(pts, segs);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  parts.push({ geo, color, pos: [x, y, z], disposeSource: true });
}

function addSphere(parts, color, r, ws, hs, x, y, z, sx = 1, sy = 1, sz = 1) {
  const geo = new THREE.SphereGeometry(r, ws, hs);
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  parts.push({ geo, color, pos: [x, y, z], disposeSource: true });
}

function addMaritimeRailing(parts, pts, h = 0.72, capColor = PAL.steel, railColor = PAL.steel) {
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    rod(parts, railColor, [p[0], p[1], p[2]], [p[0], p[1] + h, p[2]], 0.020);
    if (i > 0) {
      const q = pts[i - 1];
      rod(parts, capColor, [q[0], q[1] + h + 0.008, q[2]], [p[0], p[1] + h + 0.008, p[2]], 0.026);
      rod(parts, railColor, [q[0], q[1] + h * 0.52, q[2]], [p[0], p[1] + h * 0.52, p[2]], 0.015);
    }
  }
}

function addLifeRing(parts, x, y, z, radius = 0.25, tube = 0.062, axisY = true) {
  const buoy = new THREE.TorusGeometry(radius, tube, 5, 16);
  if (axisY) buoy.rotateY(Math.PI / 2);
  parts.push({ geo: buoy, color: PAL.lifeRingRed, pos: [x, y, z], disposeSource: true });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    if (axisY) {
      box(parts, PAL.yachtWhite, x, y + Math.sin(a) * radius, z + Math.cos(a) * radius, tube * 2.1, 0.068, 0.068);
    } else {
      box(parts, PAL.yachtWhite, x + Math.cos(a) * radius, y + Math.sin(a) * radius, z, 0.068, 0.068, tube * 2.1);
    }
  }
}

function addCurvedShell(parts, topGrid, botGrid, colorTop, colorBot, colorEdge) {
  const U = topGrid.length;
  const V = topGrid[0].length;
  const cu = Math.floor((U - 1) * 0.5);
  const cv = Math.floor((V - 1) * 0.5);
  _vA.set(...topGrid[cu][cv]);
  _vB.set(...topGrid[cu + 1][cv]);
  _vC.set(...topGrid[cu][cv + 1]);
  _e1.subVectors(_vB, _vA);
  _e2.subVectors(_vC, _vA);
  _e1.cross(_e2);
  const topFlip = _e1.y < 0;

  const makeSurf = (grid, flipW, col) => {
    const pos = new Float32Array(U * V * 3);
    for (let u = 0; u < U; u++) {
      for (let v = 0; v < V; v++) {
        const p = grid[u][v];
        const k = (u * V + v) * 3;
        pos[k] = p[0];
        pos[k + 1] = p[1];
        pos[k + 2] = p[2];
      }
    }
    const idx = [];
    for (let u = 0; u < U - 1; u++) {
      for (let v = 0; v < V - 1; v++) {
        const a = u * V + v;
        const b = (u + 1) * V + v;
        const c = (u + 1) * V + (v + 1);
        const d = u * V + (v + 1);
        if (!flipW) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push({ geo: g, color: col, disposeSource: true });
  };

  makeSurf(topGrid, topFlip, colorTop);
  makeSurf(botGrid, !topFlip, colorBot);

  const edgePos = [];
  const pushStrip = (tArr, bArr, flipE) => {
    for (let i = 0; i < tArr.length - 1; i++) {
      const a = tArr[i];
      const b = tArr[i + 1];
      const c = bArr[i + 1];
      const d = bArr[i];
      if (!flipE) edgePos.push(...a, ...b, ...c, ...a, ...c, ...d);
      else edgePos.push(...a, ...c, ...b, ...a, ...d, ...c);
    }
  };
  const topV0 = [];
  const botV0 = [];
  const topV1 = [];
  const botV1 = [];
  for (let u = 0; u < U; u++) {
    topV0.push(topGrid[u][0]);
    botV0.push(botGrid[u][0]);
    topV1.push(topGrid[u][V - 1]);
    botV1.push(botGrid[u][V - 1]);
  }
  pushStrip(topGrid[0], botGrid[0], topFlip);
  pushStrip(topGrid[U - 1], botGrid[U - 1], !topFlip);
  pushStrip(topV0, botV0, !topFlip);
  pushStrip(topV1, botV1, topFlip);

  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
  eg.computeVertexNormals();
  parts.push({ geo: eg, color: colorEdge, disposeSource: true });
}

function buildChineseGoldenRoof(
  parts,
  lamps,
  cx,
  baseY,
  cz,
  halfW,
  halfL,
  ridgeH,
  eaveLift,
  tileColor,
  underColor,
  ridgeColor,
  { segU = 8, segV = 6 } = {}
) {
  const topGrid = [];
  const botGrid = [];
  const thick = 0.14;
  for (let u = 0; u <= segU; u++) {
    const tu = (u / segU) * 2 - 1;
    const au = Math.abs(tu);
    const topRow = [];
    const botRow = [];
    for (let v = 0; v <= segV; v++) {
      const tv = (v / segV) * 2 - 1;
      const av = Math.abs(tv);
      const hipDistZ = Math.max(0, (au - 0.44) / 0.56);
      const slopeT = Math.min(1, Math.max(av, hipDistZ * 0.90));
      const sagY = ridgeH * Math.pow(1 - slopeT, 1.6);
      const cornerFactor = Math.pow(au, 2.2) * Math.pow(av, 2.2);
      const eaveCurve = Math.pow(Math.max(av, au), 3.0) * (eaveLift * 0.28);
      const liftY = cornerFactor * eaveLift + eaveCurve;
      const flare = 1.0 + cornerFactor * 0.095;
      const px = cx + tv * halfW * flare;
      const pz = cz + tu * halfL * flare;
      const py = baseY + sagY + liftY;
      topRow.push([px, py, pz]);
      botRow.push([px, py - thick, pz]);
    }
    topGrid.push(topRow);
    botGrid.push(botRow);
  }
  addCurvedShell(parts, topGrid, botGrid, tileColor, underColor, ridgeColor);
  tileEaves(parts, topGrid);

  // 金色正脊 + 两端吻兽
  const ridgeHalfL = halfL * 0.46;
  box(parts, ridgeColor, cx, baseY + ridgeH + 0.10, cz, 0.24, 0.22, ridgeHalfL * 2);
  for (const dir of [-1, 1]) {
    box(parts, PAL.jlGoldBright, cx, baseY + ridgeH + 0.24, cz + dir * ridgeHalfL, 0.26, 0.38, 0.28, 0.2, [dir * -0.25, 0, 0]);
  }
  // 四条金色垂脊 + 夜间金黄 LED 檐口轮廓
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pTop = [cx, baseY + ridgeH + 0.08, cz + sz * ridgeHalfL * 0.94];
      const pMid = [cx + sx * halfW * 0.68, baseY + ridgeH * 0.22 + 0.06, cz + sz * halfL * 0.80];
      const pTip = [cx + sx * halfW * 1.10, baseY + eaveLift * 1.28 + 0.08, cz + sz * halfL * 1.10];
      rod(parts, ridgeColor, pTop, pMid, 0.055);
      rod(parts, ridgeColor, pMid, pTip, 0.044);
      addSphere(parts, PAL.jlGoldBright, 0.085, 6, 5, pTip[0], pTip[1] + 0.05, pTip[2]);
      if (lamps) {
        rod(lamps, 0xffdf68, pMid, pTip, 0.052);
      }
    }
    if (lamps) {
      rod(
        lamps,
        0xffdf68,
        [cx + sx * (halfW + 0.06), baseY + 0.08, cz - halfL * 0.96],
        [cx + sx * (halfW + 0.06), baseY + 0.08, cz + halfL * 0.96],
        0.045
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 3. 材质构建（100% MeshToonMaterial crisp3 + 透明玻璃 + 昼隐夜亮轮廓灯组）
// ---------------------------------------------------------------------------
function createToonPaintMaterial(name) {
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  mat.name = name;
  return enamel(mat);
}

function createGlazingMaterial(name, baseOpacity = 0.22, dayHex = 0x456072, nightHex = 0xffcb83) {
  const mat = new THREE.MeshBasicMaterial({
    color: dayHex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.opacity = baseOpacity;
  mat.name = name;
  mat.userData.skipAnimeOutline = true;
  mat.userData.isAnimeGlass = true;
  mat.userData.baseOpacity = baseOpacity;
  mat.userData.dayColor = new THREE.Color(dayHex);
  mat.userData.nightColor = new THREE.Color(nightHex);
  return coachGlass(mat);
}

function createVanLampsMaterial(name, { dayOpacity = 0.0, nightOpacity = 0.96 } = {}) {
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: dayOpacity,
    depthWrite: false,
  });
  mat.name = name;
  const lampPower = { value: new THREE.Vector3(0.68, 0.42, 0.55) };
  mat.userData.lampPower = lampPower;
  mat.userData.dayOpacity = dayOpacity;
  mat.userData.nightOpacity = nightOpacity;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVanLights = lampPower;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uVanLights;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat lamp = vColor.g > .63 ? uVanLights.x : (vColor.g > .18 ? uVanLights.y : uVanLights.z); diffuseColor.rgb *= lamp;'
      );
  };
  return mat;
}

function buildSharedWakeGeo() {
  const geo = new THREE.PlaneGeometry(16.0, 26.0, 12, 22);
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, 0.04, -13.0);
  return markShared(geo);
}

export function createWakeMaterial() {
  const uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  uniforms.uWakeTime = { value: 0 };
  uniforms.uNightGlow = { value: 0 };
  uniforms.uClayMix = { value: 1.0 };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = 0.0;
        vec3 transformed = position;
        transformed.y += sin(uv.y * 16.0 - uv.x * 5.0) * 0.012 * (1.0 - uv.y);
        vec4 worldPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
          worldPos = instanceMatrix * worldPos;
        #endif
        vec4 mvPosition = modelViewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uWakeTime;
      uniform float uNightGlow;
      uniform float uClayMix;
      varying vec2 vUv;
      varying float vSeed;

      float sInv(float lo, float hi, float x) {
        return 1.0 - smoothstep(lo, hi, x);
      }
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        return 0.55 * vnoise(p) + 0.30 * vnoise(p * 2.13 + vec2(3.1, 7.4)) + 0.15 * vnoise(p * 4.31 - vec2(5.2, 2.8));
      }

      void main() {
        if (uClayMix <= 0.01) discard;
        float v = vUv.y;
        float dx = (vUv.x - 0.5) * 2.0;
        float ax = abs(dx);
        float t = uWakeTime + vSeed * 11.3;

        float edgeX = sInv(0.64, 0.95, ax);
        float edgeNear = smoothstep(0.0, 0.09, v);
        float edgeFar = sInv(0.68, 0.97, v);
        float bounds = edgeX * edgeNear * edgeFar;

        float n1 = fbm(vec2(dx * 5.0, v * 8.2 - t * 1.45));
        float n2 = fbm(vec2(dx * 10.8 + 3.4, v * 15.5 - t * 2.35));
        float armPos = 0.15 + v * 0.55 + (n1 - 0.5) * 0.08;
        float armW = 0.055 + v * 0.105;
        float dArm = abs(ax - armPos);
        float vCrest = exp(-(dArm * dArm) / max(0.0008, armW * armW));
        float feather = (0.55 + 0.45 * sin((v * 26.0 - ax * 16.0) - t * 4.6 + n1 * 3.2)) * vCrest * sInv(0.18, 0.94, v);

        float coreSigma = 0.14 + v * 0.17;
        float sternCore = exp(-(ax * ax) / max(0.002, coreSigma * coreSigma)) * sInv(0.06, 0.78, v);
        float bubbles = smoothstep(0.35, 0.78, n2 * 0.68 + n1 * 0.44);
        float foam = clamp(feather * (0.60 + 0.55 * bubbles) + sternCore * (0.36 + 0.64 * bubbles), 0.0, 1.0);
        float alpha = bounds * foam * mix(0.68, 0.44, uNightGlow) * uClayMix;
        if (alpha < 0.012) discard;

        vec3 baseTint = mix(vec3(0.60, 0.82, 0.80), vec3(0.54, 0.72, 0.76), uNightGlow);
        vec3 crestCol = mix(vec3(0.95, 0.96, 0.91), vec3(0.84, 0.87, 0.82), uNightGlow);
        vec3 col = mix(baseTint, crestCol, smoothstep(0.24, 0.78, foam));
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    fog: true,
  });
  mat.name = 'BailiLiujiangWakeMat';
  mat.userData.isAnimeGlass = true;
  return mat;
}

// ---------------------------------------------------------------------------
// 4. 三艘实拍船 1024×512 高清 Canvas 2D 铭牌图集
// ---------------------------------------------------------------------------
function drawGauges(g, rect, tags = ['N', 'kt', 'RPM']) {
  g.fillStyle = '#343f3d';
  g.fillRect(rect[0], rect[1], rect[2], rect[3]);
  const specs = [
    [rect[0] + 74, 40, tags[0]],
    [rect[0] + 189, 50, tags[1]],
    [rect[0] + 305, 40, tags[2]],
  ];
  for (const [cx, r, tag] of specs) {
    const cy = rect[1] + 60;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.strokeStyle = '#c4ccad';
    g.lineWidth = 3;
    g.stroke();
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + 12, cy - 22);
    g.strokeStyle = '#e0a770';
    g.lineWidth = 3;
    g.stroke();
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = '#e0d4ba';
    g.font = 'bold 13px sans-serif';
    g.fillText(tag, cx, cy + 20);
  }
}

function makeCanvasAtlas(drawFn) {
  const surf = createScaledCanvas2D(1024, 512);
  if (!surf) {
    const t = new THREE.DataTexture(new Uint8Array([244, 245, 247, 255]), 1, 1, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  const { canvas: c, ctx: g } = surf;
  const fill = (r, col) => {
    g.fillStyle = col;
    g.fillRect(r[0], r[1], r[2], r[3]);
  };
  const type = (txt, x, y, font, col) => {
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = col;
    g.font = font;
    g.fillText(txt, x, y);
  };
  drawFn(g, fill, type);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return optimizeStaticCanvasTexture(map, { keepCanvas: false, anisotropy: 4 });
}

/** 1) 水上公交 302 实拍图集：标志性蓝底白字「水上公交302」屋顶牌 + 船籍号 */
function createWaterBus302Atlas() {
  return makeCanvasAtlas((g, fill, type) => {
    g.fillStyle = '#e8a82e';
    g.fillRect(0, 0, 1024, 512);
    // 顶部蓝底白字主铭牌「水上公交302」（实拍同款！）
    fill(REGIONS.blind, '#274d84');
    g.strokeStyle = '#e8edf5';
    g.lineWidth = 5;
    g.strokeRect(8, 8, 684, 132);
    type('水上公交302', 350, 74, 'bold 92px sans-serif', '#ffffff');

    // 侧门「票价3元」标识
    fill(REGIONS.fleet, '#274d84');
    g.strokeStyle = '#f4dfaf';
    g.lineWidth = 3;
    g.strokeRect(710, 6, 308, 136);
    type('水上公交', 864, 52, 'bold 46px sans-serif', '#ffffff');
    type('票价 3 元', 864, 108, 'bold 34px serif', '#ffe49e');

    // 船头线路牌
    fill(REGIONS.side, '#274d84');
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4;
    g.strokeRect(6, 160, 612, 108);
    type('水上公交302', 312, 200, 'bold 58px sans-serif', '#ffffff');
    type('南车渡  —  东堤  —  窑埠古镇', 312, 248, 'bold 24px sans-serif', '#dce9fa');

    fill(REGIONS.route, '#f6e5bb');
    type('南车渡  ·  东堤  ·  金沙角  ·  窑埠古镇', 673, 326, 'bold 30px serif', '#2c3d46');

    fill(REGIONS.plate, '#264968');
    g.strokeStyle = '#e2edf7';
    g.lineWidth = 3;
    g.strokeRect(5, 288, 310, 72);
    type('桂柳客·302', 160, 326, 'bold 46px sans-serif', '#f5f8fc');

    fill(REGIONS.light, '#ffe4aa');
    fill(REGIONS.entrance, '#f1f3f5');
    type('上 下 船', 125, 414, 'bold 34px sans-serif', '#274d84');
    fill(REGIONS.exit, '#e8a82e');
    type('302', 309, 414, 'bold 44px sans-serif', '#274d84');
    drawGauges(g, REGIONS.dash, ['N', 'kt', 'RPM']);
  });
}

/** 2) 非凡1号 实拍图集：红色火焰浪花徽标 + 黑色书法「非凡1号」+ FEI FAN 1 HAO + 夜间冰蓝铭牌 */
function createFeifan1Atlas() {
  return makeCanvasAtlas((g, fill, type) => {
    g.fillStyle = '#f4f5f7';
    g.fillRect(0, 0, 1024, 512);

    const drawFeifanLogo = (cx, cy, r) => {
      g.save();
      g.translate(cx, cy);
      // 实拍同款红色圆弧火焰浪花船徽
      g.strokeStyle = '#c42e35';
      g.lineWidth = r * 0.24;
      g.beginPath();
      g.arc(0, 0, r * 0.78, 0.25, Math.PI * 1.65);
      g.stroke();
      g.fillStyle = '#c42e35';
      g.beginPath();
      g.moveTo(0, -r * 0.92);
      g.quadraticCurveTo(r * 0.65, -r * 0.2, r * 0.12, r * 0.42);
      g.quadraticCurveTo(-r * 0.38, 0.0, 0, -r * 0.92);
      g.fill();
      g.restore();
    };

    // 船首/侧舷白底黑书法主标：红焰徽 + 非凡1号 + FEI FAN 1 HAO（1:1 复刻 ref_feifan1_day.png）
    fill(REGIONS.blind, '#f4f5f7');
    drawFeifanLogo(116, 74, 48);
    type('非 凡 1 号', 428, 62, 'italic bold 78px serif', '#1e242c');
    type('F E I   F A N   1   H A O', 428, 122, 'bold 24px sans-serif', '#525c68');

    // 三层飞桥前额夜间冰青发光「非凡1号」（1:1 复刻 ref_feifan1_night.png）
    fill(REGIONS.fleet, '#18405a');
    g.strokeStyle = '#58e8ff';
    g.lineWidth = 4;
    g.strokeRect(710, 6, 308, 136);
    type('非凡1号', 864, 74, 'italic bold 66px serif', '#7ff2ff');

    // 二层上船侧白底缩小款徽标
    fill(REGIONS.side, '#f4f5f7');
    drawFeifanLogo(104, 214, 38);
    type('非 凡 1 号', 380, 204, 'italic bold 62px serif', '#222830');
    type('F E I   F A N   1   H A O', 380, 248, 'bold 20px sans-serif', '#5c6672');

    fill(REGIONS.route, '#eef2f6');
    type('百里柳江游船   ·   非凡1号豪华游艇', 673, 326, 'bold 32px serif', '#253545');

    fill(REGIONS.plate, '#f4f5f7');
    g.strokeStyle = '#2b333d';
    g.lineWidth = 3;
    g.strokeRect(5, 288, 310, 72);
    type('桂柳游·001', 160, 326, 'bold 46px sans-serif', '#232a33');

    fill(REGIONS.light, '#d8f9ff');
    fill(REGIONS.entrance, '#f4f5f7');
    type('非凡1号', 125, 414, 'italic bold 36px serif', '#232a33');
    fill(REGIONS.exit, '#1d4c6b');
    type('FEIFAN 1', 309, 414, 'bold 28px sans-serif', '#7ff2ff');
    drawGauges(g, REGIONS.dash, ['HDG', 'KTS', 'ENG']);
  });
}

/** 3) 泰升金龙号 实拍图集：金瓦屋顶大字招牌「泰升金龙号」/「金龙号」+ 红金船牌 */
function createJinlongAtlas() {
  return makeCanvasAtlas((g, fill, type) => {
    g.fillStyle = '#7a1f1c';
    g.fillRect(0, 0, 1024, 512);
    // 前亭屋顶醒目招牌「泰升金龙号」（红底鎏金字，实拍屋顶立牌！）
    fill(REGIONS.blind, '#8e231e');
    g.strokeStyle = '#f2cc5a';
    g.lineWidth = 6;
    g.strokeRect(8, 8, 684, 132);
    type('泰升金龙号', 350, 76, 'bold 96px serif', '#ffe47a');

    // 后亭屋顶立牌「金龙号」
    fill(REGIONS.fleet, '#8e231e');
    g.strokeStyle = '#f2cc5a';
    g.lineWidth = 5;
    g.strokeRect(710, 8, 308, 132);
    type('金 龙 号', 864, 76, 'bold 68px serif', '#ffe47a');

    // 船廊主匾
    fill(REGIONS.side, '#7a1f1c');
    g.strokeStyle = '#e5be4d';
    g.lineWidth = 4;
    g.strokeRect(6, 160, 612, 108);
    type('柳州 · 泰升金龙号', 312, 206, 'bold 54px serif', '#ffe484');
    type('百 里 柳 江 双 亭 古 风 画 舫', 312, 250, 'bold 22px serif', '#f2cc6e');

    fill(REGIONS.route, '#6c1b17');
    type('百里柳江   ·   泰升金龙号', 673, 326, 'bold 34px serif', '#ffe484');

    fill(REGIONS.plate, '#582622');
    g.strokeStyle = '#e2b238';
    g.lineWidth = 3;
    g.strokeRect(5, 288, 310, 72);
    type('桂柳游·008', 160, 326, 'bold 44px sans-serif', '#ffe284');

    fill(REGIONS.light, '#ffe282');
    fill(REGIONS.entrance, '#2e6f5e');
    g.strokeStyle = '#e2b238';
    g.lineWidth = 3;
    g.strokeRect(44, 381, 162, 66);
    type('百里柳江', 125, 414, 'bold 32px serif', '#ffe48a');
    fill(REGIONS.exit, '#8e231e');
    type('金龙号', 309, 414, 'bold 36px serif', '#ffe48a');
    drawGauges(g, REGIONS.dash, ['N', 'kt', 'RPM']);
  });
}

// ---------------------------------------------------------------------------
// 5. 船型 1：`waterBus` — 真实「柳州水上公交 302」（1:1 复刻 ref_waterbus_302_port/starboard.png）
//    钢蓝船体 + 5 垂挂黑护舷 + 芒果金黄车厢 + 两条向前弯曲黄色肋拱 + 黄色鲨鱼鳍尾翼 + 蓝底白字顶牌！
// ---------------------------------------------------------------------------
function buildWaterBus302Proto() {
  const body = [];
  const glass = [];
  const labels = [];
  const lamps = [];
  const {
    wbYellow,
    wbYellowDeep,
    wbBlueHull,
    wbBlueDeep,
    wbCurtain,
    wbDoorWhite,
    wbFlagRed,
    wbSignBlue,
    ink,
    steel,
    deckWood,
    canvasSeat,
    seatBack,
  } = PAL;

  // 1) 钢蓝色船体（z = -6.8..+6.8, 宽 ±1.75m, 吃水线 y = 0.0）
  const hullSpec = [
    [-6.80, 1.50, 1.34, -0.26, 0.05, 0.74],
    [-5.80, 1.66, 1.50, -0.38, 0.04, 0.72],
    [-4.00, 1.74, 1.58, -0.44, 0.04, 0.72],
    [-1.20, 1.75, 1.60, -0.44, 0.04, 0.72],
    [1.80, 1.73, 1.56, -0.42, 0.05, 0.73],
    [3.80, 1.62, 1.42, -0.36, 0.08, 0.77],
    [5.10, 1.34, 1.06, -0.22, 0.14, 0.83],
    [6.00, 0.88, 0.58, -0.04, 0.24, 0.89],
    [6.55, 0.36, 0.18, 0.18, 0.38, 0.94],
    [6.82, 0.04, 0.02, 0.44, 0.60, 0.96],
  ];
  const hullRings = hullSpec.map(([z, wGun, wChine, yKeel, yWL, yDeck]) => {
    const wIn = Math.max(0.02, wGun - 0.11);
    const yCap = yDeck + 0.07;
    return [
      [0, yDeck, z],
      [wIn, yDeck, z],
      [wGun, yCap, z],
      [wGun + 0.02, yDeck - 0.16, z],
      [wChine, yWL, z],
      [wChine * 0.48, yKeel + 0.06, z],
      [0, yKeel, z],
      [-wChine * 0.48, yKeel + 0.06, z],
      [-wChine, yWL, z],
      [-(wGun + 0.02), yDeck - 0.16, z],
      [-wGun, yCap, z],
      [-wIn, yDeck, z],
    ];
  });
  body.push(
    ...loftClosedHullRings(hullRings, (s, i) => {
      if (i === 0 || i === 1 || i === 11) return deckWood;
      if (i === 4 || i === 5 || i === 6 || i === 7 || i === 8) return wbBlueDeep;
      return wbBlueHull;
    })
  );

  // 蓝船壳细炭黑护舷条 + 实拍标志性的每侧 5 只垂挂黑色圆柱橡胶护舷！
  for (const s of [-1, 1]) {
    const rub = hullSpec.map(([z, wGun, , , , yDeck]) => [s * (wGun + 0.04), yDeck + 0.01, z]);
    addPolylineTube(body, ink, rub, 0.036);
    for (const fz of [-5.2, -2.8, -0.4, 2.0, 4.1]) {
      const wSide = fz > 3.5 ? 1.58 : fz < -4.8 ? 1.66 : 1.78;
      cylinder(body, ink, s * (wSide + 0.06), 0.44, fz, 0.082, 0.082, 0.42, null, 8);
      rod(body, ink, [s * (wSide + 0.02), 0.78, fz], [s * (wSide + 0.06), 0.65, fz], 0.016);
    }
  }

  // 船首蓝色小开放甲板围栏 + 船尾开放小平台护栏 + 船尾红旗 & 红白救生圈
  addMaritimeRailing(
    body,
    [
      [-1.50, 0.82, 4.55],
      [-1.16, 0.87, 5.55],
      [-0.58, 0.92, 6.28],
      [0, 0.96, 6.66],
      [0.58, 0.92, 6.28],
      [1.16, 0.87, 5.55],
      [1.50, 0.82, 4.55],
    ],
    0.58,
    wbYellowDeep,
    ink
  );
  addMaritimeRailing(
    body,
    [
      [-1.54, 0.74, -5.25],
      [-1.54, 0.74, -6.55],
      [0, 0.76, -6.68],
      [1.54, 0.74, -6.55],
      [1.54, 0.74, -5.25],
    ],
    0.66,
    wbYellowDeep,
    ink
  );
  // 船尾飘扬小红旗 + 船尾红白救生圈（实拍 ref_waterbus_302_starboard.png！）
  rod(body, steel, [0, 0.76, -6.64], [0, 2.15, -6.78], 0.018);
  box(body, wbFlagRed, 0, 1.94, -6.96, 0.024, 0.34, 0.42, 0, [0, 0.14, 0]);
  addLifeRing(body, 0, 1.06, -6.58, 0.25, 0.06, false);

  // 2) 芒果金黄色客舱主体 + 前倾梯形车头 + 平顶悬挑檐（z = -5.4..+4.65）
  const cabW = 1.48;
  // 平直悬挑金黄色屋顶（前后优雅探出）
  shell(body, wbYellow, [
    [-5.82, 1.56, 2.46, 2.66],
    [-5.55, 1.62, 2.46, 2.68],
    [3.88, 1.62, 2.46, 2.68],
    [4.28, 1.52, 2.46, 2.64],
  ]);
  // 车头下围芒果黄梯形前斜裙（底 z=+4.66 -> 上沿 z=+4.40）
  box(body, wbYellow, 0, 1.12, 4.50, 2.86, 0.72, 0.36, 0.08, [-0.18, 0, 0]);
  box(body, wbYellowDeep, 0, 0.78, 4.62, 2.88, 0.08, 0.12);
  // 船尾客舱后墙（芒果黄 + 后观察窗）
  box(body, wbYellow, 0, 1.15, -5.36, 2.96, 0.84, 0.12);
  glass.push({
    geo: quad([
      [-1.18, 1.56, -5.36],
      [1.18, 1.56, -5.36],
      [1.18, 2.38, -5.36],
      [-1.18, 2.38, -5.36],
    ]),
  });
  for (const sx of [-1.42, -0.45, 0.45, 1.42]) box(body, wbYellow, sx, 1.98, -5.36, 0.12, 0.90, 0.12);

  // 左右侧墙：芒果黄下裙 + 矩形透明乘客窗 + 浅蓝窗帘 + 白色后舱门 + 两条标志性向前弯曲黄色肋拱！
  const doorZ = -2.42;
  const doorW = 0.76;
  const winPillars = [-4.95, -3.48, -1.96, -0.96, 0.04, 1.04, 2.04, 3.04, 3.84];

  for (const s of [-1, 1]) {
    // 芒果黄实心下裙墙（后门位置开口！）
    box(body, wbYellow, s * cabW, 1.14, 1.15, 0.08, 0.84, 6.22);
    box(body, wbYellow, s * cabW, 1.14, -4.12, 0.08, 0.84, 2.52);
    box(body, wbYellowDeep, s * (cabW + 0.042), 1.54, -0.48, 0.025, 0.06, 9.75);
    box(body, wbYellow, s * cabW, 2.40, -0.48, 0.09, 0.16, 9.78);

    // 白色框架后登船门（实拍 ref_waterbus_302_port/starboard.png 正中白色边框门！）
    box(body, wbDoorWhite, s * (cabW + 0.01), 1.15, doorZ, 0.075, 0.86, doorW);
    box(body, wbDoorWhite, s * (cabW + 0.01), 2.34, doorZ, 0.075, 0.12, doorW);
    for (const end of [-1, 1]) {
      box(body, wbDoorWhite, s * (cabW + 0.015), 1.58, doorZ + end * (doorW * 0.46), 0.08, 1.66, 0.075);
    }
    glass.push({
      geo: quad([
        [s * (cabW + 0.01), 1.56, doorZ - doorW * 0.38],
        [s * (cabW + 0.01), 1.56, doorZ + doorW * 0.38],
        [s * (cabW + 0.01), 2.28, doorZ + doorW * 0.38],
        [s * (cabW + 0.01), 2.28, doorZ - doorW * 0.38],
      ]),
    });

    // 一排透明乘客大窗 + 窗边浅蓝内拉窗帘 + 黄色立柱
    for (let i = 1; i < winPillars.length; i++) {
      const a = winPillars[i - 1];
      const b = winPillars[i];
      const zMid = (a + b) * 0.5;
      if (Math.abs(zMid - doorZ) < 0.45) continue;
      glass.push({
        geo: quad([
          [s * (cabW + 0.005), 1.56, a + 0.05],
          [s * (cabW + 0.005), 1.56, b - 0.05],
          [s * (cabW + 0.005), 2.34, b - 0.05],
          [s * (cabW + 0.005), 2.34, a + 0.05],
        ]),
      });
      // 实拍同款浅蓝色内侧拉开窗帘褶（点缀在每扇客窗边缘！）
      box(body, wbCurtain, s * (cabW - 0.06), 1.95, a + 0.15, 0.04, 0.74, 0.18);
      box(body, ink, s * (cabW + 0.02), 1.56, zMid, 0.03, 0.032, b - a);
      box(body, ink, s * (cabW + 0.02), 2.34, zMid, 0.03, 0.032, b - a);
    }
    for (const pz of winPillars) {
      box(body, wbYellow, s * cabW, 1.95, pz, 0.095, 0.84, 0.11);
    }

    // 前倾梯形侧驾驶窗（底部 z=+4.52，顶部后倾至 z=+4.06！）
    glass.push({
      geo: quad([
        [s * (cabW + 0.005), 1.52, 3.84],
        [s * (cabW - 0.02), 1.52, 4.46],
        [s * (cabW - 0.02), 2.38, 4.02],
        [s * (cabW + 0.005), 2.38, 3.84],
      ]),
    });
    rod(body, wbYellow, [s * cabW, 1.44, 4.52], [s * cabW, 2.48, 4.04], 0.075);

    // ---- 柳州水上公交 302 第一辨识度核心：两条向前大弧形弯曲的黄色外置肋拱！ ----
    // 肋拱 1（中前部）：自船舷 z = -0.50, y = 0.72 向前上方大弧度弯曲至屋檐 z = +1.15, y = 2.52
    extrudeSideZY(
      body,
      wbYellow,
      s * (cabW + 0.12),
      0.16,
      (sh, pt) => {
        sh.moveTo(...pt(-0.55, 0.72));
        sh.quadraticCurveTo(...pt(0.05, 1.85), ...pt(1.18, 2.52));
        sh.lineTo(...pt(0.80, 2.52));
        sh.quadraticCurveTo(...pt(-0.28, 1.78), ...pt(-0.90, 0.72));
        sh.closePath();
      },
      { curveSegments: 10 }
    );
    // 肋拱 2（中后部，紧框白色后门后方）：自船舷 z = -4.05, y = 0.72 向前上方大弧度弯曲至屋檐 z = -2.42, y = 2.52
    extrudeSideZY(
      body,
      wbYellow,
      s * (cabW + 0.12),
      0.16,
      (sh, pt) => {
        sh.moveTo(...pt(-4.02, 0.72));
        sh.quadraticCurveTo(...pt(-3.42, 1.85), ...pt(-2.32, 2.52));
        sh.lineTo(...pt(-2.70, 2.52));
        sh.quadraticCurveTo(...pt(-3.76, 1.78), ...pt(-4.36, 0.72));
        sh.closePath();
      },
      { curveSegments: 10 }
    );
  }

  // 前倾双联白框驾驶前挡风玻璃（实拍斜向前倾窗 + 白色细边框 + 双雨刮）
  glass.push({
    geo: quad([
      [-1.38, 1.48, 4.50],
      [1.38, 1.48, 4.50],
      [1.38, 2.40, 4.04],
      [-1.38, 2.40, 4.04],
    ]),
  });
  rod(body, wbDoorWhite, [0, 1.46, 4.52], [0, 2.42, 4.04], 0.042);
  rod(body, wbDoorWhite, [-1.42, 1.48, 4.51], [1.42, 1.48, 4.51], 0.036);
  rod(body, wbDoorWhite, [-1.42, 2.40, 4.05], [1.42, 2.40, 4.05], 0.036);
  for (const s of [-1, 1]) {
    rod(body, ink, [s * 0.25, 1.54, 4.50], [s * 0.85, 1.88, 4.32], 0.012);
    cylinder(lamps, 0xffe8b8, s * 0.96, 1.12, 4.747, 0.09, 0.09, 0.02, [Math.PI / 2, 0, 0], 10);
  }

  // ---- 柳州水上公交 302 第二辨识度核心：船尾顶棚向后弯曲的黄色鲨鱼鳍尾翼！ ----
  extrudeSideZY(
    body,
    wbYellow,
    0,
    0.26,
    (sh, pt) => {
      sh.moveTo(...pt(-4.05, 2.64));
      sh.quadraticCurveTo(...pt(-3.60, 3.12), ...pt(-3.76, 3.66));
      sh.lineTo(...pt(-3.26, 3.66));
      sh.quadraticCurveTo(...pt(-2.85, 3.10), ...pt(-2.60, 2.64));
      sh.closePath();
    },
    { curveSegments: 10 }
  );

  // ---- 第三辨识度核心：屋顶中央蓝色白字「水上公交302」双面招牌 + 前置黄色信号桅杆 ----
  box(body, wbSignBlue, 0, 2.88, -1.15, 0.14, 0.42, 1.72);
  decal(labels, REGIONS.blind, 0.076, 2.88, -1.15, 1.64, 0.36, Math.PI / 2);
  decal(labels, REGIONS.blind, -0.076, 2.88, -1.15, 1.64, 0.36, -Math.PI / 2);
  // 船首黄色信号桅杆（实拍倾斜前桅 + 横担 + 顶灯）
  rod(body, wbYellow, [0, 2.64, 1.75], [0, 4.24, 1.48], 0.048);
  rod(body, wbYellow, [-0.54, 3.55, 1.60], [0.54, 3.55, 1.60], 0.024);
  cylinder(lamps, 0xffe8b8, 0, 4.28, 1.48, 0.045, 0.045, 0.06, null, 8);
  cylinder(lamps, 0xc84735, -0.54, 3.59, 1.62, 0.042, 0.042, 0.03, [Math.PI / 2, 0, 0], 8);
  cylinder(lamps, 0x52c48c, 0.54, 3.59, 1.62, 0.042, 0.042, 0.03, [Math.PI / 2, 0, 0], 8);
  // 船籍号牌
  decal(labels, REGIONS.plate, 1.70, 0.48, 3.6, 0.64, 0.17, Math.PI / 2);
  decal(labels, REGIONS.plate, -1.70, 0.48, 3.6, 0.64, 0.17, -Math.PI / 2);

  // 3) 中空实景客舱内饰（透过透明窗可见：两排 12 席复古客座 + 舵轮驾驶台 + 暖光顶灯）
  for (const rz of [2.15, 1.15, 0.15, -0.85, -1.70, -4.15]) {
    for (const s of [-1, 1]) {
      box(body, ink, s * 0.94, 0.92, rz, 0.08, 0.28, 0.11);
      box(body, canvasSeat, s * 0.94, 1.12, rz, 0.56, 0.10, 0.38, 0.16);
      box(body, seatBack, s * 0.94, 1.36, rz - 0.16, 0.54, 0.40, 0.06, 0.15, [-0.09, 0, 0]);
    }
  }
  box(body, wbYellowDeep, 0.36, 1.24, 3.72, 1.24, 0.32, 0.42, 0.16);
  decal(labels, REGIONS.dash, 0.42, 1.52, 3.50, 0.56, 0.18, Math.PI);
  const wheel = new THREE.TorusGeometry(0.18, 0.018, 6, 14);
  wheel.rotateX(0.32);
  body.push({ geo: wheel, color: ink, pos: [0.42, 1.46, 3.32], disposeSource: true });
  for (const lz of [-3.6, -0.8, 2.0]) box(lamps, 0xffe8b8, 0, 2.40, lz, 0.42, 0.03, 1.15);
  // 夜间客舱暖金环绕檐灯带 + 船首水巴照明前灯 + 船舷冰青水位轮廓线
  for (const s of [-1, 1]) {
    box(lamps, 0xffe296, s * 1.48, 2.46, -0.45, 0.04, 0.05, 7.6);
    box(lamps, 0x62ecff, s * 1.66, 0.64, -0.15, 0.04, 0.05, 10.6);
  }
  cylinder(lamps, 0xfff4d4, 0, 1.10, 6.42, 0.09, 0.09, 0.04, [Math.PI / 2, 0, 0], 8);

  fitWaterBus(body, doorZ);
  return finalizeVesselProto('WaterBus302', { length: 19.6, beam: 4.9, height: 5.27 }, body, glass, labels, lamps, createWaterBus302Atlas(), {
    geoScale: [1.40, 1.24, 1.44],
    nightBodyTint: 0x363428,
    baseGlassOpacity: 0.22,
    dayGlassHex: 0x3b5568,
    nightGlassHex: 0xffd282,
    dayLampOpacity: 0.25,
    nightLampOpacity: 0.98,
    wakeScale: [1.08, 1, 1.15],
    wakeOffsetZ: -9.4,
  });
}

// ---------------------------------------------------------------------------
// 6. 船型 2：`feifanYacht` — 真实「百里柳江 · 非凡1号」（1:1 复刻 ref_feifan1_day/night.png）
//    纯珍珠白超艇 + 30% 超长开放前甲板 + 两组前倾多边形暗玻带 + 飞桥悬挑白硬顶 + 夜间冰青 LED 轮廓！
// ---------------------------------------------------------------------------
function buildFeifan1YachtProto() {
  const body = [];
  const glass = [];
  const labels = [];
  const lamps = [];
  const { yachtWhite, yachtShade, yachtDark, yachtSeatBlue, yachtFender, steel, deckWood, creamCloth, canvasSeat, seatBack } = PAL;

  // 1) 极具攻击性的锐利前倾纯珍珠白超级游艇船体（z = -13.25..+13.25，前 30% 为超长纯白开放前甲板！）
  const hullSpec = [
    [-13.25, 3.10, 2.75, -0.44, 0.08, 1.50],
    [-11.80, 3.38, 3.04, -0.68, 0.06, 1.62],
    [-8.50, 3.54, 3.20, -0.78, 0.06, 1.66],
    [-3.50, 3.60, 3.26, -0.80, 0.06, 1.72],
    [1.50, 3.58, 3.20, -0.78, 0.06, 1.84],
    [5.20, 3.40, 2.94, -0.70, 0.08, 2.02],
    [8.00, 2.94, 2.34, -0.52, 0.14, 2.24],
    [10.20, 2.12, 1.48, -0.24, 0.26, 2.46],
    [11.70, 1.24, 0.68, 0.12, 0.50, 2.66],
    [12.70, 0.52, 0.18, 0.58, 0.94, 2.82],
    [13.28, 0.05, 0.02, 1.38, 1.66, 2.92], // 锐利前倾高挑游艇船首！
  ];
  const hullRings = hullSpec.map(([z, wGun, wChine, yKeel, yWL, yDeck]) => {
    const wIn = Math.max(0.03, wGun - 0.16);
    const yCap = yDeck + 0.12;
    return [
      [0, yDeck, z],
      [wIn, yDeck, z],
      [wGun, yCap, z],
      [wGun + 0.03, yDeck - 0.26, z],
      [wChine, yWL, z],
      [wChine * 0.50, yKeel + 0.12, z],
      [0, yKeel, z],
      [-wChine * 0.50, yKeel + 0.12, z],
      [-wChine, yWL, z],
      [-(wGun + 0.03), yDeck - 0.26, z],
      [-wGun, yCap, z],
      [-wIn, yDeck, z],
    ];
  });
  body.push(
    ...loftClosedHullRings(hullRings, (s, i) => {
      if (i === 0 || i === 1 || i === 11) return yachtShade; // 纯白超艇前甲板
      if (i === 4 || i === 5 || i === 6 || i === 7 || i === 8) return yachtDark;
      return yachtWhite;
    })
  );

  // 超长纯白开放前甲板不锈钢管状围栏 + 白色椭圆垂挂护舷 + 夜间舷缘冰青 LED 轮廓线！
  const cyanLed = 0x58e8ff;
  for (const s of [-1, 1]) {
    // 夜间沿船体腰线贯通全船的标志性冰青 LED 线（ref_feifan1_night.png！）
    const sheerPts = hullSpec.map(([z, wGun, , , , yDeck]) => [s * (wGun + 0.07), yDeck + 0.08, z]);
    addPolylineTube(lamps, cyanLed, sheerPts, 0.055);
    // 细黑船体腰线防撞条
    addPolylineTube(body, yachtDark, hullSpec.map(([z, wGun, , , , yDeck]) => [s * (wGun + 0.04), yDeck + 0.02, z]), 0.035);
    // 白色椭圆垂挂护舷（实拍 ref_feifan1_day.png 白球护舷！）
    for (const fz of [-9.0, -3.2, 2.4]) {
      cylinder(body, yachtFender, s * 3.64, 1.05, fz, 0.14, 0.14, 0.54, null, 8);
      addSphere(body, yachtFender, 0.14, 6, 5, s * 3.64, 1.32, fz);
      addSphere(body, yachtFender, 0.14, 6, 5, s * 3.64, 0.78, fz);
    }
    // 船首高光白船壳「红焰徽 + 非凡1号 FEI FAN 1 HAO」大铭牌（完整避开船首内收弧面，红焰徽 100% 清晰可见！）
    decal(labels, REGIONS.blind, s * 2.98, 1.48, 8.10, 3.15, 0.74, s * (Math.PI / 2 - 0.19));
    // 二层纯白飞翼侧缘上缩小款「红焰徽 + 非凡1号」（贴合二层檐侧，无斜柱穿插）
    decal(labels, REGIONS.side, s * 3.34, 3.86, -2.2, 2.35, 0.44, (s * Math.PI) / 2);
  }
  // 前甲板超长流线不锈钢船首围栏（z = +4.8 -> +13.05）
  addMaritimeRailing(
    body,
    [
      [-3.32, 2.08, 5.2],
      [-2.86, 2.30, 8.0],
      [-2.04, 2.52, 10.2],
      [-1.18, 2.72, 11.7],
      [0, 2.98, 13.08],
      [1.18, 2.72, 11.7],
      [2.04, 2.52, 10.2],
      [2.86, 2.30, 8.0],
      [3.32, 2.08, 5.2],
    ],
    0.88,
    steel,
    steel
  );

  // ---- DECK 1：一层主沙龙（纯白船体包裹两组前倾多边形透明暗玻窗带 + 前弯白结构翼柱！） ----
  fitFeifan(body, hullSpec);
  const d1W = 3.24;
  for (const s of [-1, 1]) {
    // 船首白色小舷窗（位于主窗前方，实拍同款！）
    glass.push({
      geo: quad([
        [s * 3.32, 1.30, 5.65],
        [s * 3.16, 1.30, 6.75],
        [s * 3.16, 1.72, 6.55],
        [s * 3.32, 1.72, 5.65],
      ]),
    });

    // 白色实心下腰板与上檐梁（围合多边形窗带，非方盒子温室！）
    box(body, yachtWhite, s * d1W, 3.74, -3.2, 0.22, 0.42, 16.8);
    // 标志性前倾纯白弯曲结构翼柱（分隔前/后两组多边形暗玻窗带，1:1 复刻 ref_feifan1_day.png！）
    extrudeSideZY(
      body,
      yachtWhite,
      s * (d1W + 0.04),
      0.22,
      (sh, pt) => {
        sh.moveTo(...pt(-1.95, 1.65));
        sh.quadraticCurveTo(...pt(-1.10, 2.75), ...pt(-0.20, 3.68));
        sh.lineTo(...pt(-1.25, 3.68));
        sh.quadraticCurveTo(...pt(-2.10, 2.70), ...pt(-2.85, 1.65));
        sh.closePath();
      },
      { curveSegments: 8 }
    );
    // 一层前倾白色首端翼柱（斜向衔接前甲板）
    extrudeSideZY(
      body,
      yachtWhite,
      s * (d1W + 0.02),
      0.24,
      (sh, pt) => {
        sh.moveTo(...pt(4.85, 1.85));
        sh.lineTo(...pt(5.85, 1.98));
        sh.lineTo(...pt(4.55, 3.76));
        sh.lineTo(...pt(3.75, 3.76));
        sh.closePath();
      },
      { curveSegments: 6 }
    );

    // 窗带 1（前组前倾多边形暗玻窗：z = -0.7 .. +4.65）
    glass.push({
      geo: quad([
        [s * (d1W + 0.02), 1.88, -1.65],
        [s * (d1W + 0.02), 1.96, 4.78],
        [s * (d1W + 0.02), 3.55, 3.92],
        [s * (d1W + 0.02), 3.55, -0.45],
      ]),
    });
    for (const mz of [0.2, 1.6, 3.0]) rod(body, yachtDark, [s * (d1W + 0.03), 1.92, mz], [s * (d1W + 0.03), 3.56, mz - 0.25], 0.038);

    // 窗带 2（后组多边形暗玻窗：z = -10.8 .. -2.5）
    glass.push({
      geo: quad([
        [s * (d1W + 0.02), 1.75, -10.8],
        [s * (d1W + 0.02), 1.82, -2.55],
        [s * (d1W + 0.02), 3.55, -1.45],
        [s * (d1W + 0.02), 3.55, -10.4],
      ]),
    });
    for (const mz of [-8.8, -6.8, -4.8]) rod(body, yachtDark, [s * (d1W + 0.03), 1.80, mz], [s * (d1W + 0.03), 3.56, mz], 0.038);

    // 夜间冰青 LED 完美勾勒两组多边形窗带外框（ref_feifan1_night.png 标志性双翼荧光蓝圈！）
    addPolylineTube(
      lamps,
      cyanLed,
      [
        [s * (d1W + 0.08), 1.88, -1.65],
        [s * (d1W + 0.08), 1.96, 4.78],
        [s * (d1W + 0.08), 3.55, 3.92],
        [s * (d1W + 0.08), 3.55, -0.45],
        [s * (d1W + 0.08), 1.88, -1.65],
      ],
      0.048
    );
    addPolylineTube(
      lamps,
      cyanLed,
      [
        [s * (d1W + 0.08), 1.75, -10.8],
        [s * (d1W + 0.08), 1.82, -2.55],
        [s * (d1W + 0.08), 3.55, -1.45],
        [s * (d1W + 0.08), 3.55, -10.4],
        [s * (d1W + 0.08), 1.75, -10.8],
      ],
      0.048
    );
  }
  // 一层内部沙龙地板 + 宴会圆桌 + 餐椅 + 中央楼梯（透过透明暗玻隐约可见温暖客舱层次！）
  box(body, deckWood, 0, 1.68, -2.8, 6.20, 0.06, 15.6);
  for (const tz of [-6.8, -2.8, 1.2]) {
    for (const tx of [-1.65, 1.65]) {
      cylinder(body, seatBack, tx, 2.02, tz, 0.10, 0.22, 0.66, null, 8);
      cylinder(body, creamCloth, tx, 2.38, tz, 0.66, 0.68, 0.12, null, 10);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        box(body, canvasSeat, tx + Math.cos(a) * 0.88, 2.12, tz + Math.sin(a) * 0.88, 0.34, 0.08, 0.34, 0.16);
      }
    }
  }
  for (let st = 0; st < 8; st++) {
    const f = st / 7;
    box(body, seatBack, 0, 1.80 + f * 2.10, -9.2 + f * 2.4, 1.06, 0.08, 0.30);
  }
  for (const lz of [-7.0, -3.2, 0.8, 3.2]) box(lamps, 0xfff2cc, 0, 3.68, lz, 0.42, 0.02, 1.40);

  // ---- DECK 2：二层后收流线驾驶桥楼 + 梯形全景窗带 + 船尾优雅白斜扶壁（y = 3.85..5.95） ----
  shell(body, yachtWhite, [
    [-11.2, 3.16, 3.72, 4.02],
    [-9.6, 3.30, 3.72, 4.02],
    [3.8, 3.24, 3.72, 4.02],
    [5.2, 2.55, 3.74, 3.98],
  ]);
  const d2W = 2.66;
  for (const s of [-1, 1]) {
    // 二层前斜流线驾驶侧柱 + 梯形连续暗玻窗带 + 船尾大斜角白色扶壁（ref_feifan1_day.png 标志性后斜线条！）
    glass.push({
      geo: quad([
        [s * d2W, 4.18, -8.2],
        [s * d2W, 4.18, 2.6],
        [s * (d2W - 0.10), 5.75, 1.5],
        [s * (d2W - 0.10), 5.75, -7.2],
      ]),
    });
    for (const mz of [-6.4, -4.6, -2.8, -1.0, 0.8]) {
      rod(body, yachtDark, [s * (d2W + 0.01), 4.18, mz], [s * (d2W - 0.09), 5.76, mz - 0.16], 0.036);
    }
    // 后斜白色流线扶壁（自二层檐角优雅滑落至一层尾甲板！）
    extrudeSideZY(
      body,
      yachtWhite,
      s * (d2W + 0.05),
      0.24,
      (sh, pt) => {
        sh.moveTo(...pt(-10.8, 3.88));
        sh.lineTo(...pt(-9.2, 3.88));
        sh.lineTo(...pt(-7.2, 5.88));
        sh.lineTo(...pt(-8.5, 5.88));
        sh.closePath();
      },
      { curveSegments: 6 }
    );
    // 前倾驾驶桥楼白立柱
    rod(body, yachtWhite, [s * 2.25, 3.98, 3.45], [s * 2.15, 5.84, 2.05], 0.11);
    // 夜间二层檐线冰青 LED 轮廓（顺着斜扶壁一直延伸至船尾！）
    addPolylineTube(
      lamps,
      cyanLed,
      [
        [s * 2.30, 5.86, 2.15],
        [s * (d2W + 0.08), 5.86, -7.8],
        [s * (d2W + 0.10), 3.96, -10.6],
      ],
      0.052
    );
  }
  // 二层大倾角流线前驾驶风挡 + 船长舵台
  glass.push({
    geo: quad([
      [-2.25, 4.08, 3.45],
      [2.25, 4.08, 3.45],
      [2.15, 5.78, 2.05],
      [-2.15, 5.78, 2.05],
    ]),
  });
  for (const fx of [-0.75, 0.75]) rod(body, yachtDark, [fx, 4.08, 3.45], [fx, 5.78, 2.05], 0.036);
  box(body, yachtDark, 0, 4.65, 2.45, 1.85, 0.36, 0.55, 0.16);
  decal(labels, REGIONS.dash, 0, 4.92, 2.16, 0.82, 0.22, Math.PI);
  for (const sz of [-5.2, -2.0, 0.6]) {
    for (const s of [-1, 1]) box(body, canvasSeat, s * 1.78, 4.38, sz, 0.65, 0.24, 1.56, 0.18);
  }

  // ---- DECK 3：三层露天飞桥观景台 + 悬挑纯白流线硬顶顶棚 + 蓝色观景座 + 夜间发光「非凡1号」 ----
  shell(body, yachtWhite, [
    [-8.6, 2.52, 5.76, 6.02],
    [1.8, 2.48, 5.76, 6.02],
    [2.6, 2.10, 5.78, 5.98],
  ]);
  box(body, yachtShade, 0, 6.03, -3.2, 4.65, 0.04, 10.2);
  // 飞桥后半露天不锈钢围栏 + 实拍蓝色观景座椅（ref_feifan1_day.png 三层蓝椅子！）
  addMaritimeRailing(
    body,
    [
      [-2.38, 6.02, 1.4],
      [-2.38, 6.02, -3.2],
      [-2.38, 6.02, -7.8],
      [0, 6.02, -8.0],
      [2.38, 6.02, -7.8],
      [2.38, 6.02, -3.2],
      [2.38, 6.02, 1.4],
    ],
    0.88,
    steel,
    steel
  );
  for (const bz of [-6.6, -4.4, -2.2]) {
    for (const s of [-1, 1]) {
      box(body, yachtSeatBlue, s * 1.38, 6.38, bz, 0.52, 0.28, 1.32, 0.2);
      box(body, yachtSeatBlue, s * 1.60, 6.66, bz, 0.14, 0.36, 1.32, 0.2);
    }
  }
  // 标志性悬挑流线白色硬顶顶棚（覆盖三层前中段 z = -4.6..+0.8，两侧向后弯曲的雷达拱腿支撑！）
  shell(body, yachtWhite, [
    [-4.85, 2.18, 7.66, 7.90],
    [-2.40, 2.44, 7.72, 7.98],
    [0.20, 2.38, 7.74, 7.98],
    [1.10, 1.92, 7.70, 7.90],
  ]);
  for (const s of [-1, 1]) {
    extrudeSideZY(
      body,
      yachtWhite,
      s * 2.28,
      0.24,
      (sh, pt) => {
        sh.moveTo(...pt(-5.65, 6.00));
        sh.quadraticCurveTo(...pt(-4.95, 6.95), ...pt(-4.15, 7.78));
        sh.lineTo(...pt(-3.10, 7.78));
        sh.quadraticCurveTo(...pt(-3.95, 6.90), ...pt(-4.55, 6.00));
        sh.closePath();
      },
      { curveSegments: 8 }
    );
    // 三层硬顶檐口夜间冰青 LED 灯线
    addPolylineTube(
      lamps,
      cyanLed,
      [
        [s * 2.02, 7.82, 0.95],
        [s * 2.46, 7.84, -2.4],
        [s * 2.22, 7.78, -4.75],
      ],
      0.048
    );
  }
  // 三层飞桥前额发光「非凡1号」牌匾（ref_feifan1_night.png 正中亮起冰蓝字！）+ 顶部白雷达桅杆
  box(body, yachtDark, 0, 7.05, 0.96, 2.32, 0.56, 0.08);
  decal(labels, REGIONS.fleet, 0, 7.05, 1.01, 2.22, 0.48, 0);
  box(lamps, cyanLed, 0, 7.36, 1.01, 2.36, 0.045, 0.04);
  box(lamps, cyanLed, 0, 6.74, 1.01, 2.36, 0.045, 0.04);
  // 白色低矮过桥导航桅杆与雷达罩（总高 <= 8.30m，安全净空通过文惠桥 2 号主孔梁底 +3.83m）
  cylinder(body, yachtWhite, 0, 8.12, -2.6, 0.30, 0.34, 0.16, null, 10);
  rod(body, yachtWhite, [0, 7.92, -3.15], [0, 8.22, -3.32], 0.038);
  rod(body, yachtWhite, [-0.58, 8.06, -3.24], [0.58, 8.06, -3.24], 0.022);
  cylinder(lamps, 0xffe8b8, 0, 8.26, -3.32, 0.045, 0.045, 0.055, null, 8);
  cylinder(lamps, 0xc84735, -0.60, 8.08, -3.20, 0.045, 0.045, 0.03, [Math.PI / 2, 0, 0], 8);
  cylinder(lamps, 0x52c48c, 0.60, 8.08, -3.20, 0.045, 0.045, 0.03, [Math.PI / 2, 0, 0], 8);
  // 一/二层全景客舱暖金内景顶灯槽 + 船体水线冰青豪华游船灯带（36m 大型夜游游船江面辨识度拉满）
  box(lamps, 0xffe8a6, 0, 3.65, -3.8, 2.2, 0.06, 13.4);
  box(lamps, 0xffe8a6, 0, 5.95, -2.6, 1.8, 0.06, 9.6);
  for (const s of [-1, 1]) {
    box(lamps, 0xffe08e, s * 2.75, 3.56, -3.8, 0.06, 0.14, 12.6);
    box(lamps, 0x48ecff, s * 3.56, 1.56, -1.2, 0.06, 0.08, 19.6);
    box(lamps, 0x26f5e0, s * 3.12, 0.26, -3.0, 0.06, 0.08, 15.8);
  }
  box(lamps, 0x26f5e0, 0, 0.45, -13.22, 5.8, 0.10, 0.08);

  return finalizeVesselProto('Feifan1Yacht', { length: 36.0, beam: 9.6, height: 8.38 }, body, glass, labels, lamps, createFeifan1Atlas(), {
    geoScale: [1.33, 1.01, 1.36],
    nightBodyTint: 0x2a3a4c,
    baseGlassOpacity: 0.28,
    dayGlassHex: 0x1d2e3a,
    nightGlassHex: 0xffd284,
    dayLampOpacity: 0.0,
    nightLampOpacity: 0.98,
    wakeScale: [1.80, 1, 1.92],
    wakeOffsetZ: -17.5,
  });
}

// ---------------------------------------------------------------------------
// 7. 船型 3：`jinlongBoat` — 真实「柳州 · 泰升金龙号」（1:1 复刻 ref_jinlong_day/night.png）
//    深红褐木船体 + 船首鎏金龙头 & 船尾金龙翘尾 + 二层前亭/后亭皇室金瓦飞檐 + 标志性中空露天二层观景平台！
// ---------------------------------------------------------------------------
function buildJinlongTwinPavilionProto() {
  const body = [];
  const glass = [];
  const labels = [];
  const lamps = [];
  const {
    jlHull,
    jlHullDeep,
    jlPillar,
    jlLattice,
    jlGoldTile,
    jlGoldTrim,
    jlGoldBright,
    jlUnderEave,
    jlGreenPanel,
    jlLanternRed,
    deckWood,
    deckPlank,
    seatBack,
    ivory,
  } = PAL;

  // 1) 宽大平稳微翘首尾的深红褐木质画舫船体（z = -12.0..+12.0, 宽 ±3.30m, 吃水线 y = 0.0）
  const hullSpec = [
    [-12.00, 1.85, 1.42, 0.06, 0.42, 1.46],
    [-10.80, 2.68, 2.28, -0.32, 0.18, 1.28],
    [-8.60, 3.16, 2.80, -0.58, 0.06, 1.18],
    [-4.50, 3.28, 2.94, -0.64, 0.04, 1.16],
    [0.00, 3.30, 2.96, -0.64, 0.04, 1.16],
    [4.50, 3.28, 2.94, -0.64, 0.04, 1.16],
    [8.60, 3.12, 2.74, -0.56, 0.08, 1.20],
    [10.80, 2.52, 2.08, -0.28, 0.22, 1.34],
    [12.00, 1.56, 1.12, 0.14, 0.48, 1.54],
  ];
  const hullRings = hullSpec.map(([z, wGun, wChine, yKeel, yWL, yDeck]) => {
    const wIn = Math.max(0.03, wGun - 0.16);
    const yCap = yDeck + 0.11;
    return [
      [0, yDeck, z],
      [wIn, yDeck, z],
      [wGun, yCap, z],
      [wGun + 0.04, yDeck - 0.22, z],
      [wChine, yWL, z],
      [wChine * 0.50, yKeel + 0.10, z],
      [0, yKeel, z],
      [-wChine * 0.50, yKeel + 0.10, z],
      [-wChine, yWL, z],
      [-(wGun + 0.04), yDeck - 0.22, z],
      [-wGun, yCap, z],
      [-wIn, yDeck, z],
    ];
  });
  body.push(
    ...loftClosedHullRings(hullRings, (s, i) => {
      if (i === 0 || i === 1 || i === 11) return deckWood;
      if (i === 2 || i === 10) return jlGoldTrim;
      if (i === 4 || i === 5 || i === 6 || i === 7 || i === 8) return jlHullDeep;
      return jlHull;
    })
  );

  // 暖黄鎏金船舷护条 + 夜间船舷暖金/青白灯带
  for (const s of [-1, 1]) {
    const goldEdge = hullSpec.map(([z, wGun, , , , yDeck]) => [s * (wGun + 0.06), yDeck + 0.06, z]);
    addPolylineTube(body, jlGoldTrim, goldEdge, 0.045);
    addPolylineTube(lamps, 0xffdf68, goldEdge, 0.048);
    // 夜间水线微青白灯线（呼应 ref_jinlong_night.png 水线反光带！）
    const wlPts = hullSpec.map(([z, , wChine, , yWL]) => [s * (wChine + 0.08), yWL + 0.16, z]);
    addPolylineTube(lamps, 0x76e6ff, wlPts, 0.038);
  }
  for (let x = -2.4; x <= 2.41; x += 0.48) box(body, deckPlank, x, 1.168, 0, 0.024, 0.012, 18.8);

  // ---- 船首昂扬「鎏金龙头」+ 船尾对称「金龙翘尾」（1:1 复刻 ref_jinlong_day/night.png！） ----
  const bowDragonPts = [
    [0, 1.48, 11.45],
    [0, 2.25, 12.10],
    [0, 3.05, 12.42],
    [0, 3.48, 12.18],
    [0, 3.55, 12.76],
  ];
  addPolylineTube(body, jlGoldBright, bowDragonPts, 0.28);
  box(body, jlGoldBright, 0, 3.52, 13.02, 0.50, 0.36, 0.72, 0.30);
  box(body, jlGoldTrim, 0, 3.30, 12.96, 0.40, 0.14, 0.58, 0.25);
  for (const s of [-1, 1]) {
    rod(body, jlGoldBright, [s * 0.15, 3.70, 12.66], [s * 0.36, 4.24, 12.18], 0.044);
    rod(body, jlGoldBright, [s * 0.22, 3.46, 13.18], [s * 0.56, 3.16, 12.82], 0.022);
    addSphere(lamps, 0xffe47a, 0.072, 6, 5, s * 0.25, 3.60, 12.94);
  }
  for (let m = 0; m < 4; m++) {
    box(body, jlPillar, 0, 2.15 + m * 0.34, 11.86 + m * 0.07, 0.11, 0.26, 0.32, 0.2, [0.4, 0, 0]);
  }
  addSphere(lamps, 0xffe88c, 0.18, 8, 6, 0, 3.34, 13.42); // 龙口明珠

  // 船尾对称「金龙翘尾」
  const sternTailPts = [
    [0, 1.44, -11.45],
    [0, 2.20, -12.15],
    [0, 3.15, -12.45],
    [0, 3.92, -12.12],
  ];
  addPolylineTube(body, jlGoldBright, sternTailPts, 0.22);
  extrudeSideZY(
    body,
    jlGoldBright,
    0,
    0.18,
    (sh, pt) => {
      sh.moveTo(...pt(-12.35, 3.25));
      sh.quadraticCurveTo(...pt(-12.85, 3.85), ...pt(-12.25, 4.42));
      sh.quadraticCurveTo(...pt(-11.85, 3.95), ...pt(-11.95, 3.25));
      sh.closePath();
    },
    { curveSegments: 8 }
  );

  // 朱红金顶雕花木栏杆
  function addCarvedBalustrade(pts, h = 0.76, withLamp = false) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      cylinder(body, jlPillar, p[0], p[1] + h * 0.5, p[2], 0.048, 0.052, h + 0.08, null, 6);
      addSphere(body, jlGoldBright, 0.068, 6, 5, p[0], p[1] + h + 0.06, p[2]);
      if (i > 0) {
        const q = pts[i - 1];
        rod(body, jlPillar, [q[0], q[1] + h, q[2]], [p[0], p[1] + h, p[2]], 0.042);
        rod(body, jlGoldTrim, [q[0], q[1] + h * 0.58, q[2]], [p[0], p[1] + h * 0.58, p[2]], 0.022);
        rod(body, jlPillar, [q[0], q[1] + h * 0.28, q[2]], [p[0], p[1] + h * 0.28, p[2]], 0.032);
        if (withLamp) {
          rod(lamps, 0xffdf68, [q[0], q[1] + h + 0.04, q[2]], [p[0], p[1] + h + 0.04, p[2]], 0.038);
        }
      }
    }
  }

  // ---- DECK 1：一层贯通全船的中空画舫主厅（z = -9.6..+9.2, y = 1.16..3.48） ----
  addCarvedBalustrade(
    [
      [-3.12, 1.18, -9.8],
      [-3.12, 1.18, 0.0],
      [-3.12, 1.18, 9.2],
      [-2.15, 1.32, 10.8],
      [0, 1.50, 11.3],
      [2.15, 1.32, 10.8],
      [3.12, 1.18, 9.2],
      [3.12, 1.18, 0.0],
      [3.12, 1.18, -9.8],
    ],
    0.74,
    false
  );

  const c1W = 2.62;
  const c1Bays = [-9.2, -6.9, -4.6, -2.3, 0.0, 2.3, 4.6, 6.9, 9.0];
  for (const s of [-1, 1]) {
    box(body, jlHull, s * c1W, 1.54, -0.1, 0.09, 0.76, 18.2);
    box(body, jlGoldTrim, s * (c1W + 0.045), 1.92, -0.1, 0.03, 0.05, 18.2);
    for (let i = 1; i < c1Bays.length; i++) {
      const a = c1Bays[i - 1];
      const b = c1Bays[i];
      const zMid = (a + b) * 0.5;
      glass.push({
        geo: quad([
          [s * c1W, 1.92, a],
          [s * c1W, 1.92, b],
          [s * c1W, 3.36, b],
          [s * c1W, 3.36, a],
        ]),
      });
      // 中式雕花窗棂
      box(body, jlLattice, s * (c1W + 0.02), 2.98, zMid, 0.036, 0.045, b - a);
      box(body, jlLattice, s * (c1W + 0.02), 2.40, zMid, 0.036, 0.035, b - a);
      box(body, jlLattice, s * (c1W + 0.02), 2.64, zMid, 0.036, 1.42, 0.045);
    }
    for (const pz of c1Bays) {
      cylinder(body, jlPillar, s * 2.94, 2.34, pz, 0.11, 0.12, 2.30, null, 8);
      cylinder(body, jlGoldTrim, s * 2.94, 1.26, pz, 0.15, 0.16, 0.12, null, 8);
      box(body, jlGoldTrim, s * 2.94, 3.44, pz, 0.26, 0.14, 0.26);
    }
    // 一层屋檐挑边金带与夜间红金灯线
    box(body, jlGoldTile, s * 3.14, 3.52, -0.1, 0.34, 0.16, 19.2);
    rod(lamps, 0xffdf68, [s * 3.32, 3.52, -9.6], [s * 3.32, 3.52, 9.4], 0.048);
    rod(lamps, 0xff5a45, [s * 3.26, 3.38, -9.6], [s * 3.26, 3.38, 9.4], 0.034);
    // 船籍号牌
    decal(labels, REGIONS.plate, s * 3.26, 0.88, 6.2, 0.96, 0.25, (s * Math.PI) / 2);
  }
  for (const ez of [9.0, -9.2]) {
    box(body, jlHull, 0, 1.54, ez, 5.24, 0.76, 0.09);
    glass.push({
      geo: quad([
        [-2.52, 1.92, ez],
        [2.52, 1.92, ez],
        [2.52, 3.36, ez],
        [-2.52, 3.36, ez],
      ]),
    });
    for (const gx of [-1.2, 0, 1.2]) box(body, jlLattice, gx, 2.64, ez, 0.06, 1.42, 0.06);
  }
  // 一层宴会厅实景圆桌 + 红凳 + 暖光顶灯
  for (const tz of [-6.0, -2.0, 2.0, 6.0]) {
    for (const tx of [-1.28, 1.28]) {
      cylinder(body, jlHull, tx, 1.50, tz, 0.12, 0.22, 0.64, null, 8);
      cylinder(body, seatBack, tx, 1.84, tz, 0.60, 0.62, 0.09, null, 10);
      cylinder(body, ivory, tx, 1.92, tz, 0.15, 0.15, 0.07, null, 8);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.5;
        cylinder(body, jlPillar, tx + Math.cos(a) * 0.78, 1.46, tz + Math.sin(a) * 0.78, 0.15, 0.17, 0.42, null, 8);
      }
    }
    box(lamps, 0xffdf82, 0, 3.42, tz, 0.44, 0.04, 1.05);
  }

  // ---- DECK 2：泰升金龙号第一辨识度核心——「前金瓦飞檐亭 + 宽阔中空露天观景平台 + 后金瓦飞檐亭」！ ----
  box(body, deckWood, 0, 3.56, -0.1, 6.10, 0.10, 18.8);

  // 1) 标志性中段宽阔露天观景平台（z = -2.4 .. +2.4，完全露空无顶棚，左右雕花朱红金栏 + 青绿嵌板！）
  addCarvedBalustrade(
    [
      [-2.86, 3.60, -2.55],
      [-2.86, 3.60, 0.0],
      [-2.86, 3.60, 2.55],
    ],
    0.88,
    true
  );
  addCarvedBalustrade(
    [
      [2.86, 3.60, -2.55],
      [2.86, 3.60, 0.0],
      [2.86, 3.60, 2.55],
    ],
    0.88,
    true
  );
  for (const s of [-1, 1]) {
    // 实拍 ref_jinlong_night.png 中段平台两侧醒目的青绿镶金饰板！
    box(body, jlGreenPanel, s * 2.86, 3.98, 0.0, 0.07, 0.56, 3.85);
    decal(labels, REGIONS.entrance, s * 2.91, 3.98, 0.0, 1.65, 0.46, (s * Math.PI) / 2);
    // 露天平台实木观江长椅
    box(body, seatBack, s * 1.95, 3.96, 0.0, 0.52, 0.07, 2.85, 0.18);
    box(body, seatBack, s * 2.18, 4.18, 0.0, 0.06, 0.34, 2.85, 0.16);
  }

  // 2) 前亭（z = +2.6..+8.4）与 后亭（z = -8.4..-2.6）双对称皇室金瓦飞檐阁楼！
  function buildGoldenPavilion(zCenter, roofLabelRegion) {
    const pHalfL = 2.85;
    const pHalfW = 2.38;
    const zMin = zCenter - pHalfL;
    const zMax = zCenter + pHalfL;
    const colZs = [zMin, zCenter, zMax];
    fitPavilion(body, colZs, pHalfW);

    for (const s of [-1, 1]) {
      box(body, jlHull, s * pHalfW, 3.94, zCenter, 0.08, 0.68, pHalfL * 2);
      // 两面透明雕花格栅窗（透出亭内暖金光影与木桌！）
      for (let i = 1; i < colZs.length; i++) {
        const a = colZs[i - 1];
        const b = colZs[i];
        const zm = (a + b) * 0.5;
        glass.push({
          geo: quad([
            [s * pHalfW, 4.28, a],
            [s * pHalfW, 4.28, b],
            [s * pHalfW, 5.56, b],
            [s * pHalfW, 5.56, a],
          ]),
        });
        box(body, jlLattice, s * (pHalfW + 0.02), 5.20, zm, 0.036, 0.042, b - a);
        box(body, jlLattice, s * (pHalfW + 0.02), 4.92, zm, 0.036, 1.26, 0.042);
      }
      // 暗朱红廊柱 + 金柱础
      for (const pz of colZs) {
        cylinder(body, jlPillar, s * (pHalfW + 0.16), 4.62, pz, 0.105, 0.115, 2.02, null, 7);
        cylinder(body, jlGoldTrim, s * (pHalfW + 0.16), 3.68, pz, 0.145, 0.155, 0.12, null, 7);
      }
    }
    // 亭子前后透明雕花门窗
    for (const ez of [zMin, zMax]) {
      box(body, jlHull, 0, 3.94, ez, pHalfW * 2, 0.68, 0.08);
      glass.push({
        geo: quad([
          [-pHalfW + 0.1, 4.28, ez],
          [pHalfW - 0.1, 4.28, ez],
          [pHalfW - 0.1, 5.56, ez],
          [-pHalfW + 0.1, 5.56, ez],
        ]),
      });
      for (const gx of [-0.9, 0.9]) box(body, jlLattice, gx, 4.92, ez, 0.055, 1.28, 0.055);
    }
    // 亭内红木茶桌与暖金顶灯
    cylinder(body, seatBack, 0, 4.26, zCenter, 0.68, 0.68, 0.09, null, 8);
    box(lamps, 0xffe48c, 0, 5.54, zCenter, 0.48, 0.05, 1.40);

    // 皇室明黄琉璃金瓦凹曲飞檐翘角屋顶（#e2b238 明黄金瓦，绝非灰蓝瓦！）
    buildChineseGoldenRoof(body, lamps, 0, 5.62, zCenter, 3.22, 3.55, 1.38, 0.56, jlGoldTile, jlUnderEave, jlGoldTrim, {
      segU: 8,
      segV: 6,
    });

    // 屋脊上方醒目立式双面大字招牌（前亭「泰升金龙号」、后亭「金龙号」，1:1 复刻 ref_jinlong_day/night.png！）
    const signLen = roofLabelRegion === REGIONS.blind ? 2.86 : 1.92;
    box(body, jlPillar, 0, 7.56, zCenter, 0.14, 0.66, signLen);
    decal(labels, roofLabelRegion, 0.08, 7.56, zCenter, signLen - 0.10, 0.58, Math.PI / 2);
    decal(labels, roofLabelRegion, -0.08, 7.56, zCenter, signLen - 0.10, 0.58, -Math.PI / 2);
    box(lamps, 0xffdf68, 0, 7.91, zCenter, 0.18, 0.05, signLen + 0.06);
  }

  buildGoldenPavilion(5.55, REGIONS.blind);  // 前亭：「泰升金龙号」
  buildGoldenPavilion(-5.55, REGIONS.fleet); // 后亭：「金龙号」

  // 3) 16 盏车圆红金宫灯（LatheGeometry + 夜间暖红金发光球：一层檐下 8 盏 + 前后金亭檐下各 4 盏！）
  const lanternProf = [
    [0.01, -0.22],
    [0.085, -0.17],
    [0.17, -0.08],
    [0.18, 0.0],
    [0.17, 0.08],
    [0.085, 0.17],
    [0.01, 0.22],
  ];
  function addLantern(lx, ly, lz) {
    rod(body, jlGoldTrim, [lx, ly + 0.34, lz], [lx, ly + 0.20, lz], 0.014);
    addLathe(body, jlLanternRed, lanternProf, 8, lx, ly, lz);
    cylinder(body, jlGoldBright, lx, ly + 0.20, lz, 0.08, 0.08, 0.04, null, 6);
    cylinder(body, jlGoldBright, lx, ly - 0.20, lz, 0.08, 0.08, 0.04, null, 6);
    addSphere(lamps, 0xff9444, 0.195, 7, 5, lx, ly, lz, 1.0, 1.18, 1.0);
  }
  for (const s of [-1, 1]) {
    for (const lz of [-7.6, -2.5, 2.5, 7.6]) addLantern(s * 3.16, 3.16, lz);
    for (const lz of [-8.0, -3.1, 3.1, 8.0]) addLantern(s * 2.95, 5.26, lz);
    // 一层主舱暖金格栅内透灯带 + 船体翡翠鎏金水线轮廓光带
    box(lamps, 0xffe492, s * 2.75, 2.92, 0.0, 0.06, 0.18, 16.4);
    box(lamps, 0xffd86e, s * 3.22, 1.18, 0.0, 0.06, 0.08, 18.8);
    box(lamps, 0x26e5c8, s * 2.94, 0.24, 0.0, 0.06, 0.07, 17.6);
  }
  box(lamps, 0xffe8a0, 0, 3.22, 0.0, 2.0, 0.06, 16.0);

  return finalizeVesselProto('JinlongBoat', { length: 33.6, beam: 9.1, height: 8.27 }, body, glass, labels, lamps, createJinlongAtlas(), {
    geoScale: [1.38, 1.04, 1.40],
    nightBodyTint: 0x3b2c20,
    baseGlassOpacity: 0.22,
    dayGlassHex: 0x3a2c24,
    nightGlassHex: 0xffd47e,
    dayLampOpacity: 0.0,
    nightLampOpacity: 0.98,
    wakeScale: [1.72, 1, 1.82],
    wakeOffsetZ: -16.2,
  });
}

// ---------------------------------------------------------------------------
// 8. 原型打包与昼夜 / Clay 同步
// ---------------------------------------------------------------------------
function finalizeVesselProto(tag, dims, bodyParts, glassParts, signParts, lampParts, atlasTex, opts) {
  const body = markShared(mergeWithVertexColors(bodyParts, { name: `Baili_${tag}_Body` }));
  shadeFromSill(body, 0, dims.height * 0.48, 0.59);
  const glass = markShared(mergeWithVertexColors(glassParts, { name: `Baili_${tag}_Glass` }));
  const signs = markShared(mergeWithVertexColors(signParts, { name: `Baili_${tag}_Signs` }));
  const lamps = markShared(mergeWithVertexColors(lampParts, { name: `Baili_${tag}_Lamps` }));

  if (Array.isArray(opts.geoScale) && opts.geoScale.length === 3) {
    const [sx, sy, sz] = opts.geoScale;
    if (sx !== 1 || sy !== 1 || sz !== 1) {
      for (const g of [body, glass, signs, lamps]) {
        if (!g) continue;
        g.scale(sx, sy, sz);
        g.computeBoundingBox();
        g.computeBoundingSphere();
      }
    }
  }

  const paint = markShared(createToonPaintMaterial(`Baili_${tag}_ToonPaint`));
  const nightBodyTint = opts.nightBodyTint ?? 0x2a384a;
  paint.emissive = new THREE.Color(nightBodyTint);
  paint.emissiveIntensity = 0;
  paint.userData.nightBodyTint = nightBodyTint;
  const glazing = markShared(createGlazingMaterial(`Baili_${tag}_Glazing`, opts.baseGlassOpacity, opts.dayGlassHex, opts.nightGlassHex));
  const lettering = markShared(new THREE.MeshBasicMaterial({ map: markShared(atlasTex) }));
  lettering.name = `Baili_${tag}_Lettering`;
  const lampsMat = markShared(
    createVanLampsMaterial(`Baili_${tag}_LampsMat`, {
      dayOpacity: opts.dayLampOpacity ?? 0.0,
      nightOpacity: opts.nightLampOpacity ?? 0.96,
    })
  );

  let lastClay = false;
  function updateVisuals(nightGlow = 0, isClay = false) {
    const nf = Math.max(0, Math.min(1, Number(nightGlow) || 0));
    const clay = Boolean(isClay);
    if (clay !== lastClay) {
      lastClay = clay;
      paint.vertexColors = !clay;
      paint.color.setHex(clay ? 0xe6e8ec : 0xffffff);
      paint.needsUpdate = true;
    }
    paint.emissiveIntensity = clay ? 0 : 0.30 * nf;
    glazing.color.copy(glazing.userData.dayColor).lerp(glazing.userData.nightColor, nf);
    const maxOp = Math.min(0.34, opts.baseGlassOpacity + 0.12);
    glazing.opacity = clay ? 0 : opts.baseGlassOpacity + (maxOp - opts.baseGlassOpacity) * nf;

    const dOp = lampsMat.userData.dayOpacity ?? 0.0;
    const nOp = lampsMat.userData.nightOpacity ?? 0.96;
    lampsMat.opacity = clay ? 0 : dOp + (nOp - dOp) * nf;
    if (lampsMat.userData?.lampPower) {
      lampsMat.userData.lampPower.value.set(0.85 + 1.15 * nf, 0.65 + 0.90 * nf, 0.72 + 0.95 * nf);
    }
  }
  updateVisuals(0, false);

  return {
    dims: Object.freeze({ ...dims }),
    body,
    glass,
    signs,
    lamps,
    paint,
    glazing,
    lettering,
    lampsMat,
    wakeScale: opts.wakeScale,
    wakeOffsetZ: opts.wakeOffsetZ,
    updateVisuals,
  };
}

/**
 * 获取百里柳江 3 艘实拍 1:1 复刻地标船的共享 InstancedMesh 原型包
 */
export function getBailiLiujiangFleetPrototypes() {
  if (!cachedFleet) {
    cachedFleet = {
      waterBus: buildWaterBus302Proto(),
      feifanYacht: buildFeifan1YachtProto(),
      jinlongBoat: buildJinlongTwinPavilionProto(),
      wakeGeo: buildSharedWakeGeo(),
      createWakeMaterial,
    };
  }
  return cachedFleet;
}

/**
 * 构建单艘地标船的独立展示实例（支持 `'waterBus' | 'feifanYacht' | 'jinlongBoat'`）
 */
export function createLandmarkVesselInstance(kind = 'waterBus', materials = null, { includeWake = true } = {}) {
  const fleet = getBailiLiujiangFleetPrototypes();
  const proto = fleet[kind] || fleet.waterBus;

  const group = new THREE.Group();
  group.name = `BailiLandmark_${kind}`;

  const paintMat = createToonPaintMaterial(`Inst_${kind}_ToonPaint`);
  paintMat.emissive = new THREE.Color(proto.paint?.userData?.nightBodyTint ?? 0x2a384a);
  paintMat.emissiveIntensity = 0;
  const glazingMat = createGlazingMaterial(
    `Inst_${kind}_Glazing`,
    proto.glazing.userData.baseOpacity ?? 0.22,
    proto.glazing.userData.dayColor?.getHex?.() ?? 0x456072,
    proto.glazing.userData.nightColor?.getHex?.() ?? 0xffcb83
  );
  const lampsMat = createVanLampsMaterial(`Inst_${kind}_Lamps`, {
    dayOpacity: proto.lampsMat.userData.dayOpacity ?? 0.0,
    nightOpacity: proto.lampsMat.userData.nightOpacity ?? 0.96,
  });

  const bodyMesh = new THREE.Mesh(proto.body, paintMat);
  bodyMesh.name = `${kind}_Body`;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const glassMesh = new THREE.Mesh(proto.glass, glazingMat);
  glassMesh.name = `${kind}_Glazing`;
  glassMesh.userData.skipAnimeOutline = true;
  glassMesh.userData.obstacle = false; // collision-allow-passthrough: transparent vessel cabin glazing
  glassMesh.renderOrder = 3;
  group.add(glassMesh);

  const signsMesh = new THREE.Mesh(proto.signs, proto.lettering);
  signsMesh.name = `${kind}_Lettering`;
  signsMesh.userData.skipAnimeOutline = true;
  group.add(signsMesh);

  const lampsMesh = new THREE.Mesh(proto.lamps, lampsMat);
  lampsMesh.name = `${kind}_Lamps`;
  lampsMesh.userData.skipAnimeOutline = true;
  lampsMesh.renderOrder = 4;
  group.add(lampsMesh);

  let wakeMat = null;
  let wakeMesh = null;
  if (includeWake) {
    wakeMat = fleet.createWakeMaterial();
    wakeMesh = new THREE.Mesh(fleet.wakeGeo, wakeMat);
    wakeMesh.name = `${kind}_Wake`;
    wakeMesh.position.set(0, 0, proto.wakeOffsetZ);
    wakeMesh.scale.set(...proto.wakeScale);
    wakeMesh.userData.skipAnimeOutline = true;
    wakeMesh.userData.obstacle = false; // collision-allow-passthrough: animated boat water wake
    wakeMesh.renderOrder = 2;
    group.add(wakeMesh);
  }

  let isClay = false;
  let currentNight = 0;

  function applyClayVisuals() {
    paintMat.vertexColors = !isClay;
    paintMat.color.setHex(isClay ? 0xe6e8ec : 0xffffff);
    paintMat.needsUpdate = true;
    glassMesh.visible = !isClay;
    signsMesh.visible = !isClay;
    lampsMesh.visible = !isClay;
    if (wakeMesh) wakeMesh.visible = !isClay;
    if (wakeMat?.uniforms) wakeMat.uniforms.uClayMix.value = isClay ? 0.0 : 1.0;
  }

  function setClayMode(clay) {
    isClay = Boolean(clay);
    applyClayVisuals();
  }

  const unsubMode =
    materials && typeof materials.onModeChange === 'function'
      ? materials.onModeChange((mode) => setClayMode(mode === 'clay'))
      : null;

  if (materials && typeof materials.getMode === 'function' && materials.getMode() === 'clay') {
    setClayMode(true);
  }

  function update(dt = 0.016, state = {}) {
    const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    const nfRaw = state?.nightFactor ?? state?.nightGlow ?? currentNight;
    const nf = Math.max(0, Math.min(1, Number(nfRaw) || 0));
    currentNight = nf;

    const baseOp = glazingMat.userData.baseOpacity ?? 0.22;
    const maxOp = Math.min(0.34, baseOp + 0.12);
    paintMat.emissiveIntensity = isClay ? 0 : 0.30 * nf;
    glazingMat.color.copy(glazingMat.userData.dayColor).lerp(glazingMat.userData.nightColor, nf);
    glazingMat.opacity = isClay ? 0 : baseOp + (maxOp - baseOp) * nf;

    const dOp = lampsMat.userData.dayOpacity ?? 0.0;
    const nOp = lampsMat.userData.nightOpacity ?? 0.96;
    lampsMat.opacity = isClay ? 0 : dOp + (nOp - dOp) * nf;
    if (lampsMat.userData?.lampPower) {
      lampsMat.userData.lampPower.value.set(0.85 + 1.15 * nf, 0.65 + 0.90 * nf, 0.72 + 0.95 * nf);
    }
    if (wakeMat?.uniforms) {
      wakeMat.uniforms.uWakeTime.value += safeDt;
      wakeMat.uniforms.uNightGlow.value = nf;
      wakeMat.uniforms.uClayMix.value = isClay ? 0.0 : 1.0;
    }
  }

  function getPrototypeParts() {
    return {
      dims: proto.dims,
      shared: proto,
      meshes: { body: bodyMesh, glass: glassMesh, signs: signsMesh, lamps: lampsMesh, wake: wakeMesh },
      materials: { paint: paintMat, glazing: glazingMat, lettering: proto.lettering, lamps: lampsMat, wake: wakeMat },
    };
  }

  function dispose() {
    if (typeof unsubMode === 'function') {
      try {
        unsubMode();
      } catch {
        // ignore
      }
    }
    paintMat.dispose();
    glazingMat.dispose();
    lampsMat.dispose();
    wakeMat?.dispose();
    safeDisposeInstance(group);
  }

  update(0, { nightFactor: 0 });

  return {
    group,
    dims: proto.dims,
    getPrototypeParts,
    update,
    setClayMode,
    dispose,
  };
}
