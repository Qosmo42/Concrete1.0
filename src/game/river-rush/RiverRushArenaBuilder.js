import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  WATER_Y,
  DECK_Y,
  hToY,
  PIER_CFG,
  Z_CENTER,
  START_PLAZA,
  PALETTE,
  CHECKPOINTS,
  STAGE1_CFG,
  sampleStage1RampH,
  STAGE2_CFG,
  STAGE3_CFG,
  STAGE4_CFG,
  sampleStage4SlideH,
  STAGE5_CFG,
  sampleStage5RampH,
  FINISH_PODIUM,
  sampleVictoryDropH,
  GRANDSTAND_ANCHORS,
  GRANDSTAND_Z_NORTH,
  GRANDSTAND_Z_SOUTH,
  BALLOON_ANCHORS,
  BUOY_Z_NORTH,
  BUOY_Z_SOUTH,
  ARENA_LIGHT_ANCHORS,
} from './RiverRushConfig.js';
import { ATLAS_UV } from './RiverRushMaterials.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../map/MapTextureUtils.js';

/**
 * 《男生女生向前冲 × 百里柳江水上超级冲关》广播级奇观场馆建造器 (v3)
 *
 * - 彻底分桶材质（饱满充气 PVC / 运动防滑 EVA 地垫 / 镀锌钢桁架 / HDR 跑马灯 / 流动瀑布水幕），零材质串味！
 * - 开启主体架构 castShadow = true，告别纸片漂浮感！
 * - 严格遵守 `.agents/rules/collision-contract.md` 4 碰撞桶边界：
 *   1. staticSolids  (userData.obstacle = true)
 *   2. thinRailings  (userData.obstacle = true, userData.isThinBarrier = true)
 *   3. walkableDecks (userData.obstacle = false)
 *   4. overheadDecor (userData.obstacle = false)
 */

const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

function prepareGeo(rawGeo, colorHex, matrix = null, uvRect = null) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const posAttr = g.getAttribute('position');
  const count = posAttr.count;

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
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  _tmpColor.setHex(colorHex);
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = _tmpColor.r;
    cols[i * 3 + 1] = _tmpColor.g;
    cols[i * 3 + 2] = _tmpColor.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  rawGeo.dispose();
  return g;
}

function makeBucket() {
  const list = [];
  return {
    add(rawGeo, colorHex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, uvRect = null) {
      _tmpPos.set(x, y, z);
      _tmpEuler.set(rx, ry, rz);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(sx, sy, sz);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      list.push(prepareGeo(rawGeo, colorHex, _tmpMat4, uvRect));
    },
    addBox(w, h, d, colorHex, x, y, z, rx = 0, ry = 0, rz = 0, uvRect = null) {
      this.add(new THREE.BoxGeometry(w, h, d), colorHex, x, y, z, rx, ry, rz, 1, 1, 1, uvRect);
    },
    addCyl(rt, rb, h, seg, colorHex, x, y, z, rx = 0, ry = 0, rz = 0) {
      this.add(new THREE.CylinderGeometry(rt, rb, h, seg), colorHex, x, y, z, rx, ry, rz);
    },
    addPlane(w, h, colorHex, x, y, z, rx = 0, ry = 0, rz = 0, uvRect = null) {
      this.add(new THREE.PlaneGeometry(w, h), colorHex, x, y, z, rx, ry, rz, 1, 1, 1, uvRect);
    },
    buildMesh(name, material, flags = {}) {
      if (list.length === 0) return null;
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      list.length = 0;
      if (!merged) return null;
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = name;
      mesh.castShadow = Boolean(flags.castShadow);
      mesh.receiveShadow = flags.receiveShadow !== false;
      if (typeof flags.obstacle === 'boolean') mesh.userData.obstacle = flags.obstacle;
      if (flags.isThinBarrier) mesh.userData.isThinBarrier = true;
      if (flags.skipAnimeOutline) mesh.userData.skipAnimeOutline = true;
      return mesh;
    },
  };
}

// ---------------------------------------------------------------------------
// 浮箱底座 + 橡胶防撞护舷 + 镀锌 X 桁架支撑柱（杜绝悬浮感）
// ---------------------------------------------------------------------------
function addPontoonAndTruss(deckBucket, metalBucket, minX, maxX, minZ, maxZ, deckH) {
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const lenX = maxX - minX;
  const lenZ = maxZ - minZ;
  const topY = hToY(deckH);

  // 水线深海 HDPE 浮箱体
  deckBucket.addBox(lenX - 0.15, 0.82, lenZ - 0.15, PALETTE.pontoonDark, cx, WATER_Y - 0.10, cz);
  // 四周防撞护舷
  const fy = WATER_Y + 0.14;
  deckBucket.addBox(lenX + 0.28, 0.22, 0.24, 0x0b1220, cx, fy, minZ);
  deckBucket.addBox(lenX + 0.28, 0.22, 0.24, 0x0b1220, cx, fy, maxZ);
  deckBucket.addBox(0.24, 0.22, lenZ + 0.28, 0x0b1220, minX, fy, cz);
  deckBucket.addBox(0.24, 0.22, lenZ + 0.28, 0x0b1220, maxX, fy, cz);

  const strutH = topY - 0.22 - (WATER_Y + 0.24);
  if (strutH > 0.35) {
    const sy = WATER_Y + 0.24 + strutH * 0.5;
    const colsX = Math.max(2, Math.min(6, Math.round(lenX / 5.5) + 1));
    for (let i = 0; i < colsX; i++) {
      const x = minX + 0.45 + ((lenX - 0.9) * i) / (colsX - 1);
      metalBucket.addBox(0.28, strutH, 0.28, PALETTE.steelGalv, x, sy, minZ + 0.48);
      metalBucket.addBox(0.28, strutH, 0.28, PALETTE.steelGalv, x, sy, maxZ - 0.48);
      if (i < colsX - 1) {
        const nx = minX + 0.45 + ((lenX - 0.9) * (i + 1)) / (colsX - 1);
        const mx = (x + nx) * 0.5;
        const dx = nx - x;
        const diagLen = Math.hypot(dx, strutH);
        const ang = Math.atan2(strutH, dx);
        metalBucket.addBox(diagLen, 0.13, 0.13, PALETTE.steelGalv, mx, sy, minZ + 0.48, 0, 0, ang);
        metalBucket.addBox(diagLen, 0.13, 0.13, PALETTE.steelGalv, mx, sy, maxZ - 0.48, 0, 0, -ang);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 顺滑 16 段饱满充气大彩虹拱门（12 边圆管 + 亮白热合束环 + 双面霓虹跑马灯）
// ---------------------------------------------------------------------------
function addSmoothInflatableArch(pvcBucket, ledBucket, x, zCenter, span, baseH, peakH, tubeR, colors, segs = 16) {
  const halfSpan = span * 0.5;
  const startAng = 0.16;
  const endAng = Math.PI - 0.16;
  for (let i = 0; i < segs; i++) {
    const a0 = startAng + ((endAng - startAng) * i) / segs;
    const a1 = startAng + ((endAng - startAng) * (i + 1)) / segs;
    const z0 = zCenter - Math.cos(a0) * halfSpan;
    const y0 = hToY(baseH) + Math.sin(a0) * peakH;
    const z1 = zCenter - Math.cos(a1) * halfSpan;
    const y1 = hToY(baseH) + Math.sin(a1) * peakH;
    const zm = (z0 + z1) * 0.5;
    const ym = (y0 + y1) * 0.5;
    const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.18;
    const tiltX = Math.atan2(z1 - z0, y1 - y0);
    const col = colors[i % colors.length];
    pvcBucket.addCyl(tubeR, tubeR, segLen, 12, col, x, ym, zm, tiltX, 0, 0);
    if (i % 2 === 0) {
      pvcBucket.addCyl(tubeR * 1.09, tubeR * 1.09, 0.16, 12, PALETTE.pvcWhite, x, y0, z0, tiltX, 0, 0);
    }
    if (ledBucket) {
      const ledCol = colors[(i + 1) % colors.length];
      ledBucket.addBox(0.18, segLen * 0.94, 0.18, ledCol, x - tubeR * 0.96, ym, zm, tiltX, 0, 0);
      ledBucket.addBox(0.18, segLen * 0.94, 0.18, ledCol, x + tubeR * 0.96, ym, zm, tiltX, 0, 0);
    }
  }
}

// ---------------------------------------------------------------------------
// 320 动态人浪观众 InstancedMesh（5 阶大看台 + 荧光应援棒）
// ---------------------------------------------------------------------------
function buildSpectatorsInstanced(mats) {
  const bodyParts = [
    prepareGeo(new THREE.BoxGeometry(0.36, 0.64, 0.24), 0xffffff, new THREE.Matrix4().makeTranslation(0, 0.32, 0)),
    prepareGeo(new THREE.SphereGeometry(0.17, 7, 5), 0xffe4cc, new THREE.Matrix4().makeTranslation(0, 0.80, 0)),
    prepareGeo(
      new THREE.CylinderGeometry(0.052, 0.052, 0.48, 4, 1, true),
      0xf8fafc,
      new THREE.Matrix4().compose(new THREE.Vector3(-0.24, 0.78, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.34)), new THREE.Vector3(1, 1, 1))
    ),
    prepareGeo(
      new THREE.CylinderGeometry(0.052, 0.052, 0.48, 4, 1, true),
      0xf8fafc,
      new THREE.Matrix4().compose(new THREE.Vector3(0.24, 0.78, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.34)), new THREE.Vector3(1, 1, 1))
    ),
  ];
  const personGeo = mergeGeometries(bodyParts, false);
  for (const g of bodyParts) g.dispose();

  const stickGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.44, 4, 1, true);

  const slots = [];
  const shirtPalette = [
    0x38bdf8, 0xff4757, 0xfacc15, 0xff5fa2, 0x00e0a8, 0xccf73a, 0xa855f7, 0xf97316, 0xf8fafc,
  ];
  const stickPalette = [0xccf73a, 0x38bdf8, 0xff5fa2, 0xfacc15, 0x22f59e, 0xff4757];

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 4 对 × 2 侧 × 5 阶大看台热情观众（北侧起点看台随 northX/northWidth 东移让开栈桥出口）
  for (const gs of GRANDSTAND_ANCHORS) {
    for (const side of [-1, 1]) {
      const gsX = side < 0 && Number.isFinite(gs.northX) ? gs.northX : gs.x;
      const gsW = side < 0 && Number.isFinite(gs.northWidth) ? gs.northWidth : gs.width;
      const zBase = side < 0 ? GRANDSTAND_Z_NORTH : GRANDSTAND_Z_SOUTH;
      const facingYaw = side < 0 ? 0 : Math.PI;
      const rows = 5;
      const perRow = gsW >= 21 ? 8 : gsW >= 18 ? 7 : 6;
      for (let r = 0; r < rows; r++) {
        const yRow = hToY(gs.hBase + 0.72 + r * 0.66);
        const zRow = zBase + side * (r * 0.86 - 1.65);
        for (let c = 0; c < perRow; c++) {
          if (slots.length >= 320) break;
          const frac = (c + 0.5) / perRow - 0.5;
          const x = gsX + frac * (gsW - 1.8) + (rand() - 0.5) * 0.35;
          slots.push({
            x,
            y: yRow,
            z: zRow,
            yaw: facingYaw + (rand() - 0.5) * 0.28,
            phase: rand() * Math.PI * 2,
            speed: 3.8 + rand() * 2.0,
            scale: 0.94 + rand() * 0.20,
            shirtHex: shirtPalette[Math.floor(rand() * shirtPalette.length)],
            stickHex: stickPalette[Math.floor(rand() * stickPalette.length)],
          });
        }
      }
    }
  }

  const count = slots.length;
  const bodyInst = new THREE.InstancedMesh(personGeo, mats.crowdMat, count);
  bodyInst.name = 'RiverRush_Spectators';
  bodyInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-297, DECK_Y + 3, Z_CENTER), 145);
  bodyInst.frustumCulled = true;
  bodyInst.castShadow = false;
  bodyInst.receiveShadow = false;
  bodyInst.userData.obstacle = false;

  const stickInst = new THREE.InstancedMesh(stickGeo, mats.glowstickMat, count);
  stickInst.name = 'RiverRush_SpectatorGlowsticks';
  stickInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-297, DECK_Y + 4, Z_CENTER), 145);
  stickInst.frustumCulled = true;
  stickInst.castShadow = false;
  stickInst.receiveShadow = false;
  stickInst.userData.obstacle = false;
  stickInst.userData.skipAnimeOutline = true;

  for (let i = 0; i < count; i++) {
    const s = slots[i];
    _tmpColor.setHex(s.shirtHex);
    bodyInst.setColorAt(i, _tmpColor);
    _tmpColor.setHex(s.stickHex);
    stickInst.setColorAt(i, _tmpColor);
  }
  if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
  if (stickInst.instanceColor) stickInst.instanceColor.needsUpdate = true;

  function update(t, focusX = -410, cheerBoost = 0) {
    const boostMul = 1.0 + Math.min(1.6, Math.max(0, cheerBoost));
    for (let i = 0; i < count; i++) {
      const s = slots[i];
      const distX = Math.abs(s.x - focusX);
      const nearFactor = Math.max(0.28, 1.0 - distX / 52.0);
      const wave = Math.sin(t * s.speed * boostMul + s.x * 0.22 + s.phase);
      const jump = Math.max(0, wave) * (0.18 + 0.26 * nearFactor + 0.22 * cheerBoost);
      const sway = Math.sin(t * 2.8 + s.phase) * 0.14;

      _tmpPos.set(s.x, s.y + jump, s.z);
      _tmpEuler.set(0, s.yaw, sway);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(s.scale);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      bodyInst.setMatrixAt(i, _tmpMat4);

      _tmpPos.set(s.x + Math.cos(s.yaw) * 0.30, s.y + jump + 1.08 * s.scale, s.z - Math.sin(s.yaw) * 0.30);
      _tmpEuler.set(0, s.yaw, sway * 2.5 - 0.38);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(s.scale);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      stickInst.setMatrixAt(i, _tmpMat4);
    }
    bodyInst.instanceMatrix.needsUpdate = true;
    stickInst.instanceMatrix.needsUpdate = true;
  }

  update(0, -410, 0);
  return {
    bodyInst,
    stickInst,
    update,
    dispose() {
      bodyInst.dispose();
      stickInst.dispose();
      personGeo.dispose();
      stickGeo.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 巨无霸豪华双开门冠军大冰箱（1.85 × 3.45 × 1.28m @ (-175.0, 615.0)）
// ---------------------------------------------------------------------------
function buildHeroChampionFridge(mats) {
  const f = FINISH_PODIUM.fridge;
  const baseY = FINISH_PODIUM.y + f.plinthH; // +1.27m

  const group = new THREE.Group();
  group.name = 'RiverRush_HeroChampionFridge';
  group.position.set(f.x, baseY, f.z);
  // 正面（双开门、冷饮展示仓、香槟金把手、绯红大蝴蝶结）直接朝向 -X 迎接冲线玩家！
  group.rotation.y = -Math.PI * 0.5;

  const bodyBkt = makeBucket();
  const metalBkt = makeBucket();
  const ledBkt = makeBucket();

  const W = f.bodyW; // 1.85
  const H = f.bodyH; // 3.45
  const D = f.bodyD; // 1.28

  // 珍珠白主体与双开门板
  bodyBkt.addBox(W, H, D * 0.86, PALETTE.fridgePearl, 0, H * 0.5, -D * 0.06);
  bodyBkt.addBox(W * 0.48, H * 0.96, D * 0.14, 0xfcfbf8, -W * 0.255, H * 0.5, D * 0.42);
  bodyBkt.addBox(W * 0.48, H * 0.96, D * 0.14, 0xfcfbf8, W * 0.255, H * 0.5, D * 0.42);
  // 金属香槟金豪华边框 + 拉丝双把手
  metalBkt.addBox(W + 0.06, 0.12, D + 0.04, PALETTE.fridgeChampagne, 0, H + 0.03, 0);
  metalBkt.addBox(W + 0.06, 0.12, D + 0.04, PALETTE.fridgeChampagne, 0, 0.05, 0);
  metalBkt.addBox(0.08, H, D + 0.04, PALETTE.fridgeChampagne, -W * 0.52, H * 0.5, 0);
  metalBkt.addBox(0.08, H, D + 0.04, PALETTE.fridgeChampagne, W * 0.52, H * 0.5, 0);

  metalBkt.addCyl(0.038, 0.038, 1.95, 10, 0xe2e8f0, -0.10, H * 0.54, D * 0.54);
  metalBkt.addCyl(0.038, 0.038, 1.95, 10, 0xe2e8f0, 0.10, H * 0.54, D * 0.54);
  metalBkt.addBox(0.06, 0.06, 0.12, 0xcbd5e1, -0.10, H * 0.80, D * 0.48);
  metalBkt.addBox(0.06, 0.06, 0.12, 0xcbd5e1, -0.10, H * 0.28, D * 0.48);
  metalBkt.addBox(0.06, 0.06, 0.12, 0xcbd5e1, 0.10, H * 0.80, D * 0.48);
  metalBkt.addBox(0.06, 0.06, 0.12, 0xcbd5e1, 0.10, H * 0.28, D * 0.48);

  // 左门冰饮接水口 & 蓝光温控屏（前推至门板前表面外侧，杜绝 Z-fighting）
  bodyBkt.addBox(0.46, 0.62, 0.08, 0x1e293b, -W * 0.27, H * 0.56, D * 0.50);
  metalBkt.addBox(0.38, 0.07, 0.14, 0x94a3b8, -W * 0.27, H * 0.37, D * 0.53);
  ledBkt.addBox(0.38, 0.20, 0.05, 0x38bdf8, -W * 0.27, H * 0.80, D * 0.52);

  // 右门豪华透视冷饮展示仓（豆奶瓶 + 螺蛳粉礼盒）
  bodyBkt.addBox(0.60, 1.18, 0.08, 0x0c2438, W * 0.27, H * 0.58, D * 0.495);
  bodyBkt.addBox(0.54, 0.04, 0.10, 0x93c5fd, W * 0.27, H * 0.56, D * 0.515);
  bodyBkt.addBox(0.54, 0.04, 0.10, 0x93c5fd, W * 0.27, H * 0.36, D * 0.515);
  bodyBkt.addCyl(0.055, 0.06, 0.26, 8, 0xfef3c7, W * 0.18, H * 0.67, D * 0.52);
  bodyBkt.addCyl(0.055, 0.06, 0.26, 8, 0xbae6fd, W * 0.27, H * 0.67, D * 0.52);
  bodyBkt.addCyl(0.055, 0.06, 0.26, 8, 0xfef3c7, W * 0.36, H * 0.67, D * 0.52);
  bodyBkt.addBox(0.22, 0.22, 0.10, PALETTE.coralRed, W * 0.21, H * 0.45, D * 0.52);
  bodyBkt.addBox(0.22, 0.22, 0.10, PALETTE.sunYellow, W * 0.34, H * 0.45, D * 0.52);

  // 巨型绯红立体绸缎大蝴蝶结
  bodyBkt.addBox(W + 0.10, 0.22, D + 0.10, PALETTE.ribbonCrimson, 0, H * 0.50, 0);
  bodyBkt.addBox(0.24, H + 0.10, D + 0.10, PALETTE.ribbonCrimson, 0, H * 0.50, 0);
  bodyBkt.add(new THREE.TorusGeometry(0.42, 0.13, 8, 16), PALETTE.ribbonCrimson, -0.38, H + 0.34, 0, 0.2, 0.35, 0.55);
  bodyBkt.add(new THREE.TorusGeometry(0.42, 0.13, 8, 16), PALETTE.ribbonCrimson, 0.38, H + 0.34, 0, 0.2, -0.35, -0.55);
  bodyBkt.add(new THREE.SphereGeometry(0.20, 10, 8), PALETTE.ribbonCrimson, 0, H + 0.26, 0);

  // 底部双圈发光霓虹光环 + 背后荣耀金光背景圆环
  ledBkt.add(new THREE.TorusGeometry(f.plinthRadius + 0.06, 0.075, 8, 24), PALETTE.wulingLime, 0, -0.04, 0, Math.PI * 0.5, 0, 0);
  ledBkt.add(new THREE.TorusGeometry(f.plinthRadius + 0.24, 0.05, 6, 24), PALETTE.goldBright, 0, -0.32, 0, Math.PI * 0.5, 0, 0);
  ledBkt.add(new THREE.TorusGeometry(2.35, 0.10, 8, 28), PALETTE.goldBright, 0, H * 0.56, -D * 0.65, 0, 0, 0);

  const bodyMesh = bodyBkt.buildMesh('RiverRush_ChampionFridgeBody', mats.pvcGlossMat, { obstacle: true, castShadow: true });
  const metalMesh = metalBkt.buildMesh('RiverRush_ChampionFridgeMetal', mats.steelTrussMat, { obstacle: true, castShadow: true });
  const ledMesh = ledBkt.buildMesh('RiverRush_ChampionFridgeNeon', mats.hdrChaseLedMat, { obstacle: false, skipAnimeOutline: true });

  const glassGeo = new THREE.PlaneGeometry(0.60, 1.18);
  const glassMesh = new THREE.Mesh(glassGeo, mats.fridgeGlassMat);
  glassMesh.name = 'RiverRush_ChampionFridgeGlass';
  glassMesh.position.set(W * 0.27, H * 0.58, D * 0.55);
  glassMesh.userData.obstacle = false; // collision-allow-passthrough: thin showcase glass on solid fridge body
  glassMesh.userData.skipAnimeOutline = true;

  if (bodyMesh) group.add(bodyMesh);
  if (metalMesh) group.add(metalMesh);
  if (ledMesh) group.add(ledMesh);
  group.add(glassMesh);

  return {
    group,
    dispose() {
      glassGeo.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 2 颗巨型高空彩绘热气球 + 旋转风车 + 摇臂摄像机 + 航拍无人机 + 救援冲锋舟
// ---------------------------------------------------------------------------
function buildFestivePropsAndCrew(mats) {
  const group = new THREE.Group();
  group.name = 'RiverRush_BroadcastCrewAndBalloons';
  group.userData.obstacle = false;

  // 1. 巨型热气球（高空悬浮 + 柳州嘉年华地标感，跨江千米可见！）
  const balloonGroups = [];
  const balloonDisposables = [];
  for (let i = 0; i < BALLOON_ANCHORS.length; i++) {
    const ba = BALLOON_ANCHORS[i];
    const bkt = makeBucket();
    // 饱满气囊主体（LatheGeometry 必须自下而上排列，法线严格朝外！）
    const pts = [
      new THREE.Vector2(0.95, -4.4),
      new THREE.Vector2(1.15, -4.1),
      new THREE.Vector2(2.4, -2.6),
      new THREE.Vector2(3.6, -0.6),
      new THREE.Vector2(3.9, 1.4),
      new THREE.Vector2(3.3, 3.2),
      new THREE.Vector2(1.9, 4.4),
      new THREE.Vector2(0.01, 4.8),
    ];
    bkt.add(new THREE.LatheGeometry(pts, 18), ba.primary, 0, 0, 0);
    // 彩色腰带条纹
    bkt.add(new THREE.TorusGeometry(3.88, 0.36, 8, 18), ba.stripe, 0, 1.35, 0, Math.PI * 0.5, 0, 0);
    bkt.add(new THREE.TorusGeometry(3.15, 0.28, 8, 18), PALETTE.pvcWhite, 0, -1.1, 0, Math.PI * 0.5, 0, 0);
    // 吊篮与四根拉绳
    bkt.addBox(1.5, 1.15, 1.5, PALETTE.woodWarm, 0, -6.2, 0);
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-0.62, 0.62]) {
        bkt.addCyl(0.04, 0.04, 1.9, 4, PALETTE.steelDark, sx, -5.0, sz);
      }
    }
    const bMesh = bkt.buildMesh(`RiverRush_HotAirBalloon_${i}`, mats.pvcGlossMat, { obstacle: false, castShadow: true });
    if (bMesh) {
      bMesh.position.set(ba.x, ba.y, ba.z);
      group.add(bMesh);
      balloonGroups.push({ mesh: bMesh, base: ba });
      balloonDisposables.push(bMesh.geometry);
    }
  }

  // 2. 起点 & 终点 4 座彩色巨型旋转风车（高空迎风转动）
  const pinwheelAnchors = [
    { x: -424.5, y: hToY(5.6), z: 602.0, col: PALETTE.bauhiniaPink },
    { x: -424.5, y: hToY(5.6), z: 628.0, col: PALETTE.skyBlue },
    { x: -169.0, y: hToY(10.6), z: 602.0, col: PALETTE.sunYellow },
    { x: -169.0, y: hToY(10.6), z: 628.0, col: PALETTE.wulingLime },
  ];
  const pwBkt = makeBucket();
  const bladeCols = [PALETTE.coralRed, PALETTE.sunYellow, PALETTE.skyBlue, PALETTE.wulingLime, PALETTE.bauhiniaPink, PALETTE.mintAqua];
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2;
    pwBkt.addBox(0.14, 1.85, 0.56, bladeCols[b], 0, Math.cos(a) * 1.05, Math.sin(a) * 1.05, a, 0.25, 0);
  }
  pwBkt.add(new THREE.SphereGeometry(0.32, 10, 8), PALETTE.pvcWhite, 0, 0, 0);
  const pwGeo = pwBkt.buildMesh('tmpPw', mats.pvcGlossMat)?.geometry;
  const pwInst = new THREE.InstancedMesh(pwGeo, mats.pvcGlossMat, pinwheelAnchors.length);
  pwInst.name = 'RiverRush_FestivePinwheels';
  pwInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-297, DECK_Y + 8, Z_CENTER), 145);
  pwInst.frustumCulled = true;
  pwInst.userData.obstacle = false;
  group.add(pwInst);

  // 3. 2 台摇臂摄像机 (Jimmy Jib)（西侧台架东移至 x=-414.5，彻底让出北侧 5.8m 木栈桥出口通道）
  const jibSpecs = [
    { x: -414.5, z: 602.5, baseH: 0.0, yawCenter: 0.55 },
    { x: -171.2, z: 626.8, baseH: 5.2, yawCenter: -2.35 },
  ];
  const jibBkt = makeBucket();
  jibBkt.addBox(5.2, 0.18, 0.18, PALETTE.steelDark, 1.5, 0.35, 0, 0, 0, 0.16);
  jibBkt.addBox(0.58, 0.34, 0.38, 0x1e293b, -1.2, -0.05, 0);
  jibBkt.addBox(0.48, 0.32, 0.30, 0x0f172a, 4.0, 0.78, 0);
  jibBkt.addCyl(0.09, 0.12, 0.28, 8, 0x334155, 4.3, 0.78, 0, 0, 0, Math.PI * 0.5);
  jibBkt.add(new THREE.OctahedronGeometry(0.10, 0), 0xff2244, 4.0, 1.0, 0);
  const jibGeo = jibBkt.buildMesh('tmpJib', mats.steelTrussMat)?.geometry;
  const jibInst = new THREE.InstancedMesh(jibGeo, mats.steelTrussMat, 2);
  jibInst.name = 'RiverRush_JibArms';
  jibInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-297, DECK_Y + 6, Z_CENTER), 145);
  jibInst.frustumCulled = true;
  jibInst.userData.obstacle = false;
  group.add(jibInst);

  // 4. 3 架巡航航拍无人机
  const droneBkt = makeBucket();
  droneBkt.addBox(0.52, 0.16, 0.52, 0xf8fafc, 0, 0, 0);
  droneBkt.addBox(1.32, 0.06, 0.08, 0x334155, 0, 0.04, 0, 0, Math.PI * 0.25, 0);
  droneBkt.addBox(1.32, 0.06, 0.08, 0x334155, 0, 0.04, 0, 0, -Math.PI * 0.25, 0);
  for (const [rx, rz] of [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]]) {
    droneBkt.addCyl(0.28, 0.28, 0.03, 10, PALETTE.wulingLime, rx, 0.10, rz);
  }
  droneBkt.add(new THREE.SphereGeometry(0.13, 8, 6), 0x0f172a, 0, -0.15, 0);
  const droneGeo = droneBkt.buildMesh('tmpDrone', mats.steelTrussMat)?.geometry;
  const droneInst = new THREE.InstancedMesh(droneGeo, mats.steelTrussMat, 3);
  droneInst.name = 'RiverRush_PatrolDrones';
  droneInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-297, DECK_Y + 14, Z_CENTER), 155);
  droneInst.frustumCulled = true;
  droneInst.userData.obstacle = false;
  group.add(droneInst);

  // 5. 2 艘冲锋舟水上救援艇
  const boatBkt = makeBucket();
  boatBkt.addBox(3.8, 0.40, 1.65, 0xe2e8f0, 0, 0.20, 0);
  boatBkt.addCyl(0.36, 0.36, 4.0, 10, PALETTE.coralRed, 0, 0.42, -0.88, 0, 0, Math.PI * 0.5);
  boatBkt.addCyl(0.36, 0.36, 4.0, 10, PALETTE.coralRed, 0, 0.42, 0.88, 0, 0, Math.PI * 0.5);
  boatBkt.add(new THREE.SphereGeometry(0.40, 10, 8), PALETTE.coralRed, 2.05, 0.46, 0, 0, 0, 0, 1.2, 0.9, 2.2);
  boatBkt.addBox(0.46, 0.78, 0.42, 0x1e293b, -2.05, 0.52, 0);
  boatBkt.add(new THREE.TorusGeometry(0.28, 0.08, 6, 12), 0xf97316, 0.65, 0.68, 0.82);
  boatBkt.addCyl(0.20, 0.24, 0.78, 6, 0xf97316, -0.35, 0.78, 0);
  boatBkt.add(new THREE.SphereGeometry(0.18, 8, 6), 0xffe4cc, -0.35, 1.32, 0);
  const boatGeo = boatBkt.buildMesh('tmpBoat', mats.pvcGlossMat)?.geometry;
  const boatInst = new THREE.InstancedMesh(boatGeo, mats.pvcGlossMat, 2);
  boatInst.name = 'RiverRush_RescueBoats';
  boatInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-295, WATER_Y + 1, Z_CENTER), 85);
  boatInst.frustumCulled = true;
  boatInst.userData.obstacle = false;
  group.add(boatInst);

  const boatAnchors = [
    { x: -358.0, z: 598.5, yaw: 0.25 },
    { x: -232.0, z: 632.0, yaw: -2.85 },
  ];

  function update(t, focusX = -410) {
    for (let i = 0; i < balloonGroups.length; i++) {
      const { mesh, base } = balloonGroups[i];
      mesh.position.y = base.y + Math.sin(t * 0.65 + i * 2.1) * 1.15;
      mesh.rotation.y = t * 0.18 + i * 1.4;
    }

    for (let i = 0; i < pinwheelAnchors.length; i++) {
      const pw = pinwheelAnchors[i];
      _tmpPos.set(pw.x, pw.y, pw.z);
      _tmpEuler.set(t * (2.2 + i * 0.25), 0, 0);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(1.0);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      pwInst.setMatrixAt(i, _tmpMat4);
    }
    pwInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < jibSpecs.length; i++) {
      const spec = jibSpecs[i];
      const aim = Math.atan2(Z_CENTER - spec.z, Math.max(spec.x - 32, Math.min(spec.x + 42, focusX)) - spec.x);
      const ry = spec.yawCenter + Math.sin(t * 0.6 + i * 1.8) * 0.34 + (aim - spec.yawCenter) * 0.16;
      const rz = Math.sin(t * 0.95 + i) * 0.08;
      _tmpPos.set(spec.x, hToY(spec.baseH) + 1.9, spec.z);
      _tmpEuler.set(0, ry, rz);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(1.0);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      jibInst.setMatrixAt(i, _tmpMat4);
    }
    jibInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < 3; i++) {
      const targetX = i === 0 ? Math.max(-415, Math.min(-180, focusX + 12)) : -295 + Math.sin(t * 0.28 + i * 2.0) * 98;
      const dx = targetX + Math.cos(t * 0.95 + i * 2.1) * 8.0;
      const dz = Z_CENTER + (i === 0 ? -10.5 : i === 1 ? 10.5 : 0) + Math.sin(t * 0.72 + i * 2.1) * 5.0;
      const dy = hToY(12.5 + i * 2.4) + Math.sin(t * 1.8 + i) * 0.85;
      _tmpPos.set(dx, dy, dz);
      _tmpEuler.set(Math.sin(t * 1.3) * 0.08, -t * 0.65 + i * 2, Math.cos(t * 1.1) * 0.08);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(1.0);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      droneInst.setMatrixAt(i, _tmpMat4);
    }
    droneInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < 2; i++) {
      const b = boatAnchors[i];
      _tmpPos.set(b.x + Math.sin(t * 0.45 + i) * 0.4, WATER_Y + 0.05 + Math.sin(t * 1.35 + i * 2) * 0.08, b.z);
      _tmpEuler.set(Math.sin(t * 1.1 + i) * 0.05, b.yaw + Math.sin(t * 0.35 + i) * 0.04, Math.cos(t * 0.9 + i) * 0.04);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(1.0);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      boatInst.setMatrixAt(i, _tmpMat4);
    }
    boatInst.instanceMatrix.needsUpdate = true;
  }

  update(0, -410);
  return {
    group,
    update,
    dispose() {
      for (const g of balloonDisposables) g?.dispose?.();
      pwInst.dispose();
      jibInst.dispose();
      droneInst.dispose();
      boatInst.dispose();
      pwGeo?.dispose();
      jibGeo?.dispose();
      droneGeo?.dispose();
      boatGeo?.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 12 根低矮柔和赛事舞台光柱 InstancedMesh（平时彻底关闭，仅开赛冲关/终点拍钟短时柔和点亮）
// ---------------------------------------------------------------------------
function buildSearchlights(mats) {
  const beamGeo = new THREE.CylinderGeometry(2.1, 0.34, 15.0, 14, 1, true);
  beamGeo.translate(0, 7.5, 0);

  const anchors = [
    { x: -414.0, y: hToY(10.5), z: 601.5, col: 0x7dd3fc, baseRx: 0.22, baseRz: -0.16, phase: 0.0 },
    { x: -414.0, y: hToY(10.5), z: 628.5, col: 0xf9a8d4, baseRx: -0.22, baseRz: -0.16, phase: 1.1 },
    { x: -368.0, y: hToY(3.5), z: 604.0, col: 0xfde68a, baseRx: 0.18, baseRz: 0.10, phase: 2.0 },
    { x: -342.0, y: hToY(4.5), z: 626.0, col: 0xfdba74, baseRx: -0.18, baseRz: -0.10, phase: 2.8 },
    { x: -312.5, y: hToY(7.5), z: 602.5, col: 0x6ee7b7, baseRx: 0.16, baseRz: 0.12, phase: 3.5 },
    { x: -312.5, y: hToY(7.5), z: 627.5, col: 0xfde68a, baseRx: -0.16, baseRz: -0.12, phase: 4.2 },
    { x: -263.5, y: hToY(7.5), z: 602.5, col: 0x7dd3fc, baseRx: 0.18, baseRz: 0.10, phase: 4.9 },
    { x: -263.5, y: hToY(7.5), z: 627.5, col: 0x6ee7b7, baseRx: -0.18, baseRz: -0.10, phase: 5.5 },
    { x: -240.0, y: hToY(13.8), z: 609.0, col: 0xfca5a5, baseRx: 0.18, baseRz: 0.12, phase: 0.6 },
    { x: -240.0, y: hToY(13.8), z: 621.0, col: 0xd8b4fe, baseRx: -0.18, baseRz: -0.12, phase: 1.8 },
    { x: -176.0, y: hToY(15.5), z: 602.0, col: 0xfde68a, baseRx: 0.22, baseRz: 0.16, phase: 2.9 },
    { x: -176.0, y: hToY(15.5), z: 628.0, col: 0xf9a8d4, baseRx: -0.22, baseRz: 0.16, phase: 4.1 },
  ];

  const inst = new THREE.InstancedMesh(beamGeo, mats.searchlightConeMat, anchors.length);
  inst.name = 'RiverRush_NightSearchlights';
  inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-297, DECK_Y + 14, Z_CENTER), 165);
  inst.frustumCulled = true;
  inst.visible = false;
  inst.userData.obstacle = false;
  inst.userData.skipAnimeOutline = true;

  for (let i = 0; i < anchors.length; i++) {
    _tmpColor.setHex(anchors[i].col);
    inst.setColorAt(i, _tmpColor);
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

  function writeMatrices(t) {
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      _tmpPos.set(a.x, a.y, a.z);
      _tmpEuler.set(
        a.baseRx + Math.sin(t * 0.62 + a.phase) * 0.15,
        0,
        a.baseRz + Math.cos(t * 0.48 + a.phase) * 0.14
      );
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(1, 1, 1);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      inst.setMatrixAt(i, _tmpMat4);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  function update(t, nightGlow, showIntensity = 0) {
    inst.visible = nightGlow > 0.05 && showIntensity > 0.01;
    if (!inst.visible) return;
    writeMatrices(t);
  }

  writeMatrices(0);
  update(0, 0, 0);
  return {
    inst,
    update,
    dispose() {
      inst.dispose();
      beamGeo.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 构造曲面水滑梯 / 终极瀑布英雄墙的连续光滑曲面几何体
// ---------------------------------------------------------------------------
function makeCurvedWaterSheetGeo(minX, maxX, halfW, sampleH, yOffset = 0.08, segments = 14) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const x = minX + (maxX - minX) * u;
    const y = hToY(sampleH(x)) + yOffset;
    positions.push(x, y, Z_CENTER - halfW);
    positions.push(x, y, Z_CENTER + halfW);
    uvs.push(0, u);
    uvs.push(1, u);
    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// 主建造器：buildArena(materials)
// ---------------------------------------------------------------------------
export function buildArena(materials, opts = {}) {
  const { mats } = materials;
  const isMobile = Boolean(opts?.isMobile);

  const root = new THREE.Group();
  root.name = 'RiverRush_ArenaRoot';

  const staticSolids = new THREE.Group();
  staticSolids.name = 'RiverRush_StaticSolids';
  const thinRailings = new THREE.Group();
  thinRailings.name = 'RiverRush_ThinRailings';
  const walkableDecks = new THREE.Group();
  walkableDecks.name = 'RiverRush_WalkableDecks';
  const overheadDecor = new THREE.Group();
  overheadDecor.name = 'RiverRush_OverheadDecor';

  root.add(staticSolids, thinRailings, walkableDecks, overheadDecor);

  // 严格按物理桶 × 材质种类分离（零材质串味！）
  const solidPvc = makeBucket();
  const solidMetal = makeBucket();
  const railBkt = makeBucket();
  const deckEva = makeBucket();
  const deckPvc = makeBucket();
  const decorPvc = makeBucket();
  const decorMetal = makeBucket();
  const sponsorBkt = makeBucket();
  const chaseLedBkt = makeBucket();

  // =========================================================================
  // A. 风情港 5.8m 亲水暖木台阶 + 浮筒栈桥
  // =========================================================================
  {
    const { x, halfW, topY, zStart, stairZEnd, zEnd, stairCount } = PIER_CFG;
    const dzStep = (stairZEnd - zStart) / stairCount;
    const dyStep = (DECK_Y - topY) / stairCount;
    for (let i = 0; i < stairCount; i++) {
      const sy = topY + dyStep * (i + 0.5);
      const sz = zStart + dzStep * (i + 0.5);
      deckEva.addBox(halfW * 2, Math.abs(dyStep) + 0.16, dzStep + 0.08, PALETTE.woodWarm, x, sy - 0.08, sz);
    }
    const bridgeLen = zEnd - stairZEnd;
    const bridgeZ = (stairZEnd + zEnd) * 0.5;
    deckEva.addBox(halfW * 2, 0.26, bridgeLen, PALETTE.woodWarm, x, DECK_Y - 0.13, bridgeZ);
    addPontoonAndTruss(deckEva, solidMetal, x - halfW, x + halfW, stairZEnd, zEnd, 0.0);

    // 码头入口亮眼电视综艺牌坊
    for (const sx of [-1, 1]) {
      const px = x + sx * (halfW + 0.42);
      solidMetal.addBox(0.42, 2.55, 0.42, PALETTE.steelGalv, px, topY + 1.27, zStart + 0.45);
      decorMetal.addBox(0.42, 2.8, 0.42, PALETTE.steelGalv, px, topY + 3.95, zStart + 0.45);
    }
    decorMetal.addBox(halfW * 2 + 1.6, 0.48, 0.48, PALETTE.royalBlue, x, topY + 5.2, zStart + 0.45);
    sponsorBkt.addPlane(halfW * 2 + 1.2, 1.55, 0xffffff, x, topY + 5.3, zStart + 0.78, 0, 0, 0, ATLAS_UV.title);
    sponsorBkt.addPlane(halfW * 2 + 1.2, 1.55, 0xffffff, x, topY + 5.3, zStart + 0.12, 0, Math.PI, 0, ATLAS_UV.title);
    chaseLedBkt.addBox(halfW * 2 + 1.6, 0.14, 0.14, PALETTE.wulingLime, x, topY + 6.15, zStart + 0.45);

    const stairLen = Math.hypot(stairZEnd - zStart, DECK_Y - topY);
    const stairPitch = Math.atan2(topY - DECK_Y, stairZEnd - zStart);
    for (const sx of [-1, 1]) {
      const rx = x + sx * (halfW - 0.08);
      railBkt.addBox(0.10, 0.12, stairLen, PALETTE.steelGalv, rx, (topY + DECK_Y) * 0.5 + 0.94, (zStart + stairZEnd) * 0.5, stairPitch, 0, 0);
      railBkt.addBox(0.10, 0.10, bridgeLen, PALETTE.steelGalv, rx, DECK_Y + 0.96, bridgeZ);
      railBkt.addBox(0.08, 0.08, bridgeLen, PALETTE.pvcWhite, rx, DECK_Y + 0.52, bridgeZ);
      for (let z = stairZEnd; z <= zEnd; z += 7.0) {
        railBkt.addBox(0.10, 0.98, 0.10, PALETTE.steelDark, rx, DECK_Y + 0.49, z);
        if (Math.round(z) % 14 === 0) {
          solidMetal.addCyl(0.16, 0.19, 0.48, 8, PALETTE.hazardYellow, rx + sx * 0.18, DECK_Y + 0.24, z);
          chaseLedBkt.addBox(0.16, 0.22, 0.16, PALETTE.sunYellow, rx, DECK_Y + 1.12, z);
        }
      }
    }
  }

  // =========================================================================
  // B. 宏大起点主舞台 (-426..-402)、14.5m 超级彩虹大拱门、超大 LED 屏、多人发光集结圈
  // =========================================================================
  {
    const sp = START_PLAZA;
    deckEva.addBox(sp.maxX - sp.minX, 0.30, sp.maxZ - sp.minZ, 0xf2f6fc, (sp.minX + sp.maxX) * 0.5, DECK_Y - 0.15, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, sp.minX, sp.maxX, sp.minZ, sp.maxZ, 0.0);

    // 宽幅多巴胺起跑红蓝渐变迎宾毯（直通单一宽幅超级赛道！）
    deckPvc.addBox(14.5, 0.05, 10.6, PALETTE.royalBlue, -409.8, DECK_Y + 0.025, Z_CENTER);
    deckPvc.addBox(14.0, 0.06, 6.2, PALETTE.skyBlue, -409.8, DECK_Y + 0.032, Z_CENTER);
    // 两侧亮黄指引边条
    chaseLedBkt.addBox(14.5, 0.08, 0.16, PALETTE.wulingLime, -409.8, DECK_Y + 0.07, Z_CENTER - 5.3);
    chaseLedBkt.addBox(14.5, 0.08, 0.16, PALETTE.wulingLime, -409.8, DECK_Y + 0.07, Z_CENTER + 5.3);

    // 2 座热身 Q 弹蹦跳垫
    for (const wp of sp.warmupPads) {
      deckPvc.addCyl(wp.r, wp.r * 1.08, wp.h, 16, PALETTE.bauhiniaPink, wp.x, DECK_Y + wp.h * 0.5, wp.z);
      deckPvc.addCyl(wp.r * 0.55, wp.r * 0.55, wp.h + 0.04, 14, PALETTE.wulingLime, wp.x, DECK_Y + wp.h * 0.5, wp.z);
    }

    // 起点舞台护栏（北侧留出栈桥口）
    railBkt.addBox(0.10, 0.98, sp.maxZ - sp.minZ, PALETTE.steelGalv, sp.minX + 0.08, DECK_Y + 0.49, Z_CENTER);
    railBkt.addBox(sp.maxX - sp.minX, 0.98, 0.10, PALETTE.steelGalv, (sp.minX + sp.maxX) * 0.5, DECK_Y + 0.49, sp.maxZ - 0.08);
    railBkt.addBox(16.9, 0.98, 0.10, PALETTE.steelGalv, (-419.1 + sp.maxX) * 0.5, DECK_Y + 0.49, sp.minZ + 0.08);

    // 30m 跨度、14.5m 高的顺滑 16 段充气彩虹大拱门
    const archX = -403.5;
    for (const sz of [-1, 1]) {
      const pz = Z_CENTER + sz * 13.6;
      solidPvc.addCyl(1.15, 1.38, 2.55, 14, sz < 0 ? PALETTE.royalBlue : PALETTE.bauhiniaPink, archX, DECK_Y + 1.275, pz);
      // 后角巨型彩绘风车图腾柱（西北角移至外缘不侵占 5.8m 北栈桥出口净宽）
      if (sz > 0) {
        solidPvc.addCyl(0.75, 0.92, 5.4, 12, PALETTE.sunYellow, -424.5, DECK_Y + 2.7, Z_CENTER + sz * 13.0);
        chaseLedBkt.addCyl(0.84, 0.84, 0.18, 12, PALETTE.wulingLime, -424.5, DECK_Y + 4.8, Z_CENTER + sz * 13.0);
      } else {
        solidPvc.addCyl(0.42, 0.52, 5.0, 12, PALETTE.coralRed, -425.45, DECK_Y + 2.5, Z_CENTER - 13.3);
        chaseLedBkt.addCyl(0.48, 0.48, 0.18, 12, PALETTE.wulingLime, -425.45, DECK_Y + 4.4, Z_CENTER - 13.3);
      }
    }

    // 北侧木栈桥出口龙门牌坊 + 地面发光引导箭标（让玩家在起点舞台一眼看清无遮挡返岸通道）
    {
      const exitX = PIER_CFG.x;
      const exitZ = sp.minZ + 0.25;
      for (const sx of [-1, 1]) {
        const px = exitX + sx * (PIER_CFG.halfW + 0.12);
        solidMetal.addBox(0.24, 2.55, 0.24, PALETTE.steelGalv, px, DECK_Y + 1.275, exitZ);
        decorMetal.addBox(0.24, 1.9, 0.24, PALETTE.steelGalv, px, DECK_Y + 3.5, exitZ);
      }
      decorMetal.addBox(PIER_CFG.halfW * 2 + 0.6, 0.34, 0.30, PALETTE.emeraldGo, exitX, DECK_Y + 4.45, exitZ);
      chaseLedBkt.addBox(PIER_CFG.halfW * 2 + 0.5, 0.12, 0.12, PALETTE.wulingLime, exitX, DECK_Y + 4.72, exitZ);
      // 地面发光引导箭标（起点安全区直指北侧栈桥出口）
      for (let gi = 0; gi < 3; gi++) {
        const gz = sp.minZ + 2.2 + gi * 3.0;
        chaseLedBkt.addBox(1.4, 0.04, 0.24, PALETTE.wulingLime, exitX - 0.52, DECK_Y + 0.04, gz, 0, 0.48, 0);
        chaseLedBkt.addBox(1.4, 0.04, 0.24, PALETTE.wulingLime, exitX + 0.52, DECK_Y + 0.04, gz, 0, -0.48, 0);
      }
    }
    addSmoothInflatableArch(
      decorPvc,
      chaseLedBkt,
      archX,
      Z_CENTER,
      27.4,
      0.0,
      14.2,
      1.05,
      [PALETTE.royalBlue, PALETTE.skyBlue, PALETTE.wulingLime, PALETTE.sunYellow, PALETTE.bauhiniaPink, PALETTE.coralRed],
      16
    );

    // 悬吊超大 11m 广播级 LED 直播主大屏框架 + F1 五灯起跑龙门横梁
    decorMetal.addBox(0.38, 3.05, 11.4, 0x0b1220, archX - 0.45, DECK_Y + 9.2, Z_CENTER);
    decorMetal.addBox(0.32, 0.52, 13.2, PALETTE.steelDark, START_PLAZA.startGateX, DECK_Y + 5.6, Z_CENTER);
    // 支撑龙门两侧外立柱（不挡中央起跑通道！）
    for (const sz of [-1, 1]) {
      solidMetal.addBox(0.34, 2.6, 0.34, PALETTE.steelDark, START_PLAZA.startGateX, DECK_Y + 1.3, Z_CENTER + sz * 6.5);
      decorMetal.addBox(0.34, 3.2, 0.34, PALETTE.steelDark, START_PLAZA.startGateX, DECK_Y + 4.2, Z_CENTER + sz * 6.5);
    }

    // 演播主持台（挪到北侧，不堵起跑中轴线！）
    const hp = sp.hostPos;
    solidPvc.addBox(1.8, 1.08, 3.2, PALETTE.royalBlue, hp.x, DECK_Y + 0.54, hp.z);
    solidPvc.addBox(1.95, 0.16, 3.35, PALETTE.pvcWhite, hp.x, DECK_Y + 1.12, hp.z);
    sponsorBkt.addPlane(2.9, 0.92, 0xffffff, hp.x + 0.92, DECK_Y + 0.56, hp.z, 0, Math.PI * 0.5, 0, ATLAS_UV.title);
    chaseLedBkt.addBox(0.10, 0.12, 3.3, PALETTE.wulingLime, hp.x + 0.96, DECK_Y + 1.04, hp.z);

    // 摇臂摄像机基座（西侧与 jibSpecs 对齐移至 x=-414.5，不挡栈桥出口）
    solidMetal.addCyl(0.65, 0.82, 1.80, 10, PALETTE.steelDark, -414.5, DECK_Y + 0.90, 602.5);
    solidMetal.addCyl(0.65, 0.82, 1.80, 10, PALETTE.steelDark, -171.2, FINISH_PODIUM.y + 0.90, 626.8);
  }

  // =========================================================================
  // C. Stage 1 五菱青柠涡轮飞跃跳台 (-370.5..-361.2, h: 1.25 -> 2.85m)
  // =========================================================================
  {
    const wr = STAGE1_CFG.wulingRamp;
    const segs = 8;
    const dxStep = (wr.maxX - wr.minX) / segs;
    for (let i = 0; i < segs; i++) {
      const x0 = wr.minX + i * dxStep;
      const x1 = x0 + dxStep;
      const h0 = sampleStage1RampH(x0);
      const h1 = sampleStage1RampH(x1);
      const hyp = Math.hypot(dxStep, h1 - h0) + 0.08;
      const ang = Math.atan2(h1 - h0, dxStep);
      const cx = (x0 + x1) * 0.5;
      const cy = hToY((h0 + h1) * 0.5);
      const isLaunch = x0 >= wr.launchMinX;
      deckPvc.addBox(hyp, 0.36, wr.halfW * 2, isLaunch ? PALETTE.wulingLime : PALETTE.royalBlue, cx, cy - 0.18, Z_CENTER, 0, 0, ang);
      // 居中五菱青柠发光加速芯
      deckPvc.addBox(hyp, 0.06, 2.8, PALETTE.wulingLime, cx, cy + 0.03, Z_CENTER, 0, 0, ang);
      // 两侧饱满红黄充气护舷
      for (const side of [-1, 1]) {
        decorPvc.addBox(hyp, 0.42, 0.44, side < 0 ? PALETTE.coralRed : PALETTE.sunYellow, cx, cy + 0.14, Z_CENTER + side * (wr.halfW + 0.18), 0, 0, ang);
        chaseLedBkt.addBox(hyp, 0.10, 0.10, PALETTE.wulingLime, cx, cy + 0.38, Z_CENTER + side * (wr.halfW + 0.18), 0, 0, ang);
      }
    }
    addPontoonAndTruss(deckEva, solidMetal, wr.minX, wr.maxX, Z_CENTER - wr.halfW, Z_CENTER + wr.halfW, wr.hStart);
    // 飞跃跳台顶部炫酷霓虹起飞门框
    for (const side of [-1, 1]) {
      solidMetal.addBox(0.32, 2.55, 0.32, PALETTE.steelGalv, wr.maxX - 0.4, hToY(wr.hEnd) + 1.27, Z_CENTER + side * (wr.halfW + 0.45));
      decorMetal.addBox(0.32, 2.8, 0.32, PALETTE.steelGalv, wr.maxX - 0.4, hToY(wr.hEnd) + 3.9, Z_CENTER + side * (wr.halfW + 0.45));
    }
    decorMetal.addBox(0.45, 0.45, wr.halfW * 2 + 1.4, PALETTE.wulingLime, wr.maxX - 0.4, hToY(wr.hEnd) + 5.3, Z_CENTER);
    chaseLedBkt.addBox(0.22, 0.22, wr.halfW * 2 + 1.2, PALETTE.wulingLime, wr.maxX - 0.65, hToY(wr.hEnd) + 5.3, Z_CENTER);
  }

  // =========================================================================
  // D. Stage 2 巨型螺蛳粉旋转碗外围拳击机箱墙 + 巨型跨空筷子造型拱架
  // =========================================================================
  {
    for (const bw of STAGE2_CFG.boxingWalls) {
      const len = bw.maxX - bw.minX;
      const cx = (bw.minX + bw.maxX) * 0.5;
      const h = bw.hTop - bw.hBase;
      solidMetal.addBox(len, h, 1.1, PALETTE.steelDark, cx, hToY(bw.hBase) + h * 0.5, bw.zWall);
      addPontoonAndTruss(deckEva, solidMetal, bw.minX, bw.maxX, bw.zWall - 1.0, bw.zWall + 1.0, bw.hBase);
      const faceDir = -bw.side;
      sponsorBkt.addPlane(len - 0.4, 0.65, 0xffffff, cx, hToY(bw.hTop) - 0.38, bw.zWall + faceDir * 0.58, 0, faceDir > 0 ? 0 : Math.PI, 0, ATLAS_UV.hazard);
      chaseLedBkt.addBox(len, 0.14, 0.14, PALETTE.coralRed, cx, hToY(bw.hTop) + 0.08, bw.zWall + faceDir * 0.52);
    }

    // 柳州视觉奇观：一对 18m 长巨型交叉红木大筷子斜跨在第 1 座螺蛳粉大碗上空！
    const b0 = STAGE2_CFG.bowls[0];
    decorPvc.addCyl(0.22, 0.38, 17.5, 10, 0xb91c1c, b0.x - 1.2, hToY(7.8), Z_CENTER, Math.PI * 0.36, 0.18, 0.22);
    decorPvc.addCyl(0.22, 0.38, 17.5, 10, 0x991b1b, b0.x + 1.0, hToY(8.4), Z_CENTER, Math.PI * 0.32, -0.15, -0.18);
    // 筷子金箍装饰
    decorPvc.addCyl(0.39, 0.40, 0.7, 10, PALETTE.goldBright, b0.x - 2.2, hToY(10.8), Z_CENTER + 4.4, Math.PI * 0.36, 0.18, 0.22);
    decorPvc.addCyl(0.39, 0.40, 0.7, 10, PALETTE.goldBright, b0.x + 1.9, hToY(11.3), Z_CENTER + 4.0, Math.PI * 0.32, -0.15, -0.18);
  }

  // =========================================================================
  // E. CP1 & CP2 宽幅安全岛 + 彩色充气拱门
  // =========================================================================
  for (const cp of CHECKPOINTS) {
    const len = cp.maxX - cp.minX;
    const yTop = hToY(cp.h);
    deckEva.addBox(len, 0.30, cp.halfW * 2, PALETTE.pvcWhite, cp.centerX, yTop - 0.15, Z_CENTER);
    deckPvc.addBox(len - 0.5, 0.06, cp.halfW * 1.85, cp.index === 0 ? PALETTE.mintAqua : PALETTE.skyBlue, cp.centerX, yTop + 0.03, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, cp.minX, cp.maxX, Z_CENTER - cp.halfW, Z_CENTER + cp.halfW, cp.h);

    if (cp.hasBoostStrip) {
      const blen = cp.boostMaxX - cp.boostMinX;
      const bcx = (cp.boostMinX + cp.boostMaxX) * 0.5;
      deckPvc.addBox(blen, 0.08, 4.2, PALETTE.wulingLime, bcx, yTop + 0.04, Z_CENTER);
      chaseLedBkt.addBox(blen, 0.10, 0.14, PALETTE.wulingLime, bcx, yTop + 0.10, Z_CENTER - 2.15);
      chaseLedBkt.addBox(blen, 0.10, 0.14, PALETTE.wulingLime, bcx, yTop + 0.10, Z_CENTER + 2.15);
    }

    for (const sz of [-1, 1]) {
      solidPvc.addCyl(0.68, 0.84, 2.55, 12, cp.index === 0 ? PALETTE.mintAqua : PALETTE.wulingLime, cp.centerX, yTop + 1.27, Z_CENTER + sz * (cp.halfW + 1.1));
    }
    addSmoothInflatableArch(
      decorPvc,
      chaseLedBkt,
      cp.centerX,
      Z_CENTER,
      cp.halfW * 2 + 2.2,
      cp.h,
      7.4,
      0.66,
      cp.index === 0 ? [PALETTE.mintAqua, PALETTE.pvcWhite, PALETTE.sunYellow] : [PALETTE.wulingLime, PALETTE.skyBlue, PALETTE.bauhiniaPink],
      14
    );
    sponsorBkt.addPlane(7.2, 1.45, 0xffffff, cp.centerX - 0.45, yTop + 6.1, Z_CENTER, 0, -Math.PI * 0.5, 0, ATLAS_UV.sponsor);
  }

  // =========================================================================
  // F. Stage 3 9.6m 超宽大风车跑步机跑道 + 爆辣糖果滚筒轴承塔 + 双水炮塔
  // =========================================================================
  {
    const rw = STAGE3_CFG.runway;
    const len = rw.maxX - rw.minX;
    const cx = (rw.minX + rw.maxX) * 0.5;
    const midY = hToY((rw.hStart + rw.hEnd) * 0.5);
    const slope = Math.atan2(rw.hEnd - rw.hStart, len);
    const hyp = Math.hypot(len, rw.hEnd - rw.hStart);

    deckEva.addBox(hyp, 0.38, rw.halfW * 2 + 0.5, PALETTE.steelDark, cx, midY - 0.21, Z_CENTER, 0, 0, slope);
    addPontoonAndTruss(deckEva, solidMetal, rw.minX, rw.maxX, Z_CENTER - rw.halfW, Z_CENTER + rw.halfW, rw.hStart);

    // 履带顶面 (dedicated runwayBeltMat)
    const beltGeo = new THREE.BoxGeometry(hyp, 0.08, rw.halfW * 1.92);
    _tmpMat4.compose(new THREE.Vector3(cx, midY - 0.01, Z_CENTER), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, slope)), new THREE.Vector3(1, 1, 1));
    beltGeo.applyMatrix4(_tmpMat4);
    const beltMesh = new THREE.Mesh(beltGeo, mats.runwayBeltMat);
    beltMesh.name = 'RiverRush_Stage3RunwayBelt';
    beltMesh.receiveShadow = true;
    beltMesh.userData.obstacle = false;
    walkableDecks.add(beltMesh);

    // 两侧亮色饱满充气防撞护管 (thinRailings)
    for (const side of [-1, 1]) {
      const rz = Z_CENTER + side * rw.railHalfW;
      railBkt.addBox(hyp, 0.42, 0.36, side < 0 ? PALETTE.skyBlue : PALETTE.bauhiniaPink, cx, midY + 0.28, rz, 0, 0, slope);
      chaseLedBkt.addBox(hyp, 0.10, 0.10, PALETTE.sunYellow, cx, midY + 0.54, rz, 0, 0, slope);
    }

    // 高扫胸大风车悬吊高架钢门框
    const hs = STAGE3_CFG.sweepers[1];
    const hsDeckY = hToY(rw.hStart + ((hs.x - rw.minX) / len) * (rw.hEnd - rw.hStart));
    for (const side of [-1, 1]) {
      solidMetal.addBox(0.32, 2.55, 0.32, PALETTE.steelGalv, hs.x, hsDeckY + 1.27, Z_CENTER + side * (rw.halfW + 0.55));
      decorMetal.addBox(0.32, 1.4, 0.32, PALETTE.steelGalv, hs.x, hsDeckY + 3.2, Z_CENTER + side * (rw.halfW + 0.55));
    }
    decorMetal.addBox(0.42, 0.38, rw.halfW * 2 + 1.5, PALETTE.hazardYellow, hs.x, hsDeckY + 3.9, Z_CENTER);

    // 3 根超宽爆辣糖果滚筒轴承钢塔
    for (const rl of STAGE3_CFG.rollers) {
      const cy = hToY(rl.hTop) - rl.r;
      const towerH = cy - WATER_Y + 1.5;
      for (const side of [-1, 1]) {
        const tz = Z_CENTER + side * (rl.halfLenZ + 0.45);
        solidMetal.addBox(0.55, towerH, 0.52, PALETTE.steelGalv, rl.x, WATER_Y + towerH * 0.5, tz);
        deckEva.addBox(1.8, 0.58, 1.5, PALETTE.pontoonDark, rl.x, WATER_Y + 0.06, tz);
      }
      decorMetal.addCyl(0.08, 0.08, rl.halfLenZ * 2 + 1.2, 8, PALETTE.waterCyan, rl.x, hToY(rl.hTop) + 3.1, Z_CENTER, Math.PI * 0.5, 0, 0);
    }

    // 两侧高压水炮高塔基座 (staticSolids)
    for (const cn of STAGE3_CFG.cannons) {
      const th = hToY(cn.nozzleH) - WATER_Y - 0.3;
      solidMetal.addCyl(0.68, 0.88, th, 10, PALETTE.steelDark, cn.x, WATER_Y + th * 0.5, cn.z);
      deckEva.addCyl(1.45, 1.55, 0.65, 10, PALETTE.pontoonDark, cn.x, WATER_Y + 0.10, cn.z);
      chaseLedBkt.addCyl(0.75, 0.75, 0.14, 10, PALETTE.waterCyan, cn.x, hToY(cn.nozzleH) - 0.65, cn.z);
    }
  }

  // =========================================================================
  // G. Stage 4 冲天弹跳塔 + 8.6m 超级高空栈道 + 20m S型过山车水滑梯
  // =========================================================================
  {
    const s4 = STAGE4_CFG;
    // 巨型弹簧蹦床底座浮台
    const tr = s4.trampoline;
    deckEva.addCyl(tr.r + 0.65, tr.r + 0.82, 0.78, 16, PALETTE.pontoonDark, tr.x, WATER_Y + 0.18, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, tr.x - tr.r, tr.x + tr.r, Z_CENTER - tr.r, Z_CENTER + tr.r, tr.h - 0.15);

    // 8.6m 高空全景天桥栈道 + 13.6m 辣椒沙包巨型钢塔门架！
    const sw = s4.skywalk;
    const swLen = sw.maxX - sw.minX;
    const swCx = (sw.minX + sw.maxX) * 0.5;
    const swY = hToY(sw.h);
    deckEva.addBox(swLen, 0.38, sw.halfW * 2, PALETTE.pvcWhite, swCx, swY - 0.19, Z_CENTER);
    deckPvc.addBox(swLen - 0.6, 0.06, sw.halfW * 1.75, PALETTE.skyBlue, swCx, swY + 0.03, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, sw.minX, sw.maxX, Z_CENTER - sw.halfW, Z_CENTER + sw.halfW, sw.h);

    // 高空安全透明感拉索护栏 (thinRailings)
    for (const side of [-1, 1]) {
      const rz = Z_CENTER + side * (sw.halfW + 0.06);
      railBkt.addBox(swLen, 0.12, 0.10, PALETTE.hazardYellow, swCx, swY + 1.0, rz);
      railBkt.addBox(swLen, 0.08, 0.08, PALETTE.pvcWhite, swCx, swY + 0.52, rz);
      chaseLedBkt.addBox(swLen, 0.12, 0.12, PALETTE.wulingLime, swCx, swY - 0.25, rz);
      for (let px = sw.minX + 0.4; px <= sw.maxX - 0.2; px += 3.4) {
        railBkt.addBox(0.12, 1.04, 0.12, PALETTE.steelDark, px, swY + 0.52, rz);
      }
      // 3 座 13.6m 沙包高空桁架柱
      for (const bg of s4.pendulumBags) {
        const legTopY = hToY(bg.pivotH);
        solidMetal.addBox(0.32, 2.3, 0.32, PALETTE.steelGalv, bg.x, swY + 1.15, Z_CENTER + side * (sw.halfW + 0.36));
        decorMetal.addBox(0.32, legTopY - (swY + 2.3), 0.32, PALETTE.steelGalv, bg.x, (legTopY + swY + 2.3) * 0.5, Z_CENTER + side * (sw.halfW + 0.36));
      }
    }
    for (const bg of s4.pendulumBags) {
      decorMetal.addBox(0.42, 0.40, sw.halfW * 2 + 1.2, PALETTE.coralRed, bg.x, hToY(bg.pivotH), Z_CENTER);
      chaseLedBkt.addBox(0.18, 0.18, sw.halfW * 2 + 1.0, PALETTE.sunYellow, bg.x - 0.24, hToY(bg.pivotH), Z_CENTER);
    }

    // 20m S 型水上过山车俯冲滑梯 (+8.6m -> +1.6m) + 5 道炫酷发光穿越拱环！
    const hs = s4.hydroSlide;
    const segs = 14;
    const dx = (hs.maxX - hs.minX) / segs;
    for (let i = 0; i < segs; i++) {
      const x0 = hs.minX + i * dx;
      const x1 = x0 + dx;
      const h0 = sampleStage4SlideH(x0);
      const h1 = sampleStage4SlideH(x1);
      const hyp = Math.hypot(dx, h1 - h0) + 0.12;
      const ang = Math.atan2(h1 - h0, dx);
      const mx = (x0 + x1) * 0.5;
      const my = hToY((h0 + h1) * 0.5);
      deckPvc.addBox(hyp, 0.28, hs.halfW * 2, i % 2 === 0 ? PALETTE.skyBlue : PALETTE.mintAqua, mx, my - 0.14, Z_CENTER, 0, 0, ang);
      for (const side of [-1, 1]) {
        deckPvc.addBox(hyp, 0.68, 0.48, side < 0 ? PALETTE.bauhiniaPink : PALETTE.sunYellow, mx, my + 0.24, Z_CENTER + side * (hs.halfW + 0.18), 0, 0, ang);
      }
      if (i % 3 === 1) {
        const colH = my - WATER_Y - 0.2;
        for (const side of [-1, 1]) {
          solidMetal.addBox(0.28, colH, 0.28, PALETTE.steelGalv, mx, WATER_Y + colH * 0.5, Z_CENTER + side * (hs.halfW - 0.2));
        }
        // 滑道上方发光彩虹加速光圈！
        decorPvc.add(new THREE.TorusGeometry(hs.halfW + 0.55, 0.24, 8, 18, Math.PI), i % 2 === 0 ? PALETTE.wulingLime : PALETTE.sunYellow, mx, my + 0.35, Z_CENTER, 0, Math.PI * 0.5, 0);
        chaseLedBkt.add(new THREE.TorusGeometry(hs.halfW + 0.30, 0.08, 6, 16, Math.PI), PALETTE.wulingLime, mx, my + 0.35, Z_CENTER, 0, Math.PI * 0.5, 0);
      }
    }
    deckEva.addBox(hs.maxX - hs.minX, 0.68, hs.halfW * 2, PALETTE.pontoonDark, (hs.minX + hs.maxX) * 0.5, WATER_Y + 0.06, Z_CENTER);

    // 滑梯表面动态奔涌流动水膜 Shader
    const slideWaterGeo = makeCurvedWaterSheetGeo(hs.minX, hs.maxX, hs.halfW - 0.15, sampleStage4SlideH, 0.08, 14);
    const slideWaterMesh = new THREE.Mesh(slideWaterGeo, mats.hydroSlideWaterMat);
    slideWaterMesh.name = 'RiverRush_Stage4SlideWater';
    slideWaterMesh.userData.obstacle = false;
    slideWaterMesh.userData.skipAnimeOutline = true;
    walkableDecks.add(slideWaterMesh);
  }

  // =========================================================================
  // H. Stage 5 终极弧形瀑布英雄墙 (+1.6m -> +9.2m) & 22m 黄金胜利撞钟巨塔！
  // =========================================================================
  {
    const s5 = STAGE5_CFG;
    const ap = s5.approachDeck;
    deckEva.addBox(ap.maxX - ap.minX, 0.30, ap.halfW * 2, PALETTE.pvcWhite, (ap.minX + ap.maxX) * 0.5, hToY(ap.h) - 0.15, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, ap.minX, ap.maxX, Z_CENTER - ap.halfW, Z_CENTER + ap.halfW, ap.h);
    const bLen = ap.boostMaxX - ap.boostMinX;
    deckPvc.addBox(bLen, 0.06, 4.4, PALETTE.wulingLime, (ap.boostMinX + ap.boostMaxX) * 0.5, hToY(ap.h) + 0.03, Z_CENTER);

    // 14 段光滑指数上翘弧面 Warped Hero Wall (+1.6m -> +9.2m！)
    const rm = s5.ramp;
    const segs = 14;
    const dx = (rm.maxX - rm.minX) / segs;
    for (let i = 0; i < segs; i++) {
      const x0 = rm.minX + i * dx;
      const x1 = x0 + dx;
      const h0 = sampleStage5RampH(x0);
      const h1 = sampleStage5RampH(x1);
      const hyp = Math.hypot(dx, h1 - h0) + 0.12;
      const ang = Math.atan2(h1 - h0, dx);
      const mx = (x0 + x1) * 0.5;
      const my = hToY((h0 + h1) * 0.5);

      deckPvc.addBox(hyp, 0.36, rm.halfW * 2, PALETTE.royalBlue, mx, my - 0.18, Z_CENTER, 0, 0, ang);
      // 中央黄金防滑助攀条
      deckPvc.addBox(hyp, 0.06, rm.gripStripHalfW * 2, PALETTE.sunYellow, mx, my + 0.025, Z_CENTER, 0, 0, ang);
      // 两侧阶梯防滑攀爬护帮条
      for (const side of [-1, 1]) {
        deckPvc.addBox(hyp, 0.10, rm.sideStepWidth, PALETTE.pvcWhite, mx, my + 0.04, Z_CENTER + side * (rm.halfW - rm.sideStepWidth * 0.5), 0, 0, ang);
        chaseLedBkt.addBox(hyp, 0.14, 0.14, side < 0 ? PALETTE.coralRed : PALETTE.wulingLime, mx, my + 0.12, Z_CENTER + side * (rm.halfW + 0.08), 0, 0, ang);
      }

      if (i % 2 === 1) {
        const colH = my - WATER_Y - 0.15;
        for (const side of [-1, 1]) {
          solidMetal.addBox(0.32, colH, 0.32, PALETTE.steelGalv, mx, WATER_Y + colH * 0.5, Z_CENTER + side * (rm.halfW - 0.25));
        }
      }
    }
    deckEva.addBox(rm.maxX - rm.minX, 0.72, rm.halfW * 2, PALETTE.pontoonDark, (rm.minX + rm.maxX) * 0.5, WATER_Y + 0.06, Z_CENTER);

    // 坡顶高压冲水闸槽（悬空净高 > 3.2m -> overheadDecor）
    decorMetal.addBox(0.85, 0.62, rm.halfW * 2 + 1.2, PALETTE.steelGalv, rm.maxX - 0.35, hToY(rm.hEnd) + 3.4, Z_CENTER);
    for (const side of [-1, 1]) {
      solidMetal.addBox(0.32, 2.4, 0.32, PALETTE.steelGalv, rm.maxX - 0.35, hToY(rm.hEnd) + 1.2, Z_CENTER + side * (rm.halfW + 0.45));
      decorMetal.addBox(0.32, 1.3, 0.32, PALETTE.steelGalv, rm.maxX - 0.35, hToY(rm.hEnd) + 2.95, Z_CENTER + side * (rm.halfW + 0.45));
    }

    // 22m 黄金胜利撞钟巨塔（红金双塔龙门 + 巨型发光胜利星冠，全场最震撼地标！）
    const bx = s5.bell.x;
    const topY = hToY(s5.bell.gantryTopH); // +15.8m above deck -> +16.45m above water!
    const towerBaseY = WATER_Y;
    for (const side of [-1, 1]) {
      const tz = Z_CENTER + side * 6.4;
      const colH = topY - towerBaseY;
      // 粗壮红金钢塔柱直通水面浮台
      solidMetal.addBox(0.75, colH * 0.55, 0.75, PALETTE.coralRed, bx, towerBaseY + colH * 0.275, tz);
      decorMetal.addBox(0.75, colH * 0.48, 0.75, PALETTE.coralRed, bx, towerBaseY + colH * 0.76, tz);
      chaseLedBkt.addBox(0.20, colH * 0.85, 0.20, PALETTE.goldBright, bx - 0.42, towerBaseY + colH * 0.55, tz);
      // 塔顶黄金奖杯火炬尖塔 (+4.5m -> 顶高直逼 22m！)
      decorMetal.addCyl(0.18, 0.65, 4.6, 8, PALETTE.bronzeGold, bx, topY + 2.3, tz);
      chaseLedBkt.add(new THREE.OctahedronGeometry(0.65, 0), PALETTE.goldBright, bx, topY + 4.8, tz);
    }
    // 顶部横梁 + 巨型冠军金星冠
    decorMetal.addBox(0.85, 0.78, 14.2, PALETTE.bronzeGold, bx, topY, Z_CENTER);
    chaseLedBkt.addBox(0.24, 0.24, 13.8, PALETTE.goldBright, bx - 0.48, topY, Z_CENTER);
    decorPvc.add(new THREE.OctahedronGeometry(1.45, 0), PALETTE.goldBright, bx, topY + 1.85, Z_CENTER, 0, 0, Math.PI * 0.25);
    sponsorBkt.addPlane(10.8, 1.95, 0xffffff, bx - 0.55, topY + 1.4, Z_CENTER, 0, -Math.PI * 0.5, 0, ATLAS_UV.title);
  }

  // =========================================================================
  // I. 终点双层荣耀主舞台：拍钟落地台 (+8.6m) → 红毯荣耀滑道 → 冠军大冰箱广场 (+5.2m)
  // =========================================================================
  {
    const fp = FINISH_PODIUM;
    // 上层拍钟落地平台 (-187.4..-183.2, h=+8.6m)
    const blLen = fp.bellLandingMaxX - fp.bellLandingMinX;
    const blCx = (fp.bellLandingMinX + fp.bellLandingMaxX) * 0.5;
    deckEva.addBox(blLen, 0.36, 10.6, PALETTE.pvcWhite, blCx, hToY(fp.bellLandingH) - 0.18, Z_CENTER);
    deckPvc.addBox(blLen - 0.4, 0.06, 6.4, PALETTE.ribbonCrimson, blCx, hToY(fp.bellLandingH) + 0.03, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, fp.bellLandingMinX, fp.bellLandingMaxX, Z_CENTER - 5.3, Z_CENTER + 5.3, fp.bellLandingH);

    // 红毯荣耀连接斜坡 (-183.2..-180.4, h: +8.6m -> +5.2m)
    const vdLen = fp.victoryDropMaxX - fp.victoryDropMinX;
    const vdDh = fp.h - fp.bellLandingH;
    const vdHyp = Math.hypot(vdLen, vdDh) + 0.12;
    const vdAng = Math.atan2(vdDh, vdLen);
    const vdCx = (fp.victoryDropMinX + fp.victoryDropMaxX) * 0.5;
    const vdCy = hToY(sampleVictoryDropH(vdCx));
    deckPvc.addBox(vdHyp, 0.30, 8.2, PALETTE.ribbonCrimson, vdCx, vdCy - 0.15, Z_CENTER, 0, 0, vdAng);
    deckPvc.addBox(vdHyp, 0.06, 1.2, PALETTE.goldBright, vdCx, vdCy + 0.02, Z_CENTER - 3.6, 0, 0, vdAng);
    deckPvc.addBox(vdHyp, 0.06, 1.2, PALETTE.goldBright, vdCx, vdCy + 0.02, Z_CENTER + 3.6, 0, 0, vdAng);

    // 下层宏大冠军大冰箱主舞台 (-180.4..-168.0, z: 601..629, h=+5.2m, y=+0.85m)
    const lenX = fp.maxX - fp.minX;
    const lenZ = fp.maxZ - fp.minZ;
    const cx = (fp.minX + fp.maxX) * 0.5;
    deckEva.addBox(lenX, 0.38, lenZ, 0xf4f7fc, cx, fp.y - 0.19, Z_CENTER);
    deckPvc.addBox(lenX - 1.0, 0.05, lenZ - 1.0, 0x162032, cx, fp.y + 0.025, Z_CENTER);
    deckPvc.addBox(lenX - 1.6, 0.07, 5.4, PALETTE.ribbonCrimson, cx, fp.y + 0.04, Z_CENTER);
    addPontoonAndTruss(deckEva, solidMetal, fp.minX, fp.maxX, fp.minZ, fp.maxZ, fp.h);

    // 1-2-3 冠亚季军领奖台（供单人/好友站台合影！）
    const ps = fp.podiumStepsPos;
    deckPvc.addBox(2.0, 0.76, 2.2, PALETTE.bronzeGold, ps.x, fp.y + 0.38, ps.z);
    deckPvc.addBox(1.8, 0.52, 2.0, 0xcbd5e1, ps.x, fp.y + 0.26, ps.z - 2.2);
    deckPvc.addBox(1.8, 0.36, 2.0, 0xd97706, ps.x, fp.y + 0.18, ps.z + 2.2);

    // 冠军大冰箱实心圆台基座 (staticSolids, obstacle=true，与 verify-collision.mjs 探针对齐！)
    const fr = fp.fridge;
    solidPvc.addCyl(fr.plinthRadius, fr.plinthRadius + 0.16, fr.plinthH, 20, 0x1e293b, fr.x, fp.y + fr.plinthH * 0.5, fr.z);

    // 领奖台黄金围栏 (thinRailings，南侧留出螺旋水滑梯入口)
    railBkt.addBox(0.12, 1.04, lenZ, PALETTE.bronzeGold, fp.maxX - 0.1, fp.y + 0.52, Z_CENTER);
    railBkt.addBox(lenX, 1.04, 0.12, PALETTE.bronzeGold, cx, fp.y + 0.52, fp.minZ + 0.1);
    railBkt.addBox(5.4, 1.04, 0.12, PALETTE.bronzeGold, fp.minX + 2.7, fp.y + 0.52, fp.maxZ - 0.1);
    railBkt.addBox(3.6, 1.04, 0.12, PALETTE.bronzeGold, fp.maxX - 1.8, fp.y + 0.52, fp.maxZ - 0.1);
    chaseLedBkt.addBox(0.14, 0.14, lenZ, PALETTE.goldBright, fp.maxX - 0.1, fp.y + 1.08, Z_CENTER);

    // 终点巨型黄金胜利充气大拱门 + 风车柱
    const fArchX = -169.5;
    for (const sz of [-1, 1]) {
      solidPvc.addCyl(1.0, 1.2, 2.55, 14, PALETTE.bronzeGold, fArchX, fp.y + 1.275, Z_CENTER + sz * 12.8);
      solidPvc.addCyl(0.55, 0.72, 5.2, 10, PALETTE.coralRed, -169.0, fp.y + 2.6, Z_CENTER + sz * 13.0);
    }
    addSmoothInflatableArch(
      decorPvc,
      chaseLedBkt,
      fArchX,
      Z_CENTER,
      25.6,
      fp.h,
      10.8,
      0.92,
      [PALETTE.bronzeGold, PALETTE.goldBright, PALETTE.pvcWhite, PALETTE.ribbonCrimson],
      16
    );
    sponsorBkt.addPlane(11.0, 1.95, 0xffffff, fArchX - 0.9, fp.y + 7.4, Z_CENTER, 0, -Math.PI * 0.5, 0, ATLAS_UV.sponsor);

    // 南侧螺旋回程水上大滑梯
    const rs = fp.returnSlide;
    const steps = 16;
    const slideGlassGeos = [];
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const ang0 = -Math.PI * 0.45 + t0 * Math.PI * 1.42;
      const ang1 = -Math.PI * 0.45 + t1 * Math.PI * 1.42;
      const p0x = rs.centerX + Math.cos(ang0) * rs.radius;
      const p0z = rs.centerZ + Math.sin(ang0) * rs.radius;
      const p0y = hToY(rs.entryH + (rs.exitH - rs.entryH) * t0);
      const p1x = rs.centerX + Math.cos(ang1) * rs.radius;
      const p1z = rs.centerZ + Math.sin(ang1) * rs.radius;
      const p1y = hToY(rs.entryH + (rs.exitH - rs.entryH) * t1);

      const ddx = p1x - p0x;
      const ddy = p1y - p0y;
      const ddz = p1z - p0z;
      const segLen = Math.hypot(ddx, ddy, ddz) + 0.16;
      const yaw = Math.atan2(ddx, ddz);
      const pitch = -Math.atan2(ddy, Math.hypot(ddx, ddz));
      const mx = (p0x + p1x) * 0.5;
      const my = (p0y + p1y) * 0.5;
      const mz = (p0z + p1z) * 0.5;

      deckPvc.addBox(2.05, 0.20, segLen, i % 2 === 0 ? PALETTE.skyBlue : PALETTE.sunYellow, mx, my - 0.10, mz, pitch, yaw, 0);
      const archCap = new THREE.BoxGeometry(2.12, 0.56, segLen);
      _tmpMat4.compose(new THREE.Vector3(mx, my + 0.36, mz), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0)), new THREE.Vector3(1, 1, 1));
      archCap.applyMatrix4(_tmpMat4);
      slideGlassGeos.push(archCap);

      if (i % 4 === 2) {
        const sh = my - WATER_Y;
        solidMetal.addBox(0.26, sh, 0.26, PALETTE.steelGalv, mx, WATER_Y + sh * 0.5, mz);
      }
    }
    deckEva.addBox(4.0, 0.28, 4.0, PALETTE.pvcWhite, rs.exitX, hToY(rs.exitH) - 0.14, rs.exitZ);
    deckEva.addBox(4.2, 0.58, 4.2, PALETTE.pontoonDark, rs.exitX, WATER_Y + 0.06, rs.exitZ);

    const mergedSlideGlass = mergeGeometries(slideGlassGeos, false);
    for (const g of slideGlassGeos) g.dispose();
    const slideCanopyMesh = new THREE.Mesh(mergedSlideGlass, mats.slideGlassMat);
    slideCanopyMesh.name = 'RiverRush_ReturnSlideCanopy';
    slideCanopyMesh.userData.obstacle = false; // collision-allow-passthrough: open waterslide canopy
    slideCanopyMesh.userData.skipAnimeOutline = true;
    walkableDecks.add(slideCanopyMesh);
  }

  // =========================================================================
  // J. 4 对大型 5 阶环抱式观众看台 + 彩旗飘带 + 水线浮标链
  // =========================================================================
  for (let gIdx = 0; gIdx < GRANDSTAND_ANCHORS.length; gIdx++) {
    const gs = GRANDSTAND_ANCHORS[gIdx];
    for (const side of [-1, 1]) {
      const gsX = side < 0 && Number.isFinite(gs.northX) ? gs.northX : gs.x;
      const gsW = side < 0 && Number.isFinite(gs.northWidth) ? gs.northWidth : gs.width;
      const zCenter = side < 0 ? GRANDSTAND_Z_NORTH : GRANDSTAND_Z_SOUTH;
      const accent = side < 0 ? PALETTE.royalBlue : PALETTE.bauhiniaPink;
      const sailCol = gIdx % 2 === 0 ? accent : PALETTE.sunYellow;

      // 宽厚双浮船底座 + 高背板
      solidMetal.addBox(gsW, 0.92, 5.2, PALETTE.pontoonDark, gsX, WATER_Y + 0.46, zCenter);
      solidMetal.addBox(gsW, 3.85, 0.28, PALETTE.steelDark, gsX, DECK_Y + 2.35, zCenter + side * 2.55);
      // 5 阶看台踏步
      for (let r = 0; r < 5; r++) {
        deckEva.addBox(gsW - 0.4, 0.26, 0.92, 0xe2e8f0, gsX, DECK_Y + 0.62 + r * 0.66, zCenter + side * (r * 0.86 - 1.65));
      }
      sponsorBkt.addPlane(gsW - 0.6, 1.08, 0xffffff, gsX, DECK_Y + 0.56, zCenter - side * 2.62, 0, side < 0 ? 0 : Math.PI, 0, ATLAS_UV.sponsor);
      // 巨型遮阳帆顶棚立柱 + 流线波浪棚顶
      for (const ex of [-1, 0, 1]) {
        const px = gsX + ex * (gsW * 0.46);
        solidMetal.addBox(0.22, 2.55, 0.22, PALETTE.steelGalv, px, DECK_Y + 1.27, zCenter + side * 2.38);
        decorMetal.addBox(0.22, 4.1, 0.22, PALETTE.steelGalv, px, DECK_Y + 4.55, zCenter + side * 2.38);
      }
      decorPvc.addBox(gsW + 1.0, 0.16, 5.6, sailCol, gsX, DECK_Y + 6.4, zCenter + side * 0.2, side * -0.18, 0, 0);
      chaseLedBkt.addBox(gsW + 0.4, 0.14, 0.14, sailCol, gsX, DECK_Y + 5.9, zCenter - side * 2.55);
    }
  }

  // 外缘大号多彩浮标链 + 节日刀旗
  const buoyColors = [PALETTE.coralRed, PALETTE.pvcWhite, PALETTE.sunYellow, PALETTE.skyBlue];
  for (const bz of [BUOY_Z_NORTH, BUOY_Z_SOUTH]) {
    let idx = 0;
    for (let bx = -420; bx <= -172; bx += 6.5) {
      decorPvc.add(new THREE.SphereGeometry(0.36, 8, 6), buoyColors[idx % buoyColors.length], bx, WATER_Y + 0.10, bz);
      idx++;
    }
  }

  // =========================================================================
  // K. 合批生成严格分材质、带真实投影的 4 碰撞桶网格
  // =========================================================================
  const mSolidPvc = solidPvc.buildMesh('RiverRush_StaticSolids_PVC', mats.pvcGlossMat, { obstacle: true, castShadow: true });
  const mSolidMetal = solidMetal.buildMesh('RiverRush_StaticSolids_Metal', mats.steelTrussMat, { obstacle: true, castShadow: true });
  if (mSolidPvc) staticSolids.add(mSolidPvc);
  if (mSolidMetal) staticSolids.add(mSolidMetal);

  const fridge = buildHeroChampionFridge(mats);
  staticSolids.add(fridge.group);

  const mRail = railBkt.buildMesh('RiverRush_ThinRailings_Merged', mats.pvcGlossMat, {
    obstacle: true,
    isThinBarrier: true,
    castShadow: false,
  });
  if (mRail) thinRailings.add(mRail);

  const mDeckEva = deckEva.buildMesh('RiverRush_WalkableDecks_EVA', mats.rubberDeckMat, { obstacle: false, castShadow: true });
  const mDeckPvc = deckPvc.buildMesh('RiverRush_WalkableDecks_PVC', mats.pvcGlossMat, { obstacle: false, castShadow: true });
  if (mDeckEva) walkableDecks.add(mDeckEva);
  if (mDeckPvc) walkableDecks.add(mDeckPvc);

  const mDecorPvc = decorPvc.buildMesh('RiverRush_OverheadDecor_PVC', mats.pvcGlossMat, { obstacle: false, castShadow: !isMobile });
  const mDecorMetal = decorMetal.buildMesh('RiverRush_OverheadDecor_Metal', mats.steelTrussMat, { obstacle: false, castShadow: !isMobile });
  const mSponsors = sponsorBkt.buildMesh('RiverRush_SponsorBanners', mats.sponsorMat, { obstacle: false, skipAnimeOutline: true });
  const mChaseLed = chaseLedBkt.buildMesh('RiverRush_HdrChaseLeds', mats.hdrChaseLedMat, { obstacle: false, skipAnimeOutline: true });
  if (mDecorPvc) overheadDecor.add(mDecorPvc);
  if (mDecorMetal) overheadDecor.add(mDecorMetal);
  if (mSponsors) overheadDecor.add(mSponsors);
  if (mChaseLed) overheadDecor.add(mChaseLed);

  // 超大双面直播 LED 大屏 (10.6m × 2.65m，前后面均可读)
  const ledGeo = new THREE.PlaneGeometry(10.6, 2.65);
  const ledMesh = new THREE.Mesh(ledGeo, mats.ledScreenMat);
  ledMesh.name = 'RiverRush_LiveLedScreen';
  ledMesh.position.set(-403.5 - 0.72, DECK_Y + 9.2, Z_CENTER);
  ledMesh.rotation.y = -Math.PI * 0.5;
  ledMesh.userData.obstacle = false;
  ledMesh.userData.skipAnimeOutline = true;
  overheadDecor.add(ledMesh);

  const ledMeshBack = new THREE.Mesh(ledGeo, mats.ledScreenMat);
  ledMeshBack.name = 'RiverRush_LiveLedScreenBack';
  ledMeshBack.position.set(-403.5 + 0.72, DECK_Y + 9.2, Z_CENTER);
  ledMeshBack.rotation.y = Math.PI * 0.5;
  ledMeshBack.userData.obstacle = false;
  ledMeshBack.userData.skipAnimeOutline = true;
  overheadDecor.add(ledMeshBack);

  // 北侧木栈桥出口/入口双面独立指示牌（正反面各用 FrontSide 避免文字镜像反转）
  let exitSignGeo = null;
  let exitSignMat = null;
  let exitSignTex = null;
  let entrySignMat = null;
  let entrySignTex = null;
  {
    const makePierSignTex = (title, sub, borderHex, titleHex) => {
      const surf = createScaledCanvas2D(512, 128, { minSize: 256 });
      if (!surf) return null;
      const { canvas: sc, ctx: sctx } = surf;
      sctx.fillStyle = '#0f172a';
      sctx.fillRect(0, 0, 512, 128);
      sctx.strokeStyle = borderHex;
      sctx.lineWidth = 8;
      sctx.strokeRect(6, 6, 500, 116);
      sctx.fillStyle = titleHex;
      sctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.fillText(title, 256, 50);
      sctx.fillStyle = '#e2e8f0';
      sctx.font = '700 19px "Inter", "PingFang SC", sans-serif';
      sctx.fillText(sub, 256, 94);
      const tex = new THREE.CanvasTexture(sc);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return optimizeStaticCanvasTexture(tex, { keepCanvas: false, generateMipmaps: false });
    };
    exitSignTex = makePierSignTex('↑ 出口 · 返回风情港岸边', 'EXIT TO FENGQING PORT SHORE', '#ccf73a', '#ccf73a');
    entrySignTex = makePierSignTex('↓ 入口 · 水上超级冲关舞台', 'ENTRANCE · RIVER RUSH ARENA', '#38bdf8', '#fde047');
    if (exitSignTex && entrySignTex) {
      exitSignGeo = new THREE.PlaneGeometry(5.0, 1.15);
      exitSignMat = new THREE.MeshBasicMaterial({ map: exitSignTex, side: THREE.FrontSide });
      const exitSignMesh = new THREE.Mesh(exitSignGeo, exitSignMat);
      exitSignMesh.name = 'RiverRush_PierExitSign';
      exitSignMesh.position.set(PIER_CFG.x, DECK_Y + 4.45, START_PLAZA.minZ + 0.44);
      exitSignMesh.userData.obstacle = false;
      exitSignMesh.userData.walkable = false;
      exitSignMesh.userData.skipAnimeOutline = true;
      overheadDecor.add(exitSignMesh);

      entrySignMat = new THREE.MeshBasicMaterial({ map: entrySignTex, side: THREE.FrontSide });
      const entrySignMesh = new THREE.Mesh(exitSignGeo, entrySignMat);
      entrySignMesh.name = 'RiverRush_PierEntrySign';
      entrySignMesh.position.set(PIER_CFG.x, DECK_Y + 4.45, START_PLAZA.minZ + 0.06);
      entrySignMesh.rotation.y = Math.PI;
      entrySignMesh.userData.obstacle = false;
      entrySignMesh.userData.walkable = false;
      entrySignMesh.userData.skipAnimeOutline = true;
      overheadDecor.add(entrySignMesh);
    }
  }

  // 起点发光多人集结圈（踩进来即可单人秒开或好友同步发枪！）
  const rallyCfg = START_PLAZA.rallyCenter;
  const rallyGeo = new THREE.RingGeometry(rallyCfg.r - 0.42, rallyCfg.r, 36);
  rallyGeo.rotateX(-Math.PI * 0.5);
  const rallyMesh = new THREE.Mesh(rallyGeo, mats.rallyRingMat);
  rallyMesh.name = 'RiverRush_PartyRallyCircle';
  rallyMesh.position.set(rallyCfg.x, DECK_Y + 0.08, rallyCfg.z);
  rallyMesh.userData.obstacle = false;
  rallyMesh.userData.skipAnimeOutline = true;
  overheadDecor.add(rallyMesh);

  // F1 五灯起跑信号 + CP1/CP2 状态灯柱
  const signalGeo = new THREE.SphereGeometry(0.36, 10, 8);
  const signalMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  signalMat.userData.skipAnimeOutline = true;
  const signalInst = new THREE.InstancedMesh(signalGeo, signalMat, 9);
  signalInst.name = 'RiverRush_SignalLights';
  signalInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(-335, DECK_Y + 5, Z_CENTER), 95);
  signalInst.frustumCulled = true;
  signalInst.userData.obstacle = false;
  signalInst.userData.skipAnimeOutline = true;

  const signalPositions = [];
  for (let i = 0; i < 5; i++) {
    signalPositions.push(new THREE.Vector3(START_PLAZA.startGateX - 0.25, DECK_Y + 5.6, Z_CENTER - 4.4 + i * 2.2));
  }
  for (const cp of CHECKPOINTS) {
    signalPositions.push(new THREE.Vector3(cp.centerX, hToY(cp.h) + 3.0, Z_CENTER - (cp.halfW + 1.1)));
    signalPositions.push(new THREE.Vector3(cp.centerX, hToY(cp.h) + 3.0, Z_CENTER + (cp.halfW + 1.1)));
  }
  for (let i = 0; i < signalPositions.length; i++) {
    _tmpMat4.makeTranslation(signalPositions[i].x, signalPositions[i].y, signalPositions[i].z);
    signalInst.setMatrixAt(i, _tmpMat4);
    _tmpColor.setHex(i < 5 ? 0x22f59e : PALETTE.amberWait);
    signalInst.setColorAt(i, _tmpColor);
  }
  signalInst.instanceMatrix.needsUpdate = true;
  if (signalInst.instanceColor) signalInst.instanceColor.needsUpdate = true;
  overheadDecor.add(signalInst);

  const spectators = buildSpectatorsInstanced(mats);
  const crew = buildFestivePropsAndCrew(mats);
  const searchlights = buildSearchlights(mats);
  overheadDecor.add(spectators.bodyInst, spectators.stickInst, crew.group, searchlights.inst);

  let currentNightGlow = 0.0;
  let currentShowIntensity = 0.0;

  function setStartLights(count = 0, green = false) {
    for (let i = 0; i < 5; i++) {
      if (green) _tmpColor.setHex(0x22f59e);
      else if (i < count) _tmpColor.setHex(0xff2e4c);
      else _tmpColor.setHex(0x262d3d);
      signalInst.setColorAt(i, _tmpColor);
    }
    if (signalInst.instanceColor) signalInst.instanceColor.needsUpdate = true;
  }

  function setCheckpointLit(cpIndex, lit) {
    const base = 5 + cpIndex * 2;
    if (base < 5 || base + 1 >= 9) return;
    _tmpColor.setHex(lit ? 0x22f59e : PALETTE.amberWait);
    signalInst.setColorAt(base, _tmpColor);
    signalInst.setColorAt(base + 1, _tmpColor);
    if (signalInst.instanceColor) signalInst.instanceColor.needsUpdate = true;
  }

  function setRallyVisual(active = false, playerInside = false) {
    mats.rallyRingMat.color.setHex(active ? PALETTE.goldBright : playerInside ? PALETTE.emeraldGo : PALETTE.wulingLime);
  }

  function setTimeOfDay(tod, nightGlow) {
    currentNightGlow = Number.isFinite(nightGlow)
      ? Math.max(0, Math.min(1, nightGlow))
      : tod === 'night'
        ? 1.0
        : tod === 'sunset'
          ? 0.58
          : 0.0;
    searchlights.update(0, currentNightGlow, currentShowIntensity);
    mats.glowstickMat.color.setScalar(0.65 + currentNightGlow * 1.15);
  }

  function setShowIntensity(intensity = 0) {
    currentShowIntensity = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.0;
    searchlights.inst.visible = currentNightGlow > 0.05 && currentShowIntensity > 0.01;
  }

  function getLightSources(out = []) {
    for (let i = 0; i < ARENA_LIGHT_ANCHORS.length; i++) {
      out.push(ARENA_LIGHT_ANCHORS[i]);
    }
    return out;
  }

  function updateAmbient(dt, t, focusX = -410, cheerBoost = 0, isFarSleep = false, showIntensity = currentShowIntensity) {
    currentShowIntensity = Number.isFinite(showIntensity) ? Math.max(0, Math.min(1, showIntensity)) : 0.0;
    if (isFarSleep) {
      searchlights.inst.visible = currentNightGlow > 0.05 && currentShowIntensity > 0.01;
      return;
    }
    // 冠军大冰箱缓慢荣耀自转展示
    fridge.group.rotation.y = Math.sin(t * 0.55) * 0.48;
    // 集结圈呼吸脉冲
    const rPulse = 1.0 + Math.sin(t * 3.8) * 0.04;
    rallyMesh.scale.set(rPulse, 1, rPulse);
    spectators.update(t, focusX, cheerBoost);
    crew.update(t, focusX);
    searchlights.update(t, currentNightGlow, currentShowIntensity);
  }

  function dispose() {
    root.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry !== ledGeo && o.geometry !== signalGeo && o.geometry !== rallyGeo && o.geometry !== exitSignGeo) {
        o.geometry.dispose();
      }
    });
    signalInst.dispose();
    ledGeo.dispose();
    signalGeo.dispose();
    signalMat.dispose();
    rallyGeo.dispose();
    if (exitSignGeo) exitSignGeo.dispose();
    if (exitSignMat) exitSignMat.dispose();
    if (exitSignTex) exitSignTex.dispose();
    if (entrySignMat) entrySignMat.dispose();
    if (entrySignTex) entrySignTex.dispose();
    fridge.dispose();
    spectators.dispose();
    crew.dispose();
    searchlights.dispose();
  }

  return {
    root,
    staticSolids,
    thinRailings,
    walkableDecks,
    overheadDecor,
    fridgeRotator: fridge.group,
    getLightSources,
    setTimeOfDay,
    setShowIntensity,
    updateAmbient,
    setStartLights,
    setCheckpointLit,
    setRallyVisual,
    dispose,
  };
}
