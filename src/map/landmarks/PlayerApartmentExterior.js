import * as THREE from 'three';
import { mountFlowerSprays } from '../urban/BlossomBorder.js';
import { finishApartmentPorch } from './ApartmentPorch.js';
import {
  buildMergedByMaterial,
  createMergedMeshes,
  markShared,
} from '../../player/ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 柳江湾景公寓 · 现代滨江精装塔楼外立面（PlayerApartmentExterior）
 *
 * 与周边滨江东路 / 东门现代浅象牙白日漫建筑群无缝融合：
 * - 明亮奶油象牙白石材主立面 + 浅银灰层间挑檐 + 纤细深灰窗框分格；
 * - 通透晴空浅蓝玻璃幕墙 + 玻璃栏板退台观江阳台（彻底去除浑浊褐墙、实色青块与橘色厚块）；
 * - 双层挑高明亮石材玻璃入户大堂雨棚 + 温暖底灯带 + 精致「柳江湾景公寓」金属门楣标牌；
 * - 夜间内置透窗暖光与屋顶微亮建筑冠带（0 动态 PointLight/SpotLight）；
 * - 严格保持与 1802 室室内同标高、同窗洞与 100% 碰撞合约合规。
 */

export const APARTMENT_TOWER_CONFIG = Object.freeze({
  SITE_X: -56,
  SITE_Z: 348,
  TOWER_W: 16.4,
  TOWER_D: 12.6,
  PLINTH_H: 0.24,
  LOBBY_H: 4.5,
  STOREY_H: 3.2,
  PLAYER_FLOOR: 18,
  ROOM_W: 10.6,
  ROOM_D: 7.6,
  ROOM_H: 3.05,
});

function makeFallbackTexture(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createApartmentSignboardTexture() {
  const scaled = createScaledCanvas2D(1024, 192);
  if (!scaled || !scaled.ctx) return makeFallbackTexture(248, 244, 232);
  const { canvas, ctx } = scaled;

  // 现代轻奢暖象牙白搪瓷底板 + 深炭灰外框 + 香槟金细内框（昼夜高对比度清晰易读，与奶油白立面浑然一体）
  const grad = ctx.createLinearGradient(0, 0, 1024, 192);
  grad.addColorStop(0, '#fcf9f2');
  grad.addColorStop(0.5, '#f6f1e4');
  grad.addColorStop(1, '#eee7d6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  // 外圈深炭石材线框 + 内圈香槟金双饰线
  ctx.strokeStyle = '#2b3646';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 1008, 176);
  ctx.strokeStyle = '#c5a055';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(20, 20, 984, 152);
  ctx.strokeStyle = 'rgba(197, 160, 85, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, 968, 136);

  // 左右极简几何建筑菱形江波徽记（纯矢量，0 系统 Emoji）
  for (const cx of [96, 928]) {
    ctx.save();
    ctx.translate(cx, 96);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#2b3646';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(-16, -16, 32, 32);
    ctx.fillStyle = '#c5a055';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }

  // 主标牌中文字（高对比度深墨炭字）
  ctx.fillStyle = '#1b2634';
  ctx.font = '700 62px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('柳 江 湾 景 公 寓', 512, 76);

  // 副标题英文与香槟金细分隔线
  ctx.fillStyle = 'rgba(197, 160, 85, 0.72)';
  ctx.fillRect(236, 118, 552, 2);

  ctx.fillStyle = '#7e612d';
  ctx.font = '700 22px "Barlow Condensed", "PingFang SC", sans-serif';
  ctx.fillText('LIUZHOU BAYSIDE RESIDENCE  ·  RIVERFRONT 1802', 512, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  // 必须 keepCanvas: true，防止贴图分级/重传时 canvas 被清零为 0x0 变纯黑！
  return optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 8 });
}

function pushBox(entries, matKey, w, h, d, x, y, z, color = null, rot = null) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rot) {
    if (rot[0]) geo.rotateX(rot[0]);
    if (rot[1]) geo.rotateY(rot[1]);
    if (rot[2]) geo.rotateZ(rot[2]);
  }
  geo.translate(x, y, z);
  entries.push({ matKey, geo, color });
}

/**
 * 构建「柳江湾景公寓」现代浅象牙白滨江塔楼外立面
 * @param {number} groundY
 * @param {number} roomFloorY
 * @param {object} [cfg]
 */
export function buildPlayerApartmentExterior(groundY, roomFloorY, cfg = APARTMENT_TOWER_CONFIG) {
  const {
    SITE_X,
    SITE_Z,
    TOWER_W,
    TOWER_D,
    PLINTH_H,
    LOBBY_H,
    STOREY_H,
    PLAYER_FLOOR,
    ROOM_W,
    ROOM_D,
    ROOM_H,
  } = { ...APARTMENT_TOWER_CONFIG, ...(cfg || {}) };

  const plinthY = groundY + PLINTH_H;
  const baseY = plinthY;
  const halfW = TOWER_W * 0.5; // 8.2
  const halfD = TOWER_D * 0.5; // 6.3
  const front = SITE_Z + halfD;
  const back = SITE_Z - halfD;
  const roofY = roomFloorY + ROOM_H + 0.18;
  const gradMap = getAnimeToonGradient('crisp3');

  // 浅石、深灰和香槟金共享顶点色材质。含两侧花叶共 6 份，台阶和窗框仍保留独立碰撞语义。
  const matFacadeLight = markShared(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: gradMap,
    })
  );
  const matGlassDay = markShared(
    new THREE.MeshToonMaterial({
      color: 0x7cb6de,
      gradientMap: gradMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const matBalconyGlass = markShared(
    new THREE.MeshToonMaterial({
      color: 0xb7d9ee,
      gradientMap: gradMap,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const matWarmGlow = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xffc978),
      emissiveIntensity: 0.0,
      roughness: 0.45,
      metalness: 0.0,
      vertexColors: true,
    })
  );
  const porchLight = finishApartmentPorch(
    matFacadeLight, matGlassDay, new THREE.Vector3(SITE_X, baseY, front), cfg?.doorArtwork, cfg?.paint
  );
  const signTex = createApartmentSignboardTexture();
  const matSignCanvas = markShared(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff8ea),
      emissiveMap: signTex,
      emissiveIntensity: 0.45,
      gradientMap: gradMap,
    })
  );
  // 保底白天自发光 >= 0.44（即使门廊背光/阴天也清晰明亮），夜间随 PlayerApartmentBuilding 自动升至 ~0.82
  let _signEmissiveRaw = 0.45;
  Object.defineProperty(matSignCanvas, 'emissiveIntensity', {
    configurable: true,
    enumerable: true,
    get() {
      return Math.max(0.44, _signEmissiveRaw);
    },
    set(v) {
      const n = Number(v);
      _signEmissiveRaw = Number.isFinite(n) ? n : 0.45;
    },
  });

  // 周边滨江现代建筑和谐色板（匹配 pure_ivory_modern）
  const IVORY = 0xf7f5ef;
  const LIMESTONE = 0xebe8df;
  const TRIM_STONE = 0xdce1e8;
  const PLINTH_STONE = 0xe9e6de;
  const STEP_STONE = 0xdfe3ea;
  const SLATE_FRAME = 0x3b4554;
  const DARK_BACK = 0x2a3442;
  const FOLIAGE_DARK = 0x4f8e5d;
  const FOLIAGE_BRIGHT = 0x72b06f;

  // 1) 独立可行走浅色石材广场基座与宽敞入户台阶（walkable: true, obstacle: false）
  const walkableEntries = [];
  pushBox(walkableEntries, 'facadeLight', 20.2, PLINTH_H, 17.0, SITE_X, groundY + PLINTH_H * 0.5, SITE_Z + 0.6, PLINTH_STONE);
  pushBox(walkableEntries, 'facadeLight', 8.4, PLINTH_H * 0.55, 1.5, SITE_X, groundY + PLINTH_H * 0.275, SITE_Z + 9.45, STEP_STONE);
  const walkableGeo = buildMergedByMaterial(walkableEntries).get('facadeLight');
  const plinthMesh = new THREE.Mesh(walkableGeo, matFacadeLight);
  plinthMesh.name = 'PlayerApartment_PlinthWalkable';
  plinthMesh.receiveShadow = true;
  plinthMesh.userData.walkable = true;
  plinthMesh.userData.obstacle = false; // collision-allow-passthrough: walkable entrance terrace plinth

  const bodyEntries = [];
  const trimEntries = [];
  const railingEntries = [];
  const glowEntries = [];
  const flowers = [];

  // 主结构实心墙体（投射干净建筑大影，不接收细碎自阴影条纹）
  const wall = (w, h, d, x, y, z, tint = IVORY) => pushBox(bodyEntries, 'facadeLight', w, h, d, x, y, z, tint);
  // 细薄外立面线脚、阳台板、窗台、窗框、招牌背框与金属饰件（castShadow=false 彻底根除墙面锯齿横条纹阴影！）
  const trimWall = (w, h, d, x, y, z, tint = TRIM_STONE) => pushBox(trimEntries, 'facadeLight', w, h, d, x, y, z, tint);
  const metal = (w, h, d, x, y, z, tint = SLATE_FRAME) => pushBox(trimEntries, 'facadeLight', w, h, d, x, y, z, tint);
  const accent = (w, h, d, x, y, z) => pushBox(trimEntries, 'facadeLight', w, h, d, x, y, z, 0xe3ca94);
  const glass = (w, h, d, x, y, z) => pushBox(trimEntries, 'glassDay', w, h, d, x, y, z);
  const railGlass = (w, h, d, x, y, z) => pushBox(railingEntries, 'balconyGlass', w, h, d, x, y, z);
  const railBar = (w, h, d, x, y, z, tint = SLATE_FRAME) => pushBox(railingEntries, 'facadeDark', w, h, d, x, y, z, tint);

  // 2) 挑高现代轻奢入户大堂门廊（明亮浅灰石材 + 通透落地玻璃门 + 精致雨棚底灯）
  wall(TOWER_W, LOBBY_H, TOWER_D - 2.4, SITE_X, baseY + LOBBY_H * 0.5, SITE_Z - 1.2, LIMESTONE);
  // 大堂内退幕墙玻璃与金属门框
  metal(6.4, 3.85, 0.14, SITE_X, baseY + 1.92, front - 2.38, DARK_BACK);
  glass(5.8, 3.55, 0.08, SITE_X, baseY + 1.82, front - 2.28);
  for (const mx of [-2.95, -1.45, 0, 1.45, 2.95]) {
    metal(0.08, 3.72, 0.14, SITE_X + mx, baseY + 1.86, front - 2.26, SLATE_FRAME);
  }
  metal(6.0, 0.09, 0.14, SITE_X, baseY + 3.68, front - 2.26, SLATE_FRAME);
  // 大堂内部柔和暖光幕墙（夜间自然透出温暖门厅质感，0 动态光源）
  pushBox(glowEntries, 'warmGlow', 5.5, 3.2, 0.04, SITE_X, baseY + 1.82, front - 2.31, 0xffe8bc);

  for (const side of [-1, 1]) {
    // 两侧对称浅米石材塔柱 + 细长竖向格栅装饰
    wall(3.0, LOBBY_H, 2.4, SITE_X + side * (halfW - 1.5), baseY + LOBBY_H * 0.5, front - 1.2, IVORY);
    wall(0.56, LOBBY_H, 0.56, SITE_X + side * 3.55, baseY + LOBBY_H * 0.5, front + 1.65, IVORY);
    accent(0.62, 0.14, 0.62, SITE_X + side * 3.55, baseY + 0.08, front + 1.65);
    accent(0.62, 0.10, 0.62, SITE_X + side * 3.55, baseY + LOBBY_H - 0.58, front + 1.65);

    // 落地玻璃双开门香槟金拉手
    accent(0.055, 0.92, 0.12, SITE_X + side * 0.18, baseY + 1.22, front - 2.16);

    // 门口极简浅灰石材花池 + 层次绿植修剪灌木 + 洋紫荆点缀
    const px = SITE_X + side * 6.0;
    const pz = front + 1.15;
    // 只在原 2.72 × 0.94 m 花池的阶梯绿篱之内种植，保持大堂前坪净空。
    for (let i = 0; i < 7; i++) {
      const wave = Math.sin(i * 3.9 + side);
      flowers.push({
        x: px + .263 * (i - 3), z: pz + .04 * wave, y: baseY + .989,
        yaw: i * 2.4, scale: .94 + .17 * wave, h: .77 + .13 * wave,
      });
      for (const edge of [-1, 1]) {
        flowers.push({
          x: px + .34 * (i - 3), z: pz + edge * .274, y: baseY + .757,
          yaw: i * 1.47 + edge, scale: .83 - .124 * wave, h: .87,
        });
      }
    }
    trimWall(2.6, 0.46, 0.86, px, baseY + 0.23, pz, TRIM_STONE);
    trimWall(2.72, 0.07, 0.94, px, baseY + 0.49, pz, IVORY);
    trimWall(2.34, 0.34, 0.62, px, baseY + 0.68, pz, FOLIAGE_DARK);
    trimWall(1.72, 0.24, 0.44, px, baseY + 0.90, pz, FOLIAGE_BRIGHT);
    trimWall(0.24, 0.14, 0.24, px - side * 0.55, baseY + 0.96, pz + 0.06, 0xf59ec4);
    trimWall(0.22, 0.14, 0.22, px + side * 0.48, baseY + 0.98, pz - 0.04, 0xf9b8d5);
  }

  // 优雅悬挑大堂门廊雨棚 + 香槟金收边 + 底部暖光线性灯带 + 顶部「柳江湾景公寓」高清门楣标牌
  trimWall(9.8, 0.34, 4.7, SITE_X, baseY + 3.92, front - 0.02, IVORY);
  metal(9.86, 0.08, 4.76, SITE_X, baseY + 4.10, front - 0.02, SLATE_FRAME);
  accent(9.74, 0.08, 4.66, SITE_X, baseY + 3.72, front - 0.02);
  pushBox(glowEntries, 'warmGlow', 7.2, 0.03, 0.24, SITE_X, baseY + 3.69, front + 1.28, 0xfff0cc);
  pushBox(glowEntries, 'warmGlow', 7.2, 0.03, 0.24, SITE_X, baseY + 3.69, front - 0.55, 0xfff0cc);
  // 门楣标牌深炭金属背框 + 香槟金包边（高清 PlaneGeometry 标牌独立挂于 front + 2.365，保留完整 UV，0 穿插、0 变黑！）
  const signCenterY = baseY + 4.54;
  metal(5.02, 0.90, 0.14, SITE_X, signCenterY, front + 2.26, SLATE_FRAME);
  accent(5.06, 0.045, 0.16, SITE_X, signCenterY + 0.46, front + 2.27);
  accent(5.06, 0.045, 0.16, SITE_X, signCenterY - 0.46, front + 2.27);
  accent(0.045, 0.94, 0.16, SITE_X - 2.51, signCenterY, front + 2.27);
  accent(0.045, 0.94, 0.16, SITE_X + 2.51, signCenterY, front + 2.27);

  // 3) 塔楼主体结构（与 1802 室同标高、保留 18F 正面江景落地窗开洞）
  const towerBase = baseY + LOBBY_H;
  const occupiedHeight = roomFloorY - towerBase - 0.16;
  wall(TOWER_W, occupiedHeight, TOWER_D, SITE_X, towerBase + occupiedHeight * 0.5, SITE_Z, IVORY);

  const backD = TOWER_D - ROOM_D;
  const wingW = (TOWER_W - ROOM_W) * 0.5;
  wall(TOWER_W, ROOM_H, backD, SITE_X, roomFloorY + ROOM_H * 0.5, back + backD * 0.5, IVORY);
  for (const side of [-1, 1]) {
    wall(wingW, ROOM_H, ROOM_D, SITE_X + side * (halfW - wingW * 0.5), roomFloorY + ROOM_H * 0.5, front - ROOM_D * 0.5, IVORY);
  }

  // 四角竖向象牙石材建筑柱肋，拉出挺拔轻盈的高层比例（不投射锯齿细影）
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      trimWall(0.36, occupiedHeight + ROOM_H + 0.3, 0.36, SITE_X + sx * (halfW - 0.08), towerBase + (occupiedHeight + ROOM_H) * 0.5, SITE_Z + sz * (halfD - 0.08), LIMESTONE);
    }
  }

  // 4) 2F–18F 现代极简江景住宅立面（通透分格落地窗 + 浅色退台玻璃阳台 + 合理分布暖光窗）
  for (let floor = 2; floor <= PLAYER_FLOOR; floor++) {
    const y = towerBase + (floor - 2) * STOREY_H;
    const isPlayerFloor = floor === PLAYER_FLOOR;

    // 整圈精致浅银灰层间挑檐线脚（castShadow=false 防墙面锯齿条纹；18F 严格沉于室内地板下方 2cm，杜绝侵入 1802 地板！）
    if (isPlayerFloor) {
      trimWall(TOWER_W + 0.34, 0.14, TOWER_D + 0.30, SITE_X, roomFloorY - 0.09, SITE_Z, TRIM_STONE);
    } else {
      trimWall(TOWER_W + 0.34, 0.16, TOWER_D + 0.30, SITE_X, y + 0.02, SITE_Z, TRIM_STONE);
    }

    for (const side of [-1, 1]) {
      const bayX = SITE_X + side * (halfW - 1.48);

      // 两侧转角观江落地阳台窗（内凹深灰背底 + 晴空玻璃 + 纤细竖框）
      metal(2.38, 2.52, 0.06, bayX, y + 1.38, front + 0.03, DARK_BACK);
      glass(2.34, 2.48, 0.08, bayX, y + 1.38, front + 0.09);
      metal(0.06, 2.52, 0.12, bayX, y + 1.38, front + 0.11, SLATE_FRAME);
      metal(2.42, 0.07, 0.12, bayX, y + 2.62, front + 0.11, SLATE_FRAME);

      // 轻盈浅象牙白阳台挑板 + 极简低矮反坎 + 透明晴空玻璃护栏 + 细深灰扶手（castShadow=false 彻底杜绝立面锯齿影！）
      trimWall(2.88, 0.18, 1.36, bayX, y + 0.04, front + 0.68, IVORY);
      trimWall(2.86, 0.16, 0.10, bayX, y + 0.20, front + 1.30, LIMESTONE);
      railGlass(2.74, 0.84, 0.05, bayX, y + 0.68, front + 1.30);
      railGlass(0.05, 0.84, 1.24, bayX + side * 1.39, y + 0.68, front + 0.68);
      railGlass(0.05, 0.84, 1.24, bayX - side * 1.39, y + 0.68, front + 0.68);
      railBar(2.86, 0.05, 0.065, bayX, y + 1.12, front + 1.30, SLATE_FRAME);
      railBar(0.06, 0.05, 1.32, bayX + side * 1.39, y + 1.12, front + 0.68, SLATE_FRAME);
      railBar(0.06, 0.05, 1.32, bayX - side * 1.39, y + 1.12, front + 0.68, SLATE_FRAME);
      // 阳台细立柱
      for (const pxOff of [-1.39, 0, 1.39]) {
        railBar(0.045, 0.90, 0.055, bayX + pxOff, y + 0.68, front + 1.30, SLATE_FRAME);
      }

      // 阳台位有机分布的室内暖光（藏于玻璃之后，0 贴片突兀感）
      const hashSide = ((floor * 17 + (side > 0 ? 7 : 3)) % 11);
      if (hashSide < 5 && !isPlayerFloor) {
        const tint = hashSide % 2 === 0 ? 0xffe4b0 : 0xfff0cf;
        pushBox(glowEntries, 'warmGlow', 2.18, 2.26, 0.03, bayX, y + 1.38, front + 0.07, tint);
      }

      // 东西侧立面三列通透竖框窗（无突兀泥块，统一银灰窗台且不投锯齿影）
      const sideX = SITE_X + side * (halfW + 0.04);
      for (let wi = 0; wi < 3; wi++) {
        const dz = (wi - 1) * 3.55;
        metal(0.06, 1.98, 2.30, sideX - side * 0.02, y + 1.62, SITE_Z + dz, DARK_BACK);
        glass(0.08, 1.94, 2.26, sideX + side * 0.02, y + 1.62, SITE_Z + dz);
        metal(0.10, 1.98, 0.06, sideX + side * 0.03, y + 1.62, SITE_Z + dz, SLATE_FRAME);
        metal(0.10, 0.06, 2.32, sideX + side * 0.03, y + 2.60, SITE_Z + dz, SLATE_FRAME);
        trimWall(0.16, 0.11, 2.46, sideX + side * 0.03, y + 0.61, SITE_Z + dz, TRIM_STONE);
        if (((floor * 13 + wi * 5 + (side > 0 ? 2 : 0)) % 9) < 4) {
          pushBox(glowEntries, 'warmGlow', 0.03, 1.78, 2.08, sideX + side * 0.005, y + 1.62, SITE_Z + dz, 0xffe6b6);
        }
      }

      // 北侧（背江面）规范分格窗
      metal(4.35, 1.88, 0.06, SITE_X + side * 4.55, y + 1.60, back - 0.03, DARK_BACK);
      glass(4.30, 1.84, 0.08, SITE_X + side * 4.55, y + 1.60, back - 0.07);
      metal(0.06, 1.88, 0.10, SITE_X + side * 4.55, y + 1.60, back - 0.09, SLATE_FRAME);
      trimWall(4.50, 0.10, 0.16, SITE_X + side * 4.55, y + 0.64, back - 0.08, TRIM_STONE);

      // 中央大跨度全景江景落地窗（非 18F 区域）
      if (!isPlayerFloor) {
        const cx = SITE_X + side * 2.52;
        metal(4.68, 2.38, 0.06, cx, y + 1.54, front + 0.03, DARK_BACK);
        glass(4.62, 2.32, 0.08, cx, y + 1.54, front + 0.08);
        // 纤细三段落地窗竖框 + 横梁
        for (const mOff of [-1.52, 0, 1.52]) {
          metal(0.065, 2.38, 0.11, cx + mOff, y + 1.54, front + 0.11, SLATE_FRAME);
        }
        metal(4.72, 0.065, 0.11, cx, y + 2.71, front + 0.11, SLATE_FRAME);
        metal(4.72, 0.06, 0.11, cx, y + 0.86, front + 0.11, SLATE_FRAME);

        const hashMain = (floor * 19 + (side > 0 ? 5 : 11)) % 10;
        if (hashMain < 5) {
          const tint = hashMain % 2 === 0 ? 0xffe4ae : 0xffeed0;
          pushBox(glowEntries, 'warmGlow', 4.44, 2.14, 0.03, cx, y + 1.54, front + 0.06, tint);
        }
      }
    }

    // 背侧中央楼梯间采光长窗
    metal(1.16, 2.10, 0.06, SITE_X, y + 1.55, back - 0.04, DARK_BACK);
    glass(1.10, 2.04, 0.08, SITE_X, y + 1.55, back - 0.08);
    // 临江中央窗间石材立柱
    if (!isPlayerFloor) {
      trimWall(0.32, STOREY_H - 0.14, 0.24, SITE_X, y + STOREY_H * 0.5, front + 0.06, IVORY);
    }
  }

  // 5) 精致现代建筑冠部（白色悬浮飞翼挑檐 + 极简格栅冠 + 夜间微亮建筑顶冠线；底面严格高于 1802 吊顶 +3cm，castShadow=false 零锯齿影）
  trimWall(TOWER_W + 0.96, 0.34, TOWER_D + 0.96, SITE_X, roofY + 0.06, SITE_Z, IVORY);
  trimWall(TOWER_W + 0.52, 0.10, TOWER_D + 0.52, SITE_X, roofY - 0.10, SITE_Z, TRIM_STONE);
  // 屋顶女儿墙与通透百叶构架
  trimWall(TOWER_W - 0.2, 0.72, 0.22, SITE_X, roofY + 0.58, front - 0.12, IVORY);
  trimWall(TOWER_W - 0.2, 0.72, 0.22, SITE_X, roofY + 0.58, back + 0.12, IVORY);
  trimWall(0.22, 0.72, TOWER_D - 0.2, SITE_X - halfW + 0.12, roofY + 0.58, SITE_Z, IVORY);
  trimWall(0.22, 0.72, TOWER_D - 0.2, SITE_X + halfW - 0.12, roofY + 0.58, SITE_Z, IVORY);

  // 退后隐蔽的浅色电梯机房与深灰百叶屏风 + 冠部悬浮装饰檐
  trimWall(5.4, 2.15, 4.1, SITE_X - 1.8, roofY + 1.25, SITE_Z - 2.1, LIMESTONE);
  metal(5.52, 0.12, 4.22, SITE_X - 1.8, roofY + 2.34, SITE_Z - 2.1, SLATE_FRAME);
  trimWall(5.9, 0.22, 4.6, SITE_X - 1.8, roofY + 2.48, SITE_Z - 2.1, IVORY);
  // 临江天际线建筑冠框（与周边河畔高层天际线相呼应）
  trimWall(TOWER_W + 0.2, 0.24, 0.36, SITE_X, roofY + 1.85, front - 0.32, IVORY);
  for (const px of [-halfW + 0.3, -2.8, 2.8, halfW - 0.3]) {
    trimWall(0.28, 1.65, 0.30, SITE_X + px, roofY + 1.05, front - 0.32, IVORY);
  }
  pushBox(glowEntries, 'warmGlow', TOWER_W - 0.6, 0.08, 0.08, SITE_X, roofY + 1.71, front - 0.12, 0xffe9be);

  // 6) 合并输出 Mesh 并严格打上碰撞契约标签（主体投射建筑地面大影，立面不接收锯齿自影；薄线脚/窗框/阳台板零投影！）
  const exteriorGroup = new THREE.Group();
  exteriorGroup.name = 'PlayerApartment_Exterior';
  exteriorGroup.add(plinthMesh);
  if (cfg?.materials?.createAnimeToonMaterial) {
    mountFlowerSprays(exteriorGroup, cfg.materials, flowers, 'PlayerApartment_PorchBlossoms', .36);
  }

  const coreMeshes = createMergedMeshes(
    bodyEntries,
    { facadeLight: matFacadeLight },
    {
      namePrefix: 'PlayerApartment_Body',
      castShadow: true,
      receiveShadow: false,
    }
  );
  for (const m of coreMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = true;
    exteriorGroup.add(m);
  }

  const trimMats = {
    facadeLight: matFacadeLight,
    glassDay: matGlassDay,
  };
  const trimMeshes = createMergedMeshes(trimEntries, trimMats, {
    namePrefix: 'PlayerApartment_FacadeTrim',
    castShadow: false,
    receiveShadow: false,
  });
  for (const m of trimMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = true;
    if (m.name.includes('glassDay')) {
      m.userData.skipAnimeOutline = true;
    }
    exteriorGroup.add(m);
  }

  // 阳台透明玻璃护栏与细金属扶手（严格标记 obstacle = true + isThinBarrier = true，零锯齿阴影）
  const railMeshes = createMergedMeshes(
    railingEntries,
    { balconyGlass: matBalconyGlass, facadeDark: matFacadeLight },
    {
      namePrefix: 'PlayerApartment_BalconyRail',
      castShadow: false,
      receiveShadow: false,
    }
  );
  for (const m of railMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = true;
    m.userData.isThinBarrier = true;
    if (m.name.includes('balconyGlass')) m.userData.skipAnimeOutline = true;
    exteriorGroup.add(m);
  }

  const glowMeshes = createMergedMeshes(glowEntries, { warmGlow: matWarmGlow }, {
    namePrefix: 'PlayerApartment_NightGlow',
    castShadow: false,
    receiveShadow: false,
  });
  for (const m of glowMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = false; // collision-allow-passthrough: emissive night window glow overlay
    m.userData.skipAnimeOutline = true;
    exteriorGroup.add(m);
  }

  // 独立 PlaneGeometry 高清门楣标牌（完整 [0,1] UV 不被合批剥离，位于金属背框前 +3.5cm，零 Z-fighting、昼夜高亮！）
  const signPlaneGeo = markShared(new THREE.PlaneGeometry(4.84, 0.80));
  const signPlaque = new THREE.Mesh(signPlaneGeo, matSignCanvas);
  signPlaque.name = 'PlayerApartment_SignPlaque';
  signPlaque.position.set(SITE_X, signCenterY, front + 2.365);
  signPlaque.castShadow = false;
  signPlaque.receiveShadow = false;
  signPlaque.userData.walkable = false;
  signPlaque.userData.obstacle = false; // collision-allow-passthrough: overhead canopy signboard face
  signPlaque.userData.skipAnimeOutline = true;
  signPlaque.userData.noOutline = true;
  exteriorGroup.add(signPlaque);

  // 1802 室室外全景落地窗闭合件（带纤细窗框分格，进入室内时自动隐藏）
  const winEntries = [];
  pushBox(winEntries, 'glassDay', ROOM_W - 0.14, ROOM_H - 0.18, 0.08, SITE_X, roomFloorY + ROOM_H * 0.5, front - 0.02);
  for (const mx of [-3.45, -1.15, 1.15, 3.45]) {
    pushBox(winEntries, 'facadeDark', 0.07, ROOM_H - 0.14, 0.12, SITE_X + mx, roomFloorY + ROOM_H * 0.5, front + 0.01, SLATE_FRAME);
  }
  pushBox(winEntries, 'facadeDark', ROOM_W - 0.10, 0.08, 0.12, SITE_X, roomFloorY + ROOM_H - 0.08, front + 0.01, SLATE_FRAME);
  pushBox(winEntries, 'facadeDark', ROOM_W - 0.10, 0.08, 0.12, SITE_X, roomFloorY + 0.08, front + 0.01, SLATE_FRAME);

  const windowGroup = new THREE.Group();
  windowGroup.name = 'Apartment1802_ExteriorWindowGroup';
  const winMeshes = createMergedMeshes(
    winEntries,
    { glassDay: matGlassDay, facadeDark: matFacadeLight },
    { namePrefix: 'Apartment1802_ExteriorGlazing', castShadow: false, receiveShadow: false }
  );
  for (const wm of winMeshes) {
    wm.userData.skipAnimeOutline = true;
    wm.userData.obstacle = false; // collision-allow-passthrough: exterior 18F glazing hidden when indoors
    windowGroup.add(wm);
  }
  exteriorGroup.add(windowGroup);

  return {
    exteriorGroup,
    windowGroup,
    plinthY,
    porchLight,
    matWarmGlow,
    matSignCanvas,
  };
}
