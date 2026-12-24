import * as THREE from 'three';
import { BOWL, bowlHeight } from './ClubPlan.js';
import { getAnimeToonGradient } from '../../../engine/ClayToonMaterials.js';
import { getShenlongPackageById } from '../../../game/BarCocktailCatalog.js';
import { createShenlongShowcase3D } from '../../../game/BarGlass3DFactory.js';
import {
  ISLAND_FRAME,
  LUOBOZHOU_PALETTE,
  createLuobozhouBarMaterials,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';

/**
 * 萝卜洲 · 巴厘落日俱乐部 2.0 — 100× 3D 神龙套全岛巡游花车与免费香槟领酒塔（ChampagneParade3D.js）
 *
 * - 直接复用 BarGlass3DFactory.createShenlongShowcase3D(pkgId)（6 瓶皇冠冰盘 / 18 瓶三层香槟塔 / 36 瓶至尊盘龙金樽）
 * - 搭载高定大理石×黑金轮式巡游花车、2–4 名高举冷烟花棒齐步礼宾、60 颗追踪拖尾金星冷烟花瀑布、
 *   4 道汇聚香槟金聚光灯锥、Canvas 2D 鎏金全服老板名牌（0 系统 Emoji），到点停驻 45 秒开放全员 [F] 免费领香槟！
 * - 100% MeshToonMaterial(getAnimeToonGradient('crisp3')) + Additive MeshBasicMaterial，0 MeshStandardMaterial，
 *   0 IcosahedronGeometry，0 SphereGeometry，0 动态光源，全部临时巡游节点 obstacle = false（不卡玩家）。
 */

const MAIN_BAR_F1_Y = 0.62;
const DANCE_PLAZA_Y = BOWL.floor;
const POOL_DECK_Y = 1.84;

function tagParadeMesh(mesh, reason = 'temporary shenlong champagne parade float') {
  mesh.userData.obstacle = false; // collision-allow-passthrough: temporary shenlong champagne parade float
  mesh.userData.passthroughReason = reason;
  mesh.userData.skipPlanarReflection = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Canvas 2D 鎏金 VIP 老板名牌（0 系统 Emoji，1.6m 贴脸高清！）
 */
function createVipNameplateTexture({ hostNick = '尊贵老板', pkgName = '百里柳江·至尊神龙套', tier = 3, remainingFlutes = 40 } = {}) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 768, 240);

  // 黑金奢华底板
  const bg = ctx.createLinearGradient(0, 0, 768, 240);
  bg.addColorStop(0, '#12161f');
  bg.addColorStop(0.5, '#1d222e');
  bg.addColorStop(1, '#12161f');
  ctx.fillStyle = bg;
  ctx.fillRect(10, 10, 748, 220);

  // 双层鎏金装饰边框与四角几何徽饰
  const goldCol = tier >= 3 ? '#ffd859' : tier === 2 ? '#5cf2ea' : '#f2be3d';
  ctx.strokeStyle = goldCol;
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 740, 212);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 720, 192);

  // 顶部尊贵角标带
  ctx.fillStyle = goldCol;
  ctx.fillRect(184, 14, 400, 34);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#14181f';
  ctx.font = '900 18px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('LUOBOZHOU VIP BOTTLE SERVICE · 全场买单', 384, 31);

  // 老板大名
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px "PingFang SC", "Noto Sans SC", sans-serif';
  const cleanNick = String(hostNick || '尊贵贵宾').slice(0, 14);
  ctx.fillText(cleanNick, 384, 104);

  // 神龙套档位名称
  ctx.fillStyle = goldCol;
  ctx.font = '900 28px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText(String(pkgName || '百里柳江·至尊神龙套'), 384, 158);

  // 底部免费蹭酒引导提示
  ctx.fillStyle = '#ccf73a';
  ctx.font = '800 20px "PingFang SC", "Noto Sans SC", sans-serif';
  const remainTxt = Number.isFinite(Number(remainingFlutes)) && Number(remainingFlutes) > 0
    ? `按 [F] 免费领取流金香槟（剩余 ${Math.floor(Number(remainingFlutes))} 杯）`
    : '香槟已全员畅饮 · 祝君今夜尽兴';
  ctx.fillText(remainTxt, 384, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 构建 1 名巴厘白金 VIP 香槟礼宾（手持高举冷烟花棒随花车齐步行进，0 SphereGeometry）
 */
function buildParadeServerFigure(idx, ownedGeos, ownedMats) {
  const root = new THREE.Group();
  root.name = `ShenlongParadeServer_${idx}`;

  const bodyMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  const sparkCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff5c4,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkFlareMat = new THREE.MeshBasicMaterial({
    color: 0xffc845,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  ownedMats.push(bodyMat, sparkCoreMat, sparkFlareMat);

  const skinHex = idx % 2 === 0 ? 0xf5cbb0 : 0xeab996;
  const hairHex = idx % 2 === 0 ? 0x1e1815 : 0x3b2619;
  const bodyParts = [
    // 白金修身礼服长裤与皮鞋
    cylPart(0.068, 0.058, 0.74, 8, -0.10, 0.37, 0, 0x181d26),
    cylPart(0.068, 0.058, 0.74, 8, 0.10, 0.37, 0, 0x181d26),
    boxPart(0.11, 0.06, 0.20, -0.10, 0.03, 0.03, 0x12151c),
    boxPart(0.11, 0.06, 0.20, 0.10, 0.03, 0.03, 0x12151c),
    // 纯白巴厘礼服西装 + 香槟金领结与金扣
    boxPart(0.38, 0.54, 0.22, 0, 1.00, 0, 0xfbf9f4),
    boxPart(0.12, 0.05, 0.04, 0, 1.24, 0.115, LUOBOZHOU_PALETTE.brass),
    boxPart(0.39, 0.06, 0.23, 0, 0.74, 0, LUOBOZHOU_PALETTE.brass),
    // 颈部与流畅 Lathe 头部
    cylPart(0.054, 0.060, 0.12, 8, 0, 1.32, 0, skinHex),
    lathePart(
      [[0.01, -0.13], [0.10, -0.10], [0.128, 0.0], [0.115, 0.10], [0.01, 0.14]],
      10,
      0,
      1.50,
      0,
      skinHex
    ),
    lathePart(
      [[0.01, 0.0], [0.136, 0.02], [0.142, 0.09], [0.09, 0.155], [0.01, 0.17]],
      10,
      0,
      1.52,
      -0.02,
      hairHex
    ),
    // 墨镜
    boxPart(0.21, 0.048, 0.04, 0, 1.51, 0.122, 0x14181f),
    // 扶车左臂
    cylPart(0.045, 0.052, 0.42, 7, -0.24, 1.00, 0.10, 0xfbf9f4, [0.55, 0, 0.12]),
  ];
  const bodyGeo = mergePartsWithColors(bodyParts, `ParadeServerBody_${idx}`);
  ownedGeos.push(bodyGeo);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  tagParadeMesh(bodyMesh, 'parade server body');
  root.add(bodyMesh);

  // 高举冷烟花棒的右臂（可随节拍挥舞！）
  const armPivot = new THREE.Group();
  armPivot.position.set(0.23, 1.20, 0.04);
  const armParts = [
    cylPart(0.044, 0.052, 0.46, 7, 0, 0.23, 0, 0xfbf9f4),
    cylPart(0.016, 0.018, 0.36, 7, 0, 0.58, 0, LUOBOZHOU_PALETTE.brass),
  ];
  const armGeo = mergePartsWithColors(armParts, `ParadeServerArm_${idx}`);
  ownedGeos.push(armGeo);
  const armMesh = new THREE.Mesh(armGeo, bodyMat);
  tagParadeMesh(armMesh, 'parade server waving arm');
  armPivot.add(armMesh);

  const flareGeo = new THREE.ConeGeometry(0.11, 0.42, 8);
  flareGeo.translate(0, 0.21, 0);
  const coreGeo = new THREE.OctahedronGeometry(0.055, 0);
  ownedGeos.push(flareGeo, coreGeo);

  const flare = new THREE.Mesh(flareGeo, sparkFlareMat);
  flare.position.set(0, 0.75, 0);
  tagParadeMesh(flare, 'server sparkler flare');
  flare.userData.skipAnimeOutline = true;
  armPivot.add(flare);

  const core = new THREE.Mesh(coreGeo, sparkCoreMat);
  core.position.set(0, 0.78, 0);
  tagParadeMesh(core, 'server sparkler core');
  core.userData.skipAnimeOutline = true;
  armPivot.add(core);

  root.add(armPivot);
  return { root, armPivot, flare, core, phase: idx * 1.4 };
}

/**
 * 根据触发玩家所在岛域，智能规划可见、零穿模的巡游起止路径（确保玩家原地立刻看见花车驶来！）
 */
function resolveParadeRoute(targetWorldPos) {
  let local = null;
  if (targetWorldPos && Number.isFinite(targetWorldPos.x) && Number.isFinite(targetWorldPos.z)) {
    local = ISLAND_FRAME.worldToLocal(
      targetWorldPos.x,
      Number.isFinite(targetWorldPos.y) ? targetWorldPos.y : -1.8,
      targetWorldPos.z
    );
  }

  // 区域 A：在 Savaya 电音舞池与沙滩区域点单 -> 自广场东口驶入圆形发光大舞池正中！
  if (local && local.lz < -12) {
    return {
      bowl: true,
      start: new THREE.Vector3(6, 0.28, -24.5),
      mid: new THREE.Vector3(4.2, DANCE_PLAZA_Y + 0.02, -32.2),
      end: new THREE.Vector3(0.5, DANCE_PLAZA_Y + 0.04, -36.0),
      parkYaw: -Math.PI * 0.5, // 正对水晶 DJ 立方与舞池观众
    };
  }

  // 区域 B：在蓝宝石无边泳池区域点单 -> 沿宽阔白洞石南甲板驶入泳池中央观景平台！
  if (local && local.lz > 41) {
    return {
      start: new THREE.Vector3(-12.5, POOL_DECK_Y, 71.2),
      mid: new THREE.Vector3(-5.8, POOL_DECK_Y, 71.2),
      end: new THREE.Vector3(0.0, POOL_DECK_Y, 71.2),
      parkYaw: Math.PI, // 面向泳池与游吧
    };
  }

  // 区域 C（默认）：在 360° 落日主吧区域点单 -> 从东翼香槟走廊高调巡游至主吧南侧大前庭正中！
  return {
    start: new THREE.Vector3(12.2, MAIN_BAR_F1_Y, 31.8),
    mid: new THREE.Vector3(6.2, MAIN_BAR_F1_Y, 33.4),
    end: new THREE.Vector3(0.0, MAIN_BAR_F1_Y, 33.4),
    parkYaw: 0.0, // 正面迎接主吧与泳池全场宾客
  };
}

/**
 * 创建 3D 神龙套巡游花车与 45 秒免费领香槟塔管理器
 */
export function createChampagneParade3D({ mats: sharedMats = null, stageEffects = null } = {}) {
  const ownsMats = !sharedMats;
  const mats = sharedMats || createLuobozhouBarMaterials();

  const root = new THREE.Group();
  root.name = 'LuobozhouChampagneParade3D';

  let activeParade = null;
  let curNightMix = 0.5;
  let curClayMode = false;

  const _sparkDummy = new THREE.Object3D();
  const _tmpPosA = new THREE.Vector3();
  const _tmpPosB = new THREE.Vector3();
  const _tmpLook = new THREE.Vector3();

  function disposeActiveParade() {
    if (!activeParade) return;
    const p = activeParade;
    activeParade = null;
    if (p.paradeRoot && p.paradeRoot.parent === root) {
      root.remove(p.paradeRoot);
    }
    try {
      p.showcase?.dispose?.();
    } catch {
      /* ignore */
    }
    if (p.nameplateTex) p.nameplateTex.dispose();
    for (let i = 0; i < p.ownedGeos.length; i++) p.ownedGeos[i]?.dispose?.();
    for (let i = 0; i < p.ownedMats.length; i++) p.ownedMats[i]?.dispose?.();
    p.ownedGeos.length = 0;
    p.ownedMats.length = 0;
    stageEffects?.setSpotlightFocusLocal?.(null);
  }

  function launchParade({
    id = '',
    packageId = 'liujiang_dragon_36',
    hostNick = '柳州尊贵老板',
    targetWorldPos = null,
    x = null,
    y = null,
    z = null,
    expiresAt = 0,
    remainingFlutes = null,
    totalFlutes = null,
    freeFlutes = null,
  } = {}) {
    disposeActiveParade();

    const pkg = getShenlongPackageById(packageId) || getShenlongPackageById('liujiang_dragon_36');
    const hasFlatXZ =
      x !== null &&
      x !== undefined &&
      z !== null &&
      z !== undefined &&
      Number.isFinite(Number(x)) &&
      Number.isFinite(Number(z));
    const resolvedTarget =
      targetWorldPos && Number.isFinite(targetWorldPos.x) && Number.isFinite(targetWorldPos.z)
        ? targetWorldPos
        : hasFlatXZ
          ? {
              x: Number(x),
              y: y !== null && y !== undefined && Number.isFinite(Number(y)) ? Number(y) : -1.8,
              z: Number(z),
            }
          : null;
    const route = resolveParadeRoute(resolvedTarget);
    const ownedGeos = [];
    const ownedMats = [];

    const paradeRoot = new THREE.Group();
    paradeRoot.name = `ShenlongParadeFloat_${pkg.id}`;
    paradeRoot.position.copy(route.start);
    paradeRoot.visible = !curClayMode;
    root.add(paradeRoot);

    const tier = Number(pkg.tier) || 3;
    const baseR = tier >= 3 ? 1.48 : tier === 2 ? 1.24 : 1.05;
    const plinthH = 0.72;
    const showcaseScale = tier >= 3 ? 1.58 : tier === 2 ? 1.42 : 1.32;
    const accentHex = tier >= 3 ? 0xffd24c : tier === 2 ? 0x38f2ff : 0xf5b83d;

    // 1) 黑金×纯白巴厘洞石轮式 VIP 巡游花车底座
    const chariotParts = [
      // 4 只香槟黄铜巡游轮与轮轴
      ...[-baseR * 0.65, baseR * 0.65].flatMap((wx) =>
        [-baseR * 0.62, baseR * 0.62].map((wz) =>
          cylPart(0.18, 0.18, 0.12, 12, wx, 0.18, wz, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5])
        )
      ),
      // 底层黑金底盘
      cylPart(baseR, baseR * 1.05, 0.24, 8, 0, 0.28, 0, 0x161b24),
      // 中层纯白巴厘大理石柱廊托台
      cylPart(baseR * 0.90, baseR * 0.96, 0.32, 8, 0, 0.54, 0, LUOBOZHOU_PALETTE.whiteMarble),
      // 顶层鎏金台面与双圈装饰金沿
      cylPart(baseR * 0.94, baseR * 0.92, 0.08, 8, 0, plinthH, 0, LUOBOZHOU_PALETTE.brass),
      torusPart(baseR * 0.98, 0.036, 6, 16, 0, 0.40, 0, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
      torusPart(baseR * 0.95, 0.032, 6, 16, 0, plinthH + 0.03, 0, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    ];
    // 8 根雕花金柱角饰
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      chariotParts.push(
        cylPart(0.042, 0.048, 0.42, 6, Math.cos(a) * (baseR * 0.88), 0.50, Math.sin(a) * (baseR * 0.88), LUOBOZHOU_PALETTE.brass)
      );
    }
    const chariotGeo = mergePartsWithColors(chariotParts, `ShenlongChariotBase_${pkg.id}`);
    ownedGeos.push(chariotGeo);
    const chariotMesh = new THREE.Mesh(chariotGeo, mats.toonVertexSolid);
    tagParadeMesh(chariotMesh, 'shenlong parade chariot platform');
    paradeRoot.add(chariotMesh);

    // 2) 车底香槟金流光晕环（克制通透的金色地毯，绝不过曝泛白！）
    const floorHaloGeo = new THREE.RingGeometry(baseR * 0.78, baseR * 1.72, 32);
    floorHaloGeo.rotateX(-Math.PI * 0.5);
    const floorHaloMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedGeos.push(floorHaloGeo);
    ownedMats.push(floorHaloMat);
    const floorHalo = new THREE.Mesh(floorHaloGeo, floorHaloMat);
    floorHalo.position.y = 0.03;
    tagParadeMesh(floorHalo, 'shenlong parade golden ground halo');
    floorHalo.userData.skipAnimeOutline = true;
    paradeRoot.add(floorHalo);

    // 3) 中央 100× 雕塑级 3D 神龙套中心景（直接复用 BarGlass3DFactory.createShenlongShowcase3D！）
    const showcaseSlot = new THREE.Group();
    showcaseSlot.position.y = plinthH + 0.04;
    paradeRoot.add(showcaseSlot);
    const showcase = createShenlongShowcase3D(pkg.id, { scale: showcaseScale });
    showcase.setSparklersActive(true);
    showcaseSlot.add(showcase.group);

    // 4) 2–4 名高举冷烟花棒齐步礼宾分列花车两侧
    const serverCount = tier >= 3 ? 4 : tier === 2 ? 3 : 2;
    const serverOffsets =
      serverCount === 4
        ? [
            [-baseR - 0.58, 0.75],
            [baseR + 0.58, 0.75],
            [-baseR - 0.58, -0.75],
            [baseR + 0.58, -0.75],
          ]
        : serverCount === 3
          ? [
              [-baseR - 0.55, 0.55],
              [baseR + 0.55, 0.55],
              [0, -baseR - 0.65],
            ]
          : [
              [-baseR - 0.55, 0.15],
              [baseR + 0.55, 0.15],
            ];
    const servers = [];
    for (let i = 0; i < serverOffsets.length; i++) {
      const srv = buildParadeServerFigure(i, ownedGeos, ownedMats);
      srv.root.position.set(serverOffsets[i][0], 0, serverOffsets[i][1]);
      paradeRoot.add(srv.root);
      servers.push(srv);
    }

    // 5) 4 道纤细高贵外廓香槟金华盖光柱（沿花车外缘 r = baseR * 0.92 优雅向外张开，清晰勾勒神龙轮廓而不遮挡龙身！）
    const beamGeo = new THREE.CylinderGeometry(0.10, 0.72, 10.5, 12, 1, true);
    beamGeo.translate(0, 5.25, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.068,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedGeos.push(beamGeo);
    ownedMats.push(beamMat);
    const beamsGroup = new THREE.Group();
    beamsGroup.position.y = plinthH + 0.12;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const bm = new THREE.Mesh(beamGeo, beamMat);
      bm.position.set(Math.cos(a) * (baseR * 0.96), 0, Math.sin(a) * (baseR * 0.96));
      bm.rotation.set(Math.sin(a) * 0.26, 0, -Math.cos(a) * 0.26);
      tagParadeMesh(bm, 'shenlong overhead framing golden spotlight beam');
      bm.userData.skipAnimeOutline = true;
      beamsGroup.add(bm);
    }
    paradeRoot.add(beamsGroup);

    // 6) 高悬鎏金老板名牌（Canvas 2D 双面发光招牌，0 系统 Emoji）
    const initTotalFlutes = Number(totalFlutes) || Number(freeFlutes) || Number(pkg.freeFlutes) || 12;
    const initRemainFlutes =
      remainingFlutes !== null && remainingFlutes !== undefined && Number.isFinite(Number(remainingFlutes))
        ? Math.max(0, Math.floor(Number(remainingFlutes)))
        : initTotalFlutes;
    const nameplateTex = createVipNameplateTexture({
      hostNick,
      pkgName: pkg.name,
      tier,
      remainingFlutes: initRemainFlutes,
    });
    const plateH = tier >= 3 ? 4.35 : tier === 2 ? 3.55 : 2.95;
    const plateGeo = new THREE.PlaneGeometry(3.4, 1.06);
    const plateMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: nameplateTex,
      transparent: true,
      side: THREE.DoubleSide,
    });
    ownedGeos.push(plateGeo);
    ownedMats.push(plateMat);
    const nameplateMesh = new THREE.Mesh(plateGeo, plateMat);
    nameplateMesh.position.set(0, plateH, 0);
    tagParadeMesh(nameplateMesh, 'shenlong vip floating canvas nameplate');
    nameplateMesh.userData.skipAnimeOutline = true;
    paradeRoot.add(nameplateMesh);

    // 7) 60 颗上升/拖尾金色冷烟花瀑布星火
    const sparkCount = 60;
    const sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffe482,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedGeos.push(sparkGeo);
    ownedMats.push(sparkMat);
    const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    sparkInst.frustumCulled = false;
    tagParadeMesh(sparkInst, 'shenlong parade golden sparkler cascade');
    sparkInst.userData.skipAnimeOutline = true;
    paradeRoot.add(sparkInst);

    const sparkSeeds = Array.from({ length: sparkCount }, (_, i) => ({
      angle: (i / sparkCount) * Math.PI * 2 * 3,
      rad: baseR * (0.86 + (i % 5) * 0.17),
      speed: 0.72 + (i % 4) * 0.22,
      offset: (i * 0.19) % 1.0,
      maxH: 2.2 + (i % 4) * 0.75,
    }));

    const nowMs = Date.now();
    const ttlMs = (Number(pkg.towerTtlSec) || 45) * 1000;
    const effectiveExpiresAt = Number(expiresAt) > nowMs + 2000 ? Number(expiresAt) : nowMs + ttlMs;

    activeParade = {
      id: String(id || `parade_${nowMs}`),
      packageId: pkg.id,
      pkg,
      hostNick: String(hostNick || '尊贵老板'),
      route,
      paradeRoot,
      showcaseSlot,
      showcase,
      servers,
      floorHalo,
      floorHaloMat,
      beamsGroup,
      beamMat,
      nameplateMesh,
      nameplateMat: plateMat,
      nameplateTex,
      sparkInst,
      sparkSeeds,
      ownedGeos,
      ownedMats,
      elapsed: 0,
      glideDuration: tier >= 3 ? 7.5 : tier === 2 ? 6.5 : 5.5,
      remainingFlutes: initRemainFlutes,
      totalFlutes: initTotalFlutes,
      expiresAt: effectiveExpiresAt,
      currentLocalPos: route.start.clone(),
    };

    // 联动主舞台激光聚焦与冷烟花全开！
    stageEffects?.setSpotlightFocusLocal?.(route.start);
    stageEffects?.triggerPyroBurst?.(tier >= 3 ? 7.5 : 4.5);
    stageEffects?.triggerLaserStrobe?.(tier >= 3 ? 12.0 : 6.5);

    return activeParade.id;
  }

  function updateFluteCount(paradeId, remainingFlutes) {
    if (!activeParade) return;
    if (paradeId && activeParade.id !== String(paradeId)) return;
    const nextVal = Math.max(0, Math.floor(Number(remainingFlutes) || 0));
    if (nextVal === activeParade.remainingFlutes) return;
    activeParade.remainingFlutes = nextVal;
    const newTex = createVipNameplateTexture({
      hostNick: activeParade.hostNick,
      pkgName: activeParade.pkg.name,
      tier: activeParade.pkg.tier,
      remainingFlutes: nextVal,
    });
    if (newTex) {
      activeParade.nameplateTex?.dispose?.();
      activeParade.nameplateTex = newTex;
      activeParade.nameplateMat.map = newTex;
      activeParade.nameplateMat.needsUpdate = true;
    }
  }

  function getActiveChampagnePickup() {
    if (!activeParade) return null;
    if (Date.now() > activeParade.expiresAt) return null;
    const wp = ISLAND_FRAME.localToWorld(
      activeParade.currentLocalPos.x,
      activeParade.currentLocalPos.y,
      activeParade.currentLocalPos.z
    );
    return {
      paradeId: activeParade.id,
      packageId: activeParade.packageId,
      packageName: activeParade.pkg.name,
      hostNick: activeParade.hostNick,
      x: wp.x,
      y: wp.y,
      z: wp.z,
      remainingFlutes: activeParade.remainingFlutes,
      totalFlutes: activeParade.totalFlutes,
      expiresAt: activeParade.expiresAt,
      radius: 4.4,
    };
  }

  function setNightMix(n = 0) {
    curNightMix = THREE.MathUtils.clamp(Number(n) || 0, 0, 1);
  }

  function setClayMode(isClay = false) {
    curClayMode = Boolean(isClay);
    if (activeParade?.paradeRoot) {
      activeParade.paradeRoot.visible = !curClayMode;
    }
  }

  function update(dt = 0.016, elapsed = 0, nightMix = curNightMix, beatState = null) {
    if (!activeParade) return;
    if (Date.now() > activeParade.expiresAt) {
      disposeActiveParade();
      return;
    }

    const safeDt = Math.min(0.06, Math.max(0.001, Number(dt) || 0.016));
    const t = Number.isFinite(Number(elapsed)) ? Number(elapsed) : activeParade.elapsed;
    if (Number.isFinite(Number(nightMix))) curNightMix = THREE.MathUtils.clamp(Number(nightMix), 0, 1);

    const p = activeParade;
    p.elapsed += safeDt;

    const kick = beatState ? Number(beatState.kickPulse) || 0 : Math.pow(Math.max(0, Math.sin(t * 6.0)), 4);
    const u = Math.min(1, p.elapsed / Math.max(1.0, p.glideDuration));
    // Smoothstep 二次贝塞尔优雅滑行至 VIP 停驻点
    const s = u * u * (3 - 2 * u);
    _tmpPosA.lerpVectors(p.route.start, p.route.mid, s);
    _tmpPosB.lerpVectors(p.route.mid, p.route.end, s);
    p.currentLocalPos.lerpVectors(_tmpPosA, _tmpPosB, s);
    if (p.route.bowl) {
      const center = p.currentLocalPos;
      center.y = bowlHeight(Math.hypot(center.x-BOWL.x, center.z-BOWL.z)) + 0.04;
    }
    p.paradeRoot.position.copy(p.currentLocalPos);

    if (u < 0.98) {
      // 行进期车头优雅朝向切线方向
      _tmpLook.subVectors(_tmpPosB, _tmpPosA);
      if (_tmpLook.lengthSq() > 1e-4) {
        p.paradeRoot.rotation.y = Math.atan2(_tmpLook.x, _tmpLook.z);
      }
    } else {
      // 停驻后缓慢回正至舞台/全场最佳观赏角度
      const diff = Math.atan2(
        Math.sin(p.route.parkYaw - p.paradeRoot.rotation.y),
        Math.cos(p.route.parkYaw - p.paradeRoot.rotation.y)
      );
      p.paradeRoot.rotation.y += diff * Math.min(1, safeDt * 3.5);
      p.showcaseSlot.rotation.y += safeDt * 0.34;
    }

    // 实时引导全岛主舞台 12 道激光聚焦于神龙套花车上方！
    stageEffects?.setSpotlightFocusLocal?.({
      lx: p.currentLocalPos.x,
      ly: p.currentLocalPos.y + 1.8,
      lz: p.currentLocalPos.z,
    });

    // 驱动 BarGlass3DFactory 雕塑神龙、龙珠、冷烟花喷泉动画
    p.showcase.update(safeDt, t);

    // 礼宾踏步与高举冷烟花棒欢呼
    const marching = u < 0.98;
    for (let i = 0; i < p.servers.length; i++) {
      const srv = p.servers[i];
      srv.root.position.y = marching ? Math.abs(Math.sin(t * 7.2 + srv.phase)) * 0.08 : kick * 0.07;
      srv.armPivot.rotation.z = -0.22 + Math.sin(t * 6.5 + srv.phase) * 0.28;
      srv.armPivot.rotation.x = -0.18 + Math.cos(t * 5.2 + srv.phase) * 0.16;
      const flSc = 0.85 + Math.sin(t * 24 + srv.phase) * 0.25 + kick * 0.30;
      srv.flare.scale.set(flSc, flSc * 1.15, flSc);
      srv.core.rotation.y = t * 8;
    }

    // 光环与外廓金光柱克制呼吸（杜绝叠加白雾，凸显 36 瓶金龙与礼宾立体轮廓！），名牌缓缓自转便于 360° 围观
    const nightBoost = THREE.MathUtils.lerp(0.75, 1.0, curNightMix);
    p.floorHalo.rotation.z = t * 0.55;
    p.floorHaloMat.opacity = THREE.MathUtils.clamp((0.21 + kick * 0.06) * nightBoost, 0.16, 0.27);
    p.beamsGroup.rotation.y = t * 0.35;
    p.beamMat.opacity = THREE.MathUtils.clamp((0.058 + kick * 0.026) * nightBoost, 0.048, 0.085);
    p.nameplateMesh.rotation.y = Math.sin(t * 0.75) * 0.48;

    // 60 颗金色冷烟花瀑布星火
    for (let i = 0; i < p.sparkSeeds.length; i++) {
      const sd = p.sparkSeeds[i];
      const life = (sd.offset + t * sd.speed) % 1.0;
      const ang = sd.angle + life * 1.8;
      const rad = sd.rad * (0.85 + life * 0.55);
      const trailZ = marching ? -life * 1.65 : 0;
      const y = 0.82 + life * sd.maxH - life * life * 0.65;
      _sparkDummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad + trailZ);
      const sc = Math.sin(life * Math.PI) * (0.75 + kick * 0.55);
      _sparkDummy.scale.setScalar(Math.max(0.01, sc));
      _sparkDummy.rotation.set(t * 5 + i, t * 4 + i, 0);
      _sparkDummy.updateMatrix();
      p.sparkInst.setMatrixAt(i, _sparkDummy.matrix);
    }
    p.sparkInst.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    disposeActiveParade();
    if (ownsMats) mats.dispose?.();
  }

  return {
    group: root,
    launchParade,
    updateFluteCount,
    clearParade: disposeActiveParade,
    getActiveChampagnePickup,
    isActive: () => Boolean(activeParade && Date.now() <= activeParade.expiresAt),
    setNightMix,
    setClayMode,
    update,
    dispose,
  };
}

export default createChampagneParade3D;
