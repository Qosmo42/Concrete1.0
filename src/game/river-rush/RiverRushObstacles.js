import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DECK_Y,
  hToY,
  Z_CENTER,
  START_PLAZA,
  PALETTE,
  STAGE1_PADS,
  STAGE2_CFG,
  STAGE3_CFG,
  sampleStage3RunwayH,
  STAGE4_CFG,
  STAGE5_CFG,
  sampleStage5RampH,
} from './RiverRushConfig.js';
import { ATLAS_UV } from './RiverRushMaterials.js';

/**
 * 《男生女生向前冲 × 百里柳江水上超级冲关》5 大奇观关卡动态精模 (v3)
 *
 * - Stage 1: 饱满 5 瓣立体紫荆花弹跳气垫 (5 座)
 * - Stage 2: 11m 巨型青花瓷“柳州螺蛳粉大碗”漩涡魔盘 (3 座) + 碗内旋转炸腐竹/卤蛋岛 + 4 记弹簧巨拳 & 红激光预警线
 * - Stage 3: 9.3m 跨度巨型旋转大风车 (3 座) + 3 根超宽爆辣糖果滚筒 + 2 座高压黄铜水炮
 * - Stage 4: 巨型八角超级弹簧弹射座 + 3 枚巨型辣椒漫画钟摆大沙包
 * - Stage 5: 14 段光滑曲面动态瀑布水幕 GLSL Shader + 2.4m 巨型铸铜胜利大钟 & 发光黄金靶心环
 */

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

function prepGeo(rawGeo, colorHex, matrix = null, uvRect = null, keepColor = true) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (uvRect) {
    const uvAttr = g.getAttribute('uv');
    const [u0, v0, u1, v1] = uvRect;
    const du = u1 - u0;
    const dv = v1 - v0;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, u0 + uvAttr.getX(i) * du, v0 + uvAttr.getY(i) * dv);
    }
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  if (keepColor) {
    _color.setHex(colorHex);
    const cols = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = _color.r;
      cols[i * 3 + 1] = _color.g;
      cols[i * 3 + 2] = _color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  rawGeo.dispose();
  return g;
}

function buildCompositeGeo(parts) {
  const geos = [];
  for (const p of parts) {
    _pos.set(p.x || 0, p.y || 0, p.z || 0);
    _euler.set(p.rx || 0, p.ry || 0, p.rz || 0);
    _quat.setFromEuler(_euler);
    _scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    _mat4.compose(_pos, _quat, _scale);
    geos.push(prepGeo(p.geo, p.col ?? 0xffffff, _mat4, p.uvRect || null, p.keepColor !== false));
  }
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

// ---------------------------------------------------------------------------
// 1. 宽幅液压起跑挡栏（平时开放落入甲板，仅 3-2-1 倒计时升起！）
// ---------------------------------------------------------------------------
function makeStartGateGeo() {
  return buildCompositeGeo([
    { geo: new THREE.BoxGeometry(0.28, 0.38, 12.2), col: PALETTE.hazardYellow, y: 1.15 },
    { geo: new THREE.BoxGeometry(0.32, 0.16, 11.4), col: PALETTE.hazardBlack, y: 1.15 },
    { geo: new THREE.BoxGeometry(0.18, 0.16, 11.8), col: PALETTE.coralRed, y: 0.60 },
    { geo: new THREE.CylinderGeometry(0.10, 0.12, 1.25, 10), col: PALETTE.steelGalv, y: 0.62, z: -5.4 },
    { geo: new THREE.CylinderGeometry(0.10, 0.12, 1.25, 10), col: PALETTE.steelGalv, y: 0.62, z: 0.0 },
    { geo: new THREE.CylinderGeometry(0.10, 0.12, 1.25, 10), col: PALETTE.steelGalv, y: 0.62, z: 5.4 },
  ]);
}

// ---------------------------------------------------------------------------
// 2. Stage 1 饱满立体 5 瓣紫荆花弹跳气垫 (归一化 r=1.0)
// ---------------------------------------------------------------------------
function makeBauhiniaPadGeo() {
  const parts = [
    // 深色水下锚定浮箱
    { geo: new THREE.CylinderGeometry(0.84, 0.94, 0.44, 14), col: PALETTE.pontoonDark, y: -0.34 },
    // 亮白气垫底围裙
    { geo: new THREE.CylinderGeometry(0.98, 1.05, 0.28, 16), col: PALETTE.pvcWhite, y: -0.08 },
    // 饱满充气外圈气囊
    { geo: new THREE.TorusGeometry(0.85, 0.22, 10, 18), col: 0xffffff, y: 0.04, rx: Math.PI * 0.5 },
    // 弹跳气垫面
    { geo: new THREE.CylinderGeometry(0.76, 0.76, 0.16, 16), col: 0xf8fbff, y: 0.0 },
  ];
  // 5 片饱满圆润充气紫荆花瓣（告别尖棱八面体！）
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push({
      geo: new THREE.SphereGeometry(0.32, 10, 8),
      col: 0xffffff,
      x: Math.cos(a) * 0.86,
      y: 0.06,
      z: Math.sin(a) * 0.86,
      sx: 1.32,
      sy: 0.48,
      sz: 1.12,
      ry: -a,
    });
  }
  return buildCompositeGeo(parts);
}

// ---------------------------------------------------------------------------
// 3. Stage 2 巨型青花瓷“柳州螺蛳粉大碗”外壳 (LatheGeometry，归一化 r=1.0)
// ---------------------------------------------------------------------------
function makeLuosifenBowlShellGeo() {
  const pts = [
    new THREE.Vector2(0.01, -0.45),
    new THREE.Vector2(0.66, -0.45),
    new THREE.Vector2(0.82, -0.30),
    new THREE.Vector2(0.95, -0.10),
    new THREE.Vector2(1.02, 0.06),
    new THREE.Vector2(0.98, 0.08),
    new THREE.Vector2(0.92, -0.02),
  ];
  const shell = new THREE.LatheGeometry(pts, 28);
  return buildCompositeGeo([
    { geo: shell, col: PALETTE.porcelainCream },
    // 青花瓷腰线双蓝环
    { geo: new THREE.TorusGeometry(0.98, 0.036, 8, 28), col: PALETTE.porcelainBlue, y: 0.02, rx: Math.PI * 0.5 },
    { geo: new THREE.TorusGeometry(0.86, 0.032, 8, 24), col: PALETTE.porcelainBlue, y: -0.22, rx: Math.PI * 0.5 },
  ]);
}

function makeToppingIslandGeo() {
  // 炸腐竹/卤蛋充气弹跳配料岛（归一化 r=1.0）
  return buildCompositeGeo([
    { geo: new THREE.CylinderGeometry(0.94, 1.0, 0.28, 14), col: 0xffffff, y: 0.14 },
    { geo: new THREE.TorusGeometry(0.90, 0.14, 8, 14), col: PALETTE.sunYellow, y: 0.24, rx: Math.PI * 0.5 },
  ]);
}

// ---------------------------------------------------------------------------
// 4. Stage 2 超夸张弹簧巨拳套（沿 +Z 出拳，附螺旋金属大弹簧）
// ---------------------------------------------------------------------------
function makeBigBoxingGloveGeo() {
  const parts = [
    { geo: new THREE.CylinderGeometry(0.16, 0.16, 4.4, 8), col: 0xe2e8f0, z: -2.2, rx: Math.PI * 0.5 },
    // 5 圈漫画伸缩弹簧环
    { geo: new THREE.TorusGeometry(0.32, 0.06, 6, 12), col: PALETTE.hazardYellow, z: -0.55 },
    { geo: new THREE.TorusGeometry(0.32, 0.06, 6, 12), col: PALETTE.hazardYellow, z: -1.15 },
    { geo: new THREE.TorusGeometry(0.32, 0.06, 6, 12), col: PALETTE.hazardYellow, z: -1.75 },
    { geo: new THREE.TorusGeometry(0.32, 0.06, 6, 12), col: PALETTE.hazardYellow, z: -2.35 },
    // 金色拳套护腕
    { geo: new THREE.CylinderGeometry(0.38, 0.34, 0.38, 10), col: PALETTE.bronzeGold, z: -0.14, rx: Math.PI * 0.5 },
    // 超饱满烈焰红拳套主体
    { geo: new THREE.SphereGeometry(0.62, 12, 10), col: PALETTE.coralRed, z: 0.38, sx: 1.06, sy: 0.96, sz: 1.22 },
    // 大拇指
    { geo: new THREE.SphereGeometry(0.28, 8, 6), col: 0xdc2626, x: 0.48, y: -0.10, z: 0.32, sx: 0.85, sy: 0.9, sz: 1.35 },
    // 金星冲击面
    { geo: new THREE.CylinderGeometry(0.26, 0.26, 0.08, 8), col: PALETTE.goldBright, z: 1.08, rx: Math.PI * 0.5 },
  ];
  return buildCompositeGeo(parts);
}

// ---------------------------------------------------------------------------
// 5. Stage 3 9.3m 巨型旋转海绵大风车
// ---------------------------------------------------------------------------
function makeGiantSweeperGeo() {
  const armLen = STAGE3_CFG.armLen;
  return buildCompositeGeo([
    { geo: new THREE.CylinderGeometry(0.46, 0.52, 0.44, 12), col: PALETTE.hazardYellow, y: 0.0 },
    { geo: new THREE.CylinderGeometry(0.26, 0.26, armLen * 2, 12), col: PALETTE.coralRed, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.29, 0.29, 0.56, 12), col: PALETTE.pvcWhite, x: -3.4, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.29, 0.29, 0.56, 12), col: PALETTE.pvcWhite, x: -1.8, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.29, 0.29, 0.56, 12), col: PALETTE.pvcWhite, x: 1.8, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.29, 0.29, 0.56, 12), col: PALETTE.pvcWhite, x: 3.4, rz: Math.PI * 0.5 },
    { geo: new THREE.SphereGeometry(0.38, 10, 8), col: PALETTE.hazardYellow, x: -armLen },
    { geo: new THREE.SphereGeometry(0.38, 10, 8), col: PALETTE.hazardYellow, x: armLen },
  ]);
}

function makeWaterCannonGeo() {
  return buildCompositeGeo([
    { geo: new THREE.CylinderGeometry(0.46, 0.54, 0.58, 12), col: PALETTE.bronzeGold, y: 0.0 },
    { geo: new THREE.SphereGeometry(0.44, 10, 8), col: PALETTE.bronzeGold, y: 0.36 },
    { geo: new THREE.CylinderGeometry(0.15, 0.26, 1.75, 12), col: 0xf59e0b, y: 0.40, z: 0.88, rx: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.21, 0.21, 0.22, 12), col: 0xe2e8f0, y: 0.40, z: 1.72, rx: Math.PI * 0.5 },
  ]);
}

// ---------------------------------------------------------------------------
// 6. Stage 4 巨型超级弹簧弹射座 & 巨型爆辣漫画钟摆大沙包
// ---------------------------------------------------------------------------
function makeSuperTrampolineGeo() {
  const r = STAGE4_CFG.trampoline.r;
  const parts = [
    { geo: new THREE.TorusGeometry(r, 0.34, 10, 12), col: PALETTE.royalBlue, y: 0.06, rx: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.14, 12), col: 0x1e293b, y: -0.02 },
    { geo: new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.18, 12), col: PALETTE.wulingLime, y: 0.02 },
    { geo: new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.22, 12), col: PALETTE.coralRed, y: 0.04 },
  ];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.push({
      geo: new THREE.CylinderGeometry(0.08, 0.08, r * 0.28, 6),
      col: PALETTE.goldBright,
      x: Math.cos(a) * r * 0.88,
      y: 0.0,
      z: Math.sin(a) * r * 0.88,
      ry: -a,
      rz: Math.PI * 0.5,
    });
  }
  return buildCompositeGeo(parts);
}

function makeGiantChiliBagGeo() {
  const L = STAGE4_CFG.pendulumBags[0].ropeLen;
  const r = STAGE4_CFG.pendulumBags[0].bagRadius;
  return buildCompositeGeo([
    { geo: new THREE.TorusGeometry(0.18, 0.05, 6, 10), col: PALETTE.steelGalv, y: 0 },
    { geo: new THREE.CylinderGeometry(0.065, 0.065, L - r * 0.5, 6), col: PALETTE.steelDark, y: -(L - r * 0.5) * 0.5 },
    { geo: new THREE.CylinderGeometry(r * 0.88, r * 0.98, 1.75, 12), col: PALETTE.chiliRed, y: -L },
    { geo: new THREE.SphereGeometry(r * 0.88, 10, 8), col: PALETTE.chiliRed, y: -L + 0.87 },
    { geo: new THREE.SphereGeometry(r * 0.98, 10, 8), col: PALETTE.chiliRed, y: -L - 0.87 },
    { geo: new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.36, 12), col: PALETTE.sunYellow, y: -L },
    // 顶部绿辣椒蒂装饰
    { geo: new THREE.ConeGeometry(r * 0.38, 0.55, 8), col: PALETTE.emeraldGo, y: -L + 1.55 },
  ]);
}

// ---------------------------------------------------------------------------
// 7. Stage 5 2.4m 巨型铸铜胜利大钟 (LatheGeometry，原点在钟顶挂耳)
// ---------------------------------------------------------------------------
function makeGiantBronzeBellGeo() {
  // LatheGeometry 必须自下而上（y 递增）排列外轮廓点，确保法线朝外呈现金色高光！
  const pts = [
    new THREE.Vector2(0.01, -1.86),
    new THREE.Vector2(1.10, -2.00),
    new THREE.Vector2(1.28, -2.28),
    new THREE.Vector2(1.46, -2.24),
    new THREE.Vector2(1.32, -2.05),
    new THREE.Vector2(0.98, -1.62),
    new THREE.Vector2(0.74, -1.05),
    new THREE.Vector2(0.56, -0.38),
    new THREE.Vector2(0.42, -0.06),
    new THREE.Vector2(0.01, 0.0),
  ];
  const bell = new THREE.LatheGeometry(pts, 18);
  return buildCompositeGeo([
    { geo: bell, col: PALETTE.bronzeGold, keepColor: false },
    { geo: new THREE.TorusGeometry(0.28, 0.08, 6, 10), col: PALETTE.bronzeGold, y: 0.16, keepColor: false },
    { geo: new THREE.SphereGeometry(0.28, 10, 8), col: PALETTE.goldBright, y: -2.28, keepColor: false },
  ]);
}

// ---------------------------------------------------------------------------
// 8. Stage 5 终极弧形瀑布英雄墙 14 段曲面瀑布水幕几何体
// ---------------------------------------------------------------------------
function makeHeroWaterfallGeo() {
  const rm = STAGE5_CFG.ramp;
  const segs = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = rm.minX + (rm.maxX - rm.minX) * u;
    const y = hToY(sampleStage5RampH(x)) + 0.14;
    positions.push(x, y, Z_CENTER - (rm.halfW - 0.08));
    positions.push(x, y, Z_CENTER + (rm.halfW - 0.08));
    uvs.push(0, 1.0 - u);
    uvs.push(1, 1.0 - u);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  // 坡顶垂直倾泻大水帘（连接闸口到坡顶）
  const baseIdx = positions.length / 3;
  const topY = hToY(rm.hEnd) + 3.2;
  const botY = hToY(rm.hEnd) + 0.12;
  const dropX = rm.maxX - 0.35;
  positions.push(dropX, topY, Z_CENTER - (rm.halfW - 0.08));
  positions.push(dropX, topY, Z_CENTER + (rm.halfW - 0.08));
  positions.push(dropX, botY, Z_CENTER - (rm.halfW - 0.08));
  positions.push(dropX, botY, Z_CENTER + (rm.halfW - 0.08));
  uvs.push(0, 0, 1, 0, 0, 0.35, 1, 0.35);
  indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx + 1, baseIdx + 3, baseIdx + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// 主工厂：buildObstacles(materials)
// ---------------------------------------------------------------------------
export function buildObstacles(materials, opts = {}) {
  const { mats } = materials;
  const isMobile = Boolean(opts?.isMobile);
  const root = new THREE.Group();
  root.name = 'RiverRush_ObstaclesRoot';
  root.userData.obstacle = false;

  const disposeGeos = [];
  const disposeInsts = [];
  const trackInst = (geo, mat, count, name, cfg = {}) => {
    disposeGeos.push(geo);
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = name;
    // 移动端关闭非核心小机关 castShadow 以大幅降低 ShadowMap 开销，PC 保持原样
    inst.castShadow = Boolean(cfg.castShadow) && (!isMobile || Boolean(cfg.mobileCastShadow));
    inst.receiveShadow = cfg.receiveShadow !== false;
    if (cfg.bounds) {
      inst.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(cfg.bounds[0], cfg.bounds[1], cfg.bounds[2]),
        cfg.bounds[3]
      );
      inst.frustumCulled = true;
    } else {
      inst.frustumCulled = false;
    }
    inst.userData.obstacle = false;
    if (cfg.skipAnimeOutline) inst.userData.skipAnimeOutline = true;
    root.add(inst);
    disposeInsts.push(inst);
    return inst;
  };

  // 1. 宽幅液压起跑挡栏 (1)
  const startGateInst = trackInst(makeStartGateGeo(), mats.pvcGlossMat, 1, 'RiverRush_StartGate', {
    castShadow: true,
    bounds: [START_PLAZA.startGateX, DECK_Y + 0.5, Z_CENTER, 9.0],
  });

  // 2. Stage 1 紫荆花弹跳气垫 (5)
  const padInst = trackInst(makeBauhiniaPadGeo(), mats.pvcGlossMat, STAGE1_PADS.length, 'RiverRush_Stage1Pads', {
    castShadow: true,
    bounds: [-386.6, DECK_Y + 1.0, Z_CENTER, 20.0],
  });

  // 3. Stage 2 巨型青花瓷螺蛳粉旋转碗 (3) + 红油汤面 (3) + 旋转配料岛 (4) + 弹簧巨拳 (4) + 红激光预警线 (4)
  const bowlShellInst = trackInst(makeLuosifenBowlShellGeo(), mats.pvcGlossMat, STAGE2_CFG.bowls.length, 'RiverRush_Stage2BowlShells', {
    castShadow: true,
    mobileCastShadow: true,
    bounds: [-335.5, DECK_Y + 2.0, Z_CENTER, 28.0],
  });
  const bowlTopGeo = new THREE.CircleGeometry(0.95, 28);
  bowlTopGeo.rotateX(-Math.PI * 0.5);
  const bowlTopInst = trackInst(bowlTopGeo, mats.luosifenBowlMat, STAGE2_CFG.bowls.length, 'RiverRush_Stage2BowlBroth', {
    bounds: [-335.5, DECK_Y + 2.0, Z_CENTER, 28.0],
  });
  const toppingInst = trackInst(makeToppingIslandGeo(), mats.pvcGlossMat, STAGE2_CFG.toppings.length, 'RiverRush_Stage2Toppings', {
    castShadow: true,
    bounds: [-335.5, DECK_Y + 2.2, Z_CENTER, 28.0],
  });
  const gloveInst = trackInst(makeBigBoxingGloveGeo(), mats.pvcGlossMat, STAGE2_CFG.gloves.length, 'RiverRush_Stage2BoxingGloves', {
    castShadow: true,
    bounds: [-335.5, DECK_Y + 2.6, Z_CENTER, 24.0],
  });
  const laserGeo = new THREE.BoxGeometry(0.14, 0.14, 1.0);
  const laserInst = trackInst(laserGeo, mats.laserWarnMat, STAGE2_CFG.gloves.length, 'RiverRush_Stage2LaserSight', {
    receiveShadow: false,
    skipAnimeOutline: true,
    bounds: [-335.5, DECK_Y + 2.6, Z_CENTER, 24.0],
  });

  // 4. Stage 3 巨型旋转海绵大风车 (3) + 高锤「低头滑铲 C」横幅 (1) + 绿波加速带 (3) + 爆辣糖果滚筒 (3) + 高压水炮 (2)
  const sweeperInst = trackInst(makeGiantSweeperGeo(), mats.pvcGlossMat, STAGE3_CFG.sweepers.length, 'RiverRush_Stage3Sweepers', {
    castShadow: true,
    bounds: [-294.0, DECK_Y + 3.0, Z_CENTER, 22.0],
  });
  const slideBannerGeo = buildCompositeGeo([
    { geo: new THREE.PlaneGeometry(3.8, 0.78), col: 0xffffff, y: -0.46, z: 0.30, uvRect: ATLAS_UV.slideHint, keepColor: false },
    { geo: new THREE.PlaneGeometry(3.8, 0.78), col: 0xffffff, y: -0.46, z: -0.30, ry: Math.PI, uvRect: ATLAS_UV.slideHint, keepColor: false },
  ]);
  const slideBannerInst = trackInst(slideBannerGeo, mats.sponsorMat, 1, 'RiverRush_Stage3SlideBanner', {
    receiveShadow: false,
    skipAnimeOutline: true,
    bounds: [-294.0, DECK_Y + 3.5, Z_CENTER, 12.0],
  });

  const boostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  boostMat.userData.skipAnimeOutline = true;
  const boostGeo = new THREE.BoxGeometry(1, 0.08, 1);
  const boostStripInst = trackInst(boostGeo, boostMat, STAGE3_CFG.boostStrips.length, 'RiverRush_Stage3BoostStrips', {
    receiveShadow: false,
    skipAnimeOutline: true,
    bounds: [-294.0, DECK_Y + 2.5, Z_CENTER, 20.0],
  });

  const rollerGeo = new THREE.CylinderGeometry(STAGE3_CFG.rollers[0].r, STAGE3_CFG.rollers[0].r, STAGE3_CFG.rollers[0].halfLenZ * 2, 22);
  rollerGeo.rotateX(Math.PI * 0.5);
  const rollerInst = trackInst(rollerGeo, mats.candyRollerMat, STAGE3_CFG.rollers.length, 'RiverRush_Stage3CandyRollers', {
    castShadow: true,
    bounds: [-276.0, DECK_Y + 2.0, Z_CENTER, 18.0],
  });
  const cannonInst = trackInst(makeWaterCannonGeo(), mats.bronzeBellMat, STAGE3_CFG.cannons.length, 'RiverRush_Stage3WaterCannons', {
    castShadow: true,
    bounds: [-276.0, DECK_Y + 3.0, Z_CENTER, 18.0],
  });

  // 5. Stage 4 超级弹射蹦床 (1) + 巨型辣椒钟摆沙包 (3)
  const trampolineInst = trackInst(makeSuperTrampolineGeo(), mats.pvcGlossMat, 1, 'RiverRush_Stage4Trampoline', {
    castShadow: true,
    bounds: [STAGE4_CFG.trampoline.x, DECK_Y + STAGE4_CFG.trampoline.h, Z_CENTER, STAGE4_CFG.trampoline.r + 3.0],
  });
  const bagInst = trackInst(makeGiantChiliBagGeo(), mats.pvcGlossMat, STAGE4_CFG.pendulumBags.length, 'RiverRush_Stage4ChiliBags', {
    castShadow: true,
    bounds: [-242.0, DECK_Y + 11.0, Z_CENTER, 22.0],
  });

  // 6. Stage 5 终极瀑布曲面水幕 + 2.4m 巨型铸铜胜利大钟 (1)
  const waterfallGeo = makeHeroWaterfallGeo();
  disposeGeos.push(waterfallGeo);
  const waterfallMesh = new THREE.Mesh(waterfallGeo, mats.hydroWaterfallMat);
  waterfallMesh.name = 'RiverRush_Stage5HeroWaterfall';
  waterfallMesh.castShadow = false;
  waterfallMesh.receiveShadow = false;
  waterfallMesh.userData.obstacle = false;
  waterfallMesh.userData.skipAnimeOutline = true;
  root.add(waterfallMesh);

  const bellInst = trackInst(makeGiantBronzeBellGeo(), mats.bronzeBellMat, 1, 'RiverRush_FinishBell', {
    castShadow: true,
    mobileCastShadow: true,
    bounds: [STAGE5_CFG.bell.x, hToY(STAGE5_CFG.bell.h) + 0.5, STAGE5_CFG.bell.z, 6.0],
  });

  // 7. 共享自发光读图引导环（1 Draw Call 涵盖全部 14 处发光核/预警圈/靶心）：
  //    0..4:  Stage 1 紫荆弹跳垫高弹发光核 (5)
  //    5..8:  Stage 2 拳击墙 4 盏爆闪预警灯环 (4)
  //    9..10: Stage 3 滚筒区 2 个水炮水雾落点预警圈 (2)
  //    11..12: Stage 5 英雄坡顶红/绿冲水信号双灯 (2)
  //    13:    终点巨型铜钟黄金靶心光环 (1)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
  ringMat.userData.skipAnimeOutline = true;
  const ringGeo = new THREE.RingGeometry(0.66, 0.94, 18);
  ringGeo.rotateX(-Math.PI * 0.5);
  const indicatorRingInst = trackInst(ringGeo, ringMat, 14, 'RiverRush_IndicatorRings', {
    receiveShadow: false,
    skipAnimeOutline: true,
    bounds: [-294.0, DECK_Y + 6.0, Z_CENTER, 125.0],
  });

  // 初始化配料岛色
  for (let i = 0; i < STAGE2_CFG.toppings.length; i++) {
    const tp = STAGE2_CFG.toppings[i];
    _color.setHex(tp.kind === 'fuzhu' ? 0xfbbf24 : 0xfef3c7);
    toppingInst.setColorAt(i, _color);
  }
  if (toppingInst.instanceColor) toppingInst.instanceColor.needsUpdate = true;

  const setInst = (inst, idx, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    _pos.set(x, y, z);
    _euler.set(rx, ry, rz);
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    inst.setMatrixAt(idx, _mat4);
  };

  // 静态/低频变脏缓冲缓存，避免静止起跑门/未触发蹦床/静止大钟/固定绿波带每帧无谓重传 GPU 矩阵
  let lastGateDropT = NaN;
  let lastTrPulse = NaN;
  let lastBellSwing = NaN;
  let lastBoostMask = -1;
  let boostMatricesInit = false;

  function updateVisuals(state = {}, dt = 0.016, t = 0) {
    if (state.isFarSleep) return;

    // 1. 液压起跑挡栏（gateDropT: 0=升起阻挡, 1=完全收进甲板开放自由游乐！仅值变化时上传）
    const gateDropT = Number.isFinite(state.gateDropT) ? state.gateDropT : 1;
    if (Math.abs(gateDropT - lastGateDropT) > 1e-4 || !Number.isFinite(lastGateDropT)) {
      lastGateDropT = gateDropT;
      setInst(startGateInst, 0, START_PLAZA.startGateX, DECK_Y - gateDropT * 1.45, Z_CENTER);
      startGateInst.instanceMatrix.needsUpdate = true;
    }

    let ringIdx = 0;

    // 2. Stage 1 紫荆花弹跳气垫 + 发光弹跳核 (rings 0..4)
    for (let i = 0; i < STAGE1_PADS.length; i++) {
      const p = STAGE1_PADS[i];
      const sink = Number(state.stage1Sinks?.[i]) || 0;
      const pulse = Math.max(0, Math.min(1, Number(state.stage1BouncePulse?.[i]) || 0));
      const bob = Math.sin(t * 2.2 + i * 1.3) * 0.05;
      const sy = 1.0 - pulse * 0.24;
      const sxz = p.r * (1.0 + pulse * 0.09);
      const py = hToY(p.h) - sink + bob;
      setInst(padInst, i, p.x, py, Z_CENTER + p.dz, 0, i * 0.72 + t * 0.15, 0, sxz, sy, sxz);

      const sinkWarn = sink > 0.16 ? (Math.sin(t * 20) > 0 ? 1 : 0) : 0;
      _color.setHex(sinkWarn ? 0xff2244 : p.color);
      padInst.setColorAt(i, _color);

      const glowScale = p.r * 0.48 * (0.94 + 0.12 * Math.sin(t * 5.2 + i));
      setInst(indicatorRingInst, ringIdx, p.x, py + 0.13, Z_CENTER + p.dz, 0, 0, 0, glowScale, 1, glowScale);
      _color.setHex(PALETTE.wulingLime);
      indicatorRingInst.setColorAt(ringIdx, _color);
      ringIdx++;
    }
    padInst.instanceMatrix.needsUpdate = true;
    if (padInst.instanceColor) padInst.instanceColor.needsUpdate = true;

    // 3. Stage 2 巨型螺蛳粉大碗 + 旋转配料岛 + 弹簧巨拳 + 红激光瞄准预警
    for (let i = 0; i < STAGE2_CFG.bowls.length; i++) {
      const b = STAGE2_CFG.bowls[i];
      const ang = Number.isFinite(state.stage2BowlAngles?.[i]) ? state.stage2BowlAngles[i] : t * b.omega;
      const by = hToY(b.h);
      setInst(bowlShellInst, i, b.x, by, Z_CENTER, 0, ang, 0, b.r, 2.2, b.r);
      setInst(bowlTopInst, i, b.x, by + 0.03, Z_CENTER, 0, ang, 0, b.r, 1.0, b.r);
    }
    bowlShellInst.instanceMatrix.needsUpdate = true;
    bowlTopInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < STAGE2_CFG.toppings.length; i++) {
      const tp = STAGE2_CFG.toppings[i];
      const b = STAGE2_CFG.bowls[tp.bowlIdx];
      const ang = Number.isFinite(state.stage2BowlAngles?.[tp.bowlIdx]) ? state.stage2BowlAngles[tp.bowlIdx] : t * b.omega;
      // 匹配 Three.js rotation.y = +ang：(x, z) 旋转为 (x cos + z sin, -x sin + z cos)
      const a = tp.localAng - ang;
      const tx = b.x + Math.cos(a) * tp.localR;
      const tz = Z_CENTER + Math.sin(a) * tp.localR;
      setInst(toppingInst, i, tx, hToY(b.h), tz, 0, ang, 0, tp.r, 1.0, tp.r);
    }
    toppingInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < STAGE2_CFG.gloves.length; i++) {
      const gCfg = STAGE2_CFG.gloves[i];
      const wallZ = Z_CENTER + gCfg.side * 6.35;
      const punchDir = -gCfg.side; // side=-1(北墙) 向 +Z 打；side=+1(南墙) 向 -Z 打
      const gs = state.stage2Gloves?.[i];
      let ext = 0;
      let warn = 0;
      if (gs && Number.isFinite(gs.extend)) {
        ext = gs.extend;
        warn = Number(gs.warn) || 0;
      } else {
        const cyc = (t + gCfg.phase) % STAGE2_CFG.gloveCycleSec;
        if (cyc < STAGE2_CFG.gloveWarnSec) warn = 1;
        else if (cyc < STAGE2_CFG.gloveWarnSec + STAGE2_CFG.glovePunchSec) {
          ext = Math.sin(((cyc - STAGE2_CFG.gloveWarnSec) / STAGE2_CFG.glovePunchSec) * Math.PI);
        }
      }
      const jitter = warn > 0 && ext < 0.08 ? Math.sin(t * 58 + i) * 0.09 : 0;
      const gz = wallZ + punchDir * (STAGE2_CFG.gloveRetractOffset + ext * STAGE2_CFG.gloveExtendDist + jitter);
      setInst(gloveInst, i, gCfg.x, hToY(STAGE2_CFG.gloveH), gz, 0, punchDir > 0 ? 0 : Math.PI, 0);

      // 红激光预警线（出拳前 0.72s 闪亮贯穿赛道！）
      if (warn > 0 && ext < 0.15) {
        const beamLen = STAGE2_CFG.gloveExtendDist + 0.8;
        const beamZ = wallZ + punchDir * (STAGE2_CFG.gloveRetractOffset + beamLen * 0.5);
        const blink = Math.sin(t * 36) > -0.35 ? 1.0 : 0.35;
        setInst(laserInst, i, gCfg.x, hToY(STAGE2_CFG.gloveH), beamZ, 0, 0, 0, blink, blink, beamLen);
      } else {
        setInst(laserInst, i, gCfg.x, hToY(STAGE2_CFG.gloveH), wallZ, 0, 0, 0, 0.001, 0.001, 0.001);
      }

      // 墙顶预警灯环 (rings 5..8)
      const lightCol = ext > 0.15 ? 0xff2244 : warn > 0 ? (Math.sin(t * 30) > 0 ? 0xfacc15 : 0xff4757) : 0x10b981;
      setInst(indicatorRingInst, ringIdx, gCfg.x, hToY(4.3), wallZ + punchDir * 0.45, Math.PI * 0.5, 0, 0, 0.44, 0.44, 0.44);
      _color.setHex(lightCol);
      indicatorRingInst.setColorAt(ringIdx, _color);
      ringIdx++;
    }
    gloveInst.instanceMatrix.needsUpdate = true;
    laserInst.instanceMatrix.needsUpdate = true;

    // 4. Stage 3 巨型大风车 + 滑铲横幅 + 五菱绿波加速带 + 爆辣滚筒 + 双高压水炮
    const rw = STAGE3_CFG.runway;
    const s3Slope = Math.atan2(rw.hEnd - rw.hStart, rw.maxX - rw.minX);
    for (let i = 0; i < STAGE3_CFG.sweepers.length; i++) {
      const sw = STAGE3_CFG.sweepers[i];
      const ang = Number.isFinite(state.stage3SweeperAngles?.[i]) ? state.stage3SweeperAngles[i] : t * sw.omega * sw.dir + sw.phase;
      const y = hToY(sampleStage3RunwayH(sw.x)) + sw.barLocalY;
      setInst(sweeperInst, i, sw.x, y, Z_CENTER, 0, ang, 0);
      if (sw.kind === 'high') {
        setInst(slideBannerInst, 0, sw.x, y, Z_CENTER, 0, ang, 0);
      }
    }
    sweeperInst.instanceMatrix.needsUpdate = true;
    slideBannerInst.instanceMatrix.needsUpdate = true;

    let boostMask = 0;
    for (let i = 0; i < STAGE3_CFG.boostStrips.length; i++) {
      const bs = STAGE3_CFG.boostStrips[i];
      const active = Array.isArray(state.stage3BoostActive)
        ? Boolean(state.stage3BoostActive[i])
        : ((t + bs.phaseOffset) % STAGE3_CFG.boostCycleSec) < STAGE3_CFG.boostActiveSec;
      if (active) boostMask |= 1 << i;
      if (!boostMatricesInit) {
        const cx = (bs.minX + bs.maxX) * 0.5;
        const len = bs.maxX - bs.minX;
        const y = hToY(sampleStage3RunwayH(cx)) + 0.055;
        setInst(boostStripInst, i, cx, y, Z_CENTER + bs.dz, 0, 0, s3Slope, len, 1.0, bs.halfW * 2);
      }
      if (boostMask !== lastBoostMask) {
        _color.setHex(active ? PALETTE.wulingLime : 0x263244);
        boostStripInst.setColorAt(i, _color);
      }
    }
    if (!boostMatricesInit) {
      boostMatricesInit = true;
      boostStripInst.instanceMatrix.needsUpdate = true;
    }
    if (boostMask !== lastBoostMask) {
      lastBoostMask = boostMask;
      // 回填全部条带颜色以确保掩码位变更后每条一致
      for (let i = 0; i < STAGE3_CFG.boostStrips.length; i++) {
        _color.setHex((boostMask & (1 << i)) ? PALETTE.wulingLime : 0x263244);
        boostStripInst.setColorAt(i, _color);
      }
      if (boostStripInst.instanceColor) boostStripInst.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < STAGE3_CFG.rollers.length; i++) {
      const rl = STAGE3_CFG.rollers[i];
      const cy = hToY(rl.hTop) - rl.r;
      const ang = Number.isFinite(state.stage3RollerAngles?.[i]) ? state.stage3RollerAngles[i] : (t * rl.speed * rl.dir) / rl.r;
      setInst(rollerInst, i, rl.x, cy, Z_CENTER, 0, 0, -ang);
    }
    rollerInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < STAGE3_CFG.cannons.length; i++) {
      const cn = STAGE3_CFG.cannons[i];
      const cs = state.stage3Cannons?.[i];
      const fireDirZ = -cn.side; // 北塔(-1)朝 +Z 射，南塔(+1)朝 -Z 射
      const baseYaw = fireDirZ > 0 ? 0 : Math.PI;
      const warn = Boolean(cs?.warn);
      const firing = Boolean(cs?.firing);
      const sweepYaw = baseYaw + Math.sin(t * 2.2 + i) * 0.14;
      setInst(cannonInst, i, cn.x, hToY(cn.nozzleH) - 0.36, cn.z, 0, sweepYaw, 0);

      // 滚筒中央水炮落点预警圈 (rings 9..10)
      const showRing = warn || firing;
      const rScale = showRing ? (firing ? 1.85 : 1.0 + 0.45 * Math.sin(t * 24)) : 0.001;
      setInst(indicatorRingInst, ringIdx, cn.x, hToY(2.45), Z_CENTER, 0, 0, 0, rScale, 1, rScale);
      _color.setHex(firing ? 0x38bdf8 : 0xe0f2fe);
      indicatorRingInst.setColorAt(ringIdx, _color);
      ringIdx++;
    }
    cannonInst.instanceMatrix.needsUpdate = true;

    // 5. Stage 4 超级弹簧弹射座（仅脉冲变化时上传） & 巨型辣椒钟摆沙包
    const tr = STAGE4_CFG.trampoline;
    const trPulse = Math.max(0, Math.min(1, Number(state.stage4TrampolinePulse) || 0));
    if (Math.abs(trPulse - lastTrPulse) > 1e-4 || !Number.isFinite(lastTrPulse)) {
      lastTrPulse = trPulse;
      setInst(trampolineInst, 0, tr.x, hToY(tr.h) - trPulse * 0.34, Z_CENTER, 0, 0, 0, 1.0 + trPulse * 0.08, 1.0 - trPulse * 0.32, 1.0 + trPulse * 0.08);
      trampolineInst.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < STAGE4_CFG.pendulumBags.length; i++) {
      const bg = STAGE4_CFG.pendulumBags[i];
      const ang = Number.isFinite(state.stage4BagAngles?.[i]) ? state.stage4BagAngles[i] : Math.sin(t * bg.freq + bg.phase) * 0.85;
      setInst(bagInst, i, bg.x, hToY(bg.pivotH), Z_CENTER, ang, 0, 0);
    }
    bagInst.instanceMatrix.needsUpdate = true;

    // 6. Stage 5 终极瀑布水幕 Shader + 红/绿信号双灯 (rings 11..12) + 2.4m 铸铜大钟 & 靶心环 (ring 13)
    const rm5 = STAGE5_CFG.ramp;
    const defaultFlood = (t % rm5.floodPeriodSec) < rm5.floodDurationSec;
    const floodActive = typeof state.stage5FloodActive === 'boolean' ? state.stage5FloodActive : defaultFlood;
    const floodAlpha = Number.isFinite(state.stage5FloodAlpha) ? state.stage5FloodAlpha : (floodActive ? 0.92 : 0.28);
    mats.hydroWaterfallMat.uniforms.uAlpha.value = Math.max(0.24, Math.min(0.96, floodAlpha));
    mats.hydroWaterfallMat.uniforms.uSurge.value = floodActive ? 1.0 : 0.15;

    for (const side of [-1, 1]) {
      setInst(indicatorRingInst, ringIdx, rm5.maxX - 0.72, hToY(rm5.hEnd) + 3.45, Z_CENTER + side * 2.5, Math.PI * 0.5, 0, Math.PI * 0.5, 0.72, 0.72, 0.72);
      _color.setHex(floodActive ? 0xff2244 : 0x22f59e);
      indicatorRingInst.setColorAt(ringIdx, _color);
      ringIdx++;
    }

    const bellCfg = STAGE5_CFG.bell;
    const swingAng = Number.isFinite(state.bellSwing?.angle) ? state.bellSwing.angle : Math.sin(t * 1.4) * 0.04;
    const bellGlow = Number(state.bellSwing?.glow) || 0;
    const bellPivotY = hToY(bellCfg.h) + 1.65;
    if (Math.abs(swingAng - lastBellSwing) > 1e-4 || !Number.isFinite(lastBellSwing)) {
      lastBellSwing = swingAng;
      setInst(bellInst, 0, bellCfg.x, bellPivotY, bellCfg.z, 0, 0, swingAng);
      bellInst.instanceMatrix.needsUpdate = true;
    }

    const glowScale = 2.0 + 0.18 * Math.sin(t * 5.0) + bellGlow * 0.9;
    setInst(indicatorRingInst, ringIdx, bellCfg.x, hToY(bellCfg.h) + 0.15, bellCfg.z, Math.PI * 0.5, 0, Math.PI * 0.5, glowScale, glowScale, glowScale);
    _color.setHex(PALETTE.goldBright);
    indicatorRingInst.setColorAt(ringIdx, _color);

    indicatorRingInst.instanceMatrix.needsUpdate = true;
    if (indicatorRingInst.instanceColor) indicatorRingInst.instanceColor.needsUpdate = true;
  }

  updateVisuals({}, 0, 0);

  function dispose() {
    for (const inst of disposeInsts) inst?.dispose?.();
    for (const g of disposeGeos) g?.dispose?.();
    ringMat.dispose();
    boostMat.dispose();
  }

  return {
    root,
    updateVisuals,
    dispose,
  };
}
