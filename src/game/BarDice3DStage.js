import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

/**
 * 萝卜洲 · 巴厘落日俱乐部 3D 摇骰盅吹牛拼酒实景桌台（BarDice3DStage.js）
 *
 * 专供 Garage 级 `LiveStudioViewport` 实时 3D 渲染（复用唯一主 WebGLRenderer，0 第二 WebGLRenderer）：
 * - 100% 遵循 art-style-contract.md：全部采用 MeshToonMaterial(getAnimeToonGradient('crisp3')) 与
 *   MeshBasicMaterial（火焰/高光/揭示金环），0 MeshStandardMaterial，0 动态光源，0 系统 Emoji。
 * - 100% 遵循 collision-contract.md：全部网格显式标记 obstacle = false 并附带 passthrough 注释。
 * - 建模细节对标百倍精品工艺：
 *   1) 巴厘柚木×祖母绿绒面×香槟黄铜八角 VIP 拼酒桌 + 中心铜莲暖光灯 + 实时柳币锅底筹码堆
 *   2) 4 席缝线鞍革×黄铜星徽 3D 骰盅（LatheGeometry 立体廓形 + 绒布内衬 + 缝线与星徽浮雕）
 *   3) 每席 5 颗象牙白倒角 3D 骰子（六面真实立体凹点，中式经典红 1 / 红 4 点，标准对面和为 7 精确朝向）
 *   4) 每席旁置实时燃烧蓝金赛璐璐火焰的 3D B-52 惩罚火焰杯（三层分层酒体 + 双层跳动火焰舌 + 火星）
 *   5) 60fps 阻尼弹簧动效：暴力摇盅砸桌、丝滑掀盅偷看、全场同步慢动作开盅高亮匹配骰 + 败者蓝焰暴涨！
 */

// 标准六面骰朝向映射（模型本地：+Y=1, -Y=6, +Z=2, -Z=5, +X=3, -X=4；旋转后使对应点数严格朝向 +Y！）
const DIE_VALUE_ROTATIONS = Object.freeze({
  1: Object.freeze([0, 0, 0]),
  2: Object.freeze([-Math.PI * 0.5, 0, 0]),
  3: Object.freeze([0, 0, Math.PI * 0.5]),
  4: Object.freeze([0, 0, -Math.PI * 0.5]),
  5: Object.freeze([Math.PI * 0.5, 0, 0]),
  6: Object.freeze([Math.PI, 0, 0]),
});

// 每席 5 颗骰子在盅内的自然散落局部坐标 (x, z, yaw)
const DICE_CLUSTER_LAYOUT = Object.freeze([
  Object.freeze([-0.064, -0.044, 0.24]),
  Object.freeze([0.062, -0.048, -0.31]),
  Object.freeze([-0.058, 0.048, -0.18]),
  Object.freeze([0.056, 0.052, 0.36]),
  Object.freeze([0.002, 0.002, -0.11]),
]);

// 4 席围坐八角桌的方位（Seat 0 紧临镜头前缘 +Z，方便玩家低头偷看！）
const SEAT_ANGLES = Object.freeze([
  0,                  // Seat 0: 自己（前 +Z）
  -Math.PI * 0.5,     // Seat 1: 左侧 (-X)
  Math.PI,            // Seat 2: 对面 (-Z)
  Math.PI * 0.5,      // Seat 3: 右侧 (+X)
]);

const SEAT_RADIUS = 0.61;
const DIE_SIZE = 0.050;

function tagStageMesh(mesh, { allowOutline = false } = {}) {
  mesh.userData.obstacle = false; // collision-allow-passthrough: UI 3D dice studio stage prop
  mesh.userData.skipPlanarReflection = true;
  if (!allowOutline) {
    mesh.userData.skipAnimeOutline = true;
  }
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function makeToon(color, extra = null) {
  const opts = {
    color,
    gradientMap: getAnimeToonGradient('crisp3'),
  };
  if (extra) Object.assign(opts, extra);
  return new THREE.MeshToonMaterial(opts);
}

/**
 * 预合并单颗骰子的全部 3D 立体凹点几何（红 1 / 红 4 合批为 1 个几何，炭黑 2/3/5/6 合批为 1 个几何），
 * 20 颗骰子直降 400+ Draw Calls，手机端也能满帧 60FPS 细赏每颗 3D 立体点数！
 */
function buildMergedDiePipGeometries() {
  const half = DIE_SIZE * 0.5 + 0.0007;
  const o = DIE_SIZE * 0.255;
  const redGeos = [];
  const inkGeos = [];

  const pushPips = (targetArr, faceNormal, coords, radius, height) => {
    for (let i = 0; i < coords.length; i++) {
      const [u, v] = coords[i];
      const g = new THREE.CylinderGeometry(radius, radius, height, 12);
      if (faceNormal === '+y') {
        g.translate(u, half, v);
      } else if (faceNormal === '-y') {
        g.rotateX(Math.PI);
        g.translate(u, -half, v);
      } else if (faceNormal === '+z') {
        g.rotateX(Math.PI * 0.5);
        g.translate(u, v, half);
      } else if (faceNormal === '-z') {
        g.rotateX(-Math.PI * 0.5);
        g.translate(u, v, -half);
      } else if (faceNormal === '+x') {
        g.rotateZ(-Math.PI * 0.5);
        g.translate(half, v, u);
      } else if (faceNormal === '-x') {
        g.rotateZ(Math.PI * 0.5);
        g.translate(-half, v, u);
      }
      targetArr.push(g);
    }
  };

  // +Y = 1（大号朱红点）& -X = 4（经典中式朱红四点）
  pushPips(redGeos, '+y', [[0, 0]], 0.0088, 0.0024);
  pushPips(redGeos, '-x', [[-o, -o], [o, -o], [-o, o], [o, o]], 0.0054, 0.0022);

  // -Y = 6, +Z = 2, -Z = 5, +X = 3（炭黑点）
  pushPips(inkGeos, '-y', [[-o, -o], [o, -o], [-o, 0], [o, 0], [-o, o], [o, o]], 0.0054, 0.0022);
  pushPips(inkGeos, '+z', [[-o, -o], [o, o]], 0.0054, 0.0022);
  pushPips(inkGeos, '-z', [[-o, -o], [o, -o], [0, 0], [-o, o], [o, o]], 0.0054, 0.0022);
  pushPips(inkGeos, '+x', [[-o, -o], [0, 0], [o, o]], 0.0054, 0.0022);

  const mergedRed = mergeGeometries(redGeos, false);
  const mergedInk = mergeGeometries(inkGeos, false);
  for (let i = 0; i < redGeos.length; i++) redGeos[i].dispose();
  for (let i = 0; i < inkGeos.length; i++) inkGeos[i].dispose();
  return { mergedRed, mergedInk };
}

/**
 * 构建单颗高精 3D 象牙白赌场圆角骰子（六面真实 3D 立体点数：中式红 1 / 红 4，炭黑 2/3/5/6）
 */
function buildIvoryDie3D(shared) {
  const root = new THREE.Group();
  root.name = 'IvoryDie3D';

  const yawPivot = new THREE.Group();
  root.add(yawPivot);

  const spinGroup = new THREE.Group();
  spinGroup.position.y = DIE_SIZE * 0.5;
  yawPivot.add(spinGroup);

  // 主体象牙白方体 + 柔和倒角轮廓
  const body = new THREE.Mesh(shared.dieCoreGeo, shared.matIvory);
  tagStageMesh(body, { allowOutline: true });
  spinGroup.add(body);

  const bevel = new THREE.Mesh(shared.dieBevelGeo, shared.matIvoryEdge);
  tagStageMesh(bevel);
  spinGroup.add(bevel);

  const half = DIE_SIZE * 0.5 + 0.0007;

  // 合批朱红 1 & 4 点 + 金丝一点外圈 + 合批炭黑 2/3/5/6 点
  const redMesh = new THREE.Mesh(shared.diePipsRedGeo, shared.matPipRed);
  tagStageMesh(redMesh);
  spinGroup.add(redMesh);

  const inkMesh = new THREE.Mesh(shared.diePipsInkGeo, shared.matPipInk);
  tagStageMesh(inkMesh);
  spinGroup.add(inkMesh);

  const oneRing = new THREE.Mesh(shared.pipOneRingGeo, shared.matBrass);
  oneRing.position.set(0, half + 0.0003, 0);
  tagStageMesh(oneRing);
  spinGroup.add(oneRing);

  // 揭示命中金色脉冲光环（平时隐藏，开盅命中叫点时弹出！）
  const matchRing = new THREE.Mesh(shared.dieMatchRingGeo, shared.matMatchRing);
  matchRing.position.y = 0.004;
  matchRing.visible = false;
  tagStageMesh(matchRing);
  root.add(matchRing);

  let currentValue = 1;
  let highlighted = false;

  const setValue = (val) => {
    const v = Math.max(1, Math.min(6, Math.round(Number(val) || 1)));
    currentValue = v;
    const rot = DIE_VALUE_ROTATIONS[v] || DIE_VALUE_ROTATIONS[1];
    spinGroup.rotation.set(rot[0], rot[1], rot[2]);
  };

  const setHighlighted = (on) => {
    highlighted = Boolean(on);
    matchRing.visible = highlighted;
  };

  setValue(1);

  return {
    group: root,
    yawPivot,
    spinGroup,
    matchRing,
    setValue,
    setHighlighted,
    getValue: () => currentValue,
    isHighlighted: () => highlighted,
  };
}

/**
 * 构建 1 只精雕 3D 缝线鞍革×香槟金星徽骰盅（LatheGeometry 立体杯壁 + 祖母绿绒布内衬）
 */
function buildDiceCup3D(shared, seatAccentHex) {
  const cupGroup = new THREE.Group();
  cupGroup.name = 'StitchedLeatherDiceCup';

  // 外层鞍革骰盅主体（倒扣，底口贴桌 y = 0，顶盖 y = 0.205m）
  const outerMesh = new THREE.Mesh(shared.cupOuterGeo, shared.matLeather);
  tagStageMesh(outerMesh, { allowOutline: true });
  cupGroup.add(outerMesh);

  // 内部祖母绿绒布消音内衬（掀盅偷看与开盅时清晰可见！）
  const innerMesh = new THREE.Mesh(shared.cupInnerGeo, shared.matFeltDark);
  tagStageMesh(innerMesh);
  cupGroup.add(innerMesh);

  // 底部与顶部双道拉丝香槟金压边环
  const botRing = new THREE.Mesh(shared.cupBotRingGeo, shared.matBrass);
  botRing.position.y = 0.012;
  tagStageMesh(botRing);
  cupGroup.add(botRing);

  const midRing = new THREE.Mesh(shared.cupMidRingGeo, shared.matBrass);
  midRing.position.y = 0.148;
  tagStageMesh(midRing);
  cupGroup.add(midRing);

  const topDisc = new THREE.Mesh(shared.cupTopCapGeo, shared.matBrass);
  topDisc.position.y = 0.206;
  tagStageMesh(topDisc);
  cupGroup.add(topDisc);

  // 席位专属色丝绸颈带（区分 4 位玩家/NPC）
  const bandMat = makeToon(seatAccentHex);
  shared.extraMats.push(bandMat);
  const bandMesh = new THREE.Mesh(shared.cupAccentBandGeo, bandMat);
  bandMesh.position.y = 0.168;
  tagStageMesh(bandMesh);
  cupGroup.add(bandMesh);

  // 两侧垂直手工米金缝线针脚
  for (const side of [-1, 1]) {
    for (let s = 0; s < 5; s++) {
      const f = s / 4;
      const sy = 0.032 + f * 0.105;
      const sr = THREE.MathUtils.lerp(0.136, 0.114, f);
      const stitch = new THREE.Mesh(shared.stitchGeo, shared.matStitch);
      stitch.position.set(side * sr, sy, 0);
      stitch.rotation.z = side * 0.20;
      tagStageMesh(stitch);
      cupGroup.add(stitch);
    }
  }

  // 正面巴厘星芒菱形黄铜徽章（朝向 +Z 镜头 / 桌外）
  const crest = new THREE.Mesh(shared.crestGeo, shared.matBrass);
  crest.position.set(0, 0.088, 0.129);
  crest.rotation.x = -0.18;
  crest.scale.set(1.0, 1.25, 0.35);
  tagStageMesh(crest);
  cupGroup.add(crest);

  return cupGroup;
}

/**
 * 构建 1 杯实时燃烧蓝金赛璐璐火焰的 3D B-52 惩罚火焰一口闷（三层酒体 + 双层火舌 + 火星）
 */
function buildFlamingB52Shot3D(shared) {
  const shotGroup = new THREE.Group();
  shotGroup.name = 'FlamingB52PunishmentShot';

  // 小巧香槟金杯垫
  const coaster = new THREE.Mesh(shared.shotCoasterGeo, shared.matBrass);
  coaster.position.y = 0.003;
  tagStageMesh(coaster);
  shotGroup.add(coaster);

  // 晶透厚底子弹杯（LatheGeometry，透明感清晰显露三层酒液）
  const glass = new THREE.Mesh(shared.shotGlassGeo, shared.matShotGlass);
  glass.position.y = 0.006;
  tagStageMesh(glass);
  shotGroup.add(glass);

  const glassRim = new THREE.Mesh(shared.shotRimGeo, shared.matGlassRim);
  glassRim.position.y = 0.126;
  tagStageMesh(glassRim);
  shotGroup.add(glassRim);

  // B-52 经典三层酒液：底层甘露咖啡酒 / 中层百利甜奶白 / 顶层君度澄金
  const l1 = new THREE.Mesh(shared.b52Layer1Geo, shared.matB52Coffee);
  l1.position.y = 0.036;
  tagStageMesh(l1);
  shotGroup.add(l1);

  const l2 = new THREE.Mesh(shared.b52Layer2Geo, shared.matB52Cream);
  l2.position.y = 0.068;
  tagStageMesh(l2);
  shotGroup.add(l2);

  const l3 = new THREE.Mesh(shared.b52Layer3Geo, shared.matB52Orange);
  l3.position.y = 0.098;
  tagStageMesh(l3);
  shotGroup.add(l3);

  // 实时跳动蓝焰与金芯（additive MeshBasicMaterial，0 动态光源！）
  const flamePivot = new THREE.Group();
  flamePivot.position.y = 0.114;
  shotGroup.add(flamePivot);

  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38d9ff,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xfff3b0,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const emberMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  shared.extraMats.push(outerFlameMat, innerFlameMat, emberMat);

  const outerFlame = new THREE.Mesh(shared.flameOuterGeo, outerFlameMat);
  outerFlame.position.y = 0.036;
  tagStageMesh(outerFlame);
  flamePivot.add(outerFlame);

  const innerFlame = new THREE.Mesh(shared.flameInnerGeo, innerFlameMat);
  innerFlame.position.y = 0.024;
  tagStageMesh(innerFlame);
  flamePivot.add(innerFlame);

  const embers = [];
  for (let i = 0; i < 3; i++) {
    const em = new THREE.Mesh(shared.emberGeo, emberMat);
    tagStageMesh(em);
    flamePivot.add(em);
    embers.push({ mesh: em, phase: i * 2.1, radius: 0.012 + i * 0.005 });
  }

  // 败者惩罚脉冲红金底环
  const penaltyRing = new THREE.Mesh(shared.penaltyRingGeo, shared.matPenaltyRing);
  penaltyRing.position.y = 0.005;
  penaltyRing.visible = false;
  tagStageMesh(penaltyRing);
  shotGroup.add(penaltyRing);

  return {
    group: shotGroup,
    flamePivot,
    outerFlame,
    innerFlame,
    embers,
    penaltyRing,
    flareBoost: 0,
  };
}

/**
 * 构建奢华巴厘柚木×祖母绿绒面×香槟金八角 VIP 拼酒桌主体 + 中心黄铜莲花暖光灯 + 锅底筹码
 */
function buildBaliDiceTable3D(shared) {
  const table = new THREE.Group();
  table.name = 'BaliOctagonalDiceTable';

  // 外圈柚木八角斜边台框（顶面严降 12mm 至 y = -0.012，彻底杜绝与 y = 0 祖母绿绒面共面 Z-Fighting！）
  const rimOuter = new THREE.Mesh(shared.tableOuterGeo, shared.matTeak);
  rimOuter.position.y = -0.068;
  rimOuter.rotation.y = Math.PI / 8;
  tagStageMesh(rimOuter, { allowOutline: true });
  table.add(rimOuter);

  // 中圈深胡桃鞍革扶手软包缘
  const cushionRim = new THREE.Mesh(shared.tableCushionGeo, shared.matLeatherRim);
  cushionRim.position.y = 0.014;
  cushionRim.rotation.y = Math.PI / 8;
  tagStageMesh(cushionRim);
  table.add(cushionRim);

  // 祖母绿绒面主游戏台面（顶面精确 y = 0.000，底面 -0.016 严密嵌入柚木框内零漏缝）
  const feltMain = new THREE.Mesh(shared.tableFeltGeo, shared.matFelt);
  feltMain.position.y = -0.008;
  feltMain.rotation.y = Math.PI / 8;
  tagStageMesh(feltMain);
  table.add(feltMain);

  // 内圈高光蒂芙尼松石绒面装饰带（底面 -0.0005 嵌入主绒面，顶面精确 +0.0035 零 Z-Fighting）
  const feltInner = new THREE.Mesh(shared.tableFeltInnerGeo, shared.matFeltBright);
  feltInner.position.y = 0.0015;
  feltInner.rotation.y = Math.PI / 8;
  tagStageMesh(feltInner);
  table.add(feltInner);

  // 香槟金装饰同心圆环线（抬高至 5.5mm / 6.2mm，任意俯仰角绝对零 Z-Fighting）
  const goldRingOuter = new THREE.Mesh(shared.tableGoldRingOuterGeo, shared.matBrass);
  goldRingOuter.position.y = 0.0055;
  tagStageMesh(goldRingOuter);
  table.add(goldRingOuter);

  const goldRingInner = new THREE.Mesh(shared.tableGoldRingInnerGeo, shared.matBrass);
  goldRingInner.position.y = 0.0062;
  tagStageMesh(goldRingInner);
  table.add(goldRingInner);

  // 八角转角香槟黄铜嵌片铆钉
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const plate = new THREE.Mesh(shared.cornerPlateGeo, shared.matBrass);
    plate.position.set(Math.sin(a) * 1.07, 0.022, Math.cos(a) * 1.07);
    plate.rotation.y = a;
    tagStageMesh(plate);
    table.add(plate);
  }

  // 桌下支撑立柱基座（增强 360° 旋转时的实体建筑厚重感）
  const ped = new THREE.Mesh(shared.tablePedestalGeo, shared.matTravertine);
  ped.position.y = -0.22;
  tagStageMesh(ped);
  table.add(ped);

  // 桌心白大理石×黄铜镂空巴厘莲花暖光灯（0 动态光源！）
  const centerGroup = new THREE.Group();
  centerGroup.name = 'TableCenterBrassLantern';
  const baseDisc = new THREE.Mesh(shared.centerBaseGeo, shared.matTravertine);
  baseDisc.position.y = 0.012;
  tagStageMesh(baseDisc);
  centerGroup.add(baseDisc);

  const baseRing = new THREE.Mesh(shared.centerBrassRingGeo, shared.matBrass);
  baseRing.position.y = 0.025;
  tagStageMesh(baseRing);
  centerGroup.add(baseRing);

  const lampCore = new THREE.Mesh(shared.centerLampCoreGeo, shared.matWarmCore);
  lampCore.position.y = 0.072;
  tagStageMesh(lampCore);
  centerGroup.add(lampCore);

  const lampCap = new THREE.Mesh(shared.centerCapGeo, shared.matBrass);
  lampCap.position.y = 0.126;
  tagStageMesh(lampCap);
  centerGroup.add(lampCap);

  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(shared.centerRibGeo, shared.matBrass);
    rib.position.set(Math.sin(a) * 0.056, 0.074, Math.cos(a) * 0.056);
    tagStageMesh(rib);
    centerGroup.add(rib);
  }
  table.add(centerGroup);

  // 中央锅底柳币筹码堆（按 wager 动态显示 0 / 1 叠 / 3 叠金筹码）
  const potChipsGroup = new THREE.Group();
  potChipsGroup.name = 'WagerCoinChips';
  const stackPositions = [
    [-0.175, 0.05, 5],
    [0.175, -0.04, 6],
    [0.02, -0.185, 7],
  ];
  const chipStacks = [];
  for (let s = 0; s < stackPositions.length; s++) {
    const [sx, sz, count] = stackPositions[s];
    const stGrp = new THREE.Group();
    stGrp.position.set(sx, 0, sz);
    for (let c = 0; c < count; c++) {
      const chip = new THREE.Mesh(
        shared.chipGeo,
        c % 2 === 0 ? shared.matGoldChip : shared.matLimeChip
      );
      chip.position.set((c % 3 - 1) * 0.002, 0.0085 + c * 0.011, ((c + 1) % 3 - 1) * 0.002);
      tagStageMesh(chip);
      stGrp.add(chip);
    }
    stGrp.visible = false;
    potChipsGroup.add(stGrp);
    chipStacks.push(stGrp);
  }
  table.add(potChipsGroup);

  return { table, lampCore, chipStacks };
}

/**
 * 创建完整 3D 摇骰盅吹牛拼酒舞台实例
 *
 * @returns {{
 *   group: THREE.Group,
 *   setSeatCount(n:number): void,
 *   setSeatDice(seatIdx:number, diceArr:number[]): void,
 *   setAllDice(allSeatDice:number[][]): void,
 *   setActiveTurn(seatIdx:number): void,
 *   setWager(wagerCoins:number): void,
 *   setPeek(active:boolean): void,
 *   playShake(seatIdx?:number): void,
 *   playReveal(opts?:{ allSeatDice?:number[][], targetFace?:number, zhaiMode?:boolean, loserSeatIdx?:number }): void,
 *   resetRound(): void,
 *   update(dt:number, elapsed?:number): void,
 *   dispose(): void,
 * }}
 */
export function createBarDice3DStage() {
  const root = new THREE.Group();
  root.name = 'BarDice3DStageRoot';
  root.userData.obstacle = false; // collision-allow-passthrough: UI 3D dice stage root

  const ownedGeos = [];
  const ownedMats = [];
  const trackGeo = (g) => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = (m) => {
    ownedMats.push(m);
    return m;
  };

  // 共享几何与赛璐璐材质库（零 MeshStandardMaterial，零动态光源）
  const cupOuterProfile = [
    new THREE.Vector2(0.142, 0.0),
    new THREE.Vector2(0.146, 0.016),
    new THREE.Vector2(0.138, 0.036),
    new THREE.Vector2(0.124, 0.112),
    new THREE.Vector2(0.112, 0.168),
    new THREE.Vector2(0.104, 0.194),
    new THREE.Vector2(0.082, 0.205),
    new THREE.Vector2(0.002, 0.207),
  ];
  const cupInnerProfile = [
    new THREE.Vector2(0.002, 0.194),
    new THREE.Vector2(0.095, 0.192),
    new THREE.Vector2(0.114, 0.110),
    new THREE.Vector2(0.132, 0.006),
  ];
  const shotProfile = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.025, 0.0),
    new THREE.Vector2(0.028, 0.016),
    new THREE.Vector2(0.037, 0.120),
    new THREE.Vector2(0.034, 0.120),
    new THREE.Vector2(0.024, 0.020),
    new THREE.Vector2(0.001, 0.020),
  ];

  const { mergedRed: diePipsRedGeo, mergedInk: diePipsInkGeo } = buildMergedDiePipGeometries();

  const shared = {
    extraMats: ownedMats,
    // 桌台几何
    tableOuterGeo: trackGeo(new THREE.CylinderGeometry(1.18, 1.12, 0.112, 8)),
    tableCushionGeo: trackGeo(new THREE.TorusGeometry(1.06, 0.068, 10, 8)),
    tableFeltGeo: trackGeo(new THREE.CylinderGeometry(1.00, 1.00, 0.016, 8)),
    tableFeltInnerGeo: trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.004, 8)),
    tableGoldRingOuterGeo: trackGeo(new THREE.RingGeometry(0.92, 0.942, 48)),
    tableGoldRingInnerGeo: trackGeo(new THREE.RingGeometry(0.41, 0.426, 48)),
    cornerPlateGeo: trackGeo(new THREE.BoxGeometry(0.11, 0.016, 0.055)),
    tablePedestalGeo: trackGeo(new THREE.CylinderGeometry(0.48, 0.56, 0.24, 16)),
    centerBaseGeo: trackGeo(new THREE.CylinderGeometry(0.115, 0.132, 0.024, 16)),
    centerBrassRingGeo: trackGeo(new THREE.TorusGeometry(0.116, 0.008, 8, 24)),
    centerLampCoreGeo: trackGeo(new THREE.CylinderGeometry(0.044, 0.048, 0.092, 14)),
    centerCapGeo: trackGeo(new THREE.ConeGeometry(0.072, 0.032, 12)),
    centerRibGeo: trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.098, 6)),
    chipGeo: trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.010, 16)),

    // 骰盅几何
    cupOuterGeo: trackGeo(new THREE.LatheGeometry(cupOuterProfile, 24)),
    cupInnerGeo: trackGeo(new THREE.LatheGeometry(cupInnerProfile, 20)),
    cupBotRingGeo: trackGeo(new THREE.TorusGeometry(0.145, 0.0075, 8, 28)),
    cupMidRingGeo: trackGeo(new THREE.TorusGeometry(0.117, 0.0065, 8, 28)),
    cupTopCapGeo: trackGeo(new THREE.CylinderGeometry(0.052, 0.056, 0.006, 20)),
    cupAccentBandGeo: trackGeo(new THREE.CylinderGeometry(0.111, 0.114, 0.022, 24, 1, true)),
    stitchGeo: trackGeo(new THREE.BoxGeometry(0.006, 0.011, 0.005)),
    crestGeo: trackGeo(new THREE.OctahedronGeometry(0.019, 0)),

    // 骰子几何（3D 立体点数已按红/炭黑合批，20 颗骰子极速满帧！）
    dieCoreGeo: trackGeo(new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE)),
    dieBevelGeo: trackGeo(new THREE.BoxGeometry(DIE_SIZE * 0.92, DIE_SIZE * 1.03, DIE_SIZE * 0.92)),
    diePipsRedGeo: trackGeo(diePipsRedGeo),
    diePipsInkGeo: trackGeo(diePipsInkGeo),
    pipOneRingGeo: trackGeo(new THREE.TorusGeometry(0.0112, 0.0014, 6, 16)),
    dieMatchRingGeo: trackGeo(new THREE.TorusGeometry(0.037, 0.0045, 8, 20)),

    // 火焰 B-52 几何
    shotCoasterGeo: trackGeo(new THREE.CylinderGeometry(0.048, 0.052, 0.006, 18)),
    shotGlassGeo: trackGeo(new THREE.LatheGeometry(shotProfile, 18)),
    shotRimGeo: trackGeo(new THREE.TorusGeometry(0.0355, 0.0022, 6, 18)),
    b52Layer1Geo: trackGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.030, 14)),
    b52Layer2Geo: trackGeo(new THREE.CylinderGeometry(0.031, 0.028, 0.030, 14)),
    b52Layer3Geo: trackGeo(new THREE.CylinderGeometry(0.0335, 0.031, 0.028, 14)),
    flameOuterGeo: trackGeo(new THREE.ConeGeometry(0.029, 0.078, 10)),
    flameInnerGeo: trackGeo(new THREE.ConeGeometry(0.016, 0.052, 8)),
    emberGeo: trackGeo(new THREE.OctahedronGeometry(0.0055, 0)),
    penaltyRingGeo: trackGeo(new THREE.TorusGeometry(0.068, 0.006, 8, 24)),

    // 席位环几何
    seatPadGeo: trackGeo(new THREE.RingGeometry(0.156, 0.174, 32)),
    turnGlowGeo: trackGeo(new THREE.RingGeometry(0.176, 0.205, 32)),

    // 材质
    matTeak: trackMat(makeToon(0x8e5e38)),
    matLeatherRim: trackMat(makeToon(0x2c1b16)),
    matFelt: trackMat(makeToon(0x0f6a5e)),
    matFeltDark: trackMat(makeToon(0x0a4940, { side: THREE.DoubleSide })),
    matFeltBright: trackMat(makeToon(0x168677)),
    matTravertine: trackMat(makeToon(0xf3ece0)),
    matBrass: trackMat(makeToon(0xe2bc66)),
    matLeather: trackMat(makeToon(0x46231b)),
    matStitch: trackMat(makeToon(0xf6dfad)),
    matIvory: trackMat(makeToon(0xfbf6ea)),
    matIvoryEdge: trackMat(makeToon(0xf2e9d6)),
    matPipRed: trackMat(makeToon(0xd92638)),
    matPipInk: trackMat(makeToon(0x181f29)),
    matGoldChip: trackMat(makeToon(0xf5b83d)),
    matLimeChip: trackMat(makeToon(0xccf73a)),
    matShotGlass: trackMat(
      makeToon(0xeaf9ff, {
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    ),
    matGlassRim: trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })),
    matB52Coffee: trackMat(makeToon(0x2f180e)),
    matB52Cream: trackMat(makeToon(0xf2e0b8)),
    matB52Orange: trackMat(makeToon(0xf79824, { emissive: new THREE.Color(0x5a2800), emissiveIntensity: 0.45 })),
    matWarmCore: trackMat(new THREE.MeshBasicMaterial({ color: 0xffe49e })),
    matMatchRing: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xccf73a,
        transparent: true,
        opacity: 0.94,
      })
    ),
    matPenaltyRing: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff4d5a,
        transparent: true,
        opacity: 0.92,
      })
    ),
    matSeatRing: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe2bc66,
        transparent: true,
        opacity: 0.62,
      })
    ),
    matTurnGlow: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xccf73a,
        transparent: true,
        opacity: 0.92,
      })
    ),
  };

  // 水平朝向预旋正
  shared.tableCushionGeo.rotateX(Math.PI * 0.5);
  shared.tableGoldRingOuterGeo.rotateX(-Math.PI * 0.5);
  shared.tableGoldRingInnerGeo.rotateX(-Math.PI * 0.5);
  shared.centerBrassRingGeo.rotateX(Math.PI * 0.5);
  shared.cupBotRingGeo.rotateX(Math.PI * 0.5);
  shared.cupMidRingGeo.rotateX(Math.PI * 0.5);
  shared.pipOneRingGeo.rotateX(Math.PI * 0.5);
  shared.dieMatchRingGeo.rotateX(Math.PI * 0.5);
  shared.shotRimGeo.rotateX(Math.PI * 0.5);
  shared.penaltyRingGeo.rotateX(Math.PI * 0.5);
  shared.seatPadGeo.rotateX(-Math.PI * 0.5);
  shared.turnGlowGeo.rotateX(-Math.PI * 0.5);

  const { table, lampCore, chipStacks } = buildBaliDiceTable3D(shared);
  root.add(table);

  const seatAccents = [0xccf73a, 0xff6b81, 0x38d2cf, 0xf5b83d];
  const seats = [];

  for (let si = 0; si < 4; si++) {
    const angle = SEAT_ANGLES[si];
    const seatRoot = new THREE.Group();
    seatRoot.name = `DiceSeat_${si}`;
    seatRoot.position.set(Math.sin(angle) * SEAT_RADIUS, 0, Math.cos(angle) * SEAT_RADIUS);
    seatRoot.rotation.y = angle;
    root.add(seatRoot);

    // 席位金边垫环 + 当前回合荧光激活环（严隔 5.2mm / 6.8mm 防与绒面共面闪面）
    const padRing = new THREE.Mesh(shared.seatPadGeo, shared.matSeatRing);
    padRing.position.y = 0.0052;
    tagStageMesh(padRing);
    seatRoot.add(padRing);

    const turnGlow = new THREE.Mesh(shared.turnGlowGeo, shared.matTurnGlow);
    turnGlow.position.y = 0.0068;
    turnGlow.visible = si === 0;
    tagStageMesh(turnGlow);
    seatRoot.add(turnGlow);

    // 5 颗立体象牙白骰子
    const diceCluster = new THREE.Group();
    diceCluster.name = `DiceCluster_${si}`;
    seatRoot.add(diceCluster);
    const dice = [];
    for (let di = 0; di < 5; di++) {
      const [dx, dz, dyaw] = DICE_CLUSTER_LAYOUT[di];
      const die = buildIvoryDie3D(shared);
      die.group.position.set(dx, 0, dz);
      die.yawPivot.rotation.y = dyaw;
      die.setValue(((si + di) % 6) + 1);
      diceCluster.add(die.group);
      dice.push(die);
    }

    // 缝线鞍革骰盅
    const cupPivot = new THREE.Group();
    cupPivot.name = `DiceCupPivot_${si}`;
    const cupMesh = buildDiceCup3D(shared, seatAccents[si]);
    cupPivot.add(cupMesh);
    seatRoot.add(cupPivot);

    // 席位旁 B-52 蓝焰惩罚酒杯
    const shot = buildFlamingB52Shot3D(shared);
    shot.group.position.set(0.24, 0, 0.06);
    seatRoot.add(shot.group);

    seats.push({
      index: si,
      root: seatRoot,
      turnGlow,
      diceCluster,
      dice,
      cupPivot,
      shot,
      shakeTimer: 0,
      shakeDuration: 0.72,
      cupY: 0,
      cupZ: 0,
      cupRotX: 0,
      cupRotZ: 0,
      visible: true,
    });
  }

  let activeSeatCount = 4;
  let activeTurnIdx = 0;
  let peekActive = false;
  let revealActive = false;
  let revealElapsed = 0;
  let loserIdx = -1;
  let clockElapsed = 0;

  function setSeatCount(count = 4) {
    activeSeatCount = Math.max(2, Math.min(4, Math.round(Number(count) || 4)));
    for (let i = 0; i < seats.length; i++) {
      const show = i < activeSeatCount;
      seats[i].visible = show;
      seats[i].root.visible = show;
    }
  }

  function setSeatVisible(seatIdx, visible) {
    const seat = seats[seatIdx];
    if (!seat) return;
    seat.visible = Boolean(visible);
    seat.root.visible = seat.visible;
  }

  function setSeatDice(seatIdx, diceArr) {
    const seat = seats[seatIdx];
    if (!seat || !Array.isArray(diceArr)) return;
    for (let d = 0; d < seat.dice.length; d++) {
      if (diceArr[d] !== undefined) {
        seat.dice[d].setValue(diceArr[d]);
      }
    }
  }

  function setAllDice(allSeatDice) {
    if (!Array.isArray(allSeatDice)) return;
    for (let s = 0; s < Math.min(seats.length, allSeatDice.length); s++) {
      setSeatDice(s, allSeatDice[s]);
    }
  }

  function setActiveTurn(seatIdx) {
    activeTurnIdx = Number.isInteger(seatIdx) ? seatIdx : -1;
    for (let i = 0; i < seats.length; i++) {
      seats[i].turnGlow.visible = seats[i].visible && i === activeTurnIdx && !revealActive;
    }
  }

  function setWager(wagerCoins = 0) {
    const w = Number(wagerCoins) || 0;
    const stacksToShow = w >= 500 ? 3 : w >= 100 ? 2 : w > 0 ? 1 : 0;
    for (let i = 0; i < chipStacks.length; i++) {
      chipStacks[i].visible = i < stacksToShow;
    }
  }

  function setPeek(active) {
    peekActive = Boolean(active);
  }

  function playShake(seatIdx = -1) {
    // seatIdx < 0 表示全桌齐摇开局！
    revealActive = false;
    loserIdx = -1;
    for (let i = 0; i < seats.length; i++) {
      seats[i].shot.penaltyRing.visible = false;
      seats[i].shot.flareBoost = 0;
      for (let d = 0; d < seats[i].dice.length; d++) {
        seats[i].dice[d].setHighlighted(false);
        seats[i].dice[d].group.position.y = 0;
      }
      if (seatIdx < 0 || seatIdx === i) {
        seats[i].shakeTimer = seats[i].shakeDuration;
      }
    }
  }

  function playReveal({ allSeatDice = null, targetFace = 0, zhaiMode = false, loserSeatIdx = -1 } = {}) {
    if (Array.isArray(allSeatDice)) {
      setAllDice(allSeatDice);
    }
    peekActive = false;
    revealActive = true;
    revealElapsed = 0;
    loserIdx = Number.isInteger(loserSeatIdx) ? loserSeatIdx : -1;

    const face = Math.max(1, Math.min(6, Math.round(Number(targetFace) || 0)));
    for (let s = 0; s < seats.length; s++) {
      const seat = seats[s];
      seat.turnGlow.visible = false;
      seat.shakeTimer = 0;
      const isLoser = s === loserIdx && seat.visible;
      seat.shot.penaltyRing.visible = isLoser;
      seat.shot.flareBoost = isLoser ? 1.0 : 0;

      for (let d = 0; d < seat.dice.length; d++) {
        const die = seat.dice[d];
        const v = die.getValue();
        const isMatch = face > 0 && seat.visible && (v === face || (!zhaiMode && face !== 1 && v === 1));
        die.setHighlighted(isMatch);
      }
    }
  }

  function resetRound() {
    revealActive = false;
    revealElapsed = 0;
    peekActive = false;
    loserIdx = -1;
    for (let s = 0; s < seats.length; s++) {
      const seat = seats[s];
      seat.shakeTimer = 0;
      seat.shot.penaltyRing.visible = false;
      seat.shot.flareBoost = 0;
      for (let d = 0; d < seat.dice.length; d++) {
        seat.dice[d].setHighlighted(false);
        seat.dice[d].group.position.y = 0;
      }
    }
    setActiveTurn(activeTurnIdx);
  }

  function update(dt = 0.016, elapsed = null) {
    const step = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
    clockElapsed = Number.isFinite(Number(elapsed)) && elapsed > 0 ? Number(elapsed) : clockElapsed + step;
    if (revealActive) revealElapsed += step;

    const lerpRate = Math.min(1, step * 11.5);

    // 桌心暖光灯微呼吸
    const lampPulse = 0.94 + Math.sin(clockElapsed * 3.1) * 0.06;
    lampCore.scale.set(1, lampPulse, 1);

    for (let s = 0; s < seats.length; s++) {
      const seat = seats[s];
      if (!seat.visible) continue;

      // 当前回合席位荧光脉冲
      if (seat.turnGlow.visible) {
        const gScale = 1.0 + Math.sin(clockElapsed * 5.2) * 0.05;
        seat.turnGlow.scale.set(gScale, gScale, 1);
      }

      // 骰盅动画（摇盅暴力抖动 > 全场开盅高举 > 玩家前席掀盅偷看 > 归位紧扣桌面）
      let targetY = 0;
      let targetZ = 0;
      let targetRotX = 0;
      let targetRotZ = 0;

      if (seat.shakeTimer > 0) {
        seat.shakeTimer = Math.max(0, seat.shakeTimer - step);
        const p = 1 - seat.shakeTimer / seat.shakeDuration; // 0 -> 1
        if (p < 0.80) {
          const env = Math.sin((p / 0.80) * Math.PI);
          const lift = 0.16 * env + 0.04;
          const rattleX = Math.sin(p * 44 + s * 1.3) * 0.28 * env;
          const rattleZ = Math.cos(p * 52 + s * 2.1) * 0.34 * env;
          seat.cupY = lift + Math.abs(Math.sin(p * 36)) * 0.055 * env;
          seat.cupZ = Math.sin(p * 30) * 0.025 * env;
          seat.cupRotX = rattleX;
          seat.cupRotZ = rattleZ;
        } else {
          // 干脆利落重砸落桌
          const slamT = (p - 0.80) / 0.20;
          const ease = 1 - Math.pow(1 - slamT, 3);
          seat.cupY = THREE.MathUtils.lerp(seat.cupY, 0, Math.min(1, ease * 0.65 + 0.35));
          seat.cupZ = THREE.MathUtils.lerp(seat.cupZ, 0, 0.55);
          seat.cupRotX = THREE.MathUtils.lerp(seat.cupRotX, 0, 0.55);
          seat.cupRotZ = THREE.MathUtils.lerp(seat.cupRotZ, 0, 0.55);
        }
      } else {
        if (revealActive) {
          // 全场慢动作炫酷高举掀盅！
          const liftEase = Math.min(1, revealElapsed / 0.42);
          const smooth = 1 - Math.pow(1 - liftEase, 3);
          targetY = 0.31 * smooth;
          targetZ = -0.10 * smooth;
          targetRotX = -0.58 * smooth;
          targetRotZ = 0.10 * Math.sin(clockElapsed * 2.0 + s);
        } else if (peekActive && s === 0) {
          // 玩家前席丝滑向镜头方向掀开，5 颗 3D 立体骰子尽收眼底！
          targetY = 0.135;
          targetZ = -0.075;
          targetRotX = -0.82;
        }
        seat.cupY += (targetY - seat.cupY) * lerpRate;
        seat.cupZ += (targetZ - seat.cupZ) * lerpRate;
        seat.cupRotX += (targetRotX - seat.cupRotX) * lerpRate;
        seat.cupRotZ += (targetRotZ - seat.cupRotZ) * lerpRate;
      }

      seat.cupPivot.position.set(0, seat.cupY, seat.cupZ);
      seat.cupPivot.rotation.set(seat.cupRotX, 0, seat.cupRotZ);

      // 揭示命中骰子弹起悬浮 + 光环自转
      for (let d = 0; d < seat.dice.length; d++) {
        const die = seat.dice[d];
        const targetDieY = revealActive && die.isHighlighted()
          ? 0.036 + Math.sin(clockElapsed * 6.0 + d * 0.9) * 0.009
          : 0;
        die.group.position.y += (targetDieY - die.group.position.y) * lerpRate;
        if (die.matchRing.visible) {
          const rs = 1.0 + Math.sin(clockElapsed * 7.2 + d) * 0.12;
          die.matchRing.scale.set(rs, rs, 1);
          die.matchRing.position.y = 0.004 - die.group.position.y;
        }
      }

      // 实时燃烧 B-52 蓝金火焰跳动（败者火焰暴涨 2.3x！）
      const sh = seat.shot;
      const boost = 1.0 + sh.flareBoost * 1.35;
      const f1 = 0.88 + Math.sin(clockElapsed * 14.5 + s * 1.7) * 0.18;
      const f2 = 0.90 + Math.cos(clockElapsed * 19.0 + s * 2.3) * 0.16;
      sh.outerFlame.scale.set(
        (0.95 + Math.sin(clockElapsed * 11 + s) * 0.12) * (1 + sh.flareBoost * 0.45),
        f1 * boost,
        (0.95 + Math.cos(clockElapsed * 12 + s) * 0.12) * (1 + sh.flareBoost * 0.45)
      );
      sh.outerFlame.position.y = 0.036 * f1 * boost;
      sh.innerFlame.scale.set(1 + sh.flareBoost * 0.35, f2 * boost, 1 + sh.flareBoost * 0.35);
      sh.innerFlame.position.y = 0.024 * f2 * boost;

      for (let ei = 0; ei < sh.embers.length; ei++) {
        const em = sh.embers[ei];
        const t = (clockElapsed * (1.2 + sh.flareBoost * 0.9) + em.phase) % 1;
        const ang = clockElapsed * 3.2 + em.phase * 2.0;
        const r = em.radius * (1 - t * 0.45);
        em.mesh.position.set(Math.cos(ang) * r, 0.02 + t * (0.095 * boost), Math.sin(ang) * r);
        const sEm = (1 - t) * (1 + sh.flareBoost * 0.55);
        em.mesh.scale.setScalar(Math.max(0.01, sEm));
      }

      if (sh.penaltyRing.visible) {
        const ps = 1.0 + Math.sin(clockElapsed * 8.0) * 0.14;
        sh.penaltyRing.scale.set(ps, ps, 1);
      }
    }
  }

  function dispose() {
    for (let i = 0; i < ownedGeos.length; i++) {
      try {
        ownedGeos[i].dispose();
      } catch {
        /* ignore */
      }
    }
    for (let i = 0; i < ownedMats.length; i++) {
      try {
        ownedMats[i].dispose();
      } catch {
        /* ignore */
      }
    }
  }

  root.userData.__diceStage = true;
  root.userData.dispose = dispose;

  return {
    group: root,
    setSeatCount,
    setSeatVisible,
    setSeatDice,
    setAllDice,
    setActiveTurn,
    setWager,
    setPeek,
    playShake,
    playReveal,
    resetRound,
    update,
    dispose,
  };
}

export default createBarDice3DStage;
