import * as THREE from 'three';
import { PLINTH_BOUNDS } from '../MapBounds.js';
import { createCreaseOutline } from '../../engine/ClayToonMaterials.js';

/**
 * Stage 3 跨江大桥建筑师级白膜精雕几何工具库（BridgeKit.js）
 * - 为百里柳江 9 座完全独立的跨江大桥提供统一坐标系、纵坡起拱、箱梁桥面、
 *   破冰尖端桥墩、3D 实体拱肋、空间扭转曲线扫掠、实例化拉索/吊杆与真 3D 钢桁架杆件。
 * - 所有河中桥墩底座默认深埋至 y = -12.5m（严格低于 riverBedY = -10.5m），杜绝任何悬空。
 * - 桥端默认延展 extend = 1.6m 平顺接入 Stage-1 桥头引道，消除缝隙与台阶。
 */

export const PIER_BASE_Y = Math.min(-12.5, PLINTH_BOUNDS.riverBedY - 2.0);
export const WATER_Y = PLINTH_BOUNDS.waterY;
export const DEFAULT_SHORE_EXTEND = 3.5;

/**
 * 标准化各桥接入参数 `docking`（兼容 @bridge-integrator 动态计算与单桥独立默认值）。
 */
export function normalizeDocking(docking, defaults) {
  const d = docking || {};
  const startPt = d.startPt || d.centerA || defaults.startPt;
  const endPt = d.endPt || d.centerB || defaults.endPt;
  const startY = Number.isFinite(d.startY) ? d.startY : defaults.startY;
  const endY = Number.isFinite(d.endY) ? d.endY : defaults.endY;
  const totalAsphaltW = Number.isFinite(d.totalAsphaltW)
    ? d.totalAsphaltW
    : Number.isFinite(d.asphaltWidth)
      ? d.asphaltWidth
      : defaults.totalAsphaltW;
  const startOuterW = Number.isFinite(d.startOuterW)
    ? d.startOuterW
    : Number.isFinite(defaults.startOuterW)
      ? defaults.startOuterW
      : totalAsphaltW + 0.90;
  const endOuterW = Number.isFinite(d.endOuterW)
    ? d.endOuterW
    : Number.isFinite(defaults.endOuterW)
      ? defaults.endOuterW
      : startOuterW;
  const sidewalkStart = Number.isFinite(d.sidewalkStart)
    ? d.sidewalkStart
    : (defaults.sidewalkStart ?? 0);
  const sidewalkEnd = Number.isFinite(d.sidewalkEnd)
    ? d.sidewalkEnd
    : (defaults.sidewalkEnd ?? 0);
  const extend = Number.isFinite(d.extend) ? d.extend : (defaults.extend ?? DEFAULT_SHORE_EXTEND);
  const extendStart = Number.isFinite(d.extendStart) ? d.extendStart : (defaults.extendStart ?? extend);
  const extendEnd = Number.isFinite(d.extendEnd) ? d.extendEnd : (defaults.extendEnd ?? extend);
  return {
    ...defaults,
    ...d,
    startPt,
    endPt,
    startY,
    endY,
    totalAsphaltW,
    startOuterW,
    endOuterW,
    sidewalkStart,
    sidewalkEnd,
    extend,
    extendStart,
    extendEnd,
  };
}

/**
 * 构建全桥线性变宽外缘 + 两端平滑内收人行道断面剖面（保证桥头 s=0 与桥尾 s=L 严格齐平马路外缘 ±0.00m）。
 */
export function makeDeckWidthProfile(frame, opts = {}) {
  const L = Math.max(0.001, frame.length);
  const hasExplicitOuter = Number.isFinite(opts.startOuterW) || Number.isFinite(opts.endOuterW);
  const startOuterW = Number.isFinite(opts.startOuterW)
    ? opts.startOuterW
    : Number.isFinite(opts.totalWidth)
      ? opts.totalWidth
      : 24;
  const endOuterW = Number.isFinite(opts.endOuterW) ? opts.endOuterW : startOuterW;
  const parapetWidth = opts.parapetWidth ?? 0.45;
  const sidewalkMid = Math.max(0, opts.sidewalkWidth ?? 1.6);
  const sidewalkStart = Math.max(
    0,
    Number.isFinite(opts.sidewalkStart) ? opts.sidewalkStart : (hasExplicitOuter ? 0 : sidewalkMid)
  );
  const sidewalkEnd = Math.max(
    0,
    Number.isFinite(opts.sidewalkEnd) ? opts.sidewalkEnd : (hasExplicitOuter ? 0 : sidewalkMid)
  );
  const sidewalkTaperLen = Math.max(1.0, opts.sidewalkTaperLen ?? 14.0);

  function totalWidthAt(s) {
    const u = Math.max(0, Math.min(1, s / L));
    const dockingWidth = startOuterW + (endOuterW - startOuterW) * u;
    if (!Number.isFinite(opts.midOuterW)) return dockingWidth;
    const blend = THREE.MathUtils.smoothstep(Math.min(s, L-s),0,sidewalkTaperLen);
    return dockingWidth + (opts.midOuterW-dockingWidth)*blend;
  }

  function halfTotalAt(s) {
    return totalWidthAt(s) * 0.5;
  }

  function sidewalkAt(s) {
    if (s <= 0) return sidewalkStart;
    if (s >= L) return sidewalkEnd;
    const halfL = L * 0.5;
    const effTaper = Math.min(sidewalkTaperLen, halfL);
    if (s <= halfL) {
      const t = Math.min(1, s / effTaper);
      const sm = t * t * (3 - 2 * t);
      return sidewalkStart + (sidewalkMid - sidewalkStart) * sm;
    }
    const t = Math.min(1, (L - s) / effTaper);
    const sm = t * t * (3 - 2 * t);
    return sidewalkEnd + (sidewalkMid - sidewalkEnd) * sm;
  }

  function halfRoadAt(s) {
    return Math.max(2.5, halfTotalAt(s) - sidewalkAt(s) - parapetWidth);
  }

  function halfParapetCenterAt(s) {
    return halfTotalAt(s) - parapetWidth * 0.5;
  }

  return {
    startOuterW,
    endOuterW,
    midOuterW: totalWidthAt(L * 0.5),
    parapetWidth,
    sidewalkMid,
    sidewalkStart,
    sidewalkEnd,
    sidewalkTaperLen,
    totalWidthAt,
    halfTotalAt,
    sidewalkAt,
    halfRoadAt,
    halfAsphaltAt: halfRoadAt,
    halfParapetCenterAt,
  };
}

/**
 * 便捷查询指定纵坐标 s 处的桥梁半外宽。
 */
export function getDeckHalfWidthAt(widthProfile, s) {
  return widthProfile.halfTotalAt(s);
}

const _up = new THREE.Vector3(0, 1, 0);
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();

/**
 * 安全获取 ClayToonMaterialLibrary 材质，若阶段 3 专用材质尚未注册则自动平滑回退。
 */
export function getBridgeMaterial(materialLib, key, fallbackKey = 'roadCurb') {
  if (materialLib && materialLib.materials && materialLib.materials[key]) {
    return materialLib.materials[key];
  }
  if (materialLib && typeof materialLib.get === 'function') {
    try {
      return materialLib.get(key);
    } catch {
      return materialLib.get(fallbackKey);
    }
  }
  throw new Error(`[BridgeKit] Missing materialLib or material key: ${key}`);
}

/**
 * 构造单座跨江大桥的局部右手/地理坐标系与纵坡高程函数。
 * - s: 沿桥轴线方向（startPt -> endPt），范围 [0, length]；岸端延展段 s < 0 或 s > length 自动平接 startY/endY
 * - t: 垂直桥轴线向右（面向 endPt 时的右侧：right = (-dirZ, dirX)）
 * - y: 世界高度（米，+Y 朝上）
 *
 * 注意：`yaw = Math.atan2(dirX, dirZ)` 对应 Three.js `rotation.y = yaw` 时，
 * 物体局部 +Z 指向 +s（桥轴向前），局部 +X 指向 -t（左侧），局部 -X 指向 +t（右侧）。
 */
export function makeBridgeFrame(startPt, endPt, opts = {}) {
  const startX = Array.isArray(startPt) ? startPt[0] : startPt.x;
  const startZ = Array.isArray(startPt) ? startPt[1] : startPt.z;
  const endX = Array.isArray(endPt) ? endPt[0] : endPt.x;
  const endZ = Array.isArray(endPt) ? endPt[1] : endPt.z;

  const dx = endX - startX;
  const dz = endZ - startZ;
  const length = Math.max(0.001, Math.hypot(dx, dz));
  const dirX = dx / length;
  const dirZ = dz / length;
  // 面向 endPt 时的右侧方向：forward x up = (dirX, 0, dirZ) x (0, 1, 0) = (-dirZ, 0, dirX)
  const rightX = -dirZ;
  const rightZ = dirX;
  const yaw = Math.atan2(dirX, dirZ);

  const startY = Number.isFinite(opts.startY) ? opts.startY : 0;
  const endY = Number.isFinite(opts.endY) ? opts.endY : startY;
  const camber = Number.isFinite(opts.camber) ? opts.camber : 0;
  const deckYFn = typeof opts.deckYFn === 'function' ? opts.deckYFn : null;

  function deckY(s) {
    if (deckYFn) return deckYFn(s);
    if (s <= 0) return startY;
    if (s >= length) return endY;
    const u = s / length;
    return startY + (endY - startY) * u + camber * 4 * u * (1 - u);
  }

  function deckSlope(s) {
    const eps = 0.25;
    return (deckY(s + eps) - deckY(s - eps)) / (2 * eps);
  }

  function toWorld(s, t = 0, y = 0) {
    return [
      startX + dirX * s + rightX * t,
      y,
      startZ + dirZ * s + rightZ * t,
    ];
  }

  function toWorldVec3(s, t = 0, y = 0, out = new THREE.Vector3()) {
    return out.set(
      startX + dirX * s + rightX * t,
      y,
      startZ + dirZ * s + rightZ * t
    );
  }

  return {
    startX,
    startZ,
    endX,
    endZ,
    startY,
    endY,
    camber,
    length,
    dirX,
    dirZ,
    rightX,
    rightZ,
    yaw,
    deckY,
    deckSlope,
    toWorld,
    toWorldVec3,
  };
}

/**
 * 高性能非索引三角网格收集器（支持任意定向四边形、棱柱、3D 截面扫掠与折痕描边）。
 * 同一座桥按材质分桶合并，兼顾 60FPS 与建筑师级棱角折痕细节。
 */
export class GeometryCollector {
  constructor() {
    this.positions = [];
  }

  get triangleCount() {
    return Math.floor(this.positions.length / 9);
  }

  pushTri(a, b, c) {
    if (
      !Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(a[2]) ||
      !Number.isFinite(b[0]) || !Number.isFinite(b[1]) || !Number.isFinite(b[2]) ||
      !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || !Number.isFinite(c[2])
    ) {
      return;
    }
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  }

  /**
   * 压入一个四边形，自动按期望外法线方向 (nx, ny, nz) 校正绕序，杜绝背面剔除透空。
   */
  pushQuadOriented(a, b, c, d, nx, ny, nz) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    const dot = cx * nx + cy * ny + cz * nz;
    if (dot >= 0) {
      this.pushTri(a, b, c);
      this.pushTri(a, c, d);
    } else {
      this.pushTri(a, c, b);
      this.pushTri(a, d, c);
    }
  }

  pushUpQuad(a, b, c, d) {
    this.pushQuadOriented(a, b, c, d, 0, 1, 0);
  }

  pushDownQuad(a, b, c, d) {
    this.pushQuadOriented(a, b, c, d, 0, -1, 0);
  }

  /**
   * 在桥坐标系 (s, t, y) 内压入一个六面实体方箱（自动保证 6 个面全部朝外）。
   */
  pushBridgeBox(frame, s0, s1, t0, t1, y0, y1) {
    const sa = Math.min(s0, s1), sb = Math.max(s0, s1);
    const ta = Math.min(t0, t1), tb = Math.max(t0, t1);
    const ya = Math.min(y0, y1), yb = Math.max(y0, y1);
    if (sb - sa < 1e-4 || tb - ta < 1e-4 || yb - ya < 1e-4) return;

    const p000 = frame.toWorld(sa, ta, ya);
    const p100 = frame.toWorld(sb, ta, ya);
    const p110 = frame.toWorld(sb, tb, ya);
    const p010 = frame.toWorld(sa, tb, ya);

    const p001 = frame.toWorld(sa, ta, yb);
    const p101 = frame.toWorld(sb, ta, yb);
    const p111 = frame.toWorld(sb, tb, yb);
    const p011 = frame.toWorld(sa, tb, yb);

    this.pushUpQuad(p001, p101, p111, p011);
    this.pushDownQuad(p000, p010, p110, p100);
    this.pushQuadOriented(p000, p001, p011, p010, -frame.dirX, 0, -frame.dirZ);
    this.pushQuadOriented(p100, p110, p111, p101, frame.dirX, 0, frame.dirZ);
    this.pushQuadOriented(p000, p100, p101, p001, -frame.rightX, 0, -frame.rightZ);
    this.pushQuadOriented(p010, p011, p111, p110, frame.rightX, 0, frame.rightZ);
  }

  /**
   * 由底部与顶部二维轮廓环构造实体棱柱/斜棱台（支持尖端破冰桥墩、倒角承台、收分桥塔等）。
   * ringBottom / ringTop: `[[x, z], ...]`，长度一致，自动判定绕序保证侧壁严格朝外。
   */
  pushPrism(ringBottom, yBottom, ringTop, yTop, capBottom = true, capTop = true) {
    const n = ringBottom.length;
    if (n < 3 || ringTop.length !== n) return;

    // 计算带符号面积（XZ 平面）以确定外法线方向
    let signedArea = 0;
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      const a = ringBottom[i];
      const b = ringBottom[(i + 1) % n];
      signedArea += a[0] * b[1] - b[0] * a[1];
      cx += a[0];
      cz += a[1];
    }
    cx /= n;
    cz /= n;

    // 侧壁
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const b0 = [ringBottom[i][0], yBottom, ringBottom[i][1]];
      const b1 = [ringBottom[j][0], yBottom, ringBottom[j][1]];
      const t1 = [ringTop[j][0], yTop, ringTop[j][1]];
      const t0 = [ringTop[i][0], yTop, ringTop[i][1]];

      const mx = (b0[0] + b1[0] + t0[0] + t1[0]) * 0.25 - cx;
      const mz = (b0[2] + b1[2] + t0[2] + t1[2]) * 0.25 - cz;
      // 用边的二维外垂线作为精确外法线提示
      const ex = b1[0] - b0[0];
      const ez = b1[2] - b0[2];
      // 候选法线 (-ez, ex) 与 (ez, -ex)，取与中心外向同侧者
      let nx = -ez, nz = ex;
      if (nx * mx + nz * mz < 0) {
        nx = ez;
        nz = -ex;
      }
      this.pushQuadOriented(b0, b1, t1, t0, nx, 0, nz);
    }

    // 顶/底封盖（支持任意凸或星形断面，以质心扇形三角化）
    if (capTop) {
      let tcx = 0, tcz = 0;
      for (let i = 0; i < n; i++) {
        tcx += ringTop[i][0];
        tcz += ringTop[i][1];
      }
      const center = [tcx / n, yTop, tcz / n];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p0 = [ringTop[i][0], yTop, ringTop[i][1]];
        const p1 = [ringTop[j][0], yTop, ringTop[j][1]];
        this.pushQuadOriented(center, p0, p1, p1, 0, 1, 0);
      }
    }
    if (capBottom) {
      const center = [cx, yBottom, cz];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p0 = [ringBottom[i][0], yBottom, ringBottom[i][1]];
        const p1 = [ringBottom[j][0], yBottom, ringBottom[j][1]];
        this.pushQuadOriented(center, p0, p1, p1, 0, -1, 0);
      }
    }
  }

  /**
   * 沿三维路径扫掠闭合截面环数组 `rings`（每个 ring 为长度相同的 `[[x,y,z], ...]`）。
   * 自动根据每环质心向外定向，完美支持拱肋、变截面箱梁、扭转异形塔、悬索主缆。
   */
  pushSweptRings(rings, capEnds = true) {
    const count = rings.length;
    if (count < 2) return;
    const m = rings[0].length;
    if (m < 3) return;

    const centers = rings.map((ring) => {
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < m; k++) {
        x += ring[k][0];
        y += ring[k][1];
        z += ring[k][2];
      }
      return [x / m, y / m, z / m];
    });

    for (let i = 0; i < count - 1; i++) {
      const r0 = rings[i];
      const r1 = rings[i + 1];
      const c0 = centers[i];
      const c1 = centers[i + 1];
      const cmx = (c0[0] + c1[0]) * 0.5;
      const cmy = (c0[1] + c1[1]) * 0.5;
      const cmz = (c0[2] + c1[2]) * 0.5;

      for (let k = 0; k < m; k++) {
        const kn = (k + 1) % m;
        const a = r0[k];
        const b = r0[kn];
        const c = r1[kn];
        const d = r1[k];
        const qx = (a[0] + b[0] + c[0] + d[0]) * 0.25 - cmx;
        const qy = (a[1] + b[1] + c[1] + d[1]) * 0.25 - cmy;
        const qz = (a[2] + b[2] + c[2] + d[2]) * 0.25 - cmz;
        this.pushQuadOriented(a, b, c, d, qx, qy, qz);
      }
    }

    if (capEnds) {
      // 起始端盖（法线指向反切线）
      const startRing = rings[0];
      const sc = centers[0];
      const scNext = centers[1];
      const snx = sc[0] - scNext[0], sny = sc[1] - scNext[1], snz = sc[2] - scNext[2];
      for (let k = 0; k < m; k++) {
        const kn = (k + 1) % m;
        const a = startRing[k];
        const b = startRing[kn];
        const abx = a[0] - sc[0], aby = a[1] - sc[1], abz = a[2] - sc[2];
        const acx = b[0] - sc[0], acy = b[1] - sc[1], acz = b[2] - sc[2];
        const dot =
          (aby * acz - abz * acy) * snx +
          (abz * acx - abx * acz) * sny +
          (abx * acy - aby * acx) * snz;
        if (dot >= 0) this.pushTri(sc, a, b);
        else this.pushTri(sc, b, a);
      }

      // 终止端盖（法线指向正切线）
      const endRing = rings[count - 1];
      const ec = centers[count - 1];
      const ecPrev = centers[count - 2];
      const enx = ec[0] - ecPrev[0], eny = ec[1] - ecPrev[1], enz = ec[2] - ecPrev[2];
      for (let k = 0; k < m; k++) {
        const kn = (k + 1) % m;
        const a = endRing[k];
        const b = endRing[kn];
        const abx = a[0] - ec[0], aby = a[1] - ec[1], abz = a[2] - ec[2];
        const acx = b[0] - ec[0], acy = b[1] - ec[1], acz = b[2] - ec[2];
        const dot =
          (aby * acz - abz * acy) * enx +
          (abz * acx - abx * acz) * eny +
          (abx * acy - aby * acx) * enz;
        if (dot >= 0) this.pushTri(ec, a, b);
        else this.pushTri(ec, b, a);
      }
    }
  }

  /**
   * 压入一条任意 3D 矩形截面杆件（a -> b，适合桁架弦杆、斜腹杆、风撑、拱上立柱）。
   */
  pushStrut(a, b, width = 0.55, depth = 0.55) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const tx = dx / len, ty = dy / len, tz = dz / len;

    // 构造稳定局部正交基 (u, v, t)
    let rx = 0, ry = 1, rz = 0;
    if (Math.abs(ty) > 0.92) {
      rx = 1; ry = 0; rz = 0;
    }
    // u = normalize(t x r)
    let ux = ty * rz - tz * ry;
    let uy = tz * rx - tx * rz;
    let uz = tx * ry - ty * rx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    // v = u x t
    const vx = uy * tz - uz * ty;
    const vy = uz * tx - ux * tz;
    const vz = ux * ty - uy * tx;

    const hw = width * 0.5;
    const hd = depth * 0.5;

    function makeRing(p) {
      return [
        [p[0] - ux * hw - vx * hd, p[1] - uy * hw - vy * hd, p[2] - uz * hw - vz * hd],
        [p[0] + ux * hw - vx * hd, p[1] + uy * hw - vy * hd, p[2] + uz * hw - vz * hd],
        [p[0] + ux * hw + vx * hd, p[1] + uy * hw + vy * hd, p[2] + uz * hw + vz * hd],
        [p[0] - ux * hw + vx * hd, p[1] - uy * hw + vy * hd, p[2] - uz * hw + vz * hd],
      ];
    }

    this.pushSweptRings([makeRing(a), makeRing(b)], true);
  }

  toBufferGeometry() {
    if (this.positions.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    return geom;
  }

  toMesh(material, opts = {}) {
    const geom = this.toBufferGeometry();
    if (!geom) return null;
    const mesh = new THREE.Mesh(geom, material);
    if (opts.name) mesh.name = opts.name;
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = opts.receiveShadow !== false;
    if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
    if (opts.outlineMaterial) {
      const outline = createCreaseOutline(geom, opts.outlineMaterial, opts.outlineAngle ?? 24);
      mesh.add(outline);
    }
    return mesh;
  }
}

/**
 * 构造六边形破冰尖端轮廓（尖端沿 ±right 即顺江水流方向伸出）。
 */
export function makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, halfAlongBridge, halfAcrossBridge, noseLen = 2.6) {
  const hb = Math.max(0.4, halfAlongBridge);
  const ha = Math.max(0.4, halfAcrossBridge);
  const nl = Math.max(0, noseLen);
  const pt = (s, t) => [cx + dirX * s + rightX * t, cz + dirZ * s + rightZ * t];
  if (nl < 0.1) {
    return [pt(-hb, -ha), pt(hb, -ha), pt(hb, ha), pt(-hb, ha)];
  }
  return [
    pt(0, -ha - nl),
    pt(hb, -ha),
    pt(hb, ha),
    pt(0, ha + nl),
    pt(-hb, ha),
    pt(-hb, -ha),
  ];
}

/**
 * 构造双端半圆跑道形（Stadium / Rounded-Nose）轮廓（适用于文惠桥、壶东桥等流线圆端河墩）。
 */
export function makeStadiumPolygon(cx, cz, dirX, dirZ, rightX, rightZ, halfAlongBridge, halfAcrossBridge, arcSegs = 12) {
  const hb = Math.max(0.5, halfAlongBridge);
  const ha = Math.max(hb + 0.1, halfAcrossBridge);
  const straightHalfT = Math.max(0.05, ha - hb);
  const pt = (s, t) => [cx + dirX * s + rightX * t, cz + dirZ * s + rightZ * t];
  const ring = [];
  // 右端半圆 (+right)
  for (let i = 0; i <= arcSegs; i++) {
    const ang = -Math.PI * 0.5 + (Math.PI * i) / arcSegs;
    ring.push(pt(Math.sin(ang) * hb, straightHalfT + Math.cos(ang) * hb));
  }
  // 左端半圆 (-right)
  for (let i = 0; i <= arcSegs; i++) {
    const ang = Math.PI * 0.5 + (Math.PI * i) / arcSegs;
    ring.push(pt(Math.sin(ang) * hb, -straightHalfT + Math.cos(ang) * hb));
  }
  return ring;
}

/**
 * 构造八边形倒角矩形轮廓（用于桥塔底座、防撞墩、观景柱等）。
 */
export function makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, halfS, halfT, chamfer = 0.6) {
  const c = Math.min(chamfer, halfS * 0.45, halfT * 0.45);
  const pt = (s, t) => [cx + dirX * s + rightX * t, cz + dirZ * s + rightZ * t];
  return [
    pt(-halfS + c, -halfT),
    pt(halfS - c, -halfT),
    pt(halfS, -halfT + c),
    pt(halfS, halfT - c),
    pt(halfS - c, halfT),
    pt(-halfS + c, halfT),
    pt(-halfS, halfT - c),
    pt(-halfS, -halfT + c),
  ];
}

/**
 * 构造平滑悬链线/抛物线 3D 采样点（适用于红光大桥悬索主缆等）。
 */
export function buildCatenaryPoints(a, b, sag, segments = 32) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const x = a[0] + (b[0] - a[0]) * u;
    const y = a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u);
    const z = a[2] + (b[2] - a[2]) * u;
    pts.push([x, y, z]);
  }
  return pts;
}

/**
 * 沿任意 3D 点列扫掠矩形/倒角/多边形截面管体（支持逐点变宽高与空间扭转角 twistRad）。
 * 适用于：白沙大桥反 U 扭转异形塔、广雅大桥斜拱塔、文惠/壶东拱肋、红光悬索主缆。
 *
 * @param {Array<[number,number,number]>} points 路径点列
 * @param {number|function(number, number):number} width 宽度或 (u, idx) => width
 * @param {number|function(number, number):number} height 高度或 (u, idx) => height
 * @param {THREE.Material} material
 * @param {object} opts { name, sides: 4|6|8|'chamfer', twistFn, upHint, capEnds, outlineMaterial, outlineAngle }
 */
export function buildBoxTubeAlongPoints(points, width, height, material, opts = {}) {
  const n = points.length;
  if (n < 2) return null;
  const sides = opts.sides ?? 4;
  const twistFn = typeof opts.twistFn === 'function' ? opts.twistFn : () => 0;
  const wFn = typeof width === 'function' ? width : () => width;
  const hFn = typeof height === 'function' ? height : () => height;
  const upHint = opts.upHint || [0, 1, 0];

  // 生成标准化单位二维截面模板
  const template = [];
  if (sides === 'chamfer') {
    const c = 0.22;
    template.push(
      [-0.5 + c, -0.5], [0.5 - c, -0.5],
      [0.5, -0.5 + c], [0.5, 0.5 - c],
      [0.5 - c, 0.5], [-0.5 + c, 0.5],
      [-0.5, 0.5 - c], [-0.5, -0.5 + c]
    );
  } else if (sides === 4) {
    template.push([-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]);
  } else {
    const k = Math.max(3, Math.floor(sides));
    for (let j = 0; j < k; j++) {
      const ang = (j / k) * Math.PI * 2 + Math.PI / k;
      template.push([Math.cos(ang) * 0.5, Math.sin(ang) * 0.5]);
    }
  }

  // 采用并行传输（Rotation-Minimizing Frame）避免 3D 空间曲线在竖直顶点发生法线翻转！
  const tangents = [];
  for (let i = 0; i < n; i++) {
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(n - 1, i + 1)];
    const tx = pNext[0] - pPrev[0];
    const ty = pNext[1] - pPrev[1];
    const tz = pNext[2] - pPrev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tangents.push([tx / tl, ty / tl, tz / tl]);
  }

  const normals = [];
  const binormals = [];
  {
    const t0 = tangents[0];
    let hx = upHint[0], hy = upHint[1], hz = upHint[2];
    const dot0 = Math.abs(t0[0] * hx + t0[1] * hy + t0[2] * hz);
    if (dot0 > 0.92) {
      hx = 1; hy = 0; hz = 0;
      if (Math.abs(t0[0]) > 0.92) {
        hx = 0; hy = 0; hz = 1;
      }
    }
    // b0 = normalize(t0 x h)
    let bx = t0[1] * hz - t0[2] * hy;
    let by = t0[2] * hx - t0[0] * hz;
    let bz = t0[0] * hy - t0[1] * hx;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    // n0 = b0 x t0
    const nx = by * t0[2] - bz * t0[1];
    const ny = bz * t0[0] - bx * t0[2];
    const nz = bx * t0[1] - by * t0[0];
    binormals.push([bx, by, bz]);
    normals.push([nx, ny, nz]);
  }

  for (let i = 1; i < n; i++) {
    const tPrev = tangents[i - 1];
    const tCur = tangents[i];
    const nPrev = normals[i - 1];
    // 投影上一步法线到新切线正交平面
    const proj = nPrev[0] * tCur[0] + nPrev[1] * tCur[1] + nPrev[2] * tCur[2];
    let nx = nPrev[0] - proj * tCur[0];
    let ny = nPrev[1] - proj * tCur[1];
    let nz = nPrev[2] - proj * tCur[2];
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-5) {
      const bPrev = binormals[i - 1];
      nx = bPrev[1] * tCur[2] - bPrev[2] * tCur[1];
      ny = bPrev[2] * tCur[0] - bPrev[0] * tCur[2];
      nz = bPrev[0] * tCur[1] - bPrev[1] * tCur[0];
      const nl2 = Math.hypot(nx, ny, nz) || 1;
      nx /= nl2; ny /= nl2; nz /= nl2;
    } else {
      nx /= nl; ny /= nl; nz /= nl;
    }
    const bx = tCur[1] * nz - tCur[2] * ny;
    const by = tCur[2] * nx - tCur[0] * nz;
    const bz = tCur[0] * ny - tCur[1] * nx;
    const bl = Math.hypot(bx, by, bz) || 1;
    normals.push([nx, ny, nz]);
    binormals.push([bx / bl, by / bl, bz / bl]);
  }

  const rings = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const p = points[i];
    const w = wFn(u, i);
    const h = hFn(u, i);
    const tw = twistFn(u, i);
    const cosT = Math.cos(tw);
    const sinT = Math.sin(tw);
    const bVec = binormals[i];
    const nVec = normals[i];

    // 旋转局部基底 (bVec, nVec)
    const ux = bVec[0] * cosT + nVec[0] * sinT;
    const uy = bVec[1] * cosT + nVec[1] * sinT;
    const uz = bVec[2] * cosT + nVec[2] * sinT;

    const vx = -bVec[0] * sinT + nVec[0] * cosT;
    const vy = -bVec[1] * sinT + nVec[1] * cosT;
    const vz = -bVec[2] * sinT + nVec[2] * cosT;

    const ring = [];
    for (let k = 0; k < template.length; k++) {
      const lx = template[k][0] * w;
      const ly = template[k][1] * h;
      ring.push([
        p[0] + ux * lx + vx * ly,
        p[1] + uy * lx + vy * ly,
        p[2] + uz * lx + vz * ly,
      ]);
    }
    rings.push(ring);
  }

  const col = new GeometryCollector();
  col.pushSweptRings(rings, opts.capEnds !== false);
  return col.toMesh(material, {
    name: opts.name || 'BridgeSweptTube',
    castShadow: opts.castShadow !== false,
    receiveShadow: opts.receiveShadow !== false,
    outlineMaterial: opts.outlineMaterial || null,
    outlineAngle: opts.outlineAngle ?? 26,
  });
}

/**
 * 构建 3D 实体箱形/倒角拱肋（适用于文惠桥双红拱、壶东五跨连拱等）。
 *
 * @param {object} frame makeBridgeFrame 返回值
 * @param {object} materialLib ClayToonMaterialLibrary
 * @param {object} opts {
 *   sStart, sEnd, tOffset = 0, tOffsetFn,
 *   yStart, yEnd, rise = 24, yFn,
 *   ribWidth = 1.6, ribHeight = 2.4, ribHeightFn,
 *   segments = 44, sides = 'chamfer', material, outline = true, name
 * }
 */
export function buildArchRib(frame, materialLib, opts = {}) {
  const sStart = opts.sStart ?? 0;
  const sEnd = opts.sEnd ?? frame.length;
  const segments = Math.max(8, opts.segments ?? 44);
  const yStart = opts.yStart ?? frame.deckY(sStart);
  const yEnd = opts.yEnd ?? frame.deckY(sEnd);
  const rise = opts.rise ?? 24;
  const tBase = opts.tOffset ?? 0;
  const tFn = typeof opts.tOffsetFn === 'function' ? opts.tOffsetFn : () => tBase;
  const yFn =
    typeof opts.yFn === 'function'
      ? opts.yFn
      : (u) => yStart + (yEnd - yStart) * u + rise * 4 * u * (1 - u);

  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const s = sStart + (sEnd - sStart) * u;
    const t = tFn(u, s);
    const y = yFn(u, s);
    pts.push(frame.toWorld(s, t, y));
  }

  const mat = opts.material || getBridgeMaterial(materialLib, 'bridgeArchAccent', 'buildingPrimary');
  const outlineMat = opts.outline === false ? null : getBridgeMaterial(materialLib, 'outlineLine');

  return buildBoxTubeAlongPoints(
    pts,
    opts.ribWidth ?? 1.6,
    opts.ribHeightFn || (opts.ribHeight ?? 2.4),
    mat,
    {
      name: opts.name || 'BridgeArchRib',
      sides: opts.sides ?? 'chamfer',
      upHint: [0, 1, 0],
      capEnds: opts.capEnds !== false,
      outlineMaterial: outlineMat,
      outlineAngle: opts.outlineAngle ?? 26,
    }
  );
}

/**
 * 批量实例化 3D 拉索/悬索吊杆圆柱网格（1 个 DrawCall 渲染数百根高精拉索）。
 * @param {Array<{a:[number,number,number], b:[number,number,number], radius?:number}>} segments
 */
export function buildCablesInstanced(segments, radius = 0.11, material, name = 'BridgeCables', radialSegments = 6) {
  const valid = [];
  for (const seg of segments || []) {
    if (!seg || !seg.a || !seg.b) continue;
    const dx = seg.b[0] - seg.a[0];
    const dy = seg.b[1] - seg.a[1];
    const dz = seg.b[2] - seg.a[2];
    const len = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(len) || len < 0.05) continue;
    valid.push({ a: seg.a, b: seg.b, len, r: seg.radius ?? radius });
  }
  if (valid.length === 0) return null;

  const cylGeom = new THREE.CylinderGeometry(1, 1, 1, radialSegments, 1, false);
  const inst = new THREE.InstancedMesh(cylGeom, material, valid.length);
  inst.name = name;
  inst.castShadow = true;
  inst.receiveShadow = false;

  for (let i = 0; i < valid.length; i++) {
    const { a, b, len, r } = valid[i];
    _tmpA.set(a[0], a[1], a[2]);
    _tmpB.set(b[0], b[1], b[2]);
    _tmpMid.addVectors(_tmpA, _tmpB).multiplyScalar(0.5);
    _tmpDir.subVectors(_tmpB, _tmpA).divideScalar(len);
    _tmpQuat.setFromUnitVectors(_up, _tmpDir);
    _tmpScale.set(r, len, r);
    _tmpMat.compose(_tmpMid, _tmpQuat, _tmpScale);
    inst.setMatrixAt(i, _tmpMat);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

/**
 * 批量合并 3D 矩形截面杆件（带可选锐利折痕描边！适合钢桁架、拱上风撑、K 形横撑、立柱）。
 * @param {Array<{a:[number,number,number], b:[number,number,number], width?:number, depth?:number}>} segments
 */
export function buildStrutsMerged(segments, defaultWidth, defaultDepth, material, opts = {}) {
  const col = new GeometryCollector();
  for (const seg of segments || []) {
    if (!seg || !seg.a || !seg.b) continue;
    col.pushStrut(seg.a, seg.b, seg.width ?? defaultWidth, seg.depth ?? defaultDepth);
  }
  return col.toMesh(material, {
    name: opts.name || 'BridgeStruts',
    castShadow: opts.castShadow !== false,
    receiveShadow: opts.receiveShadow !== false,
    outlineMaterial: opts.outlineMaterial || null,
    outlineAngle: opts.outlineAngle ?? 26,
  });
}

/**
 * 批量实例化 3D 矩形截面杆件（轻量无描边版本，适合极密集细小栏杆/支承构件）。
 */
export function buildStrutsInstanced(segments, defaultWidth = 0.25, defaultDepth = 0.25, material, name = 'BridgeStrutsInstanced') {
  const valid = [];
  for (const seg of segments || []) {
    if (!seg || !seg.a || !seg.b) continue;
    const dx = seg.b[0] - seg.a[0];
    const dy = seg.b[1] - seg.a[1];
    const dz = seg.b[2] - seg.a[2];
    const len = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(len) || len < 0.05) continue;
    valid.push({
      a: seg.a,
      b: seg.b,
      len,
      w: seg.width ?? defaultWidth,
      d: seg.depth ?? defaultDepth,
    });
  }
  if (valid.length === 0) return null;

  const boxGeom = new THREE.BoxGeometry(1, 1, 1);
  const inst = new THREE.InstancedMesh(boxGeom, material, valid.length);
  inst.name = name;
  inst.castShadow = true;
  inst.receiveShadow = true;

  for (let i = 0; i < valid.length; i++) {
    const { a, b, len, w, d } = valid[i];
    _tmpA.set(a[0], a[1], a[2]);
    _tmpB.set(b[0], b[1], b[2]);
    _tmpMid.addVectors(_tmpA, _tmpB).multiplyScalar(0.5);
    _tmpDir.subVectors(_tmpB, _tmpA).divideScalar(len);
    _tmpQuat.setFromUnitVectors(_up, _tmpDir);
    _tmpScale.set(w, len, d);
    _tmpMat.compose(_tmpMid, _tmpQuat, _tmpScale);
    inst.setMatrixAt(i, _tmpMat);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

/**
 * 构建完整建筑师级跨江大桥桥面体系：
 * - 起拱沥青车行道 + 双黄中线 / 白色虚实车道线（零 Z-fighting）
 * - 两侧抬升立体人行道与路缘石 + 可选中央分隔带
 * - 梯形/悬臂翼缘混凝土箱梁底体（支持恒定梁高或 `girderDepthFn(s)` 变截面抛物线大跨箱梁！）
 * - 混凝土防撞护栏底座 + 镂空金属/石材立柱栏杆（支持 `skipRailingFn(s, side)` 避让观景挑台/接梯口）
 * - 悬臂式建筑桥梁路灯（支持双侧或中分带双臂）
 * - 桥端平顺延展 `extend = 1.6m` 严丝合缝咬合 Stage-1 引道！
 */
export function buildBridgeDeck(frame, materialLib, opts = {}) {
  const group = new THREE.Group();
  group.name = opts.name || 'BridgeDeck';

  const extendStart = opts.extendStart ?? opts.extend ?? DEFAULT_SHORE_EXTEND;
  const extendEnd = opts.extendEnd ?? opts.extend ?? DEFAULT_SHORE_EXTEND;
  const sMin = -extendStart;
  const sMax = frame.length + extendEnd;

  const widthProfile = opts.widthProfile || makeDeckWidthProfile(frame, opts);
  const { parapetWidth, sidewalkMid, sidewalkStart, sidewalkEnd, sidewalkTaperLen } = widthProfile;
  const halfTotalAt = widthProfile.halfTotalAt;
  const sidewalkAt = widthProfile.sidewalkAt;
  const halfRoadAt = widthProfile.halfRoadAt;

  const totalWidth = widthProfile.midOuterW;
  const halfTotalMid = totalWidth * 0.5;
  const halfRoadMid = halfRoadAt(frame.length * 0.5);
  const medianWidth = Math.max(0, opts.medianWidth ?? 0);
  const curbHeight = opts.curbHeight ?? 0.24;
  const parapetBaseH = opts.parapetBaseH ?? 0.44; // 0.24 + 0.44 = 0.68m，与 Stage-1 引道外护栏 0.68m 顶面严丝合缝齐平！
  const railingTopH = opts.railingTopH ?? 1.15;
  const wingEdgeThickness = opts.wingEdgeThickness ?? 0.48;
  const deckOverlapLift = opts.deckOverlapLift ?? 0.002; // 2mm 平接基准，配合无顶面箱梁与垂直切面彻底杜绝 Z-fighting 与肉眼台阶

  const girderDepthFn =
    typeof opts.girderDepthFn === 'function'
      ? opts.girderDepthFn
      : () => (opts.girderDepth ?? 2.1);

  const baseSoffitHalfW = opts.soffitWidth ? opts.soffitWidth * 0.5 : Math.max(halfRoadMid * 0.62, halfTotalMid - 3.2);
  const soffitHalfWAt = (s) => {
    const ht = halfTotalAt(s);
    const scaled = baseSoffitHalfW * (ht / Math.max(1, halfTotalMid));
    return Math.max(2.6, Math.min(ht - 0.9, scaled));
  };

  const segments = Math.max(24, opts.segments ?? Math.ceil((sMax - sMin) / 6.0));
  const skipRailingFn = typeof opts.skipRailingFn === 'function' ? opts.skipRailingFn : null;
  const skipLampFn = typeof opts.skipLampFn === 'function' ? opts.skipLampFn : null;

  // 采样纵断面站位（加密两端人行道渐变收分区，确保 smoothstep 收口曲线极其顺滑）
  const rawS = [];
  if (extendStart > 0.05) rawS.push(sMin);
  for (let i = 0; i <= segments; i++) {
    rawS.push((frame.length * i) / segments);
  }
  const taperSamples = [2, 4.5, 7.5, 10.5, sidewalkTaperLen];
  for (const ts of taperSamples) {
    if (ts > 0.2 && ts < frame.length - 0.2) {
      rawS.push(ts, frame.length - ts);
    }
  }
  if (extendEnd > 0.05) rawS.push(sMax);
  rawS.sort((a, b) => a - b);
  const sList = [];
  for (const s of rawS) {
    if (sList.length === 0 || s - sList[sList.length - 1] > 0.12) {
      sList.push(s);
    }
  }
  if (Math.abs(sList[sList.length - 1] - sMax) > 1e-4) {
    sList[sList.length - 1] = sMax;
  }

  const cycleWidth = opts.cycleLaneWidth ?? 0;
  const cycleWidthAt = s => cycleWidth * THREE.MathUtils.smoothstep(Math.min(s,frame.length-s),0,sidewalkTaperLen);
  const cycleCol = cycleWidth ? new GeometryCollector() : null;
  const asphaltCol = new GeometryCollector();
  const sidewalkCol = new GeometryCollector();
  const curbCol = new GeometryCollector();
  const concreteCol = new GeometryCollector();
  const fasciaCol = opts.fasciaMaterial ? new GeometryCollector() : null;
  const jointCol = new GeometryCollector();
  const railingCol = new GeometryCollector();
  const yellowMarkCol = new GeometryCollector();
  const whiteMarkCol = new GeometryCollector();

  // 预计算每个纵断面站位的开口 U 形箱梁断面（严格按 halfTotalAt(s) 线性变宽，绝无共面顶盖！）
  const profiles = [];
  for (let i = 0; i < sList.length; i++) {
    const s = sList[i];
    const y = frame.deckY(s) + deckOverlapLift;
    const depth = Math.max(0.85, girderDepthFn(s));
    const ht = halfTotalAt(s);
    const hr = halfRoadAt(s);
    const sw = sidewalkAt(s);
    const shw = soffitHalfWAt(s);
    const yEdgeTop = y + curbHeight;
    const yEdgeBot = y - wingEdgeThickness;
    const ySoffit = y - depth;
    const bellyHalfW = Math.min(ht - 0.55, shw + Math.min(1.6, depth * 0.35));

    profiles.push({
      s,
      y,
      ht,
      hr,
      sw,
      shw,
      yEdgeTop,
      yEdgeBot,
      ySoffit,
      bellyHalfW,
      pts: [
        frame.toWorld(s, -ht, yEdgeTop),                 // 0: 左侧翼缘顶
        frame.toWorld(s, -ht, yEdgeBot),                 // 1: 左侧翼缘底
        frame.toWorld(s, -bellyHalfW, yEdgeBot - 0.25),  // 2: 左侧挑翼折点
        frame.toWorld(s, -shw, ySoffit),                 // 3: 左侧箱梁底角
        frame.toWorld(s, shw, ySoffit),                  // 4: 右侧箱梁底角
        frame.toWorld(s, bellyHalfW, yEdgeBot - 0.25),   // 5: 右侧挑翼折点
        frame.toWorld(s, ht, yEdgeBot),                  // 6: 右侧翼缘底
        frame.toWorld(s, ht, yEdgeTop),                  // 7: 右侧翼缘顶
      ],
    });
  }

  // 逐段拼接箱梁外侧壁与底面（仅 7 条 U 形外壁/腹板/底板，绝无共面顶盖！）
  const segNormals = [
    [-frame.rightX, 0, -frame.rightZ],
    [-frame.rightX * 0.2, -1, -frame.rightZ * 0.2],
    [-frame.rightX, -0.5, -frame.rightZ],
    [0, -1, 0],
    [frame.rightX, -0.5, frame.rightZ],
    [frame.rightX * 0.2, -1, frame.rightZ * 0.2],
    [frame.rightX, 0, frame.rightZ],
  ];

  for (let i = 0; i < profiles.length - 1; i++) {
    const pA = profiles[i].pts;
    const pB = profiles[i + 1].pts;
    for (let k = 0; k < 7; k++) {
      const targetCol = (k === 0 || k === 6) && fasciaCol ? fasciaCol : concreteCol;
      const n = segNormals[k];
      targetCol.pushQuadOriented(pA[k], pA[k + 1], pB[k + 1], pB[k], n[0], n[1], n[2]);
    }
  }

  // 两端纯水密箱梁端封板（严格止于车行道底面 y 以下，绝不向上穿出车行道沥青！）
  for (const [prof, dirSign] of [
    [profiles[0], -1],
    [profiles[profiles.length - 1], 1],
  ]) {
    const nx = dirSign * frame.dirX;
    const nz = dirSign * frame.dirZ;
    const { s, y, ht, hr, shw, yEdgeTop, yEdgeBot, ySoffit, bellyHalfW } = prof;
    concreteCol.pushQuadOriented(
      frame.toWorld(s, -ht, yEdgeBot),
      frame.toWorld(s, ht, yEdgeBot),
      frame.toWorld(s, ht, y),
      frame.toWorld(s, -ht, y),
      nx, 0, nz
    );
    concreteCol.pushQuadOriented(
      frame.toWorld(s, -bellyHalfW, yEdgeBot - 0.25),
      frame.toWorld(s, bellyHalfW, yEdgeBot - 0.25),
      frame.toWorld(s, ht, yEdgeBot),
      frame.toWorld(s, -ht, yEdgeBot),
      nx, 0, nz
    );
    concreteCol.pushQuadOriented(
      frame.toWorld(s, -shw, ySoffit),
      frame.toWorld(s, shw, ySoffit),
      frame.toWorld(s, bellyHalfW, yEdgeBot - 0.25),
      frame.toWorld(s, -bellyHalfW, yEdgeBot - 0.25),
      nx, 0, nz
    );
    // 两侧护栏/人行道端封口（仅覆盖 |t| ∈ [hr, ht]，绝不横跨车行道！）
    for (const side of [-1, 1]) {
      const tA = side * hr;
      const tB = side * ht;
      curbCol.pushQuadOriented(
        frame.toWorld(s, tA, y),
        frame.toWorld(s, tB, y),
        frame.toWorld(s, tB, yEdgeTop),
        frame.toWorld(s, tA, yEdgeTop),
        nx, 0, nz
      );
      // 外护栏底座端封口（[ht - parapetWidth, ht]，高度 yEdgeTop -> yEdgeTop + parapetBaseH）
      const tP0 = side * (ht - parapetWidth);
      const tP1 = side * ht;
      curbCol.pushQuadOriented(
        frame.toWorld(s, tP0, yEdgeTop),
        frame.toWorld(s, tP1, yEdgeTop),
        frame.toWorld(s, tP1, yEdgeTop + parapetBaseH),
        frame.toWorld(s, tP0, yEdgeTop + parapetBaseH),
        nx, 0, nz
      );
    }
    // 桥端标准金属伸缩缝压条（精准标示桥梁与引道的垂直拼接缝，宽 0.34m）
    const jHalf = 0.17;
    const jy = y + 0.016;
    jointCol.pushUpQuad(
      frame.toWorld(s - jHalf, -hr, jy),
      frame.toWorld(s - jHalf, hr, jy),
      frame.toWorld(s + jHalf, hr, jy),
      frame.toWorld(s + jHalf, -hr, jy)
    );
  }

  // 逐段铺设沥青车行道、平滑内收人行道、路缘石、防撞基座与中央分隔带
  for (let i = 0; i < profiles.length - 1; i++) {
    const p0 = profiles[i];
    const p1 = profiles[i + 1];
    const s0 = p0.s, s1 = p1.s;
    const y0 = p0.y, y1 = p1.y;
    const ht0 = p0.ht, ht1 = p1.ht;
    const hr0 = p0.hr, hr1 = p1.hr;
    const sw0 = p0.sw, sw1 = p1.sw;

    // 1. 沥青车行道顶面（随两端人行道收分平滑衔接至 Stage-1 净沥青边缘）
    const motor0 = hr0-cycleWidthAt(s0), motor1 = hr1-cycleWidthAt(s1);
    asphaltCol.pushUpQuad(
      frame.toWorld(s0,-motor0,y0), frame.toWorld(s0,motor0,y0),
      frame.toWorld(s1,motor1,y1), frame.toWorld(s1,-motor1,y1)
    );
    if (cycleCol) {
      for (const side of [-1,1]) cycleCol.pushUpQuad(
        frame.toWorld(s0,side*motor0,y0), frame.toWorld(s0,side*hr0,y0),
        frame.toWorld(s1,side*hr1,y1), frame.toWorld(s1,side*motor1,y1)
      );
    }

    // 2. 两侧人行道（平滑内收）+ 路缘石 + 0.68m 外防撞护栏基座
    const sMid = (s0 + s1) * 0.5;
    for (const side of [-1, 1]) {
      const tIn0 = side * hr0, tIn1 = side * hr1;
      const tOut0 = side * (ht0 - parapetWidth), tOut1 = side * (ht1 - parapetWidth);
      const tEdge0 = side * ht0, tEdge1 = side * ht1;
      const swY0 = y0 + curbHeight;
      const swY1 = y1 + curbHeight;

      // 人行道顶面（仅在有宽度时生成，避免零宽退化三角）
      if (sw0 > 0.01 || sw1 > 0.01) {
        sidewalkCol.pushUpQuad(
          frame.toWorld(s0, tIn0, swY0),
          frame.toWorld(s0, tOut0, swY0),
          frame.toWorld(s1, tOut1, swY1),
          frame.toWorld(s1, tIn1, swY1)
        );
      }

      // 临车道垂直路缘石立面（当 sw === 0 时与护栏底座内壁严密衔接）
      curbCol.pushQuadOriented(
        frame.toWorld(s0, tIn0, y0),
        frame.toWorld(s1, tIn1, y1),
        frame.toWorld(s1, tIn1, swY1),
        frame.toWorld(s0, tIn0, swY0),
        -side * frame.rightX,
        0,
        -side * frame.rightZ
      );

      // 护栏混凝土底座（如该段被观景台/接梯跳过，则平铺人行道至边沿）
      const skipped = skipRailingFn && skipRailingFn(sMid, side);
      if (skipped) {
        sidewalkCol.pushUpQuad(
          frame.toWorld(s0, tOut0, swY0),
          frame.toWorld(s0, tEdge0, swY0),
          frame.toWorld(s1, tEdge1, swY1),
          frame.toWorld(s1, tOut1, swY1)
        );
      } else {
        const pTop0 = swY0 + parapetBaseH;
        const pTop1 = swY1 + parapetBaseH;
        curbCol.pushUpQuad(
          frame.toWorld(s0, tOut0, pTop0),
          frame.toWorld(s0, tEdge0, pTop0),
          frame.toWorld(s1, tEdge1, pTop1),
          frame.toWorld(s1, tOut1, pTop1)
        );
        curbCol.pushQuadOriented(
          frame.toWorld(s0, tOut0, swY0),
          frame.toWorld(s1, tOut1, swY1),
          frame.toWorld(s1, tOut1, pTop1),
          frame.toWorld(s0, tOut0, pTop0),
          -side * frame.rightX,
          0,
          -side * frame.rightZ
        );
        curbCol.pushQuadOriented(
          frame.toWorld(s0, tEdge0, swY0),
          frame.toWorld(s1, tEdge1, swY1),
          frame.toWorld(s1, tEdge1, pTop1),
          frame.toWorld(s0, tEdge0, pTop0),
          side * frame.rightX,
          0,
          side * frame.rightZ
        );
      }
    }

    // 3. 可选中央绿化/混凝土分隔带
    if (medianWidth > 0.2) {
      const hm = medianWidth * 0.5;
      const mh = 0.36;
      curbCol.pushUpQuad(
        frame.toWorld(s0, -hm, y0 + mh),
        frame.toWorld(s0, hm, y0 + mh),
        frame.toWorld(s1, hm, y1 + mh),
        frame.toWorld(s1, -hm, y1 + mh)
      );
      for (const side of [-1, 1]) {
        curbCol.pushQuadOriented(
          frame.toWorld(s0, side * hm, y0),
          frame.toWorld(s1, side * hm, y1),
          frame.toWorld(s1, side * hm, y1 + mh),
          frame.toWorld(s0, side * hm, y0 + mh),
          side * frame.rightX,
          0,
          side * frame.rightZ
        );
      }
    }
  }

  // 4. 护栏水平扶手 + 密排垂直栏杆立柱 + 节段主墩柱（严格随 halfTotalAt(s) 线性贴边走线）
  const railingPostSegments = [];
  const deckSpanLen = sMax - sMin;
  if (opts.railings !== false) {
    const railStep = 3.0;
    const nRailSeg = Math.max(4, Math.ceil(deckSpanLen / railStep));
    for (const side of [-1, 1]) {
      const baseH = curbHeight + parapetBaseH;
      const topH = curbHeight + railingTopH;
      const midH = baseH + (topH - baseH) * 0.52;

      for (let i = 0; i < nRailSeg; i++) {
        const s0 = sMin + (deckSpanLen * i) / nRailSeg;
        const s1 = sMin + (deckSpanLen * (i + 1)) / nRailSeg;
        const sMid = (s0 + s1) * 0.5;
        if (skipRailingFn && skipRailingFn(sMid, side)) continue;

        const y0 = frame.deckY(s0) + deckOverlapLift;
        const y1 = frame.deckY(s1) + deckOverlapLift;
        const tR0 = side * (halfTotalAt(s0) - parapetWidth * 0.5);
        const tR1 = side * (halfTotalAt(s1) - parapetWidth * 0.5);

        railingCol.pushStrut(
          frame.toWorld(s0, tR0, y0 + topH),
          frame.toWorld(s1, tR1, y1 + topH),
          0.14,
          0.11
        );
        railingCol.pushStrut(
          frame.toWorld(s0, tR0, y0 + midH),
          frame.toWorld(s1, tR1, y1 + midH),
          0.08,
          0.06
        );
      }

      const postStep = opts.postSpacing ?? 2.5;
      const nPosts = Math.max(2, Math.floor(deckSpanLen / postStep));
      for (let i = 0; i <= nPosts; i++) {
        const s = sMin + (deckSpanLen * i) / nPosts;
        if (skipRailingFn && skipRailingFn(s, side)) continue;
        const y = frame.deckY(s) + deckOverlapLift;
        const tRail = side * (halfTotalAt(s) - parapetWidth * 0.5);
        const isMajor = i % 6 === 0 || i === 0 || i === nPosts;
        railingPostSegments.push({
          a: frame.toWorld(s, tRail, y + baseH - 0.02),
          b: frame.toWorld(s, tRail, y + topH + (isMajor ? 0.07 : 0)),
          width: isMajor ? 0.20 : 0.08,
          depth: isMajor ? 0.20 : 0.08,
        });
      }
    }
  }

  // 5. 清晰车道标线（双黄实线 + 随 halfRoadAt(s) 平滑贴合的白色边缘实线 + 白色虚线分道线）
  if (opts.markings !== false) {
    const mLift = 0.032;
    for (let i = 0; i < profiles.length - 1; i++) {
      const p0 = profiles[i];
      const p1 = profiles[i + 1];
      const s0 = p0.s, s1 = p1.s;
      const y0 = p0.y + mLift;
      const y1 = p1.y + mLift;

      if (medianWidth <= 0.2) {
        for (const offset of [-0.15, 0.15]) {
          yellowMarkCol.pushUpQuad(
            frame.toWorld(s0, offset - 0.07, y0),
            frame.toWorld(s0, offset + 0.07, y0),
            frame.toWorld(s1, offset + 0.07, y1),
            frame.toWorld(s1, offset - 0.07, y1)
          );
        }
      }

      for (const side of [-1, 1]) {
        const c0 = side * (p0.hr - cycleWidthAt(s0) - 0.35);
        const c1 = side * (p1.hr - cycleWidthAt(s1) - 0.35);
        whiteMarkCol.pushUpQuad(
          frame.toWorld(s0, c0 - 0.07, y0),
          frame.toWorld(s0, c0 + 0.07, y0),
          frame.toWorld(s1, c1 + 0.07, y1),
          frame.toWorld(s1, c1 - 0.07, y1)
        );
      }
    }

    const usableHalfMid = halfRoadMid - cycleWidth - medianWidth * 0.5 - 0.5;
    const lanesPerSide = Math.max(1, Math.min(4, Math.round(usableHalfMid / 3.5)));
    if (lanesPerSide >= 2) {
      const dashLen = 4.2;
      const gapLen = 5.8;
      const cycle = dashLen + gapLen;
      for (let s = sMin + 2.0; s + dashLen < sMax - 2.0; s += cycle) {
        const s0 = s;
        const s1 = s + dashLen;
        const y0 = frame.deckY(s0) + deckOverlapLift + mLift;
        const y1 = frame.deckY(s1) + deckOverlapLift + mLift;
        const u0 = halfRoadAt(s0) - cycleWidthAt(s0) - medianWidth * 0.5 - 0.5;
        const u1 = halfRoadAt(s1) - cycleWidthAt(s1) - medianWidth * 0.5 - 0.5;
        for (const side of [-1, 1]) {
          for (let l = 1; l < lanesPerSide; l++) {
            const c0 = side * (medianWidth * 0.5 + (u0 * l) / lanesPerSide);
            const c1 = side * (medianWidth * 0.5 + (u1 * l) / lanesPerSide);
            whiteMarkCol.pushUpQuad(
              frame.toWorld(s0, c0 - 0.065, y0),
              frame.toWorld(s0, c0 + 0.065, y0),
              frame.toWorld(s1, c1 + 0.065, y1),
              frame.toWorld(s1, c1 - 0.065, y1)
            );
          }
        }
      }
    }
  }

  // 6. 建筑桥梁路灯（严格跟随 halfTotalAt(s)，端头人行道收零区自动避让以免占道）
  const lampPoles = [];
  const lampHeads = [];
  if (opts.lamps !== false) {
    const lampSpacing = opts.lampSpacing ?? 28;
    const lampHeight = opts.lampHeight ?? 7.8;
    const lampMarginStart = sidewalkStart >= 0.8 ? 10 : Math.max(16, sidewalkTaperLen + 2);
    const lampMarginEnd = sidewalkEnd >= 0.8 ? 10 : Math.max(16, sidewalkTaperLen + 2);
    const usableLen = Math.max(0, frame.length - lampMarginStart - lampMarginEnd);
    const lampCount = Math.max(1, Math.floor(usableLen / lampSpacing) + 1);
    const startOffset =
      lampCount === 1
        ? frame.length * 0.5
        : lampMarginStart + (usableLen - (lampCount - 1) * lampSpacing) * 0.5;
    const mode = opts.lampMode || (medianWidth >= 0.8 ? 'median' : 'sides');

    for (let i = 0; i < lampCount; i++) {
      const s = startOffset + i * lampSpacing;
      if (s < 4 || s > frame.length - 4) continue;
      const y = frame.deckY(s) + deckOverlapLift;

      if (mode === 'median') {
        if (skipLampFn && skipLampFn(s, 0)) continue;
        const baseY = y + 0.34;
        const topY = baseY + lampHeight;
        lampPoles.push({
          a: frame.toWorld(s, 0, baseY),
          b: frame.toWorld(s, 0, topY),
          radius: 0.13,
        });
        for (const side of [-1, 1]) {
          lampPoles.push({
            a: frame.toWorld(s, 0, topY - 0.35),
            b: frame.toWorld(s, side * 1.9, topY + 0.25),
            radius: 0.075,
          });
          lampHeads.push({
            a: frame.toWorld(s, side * 1.75, topY + 0.22),
            b: frame.toWorld(s, side * 2.35, topY + 0.22),
            width: 0.36,
            depth: 0.18,
          });
        }
      } else {
        const tBase = halfTotalAt(s) - parapetWidth - 0.22;
        for (const side of [-1, 1]) {
          if (skipLampFn && skipLampFn(s, side)) continue;
          const baseY = y + curbHeight;
          const topY = baseY + lampHeight;
          lampPoles.push({
            a: frame.toWorld(s, side * tBase, baseY),
            b: frame.toWorld(s, side * tBase, topY),
            radius: 0.12,
          });
          lampPoles.push({
            a: frame.toWorld(s, side * tBase, topY - 0.3),
            b: frame.toWorld(s, side * (tBase - 1.85), topY + 0.22),
            radius: 0.07,
          });
          lampHeads.push({
            a: frame.toWorld(s, side * (tBase - 1.65), topY + 0.20),
            b: frame.toWorld(s, side * (tBase - 2.25), topY + 0.20),
            width: 0.34,
            depth: 0.16,
          });
        }
      }
    }
  }

  // 组装所有子网格
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');

  const girderMat = opts.girderMaterial || getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const concreteMesh = concreteCol.toMesh(girderMat, {
    name: 'BoxGirder',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (concreteMesh) group.add(concreteMesh);

  if (fasciaCol && opts.fasciaMaterial) {
    const fasciaMesh = fasciaCol.toMesh(opts.fasciaMaterial, {
      name: 'DeckFasciaTrim',
      castShadow: false,
      receiveShadow: true,
    });
    if (fasciaMesh) group.add(fasciaMesh);
  }

  const asphaltMesh = asphaltCol.toMesh(getBridgeMaterial(materialLib, cycleCol ? 'roadMinorAsphalt' : 'roadAsphalt'), {
    name: 'DeckAsphalt',
    castShadow: false,
    receiveShadow: true,
  });
  if (asphaltMesh) group.add(asphaltMesh);
  if (cycleCol) {
    const lanes = cycleCol.toMesh(getBridgeMaterial(materialLib,'roadAsphalt'),{
      name:'DeckCycleLanes',castShadow:false,receiveShadow:true,
    });
    lanes.userData.walkable = true;
    group.add(lanes);
  }

  const jointMesh = jointCol.toMesh(getBridgeMaterial(materialLib, 'roadGrate', 'roadCurb'), {
    name: 'DeckExpansionJoints',
    castShadow: false,
    receiveShadow: true,
  });
  if (jointMesh) group.add(jointMesh);

  const sidewalkMesh = sidewalkCol.toMesh(getBridgeMaterial(materialLib, 'roadSidewalk'), {
    name: 'DeckSidewalks',
    castShadow: false,
    receiveShadow: true,
  });
  if (sidewalkMesh) group.add(sidewalkMesh);

  const curbMesh = curbCol.toMesh(getBridgeMaterial(materialLib, 'roadCurb'), {
    name: 'DeckCurbsAndParapetBase',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 30,
  });
  if (curbMesh) group.add(curbMesh);

  const railingMat = opts.railingMaterial || getBridgeMaterial(materialLib, 'bridgeRailing', 'roadGuardrail');
  const railMesh = railingCol.toMesh(railingMat, { name: 'DeckRailingBars' });
  if (railMesh) group.add(railMesh);

  const postsInst = buildStrutsInstanced(railingPostSegments, 0.1, 0.1, railingMat, 'DeckRailingPosts');
  if (postsInst) group.add(postsInst);

  const yMarkMesh = yellowMarkCol.toMesh(getBridgeMaterial(materialLib, 'roadMarkingYellow'), {
    name: 'YellowMarkings',
    castShadow: false,
    receiveShadow: false,
  });
  if (yMarkMesh) group.add(yMarkMesh);

  const wMarkMesh = whiteMarkCol.toMesh(getBridgeMaterial(materialLib, 'roadMarkingWhite'), {
    name: 'WhiteMarkings',
    castShadow: false,
    receiveShadow: false,
  });
  if (wMarkMesh) group.add(wMarkMesh);

  const poleMat = opts.lampPoleMaterial || getBridgeMaterial(materialLib, 'roadLampPole');
  const headMat = opts.lampHeadMaterial || getBridgeMaterial(materialLib, 'roadLampHead');
  const poleInst = buildCablesInstanced(
    lampPoles,
    0.12,
    poleMat,
    'BridgeLampPoles',
    6
  );
  if (poleInst) group.add(poleInst);

  const headInst = buildStrutsInstanced(
    lampHeads,
    0.34,
    0.16,
    headMat,
    'BridgeLampHeads'
  );
  if (headInst) group.add(headInst);

  const deckMeta = {
    widthProfile,
    halfTotalAt,
    sidewalkAt,
    halfAsphaltAt: halfRoadAt,
    halfRoadAt,
    halfParapetCenterAt: widthProfile.halfParapetCenterAt,
    totalWidth,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    halfRoad: halfRoadMid,
    sidewalkWidth: sidewalkMid,
    soffitHalfW: baseSoffitHalfW,
  };
  group.userData = deckMeta;
  group.halfTotalAt = halfTotalAt;
  group.sidewalkAt = sidewalkAt;
  group.halfAsphaltAt = halfRoadAt;
  group.halfParapetCenterAt = widthProfile.halfParapetCenterAt;
  group.startOuterW = widthProfile.startOuterW;
  group.endOuterW = widthProfile.endOuterW;
  group.widthProfile = widthProfile;
  return group;
}

/**
 * 构建河中桥墩（深埋至 y = -12.5m 严格低于河床 -10.5m，杜绝任何悬空！）。
 * 支持 5 种建筑形制：
 * - 'cutwater'  : 经典流线尖端破冰实心墩 + 宽大水下承台 + 挑出盖梁（文惠/壶东等）
 * - 'blade'     : 双薄壁刀片墩 + 破冰承台 + 盖梁（柳江大桥经典造型）
 * - 'twinColumn': 倒角双圆柱/八角柱墩 + 破冰承台 + 挑臂盖梁（文昌/现代斜拉辅助墩）
 * - 'masonry'   : 复古厚重石砌破冰尖端墩 + 墩帽挑檐（柳江铁桥历史墩）
 * - 'wall'      : 收分流线混凝土实心墙墩（现代大跨辅助墩）
 */
export function buildRiverPier(frame, materialLib, opts = {}) {
  const s = opts.s ?? frame.length * 0.5;
  const style = opts.style || 'cutwater';
  const pierWidth = opts.width ?? 18; // 垂直桥轴线（顺水流方向）墩宽
  const thickness = opts.thickness ?? 3.2; // 沿桥轴线墩厚
  const baseY = opts.baseY ?? PIER_BASE_Y;
  const topY = opts.topY ?? frame.deckY(s) - (opts.girderDepth ?? 2.0) + 0.35;
  const capWaterY = opts.pileCapTopY ?? WATER_Y + 1.35;
  const cutwaterNose = opts.cutwaterNose ?? 2.8;

  const group = new THREE.Group();
  group.name = opts.name || `RiverPier_${Math.round(s)}`;

  const [cx, , cz] = frame.toWorld(s, 0, 0);
  const { dirX, dirZ, rightX, rightZ } = frame;

  const pierCol = new GeometryCollector(); // 承台/石砌深色墩基
  const concreteCol = new GeometryCollector(); // 墩身/盖梁主混凝土

  // 1. 宽大水下承台（严格从 baseY = -12.5m 升至水面以上 capWaterY）
  const capHalfS = thickness * 0.5 + 1.35;
  const capHalfT = pierWidth * 0.5 + 0.95;
  const pileCapBottomRing = makeCutwaterPolygon(
    cx, cz, dirX, dirZ, rightX, rightZ,
    capHalfS + 0.45, capHalfT + 0.35, cutwaterNose + 0.85
  );
  const pileCapTopRing = makeCutwaterPolygon(
    cx, cz, dirX, dirZ, rightX, rightZ,
    capHalfS, capHalfT, cutwaterNose + 0.45
  );
  pierCol.pushPrism(pileCapBottomRing, baseY, pileCapTopRing, capWaterY, true, true);

  // 承台顶面防撞收边台阶
  const plinthTopY = Math.min(topY - 0.8, capWaterY + 0.55);
  if (plinthTopY > capWaterY + 0.1) {
    const stepRing = makeCutwaterPolygon(
      cx, cz, dirX, dirZ, rightX, rightZ,
      capHalfS - 0.35, capHalfT - 0.35, cutwaterNose + 0.1
    );
    pierCol.pushPrism(pileCapTopRing, capWaterY, stepRing, plinthTopY, false, true);
  }

  const shaftBotY = Math.max(capWaterY, plinthTopY) - 0.05;
  const capBeamH = Math.min(1.45, Math.max(0.75, (topY - shaftBotY) * 0.16));
  const shaftTopY = Math.max(shaftBotY + 0.6, topY - capBeamH);

  if (style === 'blade') {
    // 柳江大桥经典实心八角倒角横江刀片独体墩（1968 林元培 T 构实体流线薄壁墩，稳重一体绝不碎裂）
    const bBot = makeChamferedRectPolygon(
      cx, cz, dirX, dirZ, rightX, rightZ,
      thickness * 0.56, pierWidth * 0.49, Math.min(0.9, thickness * 0.35)
    );
    const bTop = makeChamferedRectPolygon(
      cx, cz, dirX, dirZ, rightX, rightZ,
      thickness * 0.46, pierWidth * 0.44, Math.min(0.8, thickness * 0.30)
    );
    concreteCol.pushPrism(bBot, shaftBotY, bTop, shaftTopY, false, true);
    // 墩顶过渡托帽，严丝合缝托起抛物线深加腋箱梁底板
    const capBot = makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.48, pierWidth * 0.45, 0.55);
    const capTop = makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.58, pierWidth * 0.50, 0.55);
    concreteCol.pushPrism(capBot, shaftTopY - 0.05, capTop, topY, true, true);
  } else if (style === 'stadium') {
    // 经典双圆端流线实心墩（适用于壶东大桥、文惠桥等）
    const sBot = makeStadiumPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.52, pierWidth * 0.48, 12);
    const sTop = makeStadiumPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.48, pierWidth * 0.46, 12);
    concreteCol.pushPrism(sBot, shaftBotY, sTop, shaftTopY, false, true);
    const capBot = makeStadiumPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.50, pierWidth * 0.48, 12);
    const capTop = makeStadiumPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.58, pierWidth * 0.53, 12);
    concreteCol.pushPrism(capBot, shaftTopY - 0.05, capTop, topY, true, true);
  } else if (style === 'twinColumn') {
    // 双立柱倒角墩 + 挑臂盖梁
    const colOffsetT = Math.max(2.4, pierWidth * 0.28);
    const colRadS = Math.max(0.95, thickness * 0.45);
    const colRadT = Math.max(1.15, Math.min(2.1, pierWidth * 0.14));
    for (const sideT of [-1, 1]) {
      const ccx = cx + rightX * (sideT * colOffsetT);
      const ccz = cz + rightZ * (sideT * colOffsetT);
      const rBot = makeChamferedRectPolygon(ccx, ccz, dirX, dirZ, rightX, rightZ, colRadS * 1.08, colRadT * 1.08, 0.48);
      const rTop = makeChamferedRectPolygon(ccx, ccz, dirX, dirZ, rightX, rightZ, colRadS, colRadT, 0.45);
      concreteCol.pushPrism(rBot, shaftBotY, rTop, shaftTopY, false, true);
    }
    // 中间横系梁（墩高足够时）
    if (shaftTopY - shaftBotY > 6.5) {
      const tieY = shaftBotY + (shaftTopY - shaftBotY) * 0.48;
      concreteCol.pushBridgeBox(frame, s - colRadS * 0.65, s + colRadS * 0.65, -colOffsetT, colOffsetT, tieY - 0.65, tieY + 0.65);
    }
    // 挑臂盖梁
    const capBot = makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.52, pierWidth * 0.48, 0.45);
    const capTop = makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.62, pierWidth * 0.54, 0.45);
    concreteCol.pushPrism(capBot, shaftTopY - 0.05, capTop, topY, true, true);
  } else if (style === 'masonry') {
    // 柳江铁桥复古厚重石砌破冰尖端墩 + 墩帽挑檐
    const mBot = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.58, pierWidth * 0.48, cutwaterNose);
    const mTop = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.48, pierWidth * 0.42, cutwaterNose * 0.72);
    pierCol.pushPrism(mBot, shaftBotY, mTop, shaftTopY, false, true);

    // 凸出石砌墩帽线脚
    const capBot = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.56, pierWidth * 0.48, cutwaterNose * 0.75);
    const capTop = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.60, pierWidth * 0.52, cutwaterNose * 0.78);
    concreteCol.pushPrism(capBot, shaftTopY - 0.05, capTop, topY, true, true);
  } else if (style === 'wall') {
    // 收分流线混凝土墙墩
    const wBot = makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.52, pierWidth * 0.44, 0.65);
    const wTop = makeChamferedRectPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.46, pierWidth * 0.50, 0.65);
    concreteCol.pushPrism(wBot, shaftBotY, wTop, topY, false, true);
  } else {
    // 默认 'cutwater'：流线破冰尖端墩身 + 挑出盖梁
    const sBot = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.54, pierWidth * 0.45, cutwaterNose * 0.9);
    const sTop = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.48, pierWidth * 0.42, cutwaterNose * 0.65);
    concreteCol.pushPrism(sBot, shaftBotY, sTop, shaftTopY, false, true);

    const capBot = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.54, pierWidth * 0.46, cutwaterNose * 0.55);
    const capTop = makeCutwaterPolygon(cx, cz, dirX, dirZ, rightX, rightZ, thickness * 0.66, pierWidth * 0.54, cutwaterNose * 0.4);
    concreteCol.pushPrism(capBot, shaftTopY - 0.05, capTop, topY, true, true);
  }

  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const pierMesh = pierCol.toMesh(getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall'), {
    name: 'PierPlinthAndMasonry',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierMesh) {
    pierMesh.userData.walkable = true;
    pierMesh.userData.obstacle = true;
    group.add(pierMesh);
  }

  const shaftMesh = concreteCol.toMesh(getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb'), {
    name: 'PierShaftAndCap',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (shaftMesh) group.add(shaftMesh);

  return group;
}

/**
 * 构建桥头纪念柱墩（严格齐平内收在 `halfTotalAt(s)` 以内，外侧面 0.00m 零外凸，绝不超出马路宽）。
 */
export function buildShoreAbutmentPylons(frame, materialLib, opts = {}) {
  const group = new THREE.Group();
  group.name = opts.name || 'ShoreAbutmentPylons';

  const halfTotalFn =
    typeof opts.halfTotalAt === 'function'
      ? opts.halfTotalAt
      : (opts.widthProfile || makeDeckWidthProfile(frame, opts)).halfTotalAt;
  const pylonW = Math.min(0.68, opts.pylonWidth ?? 0.62);
  const pylonL = Math.min(1.65, opts.pylonLength ?? 1.45);
  const pylonH = opts.pylonHeight ?? 2.85;
  const positionsS = opts.positionsS || [1.2, frame.length - 1.2];

  const col = new GeometryCollector();
  const capCol = new GeometryCollector();

  for (const s of positionsS) {
    const y = frame.deckY(s);
    const ht = halfTotalFn(s);
    for (const side of [-1, 1]) {
      // 外侧面严格锁定在 ±ht，仅向桥面内侧（护栏带方向）收进，确保 0.00m 零外凸！
      const halfW = pylonW * 0.5;
      const tCenter = side * (ht - halfW);
      const [px, , pz] = frame.toWorld(s, tCenter, 0);
      const baseRing = makeChamferedRectPolygon(
        px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        pylonL * 0.50, halfW, 0.14
      );
      const topRing = makeChamferedRectPolygon(
        px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        pylonL * 0.44, halfW * 0.90, 0.12
      );
      col.pushPrism(baseRing, y - 0.50, topRing, y + pylonH, true, true);
      // 压顶帽仅沿桥轴 ±s 微挑，横向严格 <= halfW 绝不外凸出 ±ht
      const capRing = makeChamferedRectPolygon(
        px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        pylonL * 0.54, halfW, 0.14
      );
      capCol.pushPrism(topRing, y + pylonH - 0.05, capRing, y + pylonH + 0.30, true, true);
    }
  }

  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const bodyMesh = col.toMesh(getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb'), {
    name: 'AbutmentPylonBody',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (bodyMesh) group.add(bodyMesh);

  const capMesh = capCol.toMesh(getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary'), {
    name: 'AbutmentPylonCaps',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (capMesh) group.add(capMesh);

  return group;
}
