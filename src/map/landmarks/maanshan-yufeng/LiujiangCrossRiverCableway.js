import { fitGondola } from './GondolaDetails.js';
import * as THREE from 'three';
import {
  resolveMaanshanYufengDatums,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  makeLocalFrame,
} from './MaanshanYufengKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 百里柳江云端跨江全景缆车（Fengqinggang <-> Maanshan Summit）
 * (`src/map/landmarks/maanshan-yufeng/LiujiangCrossRiverCableway.js`)
 *
 * 严格遵循 collision-contract.md 与 art-style-contract.md：
 * - 零系统 Emoji、零实时 PointLight/SpotLight、全部材质走 materialLib 赛璐璐 Toon/Metal/Glass 工厂（白膜/昼夜双态同步）；
 * - 严守 W1 柳江航道净空门禁：水域 z ∈ [503, 835] 零桥墩/零塔基，全部跨江缆线与轿厢高悬江面之上；
 * - 3 座控制站/塔：
 *   1. 风情港滨江云轨级高空出发塔站 (`fengqing`, -346, 492)：干地亲水候车大厅 + 48m 银钢全景玻璃直达出发塔（索轮标高 y = 48.0m，全跨江面净空 >= 53.8m 且高出云轨高架 48m+）；
 *   2. 柳江南岸观景 A 字钢塔 (`pylonSouth`, -344, 868，严格位于干地南岸 z > 840 且避开既有建筑与驾鹤路)：细长收分银白 A 字钢塔，索轮标高 y = 96.0m；
 *   3. 马鞍山云端上站 (`maanshan`, -318, 1422, deckY = 178.6m, sheaveY = 186.5m)：无缝衔接 178.6m 悬挑玻璃观景台与鱼峰索道 T5 换乘平台；
 * - 双股悬链线钢缆（±3.0m 往返轨）+ 16 节 360° 全景透空玻璃观光轿厢（InstancedMesh 连续闭环运行、进出站柔和减速、微风轻摆、全昼夜暖金灯笼照明）；
 * - 完整导出 `root.userData.crossRiverCableway`（`getBoardingStatus` / `getCabinPose` / `advance` / `sampleRidePose`）供真实轿厢锁位登乘与 360° 环视。
 */

const CABLE_HALF_GAUGE = 3.0; // 往返双股钢缆各距中心线 ±3.0m（总轨距 6.0m）
const GONDOLA_COUNT = 16; // 全闭环 16 节 360° 全景玻璃轿厢（均匀分布，每 ~5.25s 一班进站）
const TURN_FRAC = 0.045; // 每端站 180° 水平迂回弧占比 4.5%（~3.78s）
const LINE_FRAC = (1 - TURN_FRAC * 2) * 0.5; // 单程跨江+爬山段占比 45.5%
const CIRCUIT_PERIOD_SEC = 84; // 全闭环一圈运行周期（秒，含两端站柔和进出与迂回）
const RIDE_DURATION_SEC = Number((CIRCUIT_PERIOD_SEC * LINE_FRAC).toFixed(1)); // 单程全景跨江乘坐时长 38.2s
const BOARD_WIN_PRE = 0.020; // 站内迂回末段可登厢提前量
const BOARD_WIN_POST = 0.014; // 离站缓行区可登厢延后量（总窗宽 0.034 < 1/16=0.0625，约 2.86s 可登 / 2.39s 候车）
const GONDOLA_SEAT_LOCAL = Object.freeze({ x: 0, y: -5.04, z: -0.74 }); // 车厢后排实木长凳就座局部原点（脚踏木地板、头留 0.68m 净空）
const GONDOLA_EYE_LOCAL = Object.freeze({ x: 0, y: -4.02, z: -0.42 }); // 轿厢内 360° 全景第一人称眼位
const GONDOLA_CENTER_LOCAL = Object.freeze({ x: 0, y: -4.20, z: 0 }); // 轿厢几何中心（供外部环绕跟拍对焦）
const GONDOLA_EYE_DROP = 4.02; // 钢缆中心至车厢内观景眼高垂距（米）

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

function createFallbackMaterial(kind, color, opts = {}) {
  if (kind === 'glass') {
    return new THREE.MeshPhysicalMaterial({
      color,
      transparent: true,
      opacity: opts.opacity ?? 0.24,
      roughness: 0.08,
      metalness: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
  return new THREE.MeshToonMaterial({
    color,
    emissive: new THREE.Color(opts.emissive ?? 0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    map: opts.map ?? null,
    emissiveMap: opts.emissiveMap ?? null,
    side: opts.side ?? THREE.FrontSide,
  });
}

function makeToonMat(materialLib, color, opts = {}) {
  if (materialLib && typeof materialLib.createAnimeToonMaterial === 'function') {
    return materialLib.createAnimeToonMaterial(color, opts);
  }
  return createFallbackMaterial('toon', color, opts);
}

function makeMetalMat(materialLib, color, opts = {}) {
  if (materialLib && typeof materialLib.createAnimeMetalMaterial === 'function') {
    return materialLib.createAnimeMetalMaterial(color, opts);
  }
  return createFallbackMaterial('metal', color, opts);
}

function makeGlassMat(materialLib, opts = {}) {
  if (materialLib && typeof materialLib.createAnimeGlassMaterial === 'function') {
    return materialLib.createAnimeGlassMaterial(opts);
  }
  return createFallbackMaterial('glass', opts.color ?? 0xd8f3ff, opts);
}

/** 绘制高 DPI 双面中文标识牌 CanvasTexture（零 Emoji，柳州复古青绿 × 暖金配色） */
function createCablewaySignTexture(title, subtitle, accentHex = '#e7be68') {
  const surf = createScaledCanvas2D(1024, 256);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  // 深柳江青墨底色 + 细腻渐层
  const grad = ctx.createLinearGradient(0, 0, 1024, 256);
  grad.addColorStop(0, '#163532');
  grad.addColorStop(0.5, '#1d443f');
  grad.addColorStop(1, '#15312e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // 顶部与底部紫荆暖金双色饰带
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 242, 1024, 14);
  ctx.fillStyle = '#e592b6';
  ctx.fillRect(0, 14, 1024, 5);

  // 内框精细双线
  ctx.strokeStyle = 'rgba(244, 223, 175, 0.78)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 28, 988, 200);
  ctx.strokeStyle = 'rgba(244, 223, 175, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(26, 36, 972, 184);

  // 两侧几何缆车微纹饰（纯 Canvas 矢量图形，零系统图标）
  for (const sx of [78, 946]) {
    ctx.save();
    ctx.translate(sx, 128);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-26, -36);
    ctx.lineTo(26, -42);
    ctx.moveTo(0, -39);
    ctx.lineTo(0, -14);
    ctx.stroke();
    ctx.strokeRect(-22, -14, 44, 34);
    ctx.fillStyle = 'rgba(216, 244, 255, 0.25)';
    ctx.fillRect(-16, -8, 32, 16);
    ctx.restore();
  }

  // 主标题（经典中文粗体）
  ctx.fillStyle = '#fbf4e2';
  ctx.font = 'bold 54px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 102);

  // 副标题
  ctx.fillStyle = accentHex;
  ctx.font = '600 30px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText(subtitle, 512, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/** 构造双面发光招牌（单 Draw Call 合并前后双面 + 钢框并入静态收集器，遵循 Toon 材质与白膜/昼夜同步） */
function createDoubleSidedSignboard(name, w, h, d, tex, frameCol, materialLib, pos, yaw = 0) {
  if (frameCol) {
    frameCol.pushBox(pos[0], pos[1], pos[2], w + 0.18, h + 0.18, d, yaw);
  }

  let signMesh = null;
  let signMat = null;
  if (tex) {
    signMat = makeToonMat(materialLib, 0xffffff, {
      map: tex,
      emissive: 0xfff4d8,
      emissiveMap: tex,
      emissiveIntensity: 0.42,
      nightEmissiveIntensity: 1.45,
      clayColor: 0xe6e0d4,
      rimStrength: 0.04,
    });

    const hw = w * 0.5;
    const hh = h * 0.5;
    const zf = d * 0.5 + 0.016;
    const positions = new Float32Array([
      // Front (+Z)
      -hw, -hh, zf,
       hw, -hh, zf,
       hw,  hh, zf,
      -hw,  hh, zf,
      // Back (-Z, horizontally mirrored for readable text from rear)
       hw, -hh, -zf,
      -hw, -hh, -zf,
      -hw,  hh, -zf,
       hw,  hh, -zf,
    ]);
    const normals = new Float32Array([
      0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
      0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    ]);
    const uvs = new Float32Array([
      0, 0,  1, 0,  1, 1,  0, 1,
      0, 0,  1, 0,  1, 1,  0, 1,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);

    signMesh = new THREE.Mesh(geo, signMat);
    signMesh.name = `${name}_Faces`;
    signMesh.position.set(pos[0], pos[1], pos[2]);
    signMesh.rotation.y = yaw;
    signMesh.castShadow = false;
    signMesh.receiveShadow = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.obstacle = false;
    signMesh.userData.walkable = false;
  }

  return { mesh: signMesh, signMat };
}

/** 构造单节 360° 全景玻璃观光轿厢的多材质局部 BufferGeometry（原点在钢缆抱索点，+Z 为前进方向） */
function buildPanoramicGondolaGeometries() {
  const silverCol = createCollector();
  const darkCol = createCollector();
  const accentCol = createCollector();
  const woodCol = createCollector();
  const glassCol = createCollector();
  const glowCol = createCollector();

  // 1) 顶部抱索器 + 优雅曲线鹅颈吊臂（从 y = 0 垂挂至车顶 y = -2.95m）
  darkCol.pushBox(0, 0.0, 0, 0.28, 0.24, 0.68, 0);
  accentCol.pushBox(0, 0.06, 0, 0.32, 0.08, 0.42, 0);
  const hangerCurve = [
    [0, -0.08, 0],
    [0.24, -0.78, 0],
    [0.34, -1.62, 0],
    [0.22, -2.35, 0],
    [0.0, -2.96, 0],
  ];
  silverCol.pushPolylineTube(hangerCurve, 0.068, 8);
  // 减震悬吊顶盘
  darkCol.pushCylinder(0, -3.08, 0, 0.34, 0.24, 0.18, 10);

  // 2) 全景玻璃轿厢主体（宽 W = 1.84m 沿 X，长 L = 2.44m 沿 Z，高 H = 2.24m，顶 y = -3.08m，底 y = -5.32m）
  const roofY = -3.08;
  const cabH = 2.24;
  const floorY = roofY - cabH; // -5.32m
  const cabW = 1.84;
  const cabL = 2.44;
  const halfW = cabW * 0.5;
  const halfL = cabL * 0.5;

  // 弧形香槟银顶盖框架（中央保留全景采光天窗）
  silverCol.pushBox(0, roofY - 0.09, halfL - 0.14, cabW, 0.18, 0.28, 0);
  silverCol.pushBox(0, roofY - 0.09, -(halfL - 0.14), cabW, 0.18, 0.28, 0);
  silverCol.pushBox(halfW - 0.14, roofY - 0.09, 0, 0.28, 0.18, cabL - 0.56, 0);
  silverCol.pushBox(-(halfW - 0.14), roofY - 0.09, 0, 0.28, 0.18, cabL - 0.56, 0);
  // 顶盖中央结构细纵梁 + 宽幅暖金天顶柔光灯板 & 四周内嵌暗槽灯带
  silverCol.pushBox(0, roofY - 0.06, 0, 0.18, 0.10, cabL - 0.44, 0);
  glowCol.pushBox(0, roofY - 0.145, 0, 0.34, 0.045, cabL - 0.56, 0);
  glowCol.pushBox(halfW - 0.20, roofY - 0.215, 0, 0.055, 0.045, cabL - 0.48, 0);
  glowCol.pushBox(-(halfW - 0.20), roofY - 0.215, 0, 0.055, 0.045, cabL - 0.48, 0);
  glowCol.pushBox(0, roofY - 0.215, halfL - 0.20, cabW - 0.48, 0.045, 0.055, 0);
  glowCol.pushBox(0, roofY - 0.215, -(halfL - 0.20), cabW - 0.48, 0.045, 0.055, 0);
  // 顶檐外沿柔和暖金灯冠饰条（百里柳江夜空悬浮灯笼剪影）
  // 全景天窗透光玻璃
  glassCol.pushBox(0, roofY - 0.06, 0, cabW - 0.48, 0.03, cabL - 0.52, 0);

  // 下半部流线香槟银围裙 + 柳州洋紫荆粉紫腰线饰带 + 底部防撞底盘
  const skirtH = 0.68;
  const skirtTopY = floorY + skirtH;
  // 底部实心底板（厚 0.12m）+ 内部温暖雪松木地板
  darkCol.pushBox(0, floorY + 0.04, 0, cabW - 0.16, 0.10, cabL - 0.16, 0);
  woodCol.pushBox(0, floorY + 0.11, 0, cabW - 0.18, 0.06, cabL - 0.18, 0);

  // 四周中空围裙外壳（厚 0.08m，内部完全透空可见座椅！）
  const wallT = 0.08;
  const skirtMidY = floorY + 0.10 + (skirtH - 0.10) * 0.5;
  const skirtWallH = skirtH - 0.10;
  silverCol.pushBox(halfW - wallT * 0.5, skirtMidY, 0, wallT, skirtWallH, cabL - 0.06, 0);
  silverCol.pushBox(-(halfW - wallT * 0.5), skirtMidY, 0, wallT, skirtWallH, cabL - 0.06, 0);
  silverCol.pushBox(0, skirtMidY, halfL - wallT * 0.5, cabW - 0.06, skirtWallH, wallT, 0);
  silverCol.pushBox(0, skirtMidY, -(halfL - wallT * 0.5), cabW - 0.06, skirtWallH, wallT, 0);

  // 洋紫荆粉紫腰线环带（高辨识度百里柳江配色）
  accentCol.pushBox(halfW + 0.005, skirtTopY - 0.09, 0, 0.03, 0.14, cabL - 0.02, 0);
  accentCol.pushBox(-(halfW + 0.005), skirtTopY - 0.09, 0, 0.03, 0.14, cabL - 0.02, 0);
  accentCol.pushBox(0, skirtTopY - 0.09, halfL + 0.005, cabW - 0.02, 0.14, 0.03, 0);
  accentCol.pushBox(0, skirtTopY - 0.09, -(halfL + 0.005), cabW - 0.02, 0.14, 0.03, 0);

  // 四周纤细深钢转角立柱与中柱（保证 360° 通透视野）
  const winBotY = skirtTopY;
  const winTopY = roofY - 0.18;
  const winH = winTopY - winBotY;
  const winMidY = (winBotY + winTopY) * 0.5;
  for (const [ox, oz] of [
    [-halfW + 0.05, -halfL + 0.05],
    [halfW - 0.05, -halfL + 0.05],
    [halfW - 0.05, halfL - 0.05],
    [-halfW + 0.05, halfL - 0.05],
    [-halfW + 0.05, 0],
    [halfW - 0.05, 0],
  ]) {
    darkCol.pushBox(ox, winMidY, oz, 0.075, winH + 0.04, 0.075, 0);
  }
  // 上下纤细窗框压条
  darkCol.pushBox(halfW - 0.04, winBotY + 0.02, 0, 0.08, 0.05, cabL - 0.04, 0);
  darkCol.pushBox(-(halfW - 0.04), winBotY + 0.02, 0, 0.08, 0.05, cabL - 0.04, 0);
  darkCol.pushBox(0, winBotY + 0.02, halfL - 0.04, cabW - 0.04, 0.05, 0.08, 0);
  darkCol.pushBox(0, winBotY + 0.02, -(halfL - 0.04), cabW - 0.04, 0.05, 0.08, 0);

  // 四面独立薄透明全景玻璃窗板（真实中空透视，绝非实心黑盒！）
  fitGondola({
    dark: darkCol,
    fascia: accentCol,
    trim: silverCol,
    glass: glassCol,
    glow: glowCol,
    w: halfW,
    l: halfL,
    top: roofY,
    base: floorY,
    sill: winBotY,
    ceiling: winTopY,
    panoramic: true,
  });

  // 3) 真实可见内部座舱细部：面对面实木长凳 + 靠背 + 银色中柱扶手与安全扶栏
  for (const sz of [-1, 1]) {
    const seatZ = sz * (halfL - 0.34);
    woodCol.pushBox(0, floorY + 0.50, seatZ, cabW - 0.28, 0.07, 0.42, 0);
    woodCol.pushBox(0, floorY + 0.72, sz * (halfL - 0.15), cabW - 0.28, 0.32, 0.06, 0);
    darkCol.pushBox(-0.55, floorY + 0.30, seatZ, 0.06, 0.36, 0.32, 0);
    darkCol.pushBox(0.55, floorY + 0.30, seatZ, 0.06, 0.36, 0.32, 0);
  }
  // 两侧靠窗竖向抓杆（让出中央 360° 无遮挡视野与宽敞腿部空间）+ 两侧窗前防护扶手横杆
  silverCol.pushCylinder(halfW - 0.2, floorY + 0.14, 0, 0.024, 0.024, cabH - 0.34, 6, {
    capBottom: false,
    capTop: false,
  });
  silverCol.pushCylinder(-(halfW - 0.2), floorY + 0.14, 0, 0.024, 0.024, cabH - 0.34, 6, {
    capBottom: false,
    capTop: false,
  });
  silverCol.pushStrut([-halfW + 0.14, winBotY + 0.24, -halfL + 0.20], [-halfW + 0.14, winBotY + 0.24, halfL - 0.20], 0.032, 0.032);
  silverCol.pushStrut([halfW - 0.14, winBotY + 0.24, -halfL + 0.20], [halfW - 0.14, winBotY + 0.24, halfL - 0.20], 0.032, 0.032);

  // 车厢外腰线暖琥珀轮廓灯带 + 四周底缘暖金灯条 + 座椅下方柔光脚窝灯
  glowCol.pushBox(0, floorY + 0.41, halfL - 0.52, cabW - 0.44, 0.035, 0.04, 0);
  glowCol.pushBox(0, floorY + 0.41, -(halfL - 0.52), cabW - 0.44, 0.035, 0.04, 0);

  return {
    silver: silverCol.toGeometry(),
    dark: darkCol.toGeometry(),
    accent: accentCol.toGeometry(),
    wood: woodCol.toGeometry(),
    glass: glassCol.toGeometry(),
    glow: glowCol.toGeometry(),
  };
}

/**
 * 构建百里柳江跨江全景玻璃缆车网（风情港滨江站 <-> 柳江南岸观景塔 <-> 马鞍山云端站）。
 *
 * @param {object} datums `resolveMaanshanYufengDatums` 返回值
 * @param {object} mapCtx `createMapContext` 返回值
 * @param {object} materialLib `ClayToonMaterialLibrary` 实例
 * @param {object} [geometryData] `public/data/geometry.json` 解析对象
 * @returns {THREE.Group} `LiujiangCrossRiverCablewayGroup`
 */
export function createLiujiangCrossRiverCableway(datums, mapCtx, materialLib, geometryData) {
  const resolvedDatums = datums || resolveMaanshanYufengDatums(geometryData, mapCtx);

  const sampleHeight = (x, z, fallback = -1.99) => {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    if (resolvedDatums && typeof resolvedDatums.sampleGround === 'function') {
      const h = resolvedDatums.sampleGround(x, z);
      if (Number.isFinite(h)) return h;
    }
    return fallback;
  };

  const root = new THREE.Group();
  root.name = 'LiujiangCrossRiverCablewayGroup';

  // ── 1. 3 座控制站/塔实测定位与净空参数 ───────────────────────────────────────
  // 1) 风情港滨江高空出发塔站 (-346, 492)：严格坐落于开阔东滨江干地（远离柳江路 z<=466 与河岸 z>=504）
  //    地面候车大厅步行直达，银钢全景玻璃直梯塔抬升跨江出发索轮至 y = 48.0m，令整条跨江段高出江面 >= 53.8m、高出云轨高架 48m+！
  const fengqingGroundY = Math.max(-1.99, sampleHeight(-346.0, 492.0, -1.99));
  const fengqingDeckY = Number((fengqingGroundY + 0.48).toFixed(3)); // ~ -1.51m（三阶平缓花岗岩踏步）
  const fengqingSheaveY = 48.0; // 48m 高空出发索轮层（全河段钢缆 >= 48.8m / 距水面 >= 53.8m）

  // 2) 柳江南岸观景 A 字钢塔 (-344, 868)：严格位于干地南岸 z > 840，落于 b#7926 与 b#7766 之间的开阔滨江绿地
  const pylonGroundY = sampleHeight(-344.0, 868.0, -1.94);
  const pylonSheaveY = 96.0;

  // 3) 马鞍山云端上站 (-318, 1422)：无缝衔接 178.6m 悬挑玻璃观景台西缘与鱼峰索道 T5 换乘平台
  const maanshanDeckY = 178.6;
  const maanshanSheaveY = 186.5;

  const nodes = [
    {
      id: 'fengqing',
      x: -346.0,
      z: 492.0,
      groundY: fengqingGroundY,
      deckY: fengqingDeckY,
      sheaveY: fengqingSheaveY,
    },
    {
      id: 'pylonSouth',
      x: -344.0,
      z: 868.0,
      groundY: pylonGroundY,
      deckY: pylonGroundY,
      sheaveY: pylonSheaveY,
    },
    {
      id: 'maanshan',
      x: -318.0,
      z: 1422.0,
      groundY: sampleHeight(-318.0, 1422.0, 159.6),
      deckY: maanshanDeckY,
      sheaveY: maanshanSheaveY,
    },
  ];

  // 计算每节点切向与横向单位向量（perp 向东 +X 为出站上山轨 side = +1，向西 -X 为返程下山轨 side = -1）
  const routeNodes = nodes.map((n, idx) => {
    const prev = nodes[Math.max(0, idx - 1)];
    const next = nodes[Math.min(nodes.length - 1, idx + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    // 在 Three.js (+X 东, +Z 南) 中，朝南前进 (0, +1) 时：东侧为 (+1, 0) = (dirZ, -dirX)
    const perpX = dirZ;
    const perpZ = -dirX;
    // makeLocalFrame(cx, cz, yaw): local +X = (cos(yaw), -sin(yaw)), local +Z = (sin(yaw), cos(yaw))
    // 令局部 +Z 对齐前进方向 (dirX, dirZ) => yaw = atan2(dirX, dirZ)
    const frameYaw = Math.atan2(dirX, dirZ);
    return { ...n, idx, dirX, dirZ, perpX, perpZ, frameYaw };
  });

  // ── 2. 跨度弧长与抛物悬链线采样器 ────────────────────────────────────────────
  // Span 0 (376m 跨江段): sagRatio = 0.015 (中心垂度 ~5.6m，江心净空 >51m)
  // Span 1 (555m 爬山段): sagRatio = 0.020 (中心垂度 ~11.1m，全程高出南岸楼宇与山坡 20m+)
  const spanSpecs = [
    {
      a: routeNodes[0],
      b: routeNodes[1],
      len: Math.hypot(routeNodes[1].x - routeNodes[0].x, routeNodes[1].z - routeNodes[0].z),
      sagRatio: 0.015,
    },
    {
      a: routeNodes[1],
      b: routeNodes[2],
      len: Math.hypot(routeNodes[2].x - routeNodes[1].x, routeNodes[2].z - routeNodes[1].z),
      sagRatio: 0.020,
    },
  ];
  const totalRouteLen = spanSpecs[0].len + spanSpecs[1].len;
  const splitU = spanSpecs[0].len / totalRouteLen; // ~0.404

  function sampleSpanCable(spanIdx, side, localU) {
    const sp = spanSpecs[spanIdx];
    const u = clamp(localU, 0, 1);
    const ax = sp.a.x + sp.a.perpX * (side * CABLE_HALF_GAUGE);
    const az = sp.a.z + sp.a.perpZ * (side * CABLE_HALF_GAUGE);
    const bx = sp.b.x + sp.b.perpX * (side * CABLE_HALF_GAUGE);
    const bz = sp.b.z + sp.b.perpZ * (side * CABLE_HALF_GAUGE);
    const sag = sp.len * sp.sagRatio;
    const x = ax + (bx - ax) * u;
    const z = az + (bz - az) * u;
    const y = sp.a.sheaveY + (sp.b.sheaveY - sp.a.sheaveY) * u - 4 * sag * u * (1 - u);
    const dyDu = (sp.b.sheaveY - sp.a.sheaveY) - 4 * sag * (1 - 2 * u);
    const dxDu = bx - ax;
    const dzDu = bz - az;
    return { x, y, z, dxDu, dyDu, dzDu };
  }

  /**
   * 沿单程路线 u ∈ [0, 1]（0 = 风情港，1 = 马鞍山）在指定轨侧 (side = +1 上山 / -1 下山) 采样钢缆位置与切向。
   * 在南岸索塔附近做轻微纵向平滑过渡，确保乘坐视角过塔柔和无顿挫。
   */
  function sampleRouteCable(uRoute, side) {
    const u = clamp(Number.isFinite(uRoute) ? uRoute : 0, 0, 1);
    const raw =
      u <= splitU
        ? sampleSpanCable(0, side, u / splitU)
        : sampleSpanCable(1, side, (u - splitU) / (1 - splitU));

    // 过南岸高塔 (u ≈ splitU) 时对切线与高程做 ±0.018 范围的平滑微调
    const blendHalf = 0.018;
    const distSplit = Math.abs(u - splitU);
    if (distSplit < blendHalf) {
      const a0 = sampleSpanCable(0, side, clamp((u - blendHalf) / splitU, 0, 1));
      const a1 = sampleSpanCable(1, side, clamp((u + blendHalf - splitU) / (1 - splitU), 0, 1));
      const w = 0.5 + 0.5 * Math.cos((distSplit / blendHalf) * Math.PI);
      const smoothY = (a0.y + a1.y) * 0.5;
      const tX = a1.x - a0.x;
      const tY = a1.y - a0.y;
      const tZ = a1.z - a0.z;
      return {
        x: raw.x,
        y: THREE.MathUtils.lerp(raw.y, smoothY, w * 0.16),
        z: raw.z,
        tx: tX,
        ty: tY,
        tz: tZ,
      };
    }

    return {
      x: raw.x,
      y: raw.y,
      z: raw.z,
      tx: raw.dxDu,
      ty: raw.dyDu,
      tz: raw.dzDu,
    };
  }

  /**
   * 进出站 C2 平滑缓行速度曲线：离站/进站首尾 8% 区间以 ~25% 巡航速平顺衔接驱动轮，中段保持平稳观景巡航速。
   */
  const EASE_W = 0.08;
  const EASE_V0 = 0.24;
  const EASE_IW = 0.5 * (1 + EASE_V0) * EASE_W;
  const EASE_TOTAL = 1 - (1 - EASE_V0) * EASE_W;

  function warpLineU(tRaw) {
    const t = clamp(tRaw, 0, 1);
    if (t < EASE_W) {
      const integ = EASE_V0 * t + (1 - EASE_V0) * (0.5 * t - (EASE_W / (2 * Math.PI)) * Math.sin((Math.PI * t) / EASE_W));
      return integ / EASE_TOTAL;
    }
    if (t > 1 - EASE_W) {
      const r = 1 - t;
      const integR = EASE_V0 * r + (1 - EASE_V0) * (0.5 * r - (EASE_W / (2 * Math.PI)) * Math.sin((Math.PI * r) / EASE_W));
      return 1 - integR / EASE_TOTAL;
    }
    return (EASE_IW + (t - EASE_W)) / EASE_TOTAL;
  }

  /** 沿全闭环 phase01 ∈ [0, 1) 采样轿厢悬吊点与前进朝向（含风情港与马鞍山双端水平迂回半圆弯） */
  function sampleCircuitPose(phase01) {
    let p = ((phase01 % 1) + 1) % 1;

    // 1) 去程：风情港 -> 马鞍山（东侧 +1 轨，p ∈ [0, LINE_FRAC)）
    if (p < LINE_FRAC) {
      const uRaw = p / LINE_FRAC;
      const u = warpLineU(uRaw);
      const s = sampleRouteCable(u, 1);
      const horiz = Math.hypot(s.tx, s.tz) || 1;
      return {
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: Math.atan2(s.tx, s.tz),
        pitch: clamp(Math.atan2(s.ty, horiz) * 0.45, -0.22, 0.22),
        swayScale: Math.sin(u * Math.PI),
      };
    }
    p -= LINE_FRAC;

    // 2) 马鞍山站水平驱动轮半圆迂回（圆心位于站心 N，与 ±3.0m 钢缆端头 0.00m 无缝相切！）
    if (p < TURN_FRAC) {
      const a = (p / TURN_FRAC) * Math.PI; // 0 -> PI
      const N = routeNodes[2];
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const x = N.x + N.perpX * (CABLE_HALF_GAUGE * cosA) + N.dirX * (CABLE_HALF_GAUGE * sinA);
      const z = N.z + N.perpZ * (CABLE_HALF_GAUGE * cosA) + N.dirZ * (CABLE_HALF_GAUGE * sinA);
      const tx = -N.perpX * sinA + N.dirX * cosA;
      const tz = -N.perpZ * sinA + N.dirZ * cosA;
      return {
        x,
        y: N.sheaveY,
        z,
        yaw: Math.atan2(tx, tz),
        pitch: 0,
        swayScale: 0.0,
      };
    }
    p -= TURN_FRAC;

    // 3) 返程：马鞍山 -> 风情港（西侧 -1 轨，p ∈ [0.5, 0.5 + LINE_FRAC)）
    if (p < LINE_FRAC) {
      const uRaw = p / LINE_FRAC;
      const u = 1 - warpLineU(uRaw);
      const s = sampleRouteCable(u, -1);
      const horiz = Math.hypot(s.tx, s.tz) || 1;
      return {
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: Math.atan2(-s.tx, -s.tz),
        pitch: clamp(Math.atan2(-s.ty, horiz) * 0.45, -0.22, 0.22),
        swayScale: Math.sin(u * Math.PI),
      };
    }
    p -= LINE_FRAC;

    // 4) 风情港站水平驱动轮半圆迂回（圆心位于站心 N，与 ±3.0m 钢缆端头 0.00m 无缝相切！）
    const a = (p / TURN_FRAC) * Math.PI; // 0 -> PI
    const N = routeNodes[0];
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const x = N.x - N.perpX * (CABLE_HALF_GAUGE * cosA) - N.dirX * (CABLE_HALF_GAUGE * sinA);
    const z = N.z - N.perpZ * (CABLE_HALF_GAUGE * cosA) - N.dirZ * (CABLE_HALF_GAUGE * sinA);
    const tx = N.perpX * sinA - N.dirX * cosA;
    const tz = N.perpZ * sinA - N.dirZ * cosA;
    return {
      x,
      y: N.sheaveY,
      z,
      yaw: Math.atan2(tx, tz),
      pitch: 0,
      swayScale: 0.0,
    };
  }

  // ── 3. 共享赛璐璐材质集（全部挂接 materialLib，零裸 MeshStandardMaterial） ────
  const silverSteelMat = makeMetalMat(materialLib, 0xdce3ec, { roughness: 0.28, clayColor: 0xe6e3dc });
  const darkSteelMat = makeMetalMat(materialLib, 0x344253, { roughness: 0.36, clayColor: 0x9b968e });
  const brassMat = makeMetalMat(materialLib, 0xdca952, { roughness: 0.25, clayColor: 0xd9d2c5 });
  const graniteLightMat = materialLib?.get?.('ybStoneLight') || makeToonMat(materialLib, 0xdcd5c8);
  const graniteWarmMat = materialLib?.get?.('ybStoneWarm') || makeToonMat(materialLib, 0xd0c6b4);
  const warmCedarMat = makeToonMat(materialLib, 0x9b7653, { clayColor: 0xd4cbc0 });
  const bauhiniaAccentMat = makeToonMat(materialLib, 0xe48cb0, { clayColor: 0xded9d2 });
  const karstBaseMat = materialLib?.get?.('myKarstCliff') || makeToonMat(materialLib, 0x9c988f);
  const stationGlassMat = makeGlassMat(materialLib, {
    color: 0xd6f2ff,
    opacity: 0.24,
    clayColor: 0xd2dfe6,
    clayOpacity: 0.26,
  });
  const gondolaGlassMat = makeGlassMat(materialLib, {
    color: 0xdff6ff,
    opacity: 0.22,
    clayColor: 0xd2dfe6,
    clayOpacity: 0.25,
  });
  const contourGlowMat = makeToonMat(materialLib, 0xffe4a6, {
    emissive: 0xffc254,
    emissiveIntensity: 0.12,
    nightEmissiveIntensity: 2.35,
    clayColor: 0xe6e2d8,
    rimStrength: 0.05,
  });
  const cabinGlowMat = makeToonMat(materialLib, 0xfff2cc, {
    emissive: 0xffc65c,
    emissiveIntensity: 0.18,
    nightEmissiveIntensity: 2.15,
    clayColor: 0xeae5dc,
    rimStrength: 0.05,
  });

  // ── 4. 严格按碰撞桶分离几何收集器（严禁把立柱/护栏混入可走甲板或无碰撞屋顶！） ──
  const walkableStoneCol = createCollector(); // obstacle=false, walkable=true
  const walkableWoodCol = createCollector(); // obstacle=false, walkable=true
  const solidStoneCol = createCollector(); // obstacle=true, walkable=false
  const solidKarstCol = createCollector(); // obstacle=true, walkable=false
  const solidSilverCol = createCollector(); // obstacle=true, walkable=false (塔腿/站柱/承重基墩)
  const solidDarkCol = createCollector(); // obstacle=true, walkable=false (幕墙立框/售票亭柱)
  const solidWoodCol = createCollector(); // obstacle=true, walkable=false (售票吧台/木柱)
  const solidGlassWallCol = createCollector(); // obstacle=true, walkable=false (侧翼幕墙玻璃)
  const thinRailMetalCol = createCollector(); // obstacle=true, isThinBarrier=true, walkable=false
  const thinRailGlassCol = createCollector(); // obstacle=true, isThinBarrier=true, walkable=false
  const overheadSilverCol = createCollector(); // obstacle=false, walkable=false (高空拱肋/驱动轮桁架/塔顶横担)
  const overheadDarkCol = createCollector(); // obstacle=false, walkable=false (缆线/索轮支架/雨棚钢框)
  const overheadWoodCol = createCollector(); // obstacle=false, walkable=false (云端站吊顶木檐)
  const overheadGlassCol = createCollector(); // obstacle=false, walkable=false (弧形采光玻璃顶棚)
  const overheadBrassCol = createCollector(); // obstacle=false, walkable=false (驱动轮毂/索轮轴)
  const overheadAccentCol = createCollector(); // obstacle=false, walkable=false (紫荆饰带)
  const contourGlowCol = createCollector(); // obstacle=false, walkable=false (暖金夜景勾边)

  // ── 5. 站点 1：风情港滨江下站 (`fengqing`, -346, 492) ─────────────────────────
  {
    const N = routeNodes[0];
    const F = makeLocalFrame(N.x, N.z, N.frameYaw); // +Z 朝南向柳江，-Z 朝北向风情港广场
    const deckY = N.deckY;
    const baseY = N.groundY;
    const sheaveY = N.sheaveY;
    const hallHalfW = 7.6; // 总宽 15.2m (x ∈ [-353.6, -338.4])
    const hallNorthZ = -6.8; // z ≈ 485.2（距柳江路 z=466 有 19m 富余！）
    const hallSouthZ = 6.0; // z ≈ 498.0（距河岸 z=504 有 6m 干地富余！）
    const hallLen = hallSouthZ - hallNorthZ;
    const hallMidZ = (hallNorthZ + hallSouthZ) * 0.5;

    // 5.1 深嵌基座 + 平坦可走花岗岩候车大平台（walkable=true, obstacle=false）
    const deepBot = baseY - 2.6;
    F.box(solidStoneCol, 0, (deepBot + deckY - 0.16) * 0.5, hallMidZ, hallHalfW * 2 + 0.4, deckY - 0.16 - deepBot, hallLen + 0.4);
    F.box(walkableStoneCol, 0, deckY - 0.08, hallMidZ, hallHalfW * 2, 0.16, hallLen);
    // 平台中部温暖木栈道候车指引带
    F.box(walkableWoodCol, 0, deckY + 0.006, hallMidZ + 0.2, 6.2, 0.02, hallLen - 1.2);

    // 5.2 北侧与西侧宽阔花岗岩迎客踏步（衔接 -1.99m 风情港亲水漫步道，3 级柔缓踏步 walkable=true）
    const [sn0x, sn0z] = F.xz(0, hallNorthZ - 1.4);
    const [sn1x, sn1z] = F.xz(0, hallNorthZ);
    buildStairFlight(walkableStoneCol, {
      start: [sn0x, sn0z],
      end: [sn1x, sn1z],
      y0: baseY,
      y1: deckY,
      width: 7.4,
      stepCount: 3,
      solidBase: true,
      baseY: baseY - 1.2,
    });
    const [sw0x, sw0z] = F.xz(-hallHalfW - 1.3, -1.0);
    const [sw1x, sw1z] = F.xz(-hallHalfW, -1.0);
    buildStairFlight(walkableStoneCol, {
      start: [sw0x, sw0z],
      end: [sw1x, sw1z],
      y0: baseY,
      y1: deckY,
      width: 4.8,
      stepCount: 3,
      solidBase: true,
      baseY: baseY - 1.2,
    });

    // 5.3 地面一层曲线银钢全景玻璃迎客大堂（archCrownY = deckY + 8.6m，视野通透亲水）
    const archZs = [-6.2, -3.6, -1.0, 1.6, 4.2, 5.6];
    const archSpanHalf = hallHalfW - 0.35;
    const lobbyCrownY = deckY + 8.6;
    const archSegs = 10;

    for (let ai = 0; ai < archZs.length; ai++) {
      const lz = archZs[ai];
      for (const sx of [-1, 1]) {
        const bx = sx * archSpanHalf;
        F.box(solidStoneCol, bx, deckY + 0.35, lz, 0.72, 0.72, 0.72);
        const pFoot = F.pt(bx, deckY + 0.65, lz);
        const pSpring = F.pt(sx * (archSpanHalf - 0.10), deckY + 4.6, lz);
        solidSilverCol.pushTube(pFoot, pSpring, 0.22, 8, { r1: 0.18 });
      }
      const ribPts = [];
      for (let k = 0; k <= archSegs; k++) {
        const u = k / archSegs;
        const xLocal = -archSpanHalf + u * (archSpanHalf * 2);
        const normX = xLocal / archSpanHalf;
        const yLocal = deckY + 4.6 + (lobbyCrownY - (deckY + 4.6)) * (1 - normX * normX);
        ribPts.push(F.pt(xLocal, yLocal, lz));
      }
      overheadSilverCol.pushPolylineTube(ribPts, 0.16, 8);
      if (ai === 0 || ai === archZs.length - 1) {
        const glowPts = ribPts.map(([gx, gy, gz]) => [gx, gy + 0.18, gz]);
        contourGlowCol.pushPolylineTube(glowPts, 0.055, 6);
      }
    }

    // 一层玻璃采光拱顶
    for (let k = 0; k < archSegs; k++) {
      const u0 = k / archSegs;
      const u1 = (k + 1) / archSegs;
      const x0 = -archSpanHalf + u0 * (archSpanHalf * 2);
      const x1 = -archSpanHalf + u1 * (archSpanHalf * 2);
      const n0 = x0 / archSpanHalf;
      const n1 = x1 / archSpanHalf;
      const y0 = deckY + 4.6 + (lobbyCrownY - (deckY + 4.6)) * (1 - n0 * n0) + 0.12;
      const y1 = deckY + 4.6 + (lobbyCrownY - (deckY + 4.6)) * (1 - n1 * n1) + 0.12;
      const qA = F.pt(x0, y0, archZs[0] - 0.30);
      const qB = F.pt(x1, y1, archZs[0] - 0.30);
      const qC = F.pt(x1, y1, archZs[archZs.length - 1] + 0.30);
      const qD = F.pt(x0, y0, archZs[archZs.length - 1] + 0.30);
      overheadGlassCol.pushQuad(qA, qD, qC, qB);
      overheadGlassCol.pushQuad(qA, qB, qC, qD);
    }

    // 5.4 东西两侧通透玻璃幕墙（obstacle=true，北入口与南江面彻底敞开）
    for (const sx of [-1, 1]) {
      const wx = sx * (archSpanHalf - 0.08);
      const segs = sx === -1 ? [[1.6, 5.6], [-6.2, -3.6]] : [[-6.2, 5.6]];
      for (const [zA, zB] of segs) {
        const zMid = (zA + zB) * 0.5;
        const zLen = zB - zA;
        F.box(solidGlassWallCol, wx, deckY + 2.4, zMid, 0.10, 4.2, zLen);
        F.box(solidDarkCol, wx, deckY + 4.55, zMid, 0.18, 0.14, zLen + 0.1);
        F.box(solidDarkCol, wx, deckY + 0.28, zMid, 0.18, 0.16, zLen + 0.1);
      }
    }

    // 5.5 东翼精致票务咨询台（obstacle=true，保持宽敞中央候车通道！）
    F.box(solidWoodCol, 5.1, deckY + 0.56, -1.8, 1.4, 1.12, 3.4);
    F.box(solidStoneCol, 5.1, deckY + 1.14, -1.8, 1.56, 0.10, 3.56);
    F.box(solidDarkCol, 5.65, deckY + 2.0, -3.3, 0.14, 3.8, 0.14);
    F.box(solidDarkCol, 5.65, deckY + 2.0, -0.3, 0.14, 3.8, 0.14);
    F.box(overheadAccentCol, 5.1, deckY + 3.85, -1.8, 1.8, 0.18, 3.7);

    // 5.6 临江（南缘）与北缘左右翼玻璃护栏（obstacle=true, isThinBarrier=true）
    const southRailPts = [
      F.pt(-hallHalfW + 0.25, deckY, hallSouthZ - 0.18),
      F.pt(hallHalfW - 0.25, deckY, hallSouthZ - 0.18),
    ];
    buildRailingRun(thinRailMetalCol, southRailPts, 0, {
      height: 1.14,
      bars: 2,
      postSpacing: 1.9,
      railRadius: 0.032,
      topRailRadius: 0.045,
      postRadius: 0.042,
    });
    F.box(thinRailGlassCol, 0, deckY + 0.56, hallSouthZ - 0.18, hallHalfW * 2 - 0.6, 0.96, 0.05);

    for (const sx of [-1, 1]) {
      const rA = F.pt(sx * 4.0, deckY, hallNorthZ + 0.18);
      const rB = F.pt(sx * (hallHalfW - 0.25), deckY, hallNorthZ + 0.18);
      buildRailingRun(thinRailMetalCol, [rA, rB], 0, {
        height: 1.12,
        bars: 2,
        postSpacing: 1.8,
        railRadius: 0.03,
        topRailRadius: 0.042,
        postRadius: 0.04,
      });
      F.box(thinRailGlassCol, sx * (4.0 + (hallHalfW - 4.25) * 0.5), deckY + 0.55, hallNorthZ + 0.18, hallHalfW - 4.25, 0.94, 0.05);
    }

    // 5.7 48m 风情港滨江银钢全景玻璃高空出发塔（100% 位于干地 z <= 498.0，0 侵入水域与柳江路！）
    //     4 根优雅收分银白巨柱 + 中央全景玻璃观光直梯竖井 + 42.3m 悬挑高空登车廊 + 48.0m 驱动回转轮仓！
    const skyDeckY = 42.3; // 低于轿厢底面 (48.0 - 5.32 = 42.68m)，登车廊与轿厢无缝衔接零穿模！
    const bullZ = 0.0;
    const bullY = sheaveY; // 48.0m
    const skyRoofCrownY = bullY + 4.2; // 52.2m
    const towerSplitY = deckY + 14.0;
    const legBotX = 5.95;
    const legTopX = 4.90; // 大于 ±4.0m 轿厢迂回包络，净空富余 0.9m！
    const legBotZ = 4.55;
    const legTopZ = 4.25;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pBot = F.pt(sx * legBotX, deckY, sz * legBotZ);
        const pTop = F.pt(sx * legTopX, skyDeckY, sz * legTopZ);
        const tSplit = clamp((towerSplitY - deckY) / (skyDeckY - deckY), 0.15, 0.4);
        const pMid = [
          pBot[0] + (pTop[0] - pBot[0]) * tSplit,
          pBot[1] + (pTop[1] - pBot[1]) * tSplit,
          pBot[2] + (pTop[2] - pBot[2]) * tSplit,
        ];
        // 实心重型柱墩与下部防撞塔腿（obstacle=true）
        F.box(solidStoneCol, sx * legBotX, deckY + 0.75, sz * legBotZ, 1.35, 1.5, 1.35);
        solidSilverCol.pushTube(pBot, pMid, 0.56, 10, { r1: 0.48 });
        // 上部收分银白塔柱（升至 42.3m 高空平台并续接至 49.4m 顶棚纵梁）
        overheadSilverCol.pushTube(pMid, pTop, 0.48, 10, { r1: 0.36 });
        overheadSilverCol.pushTube(pTop, F.pt(sx * legTopX, bullY + 1.35, sz * legTopZ), 0.34, 8, { r1: 0.28 });

        // 沿四根巨柱外棱的竖向暖金夜景光带（百里柳江北岸地标塔光柱！）
        contourGlowCol.pushTube(
          F.pt(sx * (legBotX + 0.42), deckY + 3.0, sz * (legBotZ + 0.25)),
          F.pt(sx * (legTopX + 0.32), skyDeckY - 0.5, sz * (legTopZ + 0.20)),
          0.068,
          6
        );
      }
    }

    // 4 层纤细水平银白环梁 + 精致菱形 K 撑 + 洋紫荆粉金环饰带
    const ringLevels = [13.5, 23.0, 32.5, skyDeckY];
    for (let ri = 0; ri < ringLevels.length; ri++) {
      const y1 = ringLevels[ri];
      const f1 = clamp((y1 - deckY) / (skyDeckY - deckY), 0, 1);
      const rx1 = legBotX + (legTopX - legBotX) * f1;
      const rz1 = legBotZ + (legTopZ - legBotZ) * f1;
      const c0 = F.pt(-rx1, y1, -rz1);
      const c1 = F.pt(rx1, y1, -rz1);
      const c2 = F.pt(rx1, y1, rz1);
      const c3 = F.pt(-rx1, y1, rz1);
      overheadSilverCol.pushStrut(c0, c1, 0.34, 0.38);
      overheadSilverCol.pushStrut(c1, c2, 0.34, 0.38);
      overheadSilverCol.pushStrut(c2, c3, 0.34, 0.38);
      overheadSilverCol.pushStrut(c3, c0, 0.34, 0.38);
      if (ri === 1 || ri === 3) {
        overheadAccentCol.pushStrut(
          F.pt(-rx1 - 0.14, y1 + 0.20, rz1 + 0.14),
          F.pt(rx1 + 0.14, y1 + 0.20, rz1 + 0.14),
          0.12,
          0.12
        );
      }
      if (ri > 0) {
        const y0 = ringLevels[ri - 1];
        const f0 = clamp((y0 - deckY) / (skyDeckY - deckY), 0, 1);
        const rx0 = legBotX + (legTopX - legBotX) * f0;
        const rz0 = legBotZ + (legTopZ - legBotZ) * f0;
        // 东西两翼 X 斜撑（南北立面保通透！）
        for (const sx of [-1, 1]) {
          overheadDarkCol.pushStrut(F.pt(sx * rx0, y0, -rz0), F.pt(sx * rx1, y1, rz1), 0.13, 0.13);
          overheadDarkCol.pushStrut(F.pt(sx * rx0, y0, rz0), F.pt(sx * rx1, y1, -rz1), 0.13, 0.13);
        }
      }
    }

    // 中央直通 42.3m 高空出发廊的全景玻璃观光电梯竖井（位于 local z ∈ [+1.2, +4.0]，远离北侧候车区 z=-3.5，且严停于 skyDeckY 下方零挡轿厢！）
    const elevZMid = 2.6;
    const elevW = 3.4;
    const elevD = 2.5;
    const elevTopY = skyDeckY - 0.15;
    const elevH = elevTopY - deckY;
    // 底层 4.5m 玻璃井壁与深钢角柱入 solid（obstacle=true），上部入 overhead（0 地面阻塞）
    const elevLowH = 4.6;
    F.box(solidGlassWallCol, 0, deckY + elevLowH * 0.5, elevZMid, elevW, elevLowH, elevD);
    F.box(overheadGlassCol, 0, deckY + elevLowH + (elevH - elevLowH) * 0.5, elevZMid, elevW, elevH - elevLowH, elevD);
    for (const sx of [-elevW * 0.5, elevW * 0.5]) {
      for (const sz of [elevZMid - elevD * 0.5, elevZMid + elevD * 0.5]) {
        F.box(solidDarkCol, sx, deckY + elevLowH * 0.5, sz, 0.18, elevLowH, 0.18);
        F.box(overheadDarkCol, sx, deckY + elevLowH + (elevH - elevLowH) * 0.5, sz, 0.16, elevH - elevLowH, 0.16);
      }
    }
    // 观光电梯井内垂直暖金光脊
    contourGlowCol.pushTube(F.pt(0, deckY + 2.0, elevZMid + elevD * 0.52), F.pt(0, elevTopY - 0.6, elevZMid + elevD * 0.52), 0.08, 6);

    // 5.8 42.3m 悬挑高空全景登车廊 + 48.0m 驱动回转轮仓 + 52.2m 曲线银钢飞翼玻璃冠顶
    const skyHalfW = 6.5;
    const skyNorthZ = -5.6;
    const skySouthZ = 6.2;
    const skyMidZ = (skyNorthZ + skySouthZ) * 0.5;
    const skyLen = skySouthZ - skyNorthZ;
    // 高空登车甲板与周边玻璃护栏
    F.box(overheadSilverCol, 0, skyDeckY - 0.22, skyMidZ, skyHalfW * 2, 0.44, skyLen);
    F.box(overheadWoodCol, 0, skyDeckY + 0.02, skyMidZ, skyHalfW * 2 - 0.8, 0.06, skyLen - 0.8);
    F.box(overheadGlassCol, -skyHalfW + 0.15, skyDeckY + 0.65, skyMidZ, 0.06, 1.15, skyLen - 0.4);
    F.box(overheadGlassCol, skyHalfW - 0.15, skyDeckY + 0.65, skyMidZ, 0.06, 1.15, skyLen - 0.4);
    F.box(overheadGlassCol, 0, skyDeckY + 0.65, skyNorthZ + 0.15, skyHalfW * 2 - 0.4, 1.15, 0.06);
    contourGlowCol.pushStrut(F.pt(-skyHalfW, skyDeckY + 0.04, skySouthZ), F.pt(skyHalfW, skyDeckY + 0.04, skySouthZ), 0.09, 0.09);
    contourGlowCol.pushStrut(F.pt(-skyHalfW, skyDeckY + 0.04, skyNorthZ), F.pt(skyHalfW, skyDeckY + 0.04, skyNorthZ), 0.08, 0.08);

    // 高空站 5 道曲线银钢冠顶拱肋 + 玻璃天棚（y = 49.3m -> 52.2m，高悬于 48.0m 驱动轮上方）
    const skyArchZs = [-5.0, -2.4, 0.2, 2.8, 5.4];
    for (let ai = 0; ai < skyArchZs.length; ai++) {
      const lz = skyArchZs[ai];
      const ribPts = [];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        const xLocal = -skyHalfW + u * (skyHalfW * 2);
        const normX = xLocal / skyHalfW;
        const yLocal = bullY + 1.35 + (skyRoofCrownY - (bullY + 1.35)) * (1 - normX * normX);
        ribPts.push(F.pt(xLocal, yLocal, lz));
      }
      overheadSilverCol.pushPolylineTube(ribPts, 0.18, 8);
      if (ai === 0 || ai === skyArchZs.length - 1) {
        contourGlowCol.pushPolylineTube(ribPts.map(([gx, gy, gz]) => [gx, gy + 0.20, gz]), 0.065, 6);
      }
    }
    for (let k = 0; k < 8; k++) {
      const u0 = k / 8;
      const u1 = (k + 1) / 8;
      const x0 = -skyHalfW + u0 * (skyHalfW * 2);
      const x1 = -skyHalfW + u1 * (skyHalfW * 2);
      const n0 = x0 / skyHalfW;
      const n1 = x1 / skyHalfW;
      const y0 = bullY + 1.35 + (skyRoofCrownY - (bullY + 1.35)) * (1 - n0 * n0) + 0.12;
      const y1 = bullY + 1.35 + (skyRoofCrownY - (bullY + 1.35)) * (1 - n1 * n1) + 0.12;
      const qA = F.pt(x0, y0, skyArchZs[0] - 0.35);
      const qB = F.pt(x1, y1, skyArchZs[0] - 0.35);
      const qC = F.pt(x1, y1, skyArchZs[skyArchZs.length - 1] + 0.35);
      const qD = F.pt(x0, y0, skyArchZs[skyArchZs.length - 1] + 0.35);
      overheadGlassCol.pushQuad(qA, qD, qC, qB);
      overheadGlassCol.pushQuad(qA, qB, qC, qD);
    }

    // 48.0m 驱动桁架箱梁 + 6m 直径银金驱动大轮 + 南侧 8 轮出发导向托轮组
    for (const sx of [-1, 1]) {
      overheadSilverCol.pushStrut(
        F.pt(sx * legTopX, bullY - 0.48, -5.0),
        F.pt(sx * legTopX, bullY - 0.48, 6.4),
        0.46,
        0.56
      );
      for (const du of [-1.2, -0.4, 0.4, 1.2]) {
        F.box(overheadDarkCol, sx * CABLE_HALF_GAUGE, bullY - 0.14, 4.6 + du, 0.24, 0.42, 0.42);
        F.box(overheadBrassCol, sx * CABLE_HALF_GAUGE, bullY - 0.14, 4.6 + du, 0.32, 0.16, 0.16);
      }
    }
    overheadSilverCol.pushStrut(F.pt(-legTopX - 0.2, bullY - 0.48, bullZ), F.pt(legTopX + 0.2, bullY - 0.48, bullZ), 0.50, 0.58);
    overheadSilverCol.pushStrut(F.pt(-legTopX - 0.2, bullY - 0.48, 4.6), F.pt(legTopX + 0.2, bullY - 0.48, 4.6), 0.42, 0.48);
    const [bx, bz] = F.xz(0, bullZ);
    overheadSilverCol.pushCylinder(bx, bullY - 0.22, bz, CABLE_HALF_GAUGE + 0.18, CABLE_HALF_GAUGE + 0.18, 0.34, 24);
    overheadDarkCol.pushCylinder(bx, bullY - 0.18, bz, CABLE_HALF_GAUGE - 0.36, CABLE_HALF_GAUGE - 0.36, 0.38, 20);
    overheadBrassCol.pushCylinder(bx, bullY - 0.52, bz, 0.68, 0.68, 1.05, 14);
    // 驱动轮北半圆回转钢缆闭环（与双股跨江钢缆 0.00m 无缝相切）
    const fqArcPts = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      fqArcPts.push(F.pt(-CABLE_HALF_GAUGE * Math.cos(a), bullY, -CABLE_HALF_GAUGE * Math.sin(a)));
    }
    overheadDarkCol.pushPolylineTube(fqArcPts, 0.085, 6);
    // 地面平台南侧夜景暖金边带
    contourGlowCol.pushStrut(
      F.pt(-hallHalfW, deckY + 0.04, hallSouthZ),
      F.pt(hallHalfW, deckY + 0.04, hallSouthZ),
      0.08,
      0.08
    );

    // 5.9 醒目双面发光中式招牌（面向风情港广场与柳江路，仅 1 Draw Call！）
    const fqSignTex = createCablewaySignTexture(
      '百里柳江跨江缆车 · 直达马鞍山顶',
      '风情港高空缆车塔  ·  360° 全景玻璃轿厢  ·  靠近按 F 登车',
      '#eac36b'
    );
    const [sigX, sigZ] = F.xz(0, hallNorthZ - 0.12);
    const fqSign = createDoubleSidedSignboard(
      'CrossRiver_FengqingSignboard',
      8.8,
      2.15,
      0.28,
      fqSignTex,
      overheadDarkCol,
      materialLib,
      [sigX, deckY + 5.65, sigZ],
      N.frameYaw + Math.PI
    );
    if (fqSign.mesh) root.add(fqSign.mesh);
    for (const sx of [-3.6, 3.6]) {
      overheadDarkCol.pushTube(
        F.pt(sx, deckY + 6.7, hallNorthZ - 0.12),
        F.pt(sx, deckY + 8.3, archZs[0]),
        0.055,
        6
      );
    }
  }

  // ── 6. 站点 2：柳江南岸观景 A 字钢塔 (`pylonSouth`, -344, 868, sheaveY = 96.0m) ──
  {
    const N = routeNodes[1];
    const F = makeLocalFrame(N.x, N.z, N.frameYaw);
    const gY = N.groundY;
    const topY = N.sheaveY - 1.35; // 90.65m
    const legSpreadBot = 3.1; // 底部腿距 ±3.1m（总宽 6.2m，严避东侧 b#7766！）
    const legSpreadTop = 1.45; // 顶部优雅收分至 ±1.45m
    const deepFootY = gY - 3.8; // 深埋地下 -3.8m 绝不悬空

    // 6.1 八角形景观石材基台 + 双侧重力混凝土锚固墩（obstacle=true）
    solidStoneCol.pushCylinder(N.x, deepFootY, N.z, 4.45, 4.20, gY + 0.65 - deepFootY, 8);
    // 基台外围低矮防护栏（isThinBarrier=true）
    const plinthRing = [];
    for (let i = 0; i <= 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      plinthRing.push([N.x + Math.cos(ang) * 4.05, gY + 0.65, N.z + Math.sin(ang) * 4.05]);
    }
    buildRailingRun(thinRailMetalCol, plinthRing, 0, {
      height: 0.96,
      bars: 2,
      postSpacing: 2.2,
      railRadius: 0.032,
      topRailRadius: 0.044,
      postRadius: 0.04,
    });

    // 6.2 细长收分银白 A 字双腿主塔（下部 0..16m 入 solidSilverCol，高空段亦保结构实感）
    const bayCount = 7;
    const splitObstacleY = gY + 14.0;
    for (const side of [-1, 1]) {
      const [bx, bz] = F.xz(side * legSpreadBot, 0);
      solidStoneCol.pushBox(bx, gY + 1.05, bz, 1.85, 1.8, 2.2, N.frameYaw);

      const pBot = F.pt(side * legSpreadBot, gY + 1.6, 0);
      const pTop = F.pt(side * legSpreadTop, topY, 0);
      // 下部实心抗撞段 + 上部高耸塔腿
      const tSplit = clamp((splitObstacleY - pBot[1]) / (pTop[1] - pBot[1]), 0.1, 0.3);
      const pMid = [
        pBot[0] + (pTop[0] - pBot[0]) * tSplit,
        pBot[1] + (pTop[1] - pBot[1]) * tSplit,
        pBot[2] + (pTop[2] - pBot[2]) * tSplit,
      ];
      solidSilverCol.pushTube(pBot, pMid, 0.66, 10, { r1: 0.56 });
      overheadSilverCol.pushTube(pMid, pTop, 0.56, 10, { r1: 0.34 });

      // 沿塔身外棱的暖金夜景立面光带（远观如柳江南岸竖向光柱地标！）
      const gBot = F.pt(side * (legSpreadBot + 0.45), gY + 3.2, 0);
      const gTop = F.pt(side * (legSpreadTop + 0.32), topY - 1.2, 0);
      contourGlowCol.pushTube(gBot, gTop, 0.075, 6);

      // 前后纵向斜撑（底部稳定性加强）
      for (const sz of [-1, 1]) {
        const sFoot = F.pt(side * legSpreadBot, gY + 1.4, sz * 1.15);
        const sUp = [
          pBot[0] + (pTop[0] - pBot[0]) * 0.24,
          pBot[1] + (pTop[1] - pBot[1]) * 0.24,
          pBot[2] + (pTop[2] - pBot[2]) * 0.24,
        ];
        solidDarkCol.pushTube(sFoot, sUp, 0.14, 6, { r1: 0.10 });
      }
    }

    // 6.3 7 层现代建筑感菱形/K 形水平与斜向拉撑
    for (let k = 0; k < bayCount; k++) {
      const f0 = 0.08 + (k / bayCount) * 0.86;
      const f1 = 0.08 + ((k + 1) / bayCount) * 0.86;
      const y0 = gY + 1.6 + (topY - (gY + 1.6)) * f0;
      const y1 = gY + 1.6 + (topY - (gY + 1.6)) * f1;
      const s0 = legSpreadBot + (legSpreadTop - legSpreadBot) * f0;
      const s1 = legSpreadBot + (legSpreadTop - legSpreadBot) * f1;
      const l0 = F.pt(-s0, y0, 0);
      const r0 = F.pt(s0, y0, 0);
      const l1 = F.pt(-s1, y1, 0);
      const r1 = F.pt(s1, y1, 0);
      const midTop = F.pt(0, y1, 0);

      const targetSilver = y1 < splitObstacleY ? solidSilverCol : overheadSilverCol;
      const targetDark = y1 < splitObstacleY ? solidDarkCol : overheadDarkCol;
      targetSilver.pushStrut(l1, r1, 0.30, 0.34);
      targetDark.pushStrut(l0, midTop, 0.14, 0.14);
      targetDark.pushStrut(r0, midTop, 0.14, 0.14);
    }

    // 6.4 塔顶展翼式银白钢横担（总宽 9.4m）+ 两侧 8 轮铰接托索滑轮组（sheaveY = 92.0m）
    const wingHalfW = 4.7;
    overheadSilverCol.pushStrut(F.pt(-wingHalfW, topY, 0), F.pt(wingHalfW, topY, 0), 0.62, 0.78);
    contourGlowCol.pushStrut(F.pt(-wingHalfW, topY + 0.42, 0), F.pt(wingHalfW, topY + 0.42, 0), 0.08, 0.08);
    // 顶部细塔冠避雷针饰尖
    overheadSilverCol.pushCylinder(N.x, topY + 0.35, N.z, 0.36, 0.12, 3.6, 8);
    overheadBrassCol.pushCylinder(N.x, topY + 3.95, N.z, 0.14, 0.03, 1.8, 8);

    // 塔顶检修走道护栏
    buildRailingRun(
      overheadDarkCol,
      [F.pt(-wingHalfW + 0.2, topY + 0.38, 0), F.pt(wingHalfW - 0.2, topY + 0.38, 0)],
      0,
      { height: 1.05, bars: 2, postSpacing: 1.8, railRadius: 0.035, topRailRadius: 0.048, postRadius: 0.04 }
    );

    for (const side of [-1, 1]) {
      // 展翼斜撑
      overheadSilverCol.pushStrut(
        F.pt(side * (legSpreadTop + 0.12), topY - 4.2, 0),
        F.pt(side * (wingHalfW - 0.45), topY - 0.18, 0),
        0.26,
        0.26
      );
      // 8 轮托索均衡梁（沿路线方向延伸 ±2.1m，托住 376m 跨江 + 555m 爬山大跨缆线）
      const sx = side * CABLE_HALF_GAUGE;
      overheadDarkCol.pushStrut(F.pt(sx, topY, 0), F.pt(sx, N.sheaveY - 0.22, 0), 0.34, 0.38);
      overheadDarkCol.pushStrut(
        F.pt(sx, N.sheaveY - 0.28, -2.25),
        F.pt(sx, N.sheaveY - 0.28, 2.25),
        0.28,
        0.34
      );
      for (const dz of [-1.8, -1.2, -0.6, 0.0, 0.6, 1.2, 1.8]) {
        F.box(overheadDarkCol, sx, N.sheaveY - 0.08, dz, 0.22, 0.44, 0.44);
        F.box(overheadBrassCol, sx, N.sheaveY - 0.08, dz, 0.32, 0.16, 0.16);
      }
    }
  }

  // ── 7. 站点 3：马鞍山云端上站 (`maanshan`, -318, 1422, deckY=178.6m, sheaveY=186.5m) ──
  {
    const N = routeNodes[2];
    // 使用正交世界轴对齐云端站甲板（x ∈ [-322.5, -311.2], z ∈ [1418.0, 1428.0]），无缝对接 178.6m 玻璃观景台与 T5 换乘平台！
    const deckY = N.deckY; // 178.6m
    const sheaveY = N.sheaveY; // 186.5m
    const minX = -322.5;
    const maxX = -311.2;
    const minZ = 1418.0;
    const maxZ = 1428.0;
    const midX = (minX + maxX) * 0.5; // -316.85
    const midZ = (minZ + maxZ) * 0.5; // 1423.0
    const spanX = maxX - minX; // 11.3m
    const spanZ = maxZ - minZ; // 10.0m

    // 7.1 深入马鞍山岩体的实心重力承台与悬挑托岩基础（178.6m -> 156.5m，彻底杜绝山顶悬空！）
    const rockFootY = Math.min(N.groundY - 3.5, 156.5);
    solidKarstCol.pushBox(midX - 0.4, (rockFootY + deckY - 0.5) * 0.5, midZ + 0.6, spanX - 1.2, deckY - 0.5 - rockFootY, spanZ - 1.2, 0);
    solidStoneCol.pushBox(midX, deckY - 1.15, midZ, spanX + 0.3, 1.9, spanZ + 0.3, 0);
    // 4 根北侧斜撑钢柱托住悬挑平台北缘
    for (const sx of [-321.4, -318.2, -315.0, -312.2]) {
      solidDarkCol.pushTube([sx, deckY - 0.35, minZ + 0.4], [sx, deckY - 7.2, minZ + 3.8], 0.24, 8);
    }

    // 7.2 平坦可走暖木 × 花岗岩云端换乘大甲板（y = 178.6m, walkable=true, obstacle=false）
    walkableStoneCol.pushBox(midX, deckY - 0.10, midZ, spanX, 0.20, spanZ, 0);
    walkableWoodCol.pushBox(midX + 0.4, deckY + 0.008, midZ, spanX - 1.6, 0.02, spanZ - 1.2, 0);

    // 7.3 轻盈悬挑暖木 + 玻璃上站雨棚与迂回驱动轮仓（北缘全通透无实体墙，100% 保护 270° 北向观景视野！）
    const roofY = sheaveY + 1.45; // 187.95m
    // 4 根修长深钢包木立柱位于平台四角外缘（距索道 ±3.0m 迂回包络净空 >= 1.4m，绝不遮挡视野与轿厢！）
    const colPositions = [
      [-322.0, 1418.6],
      [-322.0, 1427.3],
      [-312.2, 1427.3],
      [-312.2, 1418.6],
    ];
    for (const [cx, cz] of colPositions) {
      solidStoneCol.pushCylinder(cx, deckY, cz, 0.34, 0.30, 0.45, 8);
      solidDarkCol.pushCylinder(cx, deckY + 0.45, cz, 0.22, 0.20, roofY - 0.4 - (deckY + 0.45), 10);
      solidWoodCol.pushCylinder(cx, deckY + 0.50, cz, 0.25, 0.25, 2.2, 8);
    }

    // 高空悬挑暖木吊顶 + 银白纤薄轻翼挑檐（overhead, obstacle=false）
    overheadSilverCol.pushBox(midX, roofY, midZ, spanX + 0.4, 0.26, spanZ + 0.2, 0);
    overheadWoodCol.pushBox(midX, roofY - 0.18, midZ, spanX - 0.6, 0.14, spanZ - 0.8, 0);
    overheadGlassCol.pushBox(midX, roofY + 0.16, midZ, 6.8, 0.06, 6.2, 0);
    overheadAccentCol.pushBox(midX, roofY + 0.14, minZ - 0.02, spanX + 0.5, 0.14, 0.16, 0);

    // 悬空驱动回转轮仓（y = 186.5m，圆心精准对齐站心 z = 0，与双股钢缆 0.00m 相切！）
    const NF = makeLocalFrame(N.x, N.z, N.frameYaw);
    const bullZ = 0.0;
    const [bx, bz] = NF.xz(0, bullZ);
    overheadSilverCol.pushStrut(NF.pt(-4.2, sheaveY - 0.55, bullZ), NF.pt(4.2, sheaveY - 0.55, bullZ), 0.42, 0.48);
    overheadSilverCol.pushStrut(NF.pt(-4.2, sheaveY - 0.55, -2.6), NF.pt(4.2, sheaveY - 0.55, -2.6), 0.38, 0.42);
    overheadSilverCol.pushCylinder(bx, sheaveY - 0.22, bz, CABLE_HALF_GAUGE + 0.18, CABLE_HALF_GAUGE + 0.18, 0.34, 24);
    overheadDarkCol.pushCylinder(bx, sheaveY - 0.18, bz, CABLE_HALF_GAUGE - 0.36, CABLE_HALF_GAUGE - 0.36, 0.38, 20);
    overheadBrassCol.pushCylinder(bx, sheaveY - 0.48, bz, 0.64, 0.64, 0.96, 14);
    // 驱动轮南半圆回转钢缆闭环（与双股爬山钢缆 0.00m 无缝相切）
    const msArcPts = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      msArcPts.push(NF.pt(CABLE_HALF_GAUGE * Math.cos(a), sheaveY, CABLE_HALF_GAUGE * Math.sin(a)));
    }
    overheadDarkCol.pushPolylineTube(msArcPts, 0.085, 6);
    for (const side of [-1, 1]) {
      for (const du of [-1.0, -0.35, 0.35, 1.0]) {
        NF.box(overheadDarkCol, side * CABLE_HALF_GAUGE, sheaveY - 0.12, -2.2 + du, 0.22, 0.38, 0.38);
        NF.box(overheadBrassCol, side * CABLE_HALF_GAUGE, sheaveY - 0.12, -2.2 + du, 0.30, 0.15, 0.15);
      }
    }

    // 7.4 西缘与北缘通透玻璃护栏（东侧通往 178.6m 玻璃台与南侧通往鱼峰 T5 换乘平台 100% 敞开！）
    const cliffRailPts = [
      [maxX - 0.2, deckY, minZ + 0.18],
      [minX + 0.18, deckY, minZ + 0.18],
      [minX + 0.18, deckY, maxZ - 0.18],
    ];
    buildRailingRun(thinRailMetalCol, cliffRailPts, 0, {
      height: 1.15,
      bars: 2,
      postSpacing: 1.85,
      railRadius: 0.032,
      topRailRadius: 0.045,
      postRadius: 0.042,
    });
    thinRailGlassCol.pushBox(midX, deckY + 0.56, minZ + 0.18, spanX - 0.4, 0.96, 0.05, 0);
    thinRailGlassCol.pushBox(minX + 0.18, deckY + 0.56, midZ, 0.05, 0.96, spanZ - 0.4, 0);

    // 夜景暖金勾边（甲板临崖边 + 屋檐轮廓）
    contourGlowCol.pushStrut([minX, deckY + 0.04, minZ], [maxX, deckY + 0.04, minZ], 0.08, 0.08);
    contourGlowCol.pushStrut([minX, deckY + 0.04, minZ], [minX, deckY + 0.04, maxZ], 0.08, 0.08);
    contourGlowCol.pushStrut([minX - 0.2, roofY + 0.04, minZ - 0.06], [maxX + 0.2, roofY + 0.04, minZ - 0.06], 0.07, 0.07);
    contourGlowCol.pushStrut([maxX + 0.2, roofY + 0.04, minZ - 0.06], [maxX + 0.2, roofY + 0.04, maxZ + 0.06], 0.07, 0.07);

    // 7.5 东侧换乘入口双面招牌（悬于东缘 x=-312.2，面向 178.6m 悬挑玻璃观景台与云顶茶寮）
    const msSignTex = createCablewaySignTexture(
      '马鞍山云端缆车站 · 往返风情港',
      '178.6m 云端枢纽  ·  跨柳江全景直达  ·  靠近按 F 乘车',
      '#eac36b'
    );
    const msSign = createDoubleSidedSignboard(
      'CrossRiver_MaanshanSignboard',
      6.2,
      1.60,
      0.22,
      msSignTex,
      overheadDarkCol,
      materialLib,
      [-312.2, deckY + 4.85, 1423.0],
      Math.PI * 0.5
    );
    if (msSign.mesh) root.add(msSign.mesh);
    // 招牌吊挂双钢杆
    overheadDarkCol.pushTube([-312.2, deckY + 5.65, 1420.6], [-312.2, roofY - 0.15, 1420.6], 0.05, 6);
    overheadDarkCol.pushTube([-312.2, deckY + 5.65, 1425.4], [-312.2, roofY - 0.15, 1425.4], 0.05, 6);
  }

  // ── 8. 双股实心悬链线承载/牵引钢缆（±3.0m，obstacle=false） ────────────────────
  for (const side of [-1, 1]) {
    for (let s = 0; s < spanSpecs.length; s++) {
      const steps = 26;
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const p = sampleSpanCable(s, side, i / steps);
        pts.push([p.x, p.y, p.z]);
      }
      overheadDarkCol.pushPolylineTube(pts, 0.085, 6);
    }
  }

  // ── 9. 按精确碰撞分桶装配静态网格 ──────────────────────────────────────────────
  const flush = (col, mat, name, opts = {}) => {
    if (!col || col.isEmpty()) return null;
    const geo = col.toGeometry();
    return addMeshWithEdges(root, geo, mat, materialLib, { name, ...opts });
  };

  flush(walkableStoneCol, graniteLightMat, 'CrossRiver_WalkableDecksAndStairs', {
    walkable: true,
    obstacle: false,
    edgeAngle: 28,
  });
  flush(walkableWoodCol, warmCedarMat, 'CrossRiver_WalkableTimberDecks', {
    walkable: true,
    obstacle: false,
    edgeAngle: 28,
  });
  flush(solidStoneCol, graniteWarmMat, 'CrossRiver_StationMasonryBases', {
    walkable: false,
    obstacle: true,
    edgeAngle: 28,
  });
  flush(solidKarstCol, karstBaseMat, 'CrossRiver_SummitRockFoundations', {
    walkable: false,
    obstacle: true,
    softEdges: true,
    edgeAngle: 32,
  });
  flush(solidSilverCol, silverSteelMat, 'CrossRiver_PylonAndStationColumns', {
    walkable: false,
    obstacle: true,
    edgeAngle: 26,
  });
  flush(solidDarkCol, darkSteelMat, 'CrossRiver_StationStructuralSteel', {
    walkable: false,
    obstacle: true,
    edgeAngle: 28,
  });
  flush(solidWoodCol, warmCedarMat, 'CrossRiver_KioskAndWoodColumns', {
    walkable: false,
    obstacle: true,
    edgeAngle: 28,
  });
  flush(solidGlassWallCol, stationGlassMat, 'CrossRiver_StationCurtainGlassWalls', {
    walkable: false,
    obstacle: true,
    castShadow: false,
    edges: false,
    renderOrder: 3,
  });
  flush(thinRailMetalCol, darkSteelMat, 'CrossRiver_DeckGuardrailFrames', {
    walkable: false,
    obstacle: true,
    isThinBarrier: true,
    edgeAngle: 28,
  });
  flush(thinRailGlassCol, stationGlassMat, 'CrossRiver_DeckGlassRailings', {
    walkable: false,
    obstacle: true,
    isThinBarrier: true,
    castShadow: false,
    edges: false,
    renderOrder: 3,
  });
  flush(overheadSilverCol, silverSteelMat, 'CrossRiver_CanopyArchesAndTrusses', {
    walkable: false,
    obstacle: false,
    edgeAngle: 26,
  });
  flush(overheadDarkCol, darkSteelMat, 'CrossRiver_CablesAndSheaves', {
    walkable: false,
    obstacle: false,
    edgeAngle: 28,
  });
  flush(overheadWoodCol, warmCedarMat, 'CrossRiver_SummitCanopyTimber', {
    walkable: false,
    obstacle: false,
    edgeAngle: 28,
  });
  flush(overheadGlassCol, stationGlassMat, 'CrossRiver_CanopySkylightGlass', {
    walkable: false,
    obstacle: false,
    castShadow: false,
    edges: false,
    renderOrder: 3,
  });
  flush(overheadBrassCol, brassMat, 'CrossRiver_BullwheelBrassHubs', {
    walkable: false,
    obstacle: false,
    edgeAngle: 28,
  });
  flush(overheadAccentCol, bauhiniaAccentMat, 'CrossRiver_BauhiniaTrimAccents', {
    walkable: false,
    obstacle: false,
    edgeAngle: 28,
  });

  if (!contourGlowCol.isEmpty()) {
    const glowMesh = new THREE.Mesh(contourGlowCol.toGeometry(), contourGlowMat);
    glowMesh.name = 'CrossRiver_WarmNightContours';
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    glowMesh.userData.skipAnimeOutline = true;
    glowMesh.userData.obstacle = false;
    glowMesh.userData.walkable = false;
    root.add(glowMesh);
  }

  // ── 10. 16 节动态 360° 全景玻璃观光轿厢（InstancedMesh 高性能闭环运行，0 新增 Draw Call） ──
  const gondolaGroup = new THREE.Group();
  gondolaGroup.name = 'CrossRiver_AnimatedGondolas';
  gondolaGroup.userData.noMerge = true;
  gondolaGroup.userData.obstacle = false;
  gondolaGroup.userData.walkable = false;

  const gondolaGeos = buildPanoramicGondolaGeometries();
  const makeGondolaInst = (geo, mat, name, extra = {}) => {
    const inst = new THREE.InstancedMesh(geo, mat, GONDOLA_COUNT);
    inst.name = name;
    inst.castShadow = extra.castShadow ?? false;
    inst.receiveShadow = extra.receiveShadow ?? false;
    inst.frustumCulled = false;
    if (extra.renderOrder !== undefined) inst.renderOrder = extra.renderOrder;
    if (extra.skipOutline) inst.userData.skipAnimeOutline = true;
    inst.userData.noMerge = true;
    inst.userData.obstacle = false;
    inst.userData.walkable = false;
    gondolaGroup.add(inst);
    return inst;
  };

  const instParts = [
    makeGondolaInst(gondolaGeos.silver, silverSteelMat, 'CrossRiver_GondolaSilverBody', { castShadow: true }),
    makeGondolaInst(gondolaGeos.dark, darkSteelMat, 'CrossRiver_GondolaMullions'),
    makeGondolaInst(gondolaGeos.accent, bauhiniaAccentMat, 'CrossRiver_GondolaBauhiniaBand'),
    makeGondolaInst(gondolaGeos.wood, warmCedarMat, 'CrossRiver_GondolaWoodInterior'),
    makeGondolaInst(gondolaGeos.glass, gondolaGlassMat, 'CrossRiver_GondolaPanoramicGlass', {
      renderOrder: 4,
      skipOutline: true,
    }),
    makeGondolaInst(gondolaGeos.glow, cabinGlowMat, 'CrossRiver_GondolaWarmGlow', { skipOutline: true }),
  ];
  root.add(gondolaGroup);

  const _dummy = new THREE.Object3D();
  const _poseDummy = new THREE.Object3D();
  const _seatVec = new THREE.Vector3();
  const _eyeVec = new THREE.Vector3();
  const _centerVec = new THREE.Vector3();
  let animTime = 0;
  let steppedExternally = false;
  let lastTodKey = 'day';

  function getLoopPhase(tSec = animTime) {
    return (((tSec / CIRCUIT_PERIOD_SEC) % 1) + 1) % 1;
  }

  function evaluateCabinState(cabinIdx, tSec, dummyObj) {
    const idx = ((Math.floor(Number(cabinIdx) || 0) % GONDOLA_COUNT) + GONDOLA_COUNT) % GONDOLA_COUNT;
    const p = (getLoopPhase(tSec) + idx / GONDOLA_COUNT) % 1;
    const pose = sampleCircuitPose(p);
    const swayRoll = Math.sin(tSec * 1.15 + idx * 1.73) * 0.045 * pose.swayScale;
    const swayPitch = Math.cos(tSec * 0.85 + idx * 2.11) * 0.022 * pose.swayScale;

    dummyObj.position.set(pose.x, pose.y, pose.z);
    dummyObj.rotation.order = 'YXZ';
    dummyObj.rotation.set(swayPitch, pose.yaw, swayRoll);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();

    return { idx, phase: p, pose, swayRoll, swayPitch };
  }

  function syncGondolaInstances(tSec) {
    for (let i = 0; i < GONDOLA_COUNT; i++) {
      evaluateCabinState(i, tSec, _dummy);
      for (let k = 0; k < instParts.length; k++) {
        instParts[k].setMatrixAt(i, _dummy.matrix);
      }
    }
    for (let k = 0; k < instParts.length; k++) {
      instParts[k].instanceMatrix.needsUpdate = true;
    }
  }
  syncGondolaInstances(0);

  // ── 11. 动态更新、昼夜灯光同步与真实轿厢锁位登乘 API ──────────────────────────
  function advance(dt) {
    const safeDt = Math.min(0.1, Math.max(0.0, Number(dt) || 0.016));
    animTime += safeDt;
    syncGondolaInstances(animTime);
    steppedExternally = true;
  }

  root.userData.update = (dt) => {
    if (steppedExternally) {
      steppedExternally = false;
      return;
    }
    const safeDt = Math.min(0.1, Math.max(0.0, Number(dt) || 0.016));
    animTime += safeDt;
    syncGondolaInstances(animTime);
  };

  function applyCabinLightingForTod(tod) {
    if (typeof tod === 'string' && tod) {
      lastTodKey = tod.toLowerCase();
    }
    const isClay = materialLib && materialLib.mode === 'clay';
    if (isClay) {
      contourGlowMat.emissiveIntensity = 0.0;
      cabinGlowMat.emissiveIntensity = 0.0;
      if (gondolaGlassMat && 'emissiveIntensity' in gondolaGlassMat) {
        gondolaGlassMat.emissive.setHex(0x000000);
        gondolaGlassMat.emissiveIntensity = 0.0;
      }
      return;
    }
    const key = lastTodKey;
    const isNight = key === 'night' || key === 'midnight';
    const isSunset = key === 'sunset' || key === 'dusk' || key === 'evening';
    contourGlowMat.emissiveIntensity = isNight ? 2.35 : isSunset ? 1.15 : 0.12;
    cabinGlowMat.emissiveIntensity = isNight ? 2.15 : isSunset ? 1.10 : 0.18;
    // 夜间全景玻璃轻染暖金内透微光，日间澄澈通透天蓝
    gondolaGlassMat.color.setHex(isNight ? 0xffe4b8 : isSunset ? 0xfff0d8 : 0xdff6ff);
    gondolaGlassMat.opacity = isNight ? 0.27 : 0.22;
    if ('emissive' in gondolaGlassMat && 'emissiveIntensity' in gondolaGlassMat) {
      gondolaGlassMat.emissive.setHex(isNight ? 0xffb850 : isSunset ? 0xffc46c : 0x000000);
      gondolaGlassMat.emissiveIntensity = isNight ? 0.34 : isSunset ? 0.14 : 0.0;
    }
  }

  root.userData.setTimeOfDay = (tod) => {
    applyCabinLightingForTod(tod);
  };
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    materialLib.onModeChange(() => applyCabinLightingForTod(lastTodKey));
  }

  /**
   * 查询指定站台的真实轿厢进站与登乘状态：
   * - stationKey = 'fengqing'（默认）：风情港上行至马鞍山（direction = 'to_summit'）
   * - stationKey = 'maanshan'：马鞍山下行至风情港（direction = 'to_fengqing'）
   */
  function getBoardingStatus(stationKey = 'fengqing') {
    const key = String(stationKey || 'fengqing').toLowerCase();
    const isMaanshan = key === 'maanshan' || key === 'summit' || key === 'upper' || key === 'to_fengqing';
    const direction = isMaanshan ? 'to_fengqing' : 'to_summit';
    const winStart = isMaanshan ? 0.5 - BOARD_WIN_PRE : 1.0 - BOARD_WIN_PRE;
    const winLen = BOARD_WIN_PRE + BOARD_WIN_POST;
    const basePhase = getLoopPhase(animTime);

    let readyCabin = -1;
    let bestReadyRel = Infinity;
    let minWaitPhase = Infinity;

    for (let i = 0; i < GONDOLA_COUNT; i++) {
      const p = (basePhase + i / GONDOLA_COUNT) % 1;
      const rel = (((p - winStart) % 1) + 1) % 1;
      if (rel <= winLen || rel >= 1 - 1e-4) {
        const effRel = rel >= 1 - 1e-4 ? 0 : rel;
        if (effRel < bestReadyRel) {
          bestReadyRel = effRel;
          readyCabin = i;
        }
      } else {
        const distToStart = 1 - rel;
        if (distToStart < minWaitPhase) {
          minWaitPhase = distToStart;
        }
      }
    }

    if (readyCabin >= 0) {
      return {
        ready: true,
        cabinIndex: readyCabin,
        waitSec: 0,
        direction,
      };
    }

    return {
      ready: false,
      cabinIndex: -1,
      waitSec: Math.max(0.05, Number((Math.max(0, minWaitPhase) * CIRCUIT_PERIOD_SEC).toFixed(2))),
      direction,
    };
  }

  /**
   * 实时读取指定真实轿厢 `cabinIndex` 当前帧的精确世界位姿、车内座椅与全景眼位（与 InstancedMesh 100% 同步）：
   * - 返回 (x, y, z) 吊点世界坐标、yaw/pitch/swayRoll/swayPitch、
   *   (seatX, seatY, seatZ) 车内木凳就座点、(eyeX, eyeY, eyeZ) 360° 全景眼位、
   *   (cabinCenterX, cabinCenterY, cabinCenterZ) 轿厢中心、progress (0..1) 与 arrived 标志。
   */
  function getCabinPose(cabinIndex, direction) {
    const st = evaluateCabinState(cabinIndex, animTime, _poseDummy);
    const { idx, phase: p, pose, swayRoll, swayPitch } = st;

    const dirStr = direction !== undefined && direction !== null ? String(direction).toLowerCase() : '';
    const goingToFengqing = dirStr
      ? dirStr === 'to_fengqing' || dirStr === 'to_north' || dirStr === 'reverse' || direction === -1
      : p >= 0.5 - TURN_FRAC;

    let progress = 0;
    let arrived = false;
    if (!goingToFengqing) {
      // 出站：风情港 (0.0) -> 马鞍山 (LINE_FRAC)；风情港末段迂回 [1 - TURN_FRAC - 0.02, 1) 视为即将离站 (progress=0)
      if (p >= 1 - TURN_FRAC - 0.02) {
        progress = 0;
        arrived = false;
      } else if (p < LINE_FRAC) {
        const rawProg = p / LINE_FRAC;
        progress = clamp(rawProg, 0, 1);
        arrived = rawProg >= 0.985;
      } else {
        progress = 1;
        arrived = true;
      }
    } else {
      // 返程：马鞍山 (0.5) -> 风情港 (0.5 + LINE_FRAC)；马鞍山末段迂回 [0.5 - TURN_FRAC - 0.02, 0.5) 视为即将离站
      if (p >= 0.5 - TURN_FRAC - 0.02 && p < 0.5) {
        progress = 0;
        arrived = false;
      } else if (p >= 0.5 && p < 0.5 + LINE_FRAC) {
        const rawProg = (p - 0.5) / LINE_FRAC;
        progress = clamp(rawProg, 0, 1);
        arrived = rawProg >= 0.985;
      } else {
        progress = 1;
        arrived = true;
      }
    }

    _seatVec.set(GONDOLA_SEAT_LOCAL.x, GONDOLA_SEAT_LOCAL.y, GONDOLA_SEAT_LOCAL.z).applyMatrix4(_poseDummy.matrix);
    _eyeVec.set(GONDOLA_EYE_LOCAL.x, GONDOLA_EYE_LOCAL.y, GONDOLA_EYE_LOCAL.z).applyMatrix4(_poseDummy.matrix);
    _centerVec.set(GONDOLA_CENTER_LOCAL.x, GONDOLA_CENTER_LOCAL.y, GONDOLA_CENTER_LOCAL.z).applyMatrix4(_poseDummy.matrix);

    return {
      cabinIndex: idx,
      phase: p,
      x: pose.x,
      y: pose.y,
      z: pose.z,
      yaw: pose.yaw,
      pitch: pose.pitch,
      swayRoll,
      swayPitch,
      seatX: _seatVec.x,
      seatY: _seatVec.y,
      seatZ: _seatVec.z,
      eyeX: _eyeVec.x,
      eyeY: _eyeVec.y,
      eyeZ: _eyeVec.z,
      cabinCenterX: _centerVec.x,
      cabinCenterY: _centerVec.y,
      cabinCenterZ: _centerVec.z,
      progress,
      arrived,
    };
  }

  /**
   * 兼容辅助采样（按单程归一化进度 u ∈ [0, 1] 采样悬链线与轿厢内坐标）：
   * - dir = 'to_summit' (默认)：风情港 -> 马鞍山顶（东侧 +1 轨，u: 0 -> 1）
   * - dir = 'to_fengqing'：马鞍山顶 -> 风情港（西侧 -1 轨，u: 0 -> 1）
   */
  function sampleRidePose(u, dir = 'to_summit') {
    const clampedU = clamp(Number.isFinite(u) ? u : 0, 0, 1);
    const dirStr = String(dir || 'to_summit').toLowerCase();
    const goingToFengqing =
      dirStr === 'to_fengqing' || dirStr === 'to_north' || dirStr === 'reverse' || dir === -1;

    const uRoute = goingToFengqing ? 1 - clampedU : clampedU;
    const side = goingToFengqing ? -1 : 1;
    const s = sampleRouteCable(uRoute, side);
    const sign = goingToFengqing ? -1 : 1;

    const tx = s.tx * sign;
    const ty = s.ty * sign;
    const tz = s.tz * sign;
    const horiz = Math.hypot(tx, tz) || 1;
    const yaw = Math.atan2(tx, tz);
    const pitch = clamp(Math.atan2(ty, horiz) * 0.45, -0.22, 0.22);

    _poseDummy.position.set(s.x, s.y, s.z);
    _poseDummy.rotation.order = 'YXZ';
    _poseDummy.rotation.set(0, yaw, 0);
    _poseDummy.scale.set(1, 1, 1);
    _poseDummy.updateMatrix();
    _seatVec.set(GONDOLA_SEAT_LOCAL.x, GONDOLA_SEAT_LOCAL.y, GONDOLA_SEAT_LOCAL.z).applyMatrix4(_poseDummy.matrix);
    _eyeVec.set(GONDOLA_EYE_LOCAL.x, GONDOLA_EYE_LOCAL.y, GONDOLA_EYE_LOCAL.z).applyMatrix4(_poseDummy.matrix);

    return {
      x: s.x,
      y: s.y - GONDOLA_EYE_DROP,
      z: s.z,
      yaw,
      pitch,
      seatX: _seatVec.x,
      seatY: _seatVec.y,
      seatZ: _seatVec.z,
      eyeX: _eyeVec.x,
      eyeY: _eyeVec.y,
      eyeZ: _eyeVec.z,
      progress: clampedU,
      arrived: clampedU >= 0.985,
    };
  }

  root.userData.crossRiverCableway = {
    id: 'cross-river',
    name: '百里柳江跨江全景缆车',
    cabinCount: GONDOLA_COUNT,
    durationSec: RIDE_DURATION_SEC,
    circuitPeriodSec: CIRCUIT_PERIOD_SEC,
    stations: {
      fengqing: {
        x: -346.0,
        y: fengqingDeckY,
        z: 488.5,
        yaw: 0, // 朝向正南 (+Z) 望向柳江与马鞍山顶
        label: '风情港跨江缆车站',
      },
      maanshan: {
        x: -314.5,
        y: maanshanDeckY,
        z: 1423.5,
        yaw: Math.PI, // 朝向正北 (-Z) 俯瞰百里柳江与风情港
        label: '马鞍山云端缆车站',
      },
    },
    pylonSouth: {
      x: -344.0,
      y: pylonGroundY,
      z: 868.0,
      sheaveY: pylonSheaveY,
    },
    getBoardingStatus,
    getCabinPose,
    advance,
    getLoopPhase: () => getLoopPhase(animTime),
    sampleRidePose,
  };

  return root;
}
