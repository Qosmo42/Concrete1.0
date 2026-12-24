import * as THREE from 'three';
import { buildYintaiMall, buildYintaiTower, isYintaiMall, isYintaiTower } from './YintaiTower.js';
import { buildRiverWalls, buildRiverPavilion } from './RiversideHomes.js';
import { balconyHome } from '../urban/OldTownPlan.js';
import {
  SIGN_ATLAS,
  VERTICAL_SIGN_ATLAS,
  ROOFTOP_SIGN_ATLAS,
  signCellUV,
  verticalSignCellUV,
  rooftopSignCellUV,
} from './ShopSignAtlas.js';
import {
  BUILDING_ARCHETYPES,
  ROOF_STYLES,
  SIGN_COLOR_PALETTE,
  pickBuildingVisualProfile,
} from './LiuzhouDistrictPalettes.js';

/**
 * 方案 B：全城 6 大精雕真 3D 建筑类型 × 5 大屋顶样式 × 8 套柳州真实色系 × 沿街贴墙烟火气（零新增 Draw Calls）
 * - 全部几何输出采用并行顶点色桶 `{ pos: [], col: [] }`，与 `ClayToonMaterialLibrary` 的 5 套 `*VC` 材质协同：
 *   * `toon` 模式下按 `palette` 精准呈现三段式基座/塔身/挑檐/玻璃/屋顶花园/多彩沿街店招；
 *   * `clay` 纯白模模式下着色器按 `uPbrMix = 0` 自动忽略顶点色，100% 保持博物馆级纯白素模！
 * - 6 大真 3D 建筑类型：
 *   1. `modern_office`     : 现代写字楼 / 超高层幕墙塔楼（2~3F 深石材退台裙房 + 玻璃幕墙与密排立挺 + 格栅冠冕/飞翼顶）
 *   2. `commercial_mall`   : 城市大型商业综合体（双层通高玻璃商铺柱廊 + 横向百叶飘板 + 多彩商铺招牌带 + 3D 屋顶采光天窗中庭）
 *   3. `riverview_modern`  : 现代滨江极简白银高楼（整圈 +0.55m 水平飘带 + 全景转角大窗 + 悬挑飞翼顶或屋顶空中花园）
 *   4. `highrise_res`      : 柳州经典三段式高层住宅（1~2F 深色商业基座 + 3 种阳台韵律：满排/错层棋盘/宽大双联凹廊 + 多样塔冠）
 *   5. `qilou_arcade`      : 柳州老城现代骑楼商住楼（-1.4m 深退骑楼柱廊 + 沿街彩色招牌/雨棚/二层竖向霓虹灯箱 + 窗眉 + 阶梯女儿墙，零红坡顶）
 *   6. `courtyard_midrise` : 街区 4~7 层院落多层住宅（紧凑多层比例 + 韵律阳台窗框 + 外挂空调机 + 屋顶太阳能热水器/水箱）
 * - 所有输出三角面均严格保证右手系 CCW 外法线，零 NaN，零倒置面，零悬空基础，零侵占车行道。
 */

export { BUILDING_ARCHETYPES, ROOF_STYLES };

const _tmpColor = new THREE.Color();

/**
 * 零 GC 顶点色写入辅助：调用 `fn(posArr)` 写入纯位置三角面，随后一次性将等量线性 RGB 填入 `colArr`。
 * 兼容旧版纯数组桶（仅推进位置不写色）。
 */
// 招牌平面设计贴片：紧贴招牌板正面外 1.2cm，朝外（n 为外法线），uv 取 2048px 水平店招图集
function pushSignText(info, cx, cy, cz, nx, nz, w, h, cell) {
  const b = info.buckets && info.buckets.signText;
  if (!b || !b.pos || !b.uv) return;
  const [u0, v0, u1, v1] = signCellUV(cell);
  const rx = nz;
  const rz = -nx;
  const hw = w * 0.5;
  const ax = cx - rx * hw;
  const az = cz - rz * hw;
  const bx = cx + rx * hw;
  const bz = cz + rz * hw;
  const y1 = cy + h;
  if (b.pos.push18) {
    b.pos.push18(ax, cy, az, bx, cy, bz, bx, y1, bz, ax, cy, az, bx, y1, bz, ax, y1, az);
    b.uv.push12(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  } else {
    b.pos.push(ax, cy, az, bx, cy, bz, bx, y1, bz, ax, cy, az, bx, y1, bz, ax, y1, az);
    b.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
}

// 3D 挑出双面竖向霓虹灯箱贴片（uv 取 1024px 竖向霓虹图集）
function pushVerticalSignFace(info, cx, cy, cz, faceNx, faceNz, w, h, cell) {
  const b = info.buckets && info.buckets.verticalSign;
  if (!b || !b.pos || !b.uv) return;
  const [u0, v0, u1, v1] = verticalSignCellUV(cell);
  const rx = faceNz;
  const rz = -faceNx;
  const hw = w * 0.5;
  const ax = cx - rx * hw;
  const az = cz - rz * hw;
  const bx = cx + rx * hw;
  const bz = cz + rz * hw;
  const y1 = cy + h;
  if (b.pos.push18) {
    b.pos.push18(ax, cy, az, bx, cy, bz, bx, y1, bz, ax, cy, az, bx, y1, bz, ax, y1, az);
    b.uv.push12(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  } else {
    b.pos.push(ax, cy, az, bx, cy, bz, bx, y1, bz, ax, cy, az, bx, y1, bz, ax, y1, az);
    b.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
}

// 屋顶巨幅中式钢架看板正面贴片（uv 取 1024px 屋顶巨幅看板图集）
function pushRooftopSignFace(info, cx, cy, cz, nx, nz, w, h, cell) {
  const b = info.buckets && info.buckets.rooftopSign;
  if (!b || !b.pos || !b.uv) return;
  const [u0, v0, u1, v1] = rooftopSignCellUV(cell);
  const rx = nz;
  const rz = -nx;
  const hw = w * 0.5;
  const ax = cx - rx * hw;
  const az = cz - rz * hw;
  const bx = cx + rx * hw;
  const bz = cz + rz * hw;
  const y1 = cy + h;
  if (b.pos.push18) {
    b.pos.push18(ax, cy, az, bx, cy, bz, bx, y1, bz, ax, cy, az, bx, y1, bz, ax, y1, az);
    b.uv.push12(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  } else {
    b.pos.push(ax, cy, az, bx, cy, bz, bx, y1, bz, ax, cy, az, bx, y1, bz, ax, y1, az);
    b.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
}

// 同步 2F–30F 建筑玻璃桶的基准标高属性 aBase（供 WindowInteriorMaterial 精准对齐每层视差室内）
function syncGlassBase(buckets, baseY) {
  const g = buckets && buckets.glass;
  if (!g || !g.base || !g.pos) return;
  const target = (g.pos.length / 3) | 0;
  const missing = target - g.base.length;
  if (missing <= 0) return;
  if (g.base.fillRepeat) {
    g.base.fillRepeat(baseY, missing);
  } else {
    while (g.base.length < target) g.base.push(baseY);
  }
}

/**
 * 识别建筑主立面（临街长边）与山墙实墙（短侧/次要边）——彻底终结“四面玻璃盒子”！
 */
function classifyBuildingEdges(edges, obb, streetFlags, forceGables = true) {
  const n = edges.length;
  const aspect = obb.maxDim / Math.max(1.0, obb.minDim);
  const isGable = new Uint8Array(n);
  let primaryCount = 0;

  for (let i = 0; i < n; i++) {
    const e = edges[i];
    const alignLong = Math.abs(e.tx * obb.ux + e.tz * obb.uz);
    const isStreet = Boolean(streetFlags && streetFlags[i]);
    if (isStreet) {
      isGable[i] = 0;
      primaryCount++;
    } else if (aspect >= 1.24) {
      // 长条板楼/骑楼：平行长轴的宽边为主立面，垂直长轴的短边为实墙山墙
      if (alignLong < 0.58 || e.len < obb.maxDim * 0.44) {
        isGable[i] = 1;
      } else {
        isGable[i] = 0;
        primaryCount++;
      }
    } else {
      // 近方形塔楼/点式楼：保留主轴两侧开窗，短边/背街侧适当设实墙山墙
      if (alignLong < 0.55) {
        isGable[i] = 1;
      } else {
        isGable[i] = 0;
        primaryCount++;
      }
    }
  }

  // 保底至少留 1 面主立面
  if (primaryCount === 0 && n > 0) {
    let longest = 0;
    for (let i = 1; i < n; i++) {
      if (edges[i].len > edges[longest].len) longest = i;
    }
    isGable[longest] = 0;
  }

  // 若强制保留山墙（多层/骑楼），确保至少有 1–2 面实墙山墙
  if (forceGables && n >= 4) {
    let gableCount = 0;
    for (let i = 0; i < n; i++) if (isGable[i]) gableCount++;
    if (gableCount === 0) {
      const sortedIdx = edges
        .map((e, i) => ({ i, len: e.len, st: streetFlags && streetFlags[i] ? 1 : 0 }))
        .sort((a, b) => a.st - b.st || a.len - b.len);
      for (let k = 0; k < Math.min(2, sortedIdx.length - 1); k++) {
        if (!sortedIdx[k].st) isGable[sortedIdx[k].i] = 1;
      }
    }
  }

  return isGable;
}

/**
 * 在单条外墙边上压出一个面向外法线 (nx, nz) 的实心墙面板段（从 s0 到 s1，高 y0..y1，向内偏移 inset）
 */
function pushEdgePanelQuad(buf, e, s0, s1, y0, y1, inset = 0.0) {
  if (s1 <= s0 + 0.02 || y1 <= y0 + 0.02) return;
  const offX = e.nx * inset;
  const offZ = e.nz * inset;
  const ax = e.x0 + e.tx * s0 - offX;
  const az = e.z0 + e.tz * s0 - offZ;
  const bx = e.x0 + e.tx * s1 - offX;
  const bz = e.z0 + e.tz * s1 - offZ;
  if (buf.push18) {
    buf.push18(
      ax, y0, az, bx, y0, bz, bx, y1, bz,
      ax, y0, az, bx, y1, bz, ax, y1, az
    );
  } else {
    buf.push(
      ax, y0, az, bx, y0, bz, bx, y1, bz,
      ax, y0, az, bx, y1, bz, ax, y1, az
    );
  }
}

// 不改变侧墙的轮廓和阳台朝向。宽大的高楼侧墙留出成组的采光带，栏板跨过各窗组，
// 这样增量随层数和开间数之和增长。狭窄的开间、老骑楼与普通多层继续保留实墙和落水管。
function emitSideBays(info, e, y0, y1, numFloors) {
  const { buckets, pal, mobileLite, isOuterRing } = info;
  const lite = mobileLite || isOuterRing;
  const count = Math.min(lite ? 7 : 11, Math.max(1, Math.round(e.len / 6.25)));
  const pier = e.len < 12 ? 0.54 : 1;
  const pitch = (e.len - 2 * pier) / count;
  const halfW = Math.min(pitch * 0.314, lite ? 3.64 : 2.53);
  const floorH = (y1 - y0) / numFloors;
  // 墙与玻璃在同一平面上拼接，避免远距离缝隙和叠面。
  paintBucket(buckets.primary, pal.primaryHex, (buf) => {
    let edge = 0;
    for (let i = 0; i < count; i++) {
      const center = pier + (i + 0.5) * pitch;
      pushEdgePanelQuad(buf, e, edge, center - halfW, y0, y1);
      edge = center + halfW;
    }
    pushEdgePanelQuad(buf, e, edge, e.len, y0, y1);
  });
  paintBucket(buckets.glass, pal.glassHex, (buf) => {
    for (let i = 0; i < count; i++) {
      const center = pier + (i + 0.5) * pitch;
      pushEdgePanelQuad(buf, e, center - halfW, center + halfW, y0, y1);
    }
  });
  // 外围点楼的小面由玻璃材质上的层间带收口，省去每层单独放置的线脚。
  if (lite && e.len < 28) return;
  paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
    const step = lite ? 2 : 1;
    for (let f = 0; f < numFloors; f += step) {
      const y = y0 + f * floorH;
      pushEdgePanelQuad(buf, e, 0.23, e.len - 0.23, Math.max(y0, y - 0.34), y + 0.64, -0.116);
    }
    pushEdgePanelQuad(buf, e, 0.23, e.len - 0.23, y1 - 0.51, y1, -0.116);
  });
}

/**
 * 实墙山墙 + 独立凹陷住宅窗洞（~65-70% 暖调实体砌墙 / ~30-35% 凹窗）+ 落水管 + 窗眉窗台 + 竖向楼梯间条窗
 */
function emitMasonryPunchedFacade(info, ring, edges, y0, y1, numFloors, opts = {}) {
  const { buckets, pal, obb, streetFlags, isOuterRing, hash, mobileLite } = info;
  const shaftH = y1 - y0;
  if (shaftH < 2.2) return;
  const actualFloorH = shaftH / Math.max(1, numFloors);
  const isGable = classifyBuildingEdges(edges, obb, streetFlags, opts.forceGables !== false);
  // 弧形和折线轮廓会把完整的采光面分成许多短边。大半圈都被当作
  // 实墙时，按各边可用的净宽恢复小窗组。保留转角、短墙和低层山墙。
  let solid = 0, perimeter = 0;
  if (numFloors >= 15) {
    for (let i = 0; i < edges.length; i++) {
      perimeter += edges[i].len;
      if (isGable[i] && edges[i].len < 28) solid += edges[i].len;
    }
  }
  const minGable = solid > perimeter * 0.51 ? 5.18 : numFloors >= 15 ? 18 : 28;
  const glassRecess = mobileLite ? 0.04 : 0.22;
  const coreRing = !mobileLite && obb.minDim >= 3.2 ? safeOffsetRing(ring, -0.34, obb.minDim) : null;

  // 凹窗背后深色结构内芯（封死窗侧缝隙，塑造清晰窗洞深阴影；mobileLite 由宽幅内嵌玻璃密封零漏缝）
  if (coreRing) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, coreRing, y0, y1, false);
    });
  }

  const floorStep = mobileLite
    ? (isOuterRing ? (numFloors > 6 ? 3 : 2) : (numFloors > 12 ? 3 : numFloors > 5 ? 2 : 1))
    : (isOuterRing && numFloors > 8 ? 2 : 1);
  const wantStairSlit = !mobileLite && Boolean(opts.stairSlit) && !isOuterRing && numFloors >= 3;
  const wantWindowTrim = !mobileLite && !isOuterRing && numFloors <= 18;

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.len < 0.35) continue;

    // 1. 山墙实墙（NO wrap-around office glass!）
    if (isGable[i] && e.len >= minGable && numFloors >= 8) {
      emitSideBays(info, e, y0, y1, numFloors);
      continue;
    }
    if (isGable[i] || e.len < 3.4) {
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        pushEdgePanelQuad(buf, e, 0, e.len, y0, y1, 0.0);
      });

      // 山墙层间微凸勒脚装饰带（打破单调大白墙）
      if (!mobileLite && !isOuterRing && numFloors >= 3) {
        paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
          const midY = y0 + Math.floor(numFloors * 0.5) * actualFloorH;
          pushOrientedBoxFlags(
            buf,
            e.midX + e.nx * 0.06,
            midY - 0.10,
            e.midZ + e.nz * 0.06,
            e.tx,
            e.tz,
            e.nx,
            e.nz,
            e.len * 0.49,
            0.06,
            0.20,
            true,
            true,
            false
          );
        });
      }

      // 真实中国居民楼外部竖向深色落水管（0.10m 细管紧贴山墙）
      if (!mobileLite && !isOuterRing && e.len >= 3.8) {
        const pipeSlots = e.len >= 8.5 ? [0.12, 0.88] : [hash > 0.5 ? 0.14 : 0.86];
        paintBucket(buckets.secondary, 0x38414e, (buf) => {
          for (let p = 0; p < pipeSlots.length; p++) {
            const ps = e.len * pipeSlots[p];
            const px = e.x0 + e.tx * ps + e.nx * 0.055;
            const pz = e.z0 + e.tz * ps + e.nz * 0.055;
            pushOrientedBoxFlags(buf, px, y0, pz, e.tx, e.tz, e.nx, e.nz, 0.05, 0.055, shaftH, false, false, false);
          }
        });
      }

      // 可选山墙中部狭长通风/楼梯间小竖窗
      if (!mobileLite && !isOuterRing && e.len >= 6.2 && numFloors >= 3 && ((i + Math.floor(hash * 17)) % 2 === 0)) {
        const slitW = 0.66;
        const sx = e.midX + e.nx * 0.025;
        const sz = e.midZ + e.nz * 0.025;
        paintBucket(buckets.glass, pal.glassHex, (buf) => {
          pushEdgePanelQuad(buf, e, e.len * 0.5 - slitW * 0.5, e.len * 0.5 + slitW * 0.5, y0 + 1.0, y1 - 0.9, -0.025);
        });
        paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
          pushOrientedBoxFlags(buf, sx + e.nx * 0.04, y1 - 0.92, sz + e.nz * 0.04, e.tx, e.tz, e.nx, e.nz, slitW * 0.5 + 0.10, 0.06, 0.12, true, true, false);
          pushOrientedBoxFlags(buf, sx + e.nx * 0.04, y0 + 0.90, sz + e.nz * 0.04, e.tx, e.tz, e.nx, e.nz, slitW * 0.5 + 0.10, 0.06, 0.12, true, true, false);
        });
      }
      continue;
    }

    // 2. 主立面：宽体实体砖石墙垛（1.4m–2.2m）交替凹陷独立窗洞（1.5m–2.2m）
    const endPier = clamp(e.len * 0.10, 0.72, 1.45);
    const usable = e.len - endPier * 2;
    if (usable < 1.8) {
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        pushEdgePanelQuad(buf, e, 0, e.len, y0, y1, 0.0);
      });
      continue;
    }

    const targetPitch = mobileLite
      ? (isOuterRing ? 8.5 : Math.max(opts.bayPitch || 3.65, 5.4))
      : (isOuterRing ? 4.6 : (opts.bayPitch || 3.65));
    const maxBays = mobileLite ? (isOuterRing ? 2 : 4) : (isOuterRing ? 5 : 9);
    const bayCount = Math.max(1, Math.min(maxBays, Math.round(usable / targetPitch)));
    const bayStep = usable / bayCount;
    const stairBayIdx = wantStairSlit && bayCount >= 3 ? Math.floor(bayCount * 0.5) : -1;

    // 收集每个窗洞区间 [w0, w1]
    const windows = [];
    for (let b = 0; b < bayCount; b++) {
      const center = endPier + (b + 0.5) * bayStep;
      const isStair = b === stairBayIdx;
      const winW = isStair
        ? clamp(bayStep * 0.28, 0.85, 1.15)
        : clamp(bayStep * 0.44, 1.35, 2.15);
      const w0 = Math.max(0.45, center - winW * 0.5);
      const w1 = Math.min(e.len - 0.45, center + winW * 0.5);
      if (w1 - w0 >= 0.7) {
        windows.push({ w0, w1, center: (w0 + w1) * 0.5, w: w1 - w0, isStair });
      }
    }

    // 2a. 实体竖向墙垛（角柱 + 窗间实体砌体墙垛，完整贯穿 y0..y1）
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      let cursor = 0;
      for (let k = 0; k < windows.length; k++) {
        const win = windows[k];
        if (win.w0 > cursor + 0.04) {
          pushEdgePanelQuad(buf, e, cursor, win.w0, y0, y1, 0.0);
        }
        if (!mobileLite) {
          // 窗洞左右内退墙厚侧壁（0.22m 真实凹窗洞壁，塑造强烈动漫光影深度，零数组分配）
          const lx0 = e.x0 + e.tx * win.w0;
          const lz0 = e.z0 + e.tz * win.w0;
          const lx1 = lx0 - e.nx * glassRecess;
          const lz1 = lz0 - e.nz * glassRecess;
          pushQuadOrientedCoords(buf, lx0, y0, lz0, lx1, y0, lz1, lx1, y1, lz1, lx0, y1, lz0, e.tx, 0, e.tz);

          const rx1 = e.x0 + e.tx * win.w1;
          const rz1 = e.z0 + e.tz * win.w1;
          const rx0 = rx1 - e.nx * glassRecess;
          const rz0 = rz1 - e.nz * glassRecess;
          pushQuadOrientedCoords(buf, rx0, y0, rz0, rx1, y0, rz1, rx1, y1, rz1, rx0, y1, rz0, -e.tx, 0, -e.tz);
        }

        // 窗洞每层实心窗下墙与过梁实墙（使窗口真正“独立开洞”，而非通天玻璃带！）
        const sillH = Math.min(0.88, actualFloorH * 0.30);
        const headH = Math.min(0.42, actualFloorH * 0.14);
        if (win.isStair) {
          // 楼梯间竖向通高条窗：仅保留首尾实心梁与每两层浅隔梁
          pushEdgePanelQuad(buf, e, win.w0, win.w1, y0, y0 + 0.62, 0.0);
          pushEdgePanelQuad(buf, e, win.w0, win.w1, y1 - 0.52, y1, 0.0);
          for (let f = 1; f < numFloors; f += 2) {
            const fy = y0 + f * actualFloorH;
            pushEdgePanelQuad(buf, e, win.w0, win.w1, fy - 0.14, fy + 0.18, 0.02);
          }
        } else {
          pushEdgePanelQuad(buf, e, win.w0, win.w1, y0, y0 + sillH, 0.0);
          for (let f = 1; f < numFloors; f += floorStep) {
            const fy = y0 + f * actualFloorH;
            const sy0 = Math.max(y0, fy - headH);
            const sy1 = Math.min(y1, fy + sillH);
            pushEdgePanelQuad(buf, e, win.w0, win.w1, sy0, sy1, 0.0);
          }
          pushEdgePanelQuad(buf, e, win.w0, win.w1, y1 - Math.max(headH, 0.44), y1, 0.0);
        }

        cursor = win.w1;
      }
      if (e.len > cursor + 0.04) {
        pushEdgePanelQuad(buf, e, cursor, e.len, y0, y1, 0.0);
      }
    });

    // 2b. 凹陷独立窗洞玻璃面（内退 -0.22m，由 WindowInteriorMaterial 渲染真实 3D 视差室内；mobileLite 侧向扩 0.05m 咬合墙垛零漏缝！）
    paintBucket(buckets.glass, pal.glassHex, (buf) => {
      const lap = mobileLite ? 0.05 : 0.0;
      for (let k = 0; k < windows.length; k++) {
        const win = windows[k];
        pushEdgePanelQuad(buf, e, Math.max(0.05, win.w0 - lap), Math.min(e.len - 0.05, win.w1 + lap), y0 + 0.28, y1 - 0.28, glassRecess);
      }
    });

    // 2c. 独立窗眉雨遮 + 窗台线脚（外挑 +0.13m，营造清透日漫手绘建筑阴影！）
    if (wantWindowTrim) {
      const sillH = Math.min(0.88, actualFloorH * 0.30);
      const headH = Math.min(0.42, actualFloorH * 0.14);
      const trimStep = numFloors > 10 ? 2 : 1;
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        for (let k = 0; k < windows.length; k++) {
          const win = windows[k];
          if (win.isStair) {
            // 楼梯间竖向边框翼肋
            const lx = e.x0 + e.tx * win.w0 + e.nx * 0.07;
            const lz = e.z0 + e.tz * win.w0 + e.nz * 0.07;
            const rx = e.x0 + e.tx * win.w1 + e.nx * 0.07;
            const rz = e.z0 + e.tz * win.w1 + e.nz * 0.07;
            pushOrientedBoxFlags(buf, lx, y0 + 0.5, lz, e.tx, e.tz, e.nx, e.nz, 0.08, 0.09, shaftH - 1.0, false, false, false);
            pushOrientedBoxFlags(buf, rx, y0 + 0.5, rz, e.tx, e.tz, e.nx, e.nz, 0.08, 0.09, shaftH - 1.0, false, false, false);
            continue;
          }
          const cx = e.x0 + e.tx * win.center + e.nx * 0.065;
          const cz = e.z0 + e.tz * win.center + e.nz * 0.065;
          const halfTrimW = win.w * 0.5 + 0.08;
          for (let f = 0; f < numFloors; f += trimStep) {
            const fy = y0 + f * actualFloorH;
            const sillY = fy + sillH - 0.07;
            const lintelY = fy + actualFloorH - headH;
            if (sillY > y0 + 0.2 && sillY < y1 - 0.3) {
              pushTrimStripFaces(buf, cx, sillY, cz, e.tx, e.tz, e.nx, e.nz, halfTrimW, 0.08, 0.09, true, false, false);
            }
            if (lintelY > y0 + 0.6 && lintelY < y1 - 0.15) {
              pushTrimStripFaces(buf, cx, lintelY, cz, e.tx, e.tz, e.nx, e.nz, halfTrimW + 0.04, 0.11, 0.10, true, true, false);
            }
          }
        }
      });
    }
  }
}

/**
 * 真实 3D 坡屋顶瓦面（双坡硬山/歇山坡顶，脊高 2.1–2.8m，出挑 0.55m 深檐，陶红/青蓝灰瓦）
 */
function emitPitchedTiledRoof(info, roofY) {
  const { ring, obb, hash, buckets, pal } = info;
  const eaveOut = 0.55;
  const halfU = obb.lenU * 0.5 + eaveOut;
  const halfV = obb.lenV * 0.5 + eaveOut;
  const ridgeH = clamp(obb.minDim * 0.24, 2.1, 2.85);
  const isHip = Math.floor(hash * 1000) % 3 === 0;
  const ridgeHalfU = isHip ? Math.max(0.6, halfU - halfV * 0.62) : halfU;

  // 暖陶红瓦 vs 清冷青灰蓝瓦（贴合广西/柳州老城区真实老宿舍楼风貌）
  const terracottaPalette = [0xb9624d, 0xc36a52, 0xa85543];
  const slatePalette = [0x4f6b85, 0x5c7791, 0x475f78];
  const useTerracotta = Math.floor(hash * 37) % 2 === 0;
  const roofHex = useTerracotta
    ? terracottaPalette[Math.floor(hash * 19) % terracottaPalette.length]
    : slatePalette[Math.floor(hash * 23) % slatePalette.length];

  // 先用压檐与顶板封严平顶基准
  const topCornice = safeOffsetRing(ring, 0.24, obb.minDim) || ring;
  paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
    emitSolidRingBand(buf, topCornice, roofY - 0.22, roofY + 0.06, true, true);
  });
  paintBucket(buckets.roof, pal.roofHex, (buf) => {
    emitFlatPolygonCap(buf, ring, roofY + 0.05, true);
  });

  const eaveY = roofY + 0.02;
  const ridgeY = eaveY + ridgeH;
  const pt = (su, sv, y) => [
    obb.cx + obb.ux * su + obb.vx * sv,
    y,
    obb.cz + obb.uz * su + obb.vz * sv,
  ];

  const cBL = pt(-halfU, -halfV, eaveY);
  const cBR = pt(halfU, -halfV, eaveY);
  const cFR = pt(halfU, halfV, eaveY);
  const cFL = pt(-halfU, halfV, eaveY);
  const rL = pt(-ridgeHalfU, 0, ridgeY);
  const rR = pt(ridgeHalfU, 0, ridgeY);

  // 坡顶前后两面大坡瓦 + 檐底封口
  paintBucket(buckets.roof, roofHex, (buf) => {
    pushQuadOriented(buf, cFL, cFR, rR, rL, obb.vx, 1.0, obb.vz);
    pushQuadOriented(buf, cBR, cBL, rL, rR, -obb.vx, 1.0, -obb.vz);
    if (isHip) {
      pushTriOriented(buf, cBL, cFL, rL, -obb.ux, 0.9, -obb.uz);
      pushTriOriented(buf, cFR, cBR, rR, obb.ux, 0.9, obb.uz);
    }
    // 出挑飞檐底面封口（防止仰视透空）
    pushQuadOriented(buf, cBL, cBR, cFR, cFL, 0, -1, 0);
  });

  // 硬山坡顶两侧实体山墙三角面（主墙材质）
  if (!isHip) {
    const gHalfU = obb.lenU * 0.5 + 0.06;
    const gHalfV = obb.lenV * 0.5 + 0.06;
    const gBL = pt(-gHalfU, -gHalfV, eaveY);
    const gFL = pt(-gHalfU, gHalfV, eaveY);
    const gPeakL = pt(-gHalfU, 0, ridgeY - 0.06);
    const gBR = pt(gHalfU, -gHalfV, eaveY);
    const gFR = pt(gHalfU, gHalfV, eaveY);
    const gPeakR = pt(gHalfU, 0, ridgeY - 0.06);
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      pushTriOriented(buf, gBL, gFL, gPeakL, -obb.ux, 0, -obb.uz);
      pushTriOriented(buf, gFR, gBR, gPeakR, obb.ux, 0, obb.uz);
    });
  }

  // 屋脊正脊压条 + 描边折线
  paintBucket(buckets.secondary, useTerracotta ? 0xe9ded0 : 0xd5dfe8, (buf) => {
    pushOrientedBox(buf, obb.cx, ridgeY - 0.06, obb.cz, obb.ux, obb.uz, obb.vx, obb.vz, ridgeHalfU + 0.08, 0.14, 0.20, false);
  });
  pushLinePt(buckets.outlines, rL, rR);
  pushLinePt(buckets.outlines, cFL, cFR);
  pushLinePt(buckets.outlines, cBL, cBR);

  return ridgeY + 0.16;
}

/**
 * 蓝/银彩钢屋顶遮雨棚（中国多层老小区平屋顶标志性生活轮廓）
 */
function emitRooftopSteelShed(info, cx, cz, deckY, maxRadius) {
  const { obb, hash, buckets } = info;
  if (maxRadius < 2.2) return;
  const sw = clamp(maxRadius * 0.92, 2.8, 5.6);
  const sd = clamp(maxRadius * 0.64, 2.2, 4.0);
  const sh = 2.35;
  const offU = (hash > 0.5 ? -1 : 1) * Math.min(maxRadius * 0.25, 1.8);
  const sx = cx + obb.ux * offU;
  const sz = cz + obb.uz * offU;
  const shedHex = Math.floor(hash * 29) % 2 === 0 ? 0x4b7499 : 0x9aaaba;

  // 4 根纤细深钢立柱
  paintBucket(buckets.secondary, 0x3b4452, (buf) => {
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const px = sx + obb.ux * (su * (sw * 0.44)) + obb.vx * (sv * (sd * 0.44));
        const pz = sz + obb.uz * (su * (sw * 0.44)) + obb.vz * (sv * (sd * 0.44));
        pushOrientedBox(buf, px, deckY, pz, obb.ux, obb.uz, obb.vx, obb.vz, 0.065, 0.065, sh, true);
      }
    }
  });

  // 微坡彩钢屋面板
  const pt = (u, v, y) => [sx + obb.ux * u + obb.vx * v, y, sz + obb.uz * u + obb.vz * v];
  const p0 = pt(-sw * 0.52, -sd * 0.52, deckY + sh + 0.26);
  const p1 = pt(sw * 0.52, -sd * 0.52, deckY + sh + 0.26);
  const p2 = pt(sw * 0.52, sd * 0.52, deckY + sh - 0.04);
  const p3 = pt(-sw * 0.52, sd * 0.52, deckY + sh - 0.04);
  paintBucket(buckets.roof, shedHex, (buf) => {
    pushQuadOriented(buf, p0, p1, p2, p3, obb.vx * 0.15, 1.0, obb.vz * 0.15);
    pushQuadOriented(buf, p3, p2, p1, p0, -obb.vx * 0.15, -1.0, -obb.vz * 0.15);
  });
}

/**
 * 东亚/柳州标志性屋顶巨幅中式钢架招牌（钢桁架立柱斜撑 + 6.5m–11m × 2.4m–3.4m 发光巨幅看板）
 */
function emitRooftopGiantSignboard(info, parapetTopY) {
  const { edges, streetFlags, buckets, hash, height, isOuterRing } = info;
  if (isOuterRing || height < 10.5 || height > 36.0) return;
  if (!buckets.rooftopSign) return;

  // 精选约 ~24% 临街商业/骑楼/转角多层屋顶竖立巨幅招牌，张弛有度绝不杂乱
  const pct = Math.floor(hash * 100);
  if (pct >= 24) return;

  let bestEdge = null;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!streetFlags[i] || e.len < 7.8) continue;
    if (!bestEdge || e.len > bestEdge.len) bestEdge = e;
  }
  if (!bestEdge) return;

  const signW = clamp(bestEdge.len * 0.64, 6.5, 11.0);
  const signH = clamp(signW * 0.30, 2.4, 3.4);
  const clearance = 0.80;
  const signY0 = parapetTopY + clearance;
  const insetN = -0.35; // 稳固锚定在女儿墙内侧屋面边缘
  const cx = bestEdge.midX + bestEdge.nx * insetN;
  const cz = bestEdge.midZ + bestEdge.nz * insetN;

  // 1. 钢桁架立柱、斜拉背撑与看板深钢背壳（buckets.secondary）
  paintBucket(buckets.secondary, 0x262f3c, (buf) => {
    const legCount = signW >= 9.0 ? 4 : 3;
    const totalTrussH = clearance + signH - 0.12;
    for (let k = 0; k < legCount; k++) {
      const u = ((k / (legCount - 1)) - 0.5) * (signW - 1.1);
      const lx = cx + bestEdge.tx * u;
      const lz = cz + bestEdge.tz * u;
      // 垂直主钢柱
      pushOrientedBox(buf, lx - bestEdge.nx * 0.14, parapetTopY - 0.25, lz - bestEdge.nz * 0.14, bestEdge.tx, bestEdge.tz, bestEdge.nx, bestEdge.nz, 0.08, 0.08, totalTrussH + 0.25, true);
      // 后斜拉三角钢撑底座锚栓与斜撑柱
      const backDist = Math.min(1.65, signH * 0.52);
      const bx = lx - bestEdge.nx * backDist;
      const bz = lz - bestEdge.nz * backDist;
      pushOrientedBox(buf, bx, parapetTopY - 0.20, bz, bestEdge.tx, bestEdge.tz, bestEdge.nx, bestEdge.nz, 0.07, 0.07, clearance + 0.35, true);
      pushOrientedBox(buf, lx - bestEdge.nx * (backDist * 0.5), parapetTopY + clearance + signH * 0.42, lz - bestEdge.nz * (backDist * 0.5), bestEdge.tx, bestEdge.tz, bestEdge.nx, bestEdge.nz, 0.06, backDist * 0.5, 0.10, false);
    }
    // 上下水平钢桁架横梁
    pushOrientedBox(buf, cx - bestEdge.nx * 0.14, signY0 - 0.10, cz - bestEdge.nz * 0.14, bestEdge.tx, bestEdge.tz, bestEdge.nx, bestEdge.nz, signW * 0.5, 0.10, 0.12, false);
    pushOrientedBox(buf, cx - bestEdge.nx * 0.14, signY0 + signH - 0.04, cz - bestEdge.nz * 0.14, bestEdge.tx, bestEdge.tz, bestEdge.nx, bestEdge.nz, signW * 0.5, 0.10, 0.12, false);
    // 看板深钢背箱
    pushOrientedBox(buf, cx, signY0, cz, bestEdge.tx, bestEdge.tz, bestEdge.nx, bestEdge.nz, signW * 0.5, 0.11, signH, false);
  });

  // 2. 屋顶巨幅发光中文字看板正面（buckets.rooftopSign）
  const cell = Math.floor(hash * 997 + bestEdge.len * 13) % ROOFTOP_SIGN_ATLAS.cells;
  pushRooftopSignFace(
    info,
    cx + bestEdge.nx * 0.125,
    signY0 + 0.04,
    cz + bestEdge.nz * 0.125,
    bestEdge.nx,
    bestEdge.nz,
    signW - 0.08,
    signH - 0.08,
    cell
  );
}

// 底层橱窗玻璃：单独进 shopGlass 桶（带底边高度属性），由橱窗室内着色器绘制
function paintShopGlass(info, ring, y0, y1) {
  const { buckets, pal } = info;
  const b = buckets.shopGlass || buckets.glass;
  paintBucket(b, pal.glassHex, (buf) => {
    extrudeRingWalls(buf, ring, y0, y1, false);
  });
  if (b && b.base) {
    const target = (b.pos.length / 3) | 0;
    const missing = target - b.base.length;
    if (missing > 0) {
      if (b.base.fillRepeat) b.base.fillRepeat(y0, missing);
      else while (b.base.length < target) b.base.push(y0);
    }
  }
}

const _hexRgbCache = new Map();

function getCachedLinearRgb(hex) {
  let rec = _hexRgbCache.get(hex);
  if (!rec) {
    _tmpColor.setHex(hex);
    const r = _tmpColor.r;
    const g = _tmpColor.g;
    const b = _tmpColor.b;
    let rU = Math.round(r * 255); rU = rU < 0 ? 0 : rU > 255 ? 255 : rU;
    let gU = Math.round(g * 255); gU = gU < 0 ? 0 : gU > 255 ? 255 : gU;
    let bU = Math.round(b * 255); bU = bU < 0 ? 0 : bU > 255 ? 255 : bU;
    rec = { r, g, b, rU, gU, bU };
    _hexRgbCache.set(hex, rec);
  }
  return rec;
}

function paintBucket(bucket, hex, fn) {
  if (!bucket) return;
  if (Array.isArray(bucket)) {
    fn(bucket);
    return;
  }
  const pos = bucket.pos;
  const col = bucket.col;
  const start = pos.length;
  fn(pos);
  const end = pos.length;
  if (end <= start) return;
  const rgb = getCachedLinearRgb(hex);
  if (col.isUint8ColorList) {
    col.fillRgbU8(rgb.rU, rgb.gU, rgb.bU, end - start);
    return;
  }
  const r = rgb.r;
  const g = rgb.g;
  const b = rgb.b;
  let i = start;
  const limit18 = end - 18;
  while (i <= limit18) {
    col.push(r, g, b, r, g, b, r, g, b, r, g, b, r, g, b, r, g, b);
    i += 18;
  }
  while (i < end) {
    col.push(r, g, b);
    i += 3;
  }
}

/**
 * 基于分区、高度、基底面积与临街等级对建筑进行确定性 6 类分型（兼容既有外部调用）。
 */
export function classifyBuilding(b, ctx = {}) {
  if (!b) return BUILDING_ARCHETYPES.COURTYARD_MIDRISE;
  const cx = Number.isFinite(b.cx) ? b.cx : 0;
  const cz = Number.isFinite(b.cz) ? b.cz : 0;
  const area = Number.isFinite(b.area) ? b.area : 140;
  const h = Number.isFinite(b.height) ? b.height : 16;
  const streetRank = Number.isFinite(b.streetRank) ? b.streetRank : 0;
  const profile = pickBuildingVisualProfile(cx, cz, area, h, streetRank);
  return profile ? profile.archetype : BUILDING_ARCHETYPES.COURTYARD_MIDRISE;
}

/**
 * 将单栋建筑的全部真 3D 几何构件与顶点色写入分块桶与屋顶设备列表。
 * 返回 `{ roofTopY, baseY, archetype, district, roofStyle, paletteId }` 供夜景屋顶金边 1:1 严格对齐。
 */
export function emitBuilding3D(b, clsOrProfile, buckets, instances = null, ctx = {}) {
  if (!b || !b.ring || b.ring.length < 3 || !buckets) return null;

  const ring = b._ringNormalized ? b.ring : normalizeRingCCW(b.ring);
  if (!ring || ring.length < 3) return null;

  const height = Number.isFinite(b.height) ? Math.max(2.8, b.height) : 14.0;
  const rawBaseY = Number.isFinite(b.baseY) ? b.baseY : 0;
  const minGroundY = Number.isFinite(b.minGroundY) ? b.minGroundY : rawBaseY;
  const maxGroundY = Number.isFinite(b.maxGroundY) ? b.maxGroundY : rawBaseY;
  const slopeSpan = Math.max(0, maxGroundY - minGroundY);

  // 坡地深基础保障：首层基准不被山坡吞没，同时实心基础墙直抵最低点以下 2.6m（绝不悬空）
  const groundFloorY = slopeSpan > 1.6 ? Math.max(rawBaseY, maxGroundY - 0.55) : rawBaseY;
  const skirtBottomY = minGroundY - 2.6;
  const roofY = groundFloorY + height;

  if (!Number.isFinite(groundFloorY) || !Number.isFinite(skirtBottomY) || !Number.isFinite(roofY)) {
    return null;
  }

  const area = Math.abs(signedArea2(ring)) * 0.5;
  if (area < 8) return null;

  const obb = computeOBB(ring);
  const edges = buildEdgeMeta(ring);
  const cx = Number.isFinite(b.cx) ? b.cx : obb.cx;
  const cz = Number.isFinite(b.cz) ? b.cz : obb.cz;
  const hash = hash2D(cx, cz);
  const interior = findInteriorPlacement(ring, obb);
  const streetFlags = detectStreetFacingEdges(edges, b, ctx);

  // 解析完整视觉档案（若调用方传入完整 profile 则直接复用，否则按共享契约现算）
  const profile =
    clsOrProfile && typeof clsOrProfile === 'object' && clsOrProfile.palette
      ? clsOrProfile
      : pickBuildingVisualProfile(cx, cz, area, height, b.streetRank ?? 0);

  const archetype =
    typeof clsOrProfile === 'string' && clsOrProfile.length > 0
      ? clsOrProfile
      : profile.archetype;

  const pal = profile.palette;
  const dxCore = cx + 280;
  const dzCore = cz + 120;
  const distCore = Math.sqrt(dxCore * dxCore + dzCore * dzCore);

  const info = {
    b,
    ring,
    edges,
    area,
    obb,
    cx,
    cz,
    hash,
    distCore,
    mapCtx:ctx?.mapCtx,
    isOuterRing: distCore > 1350,
    mobileLite: Boolean(ctx && ctx.mobileLite),
    interior,
    streetFlags,
    height,
    groundFloorY,
    skirtBottomY,
    roofY,
    slopeSpan,
    profile,
    pal,
    buckets,
    instances,
    roofContourRing: ring,
    skipNightContour: false,
  };

  // 公共坡地深基础实心台座（使用 palette.baseHex 压实接地视觉）
  emitFoundationPlinth(info);

  let roofTopY = roofY + 0.95;

  if (height < 6) {
    roofTopY = emitSingleStorey(info);
  } else switch (archetype) {
    case BUILDING_ARCHETYPES.MODERN_OFFICE:
      roofTopY = emitModernOffice(info);
      break;
    case BUILDING_ARCHETYPES.COMMERCIAL_MALL:
      roofTopY = emitCommercialMall(info);
      break;
    case BUILDING_ARCHETYPES.RIVERVIEW_MODERN:
      roofTopY = emitRiverviewModern(info);
      break;
    case BUILDING_ARCHETYPES.HIGHRISE_RES:
      roofTopY = emitHighriseRes(info);
      break;
    case BUILDING_ARCHETYPES.QILOU_ARCADE:
      roofTopY = emitQilouArcade(info);
      break;
    case BUILDING_ARCHETYPES.COURTYARD_MIDRISE:
    default:
      roofTopY = emitCourtyardMidrise(info);
      break;
  }

  // 同步本栋建筑全部 glass 顶点的基准标高 aBase（供 2F–30F WindowInteriorMaterial 精准楼层对齐）
  syncGlassBase(buckets, groundFloorY);

  return {
    roofTopY,
    baseY: groundFloorY,
    roofContourRing: info.roofContourRing || ring,
    skipNightContour: Boolean(info.skipNightContour),
    archetype,
    district: profile.district,
    roofStyle: profile.roofStyle,
    paletteId: pal.id,
  };
}

/* ============================================================================
 * 公共地基台座（杜绝任何山坡悬空）
 * ============================================================================ */

function emitSingleStorey({ring, edges, groundFloorY, roofY, buckets, pal}) {
  paintBucket(buckets.primary,pal.primaryHex,buf=>extrudeRingWalls(buf,ring,groundFloorY+.14,roofY,false));
  paintBucket(buckets.roof,pal.roofHex,buf=>emitFlatPolygonCap(buf,ring,roofY+.02,true));
  const doorEdge=edges.reduce((largest,e)=>e.len>largest.len?e:largest,edges[0]);
  for (const edge of edges) {
    const bays=Math.floor(edge.len/4.5);
    for(let i=0;i<bays;i++) {
      const t=(i+.5)/bays;
      const x=edge.x0+(edge.x1-edge.x0)*t+edge.nx*.045;
      const z=edge.z0+(edge.z1-edge.z0)*t+edge.nz*.045;
      const door=edge===doorEdge && i===Math.floor(bays/2);
      paintBucket(buckets.glass,pal.glassHex,buf=>pushOrientedBox(buf,x,groundFloorY+(door?.18:1.08),z,
        edge.tx,edge.tz,edge.nx,edge.nz,door?.79:1.1,.07,door?2.2:1.25,true));
    }
  }
  emitRingOutline(buckets.outlines,ring,roofY+.025);
  return roofY+.02;
}

function emitFoundationPlinth(info) {
  const { ring, skirtBottomY, groundFloorY, slopeSpan, buckets, pal } = info;
  const plinthTopY = groundFloorY + 0.14;
  const outset = slopeSpan > 1.2 ? 0.14 : 0.08;
  const plinthRing = safeOffsetRing(ring, outset, info.obb.minDim) || ring;

  paintBucket(buckets.secondary, pal.baseHex, (buf) => {
    extrudeRingWalls(buf, plinthRing, skirtBottomY, plinthTopY, false);
  });

  if (!info.mobileLite && slopeSpan > 0.8) {
    const capRing = safeOffsetRing(plinthRing, 0.08, info.obb.minDim) || plinthRing;
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitWallCollar(buf, capRing, ring, plinthTopY - 0.20, plinthTopY);
    });
  }
}

/* ============================================================================
 * TYPE 1: MODERN_OFFICE (现代写字楼 / 超高层幕墙商业塔楼)
 * ============================================================================ */

function emitModernOffice(info) {
  const { ring, obb, interior, groundFloorY, roofY, buckets, pal, profile } = info;

  const yBase = groundFloorY + 0.14;
  const totalH = Math.max(24.0, roofY - yBase);
  const baseF = profile.baseFloors || 2;
  const podiumH = totalH > 65 ? clamp(totalH * 0.12, 8.6, 13.2) : clamp(baseF * 4.1, 6.8, 9.6);
  const podiumTopY = yBase + podiumH;

  // 1. 2~3 层深色石材大堂裙房（三段式基座 `palette.baseHex` + 深退玻璃大堂）
  const liteOuter = Boolean(info.mobileLite && info.isOuterRing);
  const podOuter = safeOffsetRing(ring, 0.34, obb.minDim) || ring;
  const podGlass = !liteOuter && obb.minDim >= 6.0 ? safeOffsetRing(ring, -0.75, obb.minDim) : null;
  const podCore = podGlass ? safeOffsetRing(ring, -0.95, obb.minDim) : null;

  if (podGlass && podCore) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, podCore, yBase, podiumTopY, false);
    });
    paintShopGlass(info, podGlass, yBase + 0.35, podiumTopY - 0.85);
    const podEdges = buildEdgeMeta(podOuter);
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      emitArcadeColumns(buf, podOuter, podEdges, yBase, podiumTopY - 0.85, info.mobileLite ? 7.8 : 5.4, 0.82);
      if (podiumH > 5.0) {
        const midTransomY = yBase + 3.65;
        emitWallCollar(buf, podOuter, podGlass, midTransomY - 0.18, midTransomY + 0.62);
        if (podiumH > 9.5) {
          const upperTransomY = yBase + 7.25;
          emitWallCollar(buf, podOuter, podGlass, upperTransomY - 0.18, upperTransomY + 0.52);
        }
      }
      emitWallCollar(buf, podOuter, podGlass, podiumTopY - 0.95, podiumTopY);
    });
    emitShopfrontEntranceDoors(info, podGlass, yBase, podiumH > 5.0 ? yBase + 3.45 : podiumTopY - 0.92);
  } else {
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, podOuter, yBase, podiumTopY, false);
    });
  }

  // 裙房顶挑檐 + 露台平台 + 女儿墙
  const podCornice = safeOffsetRing(podOuter, 0.68, obb.minDim) || podOuter;
  if (!liteOuter) {
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitSolidRingBand(buf, podCornice, podiumTopY - 0.40, podiumTopY + 0.12, true, !info.mobileLite);
    });
  }
  paintBucket(buckets.roof, pal.roofHex, (buf) => {
    emitFlatPolygonCap(buf, podOuter, podiumTopY + 0.08, true);
  });
  emitParapetWallVC(buckets, pal.baseHex, pal.secondaryHex, podOuter, podiumTopY + 0.08, 0.90, 0.40, obb.minDim, info.mobileLite, info.isOuterRing);
  emitRingOutline(buckets.outlines, podCornice, podiumTopY + 0.13);
  emitCornerVerticalOutlines(buckets.outlines, podOuter, buildEdgeMeta(podOuter), yBase, podiumTopY + 0.12);

  // 主入口大气悬挑雨棚 + 写字楼底商裙房临街店招、遮阳雨棚与竖向灯箱
  emitMainEntranceCanopy(info, podiumTopY - 0.45, 1.85, pal.secondaryHex);
  if (!info.isOuterRing || profile.hasSignage) {
    emitStreetFrontSignageAndAwnings(
      info,
      yBase,
      podiumTopY,
      podiumH > 5.0 ? yBase + 3.65 : null,
      podOuter === ring ? 0.0 : 0.34
    );
  }

  if (isYintaiTower(info)) {
    return buildYintaiTower(info, podiumTopY, { paint: paintBucket, quad: pushQuadOriented, cap: emitFlatPolygonCap });
  }

  // 2. 退台幕墙塔身主体（大底盘塔楼明显收退 1.35–2.10m 形成真裙房露台 + 42m+ 设避难层百叶暗带）
  const crownH = clamp(totalH * 0.068, 4.0, 9.8);
  const crownBaseY = roofY - crownH;
  const shaftInset =
    obb.minDim >= 11.0 && totalH >= 24.0
      ? clamp(obb.minDim * 0.12, 1.35, 2.10)
      : clamp(obb.minDim * 0.10, 0.80, 1.55);
  const shaftRing = obb.minDim >= 7.5 ? safeOffsetRing(ring, -shaftInset, obb.minDim) || ring : ring;
  const shaftEdges = buildEdgeMeta(shaftRing);

  const hasUpperSetback = totalH > 96 && obb.minDim >= 10.5;
  const tier1TopY = hasUpperSetback ? podiumTopY + (crownBaseY - podiumTopY) * 0.74 : crownBaseY;
  const upperRing = hasUpperSetback
    ? safeOffsetRing(shaftRing, -clamp(obb.minDim * 0.07, 0.75, 1.35), obb.minDim) || shaftRing
    : shaftRing;

  // 42m+ 塔楼在中腰（约 11–13 层）切出深色百叶避难/设备暗层，彻底打破直筒盒子感！
  const tier1H = tier1TopY - podiumTopY;
  if (totalH >= 42.0 && tier1H >= 26.0) {
    const mechH = 2.8;
    const mechY0 = podiumTopY + clamp(tier1H * 0.48, 14.0, tier1H - 12.0);
    const mechY1 = mechY0 + mechH;
    emitCurtainWallTier(info, shaftRing, shaftEdges, podiumTopY, mechY0);
    // 避难设备层：内退深色百叶盒 + 水平百叶肋 + 上下收边环带
    const mechRing = safeOffsetRing(shaftRing, -0.45, obb.minDim) || shaftRing;
    paintBucket(buckets.secondary, 0x242d3a, (buf) => {
      extrudeRingWalls(buf, mechRing, mechY0, mechY1, false);
    });
    if (!info.mobileLite) {
      const ribRing = safeOffsetRing(shaftRing, -0.18, obb.minDim) || shaftRing;
      paintBucket(buckets.secondary, 0x3b4656, (buf) => {
        for (let r = 1; r <= 3; r++) {
          const ry = mechY0 + (mechH * r) / 4;
          emitWallCollar(buf, ribRing, mechRing, ry - 0.10, ry + 0.10);
        }
      });
    }
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitWallCollar(buf, shaftRing, mechRing, mechY0 - 0.12, mechY0 + 0.22);
      emitWallCollar(buf, shaftRing, mechRing, mechY1 - 0.22, mechY1 + 0.12);
    });
    emitCurtainWallTier(info, shaftRing, shaftEdges, mechY1, tier1TopY);
  } else {
    emitCurtainWallTier(info, shaftRing, shaftEdges, podiumTopY, tier1TopY);
  }
  emitCornerVerticalOutlines(buckets.outlines, shaftRing, shaftEdges, podiumTopY, tier1TopY);

  if (hasUpperSetback && upperRing !== shaftRing) {
    const refH = 3.2;
    const refRing = safeOffsetRing(upperRing, -0.35, obb.minDim) || upperRing;
    paintBucket(buckets.roof, pal.roofHex, (buf) => {
      emitFlatPolygonCap(buf, shaftRing, tier1TopY, true);
    });
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitSolidRingBand(buf, shaftRing, tier1TopY - 0.34, tier1TopY + 0.18, true, false);
    });
    emitRingOutline(buckets.outlines, shaftRing, tier1TopY + 0.19);
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, refRing, tier1TopY, tier1TopY + refH, false);
    });

    const upperEdges = buildEdgeMeta(upperRing);
    emitCurtainWallTier(info, upperRing, upperEdges, tier1TopY + refH, crownBaseY);
    emitCornerVerticalOutlines(buckets.outlines, upperRing, upperEdges, tier1TopY + refH, crownBaseY);
  }

  // 3. 现代塔冠（按 profile.roofStyle 分化：格栅冠冕 / 飞翼悬挑冠 / 阶梯塔冠）
  const crownRing = hasUpperSetback ? upperRing : shaftRing;
  info.roofContourRing = crownRing;
  const crownEdges = buildEdgeMeta(crownRing);
  const mechCoreRing = safeOffsetRing(crownRing, -clamp(obb.minDim * 0.13, 0.9, 2.2), obb.minDim);

  paintBucket(buckets.roof, pal.roofHex, (buf) => {
    emitFlatPolygonCap(buf, crownRing, crownBaseY, true);
  });
  paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
    emitSolidRingBand(buf, crownRing, crownBaseY - 0.36, crownBaseY + 0.16, true, false);
  });

  if (mechCoreRing) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, mechCoreRing, crownBaseY, roofY - 0.55, false);
    });
    paintBucket(buckets.roof, pal.roofHex, (buf) => {
      emitFlatPolygonCap(buf, mechCoreRing, roofY - 0.55, true);
    });
  }

  // 冠冕外围密排竖向格栅柱列
  paintBucket(buckets.primary, pal.primaryHex, (buf) => {
    const crownMul = info.mobileLite ? (info.isOuterRing ? 7.0 : 5.4) : (info.isOuterRing ? 3.8 : 2.8);
    emitFacadePilasters(buf, crownEdges, crownBaseY, roofY, crownMul, 0.34, 0.44, 0.26);
  });

  let finalTopY = roofY + 0.10;
  if (profile.roofStyle === ROOF_STYLES.FLYWING) {
    // 雕塑感悬挑飞翼顶冠
    const wingRing = safeOffsetRing(crownRing, 1.35, obb.minDim) || crownRing;
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      emitSolidRingBand(buf, wingRing, roofY - 0.28, roofY + 0.32, true, true);
    });
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      emitWallCollar(buf, wingRing, crownRing, roofY + 0.24, roofY + 0.42);
    });
    emitRingOutline(buckets.outlines, wingRing, roofY + 0.34);
    finalTopY = roofY + 0.42;
  } else {
    // 完整冠冕收边环梁
    const crownRimOuter = safeOffsetRing(crownRing, 0.32, obb.minDim) || crownRing;
    const crownRimInner = safeOffsetRing(crownRing, -0.55, obb.minDim);
    if (crownRimInner && crownRimInner.length === crownRimOuter.length) {
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        emitWallCollar(buf, crownRimOuter, crownRimInner, roofY - 0.85, roofY);
      });
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        emitSolidRingBand(buf, crownRimOuter, roofY - 0.22, roofY + 0.12, false, false);
      });
    } else {
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        emitSolidRingBand(buf, crownRimOuter, roofY - 0.85, roofY + 0.08, true, true);
      });
    }
    emitRingOutline(buckets.outlines, crownRimOuter, roofY + 0.10);
    finalTopY = roofY + 0.12;
  }

  if (interior.maxRadius >= 2.6) {
    const pentBaseY = mechCoreRing ? roofY - 0.55 : crownBaseY + 0.1;
    emitRooftopEquipment(
      info,
      interior.x,
      interior.z,
      pentBaseY,
      clamp(interior.maxRadius * 0.5, 2.0, 4.0),
      clamp(interior.maxRadius * 0.5, 2.0, 4.0),
      interior.maxRadius * 0.85,
      2
    );
    // 阶梯错层机电塔房 + 双针状屋顶避雷通信天线（勾勒真实都市天际线！）
    if (totalH >= 34.0) {
      const pW = clamp(interior.maxRadius * 0.75, 2.4, 5.2);
      const pD = clamp(interior.maxRadius * 0.55, 2.0, 3.8);
      const pH = clamp(totalH * 0.045, 2.4, 4.2);
      const offU = (info.hash > 0.5 ? 1 : -1) * Math.min(interior.maxRadius * 0.22, 1.6);
      const px = interior.x + obb.ux * offU;
      const pz = interior.z + obb.uz * offU;
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        pushOrientedBox(buf, px, pentBaseY, pz, obb.ux, obb.uz, obb.vx, obb.vz, pW * 0.5, pD * 0.5, pH, true);
      });
      // 双细钢塔尖天线
      const spireH1 = clamp(3.8 + info.hash * 2.4, 3.8, 6.2);
      const spireH2 = spireH1 * 0.72;
      paintBucket(buckets.secondary, 0xd8e0e8, (buf) => {
        pushOrientedBox(buf, px + obb.ux * (pW * 0.25), pentBaseY + pH, pz + obb.uz * (pW * 0.25), obb.ux, obb.uz, obb.vx, obb.vz, 0.07, 0.07, spireH1, true);
        pushOrientedBox(buf, px - obb.ux * (pW * 0.20), pentBaseY + pH, pz - obb.uz * (pW * 0.20), obb.ux, obb.uz, obb.vx, obb.vz, 0.055, 0.055, spireH2, true);
      });
      finalTopY = Math.max(finalTopY, pentBaseY + pH + 0.2);
    }
  }

  if (totalH >= 26.0) {
    finalTopY = Math.max(
      finalTopY,
      emitModernTowerVariation(info, shaftRing, shaftEdges, crownRing, crownEdges, podiumTopY, tier1TopY, roofY, finalTopY, totalH)
    );
  }

  return finalTopY;
}

function emitCurtainWallTier(info, ring, edges, y0, y1) {
  const { buckets, pal, obb, isOuterRing, mobileLite } = info;
  const tierH = y1 - y0;
  if (tierH < 2.5) return;

  const coreRing = !mobileLite ? safeOffsetRing(ring, -0.34, obb.minDim) : null;
  const glassRing = coreRing ? safeOffsetRing(ring, -0.16, obb.minDim) : null;

  if (coreRing && glassRing) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, coreRing, y0, y1, false);
    });
    paintBucket(buckets.glass, pal.glassHex, (buf) => {
      extrudeRingWalls(buf, glassRing, y0, y1, false);
    });
  } else {
    paintBucket(buckets.glass, pal.glassHex, (buf) => {
      extrudeRingWalls(buf, ring, y0, y1, false);
    });
  }

  // 横向层间铝板腰线
  const floorH = mobileLite
    ? (isOuterRing ? 12.0 : tierH > 60 ? 7.6 : 6.4)
    : (isOuterRing ? 6.4 : tierH > 72 ? 4.6 : 4.1);
  const numFloors = Math.max(1, Math.round(tierH / floorH));
  const actualFloorH = tierH / numFloors;
  const spandrelOuter = safeOffsetRing(ring, 0.18, obb.minDim) || ring;
  const spandrelInner = glassRing || ring;

  paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
    for (let f = 0; f <= numFloors; f++) {
      const fy = y0 + f * actualFloorH;
      const bandHalf = f === 0 || f === numFloors ? 0.34 : 0.26;
      const by0 = Math.max(y0, fy - bandHalf);
      const by1 = Math.min(y1, fy + bandHalf);
      if (by1 - by0 > 0.1) {
        emitWallCollar(buf, spandrelOuter, spandrelInner, by0, by1);
      }
    }
  });

  // 实体结构转角剪力柱（避免玻璃对玻璃锐角空壳感）+ 密排竖向幕墙立挺
  paintBucket(buckets.primary, pal.primaryHex, (buf) => {
    const cornerW = clamp(obb.minDim * 0.08, 0.85, 1.35);
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.len < 3.0) continue;
      const cw = Math.min(cornerW, e.len * 0.22);
      pushOrientedBoxFlags(buf, e.x0 + e.tx * (cw * 0.5) + e.nx * 0.06, y0, e.z0 + e.tz * (cw * 0.5) + e.nz * 0.06, e.tx, e.tz, e.nx, e.nz, cw * 0.5, 0.28, tierH, false, false, false);
      pushOrientedBoxFlags(buf, e.x1 - e.tx * (cw * 0.5) + e.nx * 0.06, y0, e.z1 - e.tz * (cw * 0.5) + e.nz * 0.06, e.tx, e.tz, e.nx, e.nz, cw * 0.5, 0.28, tierH, false, false, false);
    }
    if (!(mobileLite && isOuterRing)) {
      const mulStep = mobileLite
        ? (ring.length > 10 ? 10.5 : 8.2)
        : (ring.length > 10 || isOuterRing ? 5.6 : 3.9);
      emitFacadePilasters(buf, edges, y0, y1, mulStep, 0.24, 0.42, 0.26);
    }
  });
}

/* ============================================================================
 * TYPE 2: COMMERCIAL_MALL (3–6 层大型城市商业综合体 + 屋顶 3D 玻璃采光天窗中庭)
 * ============================================================================ */

function emitCommercialMall(info) {
  const { ring, edges, obb, interior, groundFloorY, roofY, buckets, pal, profile } = info;

  const yBase = groundFloorY + 0.14;
  const totalH = Math.max(12.0, roofY - yBase);
  const podiumH = totalH >= 15.5 ? clamp(totalH * 0.36, 6.4, 7.4) : clamp(totalH * 0.32, 4.0, 4.5);
  const podiumTopY = yBase + podiumH;
  const upperH = Math.max(4.0, roofY - podiumTopY);
  const transomY = podiumH > 5.0 ? yBase + 3.65 : null;

  // 1. 1–2F 商业玻璃橱窗柱廊（双层裙房必带实心 1F/2F 过梁彻底分隔上下玻璃，绝不悬空贴招牌！）
  const liteOuter = Boolean(info.mobileLite && info.isOuterRing);
  const arcadeDepth = clamp(obb.minDim * 0.10, 0.85, 1.35);
  const shopCore = !liteOuter && obb.minDim >= 6.0 ? safeOffsetRing(ring, -arcadeDepth - 0.18, obb.minDim) : null;
  const shopGlass = shopCore ? safeOffsetRing(ring, -arcadeDepth, obb.minDim) : null;

  if (shopCore && shopGlass) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, shopCore, yBase, podiumTopY, false);
    });
    paintShopGlass(info, shopGlass, yBase + 0.35, podiumTopY - 0.78);
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      emitWallCollar(buf, shopGlass, shopCore, yBase, yBase + 0.38);
      emitArcadeColumns(buf, ring, edges, yBase, podiumTopY - 0.75, info.mobileLite ? 8.5 : 6.0, 0.76);
      if (transomY !== null) {
        // 实心 1F/2F 石材分隔过梁（厚 0.80m，与柱廊外立面齐平，完整承托底商店招与雨棚，零悬空！）
        emitWallCollar(buf, ring, shopGlass, transomY - 0.18, transomY + 0.62);
      }
      emitWallCollar(buf, ring, shopGlass, podiumTopY - 0.84, podiumTopY);
    });
    emitShopfrontEntranceDoors(info, shopGlass, yBase, transomY !== null ? transomY - 0.18 : podiumTopY - 0.84);
  } else {
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, ring, yBase, podiumTopY, false);
      if (!liteOuter && transomY !== null) {
        const beltRing = safeOffsetRing(ring, 0.14, obb.minDim) || ring;
        emitWallCollar(buf, beltRing, ring, transomY - 0.18, transomY + 0.62);
      }
    });
  }

  // 醒目商业挑檐 + 商场立面主入口大雨棚
  const canopyRing = safeOffsetRing(ring, 0.86, obb.minDim) || ring;
  if (!liteOuter) {
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitSolidRingBand(buf, canopyRing, podiumTopY - 0.36, podiumTopY + 0.10, true, !info.mobileLite);
    });
  }
  emitRingOutline(buckets.outlines, canopyRing, podiumTopY + 0.11);
  emitMainEntranceCanopy(info, podiumTopY - 0.40, 1.95, pal.accentHex);

  if (isYintaiMall(info)) {
    emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, transomY, 0.0);
    return buildYintaiMall(info, podiumTopY, {
      paint: paintBucket, quad: pushQuadOriented, panel: pushEdgePanelQuad, box: pushOrientedBox, cap: emitFlatPolygonCap,
    });
  }

  // 2. 上部商业楼层：大底盘商业楼退台 + 实墙框玻璃带 + 水平百叶翼板 + 商场品牌灯箱带
  const hasMallSetback = obb.minDim >= 11.0 && totalH >= 24.0;
  const upperRing = hasMallSetback ? safeOffsetRing(ring, -1.35, obb.minDim) || ring : ring;
  info.roofContourRing = upperRing;
  const upperEdges = upperRing === ring ? edges : buildEdgeMeta(upperRing);
  if (hasMallSetback && upperRing !== ring) {
    paintBucket(buckets.roof, pal.roofHex, (buf) => {
      emitFlatPolygonCap(buf, ring, podiumTopY + 0.08, true);
    });
    emitParapetWallVC(buckets, pal.baseHex, pal.secondaryHex, ring, podiumTopY + 0.08, 0.85, 0.36, obb.minDim, info.mobileLite, info.isOuterRing);
  }

  const coreRing = obb.minDim >= 5.0 ? safeOffsetRing(upperRing, -0.26, obb.minDim) : null;
  const glassRing = coreRing ? safeOffsetRing(upperRing, -0.14, obb.minDim) : null;

  if (coreRing && glassRing) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, coreRing, podiumTopY, roofY, false);
    });
    paintBucket(buckets.glass, pal.glassHex, (buf) => {
      extrudeRingWalls(buf, glassRing, podiumTopY + 0.5, roofY - 0.4, false);
    });
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      emitWallCollar(buf, upperRing, glassRing, podiumTopY, podiumTopY + 1.44);
      emitWallCollar(buf, upperRing, glassRing, roofY - 0.95, roofY);
    });
  } else {
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      extrudeRingWalls(buf, upperRing, podiumTopY, roofY, false);
    });
  }

  // 水平金属百叶装饰翼板（每隔 ~2.2m 挑出 +0.42m，极具现代商场辨识度！）
  const finRing = safeOffsetRing(upperRing, 0.42, obb.minDim) || upperRing;
  const finCount = info.mobileLite
    ? Math.max(1, Math.min(2, Math.floor(upperH / 4.2)))
    : Math.max(2, Math.min(5, Math.floor(upperH / 2.3)));
  paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
    for (let i = 1; i <= finCount; i++) {
      const fy = podiumTopY + (upperH * i) / (finCount + 1);
      emitWallCollar(buf, finRing, glassRing || upperRing, fy - 0.14, fy + 0.14);
    }
  });

  // 竖向宽体结构装饰肋
  paintBucket(buckets.primary, pal.primaryHex, (buf) => {
    emitFacadePilasters(buf, upperEdges, podiumTopY, roofY + 1.25, 8.8, 0.95, 0.46, 0.34);
  });

  // 商业立面大型彩色招牌横带（贴死在裙房顶 1.44m 实墙腰带上，夜间微发光！）
  emitMallUpperSignBand(info, podiumTopY + 0.16, Math.min(1.14, upperH * 0.24));
  if (profile.hasSignage || !info.isOuterRing) {
    emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, transomY, 0.0);
  }

  // 3. 屋顶女儿墙 + 标志性 3D 玻璃采光天窗中庭（SKYLIGHT_ATRIUM）+ 屋顶巨幅中式钢架招牌
  const parapetH = 1.25;
  let roofTopY = emitRoofCrownByStyle(
    { ...info, ring: upperRing, edges: upperEdges },
    ROOF_STYLES.SKYLIGHT_ATRIUM,
    roofY,
    parapetH,
    0.44
  );
  if (totalH >= 26.0) {
    roofTopY = Math.max(
      roofTopY,
      emitModernTowerVariation(info, upperRing, upperEdges, upperRing, upperEdges, podiumTopY, roofY, roofY, roofTopY, totalH)
    );
  }
  emitRooftopGiantSignboard(info, roofY + parapetH);

  emitRingOutline(buckets.outlines, upperRing, roofY + parapetH + 0.04);
  emitCornerVerticalOutlines(buckets.outlines, upperRing, upperEdges, yBase, roofY + parapetH + 0.04);
  return roofTopY;
}

function emitMallUpperSignBand(info, y0, bandH) {
  const { edges, streetFlags, buckets, profile } = info;
  const colors = profile.signColorsHex && profile.signColorsHex.length > 0
    ? profile.signColorsHex
    : SIGN_COLOR_PALETTE;
  let colorIdx = Math.floor(info.hash * colors.length);

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!streetFlags[i] || e.len < 7.5) continue;
    // 沿临街长立面布置 2~3 块醒目商场品牌发光灯箱
    const panels = Math.min(3, Math.max(1, Math.floor(e.len / 11.0)));
    const span = e.len * 0.76;
    const step = span / panels;
    const startS = (e.len - span) * 0.5;
    for (let p = 0; p < panels; p++) {
      const w = clamp(step * 0.68, 3.6, 8.2);
      const s = startS + (p + 0.5) * step;
      const sx = e.x0 + e.tx * s + e.nx * 0.24;
      const sz = e.z0 + e.tz * s + e.nz * 0.24;
      const hex = colors[(colorIdx++) % colors.length];
      paintBucket(buckets.signage, hex, (buf) => {
        pushOrientedBoxFlags(buf, sx, y0, sz, e.tx, e.tz, e.nx, e.nz, w * 0.5, 0.14, bandH, true, true, false);
      });
      {
        const ph = bandH * 0.92;
        const pw = Math.min(w * 0.96, ph * 3.5);
        const cell = SIGN_ATLAS.shopCells + ((colorIdx + Math.floor(info.hash * 13)) % SIGN_ATLAS.mallCells);
        pushSignText(info, sx + e.nx * 0.392, y0 + (bandH - ph) * 0.5, sz + e.nz * 0.392, e.nx, e.nz, pw, ph, cell);
      }
      if (!info.mobileLite) {
        paintBucket(buckets.secondary, 0xf8f6f0, (buf) => {
          pushOrientedBoxFlags(buf, sx, y0 + bandH, sz, e.tx, e.tz, e.nx, e.nz, w * 0.5 + 0.08, 0.16, 0.09, true, false, false);
          pushOrientedBoxFlags(buf, sx, y0 - 0.09, sz, e.tx, e.tz, e.nx, e.nz, w * 0.5 + 0.08, 0.16, 0.09, false, true, false);
        });
      }
    }
  }
}

/* ============================================================================
 * TYPE 3: RIVERVIEW_MODERN (极简白银现代滨江高楼 — 整圈水平飘带 + 飞翼/空中花园顶)
 * ============================================================================ */

function emitRiverviewModern(info) {
  const { ring, edges, obb, groundFloorY, roofY, buckets, pal, profile, isOuterRing } = info;

  const yBase = groundFloorY + 0.14;
  const totalH = Math.max(18.0, roofY - yBase);
  const podiumH = totalH > 26 ? 5.0 : 4.2;
  const podiumTopY = yBase + podiumH;
  const shaftH = Math.max(12.0, roofY - podiumTopY);

  // 1. 1~2F 深石材基座 + 大堂玻璃（大底盘塔楼配真实退台露台）
  const liteOuter = Boolean(info.mobileLite && isOuterRing);
  const podRing = safeOffsetRing(ring, 0.30, obb.minDim) || ring;
  const lobGlass = !liteOuter && obb.minDim >= 4.5 ? safeOffsetRing(ring, -0.55, obb.minDim) : null;
  if (lobGlass) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, safeOffsetRing(ring, -0.70, obb.minDim) || lobGlass, yBase, podiumTopY, false);
    });
    paintShopGlass(info, lobGlass, yBase + 0.35, podiumTopY - 0.76);
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      emitArcadeColumns(buf, podRing, buildEdgeMeta(podRing), yBase, podiumTopY - 0.74, info.mobileLite ? 8.2 : 5.8, 0.66);
      emitWallCollar(buf, podRing, lobGlass, podiumTopY - 0.82, podiumTopY);
    });
    emitShopfrontEntranceDoors(info, lobGlass, yBase, podiumTopY - 0.82);
  } else {
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, podRing, yBase, podiumTopY, false);
    });
  }
  emitMainEntranceCanopy(info, podiumTopY - 0.38, 1.55, pal.primaryHex);
  if (!isOuterRing || profile.hasSignage) {
    emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, null, podRing === ring ? 0.0 : 0.30);
  }

  // 2. 退台塔身 + 整圈水平飘带 + 实体结构转角剪力柱（拒绝无骨纯玻璃盒！）
  const hasTowerSetback = obb.minDim >= 11.0 && totalH >= 24.0;
  const shaftRing = hasTowerSetback
    ? safeOffsetRing(ring, -clamp(obb.minDim * 0.11, 1.35, 1.95), obb.minDim) || ring
    : ring;
  info.roofContourRing = shaftRing;
  const shaftEdges = shaftRing === ring ? edges : buildEdgeMeta(shaftRing);
  if (hasTowerSetback && shaftRing !== ring) {
    paintBucket(buckets.roof, pal.roofHex, (buf) => {
      emitFlatPolygonCap(buf, podRing, podiumTopY + 0.06, true);
    });
    emitParapetWallVC(buckets, pal.baseHex, pal.secondaryHex, podRing, podiumTopY + 0.06, 0.85, 0.36, obb.minDim, info.mobileLite, isOuterRing);
  }

  const floorH = 3.25;
  const numFloors = Math.max(4, Math.round(shaftH / floorH));
  const actualFloorH = shaftH / numFloors;

  const coreRing = !liteOuter && obb.minDim >= 4.2 ? safeOffsetRing(shaftRing, -0.32, obb.minDim) : null;
  const glassRing = coreRing ? safeOffsetRing(shaftRing, -0.14, obb.minDim) : null;
  const ribbonRing = safeOffsetRing(shaftRing, 0.55, obb.minDim) || shaftRing;
  const ribbonStep = info.mobileLite
    ? (isOuterRing ? 4 : 2)
    : (isOuterRing && numFloors > 8 ? 2 : 1);

  if (coreRing && glassRing) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, coreRing, podiumTopY, roofY, false);
    });
    paintBucket(buckets.glass, pal.glassHex, (buf) => {
      extrudeRingWalls(buf, glassRing, podiumTopY + 0.25, roofY - 0.25, false);
    });
    // 整圈 +0.55m 洁白水平悬浮飘带 + 42m+ 中腰深色百叶避难层
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      emitWallCollar(buf, ribbonRing, glassRing, podiumTopY, podiumTopY + 0.52);
      for (let f = 1; f < numFloors; f += ribbonStep) {
        const fy = podiumTopY + f * actualFloorH;
        emitWallCollar(buf, ribbonRing, glassRing, fy - 0.22, fy + 0.42);
      }
      emitWallCollar(buf, ribbonRing, glassRing, roofY - 0.48, roofY);
    });
    if (totalH >= 42.0 && shaftH >= 26.0) {
      const mechY = podiumTopY + Math.floor(numFloors * 0.5) * actualFloorH;
      const mechOuter = safeOffsetRing(shaftRing, 0.08, obb.minDim) || shaftRing;
      paintBucket(buckets.secondary, 0x263140, (buf) => {
        emitWallCollar(buf, mechOuter, coreRing, mechY, mechY + actualFloorH * 0.92);
      });
    }
    // 实体结构转角剪力柱 + 纤巧立挺
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      const cw = clamp(obb.minDim * 0.075, 0.80, 1.25);
      for (let i = 0; i < shaftEdges.length; i++) {
        const e = shaftEdges[i];
        if (e.len < 3.0) continue;
        const w0 = Math.min(cw, e.len * 0.22);
        pushOrientedBoxFlags(buf, e.x0 + e.tx * (w0 * 0.5) + e.nx * 0.05, podiumTopY, e.z0 + e.tz * (w0 * 0.5) + e.nz * 0.05, e.tx, e.tz, e.nx, e.nz, w0 * 0.5, 0.26, shaftH, false, false, false);
        pushOrientedBoxFlags(buf, e.x1 - e.tx * (w0 * 0.5) + e.nx * 0.05, podiumTopY, e.z1 - e.tz * (w0 * 0.5) + e.nz * 0.05, e.tx, e.tz, e.nx, e.nz, w0 * 0.5, 0.26, shaftH, false, false, false);
      }
    });
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      const rvPilStep = info.mobileLite ? (isOuterRing ? 14.0 : 11.0) : (isOuterRing ? 9.5 : 7.2);
      emitFacadePilasters(buf, shaftEdges, podiumTopY, roofY, rvPilStep, 0.34, 0.34, 0.16);
    });
  } else {
    if (liteOuter) {
      paintBucket(buckets.glass, pal.glassHex, (buf) => {
        extrudeRingWalls(buf, shaftRing, podiumTopY + 0.25, roofY - 0.25, false);
      });
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        emitWallCollar(buf, ribbonRing, shaftRing, podiumTopY, podiumTopY + 0.52);
        for (let f = 1; f < numFloors; f += ribbonStep) {
          const fy = podiumTopY + f * actualFloorH;
          emitWallCollar(buf, ribbonRing, shaftRing, fy - 0.22, fy + 0.42);
        }
        emitWallCollar(buf, ribbonRing, shaftRing, roofY - 0.48, roofY);
      });
    } else {
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        extrudeRingWalls(buf, shaftRing, podiumTopY, roofY, false);
      });
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        for (let f = 1; f < numFloors; f += ribbonStep) {
          const fy = podiumTopY + f * actualFloorH;
          emitWallCollar(buf, ribbonRing, shaftRing, fy - 0.18, fy + 0.24);
        }
      });
    }
  }

  // 3. 屋顶：标志性大悬挑飞翼顶（FLYWING）或 空中花园露台（SKY_GARDEN）+ 高层双天线
  const rStyle =
    profile.roofStyle === ROOF_STYLES.SKY_GARDEN
      ? ROOF_STYLES.SKY_GARDEN
      : ROOF_STYLES.FLYWING;
  const parapetH = 1.25;
  let roofTopY = emitRoofCrownByStyle({ ...info, ring: shaftRing, edges: shaftEdges }, rStyle, roofY, parapetH, 0.40);
  if (totalH >= 26.0) {
    roofTopY = Math.max(
      roofTopY,
      emitModernTowerVariation(info, shaftRing, shaftEdges, shaftRing, shaftEdges, podiumTopY, roofY, roofY, roofTopY, totalH)
    );
  }
  if (totalH >= 36.0 && info.interior.maxRadius >= 2.2) {
    const spH = clamp(3.6 + info.hash * 2.2, 3.6, 5.8);
    paintBucket(buckets.secondary, 0xd8e0e8, (buf) => {
      pushOrientedBox(buf, info.interior.x + obb.ux * 0.8, roofTopY - 0.1, info.interior.z + obb.uz * 0.8, obb.ux, obb.uz, obb.vx, obb.vz, 0.065, 0.065, spH, true);
      pushOrientedBox(buf, info.interior.x - obb.ux * 0.7, roofTopY - 0.1, info.interior.z - obb.uz * 0.7, obb.ux, obb.uz, obb.vx, obb.vz, 0.055, 0.055, spH * 0.72, true);
    });
  }

  emitRingOutline(buckets.outlines, shaftRing, roofY + parapetH + 0.04);
  emitCornerVerticalOutlines(buckets.outlines, shaftRing, shaftEdges, yBase, roofY + parapetH + 0.04);
  return roofTopY;
}

/* ============================================================================
 * TYPE 4: HIGHRISE_RES (柳州经典三段式高层住宅 — 3 种阳台韵律 × 3 种塔冠)
 * ============================================================================ */

function emitHighriseRes(info) {
  const {
    ring,
    edges,
    obb,
    groundFloorY,
    roofY,
    buckets,
    pal,
    profile,
    isOuterRing,
  } = info;

  const yBase = groundFloorY + 0.14;
  const totalH = Math.max(20.0, roofY - yBase);
  const podiumH = (profile.baseFloors || 1) >= 2 && totalH > 30 ? 6.6 : 4.4;
  const podiumTopY = yBase + podiumH;
  const shaftH = Math.max(14.0, roofY - podiumTopY);
  const transomY = podiumH > 5.0 ? yBase + 3.65 : null;

  // 1. 三段式 1~2F 深色商业/入户基座（双层裙房必带实心 1F/2F 石材过梁承托招牌）
  const liteOuter = Boolean(info.mobileLite && isOuterRing);
  const podiumOutset = 0.22;
  const podiumRing = safeOffsetRing(ring, podiumOutset, obb.minDim) || ring;
  const lobbyGlass = !liteOuter && obb.minDim >= 4.5 ? safeOffsetRing(ring, -0.55, obb.minDim) : null;
  if (lobbyGlass) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, safeOffsetRing(ring, -0.70, obb.minDim) || lobbyGlass, yBase, podiumTopY, false);
    });
    paintShopGlass(info, lobbyGlass, yBase + 0.4, podiumTopY - 0.78);
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      emitArcadeColumns(buf, podiumRing, buildEdgeMeta(podiumRing), yBase, podiumTopY - 0.75, info.mobileLite ? 7.6 : 5.2, 0.64);
      if (transomY !== null) {
        emitWallCollar(buf, podiumRing, lobbyGlass, transomY - 0.18, transomY + 0.62);
      }
      emitWallCollar(buf, podiumRing, lobbyGlass, podiumTopY - 0.84, podiumTopY);
    });
    emitShopfrontEntranceDoors(info, lobbyGlass, yBase, transomY !== null ? transomY - 0.18 : podiumTopY - 0.84);
  } else {
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, podiumRing, yBase, podiumTopY, false);
    });
  }

  const podCornice = safeOffsetRing(podiumRing, 0.36, obb.minDim) || podiumRing;
  if (!liteOuter) {
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitSolidRingBand(buf, podCornice, podiumTopY - 0.28, podiumTopY + 0.08, true, !info.mobileLite);
    });
  }
  emitRingOutline(buckets.outlines, podCornice, podiumTopY + 0.09);

  // 临街底层商业店招 + 雨棚（紧贴实心过梁/顶梁，绝不悬空在玻璃中！）
  if (profile.hasSignage) {
    emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, transomY, podiumRing === ring ? 0.0 : podiumOutset);
  } else {
    emitMainEntranceCanopy(info, podiumTopY - 0.42, 1.45, pal.secondaryHex);
  }

  // 2. 高层住宅标准塔身：实墙山墙（落水管）+ 主立面 65% 砖石墙垛与独立凹窗 + 竖向楼梯间条窗（彻底消灭四面玻璃盒！）
  const floorH = 3.1;
  const numFloors = Math.max(5, Math.round(shaftH / floorH));
  const actualFloorH = shaftH / numFloors;

  if (profile.riverHome) {
    buildRiverWalls(info, podiumTopY, numFloors, {
      paint: paintBucket, panel: pushEdgePanelQuad, box: pushOrientedBox, balcony: emitBalconyAssemblyVC,
    });
  } else {
    emitHousingFloors(info, podiumTopY, shaftH, numFloors, actualFloorH, totalH);
  }

  const parapetH = 1.35;
  const roofTopY = emitRoofCrownByStyle(info, profile.roofStyle, roofY, parapetH, 0.44);
  emitRooftopGiantSignboard(info, roofY + parapetH);
  emitRingOutline(buckets.outlines, ring, roofY + parapetH + 0.04);
  emitCornerVerticalOutlines(buckets.outlines, ring, edges, yBase, roofY + parapetH + 0.04);
  return roofTopY;
}

function emitHousingFloors(info, podiumTopY, shaftH, numFloors, actualFloorH, totalH) {
  const { ring, edges, obb, roofY, groundFloorY, buckets, pal, hash, profile, isOuterRing } = info;
  emitMasonryPunchedFacade(info, ring, edges, podiumTopY, roofY, numFloors, {
    bayPitch: 3.75,
    stairSlit: true,
    forceGables: true,
  });

  // 3 种不同阳台建筑韵律（真实 1.08m–1.24m 深出挑阳台 + 半高实栏板 + 细黑铁扶手 + 侧隐私翼板 + 角落空调外机）
  const mobileLite = Boolean(info.mobileLite);
  const rhythm = profile.balconyRhythm ?? 0;
  const balProj = clamp((rhythm === 2 ? 1.20 : 1.08) + hash * 0.12, 1.05, 1.25);
  const edgeGables = classifyBuildingEdges(edges, obb, info.streetFlags, true);
  const primaryLongEdges = edges
    .filter((e, idx) => !edgeGables[idx] && e.len >= 7.0)
    .sort((a, b) => b.len - a.len);
  const maxBalEdges = mobileLite
    ? (info.distCore > 2200 ? 0 : isOuterRing ? 1 : 2)
    : (!isOuterRing && totalH >= 36 && primaryLongEdges.length >= 3 ? 3 : 2);
  const edgeOrder = primaryLongEdges.slice(0, maxBalEdges);
  const floorStep = mobileLite
    ? (isOuterRing ? 4 : 2)
    : (isOuterRing && numFloors > 7 ? 2 : 1);

  for (let k = 0; k < edgeOrder.length; k++) {
    const e = edgeOrder[k];
    const endClear = 1.5;
    const usable = e.len - endClear * 2;
    if (usable < 3.4) continue;

    if (rhythm === 2) {
      const bays = mobileLite ? 1 : Math.min(2, Math.max(1, Math.floor(usable / 9.2)));
      const bayStep = usable / bays;
      const balW = clamp(bayStep * 0.68, 3.8, 5.8);
      for (let f = 1; f < numFloors; f += floorStep) {
        const fy = podiumTopY + f * actualFloorH;
        for (let b = 0; b < bays; b++) {
          const sCenter = endClear + (b + 0.5) * bayStep;
          emitProtrudingBalconyBay(
            buckets,
            pal.primaryHex,
            pal.secondaryHex,
            e.x0 + e.tx * sCenter,
            fy,
            e.z0 + e.tz * sCenter,
            e.tx,
            e.tz,
            e.nx,
            e.nz,
            balW,
            balProj,
            {
              withAc: !mobileLite && !isOuterRing && (f + b) % 2 === 0,
              acSide: b % 2 === 0 ? 1 : -1,
              isOuterRing,
              mobileLite,
              heightAboveGround: fy - groundFloorY,
            }
          );
        }
      }
      if (!isOuterRing && !mobileLite) {
        paintBucket(buckets.secondary, pal.accentHex, (buf) => {
          for (let b = 0; b < bays; b++) {
            const sCenter = endClear + (b + 0.5) * bayStep;
            const px = e.x0 + e.tx * sCenter + e.nx * (balProj * 0.52);
            const pz = e.z0 + e.tz * sCenter + e.nz * (balProj * 0.52);
            pushOrientedBoxFlags(buf, px, podiumTopY + actualFloorH, pz, e.tx, e.tz, e.nx, e.nz, 0.14, balProj * 0.48, shaftH - actualFloorH, true, false, false);
          }
        });
      }
    } else {
      const maxBays = mobileLite
        ? (isOuterRing ? 1 : 2)
        : (ring.length > 8 || isOuterRing ? 2 : e.len >= 22 ? 3 : 2);
      const bays = Math.min(maxBays, Math.max(1, Math.floor(usable / 7.2)));
      const bayStep = usable / bays;
      const balW = clamp(bayStep * (rhythm === 1 ? 0.54 : 0.60), 2.8, 4.4);

      for (let f = 1; f < numFloors; f += floorStep) {
        const fy = podiumTopY + f * actualFloorH;
        for (let b = 0; b < bays; b++) {
          if (rhythm === 1 && bays >= 2 && (f + b) % 2 === 1) continue;
          const shift = rhythm === 1 && bays === 1 ? (f % 2 === 0 ? -0.14 : 0.14) * usable : 0;
          const sCenter = endClear + (b + 0.5) * bayStep + shift;
          emitProtrudingBalconyBay(
            buckets,
            pal.primaryHex,
            pal.secondaryHex,
            e.x0 + e.tx * sCenter,
            fy,
            e.z0 + e.tz * sCenter,
            e.tx,
            e.tz,
            e.nx,
            e.nz,
            balW,
            balProj,
            {
              withAc: !mobileLite && !isOuterRing && (f + b) % 3 === 1,
              acSide: (f + b) % 2 === 0 ? 1 : -1,
              isOuterRing,
              mobileLite,
              heightAboveGround: fy - groundFloorY,
            }
          );
        }
      }
    }
  }

}

/* ============================================================================
 * TYPE 5: QILOU_ARCADE (柳州老城现代骑楼商住楼 — -1.4m 深退骑楼 + 彩色招牌雨棚 + 窗眉 + 阶梯女儿墙)
 * ============================================================================ */

function emitQilouArcade(info) {
  const { ring, edges, obb, groundFloorY, roofY, buckets, pal, profile, isOuterRing } = info;

  const yBase = groundFloorY + 0.14;
  const totalH = Math.max(9.5, roofY - yBase);
  const podiumH = (profile.baseFloors || 1) >= 2 && totalH > 19.0 ? 6.4 : 4.4;
  const podiumTopY = yBase + podiumH;
  const upperH = Math.max(4.5, roofY - podiumTopY);
  const transomY = podiumH > 5.0 ? yBase + 3.65 : null;

  // 1. 柳州经典深退 1~2F 骑楼柱廊（双层骑楼必配实心 1F/2F 石材分隔过梁承托招牌！）
  const liteOuter = Boolean(info.mobileLite && isOuterRing);
  const arcadeDepth = clamp(obb.minDim * 0.20, 0.90, 1.40);
  const shopCoreRing = !liteOuter && obb.minDim >= 4.4 ? safeOffsetRing(ring, -arcadeDepth - 0.18, obb.minDim) : null;
  const shopGlassRing = shopCoreRing ? safeOffsetRing(ring, -arcadeDepth, obb.minDim) : null;

  if (shopCoreRing && shopGlassRing) {
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      extrudeRingWalls(buf, shopCoreRing, yBase, podiumTopY, false);
    });
    paintShopGlass(info, shopGlassRing, yBase + 0.36, podiumTopY - 0.78);
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      emitWallCollar(buf, shopGlassRing, shopCoreRing, yBase, yBase + 0.38);
      emitArcadeColumns(buf, ring, edges, yBase, podiumTopY - 0.75, info.mobileLite ? 6.8 : 4.4, 0.58);
      if (transomY !== null) {
        emitWallCollar(buf, ring, shopGlassRing, transomY - 0.18, transomY + 0.62);
      }
      emitWallCollar(buf, ring, shopGlassRing, podiumTopY - 0.84, podiumTopY);
    });
    emitShopfrontEntranceDoors(info, shopGlassRing, yBase, transomY !== null ? transomY - 0.18 : podiumTopY - 0.84);
  } else {
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, ring, yBase, podiumTopY, false);
    });
  }

  // 骑楼顶厚实线脚挑檐
  const canopyRing = safeOffsetRing(ring, 0.72, obb.minDim) || ring;
  if (!liteOuter) {
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitSolidRingBand(buf, canopyRing, podiumTopY - 0.34, podiumTopY + 0.10, true, !info.mobileLite);
    });
  }
  emitRingOutline(buckets.outlines, canopyRing, podiumTopY + 0.11);

  // 沿街贴墙彩色店招 + 双色斜雨棚 + 2F 竖向霓虹灯箱（严格贴实心梁面，零悬空零侵占车道！）
  if (profile.hasSignage || !isOuterRing) {
    emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, transomY, 0.0);
  }

  // 2. 上部骑楼楼体：山墙实墙 + 宽砖石墙垛与凹陷独立竖窗 + 挑出窗眉雨遮 + 3D 挑出阳台
  const floorH = 3.2;
  const numFloors = Math.max(2, Math.round(upperH / floorH));
  const actualFloorH = upperH / numFloors;

  emitMasonryPunchedFacade(info, ring, edges, podiumTopY, roofY, numFloors, {
    bayPitch: 3.35,
    stairSlit: false,
    forceGables: true,
  });

  // 骑楼临街出挑阳台（真实 1.08m 深阳台 + 细黑金属扶手 + 角落空调外机）
  if (totalH >= 13.0 && numFloors >= 2) {
    emitShophouseSmallBalconies(info, podiumTopY, actualFloorH, numFloors);
  }

  // 3. 阶梯压顶平屋顶女儿墙 + 岭南三阶山花女儿墙（骑楼山花）+ 屋顶巨幅钢架招牌
  const parapetH = 1.08;
  const roofTopY = emitRoofCrownByStyle(info, ROOF_STYLES.PENTHOUSE, roofY, parapetH, 0.38);

  // 沿所有临街主立面顶部加建标志性 3 阶岭南/柳州骑楼山花女儿墙（高出屋面 1.2–1.8m）
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!info.streetFlags[i] || e.len < 5.5) continue;
    const tier1W = Math.min(e.len * 0.78, 12.0);
    const tier2W = Math.min(tier1W * 0.56, 6.4);
    const tier3W = Math.min(tier2W * 0.52, 3.0);
    const px = e.midX - e.nx * 0.16;
    const pz = e.midZ - e.nz * 0.16;
    const baseY0 = roofY + parapetH;
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      pushOrientedBoxFlags(buf, px, baseY0, pz, e.tx, e.tz, e.nx, e.nz, tier1W * 0.5, 0.18, 0.52, true, false, true);
      pushOrientedBoxFlags(buf, px, baseY0 + 0.52, pz, e.tx, e.tz, e.nx, e.nz, tier2W * 0.5, 0.20, 0.56, true, false, true);
      pushOrientedBoxFlags(buf, px, baseY0 + 1.08, pz, e.tx, e.tz, e.nx, e.nz, tier3W * 0.5, 0.22, 0.44, true, false, true);
    });
    if (!info.mobileLite) {
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        pushOrientedBoxFlags(buf, px, baseY0 + 0.52, pz, e.tx, e.tz, e.nx, e.nz, tier1W * 0.5 + 0.10, 0.24, 0.10, true, true, true);
        pushOrientedBoxFlags(buf, px, baseY0 + 1.08, pz, e.tx, e.tz, e.nx, e.nz, tier2W * 0.5 + 0.10, 0.26, 0.10, true, true, true);
        pushOrientedBoxFlags(buf, px, baseY0 + 1.52, pz, e.tx, e.tz, e.nx, e.nz, tier3W * 0.5 + 0.12, 0.28, 0.12, true, true, true);
        // 山花正中浮雕线框装饰
        pushOrientedBoxFlags(buf, px + e.nx * 0.14, baseY0 + 0.64, pz + e.nz * 0.14, e.tx, e.tz, e.nx, e.nz, tier3W * 0.36, 0.06, 0.38, true, true, false);
      });
    }
  }

  emitRooftopGiantSignboard(info, roofY + parapetH);

  emitRingOutline(buckets.outlines, ring, roofY + parapetH + 0.04);
  emitCornerVerticalOutlines(buckets.outlines, ring, edges, yBase, roofY + parapetH + 0.04);
  return roofTopY;
}

/* ============================================================================
 * TYPE 6: COURTYARD_MIDRISE (4–7 层街区院落多层住宅 — 紧凑阳台 + 屋顶太阳能热水器)
 * ============================================================================ */

function emitCourtyardMidrise(info) {
  const { ring, edges, obb, interior, groundFloorY, roofY, buckets, pal, profile, isOuterRing } = info;

  const yBase = groundFloorY + 0.14;
  const totalH = Math.max(4.5, roofY - yBase);
  const hasRetailBase = totalH >= 11.0 && profile.hasSignage;
  const podiumH = hasRetailBase ? 4.15 : Math.min(3.3, totalH * 0.32);
  const podiumTopY = yBase + podiumH;
  const upperH = Math.max(0, roofY - podiumTopY);

  // 1. 底层石材基座 / 社区底商（顶额梁高 0.80m 完整承托单层底商店招）
  const liteOuter = Boolean(info.mobileLite && isOuterRing);
  if (hasRetailBase) {
    const shopCore = !liteOuter && obb.minDim >= 4.0 ? safeOffsetRing(ring, -0.55, obb.minDim) : null;
    const shopGlass = shopCore ? safeOffsetRing(ring, -0.40, obb.minDim) : null;
    if (shopCore && shopGlass) {
      paintBucket(buckets.secondary, pal.accentHex, (buf) => {
        extrudeRingWalls(buf, shopCore, yBase, podiumTopY, false);
      });
      paintShopGlass(info, shopGlass, yBase + 0.35, podiumTopY - 0.78);
      paintBucket(buckets.secondary, pal.baseHex, (buf) => {
        emitArcadeColumns(buf, ring, edges, yBase, podiumTopY - 0.75, info.mobileLite ? 7.2 : 4.8, 0.54);
        emitWallCollar(buf, ring, shopGlass, podiumTopY - 0.84, podiumTopY);
      });
      emitShopfrontEntranceDoors(info, shopGlass, yBase, podiumTopY - 0.84);
    } else {
      paintBucket(buckets.secondary, pal.baseHex, (buf) => {
        extrudeRingWalls(buf, ring, yBase, podiumTopY, false);
      });
    }
    emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, null, 0.0);
  } else {
    paintBucket(buckets.secondary, pal.baseHex, (buf) => {
      extrudeRingWalls(buf, ring, yBase, Math.min(yBase + 1.15, roofY), false);
    });
  }

  // 2. 多层单元楼标准立面：实墙山墙（落水管）+ 宽体砖石墙垛与凹陷独立窗洞 + 楼梯间竖条窗
  const shaftStartY = hasRetailBase ? podiumTopY : Math.min(yBase + 1.15, roofY);
  const shaftH = Math.max(1.8, roofY - shaftStartY);
  const floorH = 3.05;
  const numFloors = Math.max(1, Math.round(shaftH / floorH));
  const actualFloorH = shaftH / numFloors;

  if (shaftH >= 2.5) {
    emitMasonryPunchedFacade(info, ring, edges, shaftStartY, roofY, numFloors, {
      bayPitch: 3.45,
      stairSlit: true,
      forceGables: true,
    });
  } else {
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      extrudeRingWalls(buf, ring, shaftStartY, roofY, false);
    });
  }

  // 多层单元楼 3D 出挑生活阳台（1.08m 深 + 实栏板与黑钢扶手 + 角落空调外机）
  if (totalH >= 9.5 && numFloors >= 2) {
    emitShophouseSmallBalconies(info, shaftStartY, actualFloorH, numFloors);
  }

  // 3. 真实中国老城多层屋顶分化：~45% 规整足迹建真 3D 坡屋顶陶红/青灰瓦顶；~55% 平顶女儿墙 + 彩钢遮雨棚 + 太阳能 + 屋顶巨幅招牌！
  const hashPct = Math.floor(info.hash * 100);
  const aspect = obb.maxDim / Math.max(1.0, obb.minDim);
  const usePitchedRoof =
    hashPct < 45 &&
    obb.minDim >= 5.5 &&
    aspect <= 3.2 &&
    obb.rectangularity >= 0.72 &&
    totalH >= 7.0 &&
    totalH <= 26.0;

  let roofTopY;
  if (usePitchedRoof) {
    info.skipNightContour = true;
    roofTopY = emitPitchedTiledRoof(info, roofY);
    emitCornerVerticalOutlines(buckets.outlines, ring, edges, yBase, roofY + 0.04);
  } else {
    const parapetH = totalH >= 10 ? 0.96 : 0.76;
    const rStyle =
      profile.roofStyle === ROOF_STYLES.SKY_GARDEN && totalH >= 14
        ? ROOF_STYLES.SKY_GARDEN
        : ROOF_STYLES.PENTHOUSE;
    roofTopY = emitRoofCrownByStyle(info, rStyle, roofY, parapetH, 0.36);

    if (!info.mobileLite && !isOuterRing && interior.maxRadius >= 2.2 && totalH >= 9 && rStyle !== ROOF_STYLES.SKY_GARDEN) {
      if (Math.floor(info.hash * 53) % 2 === 0) {
        emitRooftopSteelShed(info, interior.x, interior.z, roofY + 0.04, interior.maxRadius);
      } else {
        emitRooftopSolarHeaters(info, interior.x, interior.z, roofY + 0.04, interior.maxRadius);
      }
    }
    emitRooftopGiantSignboard(info, roofY + parapetH);

    emitRingOutline(buckets.outlines, ring, roofY + parapetH + 0.04);
    emitCornerVerticalOutlines(buckets.outlines, ring, edges, yBase, roofY + parapetH + 0.04);
  }

  return roofTopY;
}

/* ============================================================================
 * 5 大统一屋顶塔冠生成器（FLYWING / SKY_GARDEN / LOUVER_CROWN / PENTHOUSE / SKYLIGHT_ATRIUM）
 * ============================================================================ */

function emitRoofCrownByStyle(info, roofStyle, roofY, parapetH, parapetT) {
  const { ring, edges, obb, hash, interior, buckets, pal, height, isOuterRing, mobileLite } = info;
  const liteOuter = Boolean(mobileLite && isOuterRing);

  // 屋顶出挑檐口 + 凹陷屋顶板 + 实体中空女儿墙
  if (!liteOuter) {
    const topCornice = safeOffsetRing(ring, 0.36, obb.minDim) || ring;
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitSolidRingBand(buf, topCornice, roofY - 0.24, roofY + 0.05, true, !mobileLite);
    });
  }
  paintBucket(buckets.roof, pal.roofHex, (buf) => {
    emitFlatPolygonCap(buf, ring, roofY + 0.065, true);
  });
  emitParapetWallVC(buckets, pal.primaryHex, pal.secondaryHex, ring, roofY + 0.03, parapetH, parapetT, obb.minDim, mobileLite, isOuterRing);

  const deckY = roofY + 0.04;
  let crownTopY = roofY + parapetH + 0.04;
  const px = interior.x;
  const pz = interior.z;

  if (info.profile.riverHome === 'west' && interior.maxRadius > 4.5) {
    return buildRiverPavilion(info, deckY, {
      paint: paintBucket, box: pushOrientedBox, band: emitSolidRingBand, quad: pushQuadOriented,
    });
  }
  if (roofStyle === ROOF_STYLES.FLYWING && interior.maxRadius >= 1.8) {
    // 1. 悬挑飞翼顶（4~6 根纤细支撑柱 + 高悬大出挑薄板飞翼）
    const wingY = roofY + parapetH + 1.85;
    const wingRing = safeOffsetRing(ring, 1.25, obb.minDim) || ring;
    const postRing = safeOffsetRing(ring, -0.55, obb.minDim) || ring;
    const postEdges = buildEdgeMeta(postRing);
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      emitArcadeColumns(buf, postRing, postEdges, deckY, wingY, 9.5, 0.44);
    });
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      emitSolidRingBand(buf, wingRing, wingY, wingY + 0.42, true, true);
    });
    emitRingOutline(buckets.outlines, wingRing, wingY + 0.43);
    // 内部电梯核心筒
    const coreW = clamp(interior.maxRadius * 0.9, 2.8, 6.2);
    const coreD = clamp(interior.maxRadius * 0.72, 2.4, 5.0);
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      pushOrientedBox(buf, px, deckY, pz, obb.ux, obb.uz, obb.vx, obb.vz, coreW * 0.5, coreD * 0.5, wingY - deckY, true);
    });
    crownTopY = wingY + 0.42;
  } else if (roofStyle === ROOF_STYLES.SKY_GARDEN && interior.maxRadius >= 2.0) {
    // 2. 屋顶空中花园露台（石材种植池围框 + 翠绿屋顶花园绿植床 `palette.roofGreenHex` + 观景花架）
    const gardenRing = safeOffsetRing(ring, -Math.max(1.0, parapetT + 0.55), obb.minDim);
    if (gardenRing) {
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        emitSolidRingBand(buf, gardenRing, deckY, deckY + 0.46, false, false);
      });
      paintBucket(buckets.roof, pal.roofGreenHex, (buf) => {
        emitFlatPolygonCap(buf, gardenRing, deckY + 0.46, true);
      });
    } else {
      const gw = clamp(interior.maxRadius * 1.25, 2.6, 8.0);
      const gd = clamp(interior.maxRadius * 1.0, 2.2, 6.4);
      paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
        pushOrientedBox(buf, px, deckY, pz, obb.ux, obb.uz, obb.vx, obb.vz, gw * 0.5 + 0.18, gd * 0.5 + 0.18, 0.42, true);
      });
      paintBucket(buckets.roof, pal.roofGreenHex, (buf) => {
        pushOrientedBox(buf, px, deckY + 0.42, pz, obb.ux, obb.uz, obb.vx, obb.vz, gw * 0.5, gd * 0.5, 0.18, true);
      });
    }
    // 空中花园角落小凉亭/楼梯间 + 绿意花架
    const pavW = clamp(interior.maxRadius * 0.65, 2.4, 4.8);
    const pavD = clamp(interior.maxRadius * 0.55, 2.2, 4.0);
    const pavH = 2.6;
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      pushOrientedBox(buf, px, deckY + 0.45, pz, obb.ux, obb.uz, obb.vx, obb.vz, pavW * 0.5, pavD * 0.5, pavH, true, buckets.outlines);
    });
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      pushOrientedBox(buf, px, deckY + 0.45 + pavH, pz, obb.ux, obb.uz, obb.vx, obb.vz, pavW * 0.5 + 0.55, pavD * 0.5 + 0.55, 0.24, false);
    });
  } else if (roofStyle === ROOF_STYLES.LOUVER_CROWN && interior.maxRadius >= 1.8) {
    // 3. 现代百叶格栅机械冠冕（挑高围合柱列 + 顶部环框梁，极富都市现代建筑雕塑感）
    const crownH = clamp(height * 0.06, 2.2, 3.8);
    const crownY0 = roofY + parapetH;
    const crownY1 = crownY0 + crownH;
    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      const louverStep = info.mobileLite ? (isOuterRing ? 7.6 : 6.0) : (isOuterRing ? 5.2 : 3.2);
      emitFacadePilasters(buf, edges, crownY0, crownY1, louverStep, 0.28, 0.36, 0.18);
    });
    const rimOuter = safeOffsetRing(ring, 0.24, obb.minDim) || ring;
    const rimInner = safeOffsetRing(ring, -0.45, obb.minDim);
    paintBucket(buckets.primary, pal.primaryHex, (buf) => {
      if (rimInner && rimInner.length === rimOuter.length) {
        emitWallCollar(buf, rimOuter, rimInner, crownY1 - 0.48, crownY1);
      } else {
        emitSolidRingBand(buf, rimOuter, crownY1 - 0.48, crownY1, true, true);
      }
    });
    emitRingOutline(buckets.outlines, rimOuter, crownY1);
    emitRooftopEquipment(info, px, pz, deckY, 2.4, 2.4, interior.maxRadius, 1);
    crownTopY = crownY1;
  } else if (roofStyle === ROOF_STYLES.SKYLIGHT_ATRIUM && interior.maxRadius >= 2.6) {
    // 4. 商业综合体 3D 玻璃采光天窗中庭（抬高底座 + 斜坡玻璃天窗脊顶 + 金属龙骨）
    const aw = clamp(interior.maxRadius * 1.15, 4.4, 14.0);
    const ad = clamp(interior.maxRadius * 0.78, 3.4, 9.0);
    const curbH = 0.85;
    const ridgeH = clamp(ad * 0.26, 1.4, 2.8);

    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      pushOrientedBox(buf, px, deckY, pz, obb.ux, obb.uz, obb.vx, obb.vz, aw * 0.5, ad * 0.5, curbH, true);
    });

    const hu = aw * 0.48;
    const hv = ad * 0.48;
    const eaveY = deckY + curbH;
    const peakY = eaveY + ridgeH;
    const pt = (su, sv, y) => [px + obb.ux * su + obb.vx * sv, y, pz + obb.uz * su + obb.vz * sv];
    const cBL = pt(-hu, -hv, eaveY);
    const cBR = pt(hu, -hv, eaveY);
    const cFR = pt(hu, hv, eaveY);
    const cFL = pt(-hu, hv, eaveY);
    const rL = pt(-hu * 0.72, 0, peakY);
    const rR = pt(hu * 0.72, 0, peakY);

    paintBucket(buckets.glass, pal.glassHex, (buf) => {
      pushQuadOriented(buf, cFL, cFR, rR, rL, obb.vx, 1.0, obb.vz);
      pushQuadOriented(buf, cBR, cBL, rL, rR, -obb.vx, 1.0, -obb.vz);
      pushTriOriented(buf, cBL, cFL, rL, -obb.ux, 1.0, -obb.uz);
      pushTriOriented(buf, cFR, cBR, rR, obb.ux, 1.0, obb.uz);
    });
    // 天窗屋脊钢梁
    paintBucket(buckets.secondary, pal.accentHex, (buf) => {
      pushOrientedBox(buf, px, peakY - 0.08, pz, obb.ux, obb.uz, obb.vx, obb.vz, hu * 0.74, 0.14, 0.22, false);
    });
    pushLinePt(buckets.outlines, rL, rR);
    emitRooftopEquipment(info, px, pz, deckY, aw * 0.65, ad * 0.65, interior.maxRadius, 1);
  } else if (interior.maxRadius >= 1.5) {
    // 5. PENTHOUSE（电梯核心筒机房 + 压顶帽檐 + 34m+ 住宅标志门式构架 + 水箱空调）
    const pentW = clamp(interior.maxRadius * 1.05, 2.8, 6.8);
    const pentD = clamp(interior.maxRadius * 0.85, 2.4, 5.4);
    const pentH = (height >= 26 ? 3.2 : 2.5) + hash * 1.0;

    paintBucket(buckets.secondary, pal.secondaryHex, (buf) => {
      pushOrientedBox(buf, px, deckY, pz, obb.ux, obb.uz, obb.vx, obb.vz, pentW * 0.5, pentD * 0.5, pentH, true, buckets.outlines);
    });
    if (!info.mobileLite) {
      paintBucket(buckets.secondary, pal.accentHex, (buf) => {
        pushOrientedBox(buf, px, deckY + pentH, pz, obb.ux, obb.uz, obb.vx, obb.vz, pentW * 0.5 + 0.18, pentD * 0.5 + 0.18, 0.20, false);
      });
    }

    if (height >= 34.0 && interior.maxRadius >= 2.2) {
      const frameW = Math.min(pentW + 2.2, interior.maxRadius * 1.5);
      const frameD = Math.min(pentD + 1.6, interior.maxRadius * 1.25);
      const frameBaseY = roofY + parapetH;
      const frameH = Math.max(2.4, pentH - 0.4);
      const postW = 0.52;
      const fhu = frameW * 0.5;
      const fhv = frameD * 0.5;

      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        for (const su of [-1, 1]) {
          for (const sv of [-1, 1]) {
            const cx = px + obb.ux * (su * (fhu - postW * 0.5)) + obb.vx * (sv * (fhv - postW * 0.5));
            const cz = pz + obb.uz * (su * (fhu - postW * 0.5)) + obb.vz * (sv * (fhv - postW * 0.5));
            pushOrientedBox(buf, cx, frameBaseY, cz, obb.ux, obb.uz, obb.vx, obb.vz, postW * 0.5, postW * 0.5, frameH, true);
          }
        }
        const beamY = frameBaseY + frameH;
        const beamH = 0.54;
        for (const sv of [-1, 1]) {
          const bx = px + obb.vx * (sv * (fhv - postW * 0.5));
          const bz = pz + obb.vz * (sv * (fhv - postW * 0.5));
          pushOrientedBox(buf, bx, beamY, bz, obb.ux, obb.uz, obb.vx, obb.vz, fhu + 0.42, postW * 0.54, beamH, false, buckets.outlines);
        }
        for (const su of [-1, 1]) {
          const bx = px + obb.ux * (su * (fhu - postW * 0.5));
          const bz = pz + obb.uz * (su * (fhu - postW * 0.5));
          pushOrientedBox(buf, bx, beamY, bz, obb.ux, obb.uz, obb.vx, obb.vz, postW * 0.54, fhv + 0.34, beamH, false);
        }
      });
    }

    emitRooftopEquipment(info, px, pz, deckY, pentW, pentD, interior.maxRadius, height >= 28 ? 2 : 1);
  }

  return crownTopY;
}

/* ============================================================================
 * 沿街贴墙底层烟火气（零侵占车道！彩色店招 + 双色倾斜雨棚 + 2F 竖向霓虹灯箱 + 外挂空调机）
 * ============================================================================ */

function emitStreetFrontSignageAndAwnings(info, yBase, podiumTopY, transomY = null, wallOutset = 0.0) {
  const { edges, streetFlags, buckets, profile, height, hash, isOuterRing, roofY, mobileLite } = info;
  if (!buckets.signage) return;

  const colors =
    profile.signColorsHex && profile.signColorsHex.length > 0
      ? profile.signColorsHex
      : SIGN_COLOR_PALETTE;

  // 严格锚定在实心横梁/额枋上，绝不悬空浮在大片玻璃正中！
  // - 双层裙房（transomY !== null）：紧贴 1F/2F 0.80m 实心石材过梁 [transomY-0.18, transomY+0.62]
  // - 单层裙房（transomY === null）：紧贴顶层 0.84m 实心石材额枋 [podiumTopY-0.84, podiumTopY]
  const fasciaH = 0.70;
  const fasciaY =
    transomY !== null
      ? transomY - 0.14
      : podiumTopY - 0.78;
  if (fasciaY < yBase + 2.45) return;

  // 外立面实柱/横梁基准面（店招紧贴其外侧 +0.08m，雨棚后缘贴死于实梁面）
  const beamPlane = wallOutset;
  const signCenterN = beamPlane + 0.10;
  const frameCenterN = beamPlane + 0.11;

  let baySeed = Math.floor(hash * 97);
  let verticalSignsEmitted = 0;

  // 若核心城区商业/骑楼/江景裙房未命中 streetFlags（例如面向滨江广场或步行街），兜底启用最长主立面避免底商裸露
  let anyStreetFlag = false;
  for (let i = 0; i < edges.length; i++) {
    if (streetFlags[i] && edges[i].len >= 3.6) {
      anyStreetFlag = true;
      break;
    }
  }
  const fallbackEdgeSet = new Set();
  if (!anyStreetFlag && !isOuterRing) {
    const ranked = edges
      .map((e, idx) => ({ idx, len: e.len }))
      .filter((item) => item.len >= 4.2)
      .sort((a, b) => b.len - a.len);
    const takeCount =
      profile.archetype === BUILDING_ARCHETYPES.QILOU_ARCADE ||
      profile.archetype === BUILDING_ARCHETYPES.COMMERCIAL_MALL
        ? 2
        : 1;
    for (let k = 0; k < Math.min(takeCount, ranked.length); k++) {
      fallbackEdgeSet.add(ranked[k].idx);
    }
  }

  const awningPalette = [0xd64d42, 0x2c6f6d, 0xf6f0e2, 0xd88c3a, 0x3b5c8a, 0x8d3a4b, 0x4c7a57];

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if ((!streetFlags[i] && !fallbackEdgeSet.has(i)) || e.len < 3.6) continue;

    // 按 4.2m~6.4m 切分临街底商开间，每间配独立动漫色调招牌板 + 细白边框 + ~80% 斜挑遮阳雨棚
    const margin = Math.min(0.42, e.len * 0.07);
    const usable = e.len - margin * 2;
    if (usable < 2.6) continue;

    const maxSignBays = mobileLite ? (isOuterRing ? 2 : 4) : (isOuterRing ? 3 : 7);
    const signPitch = mobileLite ? 6.4 : 5.2;
    const bays = Math.min(maxSignBays, Math.max(1, Math.round(usable / signPitch)));
    const bayStep = usable / bays;
    const signW = clamp(bayStep - 0.30, 2.5, 6.2);

    for (let b = 0; b < bays; b++) {
      const sCenter = margin + (b + 0.5) * bayStep;
      const sx = e.x0 + e.tx * sCenter;
      const sz = e.z0 + e.tz * sCenter;
      const signHex = colors[(baySeed + b * 3 + i) % colors.length];

      // 1. 紧贴实心横梁面的店招灯箱面板（厚 0.16m，高 0.72m，夜间微自发光）
      paintBucket(buckets.signage, signHex, (buf) => {
        pushOrientedBoxFlags(
          buf,
          sx + e.nx * signCenterN,
          fasciaY,
          sz + e.nz * signCenterN,
          e.tx,
          e.tz,
          e.nx,
          e.nz,
          signW * 0.5,
          0.08,
          fasciaH,
          true,
          true,
          false
        );
      });

      {
        const ph = fasciaH * 0.94;
        const pw = Math.min(signW * 0.96, ph * 3.4);
        const cell = (baySeed * 7 + b * 13 + i * 5 + Math.floor(hash * 1009)) % SIGN_ATLAS.shopCells;
        pushSignText(info, sx + e.nx * (signCenterN + 0.092), fasciaY + (fasciaH - ph) * 0.5, sz + e.nz * (signCenterN + 0.092), e.nx, e.nz, pw, ph, cell);
      }

      // 招牌上下细白描边金属框（`buckets.secondary`）
      if (!mobileLite) {
        paintBucket(buckets.secondary, 0xf8f6f0, (buf) => {
          pushTrimStripFaces(
            buf,
            sx + e.nx * frameCenterN,
            fasciaY + fasciaH,
            sz + e.nz * frameCenterN,
            e.tx,
            e.tz,
            e.nx,
            e.nz,
            signW * 0.5 + 0.05,
            0.10,
            0.055,
            true,
            false,
            false
          );
          pushTrimStripFaces(
            buf,
            sx + e.nx * frameCenterN,
            fasciaY - 0.055,
            sz + e.nz * frameCenterN,
            e.tx,
            e.tz,
            e.nx,
            e.nz,
            signW * 0.5 + 0.05,
            0.10,
            0.055,
            false,
            true,
            false
          );
        });
      }

      // 2. 倾斜商铺遮阳雨棚（~80% 临街开间覆盖，严格锚定在店招下沿与实梁外平面，外挑 0.74m，净空 ~3.1~3.4m 绝不挡路！）
      if (!isOuterRing && ((baySeed + b * 3 + i * 2) % 5) !== 0) {
        const awHalfW = signW * 0.47;
        const yHigh = fasciaY;
        const yLow = yHigh - 0.34;
        const svBack = beamPlane + 0.02;
        const svFront = beamPlane + 0.76;
        const pt = (su, sv, y) => [sx + e.tx * su + e.nx * sv, y, sz + e.tz * su + e.nz * sv];

        const wL = pt(-awHalfW, svBack, yHigh);
        const wR = pt(awHalfW, svBack, yHigh);
        const fR = pt(awHalfW, svFront, yLow);
        const fL = pt(-awHalfW, svFront, yLow);
        const vR = pt(awHalfW, svFront, yLow - 0.17);
        const vL = pt(-awHalfW, svFront, yLow - 0.17);

        const awningHex = (b + i) % 3 === 0 ? awningPalette[(baySeed + b * 2 + i) % awningPalette.length] : signHex;
        paintBucket(buckets.signage, awningHex, (buf) => {
          // 雨棚斜顶面 + 前垂裙边 + 侧翼三角封口（侧面看更有体积感）
          pushQuadOriented(buf, wL, wR, fR, fL, e.nx, 0.85, e.nz);
          pushQuadOriented(buf, fL, fR, vR, vL, e.nx, 0, e.nz);
          pushTriOriented(buf, wL, fL, pt(-awHalfW, svBack, yLow), -e.tx, 0, -e.tz);
          pushTriOriented(buf, fR, wR, pt(awHalfW, svBack, yLow), e.tx, 0, e.tz);
        });
        if (!mobileLite) {
          paintBucket(buckets.secondary, 0xf6f3ec, (buf) => {
            // 雨棚背面阴影底与细金属支撑臂
            pushQuadOriented(buf, fR, wR, wL, fL, -e.nx, -0.85, -e.nz);
            const armN = svBack + (svFront - svBack) * 0.45;
            pushOrientedBoxFlags(buf, sx - e.tx * (awHalfW - 0.05) + e.nx * armN, yLow - 0.02, sz - e.tz * (awHalfW - 0.05) + e.nz * armN, e.tx, e.tz, e.nx, e.nz, 0.025, 0.32, 0.03, true, true, false);
            pushOrientedBoxFlags(buf, sx + e.tx * (awHalfW - 0.05) + e.nx * armN, yLow - 0.02, sz + e.tz * (awHalfW - 0.05) + e.nz * armN, e.tx, e.tz, e.nx, e.nz, 0.025, 0.32, 0.03, true, true, false);
          });
        }
      }
    }

    // 3. 3D 挑出双面竖向日漫霓虹灯箱（垂直挑出 0.85m × 框厚 0.16m × 高 1.8m–2.6m，高悬 y = baseY + 3.6m..7.5m，零净空冲突）
    const arch = profile.archetype;
    const maxVertical =
      arch === BUILDING_ARCHETYPES.QILOU_ARCADE || arch === BUILDING_ARCHETYPES.COMMERCIAL_MALL ? 3 : 2;
    const allowVertical =
      !isOuterRing &&
      height >= 7.8 &&
      verticalSignsEmitted < maxVertical &&
      (arch === BUILDING_ARCHETYPES.QILOU_ARCADE ||
        arch === BUILDING_ARCHETYPES.COMMERCIAL_MALL ||
        arch === BUILDING_ARCHETYPES.HIGHRISE_RES ||
        arch === BUILDING_ARCHETYPES.COURTYARD_MIDRISE ||
        arch === BUILDING_ARCHETYPES.MODERN_OFFICE ||
        arch === BUILDING_ARCHETYPES.RIVERVIEW_MODERN) &&
      (profile.hasVerticalSigns ||
        arch === BUILDING_ARCHETYPES.QILOU_ARCADE ||
        arch === BUILDING_ARCHETYPES.COMMERCIAL_MALL ||
        ((baySeed + i) % 2 === 0));

    if (allowVertical && e.len >= 5.2) {
      const wantTwo =
        (arch === BUILDING_ARCHETYPES.QILOU_ARCADE ||
          arch === BUILDING_ARCHETYPES.COMMERCIAL_MALL ||
          arch === BUILDING_ARCHETYPES.MODERN_OFFICE) &&
        e.len >= 12.0 &&
        verticalSignsEmitted <= 1;
      const vSlots = wantTwo ? [0.10, 0.90] : [((baySeed + i) % 2 === 0) ? 0.12 : 0.88];

      for (let vs = 0; vs < vSlots.length && verticalSignsEmitted < maxVertical; vs++) {
        const sPos = clamp(e.len * vSlots[vs], 0.55, e.len - 0.55);
        const vx = e.x0 + e.tx * sPos;
        const vz = e.z0 + e.tz * sPos;

        const staggerY = ((baySeed * 11 + vs * 7 + i * 3) % 10) / 9;
        const maxSafeVy0 = Math.min(info.groundFloorY + 7.5, roofY - 2.35);
        const minSafeVy0 = info.groundFloorY + 3.6;
        if (maxSafeVy0 < minSafeVy0) continue;

        const vy0 = minSafeVy0 + staggerY * Math.max(0, Math.min(3.4, maxSafeVy0 - minSafeVy0));
        const desiredH = 1.85 + (((baySeed + vs * 5 + i * 2) % 7) / 6) * 0.75;
        const vH = clamp(Math.min(desiredH, roofY - vy0 - 0.45), 1.8, 2.6);
        if (vy0 + vH > roofY - 0.35) continue;

        const vBeamPlane = vy0 >= podiumTopY ? 0.0 : beamPlane;
        const bracketDepth = 0.21;
        const boxDepth = 0.64; // 总挑出 0.85m
        const boxHalfThick = 0.08; // 框厚 0.16m
        const boxCenterN = vBeamPlane + bracketDepth + boxDepth * 0.5;

        // 双道深钢 L 形壁挂支架 + 深钢外框主体（buckets.secondary）
        paintBucket(buckets.secondary, 0x1e2430, (buf) => {
          if (!mobileLite) {
            const brCenterN = vBeamPlane + bracketDepth * 0.5;
            pushOrientedBoxFlags(buf, vx + e.nx * brCenterN, vy0 + 0.28, vz + e.nz * brCenterN, e.tx, e.tz, e.nx, e.nz, 0.035, bracketDepth * 0.5, 0.075, true, true, false);
            pushOrientedBoxFlags(buf, vx + e.nx * brCenterN, vy0 + vH - 0.36, vz + e.nz * brCenterN, e.tx, e.tz, e.nx, e.nz, 0.035, bracketDepth * 0.5, 0.075, true, true, false);
          }
          pushOrientedBox(buf, vx + e.nx * boxCenterN, vy0, vz + e.nz * boxCenterN, e.tx, e.tz, e.nx, e.nz, boxHalfThick, boxDepth * 0.5, vH, false);
        });

        // 朝向街道双向的竖向霓虹灯箱发光面（buckets.verticalSign）
        const vCell = (baySeed * 5 + verticalSignsEmitted * 3 + i * 7 + Math.floor(hash * 97)) % VERTICAL_SIGN_ATLAS.cells;
        const faceW = boxDepth - 0.04;
        const faceH = vH - 0.06;
        const faceY = vy0 + 0.03;
        const faceOffsetT = boxHalfThick + 0.008;
        const bx = vx + e.nx * boxCenterN;
        const bz = vz + e.nz * boxCenterN;

        pushVerticalSignFace(info, bx + e.tx * faceOffsetT, faceY, bz + e.tz * faceOffsetT, e.tx, e.tz, faceW, faceH, vCell);
        pushVerticalSignFace(info, bx - e.tx * faceOffsetT, faceY, bz - e.tz * faceOffsetT, -e.tx, -e.tz, faceW, faceH, vCell);

        verticalSignsEmitted++;
      }
    }
  }
}

/**
 * 1F 临街底商真建筑级铝合金玻璃双开店门 + 0.14m 齐平石材门槛台阶 + 深灰门垫 + 镀铬拉手
 * 每隔 ~7.5–9.5m 打破连续低矮踢脚条，与 shopGlass 室内视差无缝衔接（严格同步 shopGlass.base）
 */
function emitShopfrontEntranceDoors(info, glassRing, yBase, doorHeadLimitY) {
  const { streetFlags, buckets, pal, hash, isOuterRing, groundFloorY, mobileLite } = info;
  if (mobileLite || isOuterRing || !glassRing || glassRing.length < 3) return;
  const maxDoorH = doorHeadLimitY - yBase;
  if (maxDoorH < 2.25) return;

  const glassEdges = buildEdgeMeta(glassRing);
  const sameIndex = glassEdges.length === streetFlags.length;

  // 优先沿临街面布置店门；若商业楼面向广场/江岸未标 streetFlags，兜底取最长 1~2 条主立面
  const selected = [];
  for (let i = 0; i < glassEdges.length; i++) {
    if (glassEdges[i].len < 3.4) continue;
    if (sameIndex && streetFlags[i]) selected.push(glassEdges[i]);
  }
  if (selected.length === 0) {
    const ranked = glassEdges
      .filter((e) => e.len >= 4.2)
      .sort((a, b) => b.len - a.len);
    if (ranked.length > 0) selected.push(ranked[0]);
    if (ranked.length > 1 && ranked[1].len >= 8.0) selected.push(ranked[1]);
  }
  if (selected.length === 0) return;

  const doorH = clamp(Math.min(2.38, maxDoorH - 0.08), 2.18, 2.38);
  const doorW = 1.90;
  const frameHex = Math.floor(hash * 41) % 3 === 0 ? 0x9aa4b0 : 0x2a303a; // 拉丝银或深古铜铝框
  const stepH = Math.max(0.10, yBase - groundFloorY);
  const shopBucket = buckets.shopGlass || buckets.glass;

  for (let k = 0; k < selected.length; k++) {
    const e = selected[k];
    const endClear = Math.min(1.4, e.len * 0.18);
    const usable = e.len - endClear * 2;
    if (usable < 2.2) continue;

    const doors = Math.min(4, Math.max(1, Math.round(usable / 8.4)));
    const pitch = usable / doors;

    for (let d = 0; d < doors; d++) {
      const sCenter = endClear + (d + 0.5) * pitch;
      const cx = e.x0 + e.tx * sCenter;
      const cz = e.z0 + e.tz * sCenter;

      // 1. 0.14m 齐平人行道花岗岩门槛台阶（外探 0.42m）+ 门口深炭防滑迎宾地垫
      paintBucket(buckets.secondary, 0xcfd4da, (buf) => {
        pushOrientedBoxFlags(
          buf,
          cx + e.nx * 0.21,
          groundFloorY,
          cz + e.nz * 0.21,
          e.tx,
          e.tz,
          e.nx,
          e.nz,
          doorW * 0.5 + 0.20,
          0.22,
          stepH,
          true,
          false,
          false
        );
      });
      paintBucket(buckets.secondary, 0x222730, (buf) => {
        pushOrientedBoxFlags(
          buf,
          cx + e.nx * 0.22,
          groundFloorY + stepH,
          cz + e.nz * 0.22,
          e.tx,
          e.tz,
          e.nx,
          e.nz,
          doorW * 0.40,
          0.16,
          0.025,
          true,
          false,
          false
        );
      });

      // 2. 通透双开落地门玻璃面板（外偏 +0.032m 干净压过底层低踢脚，向下直达门扇底栏，室内灯光无缝透出！）
      const gHalfW = doorW * 0.5 - 0.06;
      const gY0 = yBase + 0.11;
      const gY1 = yBase + doorH - 0.10;
      const gN = 0.032;
      const pBL = [cx - e.tx * gHalfW + e.nx * gN, gY0, cz - e.tz * gHalfW + e.nz * gN];
      const pBR = [cx + e.tx * gHalfW + e.nx * gN, gY0, cz + e.tz * gHalfW + e.nz * gN];
      const pTR = [cx + e.tx * gHalfW + e.nx * gN, gY1, cz + e.tz * gHalfW + e.nz * gN];
      const pTL = [cx - e.tx * gHalfW + e.nx * gN, gY1, cz - e.tz * gHalfW + e.nz * gN];
      paintBucket(shopBucket, pal.glassHex, (buf) => {
        pushQuadOriented(buf, pBL, pBR, pTR, pTL, e.nx, 0, e.nz);
      });
      if (shopBucket && shopBucket.base) {
        const target = shopBucket.pos.length / 3;
        while (shopBucket.base.length < target) shopBucket.base.push(yBase);
      }

      // 3. 铝合金门框（左右立挺、门头横梁、双开中缝立挺、底踢脚栏与中腰推杆横档；剔除贴墙不可见背面与微底面）
      paintBucket(buckets.secondary, frameHex, (buf) => {
        const fN = 0.055;
        // 左立挺 & 右立挺
        pushOrientedBoxFlags(buf, cx - e.tx * (doorW * 0.5) + e.nx * fN, yBase, cz - e.tz * (doorW * 0.5) + e.nz * fN, e.tx, e.tz, e.nx, e.nz, 0.048, 0.055, doorH, false, false, false);
        pushOrientedBoxFlags(buf, cx + e.tx * (doorW * 0.5) + e.nx * fN, yBase, cz + e.tz * (doorW * 0.5) + e.nz * fN, e.tx, e.tz, e.nx, e.nz, 0.048, 0.055, doorH, false, false, false);
        // 门头上横梁（带微挑眉檐）
        pushTrimStripFaces(buf, cx + e.nx * (fN + 0.015), yBase + doorH - 0.11, cz + e.nz * (fN + 0.015), e.tx, e.tz, e.nx, e.nz, doorW * 0.5 + 0.07, 0.072, 0.12, true, true, true);
        // 双开中缝立挺 + 底部踢脚板 + 中腰横档
        pushTrimStripFaces(buf, cx + e.nx * (fN - 0.008), yBase + 0.10, cz + e.nz * (fN - 0.008), e.tx, e.tz, e.nx, e.nz, 0.028, 0.042, doorH - 0.20, false, false, true);
        pushTrimStripFaces(buf, cx + e.nx * (fN - 0.006), yBase, cz + e.nz * (fN - 0.006), e.tx, e.tz, e.nx, e.nz, doorW * 0.5 - 0.04, 0.044, 0.12, true, false, false);
        pushTrimStripFaces(buf, cx + e.nx * (fN - 0.004), yBase + 1.00, cz + e.nz * (fN - 0.004), e.tx, e.tz, e.nx, e.nz, doorW * 0.5 - 0.04, 0.036, 0.042, true, true, false);
      });

      // 4. 一对亮面镀铬竖向长拉手（单条一体竖杆，省去 4 组 1.4cm 微型底座盒，视觉清晰度完全等价）
      paintBucket(buckets.secondary, 0xe4eaf2, (buf) => {
        const hN = 0.095;
        const hY0 = yBase + 0.84;
        const hH = 0.56;
        for (const side of [-1, 1]) {
          const hx = cx + e.tx * (side * 0.11);
          const hz = cz + e.tz * (side * 0.11);
          pushTrimStripFaces(buf, hx + e.nx * hN, hY0, hz + e.nz * hN, e.tx, e.tz, e.nx, e.nz, 0.018, 0.028, hH, false, false, true);
        }
      });
    }
  }
}

/**
 * 中高层现代塔楼体量破盒系统（适用于 MODERN_OFFICE / COMMERCIAL_MALL / RIVERVIEW_MODERN，height >= 26m）
 * 按确定性哈希分化 3 大立面与天际线变体：
 *  - Variant A (0): 深挑 0.42m 竖向建筑遮阳百叶翼片 + 不对称悬挑顶冠翼板
 *  - Variant B (1): 中高层退凹空中露台花园口袋（暖木吊顶 + 退凹玻璃 + 绿植花池，彻底打破平板盒体）
 *  - Variant C (2): 阶梯双层女儿墙翼 + 内退玻璃观景灯笼顶阁 + 双针天际线塔尖
 */
function emitModernTowerVariation(info, shaftRing, shaftEdges, crownRing, crownEdges, podiumTopY, shaftTopY, roofY, currentTopY, totalH) {
  const { buckets, pal, obb, hash, isOuterRing } = info;
  if (totalH < 26.0 || !shaftEdges || shaftEdges.length < 3) return currentTopY;

  const variant = Math.floor(hash * 997) % 3;
  let finalTopY = currentTopY;
  const shaftH = shaftTopY - podiumTopY;
  const longShaftEdges = shaftEdges
    .filter((e) => e.len >= 6.8)
    .sort((a, b) => b.len - a.len);
  const longCrownEdges = (crownEdges || shaftEdges)
    .filter((e) => e.len >= 6.0)
    .sort((a, b) => b.len - a.len);

  if (variant === 0) {
    // Variant A: 深挑 0.42m 建筑竖向遮阳翼片 + 顶冠不对称雕塑飞翼
    if (!info.mobileLite && !isOuterRing && shaftH >= 12.0 && longShaftEdges.length > 0) {
      const targetEdges = longShaftEdges.slice(0, 2);
      const finDepth = 0.42;
      const finStep = clamp(2.6 + (hash * 0.5), 2.5, 3.1);
      for (let k = 0; k < targetEdges.length; k++) {
        const e = targetEdges[k];
        const margin = 1.25;
        const usable = e.len - margin * 2;
        if (usable < 3.6) continue;
        const count = Math.min(12, Math.max(2, Math.floor(usable / finStep)));
        const step = usable / count;
        for (let f = 0; f <= count; f++) {
          const s = margin + f * step;
          const isAccentFin = f % 3 === 0;
          const fH = isAccentFin ? shaftH - 0.4 : shaftH * 0.88;
          const fy0 = podiumTopY + (isAccentFin ? 0.35 : shaftH * 0.08);
          const finHex = isAccentFin ? pal.primaryHex : pal.secondaryHex;
          paintBucket(buckets.primary, finHex, (buf) => {
            pushOrientedBoxFlags(
              buf,
              e.x0 + e.tx * s + e.nx * (finDepth * 0.5 + 0.04),
              fy0,
              e.z0 + e.tz * s + e.nz * (finDepth * 0.5 + 0.04),
              e.tx,
              e.tz,
              e.nx,
              e.nz,
              isAccentFin ? 0.085 : 0.062,
              finDepth * 0.5,
              fH,
              true,
              true,
              false
            );
          });
        }
      }
    }

    // 不对称高耸雕塑顶冠翼板（沿主立面偏置挑升 +2.2~3.0m）
    if (longCrownEdges.length > 0) {
      const e = longCrownEdges[0];
      const wingW = clamp(e.len * 0.64, 4.8, 16.0);
      const wingH = clamp(totalH * 0.055, 2.2, 3.4);
      const sideSign = hash > 0.5 ? 1 : -1;
      const sCenter = clamp(e.len * (0.5 + sideSign * 0.14), wingW * 0.5 + 0.3, e.len - wingW * 0.5 - 0.3);
      const wx = e.x0 + e.tx * sCenter + e.nx * 0.16;
      const wz = e.z0 + e.tz * sCenter + e.nz * 0.16;
      const baseCrownY = roofY + 0.15;
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        pushOrientedBoxFlags(buf, wx, baseCrownY, wz, e.tx, e.tz, e.nx, e.nz, wingW * 0.5, 0.24, wingH, true, false, true);
        // 顶冠反挑薄檐片
        pushOrientedBoxFlags(buf, wx + e.nx * 0.36, baseCrownY + wingH - 0.28, wz + e.nz * 0.36, e.tx, e.tz, e.nx, e.nz, wingW * 0.5 + 0.45, 0.55, 0.28, true, true, true);
      });
      paintBucket(buckets.secondary, pal.accentHex, (buf) => {
        pushOrientedBoxFlags(buf, wx + e.nx * 0.28, baseCrownY + wingH * 0.48, wz + e.nz * 0.28, e.tx, e.tz, e.nx, e.nz, wingW * 0.46, 0.08, 0.20, true, true, false);
      });
      finalTopY = Math.max(finalTopY, baseCrownY + wingH + 0.08);
    }
    return finalTopY;
  }

  if (variant === 1) {
    // Variant B: 中高层空中花园露台口袋（暖木吊顶 + 退凹发光幕墙 + 玻璃栏板 + 绿植花池）
    if (!info.mobileLite && !isOuterRing && shaftH >= 12.0 && longShaftEdges.length > 0) {
      const targetEdges = longShaftEdges.slice(0, totalH >= 44.0 ? 2 : 1);
      const bandSpecs =
        totalH >= 52.0 && shaftH >= 32.0
          ? [
              { frac: 0.34, h: 6.2 },
              { frac: 0.72, h: 6.2 },
            ]
          : totalH >= 34.0 && shaftH >= 18.0
            ? [{ frac: 0.58, h: 6.0 }]
            : [{ frac: 0.64, h: 4.4 }];

      for (let k = 0; k < targetEdges.length; k++) {
        const e = targetEdges[k];
        if (e.len < 7.8) continue;
        const pocketW = clamp(e.len * 0.48, 4.8, 12.2);
        const depth = 0.92;

        for (let bi = 0; bi < bandSpecs.length; bi++) {
          const spec = bandSpecs[bi];
          const py0 = podiumTopY + shaftH * spec.frac - spec.h * 0.5;
          const py1 = py0 + spec.h;
          if (py0 < podiumTopY + 2.8 || py1 > shaftTopY - 1.2) continue;

          const sideOffset = ((bi + k) % 2 === 0 ? 1 : -1) * Math.min((e.len - pocketW) * 0.22, 2.2);
          const sCenter = clamp(e.len * 0.5 + sideOffset, pocketW * 0.5 + 0.8, e.len - pocketW * 0.5 - 0.8);
          const px = e.x0 + e.tx * sCenter;
          const pz = e.z0 + e.tz * sCenter;

          // 露台底板 + 侧框结构翼墙（主材）
          paintBucket(buckets.primary, pal.primaryHex, (buf) => {
            pushOrientedBoxFlags(buf, px + e.nx * (depth * 0.46), py0, pz + e.nz * (depth * 0.46), e.tx, e.tz, e.nx, e.nz, pocketW * 0.5 + 0.36, depth * 0.52, 0.36, true, true, false);
            pushOrientedBoxFlags(buf, px - e.tx * (pocketW * 0.5 + 0.18) + e.nx * (depth * 0.46), py0 + 0.34, pz - e.tz * (pocketW * 0.5 + 0.18) + e.nz * (depth * 0.46), e.tx, e.tz, e.nx, e.nz, 0.20, depth * 0.50, spec.h - 0.34, false, false, false);
            pushOrientedBoxFlags(buf, px + e.tx * (pocketW * 0.5 + 0.18) + e.nx * (depth * 0.46), py0 + 0.34, pz + e.tz * (pocketW * 0.5 + 0.18) + e.nz * (depth * 0.46), e.tx, e.tz, e.nx, e.nz, 0.20, depth * 0.50, spec.h - 0.34, false, false, false);
          });
          // 暖调雪松木质露台吊顶顶板（仰视暖意十足，白膜模式自动切净白）
          paintBucket(buckets.primary, 0xc8935b, (buf) => {
            pushOrientedBoxFlags(buf, px + e.nx * (depth * 0.46), py1 - 0.34, pz + e.nz * (depth * 0.46), e.tx, e.tz, e.nx, e.nz, pocketW * 0.5 + 0.36, depth * 0.52, 0.34, true, true, false);
          });
          // 露台内侧幕墙退凹发光玻璃（同步 glass 桶，syncGlassBase 结尾自动补齐 aBase）
          const gN = 0.08;
          const gHalfW = pocketW * 0.5 - 0.04;
          const gBL = [px - e.tx * gHalfW + e.nx * gN, py0 + 0.36, pz - e.tz * gHalfW + e.nz * gN];
          const gBR = [px + e.tx * gHalfW + e.nx * gN, py0 + 0.36, pz + e.tz * gHalfW + e.nz * gN];
          const gTR = [px + e.tx * gHalfW + e.nx * gN, py1 - 0.34, pz + e.tz * gHalfW + e.nz * gN];
          const gTL = [px - e.tx * gHalfW + e.nx * gN, py1 - 0.34, pz - e.tz * gHalfW + e.nz * gN];
          paintBucket(buckets.glass, pal.glassHex, (buf) => {
            pushQuadOriented(buf, gBL, gBR, gTR, gTL, e.nx, 0, e.nz);
          });
          // 外缘深石材花池 + 低栏杆顶扶手
          paintBucket(buckets.secondary, pal.baseHex, (buf) => {
            pushOrientedBoxFlags(buf, px + e.nx * (depth - 0.22), py0 + 0.36, pz + e.nz * (depth - 0.22), e.tx, e.tz, e.nx, e.nz, pocketW * 0.48, 0.22, 0.56, true, false, false);
          });
          paintBucket(buckets.secondary, 0x2c3440, (buf) => {
            pushOrientedBoxFlags(buf, px + e.nx * (depth - 0.04), py0 + 1.32, pz + e.nz * (depth - 0.04), e.tx, e.tz, e.nx, e.nz, pocketW * 0.50, 0.045, 0.06, true, true, false);
          });
          // 错落灌木绿植带（双层动漫鲜绿，彻底柔化现代建筑冷感）
          const shrubs = Math.max(3, Math.min(7, Math.round(pocketW / 1.55)));
          const shrubStep = (pocketW * 0.88) / shrubs;
          for (let si = 0; si < shrubs; si++) {
            const su = -pocketW * 0.44 + (si + 0.5) * shrubStep;
            const sh = 0.55 + ((si * 7 + bi * 3) % 4) * 0.14;
            const sx = px + e.tx * su + e.nx * (depth - 0.24);
            const sz = pz + e.tz * su + e.nz * (depth - 0.24);
            paintBucket(buckets.primary, si % 2 === 0 ? 0x488f52 : 0x5ea85b, (buf) => {
              pushOrientedBoxFlags(buf, sx, py0 + 0.88, sz, e.tx, e.tz, e.nx, e.nz, shrubStep * 0.42, 0.20, sh, true, false, false);
            });
          }
        }
      }
    }
    return finalTopY;
  }

  // Variant C (2): 阶梯双层女儿墙翼 + 内退玻璃观景灯笼顶阁 + 双针天际线塔尖
  const cRing = crownRing || shaftRing;
  if (obb.minDim >= 6.8 && cRing && cRing.length >= 3) {
    const lanternInset = clamp(obb.minDim * 0.16, 1.30, 2.85);
    const lanternRing = safeOffsetRing(cRing, -lanternInset, obb.minDim);
    const lanternCore = lanternRing ? safeOffsetRing(lanternRing, -0.36, obb.minDim) : null;
    if (lanternRing && lanternCore) {
      const lanternBaseY = roofY + 0.10;
      const lanternH = clamp(totalH * 0.082, 3.0, 5.4);
      const lanternTopY = lanternBaseY + lanternH;
      const lanternEdges = buildEdgeMeta(lanternRing);

      paintBucket(buckets.secondary, pal.accentHex, (buf) => {
        extrudeRingWalls(buf, lanternCore, lanternBaseY, lanternTopY - 0.25, false);
      });
      paintBucket(buckets.glass, pal.glassHex, (buf) => {
        extrudeRingWalls(buf, lanternRing, lanternBaseY + 0.15, lanternTopY - 0.25, false);
      });
      // 观景玻璃灯笼外围纤细银白竖肋 + 悬挑薄顶檐
      paintBucket(buckets.secondary, 0xdbe3ec, (buf) => {
        emitFacadePilasters(buf, lanternEdges, lanternBaseY, lanternTopY, info.mobileLite ? 5.5 : (isOuterRing ? 4.2 : 2.6), 0.14, 0.24, 0.14);
      });
      const lanternCapRing = safeOffsetRing(lanternRing, 0.55, obb.minDim) || lanternRing;
      paintBucket(buckets.primary, pal.primaryHex, (buf) => {
        emitSolidRingBand(buf, lanternCapRing, lanternTopY - 0.26, lanternTopY + 0.14, true, true);
      });
      emitRingOutline(buckets.outlines, lanternCapRing, lanternTopY + 0.16);

      // 一侧阶梯双层退台女儿墙翼
      if (longCrownEdges.length > 0) {
        const e = longCrownEdges[0];
        const stepW = clamp(e.len * 0.58, 4.4, 14.0);
        const stepH = clamp(lanternH * 0.52, 1.5, 2.4);
        paintBucket(buckets.primary, pal.primaryHex, (buf) => {
          pushOrientedBoxFlags(buf, e.midX - e.nx * 0.14, lanternBaseY, e.midZ - e.nz * 0.14, e.tx, e.tz, e.nx, e.nz, stepW * 0.5, 0.22, stepH, true, false, true);
        });
      }

      // 观景顶阁双细钢塔尖（错落勾勒都市天际线）
      const spH1 = clamp(4.6 + hash * 2.8, 4.6, 7.4);
      const spH2 = spH1 * 0.68;
      const cx = info.interior.x;
      const cz = info.interior.z;
      paintBucket(buckets.secondary, 0xdce4ee, (buf) => {
        pushOrientedBox(buf, cx + obb.ux * 0.95, lanternTopY + 0.12, cz + obb.uz * 0.95, obb.ux, obb.uz, obb.vx, obb.vz, 0.08, 0.08, spH1, true);
        pushOrientedBox(buf, cx - obb.ux * 0.80, lanternTopY + 0.12, cz - obb.uz * 0.80, obb.ux, obb.uz, obb.vx, obb.vz, 0.06, 0.06, spH2, true);
      });

      finalTopY = Math.max(finalTopY, lanternTopY + 0.16);
    }
  }

  return finalTopY;
}

/**
 * 城中核心区高/多层外墙空调外机（0.72m × 0.52m × 0.34m 紧贴窗台下方，克制控面）
 */
function emitExteriorAcUnits(info, yStart, floorH, numFloors) {
  const { edges, buckets, hash } = info;
  if (numFloors < 2) return;

  const targetEdges = edges.filter((e) => e.len >= 6.8).sort((a, b) => b.len - a.len).slice(0, 2);
  if (targetEdges.length === 0) return;

  const stepF = numFloors > 7 ? 3 : 2;
  paintBucket(buckets.secondary, 0xd8dfe6, (buf) => {
    for (let k = 0; k < targetEdges.length; k++) {
      const e = targetEdges[k];
      const slots = Math.min(2, Math.max(1, Math.floor((e.len - 2.4) / 7.5)));
      const span = e.len - 3.2;
      for (let f = 1; f < numFloors; f += stepF) {
        const fy = yStart + f * floorH - 0.18;
        for (let s = 0; s < slots; s++) {
          if ((f + s + k + Math.floor(hash * 7)) % 2 === 1) continue;
          const dist = 1.6 + ((s + 0.35) / slots) * span;
          const ax = e.x0 + e.tx * dist + e.nx * 0.19;
          const az = e.z0 + e.tz * dist + e.nz * 0.19;
          pushOrientedBoxFlags(buf, ax, fy, az, e.tx, e.tz, e.nx, e.nz, 0.36, 0.17, 0.52, true, true, false);
        }
      }
    }
  });
}

/**
 * 多层住宅屋顶太阳能热水器集热板阵列（真实柳州老城/小区天际线细节）
 */
function emitRooftopSolarHeaters(info, cx, cz, deckY, maxRadius) {
  const { obb, buckets, hash } = info;
  const count = maxRadius >= 4.2 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const offU = (i === 0 ? -1 : 1) * Math.min(maxRadius * 0.42, 2.2);
    const offV = (hash > 0.5 ? 1 : -1) * Math.min(maxRadius * 0.32, 1.5);
    const sx = cx + obb.ux * offU + obb.vx * offV;
    const sz = cz + obb.uz * offU + obb.vz * offV;

    // 倾斜深蓝真空管集热板
    const pw = 0.85;
    const pd = 0.72;
    const pt = (su, sv, y) => [sx + obb.ux * su + obb.vx * sv, y, sz + obb.uz * su + obb.vz * sv];
    const p0 = pt(-pw, -pd, deckY + 0.18);
    const p1 = pt(pw, -pd, deckY + 0.18);
    const p2 = pt(pw, pd, deckY + 1.05);
    const p3 = pt(-pw, pd, deckY + 1.05);
    paintBucket(buckets.glass, 0x2d4e78, (buf) => {
      pushQuadOriented(buf, p0, p1, p2, p3, -obb.vx, 0.85, -obb.vz);
    });
    // 顶部银白色保温储水桶
    paintBucket(buckets.secondary, 0xedf1f6, (buf) => {
      pushOrientedBox(buf, sx + obb.vx * pd, deckY + 1.02, sz + obb.vz * pd, obb.ux, obb.uz, obb.vx, obb.vz, pw + 0.08, 0.22, 0.42, false);
    });
  }
}

/* ============================================================================
 * 公共建筑立面构件：主入口雨棚、小阳台、3D 阳台组合、女儿墙、立柱肋、屋顶设备
 * ============================================================================ */

function emitMainEntranceCanopy(info, y0, proj, colorHex) {
  const { edges, streetFlags, buckets } = info;
  let entryEdge = null;
  for (let i = 0; i < edges.length; i++) {
    if (streetFlags[i] && (!entryEdge || edges[i].len > entryEdge.len)) entryEdge = edges[i];
  }
  if (!entryEdge) {
    for (let i = 0; i < edges.length; i++) {
      if (!entryEdge || edges[i].len > entryEdge.len) entryEdge = edges[i];
    }
  }
  if (!entryEdge || entryEdge.len < 5.5) return;
  const canW = clamp(entryEdge.len * 0.34, 4.0, 8.6);
  paintBucket(buckets.secondary, colorHex, (buf) => {
    pushOrientedBox(
      buf,
      entryEdge.midX + entryEdge.nx * (proj * 0.5 + 0.10),
      y0,
      entryEdge.midZ + entryEdge.nz * (proj * 0.5 + 0.10),
      entryEdge.tx,
      entryEdge.tz,
      entryEdge.nx,
      entryEdge.nz,
      canW * 0.5,
      proj * 0.5,
      0.36,
      false,
      buckets.outlines
    );
  });
}

function emitShophouseSmallBalconies(info, startY, floorH, numFloors) {
  const { edges, obb, streetFlags, buckets, pal, isOuterRing, mobileLite } = info;
  if (mobileLite && isOuterRing) return;
  const edgeGables = classifyBuildingEdges(edges, obb, streetFlags, true);
  const candidates = [];
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (edgeGables[i] || e.len < 6.8) continue;
    candidates.push(e);
  }
  candidates.sort((a, b) => b.len - a.len);
  const targetEdges = candidates.slice(0, mobileLite || isOuterRing ? 1 : 2);
  if (targetEdges.length === 0) return;

  const proj = 1.08;
  const floorStep = mobileLite && numFloors > 4 ? 2 : 1;
  for (let k = 0; k < targetEdges.length; k++) {
    const best = targetEdges[k];
    const endClear = 1.6;
    const usable = best.len - endClear * 2;
    if (usable < 3.0) continue;
    const bays = mobileLite ? 1 : Math.min(isOuterRing ? 1 : 2, Math.max(1, Math.floor(usable / 7.2)));
    const bayStep = usable / bays;
    const balW = clamp(bayStep * 0.56, 2.6, 3.8);

    for (let f = 1; f < numFloors; f += floorStep) {
      const fy = startY + f * floorH;
      for (let b = 0; b < bays; b++) {
        const sCenter = endClear + (b + 0.5) * bayStep;
        const seed=info.b.id*41+f*7+k*11+b;
        if(seed%5<2)balconyHome(info.mapCtx,best.x0+best.tx*sCenter,fy,
          best.z0+best.tz*sCenter,best.nx,best.nz,balW,seed,info.b);
        emitProtrudingBalconyBay(
          buckets,
          pal.primaryHex,
          pal.secondaryHex,
          best.x0 + best.tx * sCenter,
          fy,
          best.z0 + best.tz * sCenter,
          best.tx,
          best.tz,
          best.nx,
          best.nz,
          balW,
          proj,
          {
            withAc: !mobileLite && !isOuterRing && (f + b + k) % 2 === 1,
            acSide: b % 2 === 0 ? 1 : -1,
            isOuterRing,
            mobileLite,
            heightAboveGround: fy - info.groundFloorY,
          }
        );
      }
    }
  }
}

/**
 * 真实 3D 出挑生活阳台组合（1.05–1.25m 深楼板 + 半高实体栏板 + 细黑铁顶部护栏 + 侧隐私翼板 + 角落空调外机）
 */
function emitProtrudingBalconyBay(
  buckets,
  railHex,
  slabHex,
  bx,
  fy,
  bz,
  tx,
  tz,
  nx,
  nz,
  width,
  proj,
  opts = {}
) {
  const slabT = 0.22;
  const solidRailH = 0.78;
  const metalRailTopH = 1.04;
  const halfW = width * 0.5;
  const isOuter = Boolean(opts.isOuterRing);
  const isMobileLite = Boolean(opts.mobileLite);
  const hAboveGround = Number.isFinite(opts.heightAboveGround) ? opts.heightAboveGround : 0;

  // 1. 实心出挑阳台楼板 + 半高实栏板（复用经过 CCW 校验的实体阳台原语；远圈/移动端略去面向楼内的不可见栏板背面）
  emitBalconyAssemblyVC(buckets, railHex, slabHex, bx, fy, bz, tx, tz, nx, nz, width, proj, solidRailH, !isOuter && !isMobileLite, isMobileLite);
  if (isMobileLite) return;

  // 2. 顶部纤细深金属护栏横杆（剔除被侧隐私翼墙埋没的重复侧栏杆与高空/远圈次像素 2.5cm 细立柱）
  const ySlabTop = fy + slabT * 0.5;
  const yMetalTop = ySlabTop + metalRailTopH;
  const ySolidTop = ySlabTop + solidRailH;
  const railBarH = yMetalTop - ySolidTop;
  const frontN = proj - 0.07;

  paintBucket(buckets.secondary, 0x2b3340, (buf) => {
    // 前侧细金属顶部扶手横杆（正面+顶面+底面 = 6 tris，视觉与 10 tris 完整盒体完全一致）
    pushTrimStripFaces(buf, bx + nx * frontN, yMetalTop - 0.045, bz + nz * frontN, tx, tz, nx, nz, halfW, 0.035, 0.045, true, true, false);
    // 城中近景中低层（<42m）保留左右 2 根金属短立柱（正面+外侧 = 4 tris/根）
    if (!isOuter && hAboveGround < 42.0) {
      for (const uFrac of [-0.92, 0.92]) {
        const px = bx + tx * (uFrac * halfW) + nx * frontN;
        const pz = bz + tz * (uFrac * halfW) + nz * frontN;
        pushTrimStripFaces(buf, px, ySolidTop, pz, tx, tz, nx, nz, 0.025, 0.025, railBarH, false, false, true);
      }
    }
  });

  // 两侧建筑隐私挡板翼墙（城中核心区保留完整立体光影口袋；1.35km 外圈略去以节省数百万不可见三角面）
  if (!isOuter) {
    paintBucket(buckets.secondary, slabHex, (buf) => {
      const wingH = 1.65;
      for (const s of [-1, 1]) {
        const wx = bx + tx * (s * (halfW - 0.06)) + nx * (proj * 0.34);
        const wz = bz + tz * (s * (halfW - 0.06)) + nz * (proj * 0.34);
        pushOrientedBoxFlags(buf, wx, ySlabTop, wz, tx, tz, nx, nz, 0.07, proj * 0.34, wingH, true, false, false);
      }
    });
  }

  // 3. 角落简洁日漫风格空调外机（稳贴阳台转角，绝不悬空！）
  if (opts.withAc && width >= 2.4) {
    const side = opts.acSide >= 0 ? 1 : -1;
    const acU = side * (halfW - 0.46);
    const acN = 0.24;
    const ax = bx + tx * acU + nx * acN;
    const az = bz + tz * acU + nz * acN;
    paintBucket(buckets.secondary, 0xe4e8ee, (buf) => {
      pushOrientedBoxFlags(buf, ax, ySlabTop, az, tx, tz, nx, nz, 0.32, 0.16, 0.50, true, false, false);
    });
    paintBucket(buckets.secondary, 0x3b4452, (buf) => {
      // 空调格栅单正面贴片（2 tris 替代 6 tris 扁盒）
      pushTrimStripFaces(buf, ax + nx * 0.165, ySlabTop + 0.07, az + nz * 0.165, tx, tz, nx, nz, 0.17, 0.012, 0.34, false, false, false);
    });
  }
}

function emitBalconyAssemblyVC(buckets, railHex, slabHex, bx, fy, bz, tx, tz, nx, nz, width, proj, railH, includeInnerBack = true, mobileLite = false) {
  const slabT = 0.22;
  const railT = 0.18;
  const halfW = width * 0.5;

  const slabDepth = proj + 0.18;
  const slabCx = bx + nx * ((proj + 0.06) * 0.5 - 0.06);
  const slabCz = bz + nz * ((proj + 0.06) * 0.5 - 0.06);
  paintBucket(buckets.secondary, slabHex, (buf) => {
    pushOrientedBoxFlags(buf, slabCx, fy - slabT * 0.5, slabCz, tx, tz, nx, nz, halfW + 0.05, slabDepth * 0.5, slabT, true, true, false);
  });

  const y0 = fy + slabT * 0.5;
  const y1 = y0 + railH;
  const pBack = -0.06;
  const pOut = proj;
  const pIn = Math.max(0.15, proj - railT);
  const wOut = halfW;
  const wIn = Math.max(0.2, halfW - railT);

  const pt = (su, sv, y) => [bx + tx * su + nx * sv, y, bz + tz * su + nz * sv];

  const oBL0 = pt(-wOut, pBack, y0), oBL1 = pt(-wOut, pBack, y1);
  const oFL0 = pt(-wOut, pOut, y0),  oFL1 = pt(-wOut, pOut, y1);
  const oFR0 = pt(wOut, pOut, y0),   oFR1 = pt(wOut, pOut, y1);
  const oBR0 = pt(wOut, pBack, y0),  oBR1 = pt(wOut, pBack, y1);

  const iBL1 = pt(-wIn, pBack, y1);
  const iFL0 = pt(-wIn, pIn, y0),    iFL1 = pt(-wIn, pIn, y1);
  const iFR0 = pt(wIn, pIn, y0),     iFR1 = pt(wIn, pIn, y1);
  const iBR1 = pt(wIn, pBack, y1);

  paintBucket(buckets.primary, railHex, (pb) => {
    pushQuadOriented(pb, oFL0, oFR0, oFR1, oFL1, nx, 0, nz);
    pushQuadOriented(pb, oBL0, oFL0, oFL1, oBL1, -tx, 0, -tz);
    pushQuadOriented(pb, oFR0, oBR0, oBR1, oFR1, tx, 0, tz);
    if (includeInnerBack) {
      pushQuadOriented(pb, iFR0, iFL0, iFL1, iFR1, -nx, 0, -nz);
    }
    pushQuadOriented(pb, oFL1, oFR1, iFR1, iFL1, 0, 1, 0);
    if (!mobileLite) {
      pushQuadOriented(pb, oBL1, oFL1, iFL1, iBL1, 0, 1, 0);
      pushQuadOriented(pb, oFR1, oBR1, iBR1, iFR1, 0, 1, 0);
    }
  });
}

function emitParapetWallVC(buckets, wallHex, copingHex, ring, yBase, height, thickness, minDim, mobileLite = false, isOuterRing = false) {
  const innerRing = safeOffsetRing(ring, -thickness, minDim);
  if (!innerRing || innerRing.length !== ring.length) {
    paintBucket(buckets.primary, wallHex, (buf) => {
      emitSolidRingBand(buf, ring, yBase, yBase + height, true, false);
    });
    return;
  }

  const yTop = yBase + height;
  paintBucket(buckets.primary, wallHex, (buf) => {
    extrudeRingWalls(buf, ring, yBase, yTop, false);
    if (!(mobileLite && isOuterRing)) {
      extrudeRingWalls(buf, innerRing, yBase, yTop, true);
    }
  });
  if (mobileLite) {
    paintBucket(buckets.secondary, copingHex, (buf) => {
      emitRingAnnulusCap(buf, ring, innerRing, yTop, true);
    });
    return;
  }
  const copingOuter = safeOffsetRing(ring, 0.06, minDim) || ring;
  paintBucket(buckets.secondary, copingHex, (buf) => {
    // emitWallCollar 已封闭 yTop+0.04 顶面与 yTop-0.14 底面，省去被压顶内部完全埋没的重复环带盖板
    emitWallCollar(buf, copingOuter, innerRing, yTop - 0.14, yTop + 0.04);
  });
}

function emitArcadeColumns(buf, ring, edges, y0, y1, spacing, colSize) {
  const h = y1 - y0;
  if (h < 0.5) return;
  const half = colSize * 0.5;
  const minCornerDistSq = (colSize * 1.35) * (colSize * 1.35);
  let lastCx = Infinity;
  let lastCz = Infinity;
  let firstCx = Infinity;
  let firstCz = Infinity;

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const cx = e.x0 - e.nx * (half * 0.7) + e.tx * (half * 0.7);
    const cz = e.z0 - e.nz * (half * 0.7) + e.tz * (half * 0.7);
    const dPrevSq = (cx - lastCx) * (cx - lastCx) + (cz - lastCz) * (cz - lastCz);
    const dFirstSq = i === edges.length - 1 ? (cx - firstCx) * (cx - firstCx) + (cz - firstCz) * (cz - firstCz) : Infinity;
    if (dPrevSq >= minCornerDistSq && dFirstSq >= minCornerDistSq) {
      pushOrientedBoxFlags(buf, cx, y0, cz, e.tx, e.tz, e.nx, e.nz, half, half, h, false, false, true);
      lastCx = cx;
      lastCz = cz;
      if (firstCx === Infinity) {
        firstCx = cx;
        firstCz = cz;
      }
    }

    if (e.len < spacing * 1.35) continue;
    const count = Math.min(8, Math.floor(e.len / spacing) - 1);
    if (count < 1) continue;
    const step = e.len / (count + 1);
    for (let k = 1; k <= count; k++) {
      const dist = k * step;
      const px = e.x0 + e.tx * dist - e.nx * (half * 0.75);
      const pz = e.z0 + e.tz * dist - e.nz * (half * 0.75);
      pushOrientedBoxFlags(buf, px, y0, pz, e.tx, e.tz, e.nx, e.nz, half, half, h, false, false, true);
    }
  }
}

function emitFacadePilasters(buf, edges, y0, y1, spacing, width, depth, outward) {
  const h = y1 - y0;
  if (h < 0.6) return;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const centerN = outward - halfD;

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.len < 2.2) continue;

    const endOffset = Math.min(halfW * 0.9, e.len * 0.25);
    const xA = e.x0 + e.tx * endOffset + e.nx * centerN;
    const zA = e.z0 + e.tz * endOffset + e.nz * centerN;
    pushOrientedBoxFlags(buf, xA, y0, zA, e.tx, e.tz, e.nx, e.nz, halfW, halfD, h, false, false, false);

    const xB = e.x1 - e.tx * endOffset + e.nx * centerN;
    const zB = e.z1 - e.tz * endOffset + e.nz * centerN;
    pushOrientedBoxFlags(buf, xB, y0, zB, e.tx, e.tz, e.nx, e.nz, halfW, halfD, h, false, false, false);

    if (e.len < spacing * 1.4) continue;
    const count = Math.min(14, Math.floor(e.len / spacing) - 1);
    if (count < 1) continue;
    const step = e.len / (count + 1);
    for (let k = 1; k <= count; k++) {
      const dist = k * step;
      const px = e.x0 + e.tx * dist + e.nx * centerN;
      const pz = e.z0 + e.tz * dist + e.nz * centerN;
      pushOrientedBoxFlags(buf, px, y0, pz, e.tx, e.tz, e.nx, e.nz, halfW, halfD, h, false, false, false);
    }
  }
}

function emitRooftopEquipment(info, pentX, pentZ, roofDeckY, pentW, pentD, maxRadius, density = 1) {
  if (info.mobileLite) return;
  const { obb, hash, buckets, instances, pal } = info;
  const avail = maxRadius - Math.max(pentW, pentD) * 0.5;
  if (avail < 0.75) return;

  const rotY = Math.atan2(-obb.uz, obb.ux);
  const shift = Math.min(maxRadius * 0.58, pentW * 0.5 + 1.15);
  const side = hash > 0.5 ? 1 : -1;

  const tx = pentX + obb.ux * (side * shift) + obb.vx * (side * 0.45);
  const tz = pentZ + obb.uz * (side * shift) + obb.vz * (side * 0.45);
  const tankR = clamp(0.55 + hash * 0.35, 0.55, 0.95);
  const tankH = clamp(1.35 + hash * 0.65, 1.35, 2.05);

  if (instances && Array.isArray(instances.waterTanks)) {
    instances.waterTanks.push({
      x: tx,
      y: roofDeckY,
      z: tz,
      sx: tankR * 2,
      sy: tankH,
      sz: tankR * 2,
      rotY,
      colorHex: 0xd4dbe2,
    });
  } else {
    paintBucket(buckets.secondary, 0xd4dbe2, (buf) => {
      emitOctagonalTank(buf, tx, roofDeckY, tz, tankR, tankH);
    });
  }

  const acCount = density >= 2 && avail > 1.5 ? 2 : 1;
  for (let k = 0; k < acCount; k++) {
    const signU = k === 0 ? -side : side;
    const signV = k === 0 ? -0.6 : -1.0;
    const ax =
      pentX +
      obb.ux * (signU * Math.min(shift, maxRadius * 0.52)) +
      obb.vx * (signV * Math.min(pentD * 0.35, maxRadius * 0.45));
    const az =
      pentZ +
      obb.uz * (signU * Math.min(shift, maxRadius * 0.52)) +
      obb.vz * (signV * Math.min(pentD * 0.35, maxRadius * 0.45));
    const sx = 1.15 + k * 0.25;
    const sy = 0.95 + hash * 0.35;
    const sz = 0.85;

    if (instances && Array.isArray(instances.acUnits)) {
      instances.acUnits.push({ x: ax, y: roofDeckY, z: az, sx, sy, sz, rotY, colorHex: pal.accentHex });
    } else {
      paintBucket(buckets.secondary, pal.accentHex, (buf) => {
        pushOrientedBox(buf, ax, roofDeckY, az, obb.ux, obb.uz, obb.vx, obb.vz, sx * 0.5, sz * 0.5, sy, true);
      });
    }
  }
}

function emitOctagonalTank(buf, cx, y0, cz, r, h) {
  const segs = 8;
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = -(i / segs) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  extrudeRingWalls(buf, ring, y0, y0 + h, false);
  emitFlatPolygonCap(buf, ring, y0 + h, true);
}

/* ============================================================================
 * 底层纯几何原语（严格保证法线朝外 + 零 NaN + Concave 安全三角化）
 * ============================================================================ */

function extrudeRingWalls(buf, ring, y0, y1, invert = false) {
  if (y1 <= y0 + 1e-4) return;
  const n = ring.length;
  if (buf.ensure) {
    const d = buf.ensure(n * 18);
    let o = buf.length;
    if (!invert) {
      for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[i + 1 === n ? 0 : i + 1];
        const x0 = a[0], z0 = a[1], x1 = b[0], z1 = b[1];
        d[o++] = x0; d[o++] = y0; d[o++] = z0;
        d[o++] = x1; d[o++] = y0; d[o++] = z1;
        d[o++] = x1; d[o++] = y1; d[o++] = z1;
        d[o++] = x0; d[o++] = y0; d[o++] = z0;
        d[o++] = x1; d[o++] = y1; d[o++] = z1;
        d[o++] = x0; d[o++] = y1; d[o++] = z0;
      }
    } else {
      for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[i + 1 === n ? 0 : i + 1];
        const x0 = a[0], z0 = a[1], x1 = b[0], z1 = b[1];
        d[o++] = x0; d[o++] = y0; d[o++] = z0;
        d[o++] = x1; d[o++] = y1; d[o++] = z1;
        d[o++] = x1; d[o++] = y0; d[o++] = z1;
        d[o++] = x0; d[o++] = y0; d[o++] = z0;
        d[o++] = x0; d[o++] = y1; d[o++] = z0;
        d[o++] = x1; d[o++] = y1; d[o++] = z1;
      }
    }
    buf.length = o;
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const x0 = a[0];
    const z0 = a[1];
    const x1 = b[0];
    const z1 = b[1];
    if (!invert) {
      buf.push(
        x0, y0, z0, x1, y0, z1, x1, y1, z1,
        x0, y0, z0, x1, y1, z1, x0, y1, z0
      );
    } else {
      buf.push(
        x0, y0, z0, x1, y1, z1, x1, y0, z1,
        x0, y0, z0, x0, y1, z0, x1, y1, z1
      );
    }
  }
}

function emitWallCollar(buf, outerRing, innerRing, y0, y1) {
  if (y1 <= y0 + 1e-4) return;
  extrudeRingWalls(buf, outerRing, y0, y1, false);
  if (innerRing && innerRing.length === outerRing.length) {
    emitRingAnnulusCap(buf, outerRing, innerRing, y1, true);
    emitRingAnnulusCap(buf, outerRing, innerRing, y0, false);
  }
}

function emitSolidRingBand(buf, ring, y0, y1, capTop = true, capBottom = false) {
  if (y1 <= y0 + 1e-4) return;
  extrudeRingWalls(buf, ring, y0, y1, false);
  if (capTop) emitFlatPolygonCap(buf, ring, y1, true);
  if (capBottom) emitFlatPolygonCap(buf, ring, y0, false);
}

function emitRingAnnulusCap(buf, outerRing, innerRing, y, faceUp = true) {
  const n = outerRing.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const o0 = outerRing[i];
    const o1 = outerRing[j];
    const i0 = innerRing[i];
    const i1 = innerRing[j];
    if (faceUp) {
      pushTriUp(buf, o0[0], y, o0[1], o1[0], y, o1[1], i1[0], y, i1[1]);
      pushTriUp(buf, o0[0], y, o0[1], i1[0], y, i1[1], i0[0], y, i0[1]);
    } else {
      pushTriDown(buf, o0[0], y, o0[1], o1[0], y, o1[1], i1[0], y, i1[1]);
      pushTriDown(buf, o0[0], y, o0[1], i1[0], y, i1[1], i0[0], y, i0[1]);
    }
  }
}

function emitFlatPolygonCap(buf, ring, y, faceUp = true) {
  const n = ring.length;
  if (n < 3) return;

  if (n === 3) {
    if (faceUp) {
      pushTriUp(buf, ring[0][0], y, ring[0][1], ring[1][0], y, ring[1][1], ring[2][0], y, ring[2][1]);
    } else {
      pushTriDown(buf, ring[0][0], y, ring[0][1], ring[1][0], y, ring[1][1], ring[2][0], y, ring[2][1]);
    }
    return;
  }

  if (n === 4 && isConvexQuad(ring)) {
    if (faceUp) {
      pushTriUp(buf, ring[0][0], y, ring[0][1], ring[1][0], y, ring[1][1], ring[2][0], y, ring[2][1]);
      pushTriUp(buf, ring[0][0], y, ring[0][1], ring[2][0], y, ring[2][1], ring[3][0], y, ring[3][1]);
    } else {
      pushTriDown(buf, ring[0][0], y, ring[0][1], ring[1][0], y, ring[1][1], ring[2][0], y, ring[2][1]);
      pushTriDown(buf, ring[0][0], y, ring[0][1], ring[2][0], y, ring[2][1], ring[3][0], y, ring[3][1]);
    }
    return;
  }

  const contour = new Array(n);
  for (let i = 0; i < n; i++) {
    contour[i] = new THREE.Vector2(ring[i][0], ring[i][1]);
  }
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    const a = ring[f[0]];
    const b = ring[f[1]];
    const c = ring[f[2]];
    if (faceUp) {
      pushTriUp(buf, a[0], y, a[1], b[0], y, b[1], c[0], y, c[1]);
    } else {
      pushTriDown(buf, a[0], y, a[1], b[0], y, b[1], c[0], y, c[1]);
    }
  }
}

/**
 * 细长建筑饰条轻量原语（仅输出外露正面及可选顶/底/两侧面，剔除贴墙背面与微米级端头封盖）
 */
function pushTrimStripFaces(
  buf,
  cx,
  y0,
  cz,
  ux,
  uz,
  vx,
  vz,
  halfU,
  halfV,
  height,
  includeTop = true,
  includeBottom = false,
  includeSides = false
) {
  if (height <= 1e-4 || halfU <= 1e-4 || halfV <= 1e-4) return;
  const y1 = y0 + height;

  const cross = ux * vz - uz * vx;
  const sv = cross >= 0 ? 1 : -1;
  const vxv = vx * sv;
  const vzv = vz * sv;

  const p0x = cx - ux * halfU - vxv * halfV;
  const p0z = cz - uz * halfU - vzv * halfV;
  const p1x = cx + ux * halfU - vxv * halfV;
  const p1z = cz + uz * halfU - vzv * halfV;
  const p2x = cx + ux * halfU + vxv * halfV;
  const p2z = cz + uz * halfU + vzv * halfV;
  const p3x = cx - ux * halfU + vxv * halfV;
  const p3z = cz - uz * halfU + vzv * halfV;

  // 外露主立面（严格朝向 +vx, +vz 街道外侧）
  if (buf.push18) {
    if (sv >= 0) {
      buf.push18(
        p3x, y0, p3z, p2x, y0, p2z, p2x, y1, p2z,
        p3x, y0, p3z, p2x, y1, p2z, p3x, y1, p3z
      );
    } else {
      buf.push18(
        p1x, y0, p1z, p0x, y0, p0z, p0x, y1, p0z,
        p1x, y0, p1z, p0x, y1, p0z, p1x, y1, p1z
      );
    }
    if (includeSides) {
      buf.push18(
        p0x, y0, p0z, p3x, y0, p3z, p3x, y1, p3z,
        p0x, y0, p0z, p3x, y1, p3z, p0x, y1, p0z
      );
      buf.push18(
        p2x, y0, p2z, p1x, y0, p1z, p1x, y1, p1z,
        p2x, y0, p2z, p1x, y1, p1z, p2x, y1, p2z
      );
    }
  } else {
    if (sv >= 0) {
      buf.push(
        p3x, y0, p3z, p2x, y0, p2z, p2x, y1, p2z,
        p3x, y0, p3z, p2x, y1, p2z, p3x, y1, p3z
      );
    } else {
      buf.push(
        p1x, y0, p1z, p0x, y0, p0z, p0x, y1, p0z,
        p1x, y0, p1z, p0x, y1, p0z, p1x, y1, p1z
      );
    }
    if (includeSides) {
      buf.push(
        p0x, y0, p0z, p3x, y0, p3z, p3x, y1, p3z,
        p0x, y0, p0z, p3x, y1, p3z, p0x, y1, p0z,
        p2x, y0, p2z, p1x, y0, p1z, p1x, y1, p1z,
        p2x, y0, p2z, p1x, y1, p1z, p2x, y1, p2z
      );
    }
  }
  if (includeTop) {
    pushTriUp(buf, p0x, y1, p0z, p3x, y1, p3z, p2x, y1, p2z);
    pushTriUp(buf, p0x, y1, p0z, p2x, y1, p2z, p1x, y1, p1z);
  }
  if (includeBottom) {
    pushTriDown(buf, p0x, y0, p0z, p3x, y0, p3z, p2x, y0, p2z);
    pushTriDown(buf, p0x, y0, p0z, p2x, y0, p2z, p1x, y0, p1z);
  }
}

function pushOrientedBoxFlags(
  buf,
  cx,
  y0,
  cz,
  ux,
  uz,
  vx,
  vz,
  halfU,
  halfV,
  height,
  includeTop = true,
  includeBottom = false,
  includeBackV = true
) {
  if (height <= 1e-4 || halfU <= 1e-4 || halfV <= 1e-4) return;
  const y1 = y0 + height;

  const cross = ux * vz - uz * vx;
  const sv = cross >= 0 ? 1 : -1;
  const vxv = vx * sv;
  const vzv = vz * sv;

  const p0x = cx - ux * halfU - vxv * halfV;
  const p0z = cz - uz * halfU - vzv * halfV;
  const p1x = cx + ux * halfU - vxv * halfV;
  const p1z = cz + uz * halfU - vzv * halfV;
  const p2x = cx + ux * halfU + vxv * halfV;
  const p2z = cz + uz * halfU + vzv * halfV;
  const p3x = cx - ux * halfU + vxv * halfV;
  const p3z = cz - uz * halfU + vzv * halfV;

  if (buf.ensure) {
    const d = buf.ensure(includeBackV ? 72 : 54);
    let o = buf.length;
    d[o++] = p0x; d[o++] = y0; d[o++] = p0z; d[o++] = p3x; d[o++] = y0; d[o++] = p3z; d[o++] = p3x; d[o++] = y1; d[o++] = p3z;
    d[o++] = p0x; d[o++] = y0; d[o++] = p0z; d[o++] = p3x; d[o++] = y1; d[o++] = p3z; d[o++] = p0x; d[o++] = y1; d[o++] = p0z;
    d[o++] = p3x; d[o++] = y0; d[o++] = p3z; d[o++] = p2x; d[o++] = y0; d[o++] = p2z; d[o++] = p2x; d[o++] = y1; d[o++] = p2z;
    d[o++] = p3x; d[o++] = y0; d[o++] = p3z; d[o++] = p2x; d[o++] = y1; d[o++] = p2z; d[o++] = p3x; d[o++] = y1; d[o++] = p3z;
    d[o++] = p2x; d[o++] = y0; d[o++] = p2z; d[o++] = p1x; d[o++] = y0; d[o++] = p1z; d[o++] = p1x; d[o++] = y1; d[o++] = p1z;
    d[o++] = p2x; d[o++] = y0; d[o++] = p2z; d[o++] = p1x; d[o++] = y1; d[o++] = p1z; d[o++] = p2x; d[o++] = y1; d[o++] = p2z;
    if (includeBackV) {
      d[o++] = p1x; d[o++] = y0; d[o++] = p1z; d[o++] = p0x; d[o++] = y0; d[o++] = p0z; d[o++] = p0x; d[o++] = y1; d[o++] = p0z;
      d[o++] = p1x; d[o++] = y0; d[o++] = p1z; d[o++] = p0x; d[o++] = y1; d[o++] = p0z; d[o++] = p1x; d[o++] = y1; d[o++] = p1z;
    }
    buf.length = o;
  } else {
    buf.push(
      p0x, y0, p0z, p3x, y0, p3z, p3x, y1, p3z,
      p0x, y0, p0z, p3x, y1, p3z, p0x, y1, p0z,
      p3x, y0, p3z, p2x, y0, p2z, p2x, y1, p2z,
      p3x, y0, p3z, p2x, y1, p2z, p3x, y1, p3z,
      p2x, y0, p2z, p1x, y0, p1z, p1x, y1, p1z,
      p2x, y0, p2z, p1x, y1, p1z, p2x, y1, p2z
    );
    if (includeBackV) {
      buf.push(
        p1x, y0, p1z, p0x, y0, p0z, p0x, y1, p0z,
        p1x, y0, p1z, p0x, y1, p0z, p1x, y1, p1z
      );
    }
  }
  if (includeTop) {
    pushTriUp(buf, p0x, y1, p0z, p3x, y1, p3z, p2x, y1, p2z);
    pushTriUp(buf, p0x, y1, p0z, p2x, y1, p2z, p1x, y1, p1z);
  }
  if (includeBottom) {
    pushTriDown(buf, p0x, y0, p0z, p3x, y0, p3z, p2x, y0, p2z);
    pushTriDown(buf, p0x, y0, p0z, p2x, y0, p2z, p1x, y0, p1z);
  }
}

function pushOrientedBox(
  buf,
  cx,
  y0,
  cz,
  ux,
  uz,
  vx,
  vz,
  halfU,
  halfV,
  height,
  skipBottom = false,
  outlineBuf = null
) {
  if (height <= 1e-4 || halfU <= 1e-4 || halfV <= 1e-4) return;
  const y1 = y0 + height;

  const cross = ux * vz - uz * vx;
  const sv = cross >= 0 ? 1 : -1;
  const vxv = vx * sv;
  const vzv = vz * sv;

  const p0x = cx - ux * halfU - vxv * halfV;
  const p0z = cz - uz * halfU - vzv * halfV;
  const p1x = cx + ux * halfU - vxv * halfV;
  const p1z = cz + uz * halfU - vzv * halfV;
  const p2x = cx + ux * halfU + vxv * halfV;
  const p2z = cz + uz * halfU + vzv * halfV;
  const p3x = cx - ux * halfU + vxv * halfV;
  const p3z = cz - uz * halfU + vzv * halfV;

  if (buf.ensure) {
    const d = buf.ensure(72);
    let o = buf.length;
    d[o++] = p0x; d[o++] = y0; d[o++] = p0z; d[o++] = p3x; d[o++] = y0; d[o++] = p3z; d[o++] = p3x; d[o++] = y1; d[o++] = p3z;
    d[o++] = p0x; d[o++] = y0; d[o++] = p0z; d[o++] = p3x; d[o++] = y1; d[o++] = p3z; d[o++] = p0x; d[o++] = y1; d[o++] = p0z;
    d[o++] = p3x; d[o++] = y0; d[o++] = p3z; d[o++] = p2x; d[o++] = y0; d[o++] = p2z; d[o++] = p2x; d[o++] = y1; d[o++] = p2z;
    d[o++] = p3x; d[o++] = y0; d[o++] = p3z; d[o++] = p2x; d[o++] = y1; d[o++] = p2z; d[o++] = p3x; d[o++] = y1; d[o++] = p3z;
    d[o++] = p2x; d[o++] = y0; d[o++] = p2z; d[o++] = p1x; d[o++] = y0; d[o++] = p1z; d[o++] = p1x; d[o++] = y1; d[o++] = p1z;
    d[o++] = p2x; d[o++] = y0; d[o++] = p2z; d[o++] = p1x; d[o++] = y1; d[o++] = p1z; d[o++] = p2x; d[o++] = y1; d[o++] = p2z;
    d[o++] = p1x; d[o++] = y0; d[o++] = p1z; d[o++] = p0x; d[o++] = y0; d[o++] = p0z; d[o++] = p0x; d[o++] = y1; d[o++] = p0z;
    d[o++] = p1x; d[o++] = y0; d[o++] = p1z; d[o++] = p0x; d[o++] = y1; d[o++] = p0z; d[o++] = p1x; d[o++] = y1; d[o++] = p1z;
    buf.length = o;
  } else {
    buf.push(
      p0x, y0, p0z, p3x, y0, p3z, p3x, y1, p3z,
      p0x, y0, p0z, p3x, y1, p3z, p0x, y1, p0z,
      p3x, y0, p3z, p2x, y0, p2z, p2x, y1, p2z,
      p3x, y0, p3z, p2x, y1, p2z, p3x, y1, p3z,
      p2x, y0, p2z, p1x, y0, p1z, p1x, y1, p1z,
      p2x, y0, p2z, p1x, y1, p1z, p2x, y1, p2z,
      p1x, y0, p1z, p0x, y0, p0z, p0x, y1, p0z,
      p1x, y0, p1z, p0x, y1, p0z, p1x, y1, p1z
    );
  }

  pushTriUp(buf, p0x, y1, p0z, p3x, y1, p3z, p2x, y1, p2z);
  pushTriUp(buf, p0x, y1, p0z, p2x, y1, p2z, p1x, y1, p1z);

  if (!skipBottom) {
    pushTriDown(buf, p0x, y0, p0z, p3x, y0, p3z, p2x, y0, p2z);
    pushTriDown(buf, p0x, y0, p0z, p2x, y0, p2z, p1x, y0, p1z);
  }

  if (outlineBuf) {
    pushLine(outlineBuf, p0x, y1, p0z, p3x, y1, p3z);
    pushLine(outlineBuf, p3x, y1, p3z, p2x, y1, p2z);
    pushLine(outlineBuf, p2x, y1, p2z, p1x, y1, p1z);
    pushLine(outlineBuf, p1x, y1, p1z, p0x, y1, p0z);
  }
}

function pushTriUp(buf, x0, y0, z0, x1, y1, z1, x2, y2, z2) {
  const crossY = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
  if (buf.push9) {
    if (crossY >= 0) buf.push9(x0, y0, z0, x1, y1, z1, x2, y2, z2);
    else buf.push9(x0, y0, z0, x2, y2, z2, x1, y1, z1);
  } else if (crossY >= 0) {
    buf.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  } else {
    buf.push(x0, y0, z0, x2, y2, z2, x1, y1, z1);
  }
}

function pushTriDown(buf, x0, y0, z0, x1, y1, z1, x2, y2, z2) {
  const crossY = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
  if (buf.push9) {
    if (crossY <= 0) buf.push9(x0, y0, z0, x1, y1, z1, x2, y2, z2);
    else buf.push9(x0, y0, z0, x2, y2, z2, x1, y1, z1);
  } else if (crossY <= 0) {
    buf.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  } else {
    buf.push(x0, y0, z0, x2, y2, z2, x1, y1, z1);
  }
}

function pushTriOrientedCoords(buf, ax, ay, az, bx, by, bz, cx, cy, cz, refNx, refNy, refNz) {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  if (buf.push9) {
    if (nx * refNx + ny * refNy + nz * refNz >= 0) buf.push9(ax, ay, az, bx, by, bz, cx, cy, cz);
    else buf.push9(ax, ay, az, cx, cy, cz, bx, by, bz);
  } else if (nx * refNx + ny * refNy + nz * refNz >= 0) {
    buf.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  } else {
    buf.push(ax, ay, az, cx, cy, cz, bx, by, bz);
  }
}

function pushQuadOrientedCoords(buf, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, refNx, refNy, refNz) {
  pushTriOrientedCoords(buf, ax, ay, az, bx, by, bz, cx, cy, cz, refNx, refNy, refNz);
  pushTriOrientedCoords(buf, ax, ay, az, cx, cy, cz, dx, dy, dz, refNx, refNy, refNz);
}

function pushTriOriented(buf, a, b, c, refNx, refNy, refNz) {
  pushTriOrientedCoords(buf, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], refNx, refNy, refNz);
}

function pushQuadOriented(buf, a, b, c, d, refNx, refNy, refNz) {
  pushTriOrientedCoords(buf, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], refNx, refNy, refNz);
  pushTriOrientedCoords(buf, a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], refNx, refNy, refNz);
}

/* ============================================================================
 * 建筑折痕轮廓线辅助
 * ============================================================================ */

function pushLine(buf, x0, y0, z0, x1, y1, z1) {
  if (!buf) return;
  if (buf.push6) buf.push6(x0, y0, z0, x1, y1, z1);
  else buf.push(x0, y0, z0, x1, y1, z1);
}

function pushLinePt(buf, a, b) {
  if (!buf) return;
  if (buf.push6) buf.push6(a[0], a[1], a[2], b[0], b[1], b[2]);
  else buf.push(a[0], a[1], a[2], b[0], b[1], b[2]);
}

function emitRingOutline(buf, ring, y) {
  if (!buf || !ring || ring.length < 2) return;
  const n = ring.length;
  if (buf.ensure) {
    const d = buf.ensure(n * 6);
    let o = buf.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[i + 1 === n ? 0 : i + 1];
      d[o++] = a[0]; d[o++] = y; d[o++] = a[1];
      d[o++] = b[0]; d[o++] = y; d[o++] = b[1];
    }
    buf.length = o;
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    buf.push(a[0], y, a[1], b[0], y, b[1]);
  }
}

function emitCornerVerticalOutlines(buf, ring, edges, y0, y1) {
  if (!buf || !ring || !edges || ring.length < 3) return;
  const n = edges.length;
  const hasPush6 = Boolean(buf.push6);
  for (let i = 0; i < n; i++) {
    const prev = edges[(i - 1 + n) % n];
    const curr = edges[i];
    const dot = prev.tx * curr.tx + prev.tz * curr.tz;
    if (dot < 0.927) {
      const p = ring[i];
      if (hasPush6) buf.push6(p[0], y0, p[1], p[0], y1, p[1]);
      else buf.push(p[0], y0, p[1], p[0], y1, p[1]);
    }
  }
}

/* ============================================================================
 * 多边形几何分析：规范化、安全偏置、OBB、内部安全落点、临街边判定
 * ============================================================================ */

function signedArea2(ring) {
  let s = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s;
}

function normalizeRingCCW(rawRing) {
  const out = [];
  for (let i = 0; i < rawRing.length; i++) {
    const p = rawRing[i];
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.12) {
      out.push([p[0], p[1]]);
    }
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.12) {
      out.pop();
    }
  }
  if (out.length < 3) return null;

  const sa2 = signedArea2(out);
  if (Math.abs(sa2) < 1e-4) return null;
  if (sa2 > 0) out.reverse();

  // 清除 GIS 直线墙上的严格共线冗余顶点（垂直偏离 <0.05m 且夹角 <2.5°），保持建筑真实轮廓 100% 精确
  if (out.length > 4) {
    const simp = [];
    const m = out.length;
    for (let i = 0; i < m; i++) {
      const prev = out[(i - 1 + m) % m];
      const curr = out[i];
      const next = out[(i + 1) % m];
      const ax = curr[0] - prev[0];
      const az = curr[1] - prev[1];
      const bx = next[0] - curr[0];
      const bz = next[1] - curr[1];
      const la = Math.hypot(ax, az);
      const lb = Math.hypot(bx, bz);
      if (la > 1e-4 && lb > 1e-4) {
        const dot = (ax * bx + az * bz) / (la * lb);
        if (dot > 0.999) {
          const cx = next[0] - prev[0];
          const cz = next[1] - prev[1];
          const lc = Math.hypot(cx, cz);
          const perp = lc > 1e-4 ? Math.abs(ax * cz - az * cx) / lc : 0;
          if (perp < 0.05) continue;
        }
      }
      simp.push(curr);
    }
    if (simp.length >= 3 && Math.abs(signedArea2(simp)) >= 1e-4) {
      return simp;
    }
  }

  return out;
}

let _lastEdgeMetaRing = null;
let _lastEdgeMetaVal = null;

export function resetBuildingDetailCaches() {
  _lastEdgeMetaRing = null;
  _lastEdgeMetaVal = null;
}

function buildEdgeMeta(ring) {
  if (ring === _lastEdgeMetaRing) return _lastEdgeMetaVal;
  const n = ring.length;
  const edges = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[i + 1 === n ? 0 : i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dz * dz) || 1e-6;
    const invLen = 1 / len;
    const tx = dx * invLen;
    const tz = dz * invLen;
    const nx = -tz;
    const nz = tx;
    edges[i] = {
      x0: a[0],
      z0: a[1],
      x1: b[0],
      z1: b[1],
      midX: (a[0] + b[0]) * 0.5,
      midZ: (a[1] + b[1]) * 0.5,
      tx,
      tz,
      nx,
      nz,
      len,
    };
  }
  _lastEdgeMetaRing = ring;
  _lastEdgeMetaVal = edges;
  return edges;
}

function safeOffsetRing(ring, offset, minDim = 10) {
  if (Math.abs(offset) < 1e-4) return ring;
  if (offset < 0 && Math.abs(offset) > minDim * 0.34) return null;

  const n = ring.length;
  const edges = buildEdgeMeta(ring);
  const out = new Array(n);

  for (let i = 0; i < n; i++) {
    const prev = edges[i === 0 ? n - 1 : i - 1];
    const curr = edges[i];
    const bx = prev.nx + curr.nx;
    const bz = prev.nz + curr.nz;
    const bLenSq = bx * bx + bz * bz;

    let sx;
    let sz;
    if (bLenSq < 0.08) {
      sx = curr.nx * offset;
      sz = curr.nz * offset;
    } else {
      const bLen = Math.sqrt(bLenSq);
      const scale = Math.min(1.65 / bLen, 2.0 / bLenSq);
      sx = bx * offset * scale;
      sz = bz * offset * scale;
    }

    const nx = ring[i][0] + sx;
    const nz = ring[i][1] + sz;
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) return null;
    out[i] = [nx, nz];
  }

  const newArea2 = signedArea2(out);
  if (newArea2 >= -1e-3) return null;
  if (offset < 0) {
    const origArea2 = signedArea2(ring);
    if (Math.abs(newArea2) < Math.abs(origArea2) * 0.16) return null;
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const ndx = out[j][0] - out[i][0];
      const ndz = out[j][1] - out[i][1];
      const dot = ndx * edges[i].tx + ndz * edges[i].tz;
      if (dot <= 0.05 * edges[i].len) {
        return null;
      }
    }
  }

  return out;
}

function computeOBB(ring) {
  const n = ring.length;
  let bestTx = 1;
  let bestTz = 0;
  let maxEdgeLenSq = -1;

  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[i + 1 === n ? 0 : i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lenSq = dx * dx + dz * dz;
    if (lenSq > maxEdgeLenSq) {
      maxEdgeLenSq = lenSq;
      const len = Math.sqrt(lenSq) || 1;
      bestTx = dx / len;
      bestTz = dz / len;
    }
  }

  let ux = bestTx;
  let uz = bestTz;
  let vx = -uz;
  let vz = ux;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (let i = 0; i < n; i++) {
    const px = ring[i][0];
    const pz = ring[i][1];
    const pu = px * ux + pz * uz;
    const pv = px * vx + pz * vz;
    if (pu < minU) minU = pu;
    if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv;
    if (pv > maxV) maxV = pv;
  }

  let lenU = Math.max(0.2, maxU - minU);
  let lenV = Math.max(0.2, maxV - minV);
  const midU = (minU + maxU) * 0.5;
  const midV = (minV + maxV) * 0.5;
  const cx = ux * midU + vx * midV;
  const cz = uz * midU + vz * midV;

  if (lenV > lenU) {
    const tmpLen = lenU;
    lenU = lenV;
    lenV = tmpLen;
    const oldUx = ux;
    const oldUz = uz;
    ux = vx;
    uz = vz;
    vx = -oldUx;
    vz = -oldUz;
  }

  const area = Math.abs(signedArea2(ring)) * 0.5;
  const obbArea = lenU * lenV;

  return {
    cx,
    cz,
    ux,
    uz,
    vx,
    vz,
    lenU,
    lenV,
    maxDim: lenU,
    minDim: lenV,
    rectangularity: obbArea > 1e-4 ? clamp(area / obbArea, 0, 1) : 0,
  };
}

function findInteriorPlacement(ring, obb) {
  if (pointInRingLocal(obb.cx, obb.cz, ring)) {
    const d = minDistToEdges(obb.cx, obb.cz, ring);
    if (d >= 1.2) {
      return { x: obb.cx, z: obb.cz, maxRadius: d };
    }
  }

  let bestX = obb.cx;
  let bestZ = obb.cz;
  let bestR = 0;

  for (let iu = -1; iu <= 1; iu++) {
    for (let iv = -1; iv <= 1; iv++) {
      const x = obb.cx + obb.ux * (iu * obb.lenU * 0.25) + obb.vx * (iv * obb.lenV * 0.25);
      const z = obb.cz + obb.uz * (iu * obb.lenU * 0.25) + obb.vz * (iv * obb.lenV * 0.25);
      if (!pointInRingLocal(x, z, ring)) continue;
      const d = minDistToEdges(x, z, ring);
      if (d > bestR) {
        bestR = d;
        bestX = x;
        bestZ = z;
      }
    }
  }

  if (bestR < 1.0 && ring.length >= 3) {
    const contour = ring.map((p) => new THREE.Vector2(p[0], p[1]));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const a = ring[f[0]];
      const b = ring[f[1]];
      const c = ring[f[2]];
      const x = (a[0] + b[0] + c[0]) / 3;
      const z = (a[1] + b[1] + c[1]) / 3;
      if (!pointInRingLocal(x, z, ring)) continue;
      const d = minDistToEdges(x, z, ring);
      if (d > bestR) {
        bestR = d;
        bestX = x;
        bestZ = z;
      }
    }
  }

  return { x: bestX, z: bestZ, maxRadius: bestR };
}

function detectStreetFacingEdges(edges, b, ctx) {
  const flags = new Uint8Array(edges.length);
  const roadFootprint = ctx && ctx.roadFootprint;

  if (roadFootprint && typeof roadFootprint.clearanceToOther === 'function') {
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.len < 2.8) continue;
      const px = e.midX + e.nx * 2.4;
      const pz = e.midZ + e.nz * 2.4;
      const clr = roadFootprint.clearanceToOther(px, pz, -1, -999, 1, 14);
      if (clr < 11.5) flags[i] = 1;
    }
    return flags;
  }

  if (b.streetDir && (b.streetDist ?? 999) < 16) {
    const sdx = b.streetDir[0];
    const sdz = b.streetDir[1];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.nx * sdx + e.nz * sdz > 0.42) flags[i] = 1;
    }
  }
  return flags;
}

function isConvexQuad(r) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = r[i];
    const b = r[(i + 1) % 4];
    const c = r[(i + 2) % 4];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-6) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

function pointInRingLocal(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function minDistToEdges(x, z, ring) {
  let minSq = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-8 ? ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = a[0] + t * dx;
    const pz = a[1] + t * dz;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function hash2D(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
