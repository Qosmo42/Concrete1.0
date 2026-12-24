import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeLocalFrame } from '../dongmen-gate/DongmenKit.js';
import { pushSolidUpturnedRoof, pushLotusBalustrade } from '../yaobu-ancient-town/YaobuKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 柳州文庙精细构件库（WenmiaoParts.js）
 * - 三块蓝底金字匾额合并为 1 张 CanvasTexture 图集（大成殿 / 柳州文庙 / 棂星门），1 个 DrawCall
 * - 单坡独立精确法线传统歇山飞檐屋顶（杜绝跨脊法线挤压暗纹与山花穿模）
 * - 临江七层八角飞檐文昌塔（实心双面八角飞檐 + 须弥座 + 环台莲花护栏 + 鎏金宝刹）
 * - 半月形泮池 + 三座弧形白玉拱桥「状元桥」
 * - 四柱三间冲天石牌坊「棂星门」（含抱鼓石 / 冲天云板 / 雀替雕梁）
 * - 古铜三足香炉、石灯笼、平滑柔和多团层古树冠（不设 skipAnimeOutline，杜绝透视黑线）
 */

function triNormal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

function pushCleanTri(col, a, b, c, refDir) {
  const n = triNormal(a, b, c);
  const dot = n[0] * refDir[0] + n[1] * refDir[1] + n[2] * refDir[2];
  if (dot >= 0) {
    col.pushTri(a, b, c, n);
  } else {
    col.pushTri(a, c, b, [-n[0], -n[1], -n[2]]);
  }
}

/**
 * 单坡独立精确法线 100% 实心歇山飞檐大屋顶：
 * 四面屋坡各自独立构造网格并逐三角严格计算朝外法线，彻底消除屋脊/垂脊法线平均挤压暗纹，
 * 并确保山花封板完全内收在脊面之内零穿模！
 */
export function emitCleanClassicalRoof(buckets, cx, cz, eaveW, eaveD, eaveY, roofH, yaw = 0, opts = {}) {
  const tileCol = buckets.get(opts.tileMat || 'ybGold');
  const ridgeCol = buckets.get(opts.ridgeMat || 'ybGold');
  const accentCol = buckets.get(opts.accentMat || 'ybTimberRed');

  const ridgeAlongZ = opts.ridgeAlong === 'z';
  const cornerLift = Number.isFinite(opts.cornerLift) ? opts.cornerLift : 0.72;
  const cornerFlare = Number.isFinite(opts.cornerFlare) ? opts.cornerFlare : 0.45;
  const thickness = Number.isFinite(opts.thickness) ? opts.thickness : 0.24;
  const curveSteps = 4;
  const edgeSubdiv = 4;
  const curvePower = 1.38;

  const topW = ridgeAlongZ ? Math.max(0.42, eaveW * 0.14) : Math.max(1.2, eaveW * 0.56);
  const topD = ridgeAlongZ ? Math.max(1.2, eaveD * 0.58) : Math.max(0.42, eaveD * 0.14);

  const hw = eaveW * 0.5;
  const hd = eaveD * 0.5;
  const thw = topW * 0.5;
  const thd = topD * 0.5;

  const F = makeLocalFrame(cx, cz, yaw);

  // 4 个独立屋坡（东 +X、北 -Z、西 -X、南 +Z），各自严格独立法线，绝不跨脊平均
  const slopeDefs = [
    { eA: [hw, hd], eB: [hw, -hd], tA: [thw, thd], tB: [thw, -thd], out: [1, 0] },
    { eA: [hw, -hd], eB: [-hw, -hd], tA: [thw, -thd], tB: [-thw, -thd], out: [0, -1] },
    { eA: [-hw, -hd], eB: [-hw, hd], tA: [-thw, -thd], tB: [-thw, thd], out: [-1, 0] },
    { eA: [-hw, hd], eB: [hw, hd], tA: [-thw, thd], tB: [thw, thd], out: [0, 1] },
  ];

  const evalSlopePt = (sd, f, u, isTop) => {
    const ex = sd.eA[0] + (sd.eB[0] - sd.eA[0]) * f;
    const ez = sd.eA[1] + (sd.eB[1] - sd.eA[1]) * f;
    const tx = sd.tA[0] + (sd.tB[0] - sd.tA[0]) * f;
    const tz = sd.tA[1] + (sd.tB[1] - sd.tA[1]) * f;
    const cw = Math.pow(Math.abs(2 * f - 1), 2.15);
    const rLen = Math.hypot(ex, ez) || 1;
    const rx = ex / rLen;
    const rz = ez / rLen;
    const sag = Math.pow(u, curvePower);
    const cornerDecay = Math.pow(1 - u, 1.85);
    const flare = cornerFlare * cw * cornerDecay;
    const lift = cornerLift * cw * cornerDecay;
    const lx = ex + (tx - ex) * u + rx * flare;
    const lz = ez + (tz - ez) * u + rz * flare;
    const ly = eaveY + roofH * sag + lift + (isTop ? thickness : 0);
    return F.pt(lx, ly, lz);
  };

  for (const sd of slopeDefs) {
    const outHint = F.dir(sd.out[0] * 0.72, 0.85, sd.out[1] * 0.72);
    const inHint = F.dir(-sd.out[0] * 0.72, -0.85, -sd.out[1] * 0.72);
    const eaveHint = F.dir(sd.out[0], 0, sd.out[1]);

    // 构筑该单坡的顶面与底面双层网格
    const topGrid = [];
    const botGrid = [];
    for (let s = 0; s <= curveSteps; s++) {
      const u = s / curveSteps;
      const tRow = [];
      const bRow = [];
      for (let k = 0; k <= edgeSubdiv; k++) {
        const f = k / edgeSubdiv;
        tRow.push(evalSlopePt(sd, f, u, true));
        bRow.push(evalSlopePt(sd, f, u, false));
      }
      topGrid.push(tRow);
      botGrid.push(bRow);
    }

    for (let s = 0; s < curveSteps; s++) {
      for (let k = 0; k < edgeSubdiv; k++) {
        const t00 = topGrid[s][k];
        const t10 = topGrid[s][k + 1];
        const t11 = topGrid[s + 1][k + 1];
        const t01 = topGrid[s + 1][k];
        // 对称剖分（左半边 / 右半边沿脊线对称切对角线，消除一侧阴影不对称折痕）
        if (k < edgeSubdiv * 0.5) {
          pushCleanTri(tileCol, t00, t10, t11, outHint);
          pushCleanTri(tileCol, t00, t11, t01, outHint);
        } else {
          pushCleanTri(tileCol, t00, t10, t01, outHint);
          pushCleanTri(tileCol, t10, t11, t01, outHint);
        }
        const b00 = botGrid[s][k];
        const b10 = botGrid[s][k + 1];
        const b11 = botGrid[s + 1][k + 1];
        const b01 = botGrid[s + 1][k];
        pushCleanTri(tileCol, b10, b00, b01, inHint);
        pushCleanTri(tileCol, b10, b01, b11, inHint);
      }
    }

    // 檐口立边实心封厚
    for (let k = 0; k < edgeSubdiv; k++) {
      const b0 = botGrid[0][k], b1 = botGrid[0][k + 1];
      const t0 = topGrid[0][k], t1 = topGrid[0][k + 1];
      pushCleanTri(tileCol, b0, b1, t1, eaveHint);
      pushCleanTri(tileCol, b0, t1, t0, eaveHint);
    }

    // 四条实心翘角垂脊（沿角点 f=0 逐段贴合屋坡脊线）
    const ridgeSize = opts.ridgeSize ?? 0.22;
    for (let s = 0; s < curveSteps; s++) {
      const p0 = topGrid[s][0];
      const p1 = topGrid[s + 1][0];
      ridgeCol.pushTube(
        [p0[0], p0[1] + ridgeSize * 0.25, p0[2]],
        [p1[0], p1[1] + ridgeSize * 0.25, p1[2]],
        ridgeSize * 0.52,
        6
      );
    }
  }

  // 顶面与底面收口封板（100% 封闭无透空）
  const ridgeTopY = eaveY + roofH + thickness;
  const ridgeBotY = eaveY + roofH;
  const capT0 = F.pt(-thw, ridgeTopY, thd);
  const capT1 = F.pt(thw, ridgeTopY, thd);
  const capT2 = F.pt(thw, ridgeTopY, -thd);
  const capT3 = F.pt(-thw, ridgeTopY, -thd);
  tileCol.pushQuad(capT0, capT1, capT2, capT3, [0, 1, 0]);
  const capB0 = F.pt(-thw, ridgeBotY, thd);
  const capB1 = F.pt(thw, ridgeBotY, thd);
  const capB2 = F.pt(thw, ridgeBotY, -thd);
  const capB3 = F.pt(-thw, ridgeBotY, -thd);
  tileCol.pushQuad(capB1, capB0, capB3, capB2, [0, -1, 0]);

  // 正脊大梁、两端大鸱吻（正脊吻兽）与中央火焰宝珠
  const rBeamH = opts.ridgeBeamH ?? 0.42;
  const rBeamW = opts.ridgeBeamW ?? 0.30;
  if (ridgeAlongZ) {
    F.box(ridgeCol, 0, ridgeTopY + rBeamH * 0.5, 0, rBeamW, rBeamH, topD + 0.55);
    F.box(accentCol, 0, ridgeTopY + rBeamH + 0.08, 0, rBeamW * 0.65, 0.16, topD + 0.35);
    const cz0 = topD * 0.5 + 0.10;
    for (const sgn of [-1, 1]) {
      F.box(ridgeCol, 0, ridgeTopY + rBeamH + 0.34, sgn * cz0, 0.36, 0.72, 0.52);
      F.box(accentCol, 0, ridgeTopY + rBeamH + 0.72, sgn * (cz0 + 0.12), 0.24, 0.32, 0.36);
    }
  } else {
    F.box(ridgeCol, 0, ridgeTopY + rBeamH * 0.5, 0, topW + 0.55, rBeamH, rBeamW);
    F.box(accentCol, 0, ridgeTopY + rBeamH + 0.08, 0, topW + 0.35, 0.16, rBeamW * 0.65);
    const cx0 = topW * 0.5 + 0.10;
    for (const sgn of [-1, 1]) {
      F.box(ridgeCol, sgn * cx0, ridgeTopY + rBeamH + 0.34, 0, 0.52, 0.72, 0.36);
      F.box(accentCol, sgn * (cx0 + 0.12), ridgeTopY + rBeamH + 0.72, 0, 0.36, 0.32, 0.24);
    }
  }
  F.cyl(ridgeCol, 0, ridgeTopY + rBeamH + 0.14, 0, 0.24, 0.18, 0.22, 8);
  F.cyl(ridgeCol, 0, ridgeTopY + rBeamH + 0.36, 0, 0.20, 0.03, 0.44, 8);

  // 四角翘端仙人走兽点缀
  if (opts.addCornerBeasts !== false) {
    const cX = hw + cornerFlare * 0.72;
    const cZ = hd + cornerFlare * 0.72;
    const cY = eaveY + cornerLift + thickness + 0.12;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        F.box(ridgeCol, sx * cX * 0.96, cY + 0.12, sz * cZ * 0.96, 0.20, 0.28, 0.20);
        F.box(ridgeCol, sx * cX * 0.89, cY + 0.26, sz * cZ * 0.89, 0.15, 0.22, 0.15);
      }
    }
  }
}

function makePolyRing(cx, cz, radius, sides, angleOffset = 0) {
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const ang = angleOffset - (i / sides) * Math.PI * 2;
    ring.push([cx + Math.cos(ang) * radius, cz + Math.sin(ang) * radius]);
  }
  return ring;
}

// ---------------------------------------------------------------------------
// 1. 三合一高清匾额图集（大成殿 / 柳州文庙 / 棂星门）— 仅 1 个 Mesh / 1 DrawCall
// ---------------------------------------------------------------------------
export function buildWenmiaoPlaqueAtlas(axis, base, placements, materials) {
  let tex = null;
  const W = 512;
  const H = 512;
  const surf = createScaledCanvas2D(W, H);
  if (surf) {
    const { canvas, ctx: ctx2d } = surf;
    if (ctx2d) {
      const bands = [
        { title: '大成殿', sub: 'DACHENG HALL', bg0: '#102242', bg1: '#1a3663', border: '#e8b948' },
        { title: '柳州文庙', sub: 'LIUZHOU CONFUCIUS TEMPLE', bg0: '#122647', bg1: '#1d3c6b', border: '#ecc154' },
        { title: '棂星门', sub: 'LINGXING GATE', bg0: '#172943', bg1: '#233b5c', border: '#e5bc58' },
      ];
      const bandH = Math.floor(H / 3);
      for (let i = 0; i < bands.length; i++) {
        const b = bands[i];
        const y0 = i * bandH;
        const grad = ctx2d.createLinearGradient(0, y0, 0, y0 + bandH);
        grad.addColorStop(0, b.bg0);
        grad.addColorStop(0.5, b.bg1);
        grad.addColorStop(1, b.bg0);
        ctx2d.fillStyle = grad;
        ctx2d.fillRect(0, y0, W, bandH);

        // 双重鎏金回纹边框
        ctx2d.strokeStyle = b.border;
        ctx2d.lineWidth = 10;
        ctx2d.strokeRect(10, y0 + 10, W - 20, bandH - 20);
        ctx2d.lineWidth = 3;
        ctx2d.strokeRect(22, y0 + 22, W - 44, bandH - 44);

        // 四角云纹金钉
        ctx2d.fillStyle = '#f6d475';
        for (const cx of [32, W - 32]) {
          for (const cy of [y0 + 32, y0 + bandH - 32]) {
            ctx2d.fillRect(cx - 5, cy - 5, 10, 10);
          }
        }

        // 鎏金厚重楷书题字（带深色立体投影）
        const fontSize = b.title.length >= 4 ? 76 : 88;
        ctx2d.font = `bold ${fontSize}px "Songti SC", "STKaiti", "Kaiti SC", "Noto Serif SC", serif`;
        ctx2d.textAlign = 'center';
        ctx2d.textBaseline = 'middle';
        ctx2d.fillStyle = '#091122';
        ctx2d.fillText(b.title, W / 2 + 3, y0 + bandH * 0.50 + 4);
        ctx2d.fillStyle = '#f7d56e';
        ctx2d.fillText(b.title, W / 2, y0 + bandH * 0.50);
      }
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
    }
  }

  const pos = [];
  const nrm = [];
  const uvs = [];
  const idx = [];
  let vertCount = 0;

  const pushFace = (u, y, v, w, h, bandIndex, facingSign = 1) => {
    // Three.js UV origin is bottom-left; band 0 is top of canvas (v in [2/3, 1])
    const vTop = 1 - bandIndex / 3 - 0.008;
    const vBot = 1 - (bandIndex + 1) / 3 + 0.008;
    const hw = w * 0.5;
    const hh = h * 0.5;
    // Facing +Z (southward toward forecourt) or -Z (northward)
    const pBL = axis.pt(u - facingSign * hw, y - hh, v);
    const pBR = axis.pt(u + facingSign * hw, y - hh, v);
    const pTR = axis.pt(u + facingSign * hw, y + hh, v);
    const pTL = axis.pt(u - facingSign * hw, y + hh, v);
    const n = axis.dir(0, 0, facingSign);

    pos.push(...pBL, ...pBR, ...pTR, ...pTL);
    for (let k = 0; k < 4; k++) nrm.push(...n);
    uvs.push(0.02, vBot, 0.98, vBot, 0.98, vTop, 0.02, vTop);
    idx.push(vertCount, vertCount + 1, vertCount + 2, vertCount, vertCount + 2, vertCount + 3);
    vertCount += 4;
  };

  for (const p of placements) {
    pushFace(p.u, base + p.hFromBase, p.v, p.w, p.h, p.band, p.facing ?? 1);
    if (p.doubleSided) {
      pushFace(p.u, base + p.hFromBase, p.v - (p.facing ?? 1) * (p.thickness ?? 0.24), p.w, p.h, p.band, -(p.facing ?? 1));
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.18,
    emissive: new THREE.Color(0x2c2008),
    emissiveIntensity: 0.12,
  });

  if (materials && typeof materials.onModeChange === 'function') {
    const syncClay = (mode) => {
      if (mode === 'clay') {
        mat.map = null;
        mat.color.setHex(0xb8b2a6);
        mat.emissiveIntensity = 0;
      } else {
        mat.map = tex;
        mat.color.setHex(0xffffff);
      }
      mat.needsUpdate = true;
    };
    syncClay(materials.mode);
    materials.onModeChange(syncClay);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Wenmiao_Plaques';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.walkable = false;
  mesh.userData.obstacle = false;
  mesh.userData.noMerge = true;
  return { mesh, mat };
}

// ---------------------------------------------------------------------------
// 2. 古铜三足香炉（大成殿月台居中主香炉 + 两侧礼器炉）
// ---------------------------------------------------------------------------
export function emitBronzeIncenseBurner(cols, axis, base, u, yOff, v, scale = 1.0) {
  const { stone, stoneWarm, bronze } = cols;
  const s = scale;
  const y0 = base + yOff;
  // 八角须弥石座
  axis.box(stone, u, y0 + 0.14 * s, v, 1.95 * s, 0.28 * s, 1.95 * s);
  axis.cyl(stoneWarm, u, y0 + 0.28 * s, v, 0.88 * s, 0.72 * s, 0.24 * s, 8);
  axis.box(stone, u, y0 + 0.60 * s, v, 1.66 * s, 0.16 * s, 1.66 * s);

  const by = y0 + 0.68 * s;
  // 三足铜腿
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    axis.cyl(bronze, u + Math.cos(a) * 0.44 * s, by, v + Math.sin(a) * 0.44 * s, 0.11 * s, 0.08 * s, 0.56 * s, 7);
  }
  // 鼓腹大炉身 + 束颈 + 卷沿
  axis.cyl(bronze, u, by + 0.44 * s, v, 0.62 * s, 0.74 * s, 0.42 * s, 12);
  axis.cyl(bronze, u, by + 0.86 * s, v, 0.74 * s, 0.56 * s, 0.34 * s, 12);
  axis.cyl(bronze, u, by + 1.20 * s, v, 0.64 * s, 0.64 * s, 0.12 * s, 12);
  // 双龙耳
  for (const sgn of [-1, 1]) {
    axis.box(bronze, u + sgn * 0.76 * s, by + 1.02 * s, v, 0.18 * s, 0.56 * s, 0.14 * s);
    axis.box(bronze, u + sgn * 0.64 * s, by + 1.28 * s, v, 0.26 * s, 0.12 * s, 0.14 * s);
    axis.box(bronze, u + sgn * 0.64 * s, by + 0.78 * s, v, 0.26 * s, 0.12 * s, 0.14 * s);
  }
  // 镂空穹顶铜盖 + 宝珠纽
  axis.cyl(bronze, u, by + 1.32 * s, v, 0.58 * s, 0.32 * s, 0.38 * s, 10);
  axis.cyl(bronze, u, by + 1.70 * s, v, 0.24 * s, 0.06 * s, 0.30 * s, 8);
}

// ---------------------------------------------------------------------------
// 3. 传统六角石灯笼（带夜间暖金自发光灯芯）
// ---------------------------------------------------------------------------
export function emitStoneLantern(cols, axis, base, u, yOff, v, scale = 1.0) {
  const { stone, stoneWarm, glow } = cols;
  const s = scale;
  const y = base + yOff;
  axis.cyl(stone, u, y, v, 0.44 * s, 0.34 * s, 0.24 * s, 6);
  axis.cyl(stoneWarm, u, y + 0.24 * s, v, 0.22 * s, 0.16 * s, 0.22 * s, 6);
  axis.cyl(stone, u, y + 0.46 * s, v, 0.14 * s, 0.12 * s, 1.18 * s, 6);
  axis.cyl(stone, u, y + 1.64 * s, v, 0.18 * s, 0.36 * s, 0.18 * s, 6);
  // 暖光灯芯 + 四角细柱
  axis.cyl(glow, u, y + 1.82 * s, v, 0.20 * s, 0.20 * s, 0.42 * s, 6);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    axis.box(stone, u + Math.cos(a) * 0.24 * s, y + 2.03 * s, v + Math.sin(a) * 0.24 * s, 0.06 * s, 0.44 * s, 0.06 * s);
  }
  // 六角翘檐石伞顶 + 宝珠
  axis.cyl(stone, u, y + 2.24 * s, v, 0.56 * s, 0.14 * s, 0.34 * s, 6);
  axis.cyl(stoneWarm, u, y + 2.58 * s, v, 0.13 * s, 0.03 * s, 0.20 * s, 6);
}

// ---------------------------------------------------------------------------
// 4. 半月形泮池 + 三座弧形白玉拱桥「状元桥」（完全可行走 + 栏杆防掉落）
// ---------------------------------------------------------------------------
export function emitPanchiAndBridges(cols, axis, base) {
  const { floor, paving, stone, stoneWarm, water } = cols;
  const up = [0, 1, 0];
  const backV = 113.5;
  const radius = 13.5;
  const segs = 28;

  // 1) 半月形池底（深色花岗岩）与清澈碧水（带涟漪环）
  const rimPts = [];
  for (let i = 0; i <= segs; i++) {
    const ang = Math.PI - (i / segs) * Math.PI; // -radius -> +radius, bulging toward +v
    rimPts.push([Math.cos(ang) * radius, backV + Math.sin(ang) * radius]);
  }
  const centerWater = axis.pt(0, base + 0.14, backV + 0.2);
  const centerFloor = axis.pt(0, base - 0.18, backV + 0.2);
  for (let i = 0; i < segs; i++) {
    const [u0, v0] = rimPts[i];
    const [u1, v1] = rimPts[i + 1];
    water.pushTri(centerWater, axis.pt(u1, base + 0.14, v1), axis.pt(u0, base + 0.14, v0), up);
    paving.pushTri(centerFloor, axis.pt(u1, base - 0.18, v1), axis.pt(u0, base - 0.18, v0), up);
  }
  // 池面柔和半圆形水波纹理
  for (const rr of [4.8, 8.6, 11.4]) {
    for (let i = 0; i < 18; i++) {
      const a0 = Math.PI - (i / 18) * Math.PI;
      const a1 = Math.PI - ((i + 1) / 18) * Math.PI;
      const p0i = axis.pt(Math.cos(a0) * (rr - 0.08), base + 0.165, backV + Math.sin(a0) * (rr - 0.08));
      const p1i = axis.pt(Math.cos(a1) * (rr - 0.08), base + 0.165, backV + Math.sin(a1) * (rr - 0.08));
      const p1o = axis.pt(Math.cos(a1) * (rr + 0.08), base + 0.165, backV + Math.sin(a1) * (rr + 0.08));
      const p0o = axis.pt(Math.cos(a0) * (rr + 0.08), base + 0.165, backV + Math.sin(a0) * (rr + 0.08));
      water.pushQuad(p0i, p1i, p1o, p0o, up);
    }
  }

  // 2) 泮池池岸石沿 + 莲花望柱白玉围栏（在三座状元桥入口处精准留空）
  const bridgeSpecs = [
    { u: -5.8, halfW: 1.25, rise: 0.90 },
    { u: 0.0, halfW: 1.65, rise: 1.12 },
    { u: 5.8, halfW: 1.25, rise: 0.90 },
  ];
  const isNearBridge = (uVal) => bridgeSpecs.some(b => Math.abs(uVal - b.u) < b.halfW + 0.32);

  // 北直岸池沿 + 分段莲花护栏
  const northSpans = [
    [-radius - 0.3, -7.25],
    [-4.35, -1.85],
    [1.85, 4.35],
    [7.25, radius + 0.3],
  ];
  for (const [u0, u1] of northSpans) {
    axis.box(stone, (u0 + u1) * 0.5, base + 0.22, backV - 0.26, u1 - u0, 0.52, 0.56);
    pushLotusBalustrade(stone, [axis.xz(u0 + 0.12, backV - 0.26), axis.xz(u1 - 0.12, backV - 0.26)], base + 0.46, {
      height: 0.84, postSpacing: 3.1, postWidth: 0.20, finialCollector: stoneWarm,
    });
  }

  // 南半月弧岸石沿 + 分段莲花护栏
  let arcRun = [];
  const flushArc = () => {
    if (arcRun.length >= 2) {
      pushLotusBalustrade(stone, arcRun, base + 0.46, {
        height: 0.84, postSpacing: 3.2, postWidth: 0.20, finialCollector: stoneWarm,
      });
    }
    arcRun = [];
  };
  for (let i = 0; i < segs; i++) {
    const [u0, v0] = rimPts[i];
    const [u1, v1] = rimPts[i + 1];
    const mu = (u0 + u1) * 0.5;
    const mv = (v0 + v1) * 0.5;
    // 池岸挡水石沿（全环封闭防漏缝）
    const p0 = axis.pt(u0, base + 0.20, v0);
    const p1 = axis.pt(u1, base + 0.20, v1);
    const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
    const eYaw = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]);
    const mPt = axis.pt(mu, base + 0.20, mv);
    stone.pushBox(mPt[0], mPt[1], mPt[2], len + 0.18, 0.50, 0.56, eYaw);

    if (isNearBridge(mu)) {
      flushArc();
    } else {
      const a0 = Math.PI - (i / segs) * Math.PI;
      const a1 = Math.PI - ((i + 1) / segs) * Math.PI;
      if (arcRun.length === 0) arcRun.push(axis.xz(Math.cos(a0) * (radius + 0.12), backV + Math.sin(a0) * (radius + 0.12)));
      arcRun.push(axis.xz(Math.cos(a1) * (radius + 0.12), backV + Math.sin(a1) * (radius + 0.12)));
    }
  }
  flushArc();

  // 3) 三座弧形白玉状元桥（拱券桥腹 + 平顺可行走拱背石阶面 + 曲线汉白玉莲花栏杆）
  const archSegs = 12;
  for (const b of bridgeSpecs) {
    const vStart = backV - 0.55;
    const vArcMax = backV + Math.sqrt(Math.max(16, radius * radius - b.u * b.u)) + 0.55;
    const spanV = vArcMax - vStart;
    const archY = (t) => base + 0.14 + b.rise * Math.sin(Math.PI * t);
    const soffitY = (t) => base - 0.08 + (b.rise - 0.18) * Math.sin(Math.PI * t);

    for (let k = 0; k < archSegs; k++) {
      const t0 = k / archSegs;
      const t1 = (k + 1) / archSegs;
      const tm = (t0 + t1) * 0.5;
      const v0 = vStart + spanV * t0;
      const v1 = vStart + spanV * t1;
      const y0 = archY(t0);
      const y1 = archY(t1);
      const s0 = soffitY(t0);
      const s1 = soffitY(t1);

      // 桥面可行走顶板（walkable=true）
      const tl0 = axis.pt(b.u - b.halfW, y0, v0);
      const tr0 = axis.pt(b.u + b.halfW, y0, v0);
      const tr1 = axis.pt(b.u + b.halfW, y1, v1);
      const tl1 = axis.pt(b.u - b.halfW, y1, v1);
      const sl = Math.hypot(v1 - v0, y1 - y0) || 1;
      const ny = (v1 - v0) / sl;
      const nz = -(y1 - y0) / sl;
      floor.pushQuad(tl0, tr0, tr1, tl1, axis.dir(0, ny, nz));

      // 桥腹拱券底面 + 东西两侧立面拱圈（obstacle=true，美观实心拱券）
      const bl0 = axis.pt(b.u - b.halfW, s0, v0);
      const br0 = axis.pt(b.u + b.halfW, s0, v0);
      const br1 = axis.pt(b.u + b.halfW, s1, v1);
      const bl1 = axis.pt(b.u - b.halfW, s1, v1);
      stone.pushQuad(br0, bl0, bl1, br1, axis.dir(0, -ny, -nz));
      stone.pushQuad(bl0, tl0, tl1, bl1, axis.dir(-1, 0, 0));
      stone.pushQuad(tr0, br0, br1, tr1, axis.dir(1, 0, 0));

      // 拱圈侧面装饰石眉线
      const rimY = (y0 + y1 + s0 + s1) * 0.25;
      for (const sgn of [-1, 1]) {
        axis.box(stoneWarm, b.u + sgn * (b.halfW + 0.04), rimY, (v0 + v1) * 0.5, 0.09, 0.14, spanV / archSegs + 0.05);
      }

      // 拱桥双侧曲线汉白玉栏板 + 扶手
      for (const sgn of [-1, 1]) {
        const ru = b.u + sgn * (b.halfW - 0.10);
        const railH = 0.78;
        // 雕花栏板段
        const pB0 = axis.pt(ru, y0 + 0.06, v0);
        const pB1 = axis.pt(ru, y1 + 0.06, v1);
        const pT1 = axis.pt(ru, y1 + railH - 0.12, v1);
        const pT0 = axis.pt(ru, y0 + railH - 0.12, v0);
        stone.pushQuad(pB0, pB1, pT1, pT0, axis.dir(sgn, 0, 0));
        stone.pushQuad(pB1, pB0, pT0, pT1, axis.dir(-sgn, 0, 0));
        // 顶部宽厚寻杖扶手
        stone.pushTube(
          axis.pt(ru, y0 + railH, v0),
          axis.pt(ru, y1 + railH, v1),
          0.11,
          6
        );
        // 望柱与莲花柱头（每隔 3 段一根，含桥头桥尾与桥心）
        if (k % 3 === 0 || k === archSegs - 1) {
          const pu = ru;
          const pv = k === archSegs - 1 ? v1 : v0;
          const py = k === archSegs - 1 ? y1 : y0;
          axis.box(stone, pu, py + 0.48, pv, 0.22, 0.96, 0.22);
          axis.cyl(stoneWarm, pu, py + 0.96, pv, 0.11, 0.04, 0.22, 8);
        }
      }
      void tm;
    }
    // 桥头桥尾踏步平顺接驳广场地坪
    axis.box(floor, b.u, base + 0.07, vStart - 0.35, b.halfW * 2, 0.14, 0.8);
    axis.box(floor, b.u, base + 0.07, vArcMax + 0.35, b.halfW * 2, 0.14, 0.8);
  }
}

// ---------------------------------------------------------------------------
// 5. 四柱三间冲天石牌坊「棂星门」（含抱鼓石 / 冲天云板 / 镂雕花板 / 牌坊小檐）
// ---------------------------------------------------------------------------
export function emitLingxingPaifang(cols, axis, base, vCenter = 134) {
  const { stone, stoneWarm, greyRoof, ridge } = cols;
  const pillars = [
    { u: -8.4, h: 7.4 },
    { u: -2.9, h: 9.2 },
    { u: 2.9, h: 9.2 },
    { u: 8.4, h: 7.4 },
  ];

  // 四根冲天雕石柱 + 前后抱鼓石 + 柱顶云板与望天吼瑞兽
  for (const p of pillars) {
    // 须弥石柱座
    axis.box(stone, p.u, base + 0.32, vCenter, 1.38, 0.64, 1.56);
    axis.box(stoneWarm, p.u, base + 0.72, vCenter, 1.12, 0.18, 1.28);
    // 主方柱身（略带收分）
    axis.box(stone, p.u, base + 0.8 + (p.h - 0.8) * 0.5, vCenter, 0.64, p.h - 0.8, 0.68);
    // 前后抱鼓石（经典牌坊夹柱石鼓）
    for (const sgn of [-1, 1]) {
      axis.box(stone, p.u, base + 0.56, vCenter + sgn * 0.82, 0.42, 1.12, 0.96);
      axis.cyl(stoneWarm, p.u, base + 1.08, vCenter + sgn * 0.92, 0.42, 0.42, 0.36, 10);
      axis.box(stone, p.u, base + 1.48, vCenter + sgn * 0.56, 0.36, 0.46, 0.50);
    }
    // 冲天云板（祥云出挑饰板）+ 顶部瑞兽座与宝珠
    axis.box(stoneWarm, p.u, base + p.h - 0.55, vCenter, 1.42, 0.34, 0.22);
    axis.box(stone, p.u, base + p.h + 0.12, vCenter, 0.84, 0.24, 0.86);
    axis.cyl(stoneWarm, p.u, base + p.h + 0.24, vCenter, 0.28, 0.12, 0.68, 8);
  }

  // 明间（中跨）与两次间多层雕刻石额枋、雀替、花板及牌坊石檐
  const bays = [
    { u0: -8.4, u1: -2.9, beamY: 5.15, topY: 6.45, roofY: 6.75, center: false },
    { u0: -2.9, u1: 2.9, beamY: 5.95, topY: 7.75, roofY: 8.12, center: true },
    { u0: 2.9, u1: 8.4, beamY: 5.15, topY: 6.45, roofY: 6.75, center: false },
  ];
  for (const b of bays) {
    const mu = (b.u0 + b.u1) * 0.5;
    const span = b.u1 - b.u0;
    // 下额枋 + 雕花镂空绦环板 + 上额枋
    axis.box(stone, mu, base + b.beamY, vCenter, span, 0.48, 0.62);
    axis.box(stoneWarm, mu, base + (b.beamY + b.topY) * 0.5, vCenter, span - 0.72, b.topY - b.beamY - 0.48, 0.30);
    axis.box(stone, mu, base + b.topY, vCenter, span + 0.26, 0.42, 0.72);
    // 两侧雀替（斜撑托块）
    for (const sgn of [-1, 1]) {
      const qu = sgn < 0 ? b.u0 + 0.62 : b.u1 - 0.62;
      axis.box(stoneWarm, qu, base + b.beamY - 0.36, vCenter, 0.74, 0.42, 0.34);
    }
    // 牌坊小石斗拱 + 翘角青灰小瓦顶
    const nBrk = b.center ? 5 : 4;
    for (let k = 0; k < nBrk; k++) {
      const bu = b.u0 + 0.8 + (k / (nBrk - 1)) * (span - 1.6);
      axis.box(stoneWarm, bu, base + b.topY + 0.28, vCenter, 0.24, 0.22, 0.96);
    }
    const [rx, rz] = axis.xz(mu, vCenter);
    pushSolidUpturnedRoof(greyRoof, rx, rz, span + 1.15, 2.25, base + b.roofY, span * 0.68, 0.28, b.center ? 1.18 : 0.92, axis.yaw, {
      sides: 4, cornerLift: 0.34, cornerFlare: 0.20, thickness: 0.16,
      curveSteps: 3, edgeSubdiv: 3, ridgeCollector: ridge, ridgeSize: 0.12,
    });
    if (b.center) {
      // 明间石牌匾承托背板（前后贴「棂星门」高清图集）
      axis.box(stone, mu, base + 6.95, vCenter, 3.82, 1.42, 0.46);
    }
  }
}

// ---------------------------------------------------------------------------
// 6. 临江七层八角飞檐文昌塔（锚点 586.0, 450.5 — 100% 实心八角重檐宝塔）
// ---------------------------------------------------------------------------
export function emitOctagonalWenchangPagoda(cols, f, groundY, yaw) {
  const { floor, stone, stoneWarm, plaster, posts, wood, greyRoof, ridge, gold, glow } = cols;
  const sides = 8;
  const startAng = Math.PI / sides;
  const cx = f.cx;
  const cz = f.cz;

  // 1) 八角实心石砌台基（深埋 -3.5m 严密咬合江岸缓坡）+ 环台汉白玉莲花栏杆
  const terraceY = groundY + 1.35;
  const terraceR = 7.4;
  stone.pushExtrudedPolygon(makePolyRing(cx, cz, terraceR, sides, startAng), groundY - 3.5, terraceY - 0.16);
  floor.pushExtrudedPolygon(makePolyRing(cx, cz, terraceR + 0.22, sides, startAng), terraceY - 0.16, terraceY);
  pushLotusBalustrade(stone, makePolyRing(cx, cz, terraceR - 0.24, sides, startAng), terraceY, {
    height: 0.88, postSpacing: 3.2, postWidth: 0.20, closed: true, finialCollector: stoneWarm,
  });

  // 八角须弥石座
  const pedTop = terraceY + 1.05;
  const baseRadius = 4.65;
  stoneWarm.pushExtrudedPolygon(makePolyRing(cx, cz, baseRadius * 1.24, sides, startAng), terraceY, terraceY + 0.34);
  stone.pushExtrudedPolygon(makePolyRing(cx, cz, baseRadius * 1.12, sides, startAng), terraceY + 0.34, terraceY + 0.78);
  stoneWarm.pushExtrudedPolygon(makePolyRing(cx, cz, baseRadius * 1.20, sides, startAng), terraceY + 0.78, pedTop);

  // 2) 七层逐级收分八角塔身 + 拱形深木窗 + 回廊红栏 + 八角实心翘角飞檐 + 檐角夜灯
  const storyCount = 7;
  const weights = [1.24, 1.12, 1.04, 0.98, 0.92, 0.86, 0.80];
  const wSum = weights.reduce((a, b) => a + b, 0);
  const storiesTotalH = 23.4;
  let curY = pedTop;

  for (let k = 0; k < storyCount; k++) {
    const storyH = (storiesTotalH * weights[k]) / wSum;
    const t = k / (storyCount - 1);
    const tNext = Math.min(1, (k + 1) / (storyCount - 1));
    const r = baseRadius * (1.0 - 0.44 * Math.pow(t, 0.92));
    const rNext = baseRadius * (1.0 - 0.44 * Math.pow(tNext, 0.92));
    const isTop = k === storyCount - 1;
    const eaveY = curY + storyH * 0.72;
    const roofH = isTop ? 2.85 : storyH * 0.38;

    // 八角白墙塔芯
    const shaftTopY = isTop ? eaveY + 0.32 : curY + storyH + 0.28;
    plaster.pushExtrudedPolygon(makePolyRing(cx, cz, r, sides, startAng), curY, shaftTopY);

    // 八角朱红转角倚柱
    const cornerR = Math.max(0.12, r * 0.068);
    for (let s = 0; s < sides; s++) {
      const ang = startAng - (s / sides) * Math.PI * 2;
      posts.pushCylinder(cx + Math.cos(ang) * r, curY, cz + Math.sin(ang) * r, cornerR, cornerR * 0.94, eaveY - curY + 0.10, 6);
    }

    // 塔面深木拱窗（各层交错开窗，庄严通透）
    const apothem = r * Math.cos(Math.PI / sides);
    const edgeLen = 2 * r * Math.sin(Math.PI / sides);
    const winW = Math.max(0.48, edgeLen * 0.36);
    const winH = Math.max(0.88, (eaveY - curY) * 0.56);
    const winBotY = curY + (eaveY - curY) * 0.16;
    for (let s = 0; s < sides; s++) {
      if (k > 0 && (s + k) % 2 === 1) continue;
      const aMid = startAng - ((s + 0.5) / sides) * Math.PI * 2;
      const nx = Math.cos(aMid), nz = Math.sin(aMid);
      const faceYaw = Math.atan2(-nz, nx);
      const fx = cx + nx * (apothem + 0.04);
      const fz = cz + nz * (apothem + 0.04);
      wood.pushBox(fx, winBotY + winH * 0.5, fz, 0.14, winH + 0.14, winW + 0.16, faceYaw);
      posts.pushBox(fx + nx * 0.05, winBotY + winH * 0.48, fz + nz * 0.05, 0.07, winH - 0.12, 0.07, faceYaw);
      posts.pushBox(fx + nx * 0.05, winBotY + winH * 0.54, fz + nz * 0.05, 0.07, 0.07, winW - 0.10, faceYaw);
    }

    // 二至七层平座回廊朱红栏杆
    if (k > 0) {
      const balR = r + 0.40;
      wood.pushExtrudedPolygon(makePolyRing(cx, cz, balR, sides, startAng), curY - 0.06, curY + 0.10);
      const balPts = makePolyRing(cx, cz, balR - 0.07, sides, startAng);
      for (let s = 0; s < sides; s++) {
        const a = balPts[s], b = balPts[(s + 1) % sides];
        const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const eYaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        posts.pushBox(mx, curY + 0.58, mz, len, 0.08, 0.09, eYaw);
        posts.pushBox(mx, curY + 0.34, mz, len - 0.10, 0.28, 0.05, eYaw);
      }
    }

    // 檐下朱红斗拱托带 + 100% 实心八角青灰翘角飞檐
    posts.pushExtrudedPolygon(makePolyRing(cx, cz, r + 0.26, sides, startAng), eaveY - 0.22, eaveY + 0.04);
    const roofSpan = r * 2 * (isTop ? 1.56 : 1.48);
    const topSpan = isTop ? 0.0 : rNext * 2 * 1.04;
    pushSolidUpturnedRoof(greyRoof, cx, cz, roofSpan, roofSpan, eaveY, topSpan, topSpan, roofH, yaw, {
      sides, cornerLift: isTop ? 0.58 : 0.46 - t * 0.12, cornerFlare: 0.28,
      thickness: 0.20, curveSteps: 3, edgeSubdiv: 3,
      ridgeCollector: ridge, ridgeSize: Math.max(0.10, 0.14 - t * 0.04),
    });

    // 隔层檐角悬灯（夜间点亮八角塔剪影）
    if (k % 2 === 0 || isTop) {
      const lampR = roofSpan * 0.50;
      for (let s = 0; s < sides; s += 2) {
        const ang = startAng - (s / sides) * Math.PI * 2 + yaw;
        glow.pushCylinder(cx + Math.cos(ang) * lampR, eaveY - 0.22, cz + Math.sin(ang) * lampR, 0.12, 0.10, 0.28, 6);
      }
    }

    curY = isTop ? eaveY + roofH + 0.18 : curY + storyH;
  }

  // 3) 鎏金宝刹（覆盆 + 五层相轮 + 鎏金葫芦宝珠 + 刹尖）
  const spireH = 3.85;
  wood.pushCylinder(cx, curY - 0.06, cz, 0.52, 0.34, spireH * 0.14, 8);
  gold.pushCylinder(cx, curY + spireH * 0.13, cz, 0.36, 0.26, spireH * 0.12, 10);
  for (let d = 0; d < 5; d++) {
    const dr = 0.34 - d * 0.04;
    wood.pushCylinder(cx, curY + spireH * (0.27 + d * 0.072), cz, dr, dr * 0.92, spireH * 0.036, 10);
  }
  wood.pushCylinder(cx, curY + spireH * 0.24, cz, 0.10, 0.065, spireH * 0.44, 8);
  gold.pushCylinder(cx, curY + spireH * 0.65, cz, 0.18, 0.25, spireH * 0.09, 10);
  gold.pushCylinder(cx, curY + spireH * 0.74, cz, 0.24, 0.02, spireH * 0.26, 10);
}

// ---------------------------------------------------------------------------
// 7. 平滑柔和多团层庭院古树（单 Mesh 合并 + 顶暖底阴顶点色 + skipAnimeOutline）
// ---------------------------------------------------------------------------
export function buildWenmiaoOrganicCanopies(treeCoords, ctx, axis, trunkCol, materials) {
  let seed = 88421;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  const palettes = [
    new THREE.Color(0x3f7c4a),
    new THREE.Color(0x4e8b4e),
    new THREE.Color(0x5c9652),
    new THREE.Color(0x377248),
  ];

  const crownGeos = [];
  for (const spec of treeCoords) {
    const [u, v, sc = 1.0] = spec;
    const [x, z] = axis.xz(u, v);
    const g = ctx.sampleHeight(x, z);

    // 树干 + 分叉主枝合并进 Wenmiao_DarkWood（零额外 DrawCall）
    const trunkH = (3.4 + rnd() * 0.8) * sc;
    trunkCol.pushCylinder(x, g - 0.15, z, 0.28 * sc, 0.18 * sc, trunkH + 0.15, 7);
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2 + rnd() * 0.6;
      const p0 = [x, g + trunkH * 0.72, z];
      const p1 = [x + Math.cos(a) * 1.15 * sc, g + trunkH + 0.95 * sc, z + Math.sin(a) * 1.15 * sc];
      trunkCol.pushTube(p0, p1, 0.10 * sc, 6);
    }

    // 7 团平滑柔和椭球树冠（IcosahedronGeometry(1, 1) + 椭球法线 + 顶亮底深顶点色）
    const baseCol = palettes[Math.floor(rnd() * palettes.length)];
    const lobes = [
      [0, trunkH + 1.55 * sc, 0, 2.65 * sc, 1.95 * sc, 2.55 * sc],
      [0.15 * sc, trunkH + 2.55 * sc, -0.1 * sc, 1.75 * sc, 1.35 * sc, 1.70 * sc],
    ];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd() * 0.45;
      const rad = (1.55 + rnd() * 0.55) * sc;
      lobes.push([
        Math.cos(a) * rad,
        trunkH + (0.95 + rnd() * 0.85) * sc,
        Math.sin(a) * rad,
        (1.45 + rnd() * 0.50) * sc,
        (1.22 + rnd() * 0.42) * sc,
        (1.45 + rnd() * 0.50) * sc,
      ]);
    }

    const minY = g + trunkH * 0.65;
    const spanY = Math.max(1.5, 4.2 * sc);
    for (const [ox, oy, oz, rx, ry, rz] of lobes) {
      const geo = new THREE.IcosahedronGeometry(1, 1);
      geo.rotateY(rnd() * Math.PI * 2);
      geo.scale(rx, ry, rz);
      const pos = geo.attributes.position;
      const nrm = geo.attributes.normal;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
        let nx = lx / (rx * rx), ny = ly / (ry * ry), nz = lz / (rz * rz);
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        nrm.setXYZ(i, nx, ny, nz);
        const wy = g + oy + ly;
        const hFrac = Math.max(0, Math.min(1, (wy - minY) / spanY));
        const sun = Math.max(0, Math.min(1, 0.48 + ny * 0.36 + hFrac * 0.28));
        const shadeR = 0.66 + sun * 0.48;
        const shadeG = 0.72 + sun * 0.42;
        const shadeB = 0.72 + sun * 0.34;
        colors[i * 3] = Math.min(1, baseCol.r * shadeR);
        colors[i * 3 + 1] = Math.min(1, baseCol.g * shadeG);
        colors[i * 3 + 2] = Math.min(1, baseCol.b * shadeB);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.translate(x + ox, g + oy, z + oz);
      crownGeos.push(geo);
    }
  }

  const merged = mergeGeometries(crownGeos, false);
  crownGeos.forEach(g => g.dispose());

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    flatShading: false,
  });

  if (materials && typeof materials.onModeChange === 'function') {
    const syncClay = (mode) => {
      if (mode === 'clay') {
        mat.vertexColors = false;
        mat.color.setHex(0xbcb6aa);
      } else {
        mat.vertexColors = true;
        mat.color.setHex(0xffffff);
      }
      mat.needsUpdate = true;
    };
    syncClay(materials.mode);
    materials.onModeChange(syncClay);
  }

  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'Wenmiao_TreeCrowns';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.walkable = false;
  mesh.userData.obstacle = false;
  mesh.userData.noMerge = true;
  return mesh;
}
