import { addBench } from '../RestSpots.js';
import * as THREE from 'three';
import { shadePatches } from '../urban/StreetGarden.js';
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
 * 柳州博物馆（Liuzhou Museum）1:1 VR 实景精雕地标（src/map/landmarks/LiuzhouMuseum.js）
 *
 * 严格对标大美柳州 VR 全景 (`柳州全景-柳州博物馆`) 与 `geometry.json` 实测三栋轮廓 (`b#7262`, `b#7263`, `b#7511`)：
 * - 主入口正立面朝东 (`+X`, X ≈ -386) 面对 `plaza_010` 博物馆东广场与解放北路/柳侯公园；
 * - 西立面 (`-X`, X ≈ -433) 朝向人民广场与广场东通道，`b#7511` 为底层深色钢玻画廊连廊；
 * - 主馆 (`b#7262`, 47.0m × 76.2m, 高 ~22.6m)：
 *   1. 四角厚重收分梯形毛面米灰石材堡垒角墩，东北角墩东面竖排深古铜「柳州博物馆 / LIUZHOU MUSEUM」与垂瀑常春藤；
 *   2. 东西双立面 15 根纤细通高米白石柱形成 14 跨深退深青古铜玻璃幕墙，檐下平滑石带嵌 14 个方形凹窗；
 *   3. 标志性四面外挑倒梯形斜石大檐口 + 连续深古铜色镂空钢构格栅挑檐环；
 *   4. 深炭灰屋顶对称南北双大型白框双坡磨砂采光天窗 + 中央深色设备天井 + 北侧内退砖红坡屋顶机房带；
 *   5. 东向中心主入口外挑门廊（双收分梯形石墩、可步行宽大花岗岩台阶、平顶雨棚与 3 根旗杆红旗、檐下 4 盏红灯笼、双圆锥常绿灌木、北侧户外大 LED 屏、南侧底层展板与红灯笼及东南角紫红三角梅垂藤）；
 * - 北附馆 (`b#7263`, 37.8m × 50.6m, 高 ~12.4m)：跌落式 2–3 层浅石副楼，东西内退浅青绿弧光玻璃幕墙 + 砖红屋顶平台与白色圆顶采光罩；
 * - 地形耦合可步行花岗岩东广场（浅灰大方格 + 深灰镶边与主入口深灰中轴地毯）与西前坪 + InstancedMesh 樟榕浓荫。
 * - 硬红线：0 实时动态光源，~9 可见 Mesh，全实心封闭几何，显式 `obstacle` / `isThinBarrier` / `walkable` 碰撞标记。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// 实测三栋建筑精准范围（与 b#7262 / b#7263 / b#7511 1:1 对齐）
const MAIN_X0 = -433.0;
const MAIN_X1 = -386.0;
const MAIN_Z0 = -645.2;
const MAIN_Z1 = -569.0;
const MAIN_CX = (MAIN_X0 + MAIN_X1) * 0.5; // -409.5
const MAIN_CZ = (MAIN_Z0 + MAIN_Z1) * 0.5; // -607.1

const NORTH_X0 = -423.2;
const NORTH_X1 = -385.4;
const NORTH_Z0 = -695.8;
const NORTH_Z1 = -645.2;

const WEST_X0 = -442.0;
const WEST_X1 = -433.0;
const WEST_Z0 = -647.6;
const WEST_Z1 = -569.0;

// ---------------------------------------------------------------------------
// 1. 地形采样与基础实心封闭几何构造器
// ---------------------------------------------------------------------------

function sampleGroundY(mapCtx, x, z, fallback = -1.6) {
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

/** 东广场安全东缘 X（随 Z 贴合解放北路西侧路缘，确保零侵占车行道） */
function eastPlazaMaxX(z) {
  // 解放北路 r#1850 西缘：z=-555 时 x≈-356，z=-627 时 x≈-350，z=-696 时 x≈-331
  if (z >= -585) return -359.5;
  if (z >= -628) {
    const t = (-585 - z) / 43;
    return -359.5 + t * 5.0; // -359.5 -> -354.5
  }
  const t = Math.max(0, Math.min(1, (-628 - z) / 70));
  return -354.5 + t * 15.5; // -354.5 -> -339.0
}

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'liuzhouMuseumGeos', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    const unitCone8 = new THREE.ConeGeometry(0.5, 1, 8);
    const unitSphere = new THREE.SphereGeometry(0.5, 10, 7);

    // 公园乔木共享树干（微收分 8 边圆柱）与广展树冠
    const treeTrunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 4.2, 7);
    treeTrunkGeo.translate(0, 2.1, 0);

    const crownParts = [
      { geo: new THREE.DodecahedronGeometry(3.3, 1), pos: [0, 0.2, 0], scale: [1.18, 0.72, 1.15], color: 0x3b7d3e },
      { geo: new THREE.DodecahedronGeometry(2.5, 1), pos: [1.6, -0.2, 1.1], scale: [1.05, 0.68, 1.0], color: 0x4b9349 },
      { geo: new THREE.DodecahedronGeometry(2.4, 1), pos: [-1.7, -0.1, -1.0], scale: [1.05, 0.66, 1.05], color: 0x316c35 },
      { geo: new THREE.DodecahedronGeometry(2.2, 1), pos: [0.3, 1.1, -0.4], scale: [1.08, 0.64, 1.02], color: 0x5aa452 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return {
      unitBox,
      unitCyl8,
      unitCone8,
      unitSphere,
      treeTrunkGeo,
      treeCrownGeo,
    };
  });
}

/**
 * 构建 100% 实心封闭、外法线严格朝外（CCW）的 8 顶点梯形棱台（用于四角收分角墩、倒梯形大檐口与入口门墩）。
 */
function makeBatteredFrustumGeo(bx0, bx1, bz0, bz1, tx0, tx1, tz0, tz1, y0, y1) {
  const b00 = [bx0, y0, bz0];
  const b10 = [bx1, y0, bz0];
  const b11 = [bx1, y0, bz1];
  const b01 = [bx0, y0, bz1];
  const t00 = [tx0, y1, tz0];
  const t10 = [tx1, y1, tz0];
  const t11 = [tx1, y1, tz1];
  const t01 = [tx0, y1, tz1];

  const pos = [];
  const pushQuad = (a, b, c, d) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  };

  pushQuad(t00, t01, t11, t10); // +Y top
  pushQuad(b00, b10, b11, b01); // -Y bottom
  pushQuad(b01, b11, t11, t01); // +Z south
  pushQuad(b10, b00, t00, t10); // -Z north
  pushQuad(b11, b10, t10, t11); // +X east
  pushQuad(b00, b01, t01, t00); // -X west

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建实心封闭双坡屋顶/天窗三角棱柱（屋脊沿 X 轴方向延伸，南北双坡）。
 */
function makeGablePrismXGeo(x0, x1, z0, z1, y0, yRidge) {
  const zm = (z0 + z1) * 0.5;
  const n0 = [x0, y0, z0], n1 = [x1, y0, z0];
  const s0 = [x0, y0, z1], s1 = [x1, y0, z1];
  const r0 = [x0, yRidge, zm], r1 = [x1, yRidge, zm];
  const pos = [];
  const pushTri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const pushQuad = (a, b, c, d) => { pushTri(a, b, c); pushTri(a, c, d); };

  pushQuad(n1, n0, r0, r1); // north slope (-Z/+Y)
  pushQuad(s0, s1, r1, r0); // south slope (+Z/+Y)
  pushTri(n0, s0, r0);      // west gable (-X)
  pushTri(s1, n1, r1);      // east gable (+X)
  pushQuad(n0, n1, s1, s0); // bottom (-Y)

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function pushBox(bucket, geos, x0, x1, y0, y1, z0, z1, color) {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const sz = z1 - z0;
  if (sx <= 0.005 || sy <= 0.005 || sz <= 0.005) return;
  bucket.push({
    geo: geos.unitBox,
    pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5],
    scale: [sx, sy, sz],
    color,
  });
}

function pushCyl(bucket, geos, x, y0, y1, z, rx, rz, color) {
  const h = y1 - y0;
  if (h <= 0.005) return;
  bucket.push({
    geo: geos.unitCyl8,
    pos: [x, (y0 + y1) * 0.5, z],
    scale: [rx * 2, h, rz * 2],
    color,
  });
}

function pushCone(bucket, geos, x, y0, y1, z, r, color) {
  const h = y1 - y0;
  if (h <= 0.005) return;
  bucket.push({
    geo: geos.unitCone8,
    pos: [x, (y0 + y1) * 0.5, z],
    scale: [r * 2, h, r * 2],
    color,
  });
}

function pushSphere(bucket, geos, x, y, z, rx, ry, rz, color) {
  bucket.push({
    geo: geos.unitSphere,
    pos: [x, y, z],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

// ---------------------------------------------------------------------------
// 2. 高清 1024×1024 实景招牌 / 户外 LED / 展板图集（0 Emoji）
// ---------------------------------------------------------------------------

const SIGN_UV = Object.freeze({
  nePylonVert: { u0: 0 / 1024, u1: 256 / 1024, v0: 1 - 640 / 1024, v1: 1 - 0 / 1024 },
  porticoHeader: { u0: 256 / 1024, u1: 1024 / 1024, v0: 1 - 192 / 1024, v1: 1 - 0 / 1024 },
  outdoorLed: { u0: 256 / 1024, u1: 1024 / 1024, v0: 1 - 640 / 1024, v1: 1 - 192 / 1024 },
  westHeader: { u0: 0 / 1024, u1: 512 / 1024, v0: 1 - 832 / 1024, v1: 1 - 640 / 1024 },
  posterA: { u0: 0 / 1024, u1: 340 / 1024, v0: 1 - 1024 / 1024, v1: 1 - 832 / 1024 },
  posterB: { u0: 340 / 1024, u1: 682 / 1024, v0: 1 - 1024 / 1024, v1: 1 - 832 / 1024 },
  posterC: { u0: 682 / 1024, u1: 1024 / 1024, v0: 1 - 1024 / 1024, v1: 1 - 832 / 1024 },
});

function getMuseumSignageTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouMuseumSignAtlas', () => {
    const surf = createScaledCanvas2D(1024, 1024);
    if (!surf) {
      const tex = new THREE.DataTexture(new Uint8Array([220, 214, 202, 255]), 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
    const { canvas, ctx } = surf;
    ctx.fillStyle = '#ddd6c8';
    ctx.fillRect(0, 0, 1024, 1024);

    // 1) NE 角墩东面竖排「柳州博物馆」+ 英文「LIUZHOU MUSEUM」（浅米毛面石底，完全融入角墩石墙）
    ctx.fillStyle = '#dfd8ca';
    ctx.fillRect(0, 0, 256, 640);
    // 细微石块横缝肌理
    ctx.strokeStyle = 'rgba(130, 120, 105, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 32; y < 640; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    // 竖排深古铜行楷大字「柳州博物馆」
    const chars = ['柳', '州', '博', '物', '馆'];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2d251e';
    ctx.font = '900 84px "STKaiti", "Kaiti SC", "Songti SC", "STZhongsong", serif';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], 96, 98 + i * 106);
    }
    // 右侧竖排英文 LIUZHOU MUSEUM（顺时针旋转 90°）
    ctx.save();
    ctx.translate(188, 314);
    ctx.rotate(Math.PI * 0.5);
    ctx.fillStyle = '#4a3d2f';
    ctx.font = '700 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU  MUSEUM', 0, 0);
    ctx.restore();

    // 2) 东主入口门廊横额「柳 州 博 物 馆」
    const hGrad = ctx.createLinearGradient(256, 0, 1024, 192);
    hGrad.addColorStop(0, '#2a2420');
    hGrad.addColorStop(0.5, '#3a312b');
    hGrad.addColorStop(1, '#26211d');
    ctx.fillStyle = hGrad;
    ctx.fillRect(256, 0, 768, 192);
    ctx.strokeStyle = '#d4b06a';
    ctx.lineWidth = 4;
    ctx.strokeRect(268, 12, 744, 168);
    ctx.fillStyle = '#f4d996';
    ctx.font = '900 78px "STKaiti", "Kaiti SC", "Songti SC", serif';
    ctx.fillText('柳  州  博  物  馆', 640, 82);
    ctx.fillStyle = '#d8c292';
    ctx.font = '700 24px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU  MUNICIPAL  MUSEUM', 640, 146);

    // 3) 东入口北侧户外大 LED 屏幕
    const ledGrad = ctx.createLinearGradient(256, 192, 1024, 640);
    ledGrad.addColorStop(0, '#1e2228');
    ledGrad.addColorStop(0.45, '#2b313a');
    ledGrad.addColorStop(1, '#1a2026');
    ctx.fillStyle = ledGrad;
    ctx.fillRect(256, 192, 768, 448);
    // 屏幕内框与文化青铜纹理微光
    ctx.strokeStyle = '#6c7785';
    ctx.lineWidth = 10;
    ctx.strokeRect(266, 202, 748, 428);
    ctx.fillStyle = 'rgba(182, 134, 72, 0.16)';
    ctx.fillRect(292, 232, 696, 368);
    ctx.fillStyle = '#e7c989';
    ctx.font = '800 54px "Songti SC", "PingFang SC", serif';
    ctx.fillText('柳 州 博 物 馆', 640, 340);
    ctx.fillStyle = '#d4dde6';
    ctx.font = '600 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('国家一级博物馆 · 龙城历史文化陈列', 640, 420);
    ctx.fillStyle = '#9db4c8';
    ctx.font = '600 22px "PingFang SC", sans-serif';
    ctx.fillText('东广场外景 · 桥上小展在人民广场北口', 640, 492);

    // 4) 西侧连廊招牌「柳州博物馆 · 西广场」
    ctx.fillStyle = '#2d2825';
    ctx.fillRect(0, 640, 512, 192);
    ctx.strokeStyle = '#c8a86b';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 650, 492, 172);
    ctx.fillStyle = '#f2da9d';
    ctx.font = '800 52px "STKaiti", "Songti SC", serif';
    ctx.fillText('柳 州 博 物 馆', 256, 718);
    ctx.fillStyle = '#c7beac';
    ctx.font = '600 20px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU MUSEUM · WEST GALLERY', 256, 774);

    // 5) 底层南廊三幅实景展览海报板（蓝白青铜展、青翠古陶展、朱红历史特展）
    const posters = [
      { x: 0, w: 340, bg0: '#1f4d6b', bg1: '#2e7594', title: '柳江古人类文化', sub: '白莲洞与史前遗址' },
      { x: 340, w: 342, bg0: '#eff3f5', bg1: '#d8e6ea', title: '青铜器与民族风情', sub: '壮侗苗瑶百工珍藏', dark: true },
      { x: 682, w: 342, bg0: '#9e2b25', bg1: '#c44230', title: '龙城千年风云录', sub: '柳州历史文物特展' },
    ];
    for (const p of posters) {
      const g = ctx.createLinearGradient(p.x, 832, p.x + p.w, 1024);
      g.addColorStop(0, p.bg0);
      g.addColorStop(1, p.bg1);
      ctx.fillStyle = g;
      ctx.fillRect(p.x + 4, 836, p.w - 8, 184);
      ctx.strokeStyle = p.dark ? '#386274' : '#e4c17a';
      ctx.lineWidth = 4;
      ctx.strokeRect(p.x + 10, 842, p.w - 20, 172);
      ctx.fillStyle = p.dark ? '#1f3b48' : '#fff4d8';
      ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(p.title, p.x + p.w * 0.5, 910);
      ctx.fillStyle = p.dark ? '#456a78' : '#f0d7a0';
      ctx.font = '600 20px "PingFang SC", sans-serif';
      ctx.fillText(p.sub, p.x + p.w * 0.5, 962);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

function getMuseumMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouMuseumMats_v2', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.14,
      specThreshold: 0.88,
      rimStrength: 0.18,
      shadowLift: new THREE.Color(0.16, 0.14, 0.10),
      indirectShadowTint: new THREE.Color(0.95, 0.92, 0.89),
      clayColor: 0xeae5dc,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'LiuzhouMuseumSolidVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.08,
      shadowLift: new THREE.Color(0.14, 0.13, 0.11),
      indirectShadowTint: new THREE.Color(0.94, 0.92, 0.90),
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'LiuzhouMuseumWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.86,
      roughness: 0.16,
      metalness: 0.26,
      envMapIntensity: 1.5,
      clayColor: 0xb8cbd6,
      clayOpacity: 0.45,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'LiuzhouMuseumGlassVC';

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    foliageMat.name = 'LiuzhouMuseumFoliageVC';
    foliageMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x634733, {
      specStrength: 0.03,
      rimStrength: 0.06,
      shadowLift: new THREE.Color(0.09, 0.07, 0.05),
      clayColor: 0xd6cfc4,
    });
    trunkMat.name = 'LiuzhouMuseumTrunkMat';

    const crownMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.18,
      shadowLift: new THREE.Color(0.08, 0.12, 0.06),
      indirectShadowTint: new THREE.Color(0.88, 0.94, 0.86),
      clayColor: 0xd9dfd4,
    });
    crownMat.vertexColors = true;
    crownMat.name = 'LiuzhouMuseumTreeCrownVC';

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xff7c38),
      emissiveIntensity: 0.24,
      roughness: 0.38,
      metalness: 0.06,
    });
    emissiveMat.name = 'LiuzhouMuseumEmissiveVC';

    const signTex = getMuseumSignageTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff1d6),
      emissiveMap: signTex,
      emissiveIntensity: 0.14,
      roughness: 0.54,
      metalness: 0.06,
    });
    signMat.name = 'LiuzhouMuseumSignAtlasMat';

    return {
      solidMat,
      walkableMat,
      glassMat,
      foliageMat,
      trunkMat,
      crownMat,
      emissiveMat,
      signMat,
    };
  });
}

/** 推入单面朝向指定法线的 UV 招牌面片（依附于实心建筑墙/灯箱框架，偏移 3cm 防 Z-fighting） */
function pushSignQuad(signBuf, cx, cy, cz, nx, nz, w, h, uvRect) {
  // 右向向量 r = (nz, 0, -nx)，保证 (B - A) x (C - A) 严格朝向 (nx, 0, nz)
  const rx = nz;
  const rz = -nx;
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

// ---------------------------------------------------------------------------
// 3. 主馆建筑（b#7262）精雕构建
// ---------------------------------------------------------------------------

// 主馆、弧形副馆和后挂载的近景共用同一组实测地坪。
export function museumLevels(mapCtx) {
  const mainFloorY = Math.max(0.45, sampleGroundY(mapCtx, MAIN_X1 + 2, MAIN_CZ, -0.7) + 1.05);
  const entPlazaY = sampleGroundY(mapCtx, MAIN_X1 + 11.6, MAIN_CZ, -0.5) + 0.14;
  const landingY = Math.max(mainFloorY, entPlazaY + 0.98);
  const northFloorY = Math.min(mainFloorY - 0.6, sampleGroundY(mapCtx, -404, -670, -2.1) + 0.25);
  return { mainFloorY, entPlazaY, landingY, northFloorY, northTopY: northFloorY + 12.2, porticoZ: MAIN_CZ };
}

function buildMainHall(mapCtx, levels, geos, buckets, signBuf, tempGeos) {
  const solid = buckets.solid;
  const glass = buckets.glass;
  const walkable = buckets.walkable;
  const foliage = buckets.foliage;
  const emissive = buckets.emissive;

  // 实景米灰石灰岩色系
  const STONE_MAIN = 0xded7ca;
  const STONE_BAND = 0xd2cab9;
  const STONE_PYLON = 0xd9d1c2;
  const STONE_DARK = 0x8e8679;
  const STONE_PLINTH = 0x9b958b;
  const CORNICE_STONE = 0xe3ddd0;
  const TRELLIS_DARK = 0x3a3734;
  const ROOF_CHARCOAL = 0x3b3e42;
  const ROOF_TERRACOTTA = 0x9e4b3c;
  const SKYLIGHT_FRAME = 0xeceae3;
  const SKYLIGHT_GLASS = 0xb9cbd4;
  const BAY_GLASS = 0x253c45;
  const MULLION_DARK = 0x30363b;

  const yFoot = -3.8; // 深入地下防任意坡地浮空
  const yBase = levels.mainFloorY;
  const yArcadeTop = yBase + 3.6;
  const yColTop = yBase + 14.8;
  const yFriezeTop = yBase + 17.6;
  const yCorniceTop = yBase + 21.0;
  const yTrellisTop = yBase + 22.05;

  // 1) 实心深基座台基 + 1F 底层收口
  pushBox(solid, geos, MAIN_X0, MAIN_X1, yFoot, yBase + 0.15, MAIN_Z0, MAIN_Z1, STONE_PLINTH);

  // 2) 核心实心内筒（位于 14 跨柱廊与玻璃幕墙后方 2.2m，彻底封闭绝无透空）
  pushBox(solid, geos, MAIN_X0 + 2.3, MAIN_X1 - 2.3, yBase, yCorniceTop - 0.3, MAIN_Z0 + 1.8, MAIN_Z1 - 1.8, STONE_BAND);

  // 3) 四角厚重收分（梯形）毛面石材堡垒角墩（NW / SW / NE / SE）
  const pylonW_EW = 7.4;  // 东西向宽
  const pylonW_NS = 10.8; // 南北向宽
  const taper = 1.45;     // 向上向内收分
  const cornerDefs = [
    // [bx0, bx1, bz0, bz1, tx0, tx1, tz0, tz1]
    // NE 角墩（挂「柳州博物馆」竖排大字 + 常春藤！）
    [MAIN_X1 - pylonW_EW, MAIN_X1 + 0.6, MAIN_Z0 - 0.5, MAIN_Z0 + pylonW_NS,
      MAIN_X1 - pylonW_EW + 0.4, MAIN_X1 - 0.55, MAIN_Z0 + 0.55, MAIN_Z0 + pylonW_NS - taper],
    // SE 角墩（左侧毛面梯形石墩）
    [MAIN_X1 - pylonW_EW, MAIN_X1 + 0.6, MAIN_Z1 - pylonW_NS, MAIN_Z1 + 0.5,
      MAIN_X1 - pylonW_EW + 0.4, MAIN_X1 - 0.55, MAIN_Z1 - pylonW_NS + taper, MAIN_Z1 - 0.55],
    // NW 角墩
    [MAIN_X0 - 0.6, MAIN_X0 + pylonW_EW, MAIN_Z0 - 0.5, MAIN_Z0 + pylonW_NS,
      MAIN_X0 + 0.55, MAIN_X0 + pylonW_EW - 0.4, MAIN_Z0 + 0.55, MAIN_Z0 + pylonW_NS - taper],
    // SW 角墩
    [MAIN_X0 - 0.6, MAIN_X0 + pylonW_EW, MAIN_Z1 - pylonW_NS, MAIN_Z1 + 0.5,
      MAIN_X0 + 0.55, MAIN_X0 + pylonW_EW - 0.4, MAIN_Z1 - pylonW_NS + taper, MAIN_Z1 - 0.55],
  ];
  for (const c of cornerDefs) {
    // 实心地下底座
    pushBox(solid, geos, c[0], c[1], yFoot, yBase + 0.2, c[2], c[3], STONE_PLINTH);
    // 收分石材主角墩
    const fg = makeBatteredFrustumGeo(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], yBase, yFriezeTop + 0.2);
    tempGeos.push(fg);
    solid.push({ geo: fg, color: STONE_PYLON });
    // 毛面水平分层石线条纹装饰（凸显干挂块石厚重层次）
    for (let k = 1; k <= 5; k++) {
      const t = k / 6;
      const ly = yBase + t * (yFriezeTop - yBase);
      const lx0 = c[0] + (c[4] - c[0]) * t - 0.04;
      const lx1 = c[1] + (c[5] - c[1]) * t + 0.04;
      const lz0 = c[2] + (c[6] - c[2]) * t - 0.04;
      const lz1 = c[3] + (c[7] - c[3]) * t + 0.04;
      pushBox(solid, geos, lx0, lx1, ly - 0.14, ly + 0.14, lz0, lz1, STONE_BAND);
    }
  }

  // NE 角墩东面竖排「柳州博物馆 / LIUZHOU MUSEUM」招牌贴面（依附于略微收分的东坡面偏外 5cm）
  {
    const midY = yBase + 8.6;
    const tMid = (midY - yBase) / (yFriezeTop + 0.2 - yBase);
    const faceX = (MAIN_X1 + 0.6) + ((MAIN_X1 - 0.55) - (MAIN_X1 + 0.6)) * tMid + 0.14;
    const midZ = MAIN_Z0 + 4.9;
    // 微倾石板背板（确保无悬空无缝隙）
    pushBox(solid, geos, faceX - 0.35, faceX, midY - 4.7, midY + 4.7, midZ - 1.95, midZ + 1.95, STONE_PYLON);
    pushSignQuad(signBuf, faceX + 0.03, midY, midZ, 1, 0, 3.6, 8.9, SIGN_UV.nePylonVert);
  }

  // NE 角墩南肩垂瀑常春藤（VR 实景极高辨识度特征！）
  {
    const ivyClumps = [
      [MAIN_X1 + 0.1, yBase + 11.2, MAIN_Z0 + 9.2, 1.3, 2.2, 2.0, 0x3b7a2c],
      [MAIN_X1 + 0.3, yBase + 9.4, MAIN_Z0 + 9.6, 1.5, 2.4, 2.3, 0x4b9134],
      [MAIN_X1 + 0.45, yBase + 7.5, MAIN_Z0 + 10.1, 1.5, 2.2, 2.4, 0x356e27],
      [MAIN_X1 + 0.4, yBase + 5.7, MAIN_Z0 + 10.6, 1.6, 2.0, 2.5, 0x559d3a],
      [MAIN_X1 + 0.2, yBase + 4.0, MAIN_Z0 + 11.2, 1.4, 1.8, 2.4, 0x3d7d2d],
      [MAIN_X1 - 0.1, yBase + 8.2, MAIN_Z0 + 8.2, 1.1, 2.0, 1.6, 0x468831],
      [MAIN_X1 + 0.15, yBase + 6.2, MAIN_Z0 + 8.8, 1.2, 1.8, 1.8, 0x2f6422],
    ];
    for (const [x, y, z, rx, ry, rz, col] of ivyClumps) {
      pushSphere(foliage, geos, x, y, z, rx, ry, rz, col);
    }
  }

  // SE 角墩地面转角紫红三角梅与绿藤垂瀑
  {
    const bougClumps = [
      [MAIN_X1 + 0.6, yBase + 4.2, MAIN_Z1 + 0.2, 1.6, 1.9, 1.8, 0x3e7d30],
      [MAIN_X1 + 1.0, yBase + 3.0, MAIN_Z1 + 0.8, 1.5, 1.6, 1.7, 0xc75482],
      [MAIN_X1 + 0.8, yBase + 1.8, MAIN_Z1 + 1.3, 1.6, 1.4, 1.6, 0xd46a95],
      [MAIN_X1 - 0.5, yBase + 3.4, MAIN_Z1 + 0.9, 1.4, 1.5, 1.4, 0x488c38],
      [MAIN_X1 - 1.2, yBase + 2.3, MAIN_Z1 + 1.0, 1.2, 1.3, 1.3, 0xb84673],
    ];
    for (const [x, y, z, rx, ry, rz, col] of bougClumps) {
      pushSphere(foliage, geos, x, y, z, rx, ry, rz, col);
    }
  }

  // 4) 东西双立面：15 根通高米白石柱 + 14 跨深退深青玻璃幕墙 + 14 个檐下小方窗
  const bayZ0 = MAIN_Z0 + pylonW_NS - 0.2;
  const bayZ1 = MAIN_Z1 - pylonW_NS + 0.2;
  const numBays = 14;
  const baySpan = (bayZ1 - bayZ0) / numBays;

  for (const side of ['east', 'west']) {
    const isEast = side === 'east';
    const outerX = isEast ? MAIN_X1 : MAIN_X0;
    const dir = isEast ? 1 : -1;

    // 15 根全高竖向石材柱墩（宽 0.88m × 深 1.95m）
    for (let i = 0; i <= numBays; i++) {
      const pz = bayZ0 + i * baySpan;
      const px0 = isEast ? outerX - 1.95 : outerX;
      const px1 = isEast ? outerX : outerX + 1.95;
      pushBox(solid, geos, px0, px1, yBase, yFriezeTop, pz - 0.44, pz + 0.44, STONE_MAIN);
    }

    // 上部通长浅石檐带（yColTop..yFriezeTop），内嵌 14 个凹进小方窗
    const friezeX0 = isEast ? outerX - 1.65 : outerX + 0.08;
    const friezeX1 = isEast ? outerX - 0.08 : outerX + 1.65;
    // 上下水平石梁框住 14 个小方窗
    pushBox(solid, geos, friezeX0, friezeX1, yColTop, yColTop + 0.72, bayZ0, bayZ1, STONE_MAIN);
    pushBox(solid, geos, friezeX0, friezeX1, yFriezeTop - 0.68, yFriezeTop, bayZ0, bayZ1, STONE_MAIN);
    for (let i = 0; i < numBays; i++) {
      const zA = bayZ0 + i * baySpan;
      const zB = zA + baySpan;
      const zMid = (zA + zB) * 0.5;
      const winHalf = 0.62;
      // 窗侧石实墙段
      pushBox(solid, geos, friezeX0, friezeX1, yColTop + 0.72, yFriezeTop - 0.68, zA, zMid - winHalf, STONE_MAIN);
      pushBox(solid, geos, friezeX0, friezeX1, yColTop + 0.72, yFriezeTop - 0.68, zMid + winHalf, zB, STONE_MAIN);
      // 凹进小方窗玻璃
      const gx0 = isEast ? outerX - 1.95 : outerX + 1.45;
      const gx1 = isEast ? outerX - 1.45 : outerX + 1.95;
      pushBox(glass, geos, gx0, gx1, yColTop + 0.72, yFriezeTop - 0.68, zMid - winHalf, zMid + winHalf, BAY_GLASS);
    }

    // 14 跨深退深青古铜玻璃幕墙 + 3 层横向深灰腰线/窗棂（从底层直通 yColTop）
    const glassX0 = isEast ? outerX - 2.25 : outerX + 1.75;
    const glassX1 = isEast ? outerX - 1.75 : outerX + 2.25;
    pushBox(glass, geos, glassX0, glassX1, yArcadeTop - 0.4, yColTop + 0.05, bayZ0, bayZ1, BAY_GLASS);
    // 3 道楼层间横向深灰钢梁
    for (let fl = 1; fl <= 3; fl++) {
      const fy = yArcadeTop + ((yColTop - yArcadeTop) * fl) / 4;
      pushBox(solid, geos, glassX0 - 0.14 * dir, glassX1 + 0.14 * dir, fy - 0.22, fy + 0.22, bayZ0, bayZ1, MULLION_DARK);
    }
    // 每跨居中细竖挺
    for (let i = 0; i < numBays; i++) {
      const zMid = bayZ0 + (i + 0.5) * baySpan;
      pushBox(solid, geos, glassX0 - 0.08 * dir, glassX1 + 0.08 * dir, yArcadeTop, yColTop, zMid - 0.08, zMid + 0.08, MULLION_DARK);
    }
  }

  // 南北两山墙端面（两角墩之间石材端墙 + 4 根厚重竖肋与深窗）
  for (const side of ['south', 'north']) {
    const isSouth = side === 'south';
    const edgeZ = isSouth ? MAIN_Z1 : MAIN_Z0;
    const xA = MAIN_X0 + pylonW_EW - 0.2;
    const xB = MAIN_X1 - pylonW_EW + 0.2;
    const z0 = isSouth ? edgeZ - 1.7 : edgeZ;
    const z1 = isSouth ? edgeZ : edgeZ + 1.7;
    pushBox(solid, geos, xA, xB, yBase, yFriezeTop, z0, z1, STONE_MAIN);
    // 竖向柱肋装饰
    const ribCount = 6;
    for (let i = 0; i <= ribCount; i++) {
      const rx = xA + ((xB - xA) * i) / ribCount;
      pushBox(solid, geos, rx - 0.45, rx + 0.45, yBase, yFriezeTop, z0 - 0.25, z1 + 0.25, STONE_BAND);
    }
    // 南立面外窗带（北立面下半接北附馆，仅上部留窗）
    const wy0 = isSouth ? yBase + 4.5 : yBase + 12.2;
    const gz0 = isSouth ? edgeZ - 0.25 : edgeZ - 0.05;
    const gz1 = isSouth ? edgeZ + 0.05 : edgeZ + 0.25;
    for (let i = 0; i < ribCount; i++) {
      const rx0 = xA + ((xB - xA) * i) / ribCount + 0.65;
      const rx1 = xA + ((xB - xA) * (i + 1)) / ribCount - 0.65;
      pushBox(glass, geos, rx0, rx1, wy0, yColTop - 0.4, gz0, gz1, BAY_GLASS);
    }
  }

  // 5) 标志性四面外挑倒梯形斜石大檐口（yFriezeTop .. yCorniceTop）
  const flare = 3.1;
  const corniceGeo = makeBatteredFrustumGeo(
    MAIN_X0 - 0.2, MAIN_X1 + 0.2, MAIN_Z0 - 0.2, MAIN_Z1 + 0.2,
    MAIN_X0 - flare, MAIN_X1 + flare, MAIN_Z0 - flare, MAIN_Z1 + flare,
    yFriezeTop, yCorniceTop
  );
  tempGeos.push(corniceGeo);
  solid.push({ geo: corniceGeo, color: CORNICE_STONE });

  // 大檐口顶沿深色收口压边与檐底柔和夜景洗墙灯槽
  pushBox(solid, geos, MAIN_X0 - flare - 0.15, MAIN_X1 + flare + 0.15, yCorniceTop - 0.24, yCorniceTop + 0.12, MAIN_Z0 - flare - 0.15, MAIN_Z0 - flare + 0.45, TRELLIS_DARK);
  pushBox(solid, geos, MAIN_X0 - flare - 0.15, MAIN_X1 + flare + 0.15, yCorniceTop - 0.24, yCorniceTop + 0.12, MAIN_Z1 + flare - 0.45, MAIN_Z1 + flare + 0.15, TRELLIS_DARK);
  pushBox(solid, geos, MAIN_X0 - flare - 0.15, MAIN_X0 - flare + 0.45, yCorniceTop - 0.24, yCorniceTop + 0.12, MAIN_Z0 - flare, MAIN_Z1 + flare, TRELLIS_DARK);
  pushBox(solid, geos, MAIN_X1 + flare - 0.45, MAIN_X1 + flare + 0.15, yCorniceTop - 0.24, yCorniceTop + 0.12, MAIN_Z0 - flare, MAIN_Z1 + flare, TRELLIS_DARK);

  // 6) 屋顶四周连续深古铜色「镂空钢构格栅挑檐环」（实体 3D 梁柱，绝无纸片！）
  const txOut0 = MAIN_X0 - flare - 0.05;
  const txOut1 = MAIN_X1 + flare + 0.05;
  const tzOut0 = MAIN_Z0 - flare - 0.05;
  const tzOut1 = MAIN_Z1 + flare + 0.05;
  const trellisBand = 4.6;
  const txIn0 = txOut0 + trellisBand;
  const txIn1 = txOut1 - trellisBand;
  const tzIn0 = tzOut0 + trellisBand;
  const tzIn1 = tzOut1 - trellisBand;

  // 外环 + 内环 + 中环 3 道通长主钢梁
  for (const inset of [0, trellisBand * 0.5, trellisBand - 0.36]) {
    const aX0 = txOut0 + inset, aX1 = txOut1 - inset;
    const aZ0 = tzOut0 + inset, aZ1 = tzOut1 - inset;
    pushBox(solid, geos, aX0, aX1, yCorniceTop + 0.12, yTrellisTop, aZ0, aZ0 + 0.36, TRELLIS_DARK);
    pushBox(solid, geos, aX0, aX1, yCorniceTop + 0.12, yTrellisTop, aZ1 - 0.36, aZ1, TRELLIS_DARK);
    pushBox(solid, geos, aX0, aX0 + 0.36, yCorniceTop + 0.12, yTrellisTop, aZ0, aZ1, TRELLIS_DARK);
    pushBox(solid, geos, aX1 - 0.36, aX1, yCorniceTop + 0.12, yTrellisTop, aZ0, aZ1, TRELLIS_DARK);
  }
  // 东西两侧横肋（每 3.0m 一根 3D 实心横梁）
  for (let z = tzOut0 + 2.4; z <= tzOut1 - 2.0; z += 3.0) {
    pushBox(solid, geos, txOut0, txIn0, yCorniceTop + 0.2, yTrellisTop - 0.06, z - 0.16, z + 0.16, TRELLIS_DARK);
    pushBox(solid, geos, txIn1, txOut1, yCorniceTop + 0.2, yTrellisTop - 0.06, z - 0.16, z + 0.16, TRELLIS_DARK);
  }
  // 南北两侧纵肋
  for (let x = txOut0 + 2.4; x <= txOut1 - 2.0; x += 3.0) {
    pushBox(solid, geos, x - 0.16, x + 0.16, yCorniceTop + 0.2, yTrellisTop - 0.06, tzOut0, tzIn0, TRELLIS_DARK);
    pushBox(solid, geos, x - 0.16, x + 0.16, yCorniceTop + 0.2, yTrellisTop - 0.06, tzIn1, tzOut1, TRELLIS_DARK);
  }

  // 7) 深炭灰屋顶平台 + 对称南北双大型白框双坡采光天窗 + 中央设备天井 + 北侧砖红坡顶机房带
  pushBox(solid, geos, txIn0 - 0.4, txIn1 + 0.4, yCorniceTop - 0.55, yCorniceTop + 0.16, tzIn0 - 0.4, tzIn1 + 0.4, ROOF_CHARCOAL);

  // 对称双大型采光天窗（VR 航拍最醒目的屋顶标志！）
  const skyRanges = [
    [MAIN_Z0 + 6.4, MAIN_CZ - 5.8], // 北天窗
    [MAIN_CZ + 5.8, MAIN_Z1 - 6.4], // 南天窗
  ];
  for (const [sz0, sz1] of skyRanges) {
    const sx0 = MAIN_X0 + 5.5;
    const sx1 = MAIN_X1 - 5.5;
    // 白色外围天窗矮墙框
    pushBox(solid, geos, sx0, sx1, yCorniceTop + 0.1, yCorniceTop + 1.35, sz0, sz1, SKYLIGHT_FRAME);
    // 内部双连排双坡磨砂采光玻璃（还原照片中每个白框内 2 条并排格栅采光脊）
    const midZ = (sz0 + sz1) * 0.5;
    const subPairs = [
      [sz0 + 1.8, midZ - 1.1],
      [midZ + 1.1, sz1 - 1.8],
    ];
    for (const [pz0, pz1] of subPairs) {
      const gg = makeGablePrismXGeo(sx0 + 2.2, sx1 - 2.2, pz0, pz1, yCorniceTop + 1.32, yCorniceTop + 2.45);
      tempGeos.push(gg);
      glass.push({ geo: gg, color: SKYLIGHT_GLASS });
      // 采光脊顶深灰铝压条
      pushBox(solid, geos, sx0 + 2.1, sx1 - 2.1, yCorniceTop + 2.38, yCorniceTop + 2.55, (pz0 + pz1) * 0.5 - 0.18, (pz0 + pz1) * 0.5 + 0.18, MULLION_DARK);
    }
  }

  // 中央设备天井冷却塔/白色空调机组（夹在双天窗之间）
  pushBox(solid, geos, MAIN_CX - 6.0, MAIN_CX + 6.0, yCorniceTop + 0.15, yCorniceTop + 1.5, MAIN_CZ - 3.6, MAIN_CZ + 3.6, 0x2f3236);
  pushCyl(solid, geos, MAIN_CX - 1.8, yCorniceTop + 0.2, yCorniceTop + 2.1, MAIN_CZ - 0.8, 1.45, 1.45, 0xdedbd4);
  pushCyl(solid, geos, MAIN_CX + 2.2, yCorniceTop + 0.2, yCorniceTop + 1.9, MAIN_CZ + 1.2, 1.2, 1.2, 0xe4e2dc);
  pushBox(solid, geos, MAIN_CX - 5.2, MAIN_CX - 3.2, yCorniceTop + 0.2, yCorniceTop + 1.8, MAIN_CZ + 0.6, MAIN_CZ + 2.6, 0xd8d5ce);

  // 北侧内退砖红色坡屋顶机房带（对应照片右上缘砖红长条机房）
  {
    const ax0 = MAIN_X0 + 3.2;
    const ax1 = MAIN_X1 - 3.2;
    const az0 = MAIN_Z0 - 0.6;
    const az1 = MAIN_Z0 + 4.4;
    pushBox(solid, geos, ax0, ax1, yCorniceTop + 0.1, yCorniceTop + 1.95, az0, az1, SKYLIGHT_FRAME);
    const roofG = makeGablePrismXGeo(ax0 - 0.3, ax1 + 0.3, az0 - 0.35, az1 + 0.35, yCorniceTop + 1.92, yCorniceTop + 3.05);
    tempGeos.push(roofG);
    solid.push({ geo: roofG, color: ROOF_TERRACOTTA });
  }

  // 8) 东立面 1F 通长出挑底座柱廊（南展板廊 + 主入口门廊 + 北 LED 屏前廊）
  // 1F 外挑石材檐板（主入口两侧）
  pushBox(solid, geos, MAIN_X1 - 0.2, MAIN_X1 + 2.4, yArcadeTop - 0.55, yArcadeTop + 0.55, MAIN_Z0 + pylonW_NS - 1.0, MAIN_Z1 - pylonW_NS + 1.0, STONE_MAIN);
  pushBox(solid, geos, MAIN_X1 + 1.8, MAIN_X1 + 2.4, yBase, yArcadeTop - 0.55, MAIN_Z1 - pylonW_NS + 0.2, MAIN_Z1 - pylonW_NS + 1.1, STONE_BAND);
  // 1F 南侧展廊 3 块高清实景展板 + 4 盏悬挂暖红灯笼
  const posterSpecs = [
    { z: MAIN_CZ + 14.5, uv: SIGN_UV.posterC },
    { z: MAIN_CZ + 20.5, uv: SIGN_UV.posterB },
    { z: MAIN_CZ + 26.5, uv: SIGN_UV.posterA },
  ];
  for (const ps of posterSpecs) {
    const gy = sampleGroundY(mapCtx, MAIN_X1 + 2.1, ps.z, yBase - 0.6);
    const py0 = Math.max(yBase - 0.4, gy + 0.35);
    pushBox(solid, geos, MAIN_X1 + 1.55, MAIN_X1 + 2.05, py0, py0 + 2.35, ps.z - 2.15, ps.z + 2.15, STONE_DARK);
    pushSignQuad(signBuf, MAIN_X1 + 2.08, py0 + 1.18, ps.z, 1, 0, 4.0, 2.1, ps.uv);
    // 展廊顶部悬挂红灯笼
    pushSphere(emissive, geos, MAIN_X1 + 2.0, yArcadeTop - 0.88, ps.z, 0.38, 0.32, 0.38, 0xd83228);
  }
  // 南侧底层绿色灌木花槽点缀
  for (const sz of [MAIN_CZ + 11.4, MAIN_CZ + 17.5, MAIN_CZ + 23.5]) {
    const gy = sampleGroundY(mapCtx, MAIN_X1 + 2.2, sz, yBase - 0.4);
    pushSphere(foliage, geos, MAIN_X1 + 2.2, gy + 1.1, sz, 0.95, 1.05, 0.95, 0x458b36);
  }

  // 9) 东向中心主入口外挑门廊 + 可步行花岗岩宽台阶 + 4 红灯笼 + 3 旗杆红旗 + 双圆锥常青灌木
  const entZ0 = MAIN_CZ - 9.8;
  const entZ1 = MAIN_CZ + 9.8;
  const entX1 = MAIN_X1 + 8.6; // -377.4
  const stepFootX = MAIN_X1 + 11.6; // -374.4
  const { entPlazaY, landingY } = levels;
  const entCanopyY0 = landingY + 4.4;
  const entCanopyY1 = landingY + 5.75;

  // 门廊实心平台（walkable = true!）+ 地下实心底座
  pushBox(solid, geos, MAIN_X1 - 1.0, entX1, yFoot, landingY - 0.12, entZ0, entZ1, STONE_PLINTH);
  pushBox(walkable, geos, MAIN_X1 - 1.0, entX1, landingY - 0.12, landingY, entZ0 + 0.2, entZ1 - 0.2, 0xc8c4ba);

  // 7 级宽大平缓可步行花岗岩台阶（从东广场 entPlazaY 平滑升至 landingY，每级踏高 ~0.14m！）
  const stepCount = 7;
  const stepRunTotal = stepFootX - entX1;
  const stepDepth = stepRunTotal / stepCount;
  for (let s = 0; s < stepCount; s++) {
    const sx0 = entX1 + s * stepDepth;
    const sx1 = sx0 + stepDepth + 0.04;
    const syTop = landingY - ((s + 1) / stepCount) * (landingY - entPlazaY);
    const syBot = Math.min(entPlazaY - 0.8, yFoot + 1.5);
    pushBox(walkable, geos, sx0, sx1, syBot, syTop, entZ0 + 3.0, entZ1 - 3.0, s % 2 === 0 ? 0xd2cec4 : 0xc5c0b6);
  }

  // 门廊南北两座收分梯形石墩（外立面正中门框）
  for (const sgn of [-1, 1]) {
    const pz0 = sgn < 0 ? entZ0 + 0.2 : entZ1 - 3.2;
    const pz1 = sgn < 0 ? entZ0 + 3.2 : entZ1 - 0.2;
    const pg = makeBatteredFrustumGeo(
      entX1 - 3.4, entX1 + 0.4, pz0, pz1,
      entX1 - 2.9, entX1 - 0.1, pz0 + 0.42, pz1 - 0.42,
      landingY - 0.2, entCanopyY0 + 0.1
    );
    tempGeos.push(pg);
    solid.push({ geo: pg, color: STONE_PYLON });
    // 门墩外侧对称修剪圆锥常绿灌木（VR 实景入口标志）
    const coneZ = sgn < 0 ? entZ0 + 1.6 : entZ1 - 1.6;
    const coneY = sampleGroundY(mapCtx, entX1 + 1.8, coneZ, entPlazaY) + 0.14;
    pushCone(foliage, geos, entX1 + 1.7, coneY + 0.2, coneY + 3.35, coneZ, 1.38, 0x3b7a2c);
    pushSphere(foliage, geos, entX1 + 1.7, coneY + 0.85, coneZ, 1.28, 0.82, 1.28, 0x4b8f36);
  }

  // 门廊外挑双层平顶雨棚（实心深灰金属嵌边 + 浅灰顶面）
  pushBox(solid, geos, MAIN_X1 - 0.5, entX1 + 1.05, entCanopyY0, entCanopyY1, entZ0 - 0.65, entZ1 + 0.65, CORNICE_STONE);
  pushBox(solid, geos, MAIN_X1 - 0.5, entX1 + 1.2, entCanopyY0 + 0.22, entCanopyY1 - 0.18, entZ0 - 0.8, entZ1 + 0.8, TRELLIS_DARK);
  pushBox(solid, geos, MAIN_X1 - 0.3, entX1 + 0.8, entCanopyY1, entCanopyY1 + 0.32, entZ0 - 0.4, entZ1 + 0.4, STONE_DARK);

  // 主入口横额「柳州博物馆」铭牌（正东朝向）
  pushSignQuad(signBuf, entX1 + 1.24, (entCanopyY0 + entCanopyY1) * 0.5, MAIN_CZ, 1, 0, 8.8, 1.22, SIGN_UV.porticoHeader);

  // 门廊深退大堂门厅玻璃墙
  pushBox(glass, geos, MAIN_X1 + 0.2, MAIN_X1 + 0.8, landingY, entCanopyY0, entZ0 + 3.2, entZ1 - 3.2, 0x1d2d35);

  // 门廊檐下 4 盏温暖喜庆大红灯笼
  for (let i = 0; i < 4; i++) {
    const lz = entZ0 + 4.3 + i * ((entZ1 - entZ0 - 8.6) / 3);
    pushCyl(solid, geos, entX1 - 0.6, entCanopyY0 - 0.55, entCanopyY0, lz, 0.04, 0.04, 0x2b241e);
    pushSphere(emissive, geos, entX1 - 0.6, entCanopyY0 - 0.92, lz, 0.54, 0.46, 0.54, 0xdc2f24);
  }

  // 门廊雨棚顶 3 根银色旗杆与 3D 鲜红迎风旗帜（中杆最高）
  const flagDefs = [
    { z: MAIN_CZ, h: 7.4, fw: 2.1, fh: 1.35 },
    { z: MAIN_CZ - 3.6, h: 5.8, fw: 1.65, fh: 1.05 },
    { z: MAIN_CZ + 3.6, h: 5.8, fw: 1.65, fh: 1.05 },
  ];
  for (const fl of flagDefs) {
    const fx = entX1 - 0.7;
    pushCyl(solid, geos, fx, entCanopyY1, entCanopyY1 + fl.h, fl.z, 0.09, 0.09, 0xd8dce0);
    pushSphere(solid, geos, fx, entCanopyY1 + fl.h + 0.14, fl.z, 0.15, 0.15, 0.15, 0xe4c268);
    // 3D 厚度旗帜（绝非零厚度纸片）
    pushBox(solid, geos, fx - 0.06, fx + 0.06, entCanopyY1 + fl.h - fl.fh - 0.15, entCanopyY1 + fl.h - 0.15, fl.z, fl.z + fl.fw, 0xd82820);
  }

  // 10) 主入口北侧大型户外 LED 显示屏（X ≈ -384.0, Z ∈ [-629.5, -620.8]）
  {
    const ledZ0 = MAIN_CZ - 22.2;
    const ledZ1 = MAIN_CZ - 13.6;
    const ledZMid = (ledZ0 + ledZ1) * 0.5;
    const ledBaseY = sampleGroundY(mapCtx, MAIN_X1 + 2.2, ledZMid, yBase - 1.2) + 0.12;
    pushBox(solid, geos, MAIN_X1 + 0.8, MAIN_X1 + 2.25, yFoot, ledBaseY + 0.9, ledZ0 - 0.3, ledZ1 + 0.3, STONE_PLINTH);
    pushBox(solid, geos, MAIN_X1 + 1.0, MAIN_X1 + 2.1, ledBaseY + 0.9, ledBaseY + 5.7, ledZ0, ledZ1, 0x2a2e33);
    pushSignQuad(signBuf, MAIN_X1 + 2.14, ledBaseY + 3.3, ledZMid, 1, 0, 8.1, 4.35, SIGN_UV.outdoorLed);
  }
}

// ---------------------------------------------------------------------------
// 4. 北附馆（b#7263）与西侧底层连廊（b#7511）
// ---------------------------------------------------------------------------

function buildAnnexAndWestCorridor(mapCtx, levels, geos, buckets, signBuf) {
  const solid = buckets.solid;
  const glass = buckets.glass;

  const STONE_MAIN = 0xded7ca;
  const STONE_BAND = 0xd2cab9;
  const STONE_PLINTH = 0x9b958b;
  const AQUA_GLASS = 0x97c0ba;
  const MULLION_WHITE = 0xe9e6df;
  const ROOF_TERRACOTTA = 0xa84b3a;
  const WEST_STEEL = 0x353b42;
  const WEST_GLASS = 0x2c4452;

  const yFoot = -3.8;
  const { northFloorY, northTopY } = levels;

  // A) 北附馆（b#7263, 跌落式 2–3F 浅石副楼 + 东西内退浅青绿玻璃幕墙 + 砖红屋顶平台与双白圆顶罩）
  pushBox(solid, geos, NORTH_X0, NORTH_X1, yFoot, northFloorY + 0.4, NORTH_Z0, NORTH_Z1, STONE_PLINTH);
  // 内核石材体块（东西留出浅青绿幕墙凹槽）
  pushBox(solid, geos, NORTH_X0 + 1.8, NORTH_X1 - 1.8, northFloorY, northTopY - 0.5, NORTH_Z0 + 0.8, NORTH_Z1, STONE_MAIN);
  // 顶部通长出挑浅石檐带（与主馆东肩无缝咬合）
  pushBox(solid, geos, NORTH_X0 - 0.5, NORTH_X1 + 0.8, northTopY - 2.2, northTopY, NORTH_Z0 - 0.4, NORTH_Z1 + 0.4, STONE_MAIN);
  pushBox(solid, geos, NORTH_X0 - 0.6, NORTH_X1 + 0.9, northTopY - 0.35, northTopY + 0.25, NORTH_Z0 - 0.5, NORTH_Z1 + 0.5, STONE_BAND);
  // 北端实心石角柱
  pushBox(solid, geos, NORTH_X0 - 0.2, NORTH_X0 + 3.4, northFloorY, northTopY - 2.0, NORTH_Z0 - 0.2, NORTH_Z0 + 4.8, STONE_MAIN);
  pushBox(solid, geos, NORTH_X1 - 3.4, NORTH_X1 + 0.3, northFloorY, northTopY - 2.0, NORTH_Z0 - 0.2, NORTH_Z0 + 4.8, STONE_MAIN);

  // 东西两侧内退浅青绿玻璃幕墙 + 白色横竖细框架（对应 VR 照片右端北副楼！）
  for (const isEast of [true, false]) {
    const gx0 = isEast ? NORTH_X1 - 2.0 : NORTH_X0 + 1.2;
    const gx1 = isEast ? NORTH_X1 - 1.2 : NORTH_X0 + 2.0;
    pushBox(glass, geos, gx0, gx1, northFloorY + 0.4, northTopY - 2.1, NORTH_Z0 + 4.8, NORTH_Z1 - 0.8, AQUA_GLASS);
    // 水平白色窗梁
    for (const fy of [northFloorY + 3.6, northFloorY + 6.8]) {
      pushBox(solid, geos, gx0 - 0.14, gx1 + 0.14, fy - 0.16, fy + 0.16, NORTH_Z0 + 4.6, NORTH_Z1 - 0.6, MULLION_WHITE);
    }
    // 竖向白色立挺
    for (let z = NORTH_Z0 + 8.0; z <= NORTH_Z1 - 4.0; z += 5.2) {
      pushBox(solid, geos, gx0 - 0.12, gx1 + 0.12, northFloorY + 0.4, northTopY - 2.1, z - 0.12, z + 0.12, MULLION_WHITE);
    }
  }

  // 北附馆砖红色屋顶露台 + 2 座白色圆形/八角形屋顶采光机房罩（VR 照片最右侧醒目特征！）
  pushBox(solid, geos, NORTH_X0 + 0.6, NORTH_X1 - 0.6, northTopY - 0.2, northTopY + 0.35, NORTH_Z0 + 0.6, NORTH_Z1 - 0.6, ROOF_TERRACOTTA);
  for (const [dx, dz, r] of [[-392, -654.5, 2.14], [-399.5, -653.3, 2.1]]) {
    pushCyl(solid, geos, dx, northTopY + 0.3, northTopY + 2.4, dz, r, r, 0xeeece6);
    pushCone(solid, geos, dx, northTopY + 2.4, northTopY + 3.85, dz, r * 1.05, 0xf3f1eb);
  }

  // B) 西侧底层深色钢玻画廊连廊（b#7511, 面向人民广场与广场东通道，Shot 3 近景直视！）
  const westGroundY = sampleGroundY(mapCtx, WEST_X0 - 2.0, MAIN_CZ, -1.55);
  const westBaseY = westGroundY + 0.18;
  const westTopY = westBaseY + 4.75;

  pushBox(solid, geos, WEST_X0, WEST_X1 + 0.6, yFoot, westBaseY + 0.25, WEST_Z0, WEST_Z1, STONE_PLINTH);
  // 深灰金属连廊屋顶檐板 + 顶部百叶挑檐装饰
  pushBox(solid, geos, WEST_X0 - 0.6, WEST_X1 + 0.5, westTopY - 0.65, westTopY, WEST_Z0 - 0.4, WEST_Z1 + 0.4, WEST_STEEL);
  pushBox(solid, geos, WEST_X0 - 0.3, WEST_X1 + 0.3, westTopY, westTopY + 0.28, WEST_Z0 - 0.1, WEST_Z1 + 0.1, STONE_BAND);
  // 连廊通长深青蓝玻璃幕墙
  pushBox(glass, geos, WEST_X0 + 0.35, WEST_X0 + 1.05, westBaseY + 0.25, westTopY - 0.65, WEST_Z0 + 1.2, WEST_Z1 - 1.2, WEST_GLASS);
  // 南北端墙 + 14 根外置深灰钢柱（与主馆 15 柱韵律呼应）
  pushBox(solid, geos, WEST_X0, WEST_X1, westBaseY, westTopY - 0.5, WEST_Z0, WEST_Z0 + 1.5, STONE_MAIN);
  pushBox(solid, geos, WEST_X0, WEST_X1, westBaseY, westTopY - 0.5, WEST_Z1 - 1.5, WEST_Z1, STONE_MAIN);
  const westColCount = 14;
  for (let i = 0; i <= westColCount; i++) {
    const cz = WEST_Z0 + 1.4 + ((WEST_Z1 - WEST_Z0 - 2.8) * i) / westColCount;
    pushBox(solid, geos, WEST_X0 - 0.18, WEST_X0 + 0.45, westBaseY, westTopY - 0.55, cz - 0.22, cz + 0.22, WEST_STEEL);
  }
  // 中心西向雨棚与「柳州博物馆」铭牌（让人民广场/Shot 3 视角清晰识别！）
  pushBox(solid, geos, WEST_X0 - 2.2, WEST_X0 + 0.2, westTopY - 0.45, westTopY + 0.1, MAIN_CZ - 7.5, MAIN_CZ + 7.5, WEST_STEEL);
  pushSignQuad(signBuf, WEST_X0 - 2.24, westTopY - 0.18, MAIN_CZ, -1, 0, 8.6, 1.15, SIGN_UV.westHeader);
}

// ---------------------------------------------------------------------------
// 5. 地形耦合可步行东西花岗岩广场 + 薄障栏杆长椅花钵 + InstancedMesh 公园浓荫
// ---------------------------------------------------------------------------

/**
 * 构建紧贴起伏地形的实心可步行花岗岩铺装网格（彻底避免坡地埋没或悬空）。
 */
function buildTerrainConformingSlab(mapCtx, xFn0, xFn1, z0, z1, nx, nz, yLift, skirtDrop, colorFn) {
  const pos = [];
  const col = [];
  const cTmp = new THREE.Color();

  // 采样 (nx+1) x (nz+1) 顶点表
  const gridX = [];
  const gridY = [];
  const gridZ = [];
  for (let j = 0; j <= nz; j++) {
    const vz = z0 + ((z1 - z0) * j) / nz;
    const lx0 = typeof xFn0 === 'function' ? xFn0(vz) : xFn0;
    const lx1 = typeof xFn1 === 'function' ? xFn1(vz) : xFn1;
    const rowX = [];
    const rowY = [];
    const rowZ = [];
    for (let i = 0; i <= nx; i++) {
      const vx = lx0 + ((lx1 - lx0) * i) / nx;
      const vy = sampleGroundY(mapCtx, vx, vz, -1.2) + yLift;
      rowX.push(vx);
      rowY.push(vy);
      rowZ.push(vz);
    }
    gridX.push(rowX);
    gridY.push(rowY);
    gridZ.push(rowZ);
  }

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, hex) => {
    cTmp.setHex(hex);
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    col.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  // 顶面可行走格网（+Y 向上 CCW：(00, 01, 11) & (00, 11, 10)）
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const ax = gridX[j][i], ay = gridY[j][i], az = gridZ[j][i];
      const bx = gridX[j][i + 1], by = gridY[j][i + 1], bz = gridZ[j][i + 1];
      const cx = gridX[j + 1][i + 1], cy = gridY[j + 1][i + 1], cz = gridZ[j + 1][i + 1];
      const dx = gridX[j + 1][i], dy = gridY[j + 1][i], dz = gridZ[j + 1][i];
      const hex = colorFn(i, j, (ax + cx) * 0.5, (az + cz) * 0.5);
      pushTri(ax, ay, az, dx, dy, dz, cx, cy, cz, hex);
      pushTri(ax, ay, az, cx, cy, cz, bx, by, bz, hex);
    }
  }

  // 四周实心围边裙墙向下深埋 skirtDrop（保证零纸片零浮空）
  const curbHex = 0x8e8b84;
  // North edge (j=0, normal -Z)
  for (let i = 0; i < nx; i++) {
    const ax = gridX[0][i], ay = gridY[0][i], az = gridZ[0][i];
    const bx = gridX[0][i + 1], by = gridY[0][i + 1], bz = gridZ[0][i + 1];
    pushTri(bx, by - skirtDrop, bz, ax, ay - skirtDrop, az, ax, ay, az, curbHex);
    pushTri(bx, by - skirtDrop, bz, ax, ay, az, bx, by, bz, curbHex);
  }
  // South edge (j=nz, normal +Z)
  for (let i = 0; i < nx; i++) {
    const ax = gridX[nz][i], ay = gridY[nz][i], az = gridZ[nz][i];
    const bx = gridX[nz][i + 1], by = gridY[nz][i + 1], bz = gridZ[nz][i + 1];
    pushTri(ax, ay - skirtDrop, az, bx, by - skirtDrop, bz, bx, by, bz, curbHex);
    pushTri(ax, ay - skirtDrop, az, bx, by, bz, ax, ay, az, curbHex);
  }
  // West edge (i=0, normal -X)
  for (let j = 0; j < nz; j++) {
    const ax = gridX[j][0], ay = gridY[j][0], az = gridZ[j][0];
    const dx = gridX[j + 1][0], dy = gridY[j + 1][0], dz = gridZ[j + 1][0];
    pushTri(ax, ay - skirtDrop, az, dx, dy - skirtDrop, dz, dx, dy, dz, curbHex);
    pushTri(ax, ay - skirtDrop, az, dx, dy, dz, ax, ay, az, curbHex);
  }
  // East edge (i=nx, normal +X)
  for (let j = 0; j < nz; j++) {
    const bx = gridX[j][nx], by = gridY[j][nx], bz = gridZ[j][nx];
    const cx = gridX[j + 1][nx], cy = gridY[j + 1][nx], cz = gridZ[j + 1][nx];
    pushTri(cx, cy - skirtDrop, cz, bx, by - skirtDrop, bz, bx, by, bz, curbHex);
    pushTri(cx, cy - skirtDrop, cz, bx, by, bz, cx, cy, cz, curbHex);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildPlazasAndLandscape(mapCtx, geos, buckets, treeSpots, tempGeos, root) {
  const walkable = buckets.walkable;
  const thinBarriers = buckets.thinBarriers;
  const foliage = buckets.foliage;

  // 1) 东侧礼仪广场（plaza_010）：浅暖灰花岗岩大方格 + 深灰几何分格带 + 中轴深灰入口石毯（100% 贴合坡地！）
  const eastPlazaGeo = buildTerrainConformingSlab(
    mapCtx,
    () => MAIN_X1 - 0.5,
    (z) => eastPlazaMaxX(z),
    -695.0,
    -554.0,
    10,
    24,
    0.14,
    1.6,
    (i, j, mx, mz) => {
      // 正对东主入口中轴的深灰礼仪步道地毯（Z ∈ [-611.5, -602.7]）
      if (mz >= MAIN_CZ - 4.4 && mz <= MAIN_CZ + 4.4) return 0x626569;
      // 几何深灰镶边格网线（复刻 VR 照片大方格石材肌理）
      if (j % 4 === 0 || i === 4 || i === 8) return 0x908e88;
      return (i + j) % 2 === 0 ? 0xcac6bd : 0xc2beb5;
    }
  );
  tempGeos.push(eastPlazaGeo);
  walkable.push({ geo: eastPlazaGeo });

  // 2) 西侧前坪花岗岩铺装（连接西侧连廊 b#7511 至广场东通道，Shot 3 近景整洁衔接！）
  const westPlazaGeo = buildTerrainConformingSlab(
    mapCtx,
    () => -453.2,
    () => WEST_X0 + 0.5,
    -694.0,
    -566.0,
    3,
    16,
    0.12,
    1.5,
    (i, j) => (j % 4 === 0 ? 0x98958f : (i + j) % 2 === 0 ? 0xcbc7be : 0xc4c0b7)
  );
  tempGeos.push(westPlazaGeo);
  walkable.push({ geo: westPlazaGeo });

  // 3) 东广场花岗岩拼木坐凳、隔离护桩与东北角陶土盆栽列（thinBarriers: obstacle=true, isThinBarrier=true）
  const benchZs = [MAIN_CZ - 36, MAIN_CZ - 26, MAIN_CZ + 16, MAIN_CZ + 28];
  for (const bz of benchZs) {
    const bx = eastPlazaMaxX(bz) - 3.6;
    const by = sampleGroundY(mapCtx, bx, bz, -0.5) + 0.14;
    addBench(root, bx, by + 0.52, bz, Math.PI / 2, 3.16, '博物馆长椅');
    // 两端花岗岩墩脚 + 3 条拼木板坐面（真实层次，告别单块平棕板）
    for (const sgn of [-1, 1]) {
      pushBox(thinBarriers, geos, bx - 0.30, bx + 0.30, by - 0.1, by + 0.44, bz + sgn * 1.12 - 0.18, bz + sgn * 1.12 + 0.18, 0x9e9990);
    }
    for (let sl = -1; sl <= 1; sl++) {
      const ox = sl * 0.22;
      pushBox(thinBarriers, geos, bx + ox - 0.08, bx + ox + 0.08, by + 0.44, by + 0.52, bz - 1.58, bz + 1.58, sl === 0 ? 0xcfb48a : 0xc0a278);
    }
  }

  // 东北角墩脚下 7 只陶土圆盆绿植（多层叶团 + 柔和点缀花蕾，对应 VR 照片右下方）
  const potGreens = [0x479443, 0x5eb14e, 0x3b7f3e];
  for (let k = 0; k < 7; k++) {
    const px = MAIN_X1 + 2.2 + k * 2.1;
    const pz = MAIN_Z0 + 0.8;
    const py = sampleGroundY(mapCtx, px, pz, -1.8) + 0.14;
    pushCyl(thinBarriers, geos, px, py, py + 0.58, pz, 0.48, 0.48, 0x9c573c);
    pushCyl(thinBarriers, geos, px, py + 0.54, py + 0.62, pz, 0.52, 0.52, 0xac6447);
    pushSphere(foliage, geos, px, py + 0.84, pz, 0.56, 0.44, 0.56, potGreens[k % potGreens.length]);
    pushSphere(foliage, geos, px + 0.18, py + 1.02, pz - 0.12, 0.34, 0.30, 0.34, potGreens[(k + 1) % potGreens.length]);
    if (k % 2 === 0) pushSphere(foliage, geos, px - 0.16, py + 1.06, pz + 0.14, 0.18, 0.15, 0.18, 0xeb8bb0);
  }

  // 东北停车区防撞石球/护桩
  for (let z = -690; z <= -654; z += 5.5) {
    const bx = eastPlazaMaxX(z) - 2.2;
    const by = sampleGroundY(mapCtx, bx, z, -2.0) + 0.14;
    pushCyl(thinBarriers, geos, bx, by, by + 0.68, z, 0.18, 0.18, 0x868a90);
  }

  // 4) 周边浓荫香樟/榕树林（严格避开建筑、东广场中轴步道、四面道路及周边现有滨江/公园乔木，间距 >= 8m）
  const rawTrees = [
    // 南侧绿林（VR 照片左下大片常绿乔木群，内收至 Z ∈ [-560..-547] 严避外部公园与滨江树）
    [-374, -559, 1.18], [-365, -556, 1.20], [-356, -551, 1.14],
    [-384, -557, 1.12], [-394, -556, 1.20], [-406, -555, 1.16],
    [-418, -556, 1.12], [-430, -556, 1.14], [-440, -558, 1.04],
    [-372, -548, 1.18], [-386, -547, 1.22], [-400, -547, 1.16],
    [-414, -547, 1.14], [-428, -547, 1.10],
    // 东广场靠解放北路行道大树（避让 (-359,-577) 既有滨江乔木与主入口正东中轴！）
    [-357.0, -588, 1.15], [-356.5, -597, 1.08],
    [-355.5, -622, 1.12], [-353.5, -636, 1.16], [-350.5, -650, 1.14],
    [-346.5, -666, 1.10], [-343.5, -682, 1.14],
    // 北侧绿化过渡林（内收至 Z=-701..-702，严避外部行道树与广场路 Z=-717）
    [-364, -701, 1.12], [-378, -702, 1.14], [-394, -702, 1.10],
    [-410, -702, 1.14], [-426, -701, 1.08], [-440, -698, 1.05],
    // 西北角与北附馆西侧衬景树
    [-436, -684, 1.05], [-436, -668, 1.08], [-438, -655, 1.04],
  ];

  for (let i = 0; i < rawTrees.length; i++) {
    const [tx, tz, sc] = rawTrees[i];
    const ty = sampleGroundY(mapCtx, tx, tz, -1.2);
    treeSpots.push({ x: tx, y: ty, z: tz, scale: sc, rot: (i * 1.618) % (Math.PI * 2) });
  }
}

function buildInstancedTrees(treeSpots, _geos, _mats, materialLib = null) {
  const count = treeSpots.length;
  const bundle = getRealisticTreeBundle(materialLib);
  const trunks = new THREE.InstancedMesh(bundle.geometries.treeTrunkGeo, bundle.materials.treeTrunkMat, count);
  trunks.name = 'LiuzhouMuseum_TreeTrunks';
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.userData.obstacle = true;
  trunks.userData.walkable = false;
  trunks.userData.skipAnimeOutline = true;

  const canopies = new THREE.InstancedMesh(bundle.geometries.treeBanyanCrownGeo, bundle.materials.treeBanyanCrownMat, count);
  canopies.name = 'LiuzhouMuseum_TreeCanopies';
  canopies.castShadow = true;
  canopies.receiveShadow = true;
  canopies.userData.obstacle = false; // collision-allow-passthrough: elevated botanical leaf-card tree canopy
  canopies.userData.walkable = false;
  canopies.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const t = treeSpots[i];
    const s = t.scale * 1.10;
    dummy.position.set(t.x, t.y - 0.18, t.z);
    dummy.rotation.set(0, t.rot, 0);
    // 南缘和路边是连片浓荫，主入口轴线留空。臂展随树龄变化，靠附馆侧收窄。
    const age = (Math.cos(t.x * 1.534 - t.z) + 1) / 2;
    const breadth = s * ((t.z > -567 ? 1.86 : t.x > -359 ? 1.67 : 1.37) + 0.33 * age);
    dummy.scale.set(breadth, s * (1.49 + age * 0.44), breadth * (1.06 - 0.18 * age));
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

// ---------------------------------------------------------------------------
// 6. 主入口导出：createLiuzhouMuseum(mapCtx, materials)
//    直接接入 src/main.js LandmarksLayer（自动注册 WorldCollision + MeshObstacleGrid + OpenSpaceMapper）
// ---------------------------------------------------------------------------

export function createLiuzhouMuseum(mapCtx, materials = null) {
  const root = new THREE.Group();
  root.name = 'LiuzhouMuseumLandmark';

  const geos = getSharedGeos();
  const mats = getMuseumMaterials();

  // 主馆室内基准标高：取东入口与主馆中心较高值并抬升至礼仪台基高程
  const levels = museumLevels(mapCtx);

  const buckets = {
    solid: [],
    glass: [],
    thinBarriers: [],
    walkable: [],
    foliage: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const treeSpots = [];
  const tempGeos = [];

  buildMainHall(mapCtx, levels, geos, buckets, signBuf, tempGeos);
  buildAnnexAndWestCorridor(mapCtx, levels, geos, buckets, signBuf);
  buildPlazasAndLandscape(mapCtx, geos, buckets, treeSpots, tempGeos, root);

  if (materials?.pbrUniforms) {
    const h = (x, z) => sampleGroundY(mapCtx, x, z);
    const shade = treeSpots.map(({ x, y, z, scale }) => ({
      x, y: y + 0.22, z, r: 6.62 * scale, alpha: 0.46,
      slope: (h(x + 4, z) - h(x - 4, z)) / 8,
      crossSlope: (h(x, z + 4) - h(x, z - 4)) / 8,
    }));
    shadePatches(root, materials, shade, 'MuseumCanopyShade');
  }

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

  addMerged(buckets.solid, mats.solidMat, 'LiuzhouMuseum_MainSolid', { castShadow: true, obstacle: true, walkable: false });
  addMerged(buckets.glass, mats.glassMat, 'LiuzhouMuseum_CurtainGlass', { castShadow: false, obstacle: true, walkable: false });
  addMerged(buckets.thinBarriers, mats.solidMat, 'LiuzhouMuseum_ThinBarriers', { castShadow: false, obstacle: true, isThinBarrier: true, walkable: false });
  addMerged(buckets.walkable, mats.walkableMat, 'LiuzhouMuseum_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.foliage, mats.foliageMat, 'LiuzhouMuseum_Foliage', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive, mats.emissiveMat, 'LiuzhouMuseum_Emissive', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'LiuzhouMuseum_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    root.add(signMesh);
  }

  if (treeSpots.length > 0) {
    const { trunks, canopies } = buildInstancedTrees(treeSpots, geos, mats, materials);
    root.add(trunks);
    root.add(canopies);
  }

  // 释放临时非共享几何原型（顶点已完全合批至合并网格）
  for (const g of tempGeos) {
    if (g && typeof g.dispose === 'function') g.dispose();
  }

  // 昼夜柔和自发光联动（0 实时动态光源）
  const syncTod = (tod) => {
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';
    mats.emissiveMat.emissiveIntensity = isNight ? 1.55 : isSunset ? 0.72 : 0.22;
    mats.signMat.emissiveIntensity = isNight ? 0.85 : isSunset ? 0.42 : 0.12;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  if (materials && typeof materials.onModeChange === 'function') {
    const syncMode = (mode) => {
      if (signMesh) signMesh.visible = mode !== 'clay';
    };
    materials.onModeChange(syncMode);
    syncMode(materials.mode);
  }

  root.userData.meta = {
    name: '柳州博物馆',
    englishName: 'Liuzhou Museum',
    center: { x: MAIN_CX, z: MAIN_CZ },
    eastEntrance: { x: -372.0, z: MAIN_CZ },
  };
  root.userData.stats = measureAsset(root);

  return root;
}
