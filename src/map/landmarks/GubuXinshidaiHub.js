import { GUBU_BOULEVARD, GUBU_BALCONIES, GUBU_EAST_RETURN, GUBU_RING_TOWER_W, GUBU_RING_TOWER_E, GUBU_SLANT_TOWERS, GUBU_PERIM_BLOCKS } from './GubuPlan.js';
import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { getRealisticTreeBundle } from '../urban/RealisticFoliageHelper.js';

/**
 * 柳南双旗舰商业综合体：谷埠街国际商城 + 新时代商业港（GubuXinshidaiHub）
 * （src/map/landmarks/GubuXinshidaiHub.js）
 *
 * 严格对标大美柳州 VR 全景 (`vr_zone_c_gubujie_mall.png`, `vr_zone_c_xinshidai_port.png`) 与
 * `geometry.json` / `urban-districts.json` 实测轮廓：
 *
 * 1. 谷埠街国际商城（`mall_002`, `X ∈ [-1050.2..-630.1], Z ∈ [878.7..1191.6]`）：
 *    - 彻底消灭 `zone-c-before-02` 沿飞鹅二路漆黑空白底墙：将 `b#8135`/`b#8134`/`b#8173` 3–4F 商业裙楼打造为
 *      暖米黄/金黄挑檐 + 明亮通透 1–2F 橱窗 + 高清彩色柳州商业店招条 + 实体遮阳雨棚；
 *    - 南向飞鹅路主立面（1:1 复刻 `vr_zone_c_gubujie_mall.png`）：
 *      * 金黄顶檐连续商街（「大润发生活超市」「谷埠街教育培训中心」「牙管家口腔」「劲门美食城」与多彩底商）；
 *      * 跨 `谷埠街`（`r#2080`, w=6m）标志性红陶砖石大拱门门楼（净高 >= 7.2m、高空跨拱 `obstacle=false`、
 *        两侧实心砖墩严退 6m 车行道外 >= 6.5m！）+ 拱心金字「谷 埠 街」+ 屋顶金色「谷埠街国际商城」立体大标 + 绿植屋顶花园；
 *      * 5 栋标志性 64m 亮白密格阳台高层（`b#8144..8147`, `b#8184`）配标志性「淡黄斜切棚架顶冠」，加内庭双环形 64m 塔（`b#8178/8179`）
 *        及北/东/西沿街 32–48m 白色商住塔（`b#8136..8143`, `b#8180..8183`, `b#8161/8162`）。
 * 2. 新时代商业港（`mall_001` 主馆 `b#8219`, 243×273m, `X ∈ [-1464..-1221], Z ∈ [1025..1298]`）：
 *    - 1:1 复刻 `vr_zone_c_xinshidai_port.png`：19.2m 4F 现代大商业体，北主立面与东西翼全包
 *      「深青绿玻璃幕墙 + 真实 3D 白色有机树枝分叉/中央菱形交错网格肋（0 纸片！）」+ 1F 暖铜橙挑檐雨棚；
 *    - 屋顶白色钢构桁架巨幅蓝黄大标「商业港家居建材城 / Shangyegang Home Furnishings & Construction Supplies Center」+ 彩环徽标；
 *    - 屋面 3 座平行深炭黑弧形拱顶采光天窗 + 中央标志性「橙白横条纹中庭阁楼」+ 地形贴合可步行北前场广场与停车位划线。
 * 3. 性能与碰撞硬红线：
 *    - 0 实时动态光源，11 个可见 Mesh（<= 14），`mergeWithVertexColors` 合批，0 NaN 顶点，完整 `clay`/`toon` 与昼夜自发光同步；
 *    - 严格遵守 `collision-contract.md`：实墙/柱墩/塔楼/树干/花池(`>=0.48m`) `obstacle=true`；护桩/坐凳 `isThinBarrier=true`；
 *      步行前场 `walkable=true, obstacle=false`；高空跨街拱/雨棚/招牌/树冠 `obstacle=false`；100% 保留 `谷埠街`/`飞鹅二路`/`鱼峰路`/`飞鹅路` 净空。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// ---------------------------------------------------------------------------
// 0. 精确双排斥区导出（由 LandmarkExclusions.js 接入；仅剔除建筑，绝不裁剪谷埠街等市政道路！）
// ---------------------------------------------------------------------------

export const GUBU_XINSHIDAI_EXCLUSIONS = Object.freeze([
  Object.freeze({
    id: 'gubujie-mall',
    name: '谷埠街国际商城（商业裙楼/谷埠街拱门/五栋斜冠白塔/双环内庭塔）',
    stage4Dir: 'src/map/landmarks/GubuXinshidaiHub.js',
    minX: -1050.2,
    maxX: -630.1,
    minZ: 878.7,
    maxZ: 1191.6,
    polygon: Object.freeze([
      Object.freeze([-1017.5, 1010.1]),
      Object.freeze([-1034.9, 1072.3]),
      Object.freeze([-1036.0, 1084.2]),
      Object.freeze([-1032.8, 1090.2]),
      Object.freeze([-942.4, 1121.2]),
      Object.freeze([-749.8, 1191.6]),
      Object.freeze([-730.2, 1191.6]),
      Object.freeze([-716.1, 1184.5]),
      Object.freeze([-712.8, 1179.7]),
      Object.freeze([-690.0, 1116.4]),
      Object.freeze([-656.2, 999.3]),
      Object.freeze([-630.1, 916.8]),
      Object.freeze([-630.1, 906.1]),
      Object.freeze([-632.3, 903.7]),
      Object.freeze([-668.2, 894.1]),
      Object.freeze([-745.5, 884.6]),
      Object.freeze([-834.7, 878.7]),
      Object.freeze([-891.3, 879.9]),
      Object.freeze([-980.5, 894.2]),
      Object.freeze([-1045.8, 912.2]),
      Object.freeze([-1049.1, 914.6]),
      Object.freeze([-1050.2, 919.3]),
    ]),
  }),
  Object.freeze({
    id: 'xinshidai-port',
    name: '新时代商业港（主馆白色树枝网格幕墙/三拱采光顶/商业港家居建材城）',
    stage4Dir: 'src/map/landmarks/GubuXinshidaiHub.js',
    minX: -1466.0,
    maxX: -1220.0,
    minZ: 1024.0,
    maxZ: 1299.5,
    // 紧贴 b#8219 主馆轮廓（南内庭微收 1.5m 严避 b#8222/b#8221/b#8220/b#8218，东缘严避 liuzhou-17z，北缘严避飞鹅路！）
    polygon: Object.freeze([
      Object.freeze([-1465.2, 1251.5]),
      Object.freeze([-1427.6, 1140.5]),
      Object.freeze([-1409.5, 1024.4]),
      Object.freeze([-1350.5, 1040.8]),
      Object.freeze([-1349.6, 1063.0]),
      Object.freeze([-1326.5, 1086.0]),
      Object.freeze([-1309.5, 1092.2]),
      Object.freeze([-1290.5, 1091.2]),
      Object.freeze([-1270.0, 1085.5]),
      Object.freeze([-1255.8, 1066.2]),
      Object.freeze([-1220.4, 1076.0]),
      Object.freeze([-1239.2, 1137.5]),
      Object.freeze([-1237.0, 1142.0]),
      Object.freeze([-1240.5, 1208.8]),
      Object.freeze([-1265.6, 1299.0]),
      Object.freeze([-1293.8, 1292.0]),
      Object.freeze([-1312.8, 1256.8]),
      Object.freeze([-1317.8, 1248.2]),
      Object.freeze([-1332.5, 1218.2]),
      Object.freeze([-1324.4, 1187.2]),
      Object.freeze([-1357.2, 1179.8]),
      Object.freeze([-1364.2, 1209.2]),
      Object.freeze([-1393.0, 1225.2]),
      Object.freeze([-1401.8, 1231.2]),
      Object.freeze([-1449.5, 1256.0]),
    ]),
  }),
]);

// ---------------------------------------------------------------------------
// 1. 实测多边形与塔楼锚点（100% 源自 geometry.json）
// ---------------------------------------------------------------------------

// 谷埠街国际商城西/东核心裙楼真实轮廓（严守谷埠街 r#2080 6m 车行道及飞鹅二路/鱼峰路/飞鹅路净空！）
const GUBU_PODIUM_WEST_RING = [
  [-976.7, 913.3], [-983.2, 914.7], [-981.4, 923.1], [-1033.2, 935.7], [-1035.1, 925.9],
  [-1040.4, 927.1], [-1025.9, 965.7], [-1022.5, 966.8], [-1019.1, 951.0], [-967.9, 966.6],
  [-970.3, 976.0], [-973.0, 975.7], [-975.9, 988.4], [-995.6, 983.5], [-998.9, 993.1],
  [-986.3, 998.5], [-1004.7, 1049.3], [-1017.2, 1043.9], [-1028.4, 1073.8], [-1022.2, 1075.6],
  [-1015.6, 1052.6], [-978.3, 1065.6], [-984.9, 1088.6], [-970.3, 1093.6], [-963.9, 1070.7],
  [-926.1, 1083.5], [-932.4, 1106.4], [-920.8, 1108.0], [-918.2, 1107.0], [-873.2, 1037.6],
  [-871.2, 1033.3], [-871.1, 1030.2], [-872.4, 1028.0], [-877.8, 1025.2], [-884.3, 1044.6],
  [-898.5, 1040.6], [-906.9, 1045.5], [-917.4, 1048.3], [-932.0, 1048.1], [-944.8, 1043.8],
  [-955.8, 1036.3], [-963.3, 1026.8], [-967.6, 1014.2], [-969.6, 1002.0], [-967.2, 990.2],
  [-961.8, 977.1], [-953.1, 967.3], [-941.5, 960.5], [-927.8, 957.8], [-917.5, 957.2],
  [-898.8, 965.0], [-889.2, 974.2], [-883.2, 983.6], [-855.4, 991.4], [-859.3, 1008.6],
  [-854.3, 1006.8], [-845.5, 992.5], [-878.8, 977.5], [-893.9, 963.9], [-908.6, 956.3],
  [-917.1, 954.7], [-913.0, 934.0], [-970.6, 948.4], [-973.4, 934.9], [-945.0, 927.9],
  [-948.7, 915.0], [-975.4, 920.7],
];

const GUBU_PODIUM_NW_STRIP_RING = [
  [-918.8, 935.7], [-913.0, 934.0], [-906.3, 895.3], [-906.3, 892.6], [-909.3, 889.0],
  [-948.7, 892.5], [-988.8, 901.7], [-1035.8, 916.4], [-1039.5, 919.1], [-1040.7, 922.2],
  [-1040.4, 927.1], [-1035.1, 925.9], [-1035.8, 922.8], [-984.1, 910.2], [-983.2, 914.7],
  [-976.7, 913.3], [-977.7, 907.5], [-911.2, 893.3], [-908.8, 906.4], [-948.7, 915.0],
  [-945.0, 927.9], [-921.5, 922.1],
];

const GUBU_PODIUM_EAST_RING = [
  [-669.1, 981.9], [-664.9, 967.0], [-719.2, 950.9], [-715.5, 936.4], [-661.1, 953.2],
  [-655.0, 935.6], [-680.4, 927.7], [-682.1, 934.3], [-712.7, 924.7], [-708.7, 910.5],
  [-679.1, 919.5], [-677.1, 912.7], [-651.0, 920.4], [-652.9, 910.2], [-663.2, 905.2],
  [-707.1, 901.6], [-719.6, 938.6], [-734.5, 991.3], [-743.4, 988.9], [-742.8, 987.3],
  [-802.4, 969.4], [-799.0, 955.6], [-738.8, 973.3], [-735.5, 961.4], [-794.6, 944.2],
  [-791.2, 930.0], [-731.7, 947.3], [-726.8, 929.3], [-752.2, 921.5], [-753.9, 928.1],
  [-784.6, 918.5], [-780.5, 904.2], [-750.9, 913.2], [-749.0, 906.4], [-722.8, 914.2],
  [-718.8, 900.5], [-781.3, 890.6], [-786.5, 890.9], [-789.8, 893.6], [-798.5, 931.4],
  [-804.3, 947.7], [-810.9, 963.1], [-833.2, 1002.7], [-837.2, 1012.3], [-834.7, 1015.9],
  [-831.6, 1017.2], [-827.6, 1000.6], [-780.8, 1015.0], [-775.1, 1011.8], [-764.6, 1009.2],
  [-750.0, 1009.4], [-737.2, 1013.6], [-726.2, 1021.2], [-718.7, 1030.6], [-714.4, 1043.2],
  [-712.5, 1055.5], [-714.8, 1067.3], [-720.3, 1080.3], [-729.0, 1090.1], [-740.6, 1096.8],
  [-754.3, 1099.6], [-770.8, 1098.1], [-783.3, 1092.3], [-792.9, 1083.1], [-799.2, 1072.2],
  [-852.3, 1056.4], [-847.6, 1037.7], [-854.7, 1035.8], GUBU_EAST_RETURN, [-903.7, 1116.5],
  [-898.3, 1120.9], [-886.1, 1125.8], [-879.4, 1102.1], [-842.0, 1114.9], [-848.7, 1138.6],
  [-836.6, 1142.4], [-829.9, 1118.5], [-792.4, 1131.3], [-782.2, 1102.5], [-771.5, 1106.0],
  [-781.4, 1135.9], [-744.0, 1148.7], [-750.8, 1172.4], [-744.3, 1173.8], [-737.8, 1173.7],
  [-732.4, 1171.6], [-725.1, 1166.4], [-717.9, 1149.8], [-741.2, 1139.7], [-727.5, 1099.0],
  [-705.3, 1107.5], [-681.3, 1024.3], [-705.0, 1016.0], [-693.9, 974.5],
];

// 新时代商业港主馆 b#8219 实测 39 点外轮廓（1:1 精确拟合）
const XINSHIDAI_RING = [
  [-1464.1, 1250.6], [-1426.5, 1140.3], [-1408.4, 1025.2], [-1351.2, 1041.3], [-1350.4, 1062.2],
  [-1342.7, 1060.5], [-1344.3, 1055.5], [-1335.5, 1052.7], [-1332.5, 1057.6], [-1347.5, 1067.2],
  [-1326.7, 1084.8], [-1309.5, 1091.3], [-1290.8, 1090.3], [-1276.0, 1086.4], [-1286.6, 1073.5],
  [-1278.1, 1068.1], [-1271.5, 1075.4], [-1275.3, 1078.1], [-1270.7, 1084.2], [-1256.0, 1066.7],
  [-1221.0, 1076.4], [-1240.1, 1137.5], [-1237.8, 1141.9], [-1241.3, 1208.7], [-1266.2, 1298.1],
  [-1293.1, 1291.3], [-1312.4, 1257.1], [-1321.2, 1263.2], [-1326.5, 1254.1], [-1317.6, 1248.7],
  [-1334.1, 1218.2], [-1325.8, 1188.7], [-1356.0, 1181.3], [-1362.8, 1208.7], [-1391.6, 1224.6],
  [-1385.2, 1237.9], [-1394.5, 1242.9], [-1400.9, 1230.4], [-1449.2, 1254.9],
];

// ---------------------------------------------------------------------------
// 2. 地形采样与实心几何辅助工具
// ---------------------------------------------------------------------------

function sampleGroundY(mapCtx, x, z, fallback = -0.4) {
  if (mapCtx) {
    if (typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    if (typeof mapCtx.getTerrainHeight === 'function') {
      const y = mapCtx.getTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
  }
  return fallback;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'gubuXinshidaiGeos_v1', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, false);
    const unitSphere = new THREE.SphereGeometry(0.5, 8, 6);

    const treeTrunkGeo = new THREE.CylinderGeometry(0.19, 0.32, 3.6, 8, 1, false);
    treeTrunkGeo.translate(0, 1.8, 0);

    const crownParts = [
      { geo: new THREE.IcosahedronGeometry(2.25, 1), pos: [0, 1.05, 0], scale: [1.14, 0.78, 1.12], color: 0x45863d },
      { geo: new THREE.IcosahedronGeometry(1.75, 1), pos: [1.28, 0.42, 0.80], scale: [1.06, 0.75, 1.02], color: 0x529546 },
      { geo: new THREE.IcosahedronGeometry(1.68, 1), pos: [-1.24, 0.48, 0.74], scale: [1.04, 0.74, 1.04], color: 0x387534 },
      { geo: new THREE.IcosahedronGeometry(1.65, 1), pos: [0.76, 0.36, -1.18], scale: [1.02, 0.72, 1.04], color: 0x4b8d42 },
      { geo: new THREE.IcosahedronGeometry(1.62, 1), pos: [-1.05, 0.40, -0.98], scale: [1.00, 0.72, 1.00], color: 0x3b7a36 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return { unitBox, unitCyl8, unitSphere, treeTrunkGeo, treeCrownGeo };
  });
}

function pushBox(bucket, geos, x0, x1, y0, y1, z0, z1, color) {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const sz = z1 - z0;
  if (!(sx > 0.004 && sy > 0.004 && sz > 0.004)) return;
  bucket.push({
    geo: geos.unitBox,
    pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5],
    scale: [sx, sy, sz],
    color,
  });
}

function pushRotBox(bucket, geos, cx, cy, cz, sx, sy, sz, rotY, color, rotX = 0, rotZ = 0) {
  if (!(sx > 0.004 && sy > 0.004 && sz > 0.004)) return;
  bucket.push({
    geo: geos.unitBox,
    pos: [cx, cy, cz],
    rot: [rotX, rotY, rotZ, 'YXZ'],
    scale: [sx, sy, sz],
    color,
  });
}

function pushCyl(bucket, geos, x, y0, y1, z, r, color) {
  const h = y1 - y0;
  if (!(h > 0.004 && r > 0.004)) return;
  bucket.push({
    geo: geos.unitCyl8,
    pos: [x, (y0 + y1) * 0.5, z],
    scale: [r * 2, h, r * 2],
    color,
  });
}

function pushSphere(bucket, geos, x, y, z, rx, ry, rz, color) {
  if (!(rx > 0.004 && ry > 0.004 && rz > 0.004)) return;
  bucket.push({
    geo: geos.unitSphere,
    pos: [x, y, z],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

/** 3D 两点间实心方梁（用于白色有机树枝分叉/菱形网格肋与屋顶钢构桁架，100% 实心 0 纸片！） */
function pushStrut3D(bucket, geos, pA, pB, thickW, thickD, color) {
  const dx = pB[0] - pA[0];
  const dy = pB[1] - pA[1];
  const dz = pB[2] - pA[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.02) return;
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3((pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5, (pA[2] + pB[2]) * 0.5),
    quat,
    new THREE.Vector3(thickW, len + 0.08, thickD)
  );
  bucket.push({ geo: geos.unitBox, matrix: mat, color });
}

function makeExtrudedPolygonGeo(ringXZ, y0, y1) {
  const shape = new THREE.Shape();
  for (let i = 0; i < ringXZ.length; i++) {
    const [x, z] = ringXZ[i];
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, y1 - y0),
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, y0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** 推入单面朝向 (nx, 0, nz) 的高清招牌四边形（0 镜像，正法线朝外） */
function pushSignQuad(signBuf, cx, cy, cz, nx, nz, w, h, uvRect) {
  const len = Math.hypot(nx, nz) || 1;
  const ux = nx / len;
  const uz = nz / len;
  // 右向向量 r = (uz, 0, -ux)，保证 (B-A)x(C-A) 严格指向 (ux, 0, uz)
  const rx = uz;
  const rz = -ux;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const ax = cx - rx * hw, az = cz - rz * hw;
  const bx = cx + rx * hw, bz = cz + rz * hw;
  const y0 = cy - hh, y1 = cy + hh;

  signBuf.pos.push(
    ax, y0, az, bx, y0, bz, bx, y1, bz,
    ax, y0, az, bx, y1, bz, ax, y1, az
  );
  signBuf.uv.push(
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v0, uvRect.u1, uvRect.v1,
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v1, uvRect.u0, uvRect.v1
  );
}

/** 构建地形贴合可步行石材铺装网格（带 -1.6m 实心地下收口裙边） */
function buildTerrainConformingQuad(mapCtx, p00, p10, p11, p01, nu, nv, yLift, skirtDrop, colorFn) {
  const pos = [];
  const col = [];
  const cTmp = new THREE.Color();
  const gx = [], gy = [], gz = [];

  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const rx = [], ry = [], rz = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const vx = (1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + u * v * p11[0] + (1 - u) * v * p01[0];
      const vz = (1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + u * v * p11[1] + (1 - u) * v * p01[1];
      const vy = sampleGroundY(mapCtx, vx, vz, 0) + yLift;
      rx.push(vx); ry.push(vy); rz.push(vz);
    }
    gx.push(rx); gy.push(ry); gz.push(rz);
  }

  // 自动检验顶面绕序使其严格朝 +Y（向上！）
  const e1x = gx[0][1] - gx[0][0], e1z = gz[0][1] - gz[0][0];
  const e2x = gx[1][0] - gx[0][0], e2z = gz[1][0] - gz[0][0];
  // cross(e2, e1).y = e2z*e1x - e2x*e1z
  const flipTop = (e2z * e1x - e2x * e1z) < 0;

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, hex) => {
    cTmp.setHex(hex);
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    col.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const ax = gx[j][i], ay = gy[j][i], az = gz[j][i];
      const bx = gx[j][i + 1], by = gy[j][i + 1], bz = gz[j][i + 1];
      const cx = gx[j + 1][i + 1], cy = gy[j + 1][i + 1], cz = gz[j + 1][i + 1];
      const dx = gx[j + 1][i], dy = gy[j + 1][i], dz = gz[j + 1][i];
      const hex = colorFn(i, j, (ax + cx) * 0.5, (az + cz) * 0.5);
      if (!flipTop) {
        pushTri(ax, ay, az, dx, dy, dz, cx, cy, cz, hex);
        pushTri(ax, ay, az, cx, cy, cz, bx, by, bz, hex);
      } else {
        pushTri(ax, ay, az, cx, cy, cz, dx, dy, dz, hex);
        pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, hex);
      }
    }
  }

  // 四周地下收口裙边
  const curbHex = 0x868a90;
  const pushSkirt = (xA, yA, zA, xB, yB, zB) => {
    pushTri(xA, yA - skirtDrop, zA, xB, yB - skirtDrop, zB, xB, yB, zB, curbHex);
    pushTri(xA, yA - skirtDrop, zA, xB, yB, zB, xA, yA, zA, curbHex);
  };
  for (let i = 0; i < nu; i++) {
    pushSkirt(gx[0][i + 1], gy[0][i + 1], gz[0][i + 1], gx[0][i], gy[0][i], gz[0][i]);
    pushSkirt(gx[nv][i], gy[nv][i], gz[nv][i], gx[nv][i + 1], gy[nv][i + 1], gz[nv][i + 1]);
  }
  for (let j = 0; j < nv; j++) {
    pushSkirt(gx[j][0], gy[j][0], gz[j][0], gx[j + 1][0], gy[j + 1][0], gz[j + 1][0]);
    pushSkirt(gx[j + 1][nu], gy[j + 1][nu], gz[j + 1][nu], gx[j][nu], gy[j][nu], gz[j][nu]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// 3. 高清 2048×1024 双地标统一招牌总图集（Canvas 2D，0 Emoji）
// ---------------------------------------------------------------------------

const HUB_SIGN_UV = Object.freeze({
  // y: 0..256 — 两大主地标屋顶大字
  gubuRoofGold:   { u0: 0 / 2048,    u1: 896 / 2048,  v0: 1 - 256 / 1024, v1: 1 - 0 / 1024 },
  xinshidaiRoof:  { u0: 896 / 2048,  u1: 2048 / 2048, v0: 1 - 256 / 1024, v1: 1 - 0 / 1024 },
  // y: 256..512 — 谷埠街拱门匾 + 飞鹅路实景南立面大招牌
  gubuArchPlaque: { u0: 0 / 2048,    u1: 512 / 2048,  v0: 1 - 512 / 1024, v1: 1 - 256 / 1024 },
  gubuSouthLeft:  { u0: 512 / 2048,  u1: 1280 / 2048, v0: 1 - 512 / 1024, v1: 1 - 256 / 1024 },
  gubuSouthRight: { u0: 1280 / 2048, u1: 2048 / 2048, v0: 1 - 512 / 1024, v1: 1 - 256 / 1024 },
  // y: 512..768 — 飞鹅二路/鱼峰路北东立面多彩商街（彻底消灭漆黑底墙！）
  gubuNorthStripA:{ u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 768 / 1024, v1: 1 - 512 / 1024 },
  gubuNorthStripB:{ u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 768 / 1024, v1: 1 - 512 / 1024 },
  // y: 768..1024 — 谷埠街北门头 / 鱼峰路美食时尚带 / 新时代 1F 红蓝入口门头
  gubuNorthGate:  { u0: 0 / 2048,    u1: 680 / 2048,  v0: 1 - 1024 / 1024, v1: 1 - 768 / 1024 },
  gubuEastStrip:  { u0: 680 / 2048,  u1: 1360 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 768 / 1024 },
  xinshidaiEntry: { u0: 1360 / 2048, u1: 2048 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 768 / 1024 },
});

function drawXinshidaiLogo(ctx, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  // 外圈金橙日轮 + 内部蔚蓝海浪双环（1:1 复刻 vr_zone_c_xinshidai_port.png 左侧彩标！）
  const gTop = ctx.createLinearGradient(-r, -r, r, 0);
  gTop.addColorStop(0, '#f7d23c');
  gTop.addColorStop(0.55, '#f28c24');
  gTop.addColorStop(1, '#e64b24');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = gTop;
  ctx.fill();

  const gWave = ctx.createLinearGradient(-r, 0, r, r);
  gWave.addColorStop(0, '#10a6e8');
  gWave.addColorStop(1, '#1246a6');
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.94, 0.05 * Math.PI, 1.05 * Math.PI);
  ctx.quadraticCurveTo(-r * 0.2, -r * 0.22, r * 0.3, r * 0.14);
  ctx.quadraticCurveTo(r * 0.65, r * 0.34, r * 0.92, r * 0.12);
  ctx.closePath();
  ctx.fillStyle = gWave;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#e8f6ff';
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = r * 0.09;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function getHubSignageTexture() {
  return getOrCreateCached(TEX_CACHE, 'gubuXinshidaiSignAtlas_v1', () => {
    const surf = createScaledCanvas2D(2048, 1024);
    if (!surf) {
      const tex = new THREE.DataTexture(new Uint8Array([220, 178, 64, 255]), 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
    const { canvas, ctx } = surf;
    ctx.fillStyle = '#242930';
    ctx.fillRect(0, 0, 2048, 1024);
    ctx.textBaseline = 'middle';

    // -----------------------------------------------------------------------
    // 1. gubuRoofGold (0..896, 0..256): 深棕钢架底衬 + 立体鎏金大字「谷埠街国际商城」
    // -----------------------------------------------------------------------
    const gGubu = ctx.createLinearGradient(0, 0, 0, 256);
    gGubu.addColorStop(0, '#2a221d');
    gGubu.addColorStop(0.5, '#3b2e26');
    gGubu.addColorStop(1, '#221b17');
    ctx.fillStyle = gGubu;
    ctx.fillRect(0, 0, 896, 256);
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 880, 240);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 12, 6, 0.65)';
    ctx.font = '900 108px "STKaiti", "Kaiti SC", "Songti SC", "PingFang SC", serif';
    ctx.fillText('谷埠街国际商城', 452, 122);
    const goldGrad = ctx.createLinearGradient(0, 48, 0, 186);
    goldGrad.addColorStop(0, '#fff1b8');
    goldGrad.addColorStop(0.5, '#f0be4a');
    goldGrad.addColorStop(1, '#c98e24');
    ctx.fillStyle = goldGrad;
    ctx.fillText('谷埠街国际商城', 448, 118);
    ctx.fillStyle = '#e8d094';
    ctx.font = '700 28px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('G U B U J I E   I N T E R N A T I O N A L   M A L L', 448, 210);

    // -----------------------------------------------------------------------
    // 2. xinshidaiRoof (896..2048, 0..256): 1:1 复刻「商业港家居建材城」蓝字黄底英文巨幅屋顶牌
    // -----------------------------------------------------------------------
    // 浅灰银钢构背架肌理
    ctx.fillStyle = '#cfd5dc';
    ctx.fillRect(896, 0, 1152, 256);
    ctx.strokeStyle = 'rgba(92, 102, 114, 0.36)';
    ctx.lineWidth = 3;
    for (let x = 896; x <= 2048; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 48, 160); ctx.stroke();
    }
    // 左侧彩环徽标
    drawXinshidaiLogo(ctx, 978, 128, 74);
    // 顶部鲜明钴蓝大字「商 业 港 家 居 建 材 城」（严格限制 maxWidth=948，确保 8 字含「城」完整居中零裁切！）
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(15, 34, 78, 0.45)';
    ctx.font = '900 84px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('商 业 港 家 居 建 材 城', 1076, 96, 948);
    ctx.fillStyle = '#1556c8';
    ctx.fillText('商 业 港 家 居 建 材 城', 1072, 92, 948);
    // 下方深黑底亮黄英文标语带（严格限制 maxWidth=932，确保完整英文零裁切！）
    ctx.fillStyle = '#161c24';
    ctx.fillRect(1068, 158, 958, 64);
    ctx.fillStyle = '#f8cb32';
    ctx.font = '800 28px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('Shangyegang Home Furnishings & Construction Supplies Center', 1082, 191, 932);

    // -----------------------------------------------------------------------
    // 3. gubuArchPlaque (0..512, 256..512): 红陶砖拱顶「谷 埠 街」鎏金门匾
    // -----------------------------------------------------------------------
    const gArch = ctx.createLinearGradient(0, 256, 0, 512);
    gArch.addColorStop(0, '#c65c42');
    gArch.addColorStop(0.5, '#b64a34');
    gArch.addColorStop(1, '#983a28');
    ctx.fillStyle = gArch;
    ctx.fillRect(0, 256, 512, 256);
    ctx.strokeStyle = '#f0c96a';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 270, 484, 228);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(42, 14, 8, 0.5)';
    ctx.font = '900 122px "STKaiti", "Kaiti SC", "Songti SC", serif';
    ctx.fillText('谷 埠 街', 260, 388);
    ctx.fillStyle = '#ffe594';
    ctx.fillText('谷 埠 街', 256, 384);

    // -----------------------------------------------------------------------
    // 4. gubuSouthLeft (512..1280, 256..512): 飞鹅路拱门西侧商街（亮黄顶檐 + 翡翠绿超市 + 时尚底商）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#e0d6c2';
    ctx.fillRect(512, 256, 768, 256);
    // 顶部连续金黄商业檐带
    ctx.fillStyle = '#e5b638';
    ctx.fillRect(512, 256, 768, 52);
    // 翡翠绿超市招牌（复刻实景图拱门左绿底大标！）
    ctx.fillStyle = '#249450';
    ctx.fillRect(536, 326, 340, 108);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('谷埠生活超市', 706, 380);
    // 紧邻拱门的暖红/橙商铺牌
    ctx.fillStyle = '#cc322b';
    ctx.fillRect(896, 326, 364, 108);
    ctx.fillStyle = '#fff2c8';
    ctx.font = '900 42px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('老城名品百货城', 1078, 380);
    // 底层多彩商铺灯带
    const segColsL = ['#1f5ca8', '#d63b2f', '#2c8a56', '#d88228'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = segColsL[i];
      ctx.fillRect(520 + i * 188, 450, 178, 52);
    }

    // -----------------------------------------------------------------------
    // 5. gubuSouthRight (1280..2048, 256..512): 飞鹅路拱门东侧商街（1:1 复刻照片右侧三大实景店招！）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#20262e';
    ctx.fillRect(1280, 256, 768, 256);
    // 左：谷埠街教育培训中心（暗灰底红字蓝条）
    ctx.fillStyle = '#2f3844';
    ctx.fillRect(1288, 266, 246, 172);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('谷埠街教育中心', 1411, 312);
    ctx.fillStyle = '#1866c2';
    ctx.fillRect(1296, 358, 230, 68);
    ctx.fillStyle = '#fff6d8';
    ctx.font = '700 26px "PingFang SC", sans-serif';
    ctx.fillText('精品品牌旗舰店', 1411, 392);
    // 中：标志性黑底亮黄大字「牙管家口腔」（实景照片中最醒目招牌！）
    ctx.fillStyle = '#161a20';
    ctx.fillRect(1544, 266, 256, 172);
    ctx.strokeStyle = '#f5c836';
    ctx.lineWidth = 4;
    ctx.strokeRect(1550, 272, 244, 160);
    ctx.fillStyle = '#ffd238';
    ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('牙管家口腔', 1672, 338);
    ctx.fillStyle = '#e8ecf0';
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.fillText('全口种植 · 正畸中心', 1672, 396);
    // 右：暖橙底「劲门美食城」（复刻照片右端暖橙招牌！）
    ctx.fillStyle = '#df8d36';
    ctx.fillRect(1810, 266, 230, 172);
    ctx.fillStyle = '#fff8e2';
    ctx.font = '900 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('劲门美食城', 1925, 338);
    ctx.fillStyle = '#4a240e';
    ctx.font = '700 24px "PingFang SC", sans-serif';
    ctx.fillText('柳州螺蛳粉 · 小吃街', 1925, 396);
    // 底层多彩 1F 店铺招牌带
    const segColsR = ['#1e66b8', '#d62e2e', '#e5a828', '#228b58', '#d9483b'];
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = segColsR[i];
      ctx.fillRect(1288 + i * 150, 450, 142, 52);
    }

    // -----------------------------------------------------------------------
    // 6. gubuNorthStripA (0..1024, 512..768): 飞鹅二路北立面东段（彻底替换 zone-c-before-02 漆黑底墙！）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#efe7d8';
    ctx.fillRect(0, 512, 1024, 256);
    ctx.fillStyle = '#e4b436';
    ctx.fillRect(0, 512, 1024, 46);
    const northShopsA = [
      { x: 16,  w: 236, bg: '#c92a2a', fg: '#fff4d2', t: '谷埠国际服饰城', s: 'FASHION PLAZA' },
      { x: 268, w: 236, bg: '#1a569e', fg: '#ffffff', t: '数码通讯广场', s: 'DIGITAL CENTER' },
      { x: 520, w: 236, bg: '#e08b2c', fg: '#fff8e6', t: '龙城风味美食街', s: 'LIUZHOU FOOD' },
      { x: 772, w: 236, bg: '#1e6e4a', fg: '#ffffff', t: '茗茶黄金珠宝城', s: 'JEWELRY & TEA' },
    ];
    for (const sh of northShopsA) {
      ctx.fillStyle = sh.bg;
      ctx.fillRect(sh.x, 572, sh.w, 118);
      ctx.strokeStyle = '#fff5dc';
      ctx.lineWidth = 3;
      ctx.strokeRect(sh.x + 5, 577, sh.w - 10, 108);
      ctx.fillStyle = sh.fg;
      ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(sh.t, sh.x + sh.w * 0.5, 616);
      ctx.font = '700 18px "Helvetica Neue", Arial, sans-serif';
      ctx.fillText(sh.s, sh.x + sh.w * 0.5, 660);
      // 底层温暖橱窗内透色带
      const gWin = ctx.createLinearGradient(0, 698, 0, 762);
      gWin.addColorStop(0, '#fff1d2');
      gWin.addColorStop(1, '#c9ab82');
      ctx.fillStyle = gWin;
      ctx.fillRect(sh.x + 4, 698, sh.w - 8, 60);
    }

    // -----------------------------------------------------------------------
    // 7. gubuNorthStripB (1024..2048, 512..768): 飞鹅二路北立面西段商街
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#efe7d8';
    ctx.fillRect(1024, 512, 1024, 256);
    ctx.fillStyle = '#e4b436';
    ctx.fillRect(1024, 512, 1024, 46);
    const northShopsB = [
      { x: 1040, w: 236, bg: '#26384d', fg: '#ffd666', t: '谷埠家居精品馆', s: 'HOME & LIVING' },
      { x: 1292, w: 236, bg: '#b83242', fg: '#ffffff', t: '潮流鞋包名品汇', s: 'TRENDY MALL' },
      { x: 1544, w: 236, bg: '#24788f', fg: '#ffffff', t: '运动休闲奥莱城', s: 'SPORTS OUTLET' },
      { x: 1796, w: 236, bg: '#d66828', fg: '#fff6de', t: '柳南特色手信街', s: 'LOCAL SPECIALTY' },
    ];
    for (const sh of northShopsB) {
      ctx.fillStyle = sh.bg;
      ctx.fillRect(sh.x, 572, sh.w, 118);
      ctx.strokeStyle = '#fff5dc';
      ctx.lineWidth = 3;
      ctx.strokeRect(sh.x + 5, 577, sh.w - 10, 108);
      ctx.fillStyle = sh.fg;
      ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(sh.t, sh.x + sh.w * 0.5, 616);
      ctx.font = '700 18px "Helvetica Neue", Arial, sans-serif';
      ctx.fillText(sh.s, sh.x + sh.w * 0.5, 660);
      const gWin = ctx.createLinearGradient(0, 698, 0, 762);
      gWin.addColorStop(0, '#fff1d2');
      gWin.addColorStop(1, '#c9ab82');
      ctx.fillStyle = gWin;
      ctx.fillRect(sh.x + 4, 698, sh.w - 8, 60);
    }

    // -----------------------------------------------------------------------
    // 8. gubuNorthGate (0..680, 768..1024): 飞鹅二路谷埠街北入口醒目门楼牌
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#9c2c24';
    ctx.fillRect(0, 768, 680, 256);
    ctx.strokeStyle = '#f2c85b';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 780, 656, 232);
    ctx.fillStyle = '#ffe58c';
    ctx.font = '900 76px "STKaiti", "Songti SC", "PingFang SC", serif';
    ctx.fillText('谷埠街国际商城', 340, 864);
    ctx.fillStyle = '#fff4d6';
    ctx.font = '700 32px "PingFang SC", sans-serif';
    ctx.fillText('北广场主入口  ·  飞鹅二路商业长廊', 340, 954);

    // -----------------------------------------------------------------------
    // 9. gubuEastStrip (680..1360, 768..1024): 鱼峰路东立面商街招牌带
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#ece3d3';
    ctx.fillRect(680, 768, 680, 256);
    ctx.fillStyle = '#d95e36';
    ctx.fillRect(680, 768, 680, 48);
    ctx.fillStyle = '#20364c';
    ctx.fillRect(696, 830, 316, 118);
    ctx.fillStyle = '#ffd562';
    ctx.font = '900 36px "PingFang SC", sans-serif';
    ctx.fillText('谷埠时尚百货', 854, 888);
    ctx.fillStyle = '#c42e2e';
    ctx.fillRect(1028, 830, 316, 118);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('柳江桥南名品街', 1186, 888);
    ctx.fillStyle = '#f5e4c8';
    ctx.fillRect(696, 958, 648, 56);

    // -----------------------------------------------------------------------
    // 10. xinshidaiEntry (1360..2048, 768..1024): 新时代商业港 1F 蓝红主入口门头
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#183862';
    ctx.fillRect(1360, 768, 688, 256);
    ctx.fillStyle = '#cf242a';
    ctx.fillRect(1360, 944, 688, 80);
    drawXinshidaiLogo(ctx, 1446, 856, 56);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('新时代商业港', 1524, 836);
    ctx.fillStyle = '#f8cb32';
    ctx.font = '800 28px "PingFang SC", sans-serif';
    ctx.fillText('家居建材城 · 主入口大厅', 1526, 898);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff4d6';
    ctx.font = '800 32px "PingFang SC", sans-serif';
    ctx.fillText('全屋定制  ·  品牌卫浴  ·  灯饰软装  ·  一站购齐', 1704, 984);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// ---------------------------------------------------------------------------
// 4. 共享材质库（完整兼容 clay / toon 双态与昼夜自发光，0 动态光源）
// ---------------------------------------------------------------------------

function getHubMaterials() {
  return getOrCreateCached(MAT_CACHE, 'gubuXinshidaiMats_v1', () => {
    const gubuSolidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.14,
      specThreshold: 0.88,
      rimStrength: 0.20,
      // 北立面背光微提暖补偿：彻底杜绝飞鹅二路北侧底商发暗发黑！
      shadowLift: new THREE.Color(0.18, 0.16, 0.13),
      indirectShadowTint: new THREE.Color(0.95, 0.92, 0.89),
      clayColor: 0xebe6dd,
    });
    gubuSolidMat.vertexColors = true;
    gubuSolidMat.name = 'GubuXinshidaiGubuSolidVC';

    const xinSolidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.20,
      specThreshold: 0.86,
      rimStrength: 0.24,
      shadowLift: new THREE.Color(0.16, 0.17, 0.17),
      indirectShadowTint: new THREE.Color(0.92, 0.94, 0.96),
      clayColor: 0xeeece7,
    });
    xinSolidMat.vertexColors = true;
    xinSolidMat.name = 'GubuXinshidaiXinSolidVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.06,
      shadowLift: new THREE.Color(0.13, 0.13, 0.12),
      indirectShadowTint: new THREE.Color(0.94, 0.93, 0.91),
      clayColor: 0xe5e0d6,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'GubuXinshidaiWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.86,
      roughness: 0.12,
      metalness: 0.26,
      envMapIntensity: 1.65,
      clayColor: 0xb6cad6,
      clayOpacity: 0.44,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'GubuXinshidaiGlassVC';

    const foliageMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.16,
      shadowLift: new THREE.Color(0.08, 0.12, 0.06),
      indirectShadowTint: new THREE.Color(0.88, 0.94, 0.86),
      clayColor: 0xd9dfd4,
    });
    foliageMat.vertexColors = true;
    foliageMat.name = 'GubuXinshidaiFoliageVC';

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffcc78),
      emissiveIntensity: 0.22,
      roughness: 0.28,
      metalness: 0.05,
    });
    emissiveMat.name = 'GubuXinshidaiEmissiveVC';
    emissiveMat.userData.skipAnimeOutline = true;

    const signTex = getHubSignageTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff4de),
      emissiveMap: signTex,
      emissiveIntensity: 0.18,
      roughness: 0.42,
      metalness: 0.06,
      side: THREE.FrontSide,
    });
    signMat.name = 'GubuXinshidaiSignAtlasMat';
    signMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x634836, {
      specStrength: 0.03,
      rimStrength: 0.08,
      clayColor: 0xd4cdc2,
    });
    trunkMat.name = 'GubuXinshidaiTrunkMat';

    const crownMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.18,
      shadowLift: new THREE.Color(0.09, 0.12, 0.06),
      clayColor: 0xd9e0d2,
    });
    crownMat.vertexColors = true;
    crownMat.name = 'GubuXinshidaiCrownMat';
    crownMat.userData.skipAnimeOutline = true;

    return {
      gubuSolidMat,
      xinSolidMat,
      walkableMat,
      glassMat,
      foliageMat,
      emissiveMat,
      signMat,
      trunkMat,
      crownMat,
    };
  });
}

// ---------------------------------------------------------------------------
// 5. 地标一：谷埠街国际商城（mall_002）1:1 VR 精雕构建
// ---------------------------------------------------------------------------

/** 沿局部旋转矩形立面铺设明亮商铺立面、金黄挑檐、底商橱窗、招牌与遮阳雨棚 */
function addGubuStreetArcadeSegment(
  mapCtx, geos, buckets, signBuf,
  pA, pB, outSign, arcadeH, uvKey, opts = {}
) {
  const solid = buckets.gubuSolid;
  const glass = buckets.glass;
  const overhang = buckets.overhangs;
  const emissive = buckets.emissive;

  const dx = pB[0] - pA[0];
  const dz = pB[1] - pA[1];
  const len = Math.hypot(dx, dz);
  if (len < 4.0) return;

  // 单位切向与外法线（outSign = +1 表示向右法线，-1 表示向左法线）
  const tx = dx / len;
  const tz = dz / len;
  let nx = tz * outSign;
  let nz = -tx * outSign;
  const yaw = Math.atan2(-dz, dx);

  const CREAM_STONE   = 0xeee4d2;
  const GOLD_CORNICE  = 0xe5b73a;
  const TERRA_ACCENT  = 0xc95a36;
  const SHOP_GLASS    = 0x6b92a8;
  const FRAME_CHAR    = 0x2c343e;
  const WARM_GLOW     = 0xffe4a8;

  const bays = opts.bays ?? Math.max(1, Math.round(len / 24.0));
  const bayLen = len / bays;
  const depth = opts.depth || 2.2;

  for (let b = 0; b < bays; b++) {
    const t0 = b / bays;
    const t1 = (b + 1) / bays;
    const tm = (t0 + t1) * 0.5;
    const mx = pA[0] + dx * tm;
    const mz = pA[1] + dz * tm;
    const gy = sampleGroundY(mapCtx, mx, mz, -0.4);
    const yFoot = gy - 2.6;
    const yTop = gy + arcadeH;

    // 1) 明亮暖米黄商业立面墙体 + 实心裙底（彻底消灭漆黑底墙！）
    pushRotBox(solid, geos, mx - nx * (depth * 0.5), (yFoot + yTop) * 0.5, mz - nz * (depth * 0.5), bayLen + 0.15, yTop - yFoot, depth, yaw, CREAM_STONE);

    // 2) 标志性金黄/红陶顶部挑檐装饰腰带（1:1 呼应 vr_zone_c_gubujie_mall.png 连续亮黄顶带！）
    const topBandCol = opts.terracottaTop ? TERRA_ACCENT : GOLD_CORNICE;
    pushRotBox(solid, geos, mx + nx * 0.22, yTop - 1.05, mz + nz * 0.22, bayLen + 0.25, 2.05, 0.72, yaw, topBandCol);
    pushRotBox(solid, geos, mx + nx * 0.34, yTop + 0.08, mz + nz * 0.34, bayLen + 0.35, 0.36, 0.92, yaw, CREAM_STONE);

    // 3) 明亮 1F–2F 通透商业橱窗（浅蓝亮透玻璃 + 暖米石材分隔柱 + 暖光底商槽）
    pushRotBox(glass, geos, mx + nx * 0.08, gy + 2.35, mz + nz * 0.08, bayLen - 1.8, 4.1, 0.35, yaw, SHOP_GLASS);
    pushRotBox(solid, geos, mx + nx * 0.18, gy + 4.55, mz + nz * 0.18, bayLen + 0.15, 0.45, 0.55, yaw, FRAME_CHAR);
    // 两侧立柱
    for (const sgn of [-0.5, 0.5]) {
      const px = mx + tx * (bayLen * sgn);
      const pz = mz + tz * (bayLen * sgn);
      pushRotBox(solid, geos, px + nx * 0.22, gy + arcadeH * 0.5, pz + nz * 0.22, 1.05, arcadeH + 0.4, 0.75, yaw, CREAM_STONE);
    }

    // 4) 悬挑商业防雨挑檐（y = gy + 4.75m 高空 overhang obstacle=false！）
    pushRotBox(overhang, geos, mx + nx * 1.15, gy + 4.82, mz + nz * 1.15, bayLen - 0.4, 0.32, 2.0, yaw, opts.terracottaTop ? TERRA_ACCENT : FRAME_CHAR);
    pushRotBox(emissive, geos, mx + nx * 0.95, gy + 4.62, mz + nz * 0.95, bayLen - 2.4, 0.08, 0.26, yaw, WARM_GLOW);

    // 5) 高清彩色商业店招带（挂于 2–3F 商业看板位）
    if (!uvKey || (opts.bays && b % 3 !== 0)) continue;
    const signY = gy + Math.min(arcadeH - 3.6, 8.2);
    const uv = Array.isArray(uvKey) ? uvKey[b % uvKey.length] : uvKey;
    pushSignQuad(signBuf, mx + nx * 0.36, signY, mz + nz * 0.36, nx, nz, bayLen - 1.4, 5.4, uv);
  }
}

/** 构建谷埠街国际商城 1:1 标志性「64m 亮白密格阳台高层 + 淡黄斜切棚架顶冠」 */
function addGubuSlantCrownedTower(mapCtx, geos, buckets, spec) {
  const solid = buckets.gubuSolid;
  const glass = buckets.glass;

  const WHITE_MAIN     = 0xf1f3f6;
  const WHITE_LEDGE    = 0xe4e8ee;
  const BALCONY_GLASS  = 0x26394a;
  const CROWN_YELLOW   = 0xebd99c; // 实景照片标志性淡黄斜切屋顶棚架色！
  const CROWN_BEAM     = 0xf5ecc6;
  const DARK_CORE      = 0x303a46;

  const gy = sampleGroundY(mapCtx, spec.cx, spec.cz, -0.3);
  const yStart = gy + 13.0; // 自 3F 商业裙楼顶部无缝升起
  const yTop = gy + spec.h;
  const hShaft = yTop - yStart;
  const yaw = -spec.ang; // Three.js Y 旋转遵循右手系 (+X 朝 -Z)，故局部长轴沿 (cos(ang), sin(ang)) 需 rotY = -ang

  const cosA = Math.cos(spec.ang);
  const sinA = Math.sin(spec.ang);
  const toW = (u, v) => [
    spec.cx + u * cosA - v * sinA,
    spec.cz + u * sinA + v * cosA,
  ];

  // 1) 实心塔身内芯（仅自 3F 商业裙楼顶 yStart 向上至 yTop，绝不向下穿出破坏 1–3F 彩色商铺立面！）
  pushRotBox(solid, geos, spec.cx, (yStart - 0.5 + yTop) * 0.5, spec.cz, spec.w - 1.2, yTop - (yStart - 0.5), spec.d - 1.2, yaw, DARK_CORE);
  // 东西两端实心白山墙翼（1:1 还原照片中宽厚的纯白两侧封边墙！）
  for (const sgn of [-1, 1]) {
    const [ex, ez] = toW(sgn * (spec.w * 0.5 - 2.2), 0);
    pushRotBox(solid, geos, ex, yStart + hShaft * 0.5, ez, 4.4, hShaft + 1.2, spec.d, yaw, WHITE_MAIN);
    // 山墙小条窗
    for (let fl = 0; fl < 11; fl += 2) {
      const fy = yStart + 3.6 + fl * 4.2;
      if (fy > yTop - 3.5) break;
      const [wx, wz] = toW(sgn * (spec.w * 0.5 + 0.05), 0);
      pushRotBox(glass, geos, wx, fy, wz, 0.25, 1.8, spec.d * 0.36, yaw, BALCONY_GLASS);
    }
  }

  // 2) 南北两立面深退阳台玻璃幕墙 + 15 层密集白色水平阳台挑板 + 4 道竖向分隔肋
  const bayW = spec.w - 8.6;
  for (const sgn of [-1, 1]) {
    const [gx, gz] = toW(0, sgn * (spec.d * 0.5 - 0.55));
    pushRotBox(glass, geos, gx, yStart + hShaft * 0.5, gz, bayW, hShaft - 0.8, 0.55, yaw, BALCONY_GLASS);

    // 竖向白色分隔肋（将每层切分为经典 5 跨阳台）
    for (let k = -2; k <= 2; k++) {
      const u = (k / 5) * bayW;
      const [fx, fz] = toW(u, sgn * (spec.d * 0.5 - 0.12));
      pushRotBox(solid, geos, fx, yStart + hShaft * 0.5, fz, 0.65, hShaft, 0.95, yaw, WHITE_MAIN);
    }
  }

  // 对照南面航拍的连续阳台，横板与新增窗格共用层距。
  const numFloors = GUBU_BALCONIES;
  const flPitch = (hShaft - 2.0) / numFloors;
  for (let fl = 0; fl <= numFloors; fl++) {
    const fy = yStart + 1.0 + fl * flPitch;
    pushRotBox(solid, geos, spec.cx, fy, spec.cz, spec.w + 0.15, 0.62, spec.d + 0.45, yaw, fl % 3 === 0 ? WHITE_MAIN : WHITE_LEDGE);
    // 每户窗灯由 ApartmentWindows 跟随世界时间调节。
  }

  // 3) 标志性「斜切淡黄屋顶棚架顶冠（Slanted Pergola Crown）」（1:1 复刻照片 4 塔最醒目轮廓！）
  const crownLow = yTop + 1.4;
  const crownHigh = yTop + 6.8;
  const tiltAngle = spec.tiltSign * 0.145; // 约 8.3° 标志性斜切屋顶！
  // 两侧斜顶支撑白墙翼（一高一低）
  const [lx, lz] = toW(-spec.w * 0.44, 0);
  const [rx, rz] = toW(+spec.w * 0.44, 0);
  const hL = spec.tiltSign < 0 ? 6.6 : 2.2;
  const hR = spec.tiltSign < 0 ? 2.2 : 6.6;
  pushRotBox(solid, geos, lx, yTop + hL * 0.5, lz, 3.2, hL, spec.d * 0.86, yaw, WHITE_MAIN);
  pushRotBox(solid, geos, rx, yTop + hR * 0.5, rz, 3.2, hR, spec.d * 0.86, yaw, WHITE_MAIN);
  // 中央设备间机房盒
  pushRotBox(solid, geos, spec.cx, yTop + 1.9, spec.cz, spec.w * 0.42, 3.8, spec.d * 0.48, yaw, WHITE_LEDGE);
  // 标志性斜置淡黄色宽挑檐棚架框架 + 6 根格栅横梁
  const crownMidY = (crownLow + crownHigh) * 0.5;
  for (const sgn of [-1, 1]) {
    const [bx, bz] = toW(0, sgn * (spec.d * 0.42));
    pushRotBox(solid, geos, bx, crownMidY, bz, spec.w + 3.2, 0.92, 1.55, yaw, CROWN_YELLOW, 0, tiltAngle);
  }
  for (let k = -3; k <= 3; k++) {
    const u = (k / 3.4) * (spec.w * 0.46);
    const yBar = crownMidY + u * Math.tan(tiltAngle);
    const [px, pz] = toW(u, 0);
    pushRotBox(solid, geos, px, yBar, pz, 0.85, 0.68, spec.d * 0.92, yaw, CROWN_BEAM);
  }
}

/** 构建北/东/西沿街 32–48m 白色现代商住块（简洁清透阳台肌理） */
function addGubuPerimeterTower(mapCtx, geos, buckets, spec) {
  const solid = buckets.gubuSolid;
  const glass = buckets.glass;

  const WHITE_MAIN = 0xedf0f4;
  const WHITE_BAND = 0xdbe0e7;
  const WIN_GLASS  = 0x2d4458;
  const CAP_CREAM  = 0xe5d6a6;

  const gy = sampleGroundY(mapCtx, spec.cx, spec.cz, -0.3);
  const yStart = gy + 12.2;
  const yTop = gy + spec.h;
  const hShaft = Math.max(6.0, yTop - yStart);
  const yaw = -spec.ang;

  pushRotBox(solid, geos, spec.cx, (gy - 2.6 + yTop) * 0.5, spec.cz, spec.w - 0.8, yTop - (gy - 2.6), spec.d - 0.8, yaw, WHITE_MAIN);
  // 南北主面深窗带
  const cosA = Math.cos(spec.ang), sinA = Math.sin(spec.ang);
  for (const sgn of [-1, 1]) {
    const gx = spec.cx - sgn * (spec.d * 0.5 - 0.2) * sinA;
    const gz = spec.cz + sgn * (spec.d * 0.5 - 0.2) * cosA;
    pushRotBox(glass, geos, gx, yStart + hShaft * 0.5, gz, spec.w - 4.2, hShaft - 2.2, 0.45, yaw, WIN_GLASS);
  }
  // 水平白色腰线
  const tiers = Math.max(4, Math.round(hShaft / 3.6));
  for (let i = 0; i <= tiers; i++) {
    const fy = yStart + (hShaft * i) / tiers;
    pushRotBox(solid, geos, spec.cx, fy, spec.cz, spec.w + 0.15, 0.58, spec.d + 0.28, yaw, i === tiers ? CAP_CREAM : WHITE_BAND);
  }
  // 屋顶矮女儿墙与机房盒
  pushRotBox(solid, geos, spec.cx, yTop + 1.1, spec.cz, spec.w * 0.45, 2.2, spec.d * 0.52, yaw, WHITE_BAND);
}

function buildGubujieMall(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos) {
  const solid = buckets.gubuSolid;
  const glass = buckets.glass;
  const walkable = buckets.walkable;
  const thin = buckets.thinBarriers;
  const overhang = buckets.overhangs;
  const foliage = buckets.foliage;
  const emissive = buckets.emissive;

  const PODIUM_CREAM = 0xebe3d3;
  const PODIUM_ROOF  = 0xc7c3ba;
  const GOLD_BAND    = 0xe5b73a;
  const TERRA_BRICK  = 0xb84c35;
  const TERRA_DARK   = 0x8e3826;
  const STONE_TRIM   = 0xeee5d4;
  const GARDEN_HEDGE = 0x3b7b38;
  const BOLLARD_COL  = 0x9aa4b0;
  const LED_GOLD     = 0xffd67a;

  // -------------------------------------------------------------------------
  // A. 东西两大实心商业裙楼核心（100% 沿 b#8134 / b#8135 / b#8173 真实多边形，绝不侵入谷埠街！）
  // -------------------------------------------------------------------------
  const yBaseW = sampleGroundY(mapCtx, -955, 1005, -0.4);
  const yBaseE = sampleGroundY(mapCtx, -755, 1015, 0.2);
  const yPodiumTopW = yBaseW + 13.6;
  const yPodiumTopE = yBaseE + 13.8;

  for (const [ring, yTop] of [
    [GUBU_PODIUM_WEST_RING, yPodiumTopW],
    [GUBU_PODIUM_NW_STRIP_RING, yBaseW + 12.8],
    [GUBU_PODIUM_EAST_RING, yPodiumTopE],
  ]) {
    const gBody = makeExtrudedPolygonGeo(ring, -4.5, yTop);
    tempGeos.push(gBody);
    solid.push({ geo: gBody, color: PODIUM_CREAM });

    const gRoof = makeExtrudedPolygonGeo(ring, yTop - 0.12, yTop + 0.28);
    tempGeos.push(gRoof);
    solid.push({ geo: gRoof, color: PODIUM_ROOF });
  }

  // -------------------------------------------------------------------------
  // B. 彻底消灭 `zone-c-before-02` 漆黑底墙：北(飞鹅二路)、东(鱼峰路)、南(飞鹅路) 全彩活跃商街立面！
  // -------------------------------------------------------------------------
  // B1) 飞鹅二路东段、转角和鱼峰路。挑檐、底层橱窗与楼体共享轴线。
  for (const side of GUBU_BOULEVARD) {
    const signs = side.north
      ? [HUB_SIGN_UV.gubuNorthStripA,HUB_SIGN_UV.gubuNorthStripB]
      : side.corner ? null : [HUB_SIGN_UV.gubuEastStrip, HUB_SIGN_UV.gubuNorthStripA];
    addGubuStreetArcadeSegment(mapCtx, geos, buckets, signBuf, side.from, side.to, +1, 13.8, signs, {
      bays: side.bays, depth: side.depth, terracottaTop: !side.north,
    });
  }
  // B2) 北立面 — 沿飞鹅二路西段（b#8173 北缘：(-1036, 916) -> (-910, 889)，外法线朝北 -Z）
  addGubuStreetArcadeSegment(
    mapCtx, geos, buckets, signBuf,
    [-1034.0, 916.2], [-910.0, 890.2], +1, 13.2,
    [HUB_SIGN_UV.gubuNorthStripB, HUB_SIGN_UV.gubuNorthStripA]
  );
  // B3) 南立面西段 — 沿飞鹅路拱门西侧（严密外包 b#8144/8145/8134 南外沿直至拱门西墩！1:1 复刻照片左翼金黄顶+绿底超市！）
  addGubuStreetArcadeSegment(
    mapCtx, geos, buckets, signBuf,
    [-1026.5, 1077.8], [-922.5, 1113.5], -1, 14.0,
    [HUB_SIGN_UV.gubuSouthLeft, HUB_SIGN_UV.gubuNorthStripA],
    { depth: 6.5 }
  );
  // B4) 南立面东段 — 沿飞鹅路拱门东侧（严密外包 b#8146/8147/8184/8135 南外沿直至拱门东墩！1:1 复刻「谷埠街教育中心/牙管家口腔/劲门美食城」！）
  addGubuStreetArcadeSegment(
    mapCtx, geos, buckets, signBuf,
    [-896.8, 1122.2], [-739.0, 1176.2], -1, 14.2,
    [HUB_SIGN_UV.gubuSouthRight, HUB_SIGN_UV.gubuSouthRight],
    { depth: 6.5 }
  );

  // -------------------------------------------------------------------------
  // C. 标志性中央红陶砖石大拱门门楼（跨越 谷埠街 r#2080！净高 7.6m，两侧实墩严退 6m 车行道外！）
  //    r#2080 在此处走向：(-927.4, 1153.2) -> (-910.0, 1111.0) -> (-819.5, 963.5)
  //    精准锚定于 (-909.6, 1113.0) 使其红陶正脸与左右彩绘商铺街齐平，朝向南偏西对齐飞鹅路主轴（ang = +19.0°）！
  // -------------------------------------------------------------------------
  {
    const archCx = -909.6;
    const archCz = 1113.0;
    const archAng = 19.0 * Math.PI / 180;
    const yaw = -archAng;
    const cosA = Math.cos(archAng);
    const sinA = Math.sin(archAng);
    const toArch = (u, v) => [
      archCx + u * cosA - v * sinA,
      archCz + u * sinA + v * cosA,
    ];
    // 南向法线（沿 +v）：(-sinA, cosA) ≈ (-0.326, +0.946)
    const nxS = -sinA;
    const nzS = cosA;

    const gyArch = sampleGroundY(mapCtx, archCx, archCz, -0.35);
    const clearHalfSpan = 7.2; // 总净宽 14.4m（谷埠街仅 6m 宽！左右各留出 4.2m 宽裕人行空间，绝对不阻车行道！）
    const pierW = 5.4;
    const pierD = 12.0;
    const archTopY = gyArch + 14.4;
    const clearH = 7.6; // 高空净空 >= 7.6m（远超 6.2m 红线！）

    // 1) 两侧落地厚重红陶砖石门墩（obstacle=true，位于 u = ±(7.2 + 2.7) = ±9.9m！）+ 拱门两侧彩色底商橱窗与招牌
    for (const sgn of [-1, 1]) {
      const uPier = sgn * (clearHalfSpan + pierW * 0.5);
      const [px, pz] = toArch(uPier, 0);
      pushRotBox(solid, geos, px, (gyArch - 2.4 + archTopY) * 0.5, pz, pierW, archTopY - (gyArch - 2.4), pierD, yaw, TERRA_BRICK);
      // 底部石材勒脚、顶部金黄挑檐腰线与拱侧通透橱窗
      pushRotBox(solid, geos, px, gyArch + 0.55, pz, pierW + 0.35, 1.1, pierD + 0.35, yaw, STONE_TRIM);
      pushRotBox(solid, geos, px, archTopY - 0.5, pz, pierW + 0.55, 1.0, pierD + 0.55, yaw, GOLD_BAND);
      // 拱门两侧紧贴门墩的明亮 1F 橱窗玻璃与发光品牌灯箱（1:1 复刻照片拱门左右角 LED 大屏与旺铺！）
      const [wx, wz] = toArch(uPier, pierD * 0.5 + 0.14);
      pushRotBox(glass, geos, wx, gyArch + 2.6, wz, pierW - 0.9, 3.8, 0.35, yaw, 0x6b92a8);
      const [sx, sz] = toArch(uPier, pierD * 0.5 + 0.24);
      pushSignQuad(signBuf, sx, gyArch + 8.1, sz, nxS, nzS, pierW - 0.5, 5.2, sgn < 0 ? HUB_SIGN_UV.gubuSouthLeft : HUB_SIGN_UV.gubuSouthRight);
    }

    // 2) 高空跨街半圆红陶石拱与门楼上额（y >= gyArch + 7.6m，严格放入 overhang obstacle=false，车行畅通无阻！）
    const archSpanW = clearHalfSpan * 2 + 1.2;
    // 上方门楼实体砖墙板（y = clearH + 2.4 .. archTopY）
    pushRotBox(overhang, geos, archCx, gyArch + (clearH + 2.2 + 14.4) * 0.5, archCz, archSpanW + pierW * 2, 14.4 - (clearH + 2.2), pierD - 0.4, yaw, TERRA_BRICK);
    // 顶部暖米石檐口线脚
    pushRotBox(overhang, geos, archCx, archTopY + 0.35, archCz, archSpanW + pierW * 2 + 0.8, 0.75, pierD + 0.6, yaw, STONE_TRIM);

    // 弧形拱券翼（8 段弧形砖券从 u = -7.2 到 +7.2，拱脚起于 y = 7.6m，拱顶升至 y = 10.6m！）
    const archSegs = 10;
    for (let s = 0; s < archSegs; s++) {
      const a0 = (s / archSegs) * Math.PI;
      const a1 = ((s + 1) / archSegs) * Math.PI;
      const u0 = -Math.cos(a0) * clearHalfSpan;
      const y0 = clearH + Math.sin(a0) * 2.8;
      const u1 = -Math.cos(a1) * clearHalfSpan;
      const y1 = clearH + Math.sin(a1) * 2.8;
      const um = (u0 + u1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      const sLen = Math.hypot(u1 - u0, y1 - y0) + 0.25;
      const rz = Math.atan2(y1 - y0, u1 - u0);
      const [sx, sz] = toArch(um, 0);
      pushRotBox(overhang, geos, sx, gyArch + ym, sz, sLen, 1.05, pierD - 0.6, yaw, TERRA_DARK, 0, rz);
      // 南立面外缘淡金石拱券线条
      const [fx, fz] = toArch(um, pierD * 0.5 - 0.15);
      pushRotBox(overhang, geos, fx, gyArch + ym, fz, sLen, 0.52, 0.48, yaw, STONE_TRIM, 0, rz);
    }

    // 拱心正南金字红陶门匾「谷 埠 街」（1:1 复刻照片！）
    const [plX, plZ] = toArch(0, pierD * 0.5 + 0.18);
    pushSignQuad(signBuf, plX, gyArch + 12.15, plZ, nxS, nzS, 11.4, 3.2, HUB_SIGN_UV.gubuArchPlaque);
    // 拱腹夜幕暖金洗墙光条
    const [emX, emZ] = toArch(0, pierD * 0.5 - 0.4);
    pushRotBox(emissive, geos, emX, gyArch + clearH + 2.45, emZ, 11.2, 0.16, 0.22, yaw, LED_GOLD);

    // 3) 门楼屋顶正中金色大字牌「谷埠街国际商城」（1:1 复刻照片拱门正上方！）
    const [rfX, rfZ] = toArch(0, pierD * 0.18);
    const signBaseY = archTopY + 0.7;
    pushRotBox(overhang, geos, rfX, signBaseY + 2.9, rfZ, 26.8, 5.4, 0.95, yaw, 0x2c241e);
    const [rfFrontX, rfFrontZ] = toArch(0, pierD * 0.18 + 0.54);
    pushSignQuad(signBuf, rfFrontX, signBaseY + 2.9, rfFrontZ, nxS, nzS, 26.2, 5.1, HUB_SIGN_UV.gubuRoofGold);
    // 背面也贴一幅，确保从谷埠街内部北向望回同样精美
    const [rfBackX, rfBackZ] = toArch(0, pierD * 0.18 - 0.54);
    pushSignQuad(signBuf, rfBackX, signBaseY + 2.9, rfBackZ, -nxS, -nzS, 26.2, 5.1, HUB_SIGN_UV.gubuRoofGold);

    // 4) 门楼后方屋顶阶梯绿植花园（1:1 复刻照片拱门后方浓密苍翠的屋顶花园！）
    const [gdX, gdZ] = toArch(0, -10.5);
    pushRotBox(overhang, geos, gdX, archTopY + 0.1, gdZ, 24.0, 0.9, 11.0, yaw, STONE_TRIM);
    pushRotBox(foliage, geos, gdX, archTopY + 0.95, gdZ, 22.0, 1.25, 9.4, yaw, GARDEN_HEDGE);
    // 门楼与内街屋顶的乔木、花坛由 GubuResidences 根据这几块楼板同步铺设。

    // 5) 北口谷埠街牌匾门头（位于飞鹅二路口 X ≈ -798, Z ≈ 904，严退 6m 车行道外！）
    const gyNG = sampleGroundY(mapCtx, -798, 902, -1.6);
    pushBox(overhang, geos, -812.0, -784.0, gyNG + 8.6, gyNG + 12.6, 898.5, 900.2, TERRA_BRICK);
    pushSignQuad(signBuf, -798.0, gyNG + 10.6, 898.42, 0, -1, 25.0, 3.6, HUB_SIGN_UV.gubuNorthGate);
  }

  // -------------------------------------------------------------------------
  // D. 5 栋标志性 64m 亮白斜冠高层 + 双环形 64m 内庭塔 + 北东西沿街 32–48m 塔
  // -------------------------------------------------------------------------
  for (const spec of GUBU_SLANT_TOWERS) {
    addGubuSlantCrownedTower(mapCtx, geos, buckets, spec);
  }

  // 双环形 64m 弧形塔楼（b#8178 西环 & b#8179 东环）
  for (const [ring, cx, cz] of [
    [GUBU_RING_TOWER_W, -922, 1003],
    [GUBU_RING_TOWER_E, -779, 1053],
  ]) {
    const gy = sampleGroundY(mapCtx, cx, cz, 0.0);
    const yStart = gy + 13.0;
    const yTop = gy + 64.0;
    const gTower = makeExtrudedPolygonGeo(ring, yStart - 0.5, yTop);
    tempGeos.push(gTower);
    solid.push({ geo: gTower, color: 0xeef1f5 });

    // 环楼逐段挂窗。原有色带与墙面完全共面，远摄时会出现跳动的黑条。
    // 顶部淡黄收冠女儿墙
    const gCap = makeExtrudedPolygonGeo(ring, yTop - 0.2, yTop + 1.8);
    tempGeos.push(gCap);
    solid.push({ geo: gCap, color: 0xebd99c });
  }

  for (const spec of GUBU_PERIM_BLOCKS) {
    addGubuPerimeterTower(mapCtx, geos, buckets, spec);
  }

  // -------------------------------------------------------------------------
  // E. 谷埠街地形贴合可步行商业前场铺装 + 防撞桩 + 绿化乔木（严守全路网车行道净空！）
  // -------------------------------------------------------------------------
  // 北沿飞鹅二路东段可步行商业人行前场（Z ∈ [884..908]，位于飞鹅二路南侧路缘与 b#8135 北墙之间）
  const gubuNorthApronE = buildTerrainConformingQuad(
    mapCtx,
    [-785.0, 886.0], [-654.0, 899.5], [-654.0, 906.5], [-785.0, 893.0],
    20, 4, 0.22, 1.5,
    (i, j) => (i % 4 === 0 ? 0x8e939b : (i + j) % 2 === 0 ? 0xd9d2c5 : 0xcfc8bb)
  );
  tempGeos.push(gubuNorthApronE);
  walkable.push({ geo: gubuNorthApronE });

  // 南沿飞鹅路拱门东/西两侧可步行商业前场（严避谷埠街 X ∈ [-918..-896] 车行道！）
  const gubuSouthApronW = buildTerrainConformingQuad(
    mapCtx,
    [-1024.0, 1077.5], [-920.0, 1108.5], [-922.0, 1116.5], [-1027.0, 1086.0],
    16, 4, 0.22, 1.5,
    (i, j) => (i % 3 === 0 ? 0x90959c : (i + j) % 2 === 0 ? 0xdad1c2 : 0xcfc6b8)
  );
  tempGeos.push(gubuSouthApronW);
  walkable.push({ geo: gubuSouthApronW });

  const gubuSouthApronE = buildTerrainConformingQuad(
    mapCtx,
    [-894.0, 1122.0], [-740.0, 1173.0], [-743.0, 1181.5], [-897.0, 1130.5],
    20, 4, 0.22, 1.5,
    (i, j) => (i % 3 === 0 ? 0x90959c : (i + j) % 2 === 0 ? 0xdad1c2 : 0xcfc6b8)
  );
  tempGeos.push(gubuSouthApronE);
  walkable.push({ geo: gubuSouthApronE });

  // 南广场与北广场不锈钢防撞桩列（thinBarriers: obstacle=true, isThinBarrier=true）
  for (let k = 0; k < 10; k++) {
    const t = (k + 0.5) / 10;
    const bx = -892.0 + t * (-748.0 - -892.0);
    const bz = 1128.5 + t * (1178.5 - 1128.5);
    const by = sampleGroundY(mapCtx, bx, bz, -0.3) + 0.22;
    pushCyl(thin, geos, bx, by, by + 0.72, bz, 0.14, BOLLARD_COL);
  }
  for (let k = 0; k < 6; k++) {
    const t = (k + 0.5) / 6;
    const bx = -1018.0 + t * (-926.0 - -1018.0);
    const bz = 1084.5 + t * (1113.5 - 1084.5);
    const by = sampleGroundY(mapCtx, bx, bz, -0.2) + 0.22;
    pushCyl(thin, geos, bx, by, by + 0.72, bz, 0.14, BOLLARD_COL);
  }

  // 谷埠街前场樟树。根部埋入商场新铺地，确保拼接处连续。
  const gubuTreeCoords = [
    [-1014, 1086, 1.02], [-988, 1094, 0.98], [-960, 1102, 1.04],
    [-874, 1134, 1.02], [-842, 1145, 0.98], [-808, 1156, 1.04], [-774, 1168, 1.00],
  ];
  for (let i = 0; i < gubuTreeCoords.length; i++) {
    const [tx, tz, sc] = gubuTreeCoords[i];
    const ty = sampleGroundY(mapCtx, tx, tz, -0.3) + 0.12;
    treeSpots.push({ x: tx, y: ty, z: tz, scale: sc, rot: (i * 1.618) % (Math.PI * 2) });
  }
}

// ---------------------------------------------------------------------------
// 6. 地标二：新时代商业港（mall_001 主馆 b#8219，243×273m）1:1 VR 精雕构建
//    - 深青绿玻璃幕墙 + 真实 3D 白色有机树枝分叉/中央菱形交错网格肋（0 纸片！）
//    - 屋顶 3 座平行深炭黑弧形采光天窗 + 中央橙白横条阁楼 + 蓝黄「商业港家居建材城」大标
// ---------------------------------------------------------------------------

/**
 * 沿指定立面线段 (pA -> pB) 构建新时代商业港 1:1 标志性立面：
 * - 深青绿玻璃幕墙 + 水平铝楼板腰线
 * - 真实 3D 实心白色有机树枝分叉/菱形交错网格肋（`pushStrut3D`，绝无纸片！）
 * - 1F 暖铜橙挑檐雨棚（高空 overhang `obstacle=false`）
 */
function addXinshidaiTreeLatticeFacade(
  mapCtx, geos, buckets, signBuf,
  pA, pB, outSign, wallTopY, opts = {}
) {
  const solid = buckets.xinSolid;
  const glass = buckets.glass;
  const overhang = buckets.overhangs;
  const emissive = buckets.emissive;

  const dx = pB[0] - pA[0];
  const dz = pB[1] - pA[1];
  const len = Math.hypot(dx, dz);
  if (len < 12.0) return;

  const tx = dx / len;
  const tz = dz / len;
  const nx = tz * outSign;
  const nz = -tx * outSign;
  const yaw = Math.atan2(-dz, dx);

  const RIB_WHITE     = 0xf4f6f9;
  const RIB_SHADOW    = 0xdde3ea;
  const TEAL_GLASS    = 0x1e4744; // 实景标志性深翡翠青绿玻璃幕墙！
  const MULLION_DARK  = 0x1c2c2e;
  const CANOPY_COPPER = 0xb86d42; // 1F 暖铜橙连续挑檐雨棚！
  const CANOPY_TRIM   = 0x262d36;
  const WARM_GLOW     = 0xffe098;

  // 1) 连续深青绿幕墙玻璃与 3 道水平楼层深色压条
  const segs = Math.max(2, Math.round(len / 28.0));
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs;
    const t1 = (s + 1) / segs;
    const tm = (t0 + t1) * 0.5;
    const mx = pA[0] + dx * tm;
    const mz = pA[1] + dz * tm;
    const segLen = len / segs;
    const gy = sampleGroundY(mapCtx, mx, mz, 0.2);
    const yBot = gy + 0.1;
    const h = Math.max(12.0, wallTopY - yBot);

    // 幕墙玻璃体块（紧贴主馆实体外表面 +0.25m）
    pushRotBox(glass, geos, mx + nx * 0.28, yBot + h * 0.5, mz + nz * 0.28, segLen + 0.2, h - 0.6, 0.45, yaw, TEAL_GLASS);
    // 顶部白色宽檐压条 + 水平深青铝楼层分格线
    pushRotBox(solid, geos, mx + nx * 0.62, wallTopY - 0.45, mz + nz * 0.62, segLen + 0.3, 0.92, 0.95, yaw, RIB_WHITE);
    for (const frac of [0.28, 0.54, 0.78]) {
      pushRotBox(solid, geos, mx + nx * 0.42, yBot + h * frac, mz + nz * 0.42, segLen + 0.15, 0.34, 0.36, yaw, MULLION_DARK);
    }
    // 1F 暖铜橙悬挑雨棚（y = gy + 4.75m 高空 overhang obstacle=false！）
    pushRotBox(overhang, geos, mx + nx * 1.45, gy + 4.75, mz + nz * 1.45, segLen + 0.2, 0.46, 2.55, yaw, CANOPY_COPPER);
    pushRotBox(overhang, geos, mx + nx * 2.65, gy + 4.75, mz + nz * 2.65, segLen + 0.2, 0.52, 0.22, yaw, CANOPY_TRIM);
    pushRotBox(emissive, geos, mx + nx * 1.25, gy + 4.48, mz + nz * 1.25, segLen - 2.0, 0.08, 0.22, yaw, WARM_GLOW);
  }

  // 2) 真实 3D 白色有机树枝分叉 + 中央菱形交错网格肋（1:1 复刻 vr_zone_c_xinshidai_port.png！）
  const bayW = 9.2;
  const bayCount = Math.max(2, Math.floor(len / bayW));
  const actualBayW = len / bayCount;
  const ribOut = 0.72; // 立体外凸 0.72m，阳光下投影极为惊艳！

  const pt = (sPos, yAbs, extraOut = 0) => [
    pA[0] + tx * sPos + nx * (ribOut + extraOut),
    yAbs,
    pA[1] + tz * sPos + nz * (ribOut + extraOut),
  ];

  for (let i = 0; i < bayCount; i++) {
    const uCenter = (i + 0.5) / bayCount;
    const s0 = i * actualBayW;
    const s1 = (i + 1) * actualBayW;
    const sm = (s0 + s1) * 0.5;
    const mx = pA[0] + tx * sm;
    const mz = pA[1] + tz * sm;
    const gy = sampleGroundY(mapCtx, mx, mz, 0.2);
    const y0 = gy + 0.05;
    const h = Math.max(12.0, wallTopY - y0);
    const yLowFork = y0 + h * 0.28;
    const yMidSplit = y0 + h * 0.56;
    const yTop = wallTopY - 0.2;

    const isCenterDiamond = opts.hasCenterDiamond && Math.abs(uCenter - 0.5) < 0.16;

    if (isCenterDiamond) {
      // 中央主入口区：致密交叉白色菱形编织大网（1:1 还原照片正中密集白色交错网格！）
      const subN = 2;
      const subW = actualBayW / subN;
      for (let k = 0; k < subN; k++) {
        const a0 = s0 + k * subW;
        const a1 = a0 + subW;
        const am = (a0 + a1) * 0.5;
        // 两层大 X 菱形交错斜肋
        pushStrut3D(solid, geos, pt(a0, y0), pt(a1, yMidSplit), 0.62, 0.66, RIB_WHITE);
        pushStrut3D(solid, geos, pt(a1, y0), pt(a0, yMidSplit), 0.62, 0.66, RIB_WHITE);
        pushStrut3D(solid, geos, pt(a0, yMidSplit), pt(a1, yTop), 0.58, 0.62, RIB_WHITE);
        pushStrut3D(solid, geos, pt(a1, yMidSplit), pt(a0, yTop), 0.58, 0.62, RIB_WHITE);
        // 交错菱形中腰加强短肋
        pushStrut3D(solid, geos, pt(am, yLowFork), pt(a1, yMidSplit), 0.44, 0.52, RIB_SHADOW);
        pushStrut3D(solid, geos, pt(am, yLowFork), pt(a0, yMidSplit), 0.44, 0.52, RIB_SHADOW);
      }
    } else {
      // 东西翼标志性「Y 形白色有机树枝分叉肋」（粗壮底干 -> 优雅分叉双斜枝 -> 挺拔直冲顶冠！）
      const stemShift = (i % 2 === 0 ? -0.06 : 0.06) * actualBayW;
      const sStem = sm + stemShift;
      const sLeft = s0 + actualBayW * 0.18;
      const sRight = s1 - actualBayW * 0.18;

      // 粗壮树干底座（y0 -> yLowFork）
      pushStrut3D(solid, geos, pt(sStem, y0), pt(sStem, yLowFork), 0.72, 0.68, RIB_WHITE);
      // 左右分叉斜枝（yLowFork -> yMidSplit）
      pushStrut3D(solid, geos, pt(sStem, yLowFork), pt(sLeft, yMidSplit), 0.60, 0.64, RIB_WHITE);
      pushStrut3D(solid, geos, pt(sStem, yLowFork), pt(sRight, yMidSplit), 0.60, 0.64, RIB_WHITE);
      // 上部双竖向挺拔枝干直抵顶部檐口（yMidSplit -> yTop）
      pushStrut3D(solid, geos, pt(sLeft, yMidSplit), pt(sLeft, yTop), 0.58, 0.64, RIB_WHITE);
      pushStrut3D(solid, geos, pt(sRight, yMidSplit), pt(sRight, yTop), 0.58, 0.64, RIB_WHITE);
      // 跨间细斜枝联结（模拟自然森林树冠交织感）
      if (i % 2 === 0) {
        pushStrut3D(solid, geos, pt(sRight, yMidSplit), pt(s1 + actualBayW * 0.18, yTop), 0.42, 0.50, RIB_SHADOW);
      }
    }
  }

  // 3) 若为主北立面，在中央 1F 入口雨棚下方配置红蓝主入口招牌
  if (opts.hasMainEntry) {
    const mx = (pA[0] + pB[0]) * 0.5;
    const mz = (pA[1] + pB[1]) * 0.5;
    const gy = sampleGroundY(mapCtx, mx, mz, -0.4);
    pushSignQuad(signBuf, mx + nx * 2.78, gy + 4.75, mz + nz * 2.78, nx, nz, 22.0, 2.8, HUB_SIGN_UV.xinshidaiEntry);
  }
}

function buildXinshidaiPort(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos) {
  const solid = buckets.xinSolid;
  const glass = buckets.glass;
  const walkable = buckets.walkable;
  const thin = buckets.thinBarriers;
  const overhang = buckets.overhangs;
  const emissive = buckets.emissive;

  const CORE_GREY     = 0x767f88;
  const ROOF_MEMBRANE = 0x9ea5ac;
  const ROOF_WING_LT  = 0xcad0d6;
  const VAULT_CHAR    = 0x222830; // 实景屋顶 3 座深炭黑弧形采光大拱顶！
  const VAULT_RIB     = 0xdce2e8;
  const VAULT_GLASS   = 0x2e5b72;
  const ATTIC_ORANGE  = 0xd97438; // 实景中央标志性橙白横条纹中庭阁楼！
  const ATTIC_WHITE   = 0xf2f4f7;
  const TRUSS_WHITE   = 0xeaf0f5;
  const HVAC_LIGHT    = 0xd0d6dc;
  const BOLLARD_COL   = 0x9aa4b0;
  const LED_CYAN      = 0x8cd6ff;

  // 以主馆平均地面高程为基准定顶标高（yRoofAbs ≈ 19.8m 相对北侧前场，实测 18–20m 4F 高度！）
  const baseCenterY = sampleGroundY(mapCtx, -1342, 1140, 0.8);
  const yRoof = baseCenterY + 18.6; // 相对北缘(-1.3m) 约 20.7m，相对南缘(+1.5m) 约 17.9m，完美 1:1！

  // -------------------------------------------------------------------------
  // A. 严格按 b#8219 实测 39 点轮廓生成实心商业主体 + 屋顶女儿墙（深入地下 -4.2m 绝不浮空！）
  // -------------------------------------------------------------------------
  const hallGeo = makeExtrudedPolygonGeo(XINSHIDAI_RING, -4.5, yRoof);
  tempGeos.push(hallGeo);
  solid.push({ geo: hallGeo, color: CORE_GREY });

  const roofGeo = makeExtrudedPolygonGeo(XINSHIDAI_RING, yRoof - 0.12, yRoof + 0.28);
  tempGeos.push(roofGeo);
  solid.push({ geo: roofGeo, color: ROOF_MEMBRANE });

  // -------------------------------------------------------------------------
  // B. 1:1 标志性「深青绿玻璃 + 3D 白色有机树枝/菱形网格」立面（北主立面 + 西翼 + 东翼全覆盖！）
  // -------------------------------------------------------------------------
  // B1) 北主立面主跨（直面飞鹅路 & vr_zone_c_xinshidai_port.png 主视角！所有顺时针外边 (+tz, -tx) 均为外法线 outSign = +1！）
  //     - 北西翼段：(-1408.4, 1025.2) -> (-1351.2, 1041.3)（59.4m，向北偏东外法线）
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1408.4, 1025.2], [-1351.2, 1041.3], +1, yRoof,
    { hasCenterDiamond: false, hasMainEntry: false }
  );
  //     - 北中央大门主跨：(-1350.0, 1066.5) -> (-1270.5, 1084.5)（81.5m，正中菱形交错大网 + 1F 主入口！）
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1350.0, 1066.5], [-1270.5, 1084.5], +1, yRoof,
    { hasCenterDiamond: true, hasMainEntry: true }
  );
  //     - 北东翼段：(-1256.0, 1066.7) -> (-1221.0, 1076.4)（36.3m）
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1256.0, 1066.7], [-1221.0, 1076.4], +1, yRoof,
    { hasCenterDiamond: false, hasMainEntry: false }
  );

  // B2) 西翼主立面（沿红东路 & 飞鹅立交方向！(-1464.1, 1250.6) -> (-1426.5, 1140.3) -> (-1408.4, 1025.2)，全长 233m，外法线朝西 -X！）
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1464.1, 1250.6], [-1426.5, 1140.3], +1, yRoof,
    { hasCenterDiamond: false, hasMainEntry: false }
  );
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1426.5, 1140.3], [-1408.4, 1025.2], +1, yRoof,
    { hasCenterDiamond: true, hasMainEntry: false }
  );

  // B3) 东翼立面（(-1221.0, 1076.4) -> (-1240.1, 1137.5) & (-1241.3, 1208.7) -> (-1266.2, 1298.1)，外法线朝东 +X！）
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1221.0, 1076.4], [-1240.1, 1137.5], +1, yRoof,
    { hasCenterDiamond: false, hasMainEntry: false }
  );
  addXinshidaiTreeLatticeFacade(
    mapCtx, geos, buckets, signBuf,
    [-1241.3, 1208.7], [-1266.2, 1298.1], +1, yRoof,
    { hasCenterDiamond: false, hasMainEntry: false }
  );

  // -------------------------------------------------------------------------
  // C. 屋顶白色钢构桁架巨幅蓝黄大标「商业港家居建材城」（1:1 复刻照片！）
  //    双面：一面朝北面飞鹅路，一面朝西面红东路/飞鹅立交！
  // -------------------------------------------------------------------------
  {
    // 北主屋顶大标（中心 (-1315, 1082)，平行主北立面 ang ≈ +15.2°）
    const sx = -1315.0;
    const sz = 1084.5;
    const sAng = 15.2 * Math.PI / 180;
    const yaw = -sAng;
    const cosA = Math.cos(sAng), sinA = Math.sin(sAng);
    const nx = sinA, nz = -cosA; // 朝北 (-Z) 偏东
    const signW = 92.0;
    const signH = 7.8;
    const signCy = yRoof + 4.4;

    // 背后白色钢构支架桁架（真实 3D 支撑杆 + 背板框）
    pushRotBox(overhang, geos, sx, signCy, sz, signW + 2.0, signH + 0.6, 1.1, yaw, TRUSS_WHITE);
    for (let k = -5; k <= 5; k++) {
      const u = (k / 5) * (signW * 0.46);
      const px = sx + u * cosA - (-2.8) * sinA;
      const pz = sz + u * sinA + (-2.8) * cosA;
      const fx = sx + u * cosA;
      const fz = sz + u * sinA;
      pushStrut3D(overhang, geos, [px, yRoof, pz], [fx, signCy + signH * 0.4, fz], 0.36, 0.36, TRUSS_WHITE);
    }
    pushSignQuad(signBuf, sx + nx * 0.62, signCy, sz + nz * 0.62, nx, nz, signW, signH, HUB_SIGN_UV.xinshidaiRoof);
    pushRotBox(emissive, geos, sx + nx * 0.72, signCy - signH * 0.5 - 0.15, sz + nz * 0.72, signW, 0.16, 0.2, yaw, LED_CYAN);

    // 西翼屋顶加挂一幅「商业港家居建材城」，让飞鹅立交方向也能清晰辨识！
    // 严格保证背板法线 +Z 与招牌法线 (wNx, wNz) 完全共面：wYaw = Math.atan2(wNx, wNz)（杜绝旋转镜像穿出！）
    const wx = -1419.0, wz = 1085.0;
    const wNx = -0.988, wNz = -0.156;
    const wYaw = Math.atan2(wNx, wNz);
    pushRotBox(overhang, geos, wx, yRoof + 4.0, wz, 76.0, 6.8, 1.0, wYaw, TRUSS_WHITE);
    pushSignQuad(signBuf, wx + wNx * 0.58, yRoof + 4.0, wz + wNz * 0.58, wNx, wNz, 74.0, 6.4, HUB_SIGN_UV.xinshidaiRoof);
  }

  // -------------------------------------------------------------------------
  // D. 标志性屋面三座平行深炭黑弧形拱顶采光天窗 + 中央「橙白横条纹中庭阁楼」（1:1 复刻照片！）
  // -------------------------------------------------------------------------
  {
    const hallAng = 15.2 * Math.PI / 180;
    const yaw = -hallAng;
    const cosA = Math.cos(hallAng), sinA = Math.sin(hallAng);
    const toHall = (cx, cz, u, v) => [
      cx + u * cosA - v * sinA,
      cz + u * sinA + v * cosA,
    ];

    // 1) 3 座平行深炭黑弧形拱顶采光天窗（西拱 / 中拱 / 东拱，长 ~46m × 宽 ~24m × 拱高 4.2m！）
    const vaultSpecs = [
      { cx: -1382.0, cz: 1110.0, w: 22.0, len: 48.0 }, // 西拱
      { cx: -1332.0, cz: 1126.0, w: 24.0, len: 42.0 }, // 中拱
      { cx: -1276.0, cz: 1142.0, w: 22.0, len: 48.0 }, // 东拱
    ];
    for (const vt of vaultSpecs) {
      // 两侧浅灰天窗基座矮墙
      for (const sgn of [-1, 1]) {
        const [bx, bz] = toHall(vt.cx, vt.cz, sgn * (vt.w * 0.5), 0);
        pushRotBox(solid, geos, bx, yRoof + 0.9, bz, 1.1, 1.8, vt.len, yaw, ROOF_WING_LT);
      }
      // 7 段弧形深炭黑拱顶壳体（实心 3D 拱条，沿长度方向分节清晰！）
      const arcSegs = 6;
      const archRise = 3.6;
      for (let a = 0; a < arcSegs; a++) {
        const th0 = (a / arcSegs) * Math.PI;
        const th1 = ((a + 1) / arcSegs) * Math.PI;
        const u0 = -Math.cos(th0) * (vt.w * 0.5);
        const y0 = 1.6 + Math.sin(th0) * archRise;
        const u1 = -Math.cos(th1) * (vt.w * 0.5);
        const y1 = 1.6 + Math.sin(th1) * archRise;
        const um = (u0 + u1) * 0.5;
        const ym = (y0 + y1) * 0.5;
        const sW = Math.hypot(u1 - u0, y1 - y0) + 0.15;
        const rz = Math.atan2(y1 - y0, u1 - u0);
        const [ax, az] = toHall(vt.cx, vt.cz, um, 0);
        pushRotBox(solid, geos, ax, yRoof + ym, az, sW, 0.55, vt.len - 0.8, yaw, VAULT_CHAR, 0, rz);
      }
      // 7 道浅银白横向拱肋（复刻照片中深黑拱顶上均匀明亮的白色横向脊条！）
      for (let r = -3; r <= 3; r++) {
        const vOff = (r / 3.2) * (vt.len * 0.46);
        const [rx, rz] = toHall(vt.cx, vt.cz, 0, vOff);
        pushRotBox(solid, geos, rx, yRoof + 1.6 + archRise + 0.15, rz, vt.w * 0.72, 0.32, 0.45, yaw, VAULT_RIB);
      }
      // 前后端弧窗玻璃封口
      for (const sgn of [-1, 1]) {
        const [gx, gz] = toHall(vt.cx, vt.cz, 0, sgn * (vt.len * 0.5 - 0.4));
        pushRotBox(glass, geos, gx, yRoof + 2.4, gz, vt.w - 1.8, 3.2, 0.45, yaw, VAULT_GLASS);
      }
    }

    // 2) 中央标志性「橙白横条纹中庭阁楼」（紧接中央大拱顶后方，位于 b#8219 内部 (-1342, 1166)，1:1 还原照片视觉焦点！）
    {
      const acx = -1342.0;
      const acz = 1162.0;
      const aw = 34.0;
      const ad = 22.0;
      const ah = 8.4;
      pushRotBox(solid, geos, acx, yRoof + ah * 0.5, acz, aw - 0.6, ah, ad - 0.6, yaw, ATTIC_WHITE);
      // 5 道醒目暖橙色水平条带环绕整个中庭阁楼（照片中央最亮眼的橙白横纹盒子！）
      for (let k = 0; k < 5; k++) {
        const fy = yRoof + 1.2 + k * 1.55;
        pushRotBox(solid, geos, acx, fy, acz, aw + 0.25, 0.78, ad + 0.25, yaw, ATTIC_ORANGE);
      }
      // 中庭阁楼南北深窗与顶部围框
      const [fnX, fnZ] = toHall(acx, acz, 0, -ad * 0.5 - 0.05);
      pushRotBox(glass, geos, fnX, yRoof + ah * 0.5, fnZ, aw * 0.64, ah - 2.4, 0.35, yaw, VAULT_GLASS);
      pushRotBox(solid, geos, acx, yRoof + ah + 0.35, acz, aw + 0.5, 0.7, ad + 0.5, yaw, ATTIC_WHITE);
    }

    // 3) 屋顶暖橙装饰带翼台 + 空调冷却机组阵列（让航拍肌理层次饱满！）
    for (const [wx, wz, ww, wd] of [
      [-1404.0, 1185.0, 32.0, 48.0],
      [-1280.0, 1210.0, 32.0, 48.0],
    ]) {
      pushRotBox(solid, geos, wx, yRoof + 1.0, wz, ww, 2.0, wd, yaw, ROOF_WING_LT);
      pushRotBox(solid, geos, wx, yRoof + 1.8, wz, ww + 0.3, 0.55, wd + 0.3, yaw, ATTIC_ORANGE);
    }
    const hvacPts = [
      [-1360, 1138], [-1360, 1146], [-1360, 1154],
      [-1304, 1144], [-1304, 1152], [-1304, 1160],
    ];
    for (const [hx, hz] of hvacPts) {
      pushBox(solid, geos, hx - 2.4, hx + 2.4, yRoof + 0.15, yRoof + 2.4, hz - 2.4, hz + 2.4, HVAC_LIGHT);
      pushCyl(solid, geos, hx, yRoof + 2.35, yRoof + 2.75, hz, 1.4, VAULT_CHAR);
    }
  }

  // -------------------------------------------------------------------------
  // E. 地形贴合可步行北侧前场广场与停车位划线 + 防撞桩 + 绿化树（严避飞鹅路 r#608/641 与 b#8217！）
  //    紧贴主馆北凹弧前坪（X ∈ [-1398..-1254], Z ∈ [1042..1088]，避让 b#8217 [-1326..-1296, 1046..1078]）
  // -------------------------------------------------------------------------
  // 西北翼前坪广场（避让 b#8217 西侧）
  const xinPlazaW = buildTerrainConformingQuad(
    mapCtx,
    [-1404.0, 1020.0], [-1330.0, 1040.0], [-1330.0, 1076.0], [-1404.0, 1042.0],
    12, 8, 0.22, 1.6,
    (i, j) => (j === 2 && i % 2 === 0 ? 0xf0f2f5 : (i + j) % 2 === 0 ? 0xcfcfcb : 0xc6c7c4)
  );
  tempGeos.push(xinPlazaW);
  walkable.push({ geo: xinPlazaW });

  // 东北翼前坪广场（避让 b#8217 东侧）
  const xinPlazaE = buildTerrainConformingQuad(
    mapCtx,
    [-1292.0, 1054.0], [-1226.0, 1070.0], [-1226.0, 1078.0], [-1292.0, 1089.0],
    12, 6, 0.22, 1.6,
    (i, j) => (j === 1 && i % 2 === 0 ? 0xf0f2f5 : (i + j) % 2 === 0 ? 0xcfcfcb : 0xc6c7c4)
  );
  tempGeos.push(xinPlazaE);
  walkable.push({ geo: xinPlazaE });

  // 主入口防撞护桩列（thinBarriers: obstacle=true, isThinBarrier=true）
  for (let k = 0; k < 8; k++) {
    const t = (k + 0.5) / 8;
    const bx = -1344.0 + t * (-1276.0 - -1344.0);
    const bz = 1064.0 + t * (1081.0 - 1064.0);
    const by = sampleGroundY(mapCtx, bx, bz, -0.5) + 0.22;
    pushCyl(thin, geos, bx, by, by + 0.72, bz, 0.14, BOLLARD_COL);
  }

  // 新时代北/西前场点景乔木（避开建筑、b#8217、红东路与飞鹅路！）
  const xinTrees = [
    [-1392, 1024, 1.02], [-1366, 1032, 0.98], [-1248, 1064, 1.00],
  ];
  for (let i = 0; i < xinTrees.length; i++) {
    const [tx, tz, sc] = xinTrees[i];
    const ty = sampleGroundY(mapCtx, tx, tz, -0.8) + 0.12;
    treeSpots.push({ x: tx, y: ty, z: tz, scale: sc, rot: (i * 2.13) % (Math.PI * 2) });
  }
}

// ---------------------------------------------------------------------------
// 7. 实例化乔木（2 Draw Calls）与主入口导出：createGubuXinshidaiHub(mapCtx, materialLib)
// ---------------------------------------------------------------------------

function buildInstancedTrees(treeSpots, _geos, _mats, materialLib = null) {
  const count = treeSpots.length;
  const bundle = getRealisticTreeBundle(materialLib);
  const trunks = new THREE.InstancedMesh(bundle.geometries.treeTrunkGeo, bundle.materials.treeTrunkMat, count);
  trunks.name = 'GubuXinshidai_TreeTrunks';
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.userData.obstacle = true;
  trunks.userData.walkable = false;
  trunks.userData.skipAnimeOutline = true;

  const canopies = new THREE.InstancedMesh(bundle.geometries.treeCamphorCrownGeo, bundle.materials.treeCamphorCrownMat, count);
  canopies.name = 'GubuXinshidai_TreeCanopies';
  canopies.castShadow = true;
  canopies.receiveShadow = true;
  canopies.userData.obstacle = false; // collision-allow-passthrough: elevated botanical leaf-card tree canopy
  canopies.userData.walkable = false;
  canopies.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const t = treeSpots[i];
    const s = t.scale * 1.05;
    dummy.position.set(t.x, t.y - 0.18, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

export function createGubuXinshidaiHub(mapCtx, materialLib = null) {
  const root = new THREE.Group();
  root.name = 'GubuXinshidaiHub';

  const geos = getSharedGeos();
  const mats = getHubMaterials();

  const buckets = {
    gubuSolid: [],
    xinSolid: [],
    glass: [],
    walkable: [],
    thinBarriers: [],
    overhangs: [],
    foliage: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const treeSpots = [];
  const tempGeos = [];

  buildGubujieMall(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos);
  buildXinshidaiPort(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos);

  const addMerged = (entries, mat, name, opts = {}) => {
    if (!entries.length) return null;
    const geo = mergeWithVertexColors(entries);
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) {
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noOutline = true;
    }
    root.add(mesh);
    return mesh;
  };

  // 8 个静态合批网格
  addMerged(buckets.gubuSolid,    mats.gubuSolidMat, 'GubuXinshidai_GubuSolid',      { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.xinSolid,     mats.xinSolidMat,  'GubuXinshidai_XinshidaiSolid', { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.glass,        mats.glassMat,     'GubuXinshidai_CurtainGlass',   { castShadow: false, obstacle: true,  walkable: false });
  addMerged(buckets.walkable,     mats.walkableMat,  'GubuXinshidai_WalkablePlazas', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.thinBarriers, mats.gubuSolidMat, 'GubuXinshidai_ThinBarriers',   { castShadow: false, obstacle: true,  isThinBarrier: true, walkable: false });
  addMerged(buckets.overhangs,    mats.gubuSolidMat, 'GubuXinshidai_Overhangs',      { castShadow: false, obstacle: false, walkable: false });
  addMerged(buckets.foliage,      mats.foliageMat,   'GubuXinshidai_Foliage',        { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive,     mats.emissiveMat,  'GubuXinshidai_Emissive',       { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  // 9) 高清 2048×1024 双地标统一招牌图集网格
  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'GubuXinshidai_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    root.add(signMesh);
  }

  // 10–11) 实例化乔木（总计 11 可见 Mesh <= 14！）
  if (treeSpots.length > 0) {
    const { trunks, canopies } = buildInstancedTrees(treeSpots, geos, mats, materialLib);
    root.add(trunks);
    root.add(canopies);
  }

  // 释放临时非共享几何原型
  for (const g of tempGeos) {
    if (g && typeof g.dispose === 'function') g.dispose();
  }

  // 昼夜柔和自发光联动（0 实时动态光源）
  const syncTod = (tod) => {
    let nf = 0;
    if (typeof tod === 'number' && Number.isFinite(tod)) {
      nf = clamp01(tod);
    } else if (tod === 'night') {
      nf = 1.0;
    } else if (tod === 'sunset' || tod === 'dusk') {
      nf = 0.48;
    }
    mats.emissiveMat.emissiveIntensity = 0.20 + nf * 1.45;
    mats.signMat.emissiveIntensity = 0.16 + nf * 0.88;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  // 白膜 / 三渲二双模式自动同步
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const syncMode = (mode) => {
      if (signMesh) signMesh.visible = mode !== 'clay';
    };
    materialLib.onModeChange(syncMode);
    syncMode(materialLib.mode);
  }

  root.userData.meta = {
    name: '谷埠街国际商城 & 新时代商业港',
    englishName: 'Gubujie Mall & Xinshidai Commercial Port',
    gubujieArch: { x: -908.2, z: 1109.2 },
    gubujieNorthFront: { x: -720.0, z: 896.0 },
    xinshidaiNorthFront: { x: -1315.0, z: 1074.0 },
  };
  root.userData.stats = measureAsset(root);

  return root;
}
