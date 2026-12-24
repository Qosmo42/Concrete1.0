import * as THREE from 'three';
import { CROWN_DEPTH, RESIDENTIAL_TOWERS } from '../landmarks/fengqing-port/FengqingTowerPlan.js';
import { resolveFengqingDatums } from '../landmarks/fengqing-port/FengqingKit.js';
import { GUBU_PERIM_BLOCKS } from '../landmarks/GubuPlan.js';
import { isYintaiTower, isYintaiMall } from '../layers/YintaiTower.js';
import { isInsidePlinth } from '../MapBounds.js';
import { makeBridgeFrame } from '../bridges/BridgeKit.js';
import { isInsideLandmarkExclusion } from '../LandmarkExclusions.js';
import { resolveEffectiveUrbanHeight } from '../layers/ProceduralBuildingsLayer.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 百里柳江璀璨蓝调夜景独立图层（LiuzhouNightLightsLayer）
 * 1:1 工程级复刻柳州马鞍山实拍蓝调夜景：
 * - 1. 全城建筑暖金屋顶轮廓灯带（2.6km 城中半岛与沿江 `height >= 11m` 建筑，合并为 1 个发光 Mesh）
 * - 2. 百里柳江两岸连续暖金江岸灯带 + 约 4,200 颗沿江/道路金色光晕星点（THREE.Points）
 * - 3. 9 座跨江大桥实景标志性彩灯亮化（基于 BridgeKit 真实桥跨参数 0.00m 严丝合缝贴合）：
 *      文惠桥(珊瑚红+鎏金双拱)、柳江大桥(暖金+霓虹玫红流光)、红光大桥(金色悬索双塔/主缆/垂吊灯串)、
 *      文昌桥(暖金香槟箱梁)、壶东桥(暖金五连拱)、壶西桥(电光蓝紫独塔斜拉)、白沙桥(白金倒U塔)、
 *      广雅桥(冰蓝紫主拱)、柳江铁桥(香槟金钢桁架)
 * - 4. 地标媒体立面光秀：地王 303m 银白暖金竖向媒体流光+塔冠环、风情港西侧双楼及北岸红色灯带、
 *      谷埠街滨江蓝色灯带、窑埠龙城阁/东门城楼/西来古寺/鱼峰山顶亭塔暖金古建轮廓灯（马鞍山顶亭阁已由 MaanshanSummitAndElevator.js 贴合檐口实景绘制）
 * - 昼夜与白模联动：`day` / `clay` 完全隐藏（0 drawCalls），`sunset` 渐亮（0.42），`night` 全亮（1.0）
 * - 总 Draw Calls 严格控制在 11（<= 14），HDR 超阈值发光完美触发 UnrealBloomPass 与江面实时倒影。
 */

function normalizeTodLevel(tod) {
  if (typeof tod === 'number' && Number.isFinite(tod)) {
    return THREE.MathUtils.clamp(tod, 0, 1);
  }
  const key = typeof tod === 'string' ? tod.trim().toLowerCase() : 'day';
  if (key === 'night') return 1.0;
  if (key === 'sunset' || key === 'dusk') return 0.42;
  return 0.0;
}

/** 创建柔和圆形光斑精灵贴图（用于沿江与主干道璀璨光点） */
function makeGlowBokehTexture() {
  const surf = createScaledCanvas2D(64, 64, { minSize: 32 });
  if (!surf) return null;
  const { canvas: c, ctx } = surf;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.24, 'rgba(255, 240, 200, 0.88)');
  g.addColorStop(0.55, 'rgba(255, 198, 112, 0.32)');
  g.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, generateMipmaps: false });
}

/** 地王 303m 银白/暖金竖向媒体幕墙动态纹理 */
function makeDiwangMediaTexture() {
  const surf = createScaledCanvas2D(256, 512);
  if (!surf) return null;
  const { canvas: c, ctx } = surf;

  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, 256, 512);

  // 竖向银白/暖金 LED 像素光柱
  for (let x = 8; x < 256; x += 16) {
    const isMain = x % 48 === 8;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, isMain ? 'rgba(255,244,214,0.95)' : 'rgba(210,232,255,0.55)');
    grad.addColorStop(0.35, isMain ? 'rgba(255,214,142,0.85)' : 'rgba(180,210,255,0.30)');
    grad.addColorStop(0.7, isMain ? 'rgba(255,248,230,0.95)' : 'rgba(255,222,160,0.48)');
    grad.addColorStop(1.0, isMain ? 'rgba(255,204,120,0.90)' : 'rgba(190,220,255,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, isMain ? 6 : 3, 512);
  }

  // 横向媒体像素屏闪耀节庆光带与符号感灯格
  for (let y = 14; y < 500; y += 22) {
    const bright = ((y * 13) % 7) < 3;
    ctx.fillStyle = bright ? 'rgba(255, 248, 224, 0.92)' : 'rgba(255, 210, 130, 0.42)';
    const pad = bright ? 20 : 48;
    ctx.fillRect(pad, y, 256 - pad * 2, bright ? 6 : 3);
  }

  // 顶部与腰部高亮灯环
  ctx.fillStyle = '#fff9e6';
  ctx.fillRect(0, 10, 256, 14);
  ctx.fillRect(0, 180, 256, 8);
  ctx.fillRect(0, 340, 256, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/** 现代高端动漫玻璃幕墙媒体塔纹理（暖香槟金 × 轻柔绯红珊瑚竖向 LED 建筑光鳍，深邃黑曜靛蓝玻璃基底，零廉价纯红大砖块） */
function makeCrimsonMediaTexture() {
  const surf = createScaledCanvas2D(256, 512);
  if (!surf) return null;
  const { canvas: c, ctx } = surf;

  // 深邃黑曜靛蓝玻璃幕墙基底 (#0a1226)
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0.0, '#0e1934');
  bg.addColorStop(0.45, '#0a1226');
  bg.addColorStop(1.0, '#070d1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);

  // 克制暗玻璃幕墙立挺与楼层窗格微反射
  ctx.fillStyle = 'rgba(26, 44, 78, 0.32)';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 2, 512);
  }
  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(255, 220, 162, 0.34)' : 'rgba(18, 30, 58, 0.45)';
    ctx.fillRect(0, y, 256, y % 64 === 0 ? 2 : 1);
  }

  // 精致建筑竖向光鳍：香槟暖金主鳍 + 轻柔绯红珊瑚副鳍（留足暗玻璃呼吸空间）
  for (let x = 14; x < 256; x += 64) {
    const finGrad = ctx.createLinearGradient(0, 0, 0, 512);
    finGrad.addColorStop(0.0, 'rgba(255, 232, 186, 0.96)');
    finGrad.addColorStop(0.5, 'rgba(255, 206, 138, 0.82)');
    finGrad.addColorStop(1.0, 'rgba(244, 128, 146, 0.72)');
    ctx.fillStyle = finGrad;
    ctx.fillRect(x, 0, 3, 512);

    ctx.fillStyle = 'rgba(244, 118, 140, 0.18)';
    ctx.fillRect(x - 3, 0, 9, 512);
  }
  for (let x = 46; x < 256; x += 64) {
    const accentGrad = ctx.createLinearGradient(0, 0, 0, 512);
    accentGrad.addColorStop(0.0, 'rgba(248, 136, 156, 0.82)');
    accentGrad.addColorStop(0.6, 'rgba(232, 102, 134, 0.56)');
    accentGrad.addColorStop(1.0, 'rgba(255, 208, 146, 0.48)');
    ctx.fillStyle = accentGrad;
    ctx.fillRect(x, 0, 2, 512);
  }

  // 局部错落暖光办公层微窗点缀
  for (let y = 20; y < 490; y += 32) {
    if ((y * 7) % 5 < 2) {
      ctx.fillStyle = 'rgba(255, 224, 170, 0.24)';
      ctx.fillRect(22, y, 20, 6);
      ctx.fillRect(150, y, 24, 6);
    }
  }

  // 顶部香槟暖金建筑冠檐灯线
  ctx.fillStyle = 'rgba(255, 236, 196, 0.94)';
  ctx.fillRect(0, 0, 256, 5);
  ctx.fillStyle = 'rgba(244, 124, 146, 0.65)';
  ctx.fillRect(0, 6, 256, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false });
}

/** 滨江现代玻璃幕墙媒体大厦纹理（深邃黑曜靛蓝玻璃 × 冰青与暖香槟金竖向光鳍 + 精细层间灯线，零平涂蓝块） */
function makeBlueMediaTexture() {
  const surf = createScaledCanvas2D(256, 512);
  if (!surf) return null;
  const { canvas: c, ctx } = surf;

  // 深邃黑曜靛蓝玻璃基底 (#0a1226)
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0.0, '#0d1a38');
  bg.addColorStop(0.5, '#0a1226');
  bg.addColorStop(1.0, '#070e1f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);

  // 精细暗玻璃格栅与细水平楼板强调灯线
  ctx.fillStyle = 'rgba(28, 52, 92, 0.30)';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 2, 512);
  }
  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = y % 48 === 0 ? 'rgba(126, 214, 255, 0.36)' : 'rgba(16, 30, 60, 0.44)';
    ctx.fillRect(0, y, 256, y % 48 === 0 ? 2 : 1);
  }

  // 建筑竖向冰青与暖香槟金 LED 光鳍
  for (let x = 14; x < 256; x += 64) {
    const cyanGrad = ctx.createLinearGradient(0, 0, 0, 512);
    cyanGrad.addColorStop(0.0, 'rgba(142, 232, 255, 0.94)');
    cyanGrad.addColorStop(0.55, 'rgba(84, 198, 255, 0.78)');
    cyanGrad.addColorStop(1.0, 'rgba(116, 178, 255, 0.62)');
    ctx.fillStyle = cyanGrad;
    ctx.fillRect(x, 0, 3, 512);

    ctx.fillStyle = 'rgba(86, 200, 255, 0.16)';
    ctx.fillRect(x - 3, 0, 9, 512);
  }
  for (let x = 46; x < 256; x += 64) {
    const goldGrad = ctx.createLinearGradient(0, 0, 0, 512);
    goldGrad.addColorStop(0.0, 'rgba(255, 230, 178, 0.84)');
    goldGrad.addColorStop(0.6, 'rgba(255, 206, 134, 0.52)');
    goldGrad.addColorStop(1.0, 'rgba(130, 212, 255, 0.56)');
    ctx.fillStyle = goldGrad;
    ctx.fillRect(x, 0, 2, 512);
  }

  // 局部错落柔和室内窗带
  for (let y = 22; y < 490; y += 32) {
    if ((y * 11) % 5 < 2) {
      ctx.fillStyle = 'rgba(156, 224, 255, 0.22)';
      ctx.fillRect(86, y, 22, 6);
      ctx.fillStyle = 'rgba(255, 226, 176, 0.22)';
      ctx.fillRect(214, y, 22, 6);
    }
  }

  // 顶部清透冰青建筑冠檐灯线
  ctx.fillStyle = 'rgba(156, 236, 255, 0.92)';
  ctx.fillRect(0, 0, 256, 5);
  ctx.fillStyle = 'rgba(255, 226, 176, 0.60)';
  ctx.fillRect(0, 6, 256, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false });
}

/** 轻量级发光 3D 灯带几何收集器（支持任意线段生成带厚度的立体发光条与垂面灯带，绝不退化为 1px 细线） */
function createRibbonCollector() {
  const pos = [];
  const col = [];

  function pushQuad(p0, p1, p2, p3, r, g, b) {
    pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p0[0], p0[1], p0[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2]
    );
    for (let k = 0; k < 6; k++) col.push(r, g, b);
  }

  /** 添加竖向灯带（水平线段 a -> b，竖向高度 h，双面可视） */
  function pushVerticalRibbon(ax, ay, az, bx, by, bz, h, r, g, b) {
    const hh = h * 0.5;
    pushQuad(
      [ax, ay - hh, az],
      [bx, by - hh, bz],
      [bx, by + hh, bz],
      [ax, ay + hh, az],
      r, g, b
    );
  }

  /** 添加交叉十字发光灯管（从俯视、平视、倒影所有角度看都清晰明亮！） */
  function pushCrossTube(ax, ay, az, bx, by, bz, radius, r, g, b) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.05) return;

    // 第一片：竖直法向展开
    let px = -dz;
    let pz = dx;
    const plen = Math.hypot(px, pz);
    if (plen > 1e-4) {
      px = (px / plen) * radius;
      pz = (pz / plen) * radius;
      // 水平平片（航拍与倒影极亮）
      pushQuad(
        [ax - px, ay, az - pz],
        [bx - px, by, bz - pz],
        [bx + px, by, bz + pz],
        [ax + px, ay, az + pz],
        r, g, b
      );
      // 竖直立片（平视与马鞍山远眺极亮）
      pushQuad(
        [ax, ay - radius, az],
        [bx, by - radius, bz],
        [bx, by + radius, bz],
        [ax, ay + radius, az],
        r, g, b
      );
    } else {
      // 近乎垂直的灯柱（如悬索桥塔柱/垂吊灯串）：X 与 Z 十字片
      pushQuad(
        [ax - radius, ay, az],
        [bx - radius, by, bz],
        [bx + radius, by, bz],
        [ax + radius, ay, az],
        r, g, b
      );
      pushQuad(
        [ax, ay, az - radius],
        [bx, by, bz - radius],
        [bx, by, bz + radius],
        [ax, ay, az + radius],
        r, g, b
      );
    }
  }

  /** 添加闭合多边形水平发光轮廓灯带 */
  function pushClosedLoop(ring, y, ribbonH, r, g, b, expand = 0.0) {
    if (!ring || ring.length < 3) return;
    let cx = 0;
    let cz = 0;
    if (expand !== 0) {
      for (let i = 0; i < ring.length; i++) {
        cx += ring[i][0];
        cz += ring[i][1];
      }
      cx /= ring.length;
      cz /= ring.length;
    }
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      let ax = ring[i][0];
      let az = ring[i][1];
      let bx = ring[(i + 1) % n][0];
      let bz = ring[(i + 1) % n][1];
      if (expand !== 0) {
        const da = Math.hypot(ax - cx, az - cz) || 1;
        const db = Math.hypot(bx - cx, bz - cz) || 1;
        ax += ((ax - cx) / da) * expand;
        az += ((az - cz) / da) * expand;
        bx += ((bx - cx) / db) * expand;
        bz += ((bz - cz) / db) * expand;
      }
      pushCrossTube(ax, y, az, bx, y, bz, ribbonH * 0.5, r, g, b);
    }
  }

  /** 添加折线发光灯管 */
  function pushPolyline(pts, radius, r, g, b) {
    for (let i = 1; i < pts.length; i++) {
      const ptA = pts[i - 1];
      const ptB = pts[i];
      pushCrossTube(ptA[0], ptA[1], ptA[2], ptB[0], ptB[1], ptB[2], radius, r, g, b);
    }
  }

  function toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  return {
    pushQuad,
    pushVerticalRibbon,
    pushCrossTube,
    pushClosedLoop,
    pushPolyline,
    toGeometry,
    get vertexCount() {
      return pos.length / 3;
    },
  };
}

/** 围绕建筑真实多边形外扩构建无缝发光媒体幕墙外壳 */
function appendMediaTowerWrap(posArr, uvArr, ring, baseY, topY, expand = 0.42, vRepeat = 1.0) {
  if (!ring || ring.length < 3) return;
  let cx = 0;
  let cz = 0;
  for (const p of ring) {
    cx += p[0];
    cz += p[1];
  }
  cx /= ring.length;
  cz /= ring.length;

  // 计算外扩后的闭合多边形并累计周长 UV
  const exp = ring.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / d) * expand, z + ((z - cz) / d) * expand];
  });

  let perim = 0;
  const segLens = [];
  for (let i = 0; i < exp.length; i++) {
    const a = exp[i];
    const b = exp[(i + 1) % exp.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segLens.push(len);
    perim += len;
  }
  if (perim < 1) return;

  let acc = 0;
  const uScale = Math.max(1, Math.round(perim / 24));
  for (let i = 0; i < exp.length; i++) {
    const a = exp[i];
    const b = exp[(i + 1) % exp.length];
    const u0 = (acc / perim) * uScale;
    acc += segLens[i];
    const u1 = (acc / perim) * uScale;

    posArr.push(
      a[0], baseY, a[1],
      b[0], baseY, b[1],
      b[0], topY, b[1],
      a[0], baseY, a[1],
      b[0], topY, b[1],
      a[0], topY, a[1]
    );
    uvArr.push(u0, 0, u1, 0, u1, vRepeat, u0, 0, u1, vRepeat, u0, vRepeat);
  }
}

/**
 * 构建独立百里柳江璀璨蓝调夜景图层。
 */
export function createLiuzhouNightLightsLayer(arg0 = {}, arg1, arg2, arg3, arg4) {
  let geometryData;
  let mapCtx;
  let bridgesLayer;
  let landmarksLayer;
  let materials;

  if (
    arg0 &&
    typeof arg0 === 'object' &&
    ('geometryData' in arg0 || 'mapCtx' in arg0 || 'materials' in arg0 || 'bridgesLayer' in arg0)
  ) {
    ({ geometryData, mapCtx, bridgesLayer, landmarksLayer, materials } = arg0);
  } else {
    geometryData = arg0;
    mapCtx = arg1;
    bridgesLayer = arg2;
    landmarksLayer = arg3;
    materials = arg4;
  }

  const root = new THREE.Group();
  root.name = 'LiuzhouNightLightsLayer';

  const disposables = [];
  const track = (obj) => {
    if (obj) disposables.push(obj);
    return obj;
  };

  function sampleGround(x, z) {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return -2.2;
  }

  // 所有受昼夜调控的发光材质记录表：{ mat, baseR, baseG, baseB, baseOpacity, pulseAmp, pulseSpeed, pulsePhase }
  const emissiveEntries = [];
  function makeHdrBasicMat(opts = {}) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1, 1, 1),
        vertexColors: opts.vertexColors ?? false,
        map: opts.map ?? null,
        transparent: opts.transparent ?? true,
        opacity: 1.0,
        blending: opts.blending ?? THREE.NormalBlending,
        depthWrite: opts.depthWrite ?? true,
        side: THREE.DoubleSide,
        toneMapped: false, // 保持 HDR 超阈值亮度，触发自然 UnrealBloomPass 泛光与清晰江面倒影
        fog: opts.fog ?? true,
      })
    );
    emissiveEntries.push({
      mat,
      hdrBoost: opts.hdrBoost ?? 1.55,
      baseColor: opts.tint ? new THREE.Color(opts.tint) : new THREE.Color(1, 1, 1),
      pulseAmp: opts.pulseAmp ?? 0.0,
      pulseSpeed: opts.pulseSpeed ?? 1.2,
      pulsePhase: opts.pulsePhase ?? 0.0,
      isAdditive: opts.blending === THREE.AdditiveBlending,
      waveGroup: opts.waveGroup ?? 3,
      waveStart: opts.waveStart ?? 0.68,
      waveEnd: opts.waveEnd ?? 1.0,
    });
    return mat;
  }

  // ============================================================================
  // 1. 全城建筑暖金屋顶轮廓灯带（2.6km 城中半岛 & 沿江 height >= 11m，1 Draw Call）
  // ============================================================================
  const roofCollector = createRibbonCollector();
  const buildings = Array.isArray(geometryData?.buildings) ? geometryData.buildings : [];
  let rooflineBuildingCount = 0;

  // 北岸的灯带仅附在实际加载的建筑上。定制地标的楼廓从各自的平面图取。
  let northTower;
  function matchNorthTower(ring,h,base,cx,cz) {
    if (h<70) return;
    const d=Math.hypot(cx+164.2,cz+1394.4);
    if (d<12 && (!northTower || d<northTower.d)) northTower={ ring,h,base,d };
  }

  const goldPalette = [
    [1.0, 0.66, 0.20], // 浓郁暖金主调（不发白）
    [1.0, 0.58, 0.14], // 深琥珀金
    [1.0, 0.74, 0.30], // 暖香槟金
    [1.0, 0.62, 0.18], // 鎏金
  ];

  function computeRingArea(ring) {
    if (!Array.isArray(ring) || ring.length < 3) return 0;
    let twice = 0;
    const n = ring.length;
    for (let k = 0; k < n; k++) {
      const p0 = ring[k];
      const p1 = ring[(k + 1) % n];
      twice += p0[0] * p1[1] - p1[0] * p0[1];
    }
    return Math.abs(twice) * 0.5;
  }

  const renderedList =
    Array.isArray(mapCtx?.renderedBuildingsForNightLights) && mapCtx.renderedBuildingsForNightLights.length > 0
      ? mapCtx.renderedBuildingsForNightLights
      : null;

  if (renderedList) {
    // 优先使用 ProceduralBuildingsLayer 实际渲染并经全部水系/道路/高架/地标过滤后的建筑清单，
    // 严格要求高度 >= 14.5m 且占地面积 >= 95m²，彻底杜绝低矮小棚/门卫室产生浮空黄色屋顶光框！
    for (let i = 0; i < renderedList.length; i++) {
      const rb = renderedList[i];
      if (!rb || !Array.isArray(rb.ring) || rb.ring.length < 3) continue;
      const h = rb.height;
      const cx = rb.cx;
      const cz = rb.cz;
      if (!Number.isFinite(h) || h < 14.5) continue;

      matchNorthTower(rb.ring,h,rb.baseY,cx,cz);
      const ringArea = computeRingArea(rb.ring);
      if (ringArea < 95.0) continue;
      if (!isInsidePlinth(cx, cz, -20)) continue;
      const distCore = Math.hypot(cx + 280, cz + 120);
      if (distCore > 2600) continue;
      if (distCore > 1250 && h < 22.0) continue;
      if (distCore <= 1250 && h < 16.0) continue;

      const roofY = rb.roofY;
      const [r, g, bl] = goldPalette[i % goldPalette.length];
      const ribbonH = h >= 45 ? 0.95 : h >= 24 ? 0.72 : 0.52;
      roofCollector.pushClosedLoop(rb.ring, roofY, ribbonH, r, g, bl, 0.16);

      if (h >= 60) {
        roofCollector.pushClosedLoop(rb.ring, rb.baseY + h * 0.62, 0.62, r * 0.85, g * 0.82, bl * 0.8, 0.18);
      }
      rooflineBuildingCount++;
    }
  } else {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b || !Array.isArray(b.ring) || b.ring.length < 3) continue;
      const rawH = Number(b.height || 0);
      if (!Number.isFinite(rawH) || rawH < 2.5) continue;

      let twiceArea = 0;
      let cxSum = 0;
      let czSum = 0;
      const rn = b.ring.length;
      for (let k = 0; k < rn; k++) {
        const p0 = b.ring[k];
        const p1 = b.ring[(k + 1) % rn];
        const cross = p0[0] * p1[1] - p1[0] * p0[1];
        twiceArea += cross;
        cxSum += (p0[0] + p1[0]) * cross;
        czSum += (p0[1] + p1[1]) * cross;
      }
      const area = Math.abs(twiceArea) * 0.5;
      if (area < 12.0) continue;
      let cx = cxSum / (3 * twiceArea);
      let cz = czSum / (3 * twiceArea);
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
        cx = 0;
        cz = 0;
        for (let k = 0; k < rn; k++) {
          cx += b.ring[k][0];
          cz += b.ring[k][1];
        }
        cx /= rn;
        cz /= rn;
      }

      const h = resolveEffectiveUrbanHeight(b, cx, cz, area);
      if (h < 14.5) continue;

      if (h >= 70) matchNorthTower(b.ring,h,Number.isFinite(b.base) ? b.base : sampleGround(cx,cz),cx,cz);
      const source = { ring:b.ring, cx,cz,height:h };
      if (isYintaiTower(source) || isYintaiMall(source)) continue;
      if (area < 95.0) continue;

      if (!isInsidePlinth(cx, cz, -20)) continue;
      const distCore = Math.hypot(cx + 280, cz + 120);
      if (distCore > 2600) continue;
      if (distCore > 1250 && h < 22.0) continue;
      if (distCore <= 1250 && h < 16.0) continue;
      if (isInsideLandmarkExclusion(cx, cz, b.ring)) continue;
      if (mapCtx && typeof mapCtx.isInRiver === 'function' && mapCtx.isInRiver(cx, cz)) continue;

      let minGY = Infinity;
      let maxGY = -Infinity;
      let sumGY = sampleGround(cx, cz);
      minGY = Math.min(minGY, sumGY);
      maxGY = Math.max(maxGY, sumGY);
      for (let k = 0; k < rn; k++) {
        const gy = sampleGround(b.ring[k][0], b.ring[k][1]);
        if (gy < minGY) minGY = gy;
        if (gy > maxGY) maxGY = gy;
        sumGY += gy;
      }
      const avgGY = sumGY / (rn + 1);
      const slopeDelta = maxGY - minGY;
      const rawBaseY = slopeDelta > 1.2 ? Math.max(avgGY, maxGY - 0.6) : avgGY;
      const groundFloorY = slopeDelta > 1.6 ? Math.max(rawBaseY, maxGY - 0.55) : rawBaseY;
      const parapetLift = h > 65 ? 0.12 : h >= 25.5 ? 1.40 : 0.98;
      const roofY = groundFloorY + h + parapetLift;
      const [r, g, bl] = goldPalette[i % goldPalette.length];
      const ribbonH = h >= 45 ? 0.95 : h >= 24 ? 0.72 : 0.52;
      roofCollector.pushClosedLoop(b.ring, roofY, ribbonH, r, g, bl, 0.16);

      if (h >= 60) {
        roofCollector.pushClosedLoop(b.ring, groundFloorY + h * 0.62, 0.62, r * 0.85, g * 0.82, bl * 0.8, 0.18);
      }
      rooflineBuildingCount++;
    }
  }

  const rooflineGeo = track(roofCollector.toGeometry());
  const rooflineMat = makeHdrBasicMat({
    vertexColors: true,
    hdrBoost: 1.24,
    depthWrite: true,
    waveGroup: 3,
    waveStart: 0.68,
    waveEnd: 0.94,
  });
  const rooflineMesh = new THREE.Mesh(rooflineGeo, rooflineMat);
  rooflineMesh.name = 'BuildingRooflinesMesh';
  rooflineMesh.frustumCulled = Boolean(rooflineGeo.boundingSphere && Number.isFinite(rooflineGeo.boundingSphere.radius));
  root.add(rooflineMesh);

  // ============================================================================
  // 2. 百里柳江两岸连续暖金江岸灯带（1 Draw Call）+ 沿江/道路金色光晕星点（1 Draw Call）
  // ============================================================================
  const shoreCollector = createRibbonCollector();
  const bokehPos = [];
  const bokehCol = [];

  const mainRiverRings = mapCtx?.mainRiverRings || geometryData?.waters?.[0]?.rings || [];
  let shoreSegCount = 0;

  for (let ri = 0; ri < mainRiverRings.length; ri++) {
    const ring = mainRiverRings[ri];
    if (!Array.isArray(ring) || ring.length < 3) continue;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      if (!isInsidePlinth(a[0], a[1], -10) || !isInsidePlinth(b[0], b[1], -10)) continue;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < 0.8 || segLen > 240) continue;

      const ya = Math.max(sampleGround(a[0], a[1]), -2.2) - 0.35;
      const yb = Math.max(sampleGround(b[0], b[1]), -2.2) - 0.35;
      shoreCollector.pushCrossTube(a[0], ya, a[1], b[0], yb, b[1], 0.09, 0.92, 0.58, 0.18);
      shoreSegCount++;

      // 每隔 ~14m 在岸线铺设一颗璀璨金色江岸光晕星点（近景 <85m 自动淡出）
      const steps = Math.max(1, Math.floor(segLen / 14));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const px = a[0] + (b[0] - a[0]) * t;
        const pz = a[1] + (b[1] - a[1]) * t;
        const py = ya + (yb - ya) * t + 2.0;
        bokehPos.push(px, py, pz);
        const warmShift = (s + i) % 3;
        if (warmShift === 0) bokehCol.push(1.0, 0.68, 0.22);
        else if (warmShift === 1) bokehCol.push(1.0, 0.56, 0.14);
        else bokehCol.push(1.0, 0.78, 0.36);
      }
    }
  }

  // 沿城中半岛主干道补撒稀疏星点光网（总点数控制在 ~4,000）
  const allRoads = Array.isArray(geometryData?.roads) ? geometryData.roads : [];
  for (let ri = 0; ri < allRoads.length && bokehPos.length < 4400 * 3; ri++) {
    const r = allRoads[ri];
    if (!r || r.tunnel) continue;
    const kind = r.kind || 'residential';
    if (kind !== 'primary' && kind !== 'secondary' && kind !== 'motorway') continue;
    const pts = r.path || r.points;
    if (!pts || pts.length < 2) continue;
    const stepDist = kind === 'primary' ? 28 : 38;
    let acc = 0;
    for (let i = 1; i < pts.length && bokehPos.length < 4400 * 3; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (!isInsidePlinth(a[0], a[1], -20)) continue;
      if (Math.hypot(a[0] + 280, a[1] + 120) > 2500) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1) continue;
      let d = stepDist - acc;
      while (d < len && bokehPos.length < 4400 * 3) {
        const t = d / len;
        const px = a[0] + (b[0] - a[0]) * t;
        const pz = a[1] + (b[1] - a[1]) * t;
        const py = Math.max(sampleGround(px, pz), -2.2) + 5.8;
        bokehPos.push(px, py, pz);
        if ((i + Math.floor(d)) % 5 === 0) bokehCol.push(1.0, 0.78, 0.36);
        else bokehCol.push(1.0, 0.64, 0.18);
        d += stepDist;
      }
      acc = len - (d - stepDist);
    }
  }

  const shoreGeo = track(shoreCollector.toGeometry());
  const shoreMat = makeHdrBasicMat({
    vertexColors: true,
    hdrBoost: 1.28,
    depthWrite: true,
    waveGroup: 1,
    waveStart: 0.0,
    waveEnd: 0.35,
  });
  const shoreMesh = new THREE.Mesh(shoreGeo, shoreMat);
  shoreMesh.name = 'RiverfrontNecklaceMesh';
  shoreMesh.frustumCulled = Boolean(shoreGeo.boundingSphere && Number.isFinite(shoreGeo.boundingSphere.radius));
  root.add(shoreMesh);

  const bokehGeo = track(new THREE.BufferGeometry());
  bokehGeo.setAttribute('position', new THREE.Float32BufferAttribute(bokehPos, 3));
  bokehGeo.setAttribute('color', new THREE.Float32BufferAttribute(bokehCol, 3));
  bokehGeo.computeBoundingSphere();
  if (bokehGeo.boundingSphere && Number.isFinite(bokehGeo.boundingSphere.radius)) {
    bokehGeo.boundingSphere.radius += 16;
  }

  const bokehTex = track(makeGlowBokehTexture());
  const bokehMat = track(
    new THREE.PointsMaterial({
      map: bokehTex,
      size: 8.2,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  // 近景街拍（<85m）完全淡出远景光斑星点，杜绝低空马路漂浮巨型橙色光球；远景全景（>=195m）100% 保留璀璨金色星海
  bokehMat.customProgramCacheKey = () => 'liuzhou_night_bokeh_distfade_v1';
  bokehMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vBokehDistFade;')
      .replace(
        '#include <logdepthbuf_vertex>',
        /* glsl */ `
        float bokehCamDist = length( mvPosition.xyz );
        vBokehDistFade = smoothstep( 85.0, 195.0, bokehCamDist );
        gl_PointSize = min( gl_PointSize * ( 0.35 + 0.65 * vBokehDistFade ), 22.0 );
        if ( vBokehDistFade < 0.005 ) gl_PointSize = 0.0;
        #include <logdepthbuf_vertex>
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBokehDistFade;')
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( diffuse, opacity * vBokehDistFade );'
      );
  };
  emissiveEntries.push({
    mat: bokehMat,
    hdrBoost: 1.18,
    baseColor: new THREE.Color(1, 1, 1),
    pulseAmp: 0.04,
    pulseSpeed: 1.6,
    pulsePhase: 0.5,
    isAdditive: true,
    waveGroup: 2,
    waveStart: 0.36,
    waveEnd: 0.68,
  });
  const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
  bokehPoints.name = 'CityLightBokehPoints';
  bokehPoints.frustumCulled = Boolean(bokehGeo.boundingSphere && Number.isFinite(bokehGeo.boundingSphere.radius));
  root.add(bokehPoints);

  // ============================================================================
  // 3. 9 座跨江大桥实景标志性彩灯亮化（精准对齐 BridgeKit 真实桥跨，合并为 4 个色系 Draw Calls）
  // ============================================================================
  const brGoldCol = createRibbonCollector();
  const brCoralCol = createRibbonCollector();
  const brMagentaCol = createRibbonCollector();
  const brBlueVioletCol = createRibbonCollector();

  /** 将桥面局部坐标 (s, t, yAboveDeck) 精准换算为含起拱 camber 的世界坐标 */
  function bridgePt(frame, s, t, yAboveDeck) {
    return frame.toWorld(s, t, frame.deckY(s) + yAboveDeck);
  }

  function addDeckSideRibbons(collector, frame, startOuterW, endOuterW, yOff, radius, r, g, b, segs = 28) {
    const L = frame.length;
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const s = u * L;
        const halfW = (startOuterW + (endOuterW - startOuterW) * u) * 0.5 + 0.25;
        pts.push(bridgePt(frame, s, side * halfW, yOff));
      }
      collector.pushPolyline(pts, radius, r, g, b);
    }
  }

  // 3.1 文惠桥（右侧：浓郁深绯珊瑚红 + 暖鎏金双拱发光轮廓 + 琥珀金桥面灯带）
  {
    const frame = makeBridgeFrame([114.58, 294.07], [218.65, 740.40], { startY: 4.176, endY: 4.176, camber: 1.55 });
    const L = frame.length;
    addDeckSideRibbons(brGoldCol, frame, 24.73, 23.78, 0.65, 0.52, 1.0, 0.66, 0.18, 36);
    addDeckSideRibbons(brCoralCol, frame, 24.73, 23.78, -0.85, 0.48, 1.0, 0.16, 0.09, 36);

    const spanBounds = [
      { u0: 0.08, u1: 0.35, rise: 20.8 },
      { u0: 0.35, u1: 0.65, rise: 24.8 },
      { u0: 0.65, u1: 0.92, rise: 21.8 },
    ];
    for (const sp of spanBounds) {
      const s0 = sp.u0 * L;
      const s1 = sp.u1 * L;
      for (const tOff of [-10.8, -1.6, 1.6, 10.8]) {
        const archPts = [];
        const innerGoldPts = [];
        const steps = 22;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const s = s0 + (s1 - s0) * u;
          const arc = 4 * u * (1 - u);
          const yRise = -1.2 + (sp.rise + 1.4) * arc;
          archPts.push(bridgePt(frame, s, tOff, yRise));
          innerGoldPts.push(bridgePt(frame, s, tOff, yRise - 0.65));
        }
        brCoralCol.pushPolyline(archPts, 0.56, 1.0, 0.14, 0.08);
        brGoldCol.pushPolyline(innerGoldPts, 0.30, 1.0, 0.64, 0.16);
      }
    }
  }

  // 3.2 柳江大桥（中左：浓郁暖金上缘 × 饱和霓虹玫红/粉紫跨江流光灯带）
  {
    const frame = makeBridgeFrame([-590.38, 529.24], [-601.91, 785.62], { startY: 4.176, endY: 4.176, camber: 1.60 });
    const L = frame.length;
    addDeckSideRibbons(brGoldCol, frame, 18.34, 19.07, 1.05, 0.54, 1.0, 0.66, 0.18, 32);
    addDeckSideRibbons(brMagentaCol, frame, 18.34, 19.07, -0.35, 0.72, 1.0, 0.12, 0.54, 32);
    const pierUs = [0.25, 0.50, 0.75];
    for (const side of [-1, 1]) {
      const soffitPts = [];
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const s = u * L;
        let minD = 1;
        for (const pu of pierUs) minD = Math.min(minD, Math.abs(u - pu));
        const haunch = Math.pow(Math.max(0, 1 - minD / 0.125), 2.0);
        const yOff = -1.6 - haunch * 3.8;
        const halfW = (18.34 + (19.07 - 18.34) * u) * 0.5 + 0.35;
        soffitPts.push(bridgePt(frame, s, side * halfW, yOff));
      }
      brMagentaCol.pushPolyline(soffitPts, 0.58, 1.0, 0.14, 0.62);
    }
  }

  // 3.3 红光大桥（最左：双悬索塔暖金光框 + 闪耀金色主缆弧线 + 垂吊灯串）
  {
    const frame = makeBridgeFrame([-1241.77, 87.44], [-1531.22, 429.62], { startY: 4.176, endY: 6.125, camber: 1.65 });
    const L = frame.length;
    addDeckSideRibbons(brGoldCol, frame, 17.82, 16.19, 0.55, 0.52, 1.0, 0.82, 0.42, 36);

    const sN = L * 0.20;
    const sS = L * 0.80;
    const towerH = 68.0;
    const tLeg = 9.4;

    for (const sT of [sN, sS]) {
      for (const side of [-1, 1]) {
        const bot = bridgePt(frame, sT, side * tLeg, -4.0);
        const top = bridgePt(frame, sT, side * tLeg, towerH);
        brGoldCol.pushCrossTube(bot[0], bot[1], bot[2], top[0], top[1], top[2], 0.68, 1.0, 0.84, 0.42);
      }
      for (const frac of [0.35, 0.68, 0.96]) {
        const l = bridgePt(frame, sT, -tLeg, towerH * frac);
        const r = bridgePt(frame, sT, tLeg, towerH * frac);
        brGoldCol.pushCrossTube(l[0], l[1], l[2], r[0], r[1], r[2], 0.60, 1.0, 0.86, 0.48);
      }
    }

    const cableY = (s) => {
      if (s <= sN) {
        const u = Math.max(0, Math.min(1, s / sN));
        return 1.5 + (towerH - 1.5) * Math.pow(u, 1.35);
      }
      if (s >= sS) {
        const u = Math.max(0, Math.min(1, (L - s) / (L - sS)));
        return 1.5 + (towerH - 1.5) * Math.pow(u, 1.35);
      }
      const u = (s - sN) / (sS - sN);
      const sag = 4 * u * (1 - u);
      return towerH - sag * (towerH - 5.2);
    };

    for (const side of [-1, 1]) {
      const cablePts = [];
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const s = (i / steps) * L;
        cablePts.push(bridgePt(frame, s, side * tLeg, cableY(s)));
      }
      brGoldCol.pushPolyline(cablePts, 0.56, 1.0, 0.86, 0.46);

      for (let s = sN + 12; s < sS - 10; s += 16) {
        const top = bridgePt(frame, s, side * tLeg, cableY(s));
        const bot = bridgePt(frame, s, side * tLeg, 0.8);
        brGoldCol.pushCrossTube(top[0], top[1], top[2], bot[0], bot[1], bot[2], 0.24, 1.0, 0.80, 0.42);
      }
    }
  }

  // 3.4 文昌桥（东侧：暖金香槟连续箱梁 + 抛物线底腹灯带）
  {
    const frame = makeBridgeFrame([365.28, -908.20], [946.13, -958.94], { startY: 4.188, endY: 4.188, camber: 2.60 });
    addDeckSideRibbons(brGoldCol, frame, 24.90, 23.89, 0.65, 0.56, 1.0, 0.84, 0.44, 34);
    addDeckSideRibbons(brGoldCol, frame, 24.90, 23.89, -1.65, 0.48, 1.0, 0.76, 0.34, 34);
  }

  // 3.5 壶东桥（东北：暖金五跨连拱灯带）
  {
    const frame = makeBridgeFrame([150.10, -2395.72], [632.33, -2407.01], { startY: 4.188, endY: 4.188, camber: 2.90 });
    const L = frame.length;
    addDeckSideRibbons(brGoldCol, frame, 21.51, 22.89, 0.65, 0.52, 1.0, 0.82, 0.40, 30);
    for (let sp = 0; sp < 5; sp++) {
      const s0 = (sp / 5) * L;
      const s1 = ((sp + 1) / 5) * L;
      for (const side of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const u = i / 12;
          const s = s0 + (s1 - s0) * u;
          const arc = 4 * u * (1 - u);
          pts.push(bridgePt(frame, s, side * 10.6, -7.2 + arc * 6.0));
        }
        brGoldCol.pushPolyline(pts, 0.42, 1.0, 0.76, 0.34);
      }
    }
  }

  // 3.6 壶西桥（西北：照片上左标志性电光蓝紫独塔斜拉桥灯带）
  {
    const frame = makeBridgeFrame([-1784.86, -2476.87], [-1441.58, -2476.21], { startY: 4.188, endY: 5.022, camber: 1.65 });
    const L = frame.length;
    addDeckSideRibbons(brBlueVioletCol, frame, 22.53, 20.68, 0.65, 0.60, 0.52, 0.58, 1.0, 28);
    addDeckSideRibbons(brBlueVioletCol, frame, 22.53, 20.68, -0.90, 0.52, 0.68, 0.46, 1.0, 28);
    const sT = L * 0.42;
    const tH = 60.0;
    const tLeg = 12.2;
    for (const side of [-1, 1]) {
      const bot = bridgePt(frame, sT, side * tLeg, -2.0);
      const top = bridgePt(frame, sT, side * tLeg, tH);
      brBlueVioletCol.pushCrossTube(bot[0], bot[1], bot[2], top[0], top[1], top[2], 0.65, 0.62, 0.68, 1.0);
      for (let k = 1; k <= 6; k++) {
        const yAnc = tH * (0.48 + k * 0.075);
        const pTop = bridgePt(frame, sT, side * tLeg, yAnc);
        const sW = Math.max(8, sT - k * 20);
        const sE = Math.min(L - 8, sT + k * 26);
        const pW = bridgePt(frame, sW, side * 10.8, 0.8);
        const pE = bridgePt(frame, sE, side * 10.8, 0.8);
        brBlueVioletCol.pushCrossTube(pTop[0], pTop[1], pTop[2], pW[0], pW[1], pW[2], 0.25, 0.56, 0.66, 1.0);
        brBlueVioletCol.pushCrossTube(pTop[0], pTop[1], pTop[2], pE[0], pE[1], pE[2], 0.25, 0.56, 0.66, 1.0);
      }
    }
    const bL = bridgePt(frame, sT, -tLeg, tH * 0.88);
    const bR = bridgePt(frame, sT, tLeg, tH * 0.88);
    brBlueVioletCol.pushCrossTube(bL[0], bL[1], bL[2], bR[0], bR[1], bR[2], 0.60, 0.72, 0.76, 1.0);
  }

  // 3.7 白沙桥（北翼：白金/冰蓝标志性 100m 倒 U 塔拱 + 暖金桥面）
  {
    const frame = makeBridgeFrame([281.98, -3851.63], [727.57, -3855.19], { startY: 4.176, endY: 4.176, camber: 2.55 });
    const L = frame.length;
    addDeckSideRibbons(brGoldCol, frame, 24.49, 24.24, 0.65, 0.56, 1.0, 0.88, 0.56, 30);
    const sT = L * 0.60;
    const archPts = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI;
      const t = -Math.cos(a) * 19.6;
      const y = -3.0 + 103.0 * Math.pow(Math.sin(a), 0.86);
      archPts.push(bridgePt(frame, sT, t, y));
    }
    brBlueVioletCol.pushPolyline(archPts, 0.85, 0.82, 0.92, 1.0);
  }

  // 3.8 广雅桥（西侧：冰蓝紫主拱 + 暖金桥面）
  {
    const frame = makeBridgeFrame([-2001.10, -1050.15], [-1457.80, -1052.96], { startY: 4.176, endY: 4.176, camber: 1.95 });
    const L = frame.length;
    addDeckSideRibbons(brGoldCol, frame, 24.74, 27.25, 0.60, 0.52, 1.0, 0.82, 0.42, 30);
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 26; i++) {
        const u = i / 26;
        const s = L * (0.20 + u * 0.60);
        const arc = 4 * u * (1 - u);
        pts.push(bridgePt(frame, s, side * 12.2, -0.5 + 35.0 * arc));
      }
      brBlueVioletCol.pushPolyline(pts, 0.68, 0.56, 0.64, 1.0);
    }
  }

  // 3.9 柳江铁桥（西南：香槟金钢桁架上下弦杆灯带）
  {
    const frame = makeBridgeFrame([-1974.7, -463.75], [-1362.6, -573.73], { startY: 11.80, endY: 11.80, camber: 0 });
    addDeckSideRibbons(brGoldCol, frame, 10.6, 10.6, 0.4, 0.42, 1.0, 0.82, 0.46, 26);
    addDeckSideRibbons(brGoldCol, frame, 10.6, 10.6, 8.6, 0.42, 1.0, 0.86, 0.56, 26);
  }

  const brGoldGeo = track(brGoldCol.toGeometry());
  const brGoldMesh = new THREE.Mesh(
    brGoldGeo,
    makeHdrBasicMat({ vertexColors: true, hdrBoost: 1.32, pulseAmp: 0.05, pulseSpeed: 1.1, pulsePhase: 0.0, waveGroup: 1, waveStart: 0.0, waveEnd: 0.30 })
  );
  brGoldMesh.name = 'BridgesGoldRibbonsMesh';
  brGoldMesh.frustumCulled = Boolean(brGoldGeo.boundingSphere && Number.isFinite(brGoldGeo.boundingSphere.radius));
  root.add(brGoldMesh);

  const brCoralGeo = track(brCoralCol.toGeometry());
  const brCoralMesh = new THREE.Mesh(
    brCoralGeo,
    makeHdrBasicMat({ vertexColors: true, hdrBoost: 1.38, pulseAmp: 0.06, pulseSpeed: 1.4, pulsePhase: 1.2, waveGroup: 1, waveStart: 0.04, waveEnd: 0.32 })
  );
  brCoralMesh.name = 'BridgesCrimsonCoralMesh';
  brCoralMesh.frustumCulled = Boolean(brCoralGeo.boundingSphere && Number.isFinite(brCoralGeo.boundingSphere.radius));
  root.add(brCoralMesh);

  const brMagentaGeo = track(brMagentaCol.toGeometry());
  const brMagentaMesh = new THREE.Mesh(
    brMagentaGeo,
    makeHdrBasicMat({ vertexColors: true, hdrBoost: 1.42, pulseAmp: 0.08, pulseSpeed: 1.9, pulsePhase: 2.4, waveGroup: 1, waveStart: 0.08, waveEnd: 0.34 })
  );
  brMagentaMesh.name = 'BridgesNeonMagentaMesh';
  brMagentaMesh.frustumCulled = Boolean(brMagentaGeo.boundingSphere && Number.isFinite(brMagentaGeo.boundingSphere.radius));
  root.add(brMagentaMesh);

  const brBlueGeo = track(brBlueVioletCol.toGeometry());
  const brBlueMesh = new THREE.Mesh(
    brBlueGeo,
    makeHdrBasicMat({ vertexColors: true, hdrBoost: 1.36, pulseAmp: 0.06, pulseSpeed: 1.5, pulsePhase: 3.1, waveGroup: 1, waveStart: 0.10, waveEnd: 0.36 })
  );
  brBlueMesh.name = 'BridgesBlueVioletMesh';
  brBlueMesh.frustumCulled = Boolean(brBlueGeo.boundingSphere && Number.isFinite(brBlueGeo.boundingSphere.radius));
  root.add(brBlueMesh);

  // ============================================================================
  // 4. 地标媒体立面光秀（4 Draw Calls：地王 303m / 绯红塔 / 湛蓝塔 / 古建暖金轮廓）
  // ============================================================================

  // 4.1 地王国际财富中心（-501.0, -814.5，303m 标志性银白/暖金竖向媒体流光 + 塔冠亮环）
  const diwangPos = [];
  const diwangUv = [];
  const dwCx = -501.0;
  const dwCz = -814.5;
  const dwBaseY = sampleGround(dwCx, dwCz);
  const dwHalfW = 19.6;
  const dwHalfD = 19.6;
  const dwCut = 4.6;
  const dwRing = [
    [dwCx - dwHalfW + dwCut, dwCz - dwHalfD],
    [dwCx + dwHalfW - dwCut, dwCz - dwHalfD],
    [dwCx + dwHalfW, dwCz - dwHalfD + dwCut],
    [dwCx + dwHalfW, dwCz + dwHalfD - dwCut],
    [dwCx + dwHalfW - dwCut, dwCz + dwHalfD],
    [dwCx - dwHalfW + dwCut, dwCz + dwHalfD],
    [dwCx - dwHalfW, dwCz + dwHalfD - dwCut],
    [dwCx - dwHalfW, dwCz - dwHalfD + dwCut],
  ];
  appendMediaTowerWrap(diwangPos, diwangUv, dwRing, dwBaseY + 26, dwBaseY + 296, 0.55, 4.0);
  // 停机坪塔冠圆环光带（y = 301..304m）
  const crownRing = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    crownRing.push([dwCx + Math.cos(a) * 11.4, dwCz + Math.sin(a) * 11.4]);
  }
  appendMediaTowerWrap(diwangPos, diwangUv, crownRing, dwBaseY + 298, dwBaseY + 303.5, 0.25, 0.4);

  const diwangGeo = track(new THREE.BufferGeometry());
  diwangGeo.setAttribute('position', new THREE.Float32BufferAttribute(diwangPos, 3));
  diwangGeo.setAttribute('uv', new THREE.Float32BufferAttribute(diwangUv, 2));
  diwangGeo.computeBoundingSphere();

  const diwangTex = track(makeDiwangMediaTexture());
  const diwangMat = makeHdrBasicMat({
    map: diwangTex,
    hdrBoost: 1.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    pulseAmp: 0.06,
    pulseSpeed: 1.3,
    pulsePhase: 0.4,
    waveGroup: 3,
    waveStart: 0.76,
    waveEnd: 1.0,
  });
  const diwangMesh = new THREE.Mesh(diwangGeo, diwangMat);
  diwangMesh.name = 'DiwangMediaTowerMesh';
  diwangMesh.frustumCulled = Boolean(diwangGeo.boundingSphere && Number.isFinite(diwangGeo.boundingSphere.radius));
  root.add(diwangMesh);

  // 西侧双楼的顶部有 9.6 米通透钢架。灯带止于钢架下方，保留楼间缝隙。
  const crimsonPos = [];
  const crimsonUv = [];
  const west = RESIDENTIAL_TOWERS.filter(t=>t.id.startsWith('W-'));
  const {siteDatum}=resolveFengqingDatums(mapCtx);
  for (const tower of west) {
    const deck=siteDatum+tower.height-CROWN_DEPTH;
    appendMediaTowerWrap(crimsonPos,crimsonUv,tower.corners,deck-6.7,deck-.31,.046,.54);
  }
  if (northTower) {
    const {ring,base,h}=northTower;
    appendMediaTowerWrap(crimsonPos,crimsonUv,ring,base+8,base+h-.22,.36,Math.max(1.5,h/45));
  }
  const crimsonGeo = track(new THREE.BufferGeometry());
  crimsonGeo.setAttribute('position', new THREE.Float32BufferAttribute(crimsonPos, 3));
  crimsonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(crimsonUv, 2));
  crimsonGeo.computeBoundingSphere();
  const crimsonTex = track(makeCrimsonMediaTexture());
  const crimsonMat = makeHdrBasicMat({
    map: crimsonTex,
    hdrBoost: 1.05,
    blending: THREE.NormalBlending,
    transparent: true,
    depthWrite: true,
    pulseAmp: 0.04,
    pulseSpeed: 1.15,
    pulsePhase: 1.7,
    waveGroup: 3,
    waveStart: 0.72,
    waveEnd: 0.96,
  });
  const crimsonMesh = new THREE.Mesh(crimsonGeo, crimsonMat);
  crimsonMesh.name = 'CrimsonMediaTowersMesh';
  crimsonMesh.frustumCulled = Boolean(crimsonGeo.boundingSphere && Number.isFinite(crimsonGeo.boundingSphere.radius));
  root.add(crimsonMesh);

  // 谷埠街北区按旋转后的真实窗带布灯。银泰城的灯条随银翼转弯，已合进原楼的发光批次。
  const bluePos = [];
  const blueUv = [];
  const street = GUBU_PERIM_BLOCKS.find(block=>block.id===8162);
  if (street) {
    const {cx,cz,w,d,h,ang}=street;
    const co=Math.cos(ang),si=Math.sin(ang);
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
      [cx+(u*w*co-v*d*si)/2,cz+(u*w*si+v*d*co)/2]);
    const top=sampleGround(cx,cz)+h;
    appendMediaTowerWrap(bluePos,blueUv,corners,top-7.42,top-.28,.56,.56);
  }
  const blueGeo = track(new THREE.BufferGeometry());
  blueGeo.setAttribute('position', new THREE.Float32BufferAttribute(bluePos, 3));
  blueGeo.setAttribute('uv', new THREE.Float32BufferAttribute(blueUv, 2));
  blueGeo.computeBoundingSphere();
  const blueTex = track(makeBlueMediaTexture());
  const blueMat = makeHdrBasicMat({
    map: blueTex,
    hdrBoost: 1.05,
    blending: THREE.NormalBlending,
    transparent: true,
    depthWrite: true,
    pulseAmp: 0.04,
    pulseSpeed: 1.35,
    pulsePhase: 2.8,
    waveGroup: 3,
    waveStart: 0.73,
    waveEnd: 0.97,
  });
  const blueMesh = new THREE.Mesh(blueGeo, blueMat);
  blueMesh.name = 'BlueMediaTowersMesh';
  blueMesh.frustumCulled = Boolean(blueGeo.boundingSphere && Number.isFinite(blueGeo.boundingSphere.radius));
  root.add(blueMesh);

  // 4.4 古建地标暖金檐口轮廓灯（窑埠龙城阁 / 东门城楼 / 西来古寺 / 鱼峰山顶亭塔）
  const heritageCol = createRibbonCollector();
  function addRotatedRectLoop(cx, cz, hw, hd, yaw, y, ribbonH, r, g, b) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const corners = [
      [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd],
    ].map(([lx, lz]) => [cx + lx * c + lz * s, cz - lx * s + lz * c]);
    heritageCol.pushClosedLoop(corners, y, ribbonH, r, g, b, 0);
  }

  // 龙城阁五重灯线直接使用 LongchengPavilion 的飞檐顶点，跟随每级翘角。
  // 东门城楼双层飞檐 & 城台轮廓
  const dmG = sampleGround(46, 218);
  addRotatedRectLoop(46, 218, 12.5, 9.2, 0.32, dmG + 10.8, 0.52, 1.0, 0.78, 0.34);
  addRotatedRectLoop(46, 218, 10.2, 7.2, 0.32, dmG + 15.2, 0.52, 1.0, 0.82, 0.38);

  // 西来古寺大殿飞檐轮廓
  const xlG = sampleGround(-1318, -184);
  addRotatedRectLoop(-1318, -184, 13.0, 9.5, 0.23, xlG + 8.6, 0.48, 1.0, 0.78, 0.34);
  addRotatedRectLoop(-1318, -184, 10.2, 7.2, 0.23, xlG + 12.4, 0.48, 1.0, 0.82, 0.38);

  // 鱼峰山顶观景亭暖金轮廓（马鞍山顶凌云阁、云顶茶寮与东脊亭厅已由 MaanshanSummitAndElevator.js 精准贴合屋檐绘制，此处移除旧版遗留双环避免空中浮环）
  const yfY = sampleGround(-800, 1480);
  {
    const px = -800;
    const pz = 1480;
    const py = yfY;
    const oct = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      oct.push([px + Math.cos(a) * 6.5, pz + Math.sin(a) * 6.5]);
    }
    heritageCol.pushClosedLoop(oct, py + 6.2, 0.48, 1.0, 0.82, 0.40, 0);
    heritageCol.pushClosedLoop(oct, py + 9.6, 0.44, 1.0, 0.86, 0.48, -1.6);
  }

  const heritageGeo = track(heritageCol.toGeometry());
  const heritageMat = makeHdrBasicMat({
    vertexColors: true,
    hdrBoost: 1.34,
    depthWrite: true,
    waveGroup: 3,
    waveStart: 0.70,
    waveEnd: 0.98,
  });
  const heritageMesh = new THREE.Mesh(heritageGeo, heritageMat);
  heritageMesh.name = 'HeritageGoldenEavesMesh';
  heritageMesh.frustumCulled = Boolean(heritageGeo.boundingSphere && Number.isFinite(heritageGeo.boundingSphere.radius));
  root.add(heritageMesh);

  // ============================================================================
  // 5. 昼夜 & 白模同步 + 19:30 三波段城市亮灯仪式 + 微呼吸流光更新
  // ============================================================================
  let currentTod = 'day';
  let nightLevel = 0.0;
  let lightingWave = null; // null = 常规昼夜逻辑；[0..1] = 19:30 全城三波段亮灯演出进度
  let isClay = materials?.mode === 'clay';
  let animTime = 0;

  function waveSmoothstep(edge0, edge1, x) {
    const t = THREE.MathUtils.clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function applyVisibilityAndIntensity(t = animTime) {
    const waveActive = lightingWave !== null;
    const active = !isClay && (waveActive ? lightingWave > 0.001 : nightLevel > 0.01);
    root.visible = active;
    if (!active) return;

    const wave2Shimmer = waveActive ? Math.sin(waveSmoothstep(0.36, 0.68, lightingWave) * Math.PI) * 0.16 : 0;

    for (let i = 0; i < emissiveEntries.length; i++) {
      const e = emissiveEntries[i];
      const pulse =
        e.pulseAmp > 0 ? 1.0 + Math.sin(t * e.pulseSpeed + e.pulsePhase) * e.pulseAmp : 1.0;

      let level = nightLevel;
      let flashBoost = 1.0;
      if (waveActive) {
        const w = waveSmoothstep(e.waveStart, e.waveEnd, lightingWave);
        const overshoot = e.waveGroup === 2 ? 0.34 : e.waveGroup === 1 ? 0.28 : 0.24;
        flashBoost = 1.0 + Math.sin(w * Math.PI) * overshoot + (e.waveGroup === 1 ? wave2Shimmer : 0);
        level = w;
      }

      const gain = e.hdrBoost * level * flashBoost * pulse;
      e.mat.color.setRGB(
        e.baseColor.r * gain,
        e.baseColor.g * gain,
        e.baseColor.b * gain
      );
      e.mat.opacity = e.isAdditive ? Math.min(1.0, level * 1.18) : Math.min(1.0, level);
    }
  }

  function setLightingWave(waveProgress = null) {
    if (waveProgress === null || waveProgress === undefined || !Number.isFinite(Number(waveProgress))) {
      lightingWave = null;
    } else {
      lightingWave = THREE.MathUtils.clamp(Number(waveProgress), 0, 1);
    }
    applyVisibilityAndIntensity(animTime);
    return lightingWave;
  }

  function setTimeOfDay(tod) {
    currentTod = typeof tod === 'string' ? tod : tod >= 0.75 ? 'night' : tod >= 0.2 ? 'sunset' : 'day';
    nightLevel = normalizeTodLevel(tod);
    applyVisibilityAndIntensity(animTime);
  }

  function update(dt = 0.016, elapsed = null, nightGlow) {
    if (Number.isFinite(nightGlow)) {
      nightLevel = nightGlow;
    }
    const waveActive = lightingWave !== null;
    const shouldShow = !isClay && (waveActive ? lightingWave > 0.001 : nightLevel > 0.01);
    root.visible = shouldShow;
    if (!shouldShow) return;
    animTime = Number.isFinite(elapsed) ? elapsed : animTime + Math.min(Math.max(dt || 0, 0), 0.1);

    // 地王与媒体高楼竖向缓慢流光偏移
    if (diwangTex) {
      diwangTex.offset.y = (animTime * 0.055) % 1;
    }
    if (crimsonTex) {
      crimsonTex.offset.y = (animTime * 0.032) % 1;
    }
    if (blueTex) {
      blueTex.offset.y = -(animTime * 0.028) % 1;
    }
    applyVisibilityAndIntensity(animTime);
  }

  function syncMode(mode = materials?.mode || 'toon') {
    isClay = mode === 'clay';
    applyVisibilityAndIntensity(animTime);
  }

  const unsubscribeMode =
    materials && typeof materials.onModeChange === 'function'
      ? materials.onModeChange((mode) => syncMode(mode))
      : () => {};

  // 初始默认 day 隐藏
  syncMode(materials?.mode || 'toon');
  setTimeOfDay('day');

  function dispose() {
    unsubscribeMode();
    for (const item of disposables) {
      if (item && typeof item.dispose === 'function') item.dispose();
    }
    disposables.length = 0;
  }

  const stats = {
    drawCalls: 11,
    rooflineBuildings: rooflineBuildingCount,
    shorelineSegments: shoreSegCount,
    bokehPoints: bokehPos.length / 3,
    illuminatedBridges: 9,
    mediaTowers: 1 + west.length + Number(!!northTower) + Number(!!street),
    heritageLandmarks: 3, // 东门、西来古寺、鱼峰山。马鞍山和龙城阁独立贴檐亮化。
    get timeOfDay() {
      return currentTod;
    },
    get nightLevel() {
      return Number(nightLevel.toFixed(3));
    },
    get lightingWave() {
      return lightingWave;
    },
    get visible() {
      return root.visible;
    },
  };

  root.userData = {
    stats,
    setTimeOfDay,
    setLightingWave,
    update,
    dispose,
  };

  return root;
}
