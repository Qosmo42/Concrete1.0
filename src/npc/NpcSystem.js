import * as THREE from 'three';
import { createStreetResidents } from './StreetResidents.js';
import { rhythmAt } from '../game/CityRhythm.js';
import {
  STREET_NPC_ARCHETYPES,
  NPC_CHAT_PAIRS,
  NPC_VEHICLE_BUMP_LINES,
  NPC_NEAR_MISS_LINES,
  NPC_SCOOTER_NEAR_MISS_LINES,
  NPC_HORN_WITTY_LINES,
  NPC_FOOT_BUMP_LINES,
  SHOWSTOPPER_VEHICLE_IDS,
  NPC_LUXURY_CAR_LINES,
  NPC_EMOTE_REACT_LINES,
  NPC_UMBRELLA_THANK_LINES,
  NPC_ATTRACTION_LINES,
} from './NpcCatalog.js';
import { AVATAR_HEIGHT, createStreetAvatar } from '../player/StreetAvatar.js';
import { EMOTES } from '../player/Emotes.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { clampRoadWidth } from '../map/layers/RoadNetworkLayer.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../map/MapTextureUtils.js';

/**
 * 柳州街头活态零弹窗 NPC 生态系统（NpcSystem；9 大地标打卡 NPC 已下线）
 *
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md 与 collision-contract / art-style-contract：
 * - 流式对象池 + 按 lookKey 复用 Avatar 零运行期 GC + `skipPlanarReflection = true`
 * - 严格禁入柏油机动车道（!checkOnAsphalt(nx, nz, 0.35)）+ 真实斑马线过街状态机
 * - 接入 Emotes.js 程序化动作与 3D 手持道具（手机/螺蛳粉碗筷/伸懒腰/比耶/挥手/鼓掌）
 * - ~32% 双人结伴（路边聊天对白 / 并肩散步）、72% 透明日漫伞 + 28% 无伞遮头快走
 * - 6 态天气 × 24h 时段权重 + 彩虹抬头打卡 + KeyO 午夜异世界纯净隐身
 * - 双向玩家动作响应 + 拍照比耶 + 酷车围观 + 零弹窗 F 键即时互动
 */

const SPAWN_MIN_R = 11;
const SPAWN_MAX_R = 82;
const LOD0_MAX_R = 35;
const LOD1_MAX_R = 95;
const DESPAWN_R = 120;

const LANDMARK_ACTIVATE_R = 140;
const LANDMARK_HIDE_R = 155;
const LANDMARK_LABEL_R = 16;
const LANDMARK_GREET_ENTER_R = 9.0;
const LANDMARK_GREET_RESET_R = 14.5;
const LANDMARK_GREET_DURATION = 2.2;

const RAIN_THRESHOLD = 0.15;
const UMBRELLA_SHARE_RAIN_THRESHOLD = 0.35;
const GROUND_SAMPLE_INTERVAL = 0.42;
const LOD0_OBSTACLE_INTERVAL = 0.18;
const LOD1_ANIM_INTERVAL = 1 / 12;
const HORN_RADIUS = 11;
const BARK_MAX_DIST = 24;
const MAX_BARK_BUBBLES = 6;
const MAX_AMBIENT_BARKS = 2;
const CAR_ADMIRE_COOLDOWN = 16.0;
const SHOWSTOPPER_ADMIRE_COOLDOWN = 10.5;
const SHOWSTOPPER_ADMIRE_RADIUS = 10.0;
const BUMP_BARK_COOLDOWN = 5.0;
const FOOT_BUMP_COOLDOWN = 5.0;
const HORN_NPC_COOLDOWN = 3.2;
const UMBRELLA_THANK_COOLDOWN = 28.0;
const NPC_ADMIRE_SELF_COOLDOWN = 24.0;
const ATTRACTION_DEFAULT_RADIUS = 24.0;
const ATTRACTION_MIN_STAND = 2.4;
const ATTRACTION_MAX_STAND = 4.2;
const ATTRACTION_MAX_CROWD = 5;
const RAINBOW_DEFAULT_YAW = -0.65;

const SHOWSTOPPER_VEHICLE_SET = new Set(SHOWSTOPPER_VEHICLE_IDS || []);
const TWO_WHEELER_ID_SET = new Set(['ninebot', 'ebike', 'vespa', 'ninjah2', 'kaneda', 'scooter', 'moto', 'bike']);

// 克隆去除系统 Emoji bubble 字段的 NPC 专用 Emote 表（保留完整骨骼 pose / face / 3D props）
const EMOTE_MAP = new Map();
if (Array.isArray(EMOTES)) {
  for (let i = 0; i < EMOTES.length; i++) {
    const def = EMOTES[i];
    if (def && def.id) {
      EMOTE_MAP.set(def.id, { ...def, bubble: null });
    }
  }
}

const SIDEWALK_CELL_SIZE = 60;
const CROSSWALK_CELL_SIZE = 40;
const ASPHALT_CELL_SIZE = 40;
const SIDEWALK_ROAD_KINDS = new Set(['primary', 'secondary', 'residential', 'footway']);
const MOTORIZED_ROAD_KINDS = new Set(['motorway', 'primary', 'secondary', 'residential', 'service']);

const ROLE_TAG_COLORS = Object.freeze({
  landmark: '#d99a26',
  taxi: '#1ea87c',
  merchant: '#e07b24',
  customer: '#2b8ec9',
});

// ---------- 模块级共享日漫半透明雨伞原型（8 瓣弧形伞面 + 细柄，78 tris <= 140 tris） ----------
const UMBRELLA_CACHE = new Map();
const UMBRELLA_MAT_CACHE = new Map();
const UMBRELLA_COLORS = Object.freeze([0xbce4ff, 0xf2b5c8, 0x7cb8ad, 0xf2d994, 0xc9c2eb]);

function getSharedUmbrellaGeometry() {
  return getOrCreateCached(UMBRELLA_CACHE, 'liuzhou_umbrella_anime_v4', () => {
    // 8 瓣曲面弧形伞面（3 层纬环 × 8 瓣 = 48 tris，经典新海诚半透明乙烯基廓形）
    const profile = [
      new THREE.Vector2(0.012, 1.075),
      new THREE.Vector2(0.24, 1.045),
      new THREE.Vector2(0.43, 0.968),
      new THREE.Vector2(0.535, 0.875),
    ];
    const canopy = new THREE.LatheGeometry(profile, 8);
    const cPos = canopy.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const px = cPos.getX(i);
      const py = cPos.getY(i);
      const pz = cPos.getZ(i);
      if (Math.hypot(px, pz) > 0.48) {
        const ang = Math.atan2(pz, px);
        cPos.setY(i, py + Math.abs(Math.sin(ang * 4.0)) * 0.014);
      }
    }
    canopy.computeVertexNormals();

    const shaft = new THREE.CylinderGeometry(0.008, 0.0085, 0.98, 6, 1, true);
    shaft.translate(0, 0.56, 0);

    const tip = new THREE.ConeGeometry(0.013, 0.044, 6, 1, true);
    tip.translate(0, 1.10, 0);

    const grip = new THREE.CylinderGeometry(0.013, 0.013, 0.11, 6, 1, true);
    grip.translate(0, 0.02, 0);

    const merged = mergeWithVertexColors(
      [
        { geo: canopy, color: 0xffffff, disposeSource: true },
        { geo: shaft, color: 0x3b444e, disposeSource: true },
        { geo: tip, color: 0xc29356, disposeSource: true },
        { geo: grip, color: 0xb8894c, disposeSource: true },
      ],
      { name: 'SharedNpcUmbrellaAnime' }
    );
    return markShared(merged);
  });
}

function getSharedUmbrellaMaterial(colorIndex, materials) {
  const idx = ((colorIndex % UMBRELLA_COLORS.length) + UMBRELLA_COLORS.length) % UMBRELLA_COLORS.length;
  const hex = UMBRELLA_COLORS[idx];
  const key = `${hex}_${materials ? 'lib' : 'std'}_v4`;
  return getOrCreateCached(UMBRELLA_MAT_CACHE, key, () => {
    const isClayInit = materials?.mode === 'clay';
    const mat = new THREE.MeshToonMaterial({
      color: isClayInit ? 0xded9cf : hex,
      vertexColors: !isClayInit,
      gradientMap: getAnimeToonGradient('crisp3'),
      transparent: !isClayInit,
      opacity: isClayInit ? 1.0 : 0.84,
      side: THREE.DoubleSide,
    });
    mat.userData = { isAnimeGlass: true };
    if (materials && typeof materials.onModeChange === 'function') {
      materials.onModeChange((mode) => {
        const isClay = mode === 'clay';
        mat.vertexColors = !isClay;
        mat.color.setHex(isClay ? 0xded9cf : hex);
        mat.transparent = !isClay;
        mat.opacity = isClay ? 1.0 : 0.84;
        mat.needsUpdate = true;
      });
    }
    return markShared(mat);
  });
}

function attachSharedUmbrella(avatar, colorIndex, materials) {
  const geo = getSharedUmbrellaGeometry();
  const mat = getSharedUmbrellaMaterial(colorIndex, materials);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'NpcUmbrella';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  mesh.userData.isAnimeGlass = true;
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: npc handheld umbrella
  const rig = avatar?.userData?.rig;
  if (rig?.armR?.hand) {
    mesh.position.set(0.03, 0.02, 0.02);
    mesh.rotation.set(Math.PI * 0.5 - 0.04, 0, 0);
    rig.armR.hand.add(mesh);
  } else {
    mesh.position.set(-0.20, 1.32, 0.14);
    avatar.add(mesh);
  }
  return mesh;
}

// ---------- 日漫/吉卜力手绘纸感交互气泡 & 极简奶白头顶纸签（零系统 Emoji） ----------
function drawRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawMangaSpeechBubblePath(ctx, x, y, w, h, r, tailCx, tailW, tailH) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  const txL = Math.max(x + rr + 6, tailCx - tailW * 0.5);
  const txR = Math.min(x + w - rr - 6, tailCx + tailW * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(txR, y + h);
  ctx.lineTo(tailCx - 3, y + h + tailH);
  ctx.lineTo(txL, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function createBarkBubblePool(parentGroup, count = MAX_BARK_BUBBLES) {
  const pool = [];
  const BASE_W = 1.56;
  const BASE_H = 0.39;
  const BARK_W = 512;
  const BARK_H = 122;
  for (let i = 0; i < count; i++) {
    let canvas = null;
    let ctx = null;
    let texture = null;
    const surf = createScaledCanvas2D(BARK_W, BARK_H, { minSize: 60 });
    if (surf) {
      canvas = surf.canvas;
      ctx = surf.ctx;
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      // 动态对白气泡需重复重绘，必须 keepCanvas: true 且关闭 mipmap 省重建开销
      optimizeStaticCanvasTexture(texture, { keepCanvas: true, generateMipmaps: false });
    }
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      opacity: 1,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.name = `NpcBarkBubble_${i}`;
    sprite.scale.set(BASE_W, BASE_H, 1);
    sprite.renderOrder = 7;
    sprite.visible = false;
    sprite.userData.skipAnimeOutline = true;
    parentGroup.add(sprite);
    pool.push({
      sprite,
      canvas,
      ctx,
      texture,
      mat,
      ownerId: null,
      text: '',
      timer: 0,
      duration: 0,
      age: 0,
      priority: false,
      baseW: BASE_W,
      baseH: BASE_H,
      worldYOffset: AVATAR_HEIGHT + 0.28,
    });
  }

  function renderText(slot, text, isHorn = false) {
    if (!slot.ctx || !slot.canvas || !slot.texture) return;
    if (slot.text === text && slot.isHorn === isHorn) return;
    slot.text = text;
    slot.isHorn = isHorn;
    const ctx = slot.ctx;
    const w = BARK_W;
    const h = BARK_H;
    ctx.clearRect(0, 0, w, h);

    const safeText = Array.from(String(text || '')).slice(0, 32).join('');
    const two = safeText.length > 16;
    const cut = two ? Math.ceil(safeText.length/2) : safeText.length;
    const first = safeText.slice(0,cut);
    const last = safeText.slice(cut);
    ctx.font = '600 26px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
    const textW = Math.min(480, Math.max(136, Math.max(ctx.measureText(first).width,ctx.measureText(last).width) + 48));
    const bx = (w - textW) * 0.5;
    const by = two ? 4 : 12;
    const bh = two ? 87 : 72;

    // 极淡暖灰漫画底影
    drawMangaSpeechBubblePath(ctx, bx + 4, by + 5, textW, bh, 24, w * 0.5, 20, 16);
    ctx.fillStyle = 'rgba(28, 38, 46, 0.14)';
    ctx.fill();

    // 清透奶白纸感漫画气泡 + 细腻炭墨描边
    drawMangaSpeechBubblePath(ctx, bx, by, textW, bh, 24, w * 0.5, 20, 16);
    ctx.fillStyle = isHorn ? 'rgba(255, 246, 232, 0.97)' : 'rgba(255, 253, 246, 0.96)';
    ctx.fill();
    ctx.lineWidth = 4.2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isHorn ? '#9e3e22' : '#243038';
    ctx.stroke();

    // 深炭墨清晰字体
    ctx.fillStyle = isHorn ? '#6a2612' : '#1e272e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(first, w*.5, by+bh*.5+(two?-15:1), textW-34);
    if(two)ctx.fillText(last, w*.5, by+bh*.5+16, textW-34);

    slot.texture.needsUpdate = true;
  }

  function show(ownerId, text, x, y, z, duration = 3.2, isHornOrOpts = false) {
    if (!text) return false;
    const isHorn = typeof isHornOrOpts === 'object' ? Boolean(isHornOrOpts?.isHorn) : Boolean(isHornOrOpts);
    const priority = typeof isHornOrOpts === 'object' ? Boolean(isHornOrOpts?.priority || isHorn) : isHorn;

    let target = pool.find((b) => b.ownerId === ownerId && b.timer > 0);
    if (!target) {
      if (!priority) {
        let ambientCount = 0;
        for (let i = 0; i < pool.length; i++) {
          if (pool[i].timer > 0 && !pool[i].priority) ambientCount++;
        }
        if (ambientCount >= MAX_AMBIENT_BARKS) return false;
      }
      target = pool.find((b) => b.timer <= 0);
    }
    if (!target && priority) {
      // 互动/双人回复/鸣笛优先占用最早快结束的环境气泡槽位
      target = pool.reduce((best, cur) => {
        if (!best) return cur;
        if (!cur.priority && best.priority) return cur;
        if (cur.priority === best.priority && cur.timer < best.timer) return cur;
        return best;
      }, null);
    }
    if (!target) return false;
    target.ownerId = ownerId;
    target.timer = duration;
    target.duration = duration;
    target.age = 0;
    target.priority = priority;
    renderText(target, text, isHorn);
    target.sprite.position.set(x, y + target.worldYOffset, z);
    target.sprite.scale.set(target.baseW * 0.72, target.baseH * 0.72, 1);
    target.mat.opacity = 0.01;
    target.sprite.visible = true;
    return true;
  }

  function hasActive(ownerId) {
    if (!ownerId) return false;
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].ownerId === ownerId && pool[i].timer > 0 && pool[i].sprite.visible) {
        return true;
      }
    }
    return false;
  }

  function hideOwner(ownerId) {
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].ownerId === ownerId) {
        pool[i].timer = 0;
        pool[i].ownerId = null;
        pool[i].sprite.visible = false;
      }
    }
  }

  function hideAll() {
    for (let i = 0; i < pool.length; i++) {
      pool[i].timer = 0;
      pool[i].ownerId = null;
      pool[i].sprite.visible = false;
    }
  }

  function dispose() {
    for (let i = 0; i < pool.length; i++) {
      const b = pool[i];
      if (b.sprite.parent) b.sprite.parent.remove(b.sprite);
      if (b.texture) b.texture.dispose();
      if (b.mat) b.mat.dispose();
    }
    pool.length = 0;
  }

  return { pool, show, hasActive, hideOwner, hideAll, dispose };
}

// ---------- 机动车道柏油占地兜底空间索引（若未传 roadNetwork.userData.isOnAsphalt） ----------
function distPointToSeg2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 1e-8 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}

function buildFallbackAsphaltChecker(geometryData) {
  const roads = Array.isArray(geometryData?.roads) ? geometryData.roads : [];
  if (roads.length === 0) return () => false;

  const grid = new Map();
  const segs = [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r || r.bridge || r.tunnel) continue;
    if (!MOTORIZED_ROAD_KINDS.has(r.kind)) continue;
    const path = r.path;
    if (!Array.isArray(path) || path.length < 2) continue;
    const halfW = clampRoadWidth(r.width, r.kind) * 0.5;
    for (let k = 0; k < path.length - 1; k++) {
      const a = path[k];
      const b = path[k + 1];
      if (!a || !b || !Number.isFinite(a[0]) || !Number.isFinite(b[0])) continue;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.2) continue;
      const seg = { ax: a[0], az: a[1], bx: b[0], bz: b[1], halfW };
      const id = segs.length;
      segs.push(seg);
      const pad = halfW + 2.0;
      const gx0 = Math.floor((Math.min(a[0], b[0]) - pad) / ASPHALT_CELL_SIZE);
      const gx1 = Math.floor((Math.max(a[0], b[0]) + pad) / ASPHALT_CELL_SIZE);
      const gz0 = Math.floor((Math.min(a[1], b[1]) - pad) / ASPHALT_CELL_SIZE);
      const gz1 = Math.floor((Math.max(a[1], b[1]) + pad) / ASPHALT_CELL_SIZE);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const key = `${gx},${gz}`;
          let list = grid.get(key);
          if (!list) {
            list = [];
            grid.set(key, list);
          }
          list.push(id);
        }
      }
    }
  }
  const visited = new Int32Array(segs.length);
  let stamp = 0;

  return function fallbackIsOnAsphalt(x, z, margin = 0.25) {
    stamp = (stamp + 1) | 0;
    if (stamp <= 0) {
      visited.fill(0);
      stamp = 1;
    }
    const gx0 = Math.floor(x / ASPHALT_CELL_SIZE);
    const gz0 = Math.floor(z / ASPHALT_CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(`${gx0 + dx},${gz0 + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const id = list[i];
          if (visited[id] === stamp) continue;
          visited[id] = stamp;
          const s = segs[id];
          if (distPointToSeg2D(x, z, s.ax, s.az, s.bx, s.bz) < s.halfW + margin) {
            return true;
          }
        }
      }
    }
    return false;
  };
}

// ---------- 斑马线空间网格索引（供 NPC 在真实斑马线端头停步礼让并笔直过街） ----------
function buildCrosswalkIndex(crosswalks) {
  const grid = new Map();
  const list = [];
  if (!Array.isArray(crosswalks) || crosswalks.length === 0) {
    return { total: 0, queryNear: () => [] };
  }
  for (let i = 0; i < crosswalks.length; i++) {
    const raw = crosswalks[i];
    if (!raw || !Number.isFinite(raw.x) || !Number.isFinite(raw.z)) continue;
    if (!Number.isFinite(raw.rx) || !Number.isFinite(raw.rz) || !Number.isFinite(raw.halfW)) continue;
    const rl = Math.hypot(raw.rx, raw.rz);
    if (rl < 1e-4) continue;
    const rx = raw.rx / rl;
    const rz = raw.rz / rl;
    const endOff = raw.halfW + 1.35;
    const item = {
      id: i,
      x: raw.x,
      z: raw.z,
      ux: Number.isFinite(raw.ux) ? raw.ux : -rz,
      uz: Number.isFinite(raw.uz) ? raw.uz : rx,
      rx,
      rz,
      halfW: raw.halfW,
      roadWidth: Number.isFinite(raw.roadWidth) ? raw.roadWidth : raw.halfW * 2,
      endNegX: raw.x - rx * endOff,
      endNegZ: raw.z - rz * endOff,
      endPosX: raw.x + rx * endOff,
      endPosZ: raw.z + rz * endOff,
    };
    list.push(item);
    const gx = Math.floor(item.x / CROSSWALK_CELL_SIZE);
    const gz = Math.floor(item.z / CROSSWALK_CELL_SIZE);
    const key = `${gx},${gz}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(item);
  }

  function queryNear(x, z) {
    const out = [];
    const gx0 = Math.floor(x / CROSSWALK_CELL_SIZE);
    const gz0 = Math.floor(z / CROSSWALK_CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(`${gx0 + dx},${gz0 + dz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
      }
    }
    return out;
  }

  return { total: list.length, queryNear };
}

// ---------- 人行道走廊空间索引构建器（60m 网格，支持沿真实人行道定向巡航） ----------
function buildSidewalkCorridorIndex(geometryData) {
  const roads = Array.isArray(geometryData?.roads) ? geometryData.roads : [];
  const grid = new Map();
  const polylines = [];
  let segTotal = 0;

  if (roads.length === 0) {
    return { grid, polylines, segTotal, queryAround: () => [], findNearestSegment: () => null };
  }

  const addSegToGrid = (seg) => {
    const minCx = Math.floor(Math.min(seg.ax, seg.bx) / SIDEWALK_CELL_SIZE);
    const maxCx = Math.floor(Math.max(seg.ax, seg.bx) / SIDEWALK_CELL_SIZE);
    const minCz = Math.floor(Math.min(seg.az, seg.bz) / SIDEWALK_CELL_SIZE);
    const maxCz = Math.floor(Math.max(seg.az, seg.bz) / SIDEWALK_CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(seg);
      }
    }
  };

  const pushPolyline = (pts, outwardNormals, roadKind, isFootway) => {
    if (pts.length < 2) return;
    const poly = { id: polylines.length, roadKind, isFootway, segs: [] };
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (!Number.isFinite(len) || len < 2.2) continue;
      const tx = dx / len;
      const tz = dz / len;
      const nA = outwardNormals[i];
      const nB = outwardNormals[i + 1];
      let nx = (nA[0] + nB[0]) * 0.5;
      let nz = (nA[1] + nB[1]) * 0.5;
      const nl = Math.hypot(nx, nz);
      if (nl > 1e-4) {
        nx /= nl;
        nz /= nl;
      } else {
        nx = -tz;
        nz = tx;
      }
      const seg = {
        ax,
        az,
        bx,
        bz,
        mx: (ax + bx) * 0.5,
        mz: (az + bz) * 0.5,
        len,
        tx,
        tz,
        nx,
        nz,
        poly,
        segIdx: poly.segs.length,
        isFootway,
        roadKind,
      };
      poly.segs.push(seg);
      addSegToGrid(seg);
      segTotal++;
    }
    if (poly.segs.length > 0) polylines.push(poly);
  };

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const r = roads[rIdx];
    if (!r || r.tunnel || r.bridge) continue;
    if (!SIDEWALK_ROAD_KINDS.has(r.kind)) continue;
    const path = r.path;
    if (!Array.isArray(path) || path.length < 2) continue;

    const clean = [];
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      if (clean.length > 0) {
        const prev = clean[clean.length - 1];
        if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 0.8) continue;
      }
      clean.push([p[0], p[1]]);
    }
    if (clean.length < 2) continue;

    const normals = [];
    for (let i = 0; i < clean.length; i++) {
      let tx = 0;
      let tz = 0;
      if (i > 0) {
        const dx = clean[i][0] - clean[i - 1][0];
        const dz = clean[i][1] - clean[i - 1][1];
        const l = Math.hypot(dx, dz) || 1;
        tx += dx / l;
        tz += dz / l;
      }
      if (i < clean.length - 1) {
        const dx = clean[i + 1][0] - clean[i][0];
        const dz = clean[i + 1][1] - clean[i][1];
        const l = Math.hypot(dx, dz) || 1;
        tx += dx / l;
        tz += dz / l;
      }
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      normals.push([tz, -tx]);
    }

    if (r.kind === 'footway') {
      pushPolyline(clean, normals, r.kind, true);
    } else {
      const roadW = clampRoadWidth(r.width, r.kind);
      const offset = roadW * 0.5 + 1.35;
      for (const side of [-1, 1]) {
        const sidePts = [];
        const sideNrms = [];
        for (let i = 0; i < clean.length; i++) {
          const nx = normals[i][0] * side;
          const nz = normals[i][1] * side;
          sidePts.push([clean[i][0] + nx * offset, clean[i][1] + nz * offset]);
          sideNrms.push([nx, nz]);
        }
        pushPolyline(sidePts, sideNrms, r.kind, false);
      }
    }
  }

  function queryAround(px, pz, radius) {
    const out = [];
    const rCells = Math.ceil(radius / SIDEWALK_CELL_SIZE);
    const cx0 = Math.floor(px / SIDEWALK_CELL_SIZE);
    const cz0 = Math.floor(pz / SIDEWALK_CELL_SIZE);
    const seen = new Set();
    for (let dx = -rCells; dx <= rCells; dx++) {
      for (let dz = -rCells; dz <= rCells; dz++) {
        const bucket = grid.get(`${cx0 + dx},${cz0 + dz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const seg = bucket[i];
          if (seen.has(seg)) continue;
          seen.add(seg);
          out.push(seg);
        }
      }
    }
    return out;
  }

  function findNearestSegment(x, z, maxDist = 8.0) {
    const segs = queryAround(x, z, maxDist + 10);
    let best = null;
    let bestD = maxDist;
    let bestT = 0.5;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      const lenSq = dx * dx + dz * dz;
      let t = lenSq > 1e-8 ? ((x - s.ax) * dx + (z - s.az) * dz) / lenSq : 0.5;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = s.ax + dx * t;
      const pz = s.az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) {
        bestD = d;
        best = s;
        bestT = t;
      }
    }
    return best ? { seg: best, t: bestT } : null;
  }

  return { grid, polylines, segTotal, queryAround, findNearestSegment };
}

// ---------- 辅助数学与安全工具 ----------
const TWO_PI = Math.PI * 2;
const EMPTY_UPDATE_OPTIONS = Object.freeze({});
const NO_SYNC_FLUSH_OPTS = Object.freeze({ allowSyncFlush: false });

function isEmptyPlainObject(obj) {
  for (const _k in obj) return false;
  return true;
}

function normalizeAngle(a) {
  if (!Number.isFinite(a)) return 0;
  return (((a + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI - Math.PI;
}

function lerpAngle(cur, target, t) {
  const diff = normalizeAngle(target - cur);
  return cur + diff * Math.min(1, Math.max(0, t));
}

function pickRandom(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function setAvatarLodSafe(avatar, level) {
  if (!avatar) return;
  const lv = level >= 1 ? 1 : 0;
  if (typeof avatar.userData?.setLod === 'function') {
    avatar.userData.setLod(lv);
  } else if (typeof avatar.userData?.setLOD === 'function') {
    avatar.userData.setLOD(lv === 1 ? 'lod1' : 'lod0');
  } else if (typeof avatar.setLod === 'function') {
    avatar.setLod(lv);
  }
}

function applyUmbrellaArmPose(avatar, rainActive, wavePhase = 0, isHailing = false) {
  const rig = avatar?.userData?.rig;
  if (!rig) return;
  if (rainActive && rig.armR) {
    rig.armR.shoulder.rotation.set(-0.72, 0, -0.06);
    rig.armR.elbow.rotation.set(-0.85, 0, 0);
    rig.armR.hand.rotation.set(0, 0, 0.06);
  }
  if (isHailing) {
    const arm = rainActive ? rig.armL : rig.armR;
    const side = rainActive ? 1 : -1;
    if (arm) {
      arm.shoulder.rotation.set(-2.35, 0, side * (0.28 + Math.sin(wavePhase * 6.5) * 0.22));
      arm.elbow.rotation.set(-0.42, 0, 0);
      arm.hand.rotation.set(0, 0, 0);
    }
  }
}

function applyShieldHeadPose(avatar, phase = 0) {
  const rig = avatar?.userData?.rig;
  if (!rig) return;
  if (rig.armR) {
    rig.armR.shoulder.rotation.set(-2.15 + Math.sin(phase * 5.0) * 0.06, 0.25, -0.45);
    rig.armR.elbow.rotation.set(-1.35, 0, 0.25);
    rig.armR.hand.rotation.set(0, 0, 0.2);
  }
  if (rig.neck) {
    rig.neck.rotation.x = Math.max(rig.neck.rotation.x, 0.16);
  }
}

function makeNpcEmote(emoteId, duration = null) {
  const def = EMOTE_MAP.get(emoteId);
  if (!def) return null;
  const dur = Number.isFinite(duration) && duration > 0 ? duration : (def.duration || 4.0);
  return {
    id: emoteId,
    def,
    t: 0,
    w: 0,
    dur,
    loop: Boolean(def.loop) && !duration,
  };
}

function stepNpcEmote(em, dt) {
  if (!em) return null;
  em.t += dt;
  const fadeIn = Math.min(1, em.t / 0.22);
  if (em.loop) {
    em.w = fadeIn;
    return em;
  }
  const rem = em.dur - em.t;
  if (rem <= 0) return null;
  const fadeOut = Math.min(1, rem / 0.25);
  em.w = Math.max(0.01, Math.min(fadeIn, fadeOut));
  return em;
}

/**
 * 创建柳州街头 NPC + 9 大地标打卡 NPC + 任务路边乘客/老板/顾客系统
 */
export function createNpcSystem({
  scene,
  materials = null,
  mapCtx = null,
  collision = null,
  obstacleGrid = null,
  geometryData = null,
  crosswalks = null,
  isOnAsphalt = null,
  maxDynamic = 28,
} = {}) {
  const safeMaxDynamic = Math.max(4, Math.min(36, Math.floor(Number(maxDynamic) || 28)));
  const npcGroup = new THREE.Group();
  npcGroup.name = 'LiuzhouNpcSystem';
  npcGroup.userData.skipPlanarReflection = true;
  if (scene) scene.add(npcGroup);
  // 里世界收起普通路人。已经接单的顾客仍是场景交互对象，不能连同街景一起隐藏。
  const tradeRoot = new THREE.Group();
  tradeRoot.name = 'LiuzhouTradeCustomers';
  tradeRoot.userData.skipPlanarReflection = true;
  scene?.add(tradeRoot);

  const barkPool = createBarkBubblePool(npcGroup, MAX_BARK_BUBBLES);
  const sidewalkIndex = buildSidewalkCorridorIndex(geometryData);
  const crosswalkIndex = buildCrosswalkIndex(crosswalks);
  const asphaltFn = typeof isOnAsphalt === 'function' ? isOnAsphalt : buildFallbackAsphaltChecker(geometryData);

  function checkOnAsphalt(x, z, margin = 0.35) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    try {
      return Boolean(asphaltFn(x, z, margin));
    } catch {
      return false;
    }
  }

  // 复用的 Avatar 闲置池（按 archetypeId:lookIdx 分类 + 全局 LRU 上限 18 具防显存/骨架膨胀）
  const freeAvatarPool = new Map();
  const freeAvatarLru = new Map(); // entry -> lookKey（按最久未使用顺序淘汰）
  const MAX_FREE_PER_KEY = 4;
  const MAX_TOTAL_FREE = 18;

  // 状态变量
  let poolCap = safeMaxDynamic;
  let residentsInView = 0, crowdLimit = safeMaxDynamic;
  const residents = materials && mapCtx && collision && obstacleGrid ? createStreetResidents({
    parent: npcGroup, tradeRoot, makeSpeech: () => createBarkBubblePool(tradeRoot, 1),
    lib: materials, mapCtx, collision, obstacleGrid,
    acquire: acquireAvatar, release: releaseAvatar, sync: syncNpcCollider, umbrellaPose: applyUmbrellaArmPose,
    isAsphalt: checkOnAsphalt,
  }) : null;
  let dynamicSpawnCooldown = 0;
  let rainIntensity = 0;
  let curWeatherId = 'clear';
  let curTimeOfDay = 'day';
  let curHour = 11.0;
  let isIndoors = false;
  let isOtherworld = false;
  let nextSlotUid = 1;
  let barkCooldown = 2.0;
  let carAdmireCooldown = 0;
  let attractScanTimer = 0;
  let lastPlayerHeading = 0;
  let lastPlayerVehicleId = null;
  let disposed = false;

  // 摆摊 / 街头卖艺真实客流吸引点表
  const attractionPoints = new Map();

  // 复用的热循环零分配暂存缓冲
  const _tmpWorldPos = new THREE.Vector3();
  const _pushCand0 = { x: 0, z: 0 };
  const _pushCand1 = { x: 0, z: 0 };
  const _pushCands = [_pushCand0, _pushCand1];
  const _fallbackObb = { cx: 0, cz: 0, halfW: 0.95, halfL: 2.15, yaw: 0 };
  const _admireCands = [];
  const _barkCandidates = [];
  const _hornHits = [];
  const _emoteHits = [];
  const _attractCandidates = [];

  // ---------- 地面高度与安全干地判定 ----------
  function isWaterPoint(x, z) {
    if (mapCtx && typeof mapCtx.isPointInWater === 'function' && mapCtx.isPointInWater(x, z)) {
      return true;
    }
    if (collision && typeof collision.isInWater === 'function' && collision.isInWater(x, z)) {
      return true;
    }
    return false;
  }

  function isInsideBuilding(x, z) {
    if (collision && typeof collision.isPointInsideAnyBuilding === 'function') {
      try {
        return Boolean(collision.isPointInsideAnyBuilding(x, z));
      } catch {
        return false;
      }
    }
    return false;
  }

  function sampleGroundY(x, z, refY = null) {
    if (collision && typeof collision.sampleWalkableY === 'function') {
      const res = collision.sampleWalkableY(x, z, Number.isFinite(refY) ? refY : null, {
        stepUp: 1.35,
      });
      if (res) {
        if (res.inWaterBlocked) return { ok: false, y: 0 };
        if (Number.isFinite(res.y)) return { ok: true, y: res.y };
      }
    }
    if (collision && typeof collision.getGroundY === 'function') {
      const y = collision.getGroundY(x, z, refY);
      if (Number.isFinite(y)) return { ok: true, y };
    }
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return { ok: true, y };
    }
    return { ok: true, y: 0 };
  }

  const registeredNpcColliderIds = new Set();

  function clearNpcColliders() {
    if (!collision || typeof collision.removeDynamicCircle !== 'function') return;
    for (const id of registeredNpcColliderIds) {
      collision.removeDynamicCircle(id);
    }
    registeredNpcColliderIds.clear();
  }

  function pushOutOfVehicleOBB(nx, nz, obb, pad = 0.48) {
    if (!obb) return null;
    const dx = nx - obb.cx;
    const dz = nz - obb.cz;
    const cos = Math.cos(obb.yaw || 0);
    const sin = Math.sin(obb.yaw || 0);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const hw = (obb.halfW || 0.9) + pad;
    const hl = (obb.halfL || 2.1) + pad;
    if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) return null;
    const penX = hw - Math.abs(lx);
    const penZ = hl - Math.abs(lz);
    const sideSign = lx >= 0 ? 1 : -1;
    const endSign = lz >= 0 ? 1 : -1;
    if (penX <= penZ * 1.35) {
      const nlx1 = sideSign * (hw + 0.1);
      const nlx2 = -sideSign * (hw + 0.1);
      _pushCand0.x = obb.cx + nlx1 * cos + lz * sin;
      _pushCand0.z = obb.cz - nlx1 * sin + lz * cos;
      _pushCand1.x = obb.cx + nlx2 * cos + lz * sin;
      _pushCand1.z = obb.cz - nlx2 * sin + lz * cos;
    } else {
      const nlz1 = endSign * (hl + 0.1);
      const nlx1 = sideSign * (hw + 0.1);
      _pushCand0.x = obb.cx + lx * cos + nlz1 * sin;
      _pushCand0.z = obb.cz - lx * sin + nlz1 * cos;
      _pushCand1.x = obb.cx + nlx1 * cos + lz * sin;
      _pushCand1.z = obb.cz - nlx1 * sin + lz * cos;
    }
    return _pushCands;
  }

  const NPC_DYN_IGNORE_OPTS = Object.freeze({ ignoreDynamicTag: 'npc' });
  const _stepBlockedOut = { blocked: false, hitAsphalt: false, x: 0, z: 0, y: 0 };
  const nextColliderIds = new Set();

  function syncNpcCollider(cid, cx, cy, cz) {
    if (!collision || typeof collision.setDynamicCircle !== 'function') return;
    nextColliderIds.add(cid);
    registeredNpcColliderIds.add(cid);
    collision.setDynamicCircle(cid, {
      cx,
      cz,
      r: 0.28,
      yMin: cy - 0.1,
      yMax: cy + 1.72,
      tag: 'npc',
    });
  }

  function isSafeOutdoorPoint(x, z, refY = null, allowAsphalt = false, allowSyncFlush = true) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    if (isWaterPoint(x, z)) return null;
    if (isInsideBuilding(x, z)) return null;
    if (!allowAsphalt && checkOnAsphalt(x, z, 0.35)) return null;
    const g = sampleGroundY(x, z, refY);
    if (!g.ok || !Number.isFinite(g.y)) return null;
    if (g.y > 18 || g.y < -3) return null;
    if (
      obstacleGrid &&
      obstacleGrid.blockedAt(x, z, 0.34, g.y + 0.38, g.y + 1.65, allowSyncFlush ? undefined : NO_SYNC_FLUSH_OPTS)
    ) {
      return null;
    }
    if (collision && typeof collision.isDynamicBlocked === 'function') {
      if (collision.isDynamicBlocked(x, z, 0.34, g.y, g.y + 1.65, NPC_DYN_IGNORE_OPTS)) return null;
    }
    return g.y;
  }

  function isStepBlocked(prevX, prevY, prevZ, nextX, nextZ, allowAsphalt = false) {
    if (
      isWaterPoint(nextX, nextZ) ||
      isInsideBuilding(nextX, nextZ) ||
      (collision && typeof collision.isPointInsideAnyBuilding === 'function' && collision.isPointInsideAnyBuilding(nextX, nextZ, 0.36)) ||
      (collision && typeof collision.isPointBlockedByWallSegs === 'function' && collision.isPointBlockedByWallSegs(nextX, nextZ, 0.36, prevY)) ||
      (collision && typeof collision.isDynamicBlocked === 'function' && collision.isDynamicBlocked(nextX, nextZ, 0.36, prevY, prevY + 1.65, NPC_DYN_IGNORE_OPTS))
    ) {
      _stepBlockedOut.blocked = true;
      _stepBlockedOut.hitAsphalt = false;
      _stepBlockedOut.x = prevX;
      _stepBlockedOut.z = prevZ;
      _stepBlockedOut.y = prevY;
      return _stepBlockedOut;
    }
    if (!allowAsphalt && checkOnAsphalt(nextX, nextZ, 0.35)) {
      _stepBlockedOut.blocked = true;
      _stepBlockedOut.hitAsphalt = true;
      _stepBlockedOut.x = prevX;
      _stepBlockedOut.z = prevZ;
      _stepBlockedOut.y = prevY;
      return _stepBlockedOut;
    }
    if (obstacleGrid && obstacleGrid.blockedAt(nextX, nextZ, 0.34, prevY + 0.38, prevY + 1.65)) {
      _stepBlockedOut.blocked = true;
      _stepBlockedOut.hitAsphalt = false;
      _stepBlockedOut.x = prevX;
      _stepBlockedOut.z = prevZ;
      _stepBlockedOut.y = prevY;
      return _stepBlockedOut;
    }
    _stepBlockedOut.blocked = false;
    _stepBlockedOut.hitAsphalt = false;
    _stepBlockedOut.x = nextX;
    _stepBlockedOut.z = nextZ;
    _stepBlockedOut.y = prevY;
    return _stepBlockedOut;
  }

  // ---------- 查找 NPC 脚边是否到达某条真实斑马线端头 ----------
  function tryEnterCrosswalk(slot, forceChance = 0.42) {
    if (crosswalkIndex.total === 0 || slot.crossCooldown > 0) return false;
    const near = crosswalkIndex.queryNear(slot.x, slot.z);
    if (near.length === 0) return false;

    for (let i = 0; i < near.length; i++) {
      const cw = near[i];
      const dNeg = Math.hypot(slot.x - cw.endNegX, slot.z - cw.endNegZ);
      const dPos = Math.hypot(slot.x - cw.endPosX, slot.z - cw.endPosZ);
      let fromSide = 0;
      if (dNeg < 2.8 && dNeg <= dPos) fromSide = -1;
      else if (dPos < 2.8) fromSide = 1;
      if (!fromSide) continue;

      if (Math.random() > forceChance) {
        slot.crossCooldown = 4.0 + Math.random() * 4.0;
        return false;
      }

      const targetX = fromSide < 0 ? cw.endPosX : cw.endNegX;
      const targetZ = fromSide < 0 ? cw.endPosZ : cw.endNegZ;
      if (isWaterPoint(targetX, targetZ) || isInsideBuilding(targetX, targetZ)) continue;

      const dirX = fromSide < 0 ? cw.rx : -cw.rx;
      const dirZ = fromSide < 0 ? cw.rz : -cw.rz;
      slot.state = 'crossing_wait';
      slot.crossInfo = {
        cw,
        fromSide,
        targetX,
        targetZ,
        dirX,
        dirZ,
        crossYaw: Math.atan2(dirX, dirZ),
        waitTimer: 0.85 + Math.random() * 1.05,
        lookPhase: 0,
      };
      return true;
    }
    return false;
  }

  // ---------- 权重抽取街头身份（支持昼夜 × 6 态天气权重） ----------
  const archetypes = Array.isArray(STREET_NPC_ARCHETYPES) ? STREET_NPC_ARCHETYPES : [];
  const chatPairs = Array.isArray(NPC_CHAT_PAIRS) && NPC_CHAT_PAIRS.length > 0
    ? NPC_CHAT_PAIRS
    : [
        { a: '二两加炸蛋？', b: '必须多酸笋！' },
        { a: '晚点去风情港？', b: '看八点喷泉！' },
        { a: '江风好舒服啊', b: '散步最巴适！' },
      ];

  function pickArchetype(raining, hour = 11) {
    if (archetypes.length === 0) return null;
    const isMorning = hour >= 5 && hour < 10.5;
    const isNight = hour >= 19 || hour < 5;
    const weightOf = (a) => {
      let w = Math.max(0.05, Number(a.weight) || 1);
      if (raining && Number.isFinite(a.rainWeight)) w *= Math.max(0.05, a.rainWeight);
      if (isMorning && Number.isFinite(a.morningWeight)) w *= Math.max(0.05, a.morningWeight);
      if (isNight && Number.isFinite(a.nightWeight)) w *= Math.max(0.05, a.nightWeight);
      return w;
    };
    let total = 0;
    for (let i = 0; i < archetypes.length; i++) total += weightOf(archetypes[i]);
    let r = Math.random() * total;
    for (let i = 0; i < archetypes.length; i++) {
      r -= weightOf(archetypes[i]);
      if (r <= 0) return archetypes[i];
    }
    return archetypes[archetypes.length - 1];
  }

  function pickWeatherBark(npc, weatherId, hour, raining) {
    const isMorning = hour >= 5 && hour < 10.5;
    const isNight = hour >= 19 || hour < 5;
    if (npc.isLandmark) {
      const cfg = npc.cfg || {};
      if (weatherId === 'rainbow' && cfg.barksRainbow?.length) return pickRandom(cfg.barksRainbow);
      if (weatherId === 'morning_mist' && cfg.barksMist?.length) return pickRandom(cfg.barksMist);
      if (raining && cfg.barksRain?.length) return pickRandom(cfg.barksRain);
      if (isNight && cfg.barksNight?.length) return pickRandom(cfg.barksNight);
      return pickRandom(cfg.barksDry);
    }
    const a = npc.archetype || {};
    if (weatherId === 'rainbow' && a.barksRainbow?.length) return pickRandom(a.barksRainbow);
    if (weatherId === 'morning_mist' && a.barksMist?.length) return pickRandom(a.barksMist);
    if (raining && a.barksRain?.length) return pickRandom(a.barksRain);
    if (isNight && a.barksNight?.length) return pickRandom(a.barksNight);
    if (isMorning && a.barksMorning?.length) return pickRandom(a.barksMorning);
    return pickRandom(a.barksDay || a.barksDry);
  }

  function pickSoloIdleEmoteId(arch, raining, hasUmbrella) {
    const pref = Array.isArray(arch?.preferredEmotes) && arch.preferredEmotes.length > 0
      ? arch.preferredEmotes
      : ['phone', 'stretch', 'peace'];
    if (raining && hasUmbrella) {
      const safe = pref.filter((id) => id !== 'slurp' && id !== 'stretch');
      return pickRandom(safe.length > 0 ? safe : ['phone', 'peace']);
    }
    return pickRandom(pref);
  }

  function unlinkDuoPartner(slot) {
    if (!slot || !slot.partnerId) return;
    const pid = slot.partnerId;
    slot.partnerId = null;
    slot.duoRole = null;
    slot.duoMode = null;
    slot.pendingDuoReply = null;
    const partner = dynamicSlots.find((o) => o.id === pid);
    if (partner && partner.partnerId === slot.id) {
      partner.partnerId = null;
      partner.duoRole = null;
      partner.duoMode = null;
      partner.pendingDuoReply = null;
      if (partner.state === 'duo_chat') {
        partner.state = 'walk';
        partner.stateTimer = 5.0 + Math.random() * 5.0;
      }
    }
  }

  // ---------- Avatar 对象池获取与归还 ----------
  function disposePooledAvatar(avatar) {
    if (!avatar) return;
    if (avatar.parent) avatar.parent.remove(avatar);
    if (typeof avatar.dispose === 'function') avatar.dispose();
    else safeDisposeInstance(avatar);
  }

  function acquireAvatar(lookKey, look, colorSeed) {
    const bucket = freeAvatarPool.get(lookKey);
    if (bucket && bucket.length > 0) {
      const entry = bucket.pop();
      freeAvatarLru.delete(entry);
      entry.avatar.visible = true;
      entry.avatar.scale.setScalar(1);
      if (entry.avatar.parent !== npcGroup) npcGroup.add(entry.avatar);
      return entry;
    }
    const avatar = createStreetAvatar(materials, look);
    const umbrella = attachSharedUmbrella(avatar, colorSeed, materials);
    npcGroup.add(avatar);
    return { avatar, umbrella, lookKey };
  }

  function releaseAvatar(entry) {
    if (!entry || !entry.avatar) return;
    entry.avatar.visible = false;
    entry.avatar.scale.setScalar(1);
    if (entry.umbrella) entry.umbrella.visible = false;
    if (entry.avatar.parent !== npcGroup) npcGroup.add(entry.avatar);
    let bucket = freeAvatarPool.get(entry.lookKey);
    if (!bucket) {
      bucket = [];
      freeAvatarPool.set(entry.lookKey, bucket);
    }
    if (bucket.length < MAX_FREE_PER_KEY) {
      bucket.push(entry);
      freeAvatarLru.delete(entry);
      freeAvatarLru.set(entry, entry.lookKey);
      while (freeAvatarLru.size > MAX_TOTAL_FREE) {
        const [evictEntry, evictKey] = freeAvatarLru.entries().next().value;
        freeAvatarLru.delete(evictEntry);
        const oldBucket = freeAvatarPool.get(evictKey);
        if (oldBucket) {
          const idx = oldBucket.indexOf(evictEntry);
          if (idx >= 0) oldBucket.splice(idx, 1);
          if (oldBucket.length === 0) freeAvatarPool.delete(evictKey);
        }
        disposePooledAvatar(evictEntry.avatar);
      }
    } else {
      disposePooledAvatar(entry.avatar);
    }
  }

  // ---------- 动态街头 NPC 槽位（严禁踩柏油车行道 + 沿人行道走廊巡航） ----------
  const dynamicSlots = [];

  function hasNearbyDynamicNpc(sx, sz, minDistSq = 5.76) {
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (!s.active || s.boarded) continue;
      const dx = s.x - sx;
      const dz = s.z - sz;
      if (dx * dx + dz * dz < minDistSq) return true;
    }
    return false;
  }

  function findSafeSpawnAround(px, pz) {
    // 若周边有激活中的摆摊/卖艺吸引点且围观人数未满，温和向 11..23m 附近补充真实街坊（仍严守不踩柏油）
    let anchorX = px;
    let anchorZ = pz;
    let maxR = SPAWN_MAX_R;
    if (attractionPoints.size > 0 && Math.random() < 0.55) {
      for (const ap of attractionPoints.values()) {
        if (!ap.active || ap.assignedCount >= ap.maxCrowd) continue;
        const ad2 = (ap.x - px) * (ap.x - px) + (ap.z - pz) * (ap.z - pz);
        if (ad2 <= 32 * 32) {
          anchorX = ap.x;
          anchorZ = ap.z;
          maxR = Math.min(SPAWN_MAX_R, Math.max(SPAWN_MIN_R + 6, ap.radius - 1));
          break;
        }
      }
    }

    // 1) 优先沿真实人行道走廊空间网格刷出，严格校验 !checkOnAsphalt
    if (sidewalkIndex.segTotal > 0) {
      const segs = sidewalkIndex.queryAround(anchorX, anchorZ, maxR);
      if (segs.length > 0) {
        const minR2 = SPAWN_MIN_R * SPAWN_MIN_R;
        const maxR2 = maxR * maxR;
        const maxAttempts = Math.min(24, segs.length * 2);
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const seg = segs[Math.floor(Math.random() * segs.length)];
          const t = 0.1 + Math.random() * 0.8;
          const sx = seg.ax + (seg.bx - seg.ax) * t;
          const sz = seg.az + (seg.bz - seg.az) * t;
          const d2 = (sx - anchorX) * (sx - anchorX) + (sz - anchorZ) * (sz - anchorZ);
          if (d2 < minR2 || d2 > maxR2) continue;
          const sy = isSafeOutdoorPoint(sx, sz, null, false, false);
          if (sy === null) continue;
          if (hasNearbyDynamicNpc(sx, sz, 5.76)) continue;
          const dir = Math.random() < 0.5 ? 1 : -1;
          const heading = Math.atan2(seg.tx * dir, seg.tz * dir);
          return {
            x: sx,
            y: sy,
            z: sz,
            heading,
            corridor: {
              poly: seg.poly,
              segIdx: seg.segIdx,
              dir,
              t,
              nx: seg.nx,
              nz: seg.nz,
            },
          };
        }
      }
    }

    // 2) 无路网区回退安全干地采样（仍严格禁入柏油车道）
    for (let attempt = 0; attempt < 14; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = SPAWN_MIN_R + Math.random() * (maxR - SPAWN_MIN_R);
      const sx = anchorX + Math.cos(ang) * dist;
      const sz = anchorZ + Math.sin(ang) * dist;
      const sy = isSafeOutdoorPoint(sx, sz, null, false, false);
      if (sy === null) continue;
      if (hasNearbyDynamicNpc(sx, sz, 4.84)) continue;
      return { x: sx, y: sy, z: sz, heading: Math.random() * Math.PI * 2, corridor: null };
    }
    return null;
  }

  function createDynamicSlot(pt, arch, raining, extra = {}) {
    const looks = Array.isArray(arch.looks) && arch.looks.length > 0 ? arch.looks : [undefined];
    const lookIdx = Math.floor(Math.random() * looks.length);
    const lookKey = `${arch.id}:${lookIdx}`;
    const uid = nextSlotUid++;
    const entry = acquireAvatar(lookKey, looks[lookIdx], uid);

    const name = pickRandom(arch.names) || arch.roleLabel || '柳州街坊';
    const baseSpeed = Math.max(1.05, Math.min(1.55, Number(arch.speed) || (1.15 + Math.random() * 0.35)));
    const heading = Number.isFinite(pt.heading) ? pt.heading : Math.random() * Math.PI * 2;
    const heightScale = 0.94 + Math.random() * 0.11;
    const hasUmbrella = Math.random() < 0.72;
    const wantIdle = Boolean(arch.isHailing) || extra.initialState === 'duo_chat';
    const initState = extra.initialState || (wantIdle ? 'idle' : 'walk');

    const slot = {
      id: `street_${uid}`,
      active: true,
      boarded: false,
      vehicleMount: null,
      isLandmark: false,
      archetype: arch,
      archetypeId: arch.id,
      name,
      roleLabel: arch.roleLabel || '柳州街坊',
      avatarEntry: entry,
      avatar: entry.avatar,
      umbrella: entry.umbrella,
      hasUmbrella,
      scale: heightScale,
      x: pt.x,
      y: pt.y,
      targetY: pt.y,
      z: pt.z,
      heading,
      targetHeading: heading,
      speed: baseSpeed,
      curSpeed: baseSpeed,
      idleChance: Number(arch.idleChance) || 0.25,
      isHailing: Boolean(arch.isHailing),
      state: initState, // 'walk' | 'idle' | 'duo_chat' | 'crossing_wait' | 'crossing'
      stateTimer: extra.stateTimer || (pt.corridor ? (7.0 + Math.random() * 8.0) : (4.5 + Math.random() * 5.0)),
      groundTimer: Math.random() * GROUND_SAMPLE_INTERVAL,
      obstacleTimer: Math.random() * LOD0_OBSTACLE_INTERVAL,
      crossCheckTimer: Math.random() * 0.25,
      crossCooldown: 3.0 + Math.random() * 5.0,
      crossInfo: null,
      animAccum: Math.random() * LOD1_ANIM_INTERVAL,
      wavePhase: Math.random() * Math.PI * 2,
      lod: -1,
      corridor: pt.corridor ? { ...pt.corridor } : null,
      dodgeTimer: 0,
      dodgeDirX: 0,
      dodgeDirZ: 0,
      dodgeLookYaw: heading,
      bumpBarkCooldown: 0,
      bumpReactTimer: 0,
      bumpYaw: heading,
      bumpFace: 'angry',
      bumpEmote: null,
      footBumpCooldown: 0,
      hornCooldown: 0,
      admireCooldown: 0,
      umbrellaThankCooldown: 0,
      cheerTimer: 0,
      cheerLookYaw: heading,
      idleEmote: initState === 'idle' ? makeNpcEmote(pickSoloIdleEmoteId(arch, raining, hasUmbrella)) : null,
      reactTimer: 0,
      reactYaw: heading,
      reactFace: 'happy',
      reactEmote: null,
      photoEmote: null,
      attractedId: null,
      attractTargetX: 0,
      attractTargetZ: 0,
      attractArrived: false,
      attractStuckTimer: 0,
      attractBarkTimer: 0,
      attractEmote: null,
      rainbowInterested: Math.random() < 0.45,
      rainbowAweTimer: 0,
      rainbowAweDone: false,
      rainbowEmote: null,
      partnerId: extra.partnerId || null,
      duoRole: extra.duoRole || null,
      duoMode: extra.duoMode || null,
      duoSideSign: extra.duoSideSign || 1,
      duoChatTimer: 2.5 + Math.random() * 4.5,
      pendingDuoReply: null,
    };

    slot.avatar.scale.setScalar(heightScale);
    slot.avatar.position.set(slot.x, slot.y, slot.z);
    slot.avatar.rotation.set(0, slot.heading, 0);
    setAvatarLodSafe(slot.avatar, 0);
    slot.lod = 0;

    dynamicSlots.push(slot);
    return slot;
  }

  function findDuoPartnerPoint(basePt) {
    const fwdX = Math.sin(basePt.heading);
    const fwdZ = Math.cos(basePt.heading);
    const rightX = Math.cos(basePt.heading);
    const rightZ = -Math.sin(basePt.heading);
    const offsets = [
      [rightX * 1.05, rightZ * 1.05, 1],
      [-rightX * 1.05, -rightZ * 1.05, -1],
      [fwdX * 1.15, fwdZ * 1.15, 1],
      [-fwdX * 1.15, -fwdZ * 1.15, -1],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const ox = basePt.x + offsets[i][0];
      const oz = basePt.z + offsets[i][1];
      const oy = isSafeOutdoorPoint(ox, oz, basePt.y, false, false);
      if (oy === null || Math.abs(oy - basePt.y) > 0.65) continue;
      if (hasNearbyDynamicNpc(ox, oz, 1.44)) continue;
      return {
        x: ox,
        y: oy,
        z: oz,
        heading: basePt.heading,
        corridor: basePt.corridor ? { ...basePt.corridor } : null,
        sideSign: offsets[i][2],
      };
    }
    return null;
  }

  function spawnOneDynamicNpc(px, pz) {
    if (archetypes.length === 0) return false;
    const pt = findSafeSpawnAround(px, pz);
    if (!pt) return false;

    const raining = rainIntensity > RAIN_THRESHOLD;
    const archA = pickArchetype(raining, curHour);
    if (!archA) return false;

    // ~32% 概率成对刷新（路边面对面聊闲天 / 并肩漫步）
    const wantDuo = dynamicSlots.length + 2 <= poolCap && !archA.isHailing && Math.random() < 0.32;
    if (wantDuo) {
      const partnerPt = findDuoPartnerPoint(pt);
      if (partnerPt) {
        const archB = pickArchetype(raining, curHour) || archA;
        const duoMode = Math.random() < 0.55 ? 'chat' : 'stroll';
        const chatDur = 14.0 + Math.random() * 8.0;
        const slotA = createDynamicSlot(pt, archA, raining, {
          initialState: duoMode === 'chat' ? 'duo_chat' : 'walk',
          stateTimer: duoMode === 'chat' ? chatDur : (10.0 + Math.random() * 8.0),
          duoRole: 'a',
          duoMode,
          duoSideSign: 1,
        });
        const slotB = createDynamicSlot(partnerPt, archB, raining, {
          initialState: duoMode === 'chat' ? 'duo_chat' : 'walk',
          stateTimer: duoMode === 'chat' ? chatDur : (10.0 + Math.random() * 8.0),
          partnerId: slotA.id,
          duoRole: 'b',
          duoMode,
          duoSideSign: partnerPt.sideSign,
        });
        slotA.partnerId = slotB.id;
        if (duoMode === 'chat') {
          const yawAB = Math.atan2(slotB.x - slotA.x, slotB.z - slotA.z);
          slotA.heading = slotA.targetHeading = yawAB;
          slotB.heading = slotB.targetHeading = normalizeAngle(yawAB + Math.PI);
          slotA.avatar.rotation.y = slotA.heading;
          slotB.avatar.rotation.y = slotB.heading;
        }
        return true;
      }
    }

    createDynamicSlot(pt, archA, raining);
    return true;
  }

  function recycleDynamicSlot(index) {
    const slot = dynamicSlots[index];
    if (!slot) return;
    unlinkDuoPartner(slot);
    barkPool.hideOwner(slot.id);
    slot.active = false;
    releaseAvatar(slot.avatarEntry);
    dynamicSlots.splice(index, 1);
  }

  // ---------- 辅助：根据 ID 查找 NPC ----------
  function findNpcById(npcId) {
    if (!npcId) return null;
    if (npcId.startsWith?.('resident-')) return residents?.find(npcId);
    for (let i = 0; i < dynamicSlots.length; i++) {
      if (dynamicSlots[i].id === npcId) return dynamicSlots[i];
    }
    return null;
  }

  // ---------- 活态互动触发器：车辆蹭撞/贴脸急刹、步行擦肩、摆摊/卖艺围观分配 ----------
  function pickVehicleReactionLine(npc, isBump, isTwoWheeler) {
    const arch = npc?.archetype || null;
    if (isBump) {
      if (arch?.bumpLines?.length && Math.random() < 0.55) {
        return pickRandom(arch.bumpLines);
      }
      return pickRandom(NPC_VEHICLE_BUMP_LINES) || '哎哟！开车注意点咧！';
    }
    if (isTwoWheeler) {
      if (Math.random() < 0.72) {
        return pickRandom(NPC_SCOOTER_NEAR_MISS_LINES) || '哇！九号开飞机的咩？慢点咯！';
      }
      if (arch?.nearMissLines?.length) return pickRandom(arch.nearMissLines);
      return pickRandom(NPC_NEAR_MISS_LINES) || '小心点！差点蹭到我啦！';
    }
    if (arch?.nearMissLines?.length && Math.random() < 0.55) {
      return pickRandom(arch.nearMissLines);
    }
    return pickRandom(NPC_NEAR_MISS_LINES) || '让路让路，开车注意点！';
  }

  function triggerVehicleReaction(npc, px, pz, isBump, isTwoWheeler) {
    if (!npc || npc.bumpBarkCooldown > 0) return false;
    npc.bumpBarkCooldown = BUMP_BARK_COOLDOWN;
    const lookYaw = Math.atan2(px - npc.x, pz - npc.z);
    const dur = isBump ? 3.0 : 2.3;
    npc.bumpReactTimer = Math.max(npc.bumpReactTimer || 0, dur);
    npc.bumpYaw = lookYaw;
    if (npc.dodgeLookYaw !== undefined) npc.dodgeLookYaw = lookYaw;
    npc.bumpFace = isBump ? 'angry' : 'surprise';
    const emoteId = isBump
      ? (Math.random() < 0.65 ? 'angry' : 'wave')
      : (Math.random() < 0.60 ? 'surprise' : 'wave');
    npc.bumpEmote = makeNpcEmote(emoteId, dur);
    const line = pickVehicleReactionLine(npc, isBump, isTwoWheeler);
    if (line) {
      barkPool.show(npc.id, line, npc.x, npc.y, npc.z, isBump ? 3.6 : 3.2, { priority: true, isHorn: true });
    }
    return true;
  }

  function triggerFootBumpReaction(npc, px, pz, isStationary = false) {
    if (!npc || npc.footBumpCooldown > 0) return false;
    npc.footBumpCooldown = FOOT_BUMP_COOLDOWN;
    const awayX = npc.x - px;
    const awayZ = npc.z - pz;
    const awayLen = Math.hypot(awayX, awayZ) || 1;
    const ux = awayX / awayLen;
    const uz = awayZ / awayLen;

    if (!isStationary) {
      // 温和侧让半步（严禁推上柏油车行道或穿墙）
      const sideSign = (npc.wavePhase || 0) % 2 > 1 ? 1 : -1;
      const sx1 = npc.x + (ux * 0.55 - uz * 0.84 * sideSign) * 0.48;
      const sz1 = npc.z + (uz * 0.55 + ux * 0.84 * sideSign) * 0.48;
      const chk1 = isStepBlocked(npc.x, npc.y, npc.z, sx1, sz1, false);
      if (!chk1.blocked) {
        npc.x = chk1.x;
        npc.z = chk1.z;
      } else {
        const sx2 = npc.x + ux * 0.42;
        const sz2 = npc.z + uz * 0.42;
        const chk2 = isStepBlocked(npc.x, npc.y, npc.z, sx2, sz2, false);
        if (!chk2.blocked) {
          npc.x = chk2.x;
          npc.z = chk2.z;
        }
      }
    }

    const lookYaw = Math.atan2(px - npc.x, pz - npc.z);
    npc.reactTimer = Math.max(npc.reactTimer || 0, 1.9);
    npc.reactYaw = lookYaw;
    npc.reactFace = Math.random() < 0.55 ? 'surprise' : 'happy';
    npc.reactEmote = makeNpcEmote(Math.random() < 0.5 ? 'shrug' : 'wave', 1.8);
    const archLines = npc.archetype?.footBumpLines;
    const line = (archLines?.length && Math.random() < 0.65 ? pickRandom(archLines) : null)
      || pickRandom(NPC_FOOT_BUMP_LINES)
      || '不好意思同学！';
    barkPool.show(npc.id, line, npc.x, npc.y, npc.z, 2.8, { priority: true });
    return true;
  }

  function hasOtherSpectatorNear(apId, selfId, gx, gz) {
    for (let i = 0; i < dynamicSlots.length; i++) {
      const o = dynamicSlots[i];
      if (!o.active || o.boarded || o.id === selfId || o.attractedId !== apId) continue;
      const dx = o.attractTargetX - gx;
      const dz = o.attractTargetZ - gz;
      if (dx * dx + dz * dz < 0.82 * 0.82) return true;
    }
    return false;
  }

  function findSafeAttractionStandSpot(ap, selfSlot, baseAngle, slotIdx) {
    // 优先在朝向街坊来向的 160° 半圆弧内挑 2.4–4.2m 安全落脚点，次选全圆兜底
    const angleOffsets = [0, 0.42, -0.42, 0.84, -0.84, 1.26, -1.26, 1.85, -1.85, 2.5, -2.5, Math.PI];
    const baseDist = ATTRACTION_MIN_STAND + ((slotIdx * 0.43) % (ATTRACTION_MAX_STAND - ATTRACTION_MIN_STAND));
    for (let i = 0; i < angleOffsets.length; i++) {
      const ang = baseAngle + angleOffsets[i];
      const dist = i < 7 ? baseDist : Math.min(ATTRACTION_MAX_STAND, baseDist + 0.55);
      const gx = ap.x + Math.sin(ang) * dist;
      const gz = ap.z + Math.cos(ang) * dist;
      if (hasOtherSpectatorNear(ap.id, selfSlot.id, gx, gz)) continue;
      const gy = isSafeOutdoorPoint(gx, gz, selfSlot.y, false);
      if (gy !== null && Math.abs(gy - selfSlot.y) <= 2.4) {
        return { x: gx, z: gz };
      }
    }
    return null;
  }

  function updateAttractionAssignments(safeDt) {
    if (attractionPoints.size === 0) return;
    for (const ap of attractionPoints.values()) {
      if (ap.barkCooldown > 0) ap.barkCooldown = Math.max(0, ap.barkCooldown - safeDt);
    }
    attractScanTimer -= safeDt;
    if (attractScanTimer > 0) return;
    attractScanTimer = 0.35;

    for (const ap of attractionPoints.values()) {
      if (!ap.active) continue;
      let assigned = 0;
      const maxDistSq = (ap.radius + 8) * (ap.radius + 8);
      for (let i = 0; i < dynamicSlots.length; i++) {
        const s = dynamicSlots[i];
        if (!s.active || s.boarded) continue;
        if (s.attractedId === ap.id) {
          const d2 = (s.x - ap.x) * (s.x - ap.x) + (s.z - ap.z) * (s.z - ap.z);
          if (d2 > maxDistSq || !s.avatar.visible) {
            s.attractedId = null;
            s.attractEmote = null;
          } else {
            assigned++;
          }
        }
      }
      ap.assignedCount = assigned;
      if (assigned >= ap.maxCrowd) continue;

      _attractCandidates.length = 0;
      const scanR2 = ap.radius * ap.radius;
      for (let i = 0; i < dynamicSlots.length; i++) {
        const s = dynamicSlots[i];
        if (!s.active || s.boarded || !s.avatar.visible) continue;
        if (s.attractedId) continue;
        if (s.state === 'crossing' || s.state === 'crossing_wait' || s.dodgeTimer > 0 || s.bumpReactTimer > 0) continue;
        const d2 = (s.x - ap.x) * (s.x - ap.x) + (s.z - ap.z) * (s.z - ap.z);
        if (d2 <= scanR2) {
          _attractCandidates.push({ slot: s, d2 });
        }
      }
      if (_attractCandidates.length === 0) continue;
      _attractCandidates.sort((a, b) => a.d2 - b.d2);

      const need = ap.maxCrowd - assigned;
      let picked = 0;
      for (let i = 0; i < _attractCandidates.length && picked < need; i++) {
        const s = _attractCandidates[i].slot;
        const approachYaw = Math.atan2(s.x - ap.x, s.z - ap.z);
        const spot = findSafeAttractionStandSpot(ap, s, approachYaw, assigned + picked);
        if (!spot) continue;
        unlinkDuoPartner(s);
        s.attractedId = ap.id;
        s.attractTargetX = spot.x;
        s.attractTargetZ = spot.z;
        s.attractArrived = false;
        s.attractStuckTimer = 0;
        s.attractBarkTimer = 1.6 + (assigned + picked) * 2.1;
        s.attractEmote = null;
        s.idleEmote = null;
        picked++;
      }
      ap.assignedCount = assigned + picked;
    }
  }

  // ---------- 主循环 update ----------
  function update(dt, playerPos, options = EMPTY_UPDATE_OPTIONS) {
    if (disposed) return;
    // 兼容 2 参调用 update(dt, optionsWithPlayerPos) 与标准 3 参 update(dt, playerPos, options)（零数组分配）
    if (
      options &&
      (options === EMPTY_UPDATE_OPTIONS || isEmptyPlainObject(options)) &&
      playerPos &&
      typeof playerPos === 'object' &&
      playerPos.playerPos &&
      !Number.isFinite(playerPos.x)
    ) {
      options = playerPos;
      playerPos = options.playerPos;
    }
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    if (typeof options.rainIntensity === 'number' && Number.isFinite(options.rainIntensity)) {
      rainIntensity = Math.max(0, Math.min(1, options.rainIntensity));
    }
    const prevWeatherId = curWeatherId;
    if (typeof options.weatherId === 'string' && options.weatherId) {
      curWeatherId = options.weatherId;
    } else {
      curWeatherId = rainIntensity > RAIN_THRESHOLD ? 'light_rain' : 'clear';
    }
    if (typeof options.timeOfDay === 'string' && options.timeOfDay) {
      curTimeOfDay = options.timeOfDay;
    }
    if (typeof options.hour === 'number' && Number.isFinite(options.hour)) {
      curHour = options.hour;
    } else {
      curHour = curTimeOfDay === 'night' ? 21 : curTimeOfDay === 'sunset' ? 18 : 11;
    }

    const nextIndoors = Boolean(options.isIndoors);
    const nextOtherworld = Boolean(options.isOtherworld);
    const nextHidden = nextIndoors || nextOtherworld;
    const prevHidden = isIndoors || isOtherworld;
    const enteredBuilding = nextIndoors && !isIndoors;
    tradeRoot.visible = !nextIndoors;
    isIndoors = nextIndoors;
    isOtherworld = nextOtherworld;
    if (enteredBuilding || nextHidden !== prevHidden || npcGroup.visible === nextHidden) {
      npcGroup.visible = !nextHidden;
      if (nextHidden) {
        barkPool.hideAll();
        residents?.hide();
        residentsInView=0;
        clearNpcColliders();
      }
    }

    if (nextHidden) {
      if (!nextIndoors && residents) {
        nextColliderIds.clear();
        residentsInView = residents.customers.update(safeDt, playerPos, 3, rainIntensity > RAIN_THRESHOLD);
        removeAbsentNpcColliders();
      }
      return;
    }

    // 天气离开彩虹态时复位彩虹抬头记忆
    if (prevWeatherId === 'rainbow' && curWeatherId !== 'rainbow') {
      for (let i = 0; i < dynamicSlots.length; i++) {
        dynamicSlots[i].rainbowAweDone = false;
        dynamicSlots[i].rainbowAweTimer = 0;
        dynamicSlots[i].rainbowEmote = null;
      }
    }

    const px = Number(playerPos?.x) || 0;
    const pz = Number(playerPos?.z) || 0;
    const raining = rainIntensity > RAIN_THRESHOLD;
    const isRainbow = curWeatherId === 'rainbow';
    const isDriving = Boolean(options.isDriving);
    const playerMode = options.playerMode || (isDriving ? 'drive' : 'foot');
    const isMountedVehicle = isDriving || playerMode === 'ride';
    const playerVehicleId = options.vehicleId || options.playerVehicleId || null;
    const isTwoWheeler = playerMode === 'ride' || (playerVehicleId ? TWO_WHEELER_ID_SET.has(playerVehicleId) : false);
    const isShowstopperVehicle = playerVehicleId ? SHOWSTOPPER_VEHICLE_SET.has(playerVehicleId) : false;
    const playerSpeed = Number(options.playerSpeed) || 0;
    const playerHeading = Number(options.playerHeading) || 0;
    const isVehicleParked = options.isVehicleParked !== undefined
      ? Boolean(options.isVehicleParked)
      : (Boolean(playerVehicleId) && playerSpeed < 0.8);
    const playerHoldingUmbrella = Boolean(options.playerUmbrella ?? options.umbrellaOpen);
    const isPhotoMode = Boolean(options.isPhotoMode);
    const cameraPos = options.cameraPos || null;
    const photoLookX = Number.isFinite(cameraPos?.x) ? cameraPos.x : px;
    const photoLookZ = Number.isFinite(cameraPos?.z) ? cameraPos.z : pz;
    const rainbowYaw = Number.isFinite(options.rainbowYaw) ? options.rainbowYaw : RAINBOW_DEFAULT_YAW;
    const vehicleOBB = options.vehicleOBB || null;
    lastPlayerHeading = playerHeading;
    if (playerVehicleId) lastPlayerVehicleId = playerVehicleId;
    if (carAdmireCooldown > 0) carAdmireCooldown = Math.max(0, carAdmireCooldown - safeDt);

    nextColliderIds.clear();
    if (Number.isFinite(options.remoteCount)) setRemotePlayerCount(options.remoteCount);
    const capacity = options.compact ? Math.min(crowdLimit,16) : crowdLimit;
    const activeCap = Math.max(4, Math.round(capacity * rhythmAt(curHour).crowd));
    const streetCap = Math.min(options.compact ? 9 : 17, Math.max(0,activeCap-4));
    residentsInView = residents?.update(safeDt, playerPos, curHour, rainIntensity, streetCap) || 0;
    // 预约居民与随机路人共用总预算，保留随机路人和叫车客，不打断已上车的乘客。
    poolCap = Math.max(4,activeCap-residentsInView);
    const carFwdX = Math.sin(playerHeading);
    const carFwdZ = Math.cos(playerHeading);
    const carRightX = Math.cos(playerHeading);
    const carRightZ = -Math.sin(playerHeading);

    // 复用无分配兜底 OBB（区分四轮汽车与二轮电驴/摩托尺寸）
    _fallbackObb.cx = px;
    _fallbackObb.cz = pz;
    _fallbackObb.halfW = isTwoWheeler ? 0.52 : 0.95;
    _fallbackObb.halfL = isTwoWheeler ? 1.05 : 2.15;
    _fallbackObb.yaw = playerHeading;
    const activeVehicleObb = vehicleOBB || _fallbackObb;

    // 1. 回收超距 (>120m) 或超出 poolCap 的动态路人
    for (let i = dynamicSlots.length - 1; i >= 0; i--) {
      const s = dynamicSlots[i];
      if (s.boarded) continue;
      const dx = s.x - px;
      const dz = s.z - pz;
      const distSq = dx * dx + dz * dz;
      if (distSq > DESPAWN_R * DESPAWN_R || dynamicSlots.length > poolCap) {
        recycleDynamicSlot(i);
      }
    }

    // 2. 动态路人节流刷新（>=0.2s 冷却，高速驾驶 >12m/s 进一步降频至 0.45s，且探测走 allowSyncFlush:false 零主线程卡顿）
    if (dynamicSpawnCooldown > 0) dynamicSpawnCooldown = Math.max(0, dynamicSpawnCooldown - safeDt);
    if (dynamicSlots.length < poolCap && dynamicSpawnCooldown <= 0) {
      spawnOneDynamicNpc(px, pz);
      dynamicSpawnCooldown = isDriving && playerSpeed > 12 ? 0.45 : 0.2;
    }

    // 2.2 更新摆摊 / 街头卖艺真实客流吸引点分配
    updateAttractionAssignments(safeDt);

    // 2.5 路边豪车/改装神车围观拍照（10m 内停驻 4s 举手机拍车）与普通载具缓行点赞
    const canShowstopperAdmire =
      carAdmireCooldown <= 0 &&
      isShowstopperVehicle &&
      (isVehicleParked || (isMountedVehicle && playerSpeed < 0.8)) &&
      !isPhotoMode;
    const canRegularAdmire =
      !canShowstopperAdmire &&
      carAdmireCooldown <= 0 &&
      playerVehicleId &&
      isMountedVehicle &&
      playerSpeed < 1.8 &&
      !isPhotoMode;

    if (canShowstopperAdmire || canRegularAdmire) {
      const carAnchorX = Number.isFinite(options.vehiclePos?.x)
        ? options.vehiclePos.x
        : Number.isFinite(vehicleOBB?.cx)
          ? vehicleOBB.cx
          : px;
      const carAnchorZ = Number.isFinite(options.vehiclePos?.z)
        ? options.vehiclePos.z
        : Number.isFinite(vehicleOBB?.cz)
          ? vehicleOBB.cz
          : pz;
      const admireR = canShowstopperAdmire ? SHOWSTOPPER_ADMIRE_RADIUS : 8.5;
      const admireR2 = admireR * admireR;
      _admireCands.length = 0;
      for (let i = 0; i < dynamicSlots.length; i++) {
        const s = dynamicSlots[i];
        if (!s.active || s.boarded || !s.avatar.visible) continue;
        if (
          s.state === 'crossing' ||
          s.state === 'crossing_wait' ||
          s.dodgeTimer > 0 ||
          s.bumpReactTimer > 0 ||
          s.reactTimer > 0 ||
          s.admireCooldown > 0 ||
          s.attractedId
        ) continue;
        const dxC = s.x - carAnchorX;
        const dzC = s.z - carAnchorZ;
        const d2 = dxC * dxC + dzC * dzC;
        if (d2 <= admireR2) _admireCands.push({ slot: s, d2 });
      }
      if (_admireCands.length > 0) {
        _admireCands.sort((a, b) => a.d2 - b.d2);
        const take = Math.min(2, _admireCands.length);
        carAdmireCooldown = canShowstopperAdmire ? SHOWSTOPPER_ADMIRE_COOLDOWN : CAR_ADMIRE_COOLDOWN;
        const pauseDur = canShowstopperAdmire ? 4.0 : 3.6;
        for (let k = 0; k < take; k++) {
          const s = _admireCands[k].slot;
          s.admireCooldown = NPC_ADMIRE_SELF_COOLDOWN;
          s.reactTimer = pauseDur;
          s.reactYaw = Math.atan2(carAnchorX - s.x, carAnchorZ - s.z);
          s.reactFace = 'happy';
          s.reactEmote = makeNpcEmote(canShowstopperAdmire ? 'phone' : (k === 0 ? 'phone' : 'thumbsup'), pauseDur);
          const line = canShowstopperAdmire
            ? (pickRandom(NPC_LUXURY_CAR_LINES) || '哇塞超跑咧！拍一张发朋友圈！')
            : (pickRandom(s.archetype?.carAdmire) || (k === 0 ? '这台车真帅！' : '拍张照发圈！'));
          barkPool.show(s.id, line, s.x, s.y, s.z, 3.4, { priority: true });
        }
      }
    }

    // 3. 更新动态路人：严禁踩柏油车道 + 真实斑马线过街 + 双人互动 + 天气/彩虹/拍照响应
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];

      if (s.boarded) {
        if (s.umbrella) s.umbrella.visible = false;
        s.avatar.visible = true;
        if (s.lod !== 0) {
          setAvatarLodSafe(s.avatar, 0);
          s.lod = 0;
        }
        s.avatar.userData?.animate?.(safeDt, { carPassenger: true, face: 'happy' });
        continue;
      }

      const dxToPlayer = px - s.x;
      const dzToPlayer = pz - s.z;
      const distSq = dxToPlayer * dxToPlayer + dzToPlayer * dzToPlayer;
      const dist = Math.sqrt(distSq);

      if (dist > LOD1_MAX_R) {
        if (s.avatar.visible) s.avatar.visible = false;
        if (s.umbrella) s.umbrella.visible = false;
        continue;
      }
      if (!s.avatar.visible) s.avatar.visible = true;

      const targetLod = dist <= LOD0_MAX_R ? 0 : 1;
      if (s.lod !== targetLod) {
        setAvatarLodSafe(s.avatar, targetLod);
        s.lod = targetLod;
      }

      const holdingUmbrella = raining && s.hasUmbrella;
      const shieldingRain = raining && !s.hasUmbrella;
      if (s.umbrella) {
        s.umbrella.visible = holdingUmbrella;
      }

      // 处理延迟双人对话回复
      if (s.pendingDuoReply) {
        s.pendingDuoReply.timer -= safeDt;
        if (s.pendingDuoReply.timer <= 0) {
          const replyLine = s.pendingDuoReply.text;
          s.pendingDuoReply = null;
          if (dist <= BARK_MAX_DIST) {
            barkPool.show(s.id, replyLine, s.x, s.y, s.z, 2.8, { priority: true });
            if (!s.reactEmote && s.state === 'duo_chat') {
              s.idleEmote = makeNpcEmote(Math.random() < 0.5 ? 'wave' : 'thumbsup', 2.2);
            }
          }
        }
      }

      s.wavePhase += safeDt;
      if (s.crossCooldown > 0) s.crossCooldown = Math.max(0, s.crossCooldown - safeDt);
      if (s.bumpBarkCooldown > 0) s.bumpBarkCooldown = Math.max(0, s.bumpBarkCooldown - safeDt);
      if (s.footBumpCooldown > 0) s.footBumpCooldown = Math.max(0, s.footBumpCooldown - safeDt);
      if (s.hornCooldown > 0) s.hornCooldown = Math.max(0, s.hornCooldown - safeDt);
      if (s.admireCooldown > 0) s.admireCooldown = Math.max(0, s.admireCooldown - safeDt);
      if (s.umbrellaThankCooldown > 0) s.umbrellaThankCooldown = Math.max(0, s.umbrellaThankCooldown - safeDt);

      const isCrossingNow = s.state === 'crossing';

      // 主动车辆避让 + 贴脸急刹/飞车险些蹭到气泡反应（同时覆盖汽车与九号/摩托）
      if (isMountedVehicle && playerSpeed > 1.5 && dist < 9.0 && !isCrossingNow && s.state !== 'crossing_wait') {
        const relX = s.x - px;
        const relZ = s.z - pz;
        const aheadDot = relX * carFwdX + relZ * carFwdZ;
        const sideDot = relX * carRightX + relZ * carRightZ;
        if (aheadDot > -2.4 && aheadDot < 9.2 && Math.abs(sideDot) < 4.6) {
          const sign = sideDot >= 0 ? 1 : -1;
          let escX = carRightX * sign;
          let escZ = carRightZ * sign;
          if (s.corridor) {
            const dotOut = s.corridor.nx * escX + s.corridor.nz * escZ;
            if (dotOut >= -0.15) {
              escX = s.corridor.nx * 0.75 + escX * 0.25;
              escZ = s.corridor.nz * 0.75 + escZ * 0.25;
            }
          }
          const el = Math.hypot(escX, escZ) || 1;
          s.dodgeDirX = escX / el;
          s.dodgeDirZ = escZ / el;
          s.dodgeLookYaw = Math.atan2(px - s.x, pz - s.z);
          if (s.dodgeTimer < 0.9) s.dodgeTimer = 1.45;
          if (dist < 4.5 && playerSpeed > 2.2 && s.bumpBarkCooldown <= 0) {
            triggerVehicleReaction(s, px, pz, false, isTwoWheeler);
          }
        }
      }

      // 步行擦肩撞到 NPC 反应（温和侧让 + 转身 + 个性气泡，5s 独立冷却）
      if (
        !isMountedVehicle &&
        playerMode === 'foot' &&
        playerSpeed > 1.2 &&
        dist < 0.85 &&
        !isCrossingNow &&
        s.state !== 'crossing_wait' &&
        s.footBumpCooldown <= 0
      ) {
        triggerFootBumpReaction(s, px, pz, false);
      }

      // 雨天蹭伞感谢（雨势 > 0.35、玩家撑伞且距无伞路人 <= 2.5m）
      if (
        rainIntensity > UMBRELLA_SHARE_RAIN_THRESHOLD &&
        playerHoldingUmbrella &&
        !isMountedVehicle &&
        !s.hasUmbrella &&
        !isCrossingNow &&
        s.state !== 'crossing_wait' &&
        s.dodgeTimer <= 0 &&
        s.bumpReactTimer <= 0 &&
        dist <= 2.5 &&
        s.umbrellaThankCooldown <= 0
      ) {
        s.umbrellaThankCooldown = UMBRELLA_THANK_COOLDOWN;
        s.reactTimer = Math.max(s.reactTimer || 0, 2.8);
        s.reactYaw = Math.atan2(px - s.x, pz - s.z);
        s.reactFace = 'happy';
        s.reactEmote = makeNpcEmote(Math.random() < 0.5 ? 'wave' : 'thumbsup', 2.6);
        const thankLine = pickRandom(NPC_UMBRELLA_THANK_LINES) || '雨好大，蹭下伞谢谢靓仔！';
        barkPool.show(s.id, thankLine, s.x, s.y, s.z, 3.2, { priority: true });
      }

      let moveSpeed = 0;
      let faceExpr = 'neutral';
      let waveNow = false;
      let activeEmote = null;
      const prevX = s.x;
      const prevZ = s.z;

      const photoPoseNow =
        isPhotoMode &&
        Boolean(s.archetype?.photoFriendly) &&
        !isCrossingNow &&
        s.state !== 'crossing_wait' &&
        s.dodgeTimer <= 0 &&
        Math.hypot(photoLookX - s.x, photoLookZ - s.z) <= 9.5;

      // 雨后双彩虹惊叹驻足（约 45% 街坊在彩虹天短暂停步望向彩虹拍照/比耶）
      if (
        isRainbow &&
        s.rainbowInterested &&
        !s.rainbowAweDone &&
        s.rainbowAweTimer <= 0 &&
        !isCrossingNow &&
        s.state !== 'crossing_wait' &&
        s.dodgeTimer <= 0 &&
        s.reactTimer <= 0 &&
        dist <= 28
      ) {
        s.rainbowAweDone = true;
        s.rainbowAweTimer = 4.6 + Math.random() * 3.0;
        s.rainbowEmote = makeNpcEmote(Math.random() < 0.62 ? 'phone' : 'peace', s.rainbowAweTimer);
        if (Math.random() < 0.45 && dist <= BARK_MAX_DIST) {
          const rLine = pickRandom(s.archetype?.barksRainbow) || '快看双彩虹！';
          barkPool.show(s.id, rLine, s.x, s.y, s.z, 3.4, { priority: false });
        }
      }

      if (s.state === 'crossing_wait' && s.crossInfo) {
        // 真实斑马线端头停步观望：有来车 < 16m 严格礼让，无车后笔直过街
        const ci = s.crossInfo;
        ci.lookPhase += safeDt;
        const carApproaching = isDriving && playerSpeed > 1.5 && dist < 16.0;
        if (carApproaching) {
          ci.waitTimer = Math.max(ci.waitTimer, 0.55);
          // 转头看驶来的车
          s.heading = lerpAngle(s.heading, Math.atan2(px - s.x, pz - s.z), safeDt * 5.5);
        } else {
          ci.waitTimer -= safeDt;
          // 面向斑马线左右张望
          const lookSwing = Math.sin(ci.lookPhase * 2.4) * 0.42;
          s.heading = lerpAngle(s.heading, ci.crossYaw + lookSwing, safeDt * 5.0);
        }
        moveSpeed = 0;
        if (!carApproaching && ci.waitTimer <= 0) {
          s.state = 'crossing';
        }
      } else if (s.state === 'crossing' && s.crossInfo) {
        // 沿真实白色斑马线笔直穿过马路到达对面人行道
        const ci = s.crossInfo;
        const dxT = ci.targetX - s.x;
        const dzT = ci.targetZ - s.z;
        const distT = Math.hypot(dxT, dzT);
        const urgentCar = isDriving && playerSpeed > 2.0 && dist < 8.0;
        const crossSpeed = urgentCar ? Math.min(2.0, s.speed * 1.45) : Math.min(1.6, s.speed * 1.12);

        if (distT <= 0.65) {
          s.x = ci.targetX;
          s.z = ci.targetZ;
          s.crossInfo = null;
          s.crossCooldown = 18.0 + Math.random() * 16.0;
          s.state = 'walk';
          s.stateTimer = 7.0 + Math.random() * 8.0;
          // 重新挂接对面人行道走廊
          const nearSeg = sidewalkIndex.findNearestSegment(s.x, s.z, 7.5);
          if (nearSeg) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            s.corridor = {
              poly: nearSeg.seg.poly,
              segIdx: nearSeg.seg.segIdx,
              dir,
              t: nearSeg.t,
              nx: nearSeg.seg.nx,
              nz: nearSeg.seg.nz,
            };
            s.targetHeading = Math.atan2(nearSeg.seg.tx * dir, nearSeg.seg.tz * dir);
          }
          moveSpeed = s.speed;
        } else {
          const step = Math.min(distT, crossSpeed * safeDt);
          const nx = s.x + (dxT / distT) * step;
          const nz = s.z + (dzT / distT) * step;
          if (!isWaterPoint(nx, nz) && !isInsideBuilding(nx, nz)) {
            s.x = nx;
            s.z = nz;
          }
          s.heading = lerpAngle(s.heading, Math.atan2(dxT, dzT), safeDt * 8.0);
          moveSpeed = crossSpeed;
        }
      } else if (s.dodgeTimer > 0) {
        s.dodgeTimer -= safeDt;
        const stepSpeed = s.dodgeTimer > 0.65 ? 1.85 : 0.45;
        const step = stepSpeed * safeDt;
        const nx = s.x + s.dodgeDirX * step;
        const nz = s.z + s.dodgeDirZ * step;
        const chk = isStepBlocked(s.x, s.y, s.z, nx, nz, false);
        if (!chk.blocked) {
          s.x = chk.x;
          s.z = chk.z;
        }
        s.heading = lerpAngle(s.heading, s.dodgeLookYaw, safeDt * 8.5);
        moveSpeed = s.dodgeTimer > 0.65 && !chk.blocked ? 1.55 : 0;
        if (s.bumpReactTimer > 0) {
          s.bumpReactTimer = Math.max(0, s.bumpReactTimer - safeDt);
          faceExpr = s.bumpFace || 'angry';
          if (s.bumpEmote && s.dodgeTimer <= 0.75) {
            s.bumpEmote = stepNpcEmote(s.bumpEmote, safeDt);
            activeEmote = s.bumpEmote;
          }
        } else {
          faceExpr = 'surprise';
        }
        waveNow = false;
      } else if (s.bumpReactTimer > 0) {
        s.bumpReactTimer = Math.max(0, s.bumpReactTimer - safeDt);
        s.heading = lerpAngle(s.heading, s.bumpYaw, safeDt * 8.0);
        moveSpeed = 0;
        faceExpr = s.bumpFace || 'angry';
        if (s.bumpEmote) {
          s.bumpEmote = stepNpcEmote(s.bumpEmote, safeDt);
          activeEmote = s.bumpEmote;
        }
      } else if (photoPoseNow) {
        s.heading = lerpAngle(s.heading, Math.atan2(photoLookX - s.x, photoLookZ - s.z), safeDt * 6.5);
        moveSpeed = 0;
        faceExpr = 'happy';
        if (!s.photoEmote) s.photoEmote = makeNpcEmote('peace', 60);
        s.photoEmote = stepNpcEmote(s.photoEmote, safeDt);
        activeEmote = s.photoEmote;
      } else if (s.reactTimer > 0) {
        s.reactTimer = Math.max(0, s.reactTimer - safeDt);
        s.heading = lerpAngle(s.heading, s.reactYaw, safeDt * 7.2);
        moveSpeed = 0;
        faceExpr = s.reactFace || 'happy';
        if (s.reactEmote) {
          s.reactEmote = stepNpcEmote(s.reactEmote, safeDt);
          activeEmote = s.reactEmote;
        }
      } else if (s.cheerTimer > 0) {
        // 复古音箱围观欢呼态：原地停步转向音箱，开心挥手鼓掌捧场，绝不踏入柏油路
        s.cheerTimer = Math.max(0, s.cheerTimer - safeDt);
        s.heading = lerpAngle(s.heading, s.cheerLookYaw, safeDt * 6.5);
        moveSpeed = 0;
        faceExpr = 'happy';
        if (!s.idleEmote || (s.idleEmote.id !== 'sway' && s.idleEmote.id !== 'clap')) {
          s.idleEmote = makeNpcEmote(Math.random() < 0.5 ? 'clap' : 'sway');
        }
        s.idleEmote = stepNpcEmote(s.idleEmote, safeDt);
        activeEmote = s.idleEmote;
      } else if (s.rainbowAweTimer > 0) {
        s.rainbowAweTimer = Math.max(0, s.rainbowAweTimer - safeDt);
        s.heading = lerpAngle(s.heading, rainbowYaw, safeDt * 4.5);
        moveSpeed = 0;
        faceExpr = 'happy';
        if (s.rainbowEmote) {
          s.rainbowEmote = stepNpcEmote(s.rainbowEmote, safeDt);
          activeEmote = s.rainbowEmote;
        }
      } else if (s.attractedId && attractionPoints.has(s.attractedId)) {
        // 摆摊 / 街头卖艺真实客流围观：沿安全步行区缓步走近 2.4–4.2m 半圆围观并鼓掌/喝彩/点单
        const ap = attractionPoints.get(s.attractedId);
        const dxGoal = s.attractTargetX - s.x;
        const dzGoal = s.attractTargetZ - s.z;
        const distGoal = Math.hypot(dxGoal, dzGoal);
        const distCenter = Math.hypot(ap.x - s.x, ap.z - s.z);

        if (!s.attractArrived && distGoal > 0.45) {
          const walkSpd = s.speed * 1.08;
          const step = Math.min(distGoal, walkSpd * safeDt);
          const ux = dxGoal / distGoal;
          const uz = dzGoal / distGoal;
          const candX = s.x + ux * step;
          const candZ = s.z + uz * step;
          const chk = isStepBlocked(s.x, s.y, s.z, candX, candZ, false);
          if (!chk.blocked) {
            s.x = chk.x;
            s.z = chk.z;
            s.attractStuckTimer = 0;
            moveSpeed = walkSpd;
            s.heading = lerpAngle(s.heading, Math.atan2(ux, uz), safeDt * 6.5);
          } else {
            // 侧向绕行（45° 左/右），严禁踩柏油或穿墙
            const slX = (ux * 0.707 - uz * 0.707) * step;
            const slZ = (uz * 0.707 + ux * 0.707) * step;
            const chkL = isStepBlocked(s.x, s.y, s.z, s.x + slX, s.z + slZ, false);
            if (!chkL.blocked) {
              s.x = chkL.x;
              s.z = chkL.z;
              moveSpeed = walkSpd * 0.85;
              s.heading = lerpAngle(s.heading, Math.atan2(slX, slZ), safeDt * 6.0);
            } else {
              s.attractStuckTimer += safeDt;
              moveSpeed = 0;
              if (s.attractStuckTimer > 1.8) {
                if (distCenter <= 6.0) {
                  s.attractArrived = true;
                } else {
                  s.attractedId = null;
                  s.attractEmote = null;
                }
              }
            }
          }
          faceExpr = 'happy';
        } else {
          s.attractArrived = true;
          moveSpeed = 0;
          faceExpr = 'happy';
          s.heading = lerpAngle(s.heading, Math.atan2(ap.x - s.x, ap.z - s.z), safeDt * 6.2);
          if (!s.attractEmote) {
            const emId = ap.type === 'busking'
              ? (Math.random() < 0.55 ? 'clap' : 'sway')
              : (Math.random() < 0.45 ? 'thumbsup' : Math.random() < 0.75 ? 'happy' : 'phone');
            s.attractEmote = makeNpcEmote(emId, 4.5 + Math.random() * 2.5);
          }
          s.attractEmote = stepNpcEmote(s.attractEmote, safeDt);
          activeEmote = s.attractEmote;

          s.attractBarkTimer -= safeDt;
          if (s.attractBarkTimer <= 0 && ap.barkCooldown <= 0 && dist <= BARK_MAX_DIST) {
            s.attractBarkTimer = 7.0 + Math.random() * 5.0;
            ap.barkCooldown = 3.2;
            const bank = ap.type === 'busking' ? NPC_ATTRACTION_LINES.busking : NPC_ATTRACTION_LINES.stall;
            const line = pickRandom(bank);
            if (line) {
              barkPool.show(s.id, line, s.x, s.y, s.z, 3.3, { priority: true });
            }
          }
        }
      } else if (s.state === 'duo_chat') {
        s.photoEmote = null;
        s.stateTimer -= safeDt;
        const partner = s.partnerId ? dynamicSlots.find((o) => o.id === s.partnerId && o.active && !o.boarded) : null;
        if (!partner || s.stateTimer <= 0) {
          unlinkDuoPartner(s);
          s.state = 'walk';
          s.idleEmote = null;
          s.stateTimer = 7.0 + Math.random() * 7.0;
        } else {
          s.heading = lerpAngle(s.heading, Math.atan2(partner.x - s.x, partner.z - s.z), safeDt * 5.0);
          moveSpeed = 0;
          faceExpr = 'happy';
          if (s.duoRole === 'a' && dist <= 18) {
            s.duoChatTimer -= safeDt;
            if (s.duoChatTimer <= 0) {
              s.duoChatTimer = 7.5 + Math.random() * 5.0;
              const pair = pickRandom(chatPairs);
              if (pair && pair.a && pair.b) {
                const showed = barkPool.show(s.id, pair.a, s.x, s.y, s.z, 2.7, { priority: false });
                if (showed) {
                  s.idleEmote = makeNpcEmote(Math.random() < 0.5 ? 'wave' : 'phone', 2.4);
                  partner.pendingDuoReply = { text: pair.b, timer: 1.55 };
                }
              }
            }
          }
          if (s.idleEmote) {
            s.idleEmote = stepNpcEmote(s.idleEmote, safeDt);
            activeEmote = s.idleEmote;
          }
        }
      } else {
        s.photoEmote = null;
        s.stateTimer -= safeDt;
        if (s.stateTimer <= 0) {
          if (s.state === 'walk') {
            if (s.isHailing || Math.random() < s.idleChance) {
              s.state = 'idle';
              s.stateTimer = 3.5 + Math.random() * 4.5;
              s.idleEmote = makeNpcEmote(pickSoloIdleEmoteId(s.archetype, raining, s.hasUmbrella), s.stateTimer);
            } else {
              if (!s.corridor) {
                s.targetHeading += (Math.random() - 0.5) * 0.75;
              }
              s.stateTimer = s.corridor ? (7.5 + Math.random() * 8.5) : (5.0 + Math.random() * 6.0);
            }
          } else {
            s.state = 'walk';
            s.idleEmote = null;
            if (!s.corridor) {
              s.targetHeading += (Math.random() - 0.5) * 1.1;
            }
            s.stateTimer = s.corridor ? (8.0 + Math.random() * 9.0) : (5.5 + Math.random() * 6.5);
          }
        }

        if (s.state === 'walk') {
          const slowFactor = !isDriving && dist < 4.2 ? 0.55 : 1.0;
          const rainJogMul = shieldingRain ? 1.28 : 1.0;
          moveSpeed = s.speed * slowFactor * rainJogMul;

          let candX = s.x;
          let candZ = s.z;
          let nextHeading = s.heading;

          // 结伴并肩散步副角：轻柔跟随主角身侧 ~0.95m 偏移（仍严守不踩柏油）
          const strollLeader =
            s.duoMode === 'stroll' && s.duoRole === 'b' && s.partnerId
              ? dynamicSlots.find((o) => o.id === s.partnerId && o.active && !o.boarded)
              : null;

          if (strollLeader && Math.hypot(strollLeader.x - s.x, strollLeader.z - s.z) < 7.0) {
            const lRightX = Math.cos(strollLeader.heading);
            const lRightZ = -Math.sin(strollLeader.heading);
            const lFwdX = Math.sin(strollLeader.heading);
            const lFwdZ = Math.cos(strollLeader.heading);
            const gx = strollLeader.x + lRightX * s.duoSideSign * 0.92 - lFwdX * 0.25;
            const gz = strollLeader.z + lRightZ * s.duoSideSign * 0.92 - lFwdZ * 0.25;
            const vx = gx - s.x;
            const vz = gz - s.z;
            const vLen = Math.hypot(vx, vz);
            if (vLen > 0.18) {
              const followSpd = Math.min(s.speed * 1.25 * rainJogMul, vLen * 1.6);
              const stepDist = Math.min(vLen, followSpd * safeDt);
              candX = s.x + (vx / vLen) * stepDist;
              candZ = s.z + (vz / vLen) * stepDist;
              if (!checkOnAsphalt(candX, candZ, 0.35)) {
                s.x = candX;
                s.z = candZ;
                moveSpeed = followSpd;
              } else {
                moveSpeed = 0;
              }
              nextHeading = lerpAngle(s.heading, Math.atan2(vx, vz), safeDt * 5.2);
            } else {
              nextHeading = lerpAngle(s.heading, strollLeader.heading, safeDt * 5.0);
              moveSpeed = 0;
            }
          } else if (s.corridor && s.corridor.poly && s.corridor.poly.segs.length > 0) {
            const poly = s.corridor.poly;
            let seg = poly.segs[s.corridor.segIdx];
            if (!seg) {
              s.corridor.segIdx = 0;
              seg = poly.segs[0];
            }
            const dtFrac = (moveSpeed * safeDt) / Math.max(0.5, seg.len);
            let nextT = s.corridor.t + dtFrac * s.corridor.dir;
            let nextSegIdx = s.corridor.segIdx;
            let hitEnd = false;
            if (nextT > 1 || nextT < 0) {
              const candIdx = s.corridor.segIdx + s.corridor.dir;
              if (candIdx >= 0 && candIdx < poly.segs.length) {
                nextSegIdx = candIdx;
                nextT = s.corridor.dir > 0 ? 0.02 : 0.98;
                seg = poly.segs[nextSegIdx];
              } else {
                hitEnd = true;
                nextT = Math.max(0.04, Math.min(0.96, s.corridor.t));
              }
            }
            const goalX = seg.ax + (seg.bx - seg.ax) * nextT;
            const goalZ = seg.az + (seg.bz - seg.az) * nextT;
            const vx = goalX - s.x;
            const vz = goalZ - s.z;
            const vLen = Math.hypot(vx, vz);
            if (vLen > 0.005) {
              const stepDist = Math.min(vLen, moveSpeed * safeDt * 1.15);
              candX = s.x + (vx / vLen) * stepDist;
              candZ = s.z + (vz / vLen) * stepDist;
            }
            // 铁律：人行道步进严格校验 !checkOnAsphalt(candX, candZ, 0.35)！
            if (checkOnAsphalt(candX, candZ, 0.35)) {
              if (!tryEnterCrosswalk(s, 0.82)) {
                s.corridor.dir = -s.corridor.dir;
              }
              moveSpeed = 0;
            } else {
              s.x = candX;
              s.z = candZ;
              s.corridor.segIdx = nextSegIdx;
              s.corridor.t = nextT;
              s.corridor.nx = seg.nx;
              s.corridor.nz = seg.nz;
              if (hitEnd) {
                if (!tryEnterCrosswalk(s, 0.72)) {
                  s.corridor.dir = -s.corridor.dir;
                  s.state = 'idle';
                  s.stateTimer = 2.6 + Math.random() * 3.0;
                  s.idleEmote = makeNpcEmote(pickSoloIdleEmoteId(s.archetype, raining, s.hasUmbrella), s.stateTimer);
                }
              }
            }
            s.targetHeading = Math.atan2(seg.tx * s.corridor.dir, seg.tz * s.corridor.dir);
            nextHeading = lerpAngle(s.heading, s.targetHeading, safeDt * 5.2);
          } else {
            nextHeading = lerpAngle(s.heading, s.targetHeading, safeDt * 3.8);
            candX = s.x + Math.sin(nextHeading) * moveSpeed * safeDt;
            candZ = s.z + Math.cos(nextHeading) * moveSpeed * safeDt;
            // 铁律：自由空地行走同样严格校验 !checkOnAsphalt(candX, candZ, 0.35)！
            if (checkOnAsphalt(candX, candZ, 0.35)) {
              if (!tryEnterCrosswalk(s, 0.80)) {
                s.targetHeading = normalizeAngle(nextHeading + Math.PI * (0.78 + Math.random() * 0.44));
              }
              moveSpeed = 0;
            } else {
              s.x = candX;
              s.z = candZ;
            }
          }
          s.heading = nextHeading;

          // 行走经过真实斑马线端头 < 2.8m 时，自然触发过街观望
          if (s.state === 'walk' && !strollLeader && crosswalkIndex.total > 0 && s.crossCooldown <= 0) {
            s.crossCheckTimer += safeDt;
            if (s.crossCheckTimer >= 0.24) {
              s.crossCheckTimer = 0;
              tryEnterCrosswalk(s, 0.36);
            }
          }

          if (!isDriving && dist < 4.2) faceExpr = 'happy';
        } else {
          moveSpeed = 0;
          if (s.isHailing) {
            waveNow = true;
          } else {
            if (!s.idleEmote) {
              s.idleEmote = makeNpcEmote(pickSoloIdleEmoteId(s.archetype, raining, s.hasUmbrella), Math.max(2.0, s.stateTimer));
            }
            s.idleEmote = stepNpcEmote(s.idleEmote, safeDt);
            activeEmote = s.idleEmote;
          }
          if (!isDriving && dist < 4.8) {
            s.targetHeading = Math.atan2(dxToPlayer, dzToPlayer);
            s.heading = lerpAngle(s.heading, s.targetHeading, safeDt * 3.2);
            faceExpr = 'happy';
          }
        }
      }

      // 车身 OBB 防穿入推离（按真实车辆长宽与航向角向两侧安全推开，同时触发核心“开车注意点！”气泡与惊怒反应）
      if (isMountedVehicle) {
        const pushCands = pushOutOfVehicleOBB(s.x, s.z, activeVehicleObb, 0.45);
        if (pushCands) {
          let pushed = false;
          for (let ci = 0; ci < pushCands.length; ci++) {
            const pc = pushCands[ci];
            if (
              !isWaterPoint(pc.x, pc.z) &&
              !isInsideBuilding(pc.x, pc.z) &&
              !(obstacleGrid && obstacleGrid.blockedAt(pc.x, pc.z, 0.30, s.y + 0.38, s.y + 1.65))
            ) {
              s.x = pc.x;
              s.z = pc.z;
              pushed = true;
              break;
            }
          }
          if (pushed || dist < 3.6) {
            if (s.dodgeTimer < 0.45) {
              const awayX = s.x - px;
              const awayZ = s.z - pz;
              const al = Math.hypot(awayX, awayZ) || 1;
              s.dodgeDirX = awayX / al;
              s.dodgeDirZ = awayZ / al;
              s.dodgeTimer = 0.55;
            }
            triggerVehicleReaction(s, px, pz, true, isTwoWheeler);
          }
        }
      }

      // LOD0/LOD1 障碍检查（结合 obstacleGrid + WorldCollision.resolveMove + 柏油禁入校验）
      if (s.x !== prevX || s.z !== prevZ) {
        s.obstacleTimer += safeDt;
        const interval = targetLod === 0 ? LOD0_OBSTACLE_INTERVAL : 0.45;
        if (s.obstacleTimer >= interval) {
          s.obstacleTimer = 0;
          const res = isStepBlocked(prevX, s.y, prevZ, s.x, s.z, isCrossingNow);
          if (res.blocked) {
            s.x = res.x;
            s.z = res.z;
            if (!isCrossingNow) {
              if (s.corridor) {
                s.corridor.dir = -s.corridor.dir;
              } else {
                s.targetHeading = normalizeAngle(s.heading + Math.PI * (0.72 + Math.random() * 0.56));
              }
            }
          }
        }
      }

      if (dist <= 24) {
        syncNpcCollider(`npc-dyn-${s.id}`, s.x, s.y, s.z);
      }

      // 轻量贴地与前方安全检测（每 0.42s）
      s.groundTimer += safeDt;
      if (s.groundTimer >= GROUND_SAMPLE_INTERVAL) {
        s.groundTimer = 0;
        const curG = sampleGroundY(s.x, s.z, s.y);
        if (curG.ok && curG.y <= 18 && curG.y >= -3) {
          s.targetY = curG.y;
        }
        if (s.state === 'walk' && s.dodgeTimer <= 0) {
          const ax = s.x + Math.sin(s.heading) * 1.5;
          const az = s.z + Math.cos(s.heading) * 1.5;
          const aheadY = isSafeOutdoorPoint(ax, az, s.y, false);
          if (aheadY === null || Math.abs(aheadY - s.y) > 1.8) {
            if (!tryEnterCrosswalk(s, 0.72)) {
              if (s.corridor) {
                s.corridor.dir = -s.corridor.dir;
              } else {
                s.targetHeading = normalizeAngle(s.heading + Math.PI * (0.68 + Math.random() * 0.64));
              }
            }
          }
        }
      }

      s.y += (s.targetY - s.y) * Math.min(1, safeDt * 10);
      s.avatar.position.set(s.x, s.y, s.z);
      s.avatar.rotation.y = s.heading;

      // 骨骼动画：LOD0 全频（完整 Emote + 3D 手持道具 + 撑伞/遮头），LOD1 降频至 12Hz
      if (targetLod === 0) {
        s.avatar.userData?.animate?.(safeDt, {
          speed: moveSpeed,
          grounded: true,
          face: faceExpr,
          emote: activeEmote,
        });
        if (holdingUmbrella || waveNow) {
          applyUmbrellaArmPose(s.avatar, holdingUmbrella, s.wavePhase, waveNow);
        } else if (shieldingRain && !activeEmote) {
          applyShieldHeadPose(s.avatar, s.wavePhase);
        }
      } else {
        s.animAccum += safeDt;
        if (s.animAccum >= LOD1_ANIM_INTERVAL) {
          const stepDt = s.animAccum;
          s.animAccum = 0;
          s.avatar.userData?.animate?.(stepDt, {
            speed: moveSpeed,
            grounded: true,
            face: 'neutral',
          });
          if (holdingUmbrella) {
            applyUmbrellaArmPose(s.avatar, true, s.wavePhase, false);
          } else if (shieldingRain) {
            applyShieldHeadPose(s.avatar, s.wavePhase);
          }
        }
      }
    }

    // 4. 更新日漫手绘纸感漫画气泡（含弹入/淡出微动效）
    for (let i = 0; i < barkPool.pool.length; i++) {
      const b = barkPool.pool[i];
      if (b.timer <= 0) continue;
      b.timer -= safeDt;
      b.age += safeDt;
      const owner = findNpcById(b.ownerId);
      if (!owner || owner.boarded || !owner.avatar?.visible || b.timer <= 0) {
        b.timer = 0;
        b.ownerId = null;
        b.sprite.visible = false;
        continue;
      }
      const bdx = owner.x - px;
      const bdz = owner.z - pz;
      if (bdx * bdx + bdz * bdz > (BARK_MAX_DIST + 4) * (BARK_MAX_DIST + 4)) {
        b.timer = 0;
        b.ownerId = null;
        b.sprite.visible = false;
        continue;
      }
      // 轻巧弹入（0..0.18s）与柔和淡出（最后 0.35s）
      let popScale = 1.0;
      if (b.age < 0.18) {
        const u = b.age / 0.18;
        popScale = 0.72 + Math.sin(u * Math.PI * 0.65) * 0.34;
      }
      const fadeIn = Math.min(1, b.age / 0.14);
      const fadeOut = Math.min(1, b.timer / 0.35);
      b.mat.opacity = Math.max(0.01, Math.min(fadeIn, fadeOut));
      b.sprite.scale.set(b.baseW * popScale, b.baseH * popScale, 1);
      b.sprite.position.set(owner.x, owner.y + b.worldYOffset + Math.sin(b.age * 2.6) * 0.025, owner.z);
    }

    barkCooldown -= safeDt;
    if (barkCooldown <= 0) {
      barkCooldown = 2.6 + Math.random() * 2.4;
      _barkCandidates.length = 0;
      for (let i = 0; i < dynamicSlots.length; i++) {
        const s = dynamicSlots[i];
        if (!s.active || s.boarded || !s.avatar.visible || s.attractedId) continue;
        const d2 = (s.x - px) ** 2 + (s.z - pz) ** 2;
        if (d2 <= BARK_MAX_DIST * BARK_MAX_DIST) _barkCandidates.push(s);
      }
      if (_barkCandidates.length > 0) {
        const chosen = pickRandom(_barkCandidates);
        const line = pickWeatherBark(chosen, curWeatherId, curHour, raining);
        if (line) {
          barkPool.show(chosen.id, line, chosen.x, chosen.y, chosen.z, 3.2, { priority: false });
        }
      }
    }

    removeAbsentNpcColliders();
  }

  function removeAbsentNpcColliders() {
    // 同步清理已离开周边或消失的 NPC 动态圆碰撞体
    if (collision && typeof collision.removeDynamicCircle === 'function') {
      for (const id of registeredNpcColliderIds) {
        if (!nextColliderIds.has(id)) {
          collision.removeDynamicCircle(id);
          registeredNpcColliderIds.delete(id);
        }
      }
    }
  }

  // ---------- 外部控制接口 ----------
  function setRainIntensity(r) {
    rainIntensity = Math.max(0, Math.min(1, Number(r) || 0));
    const raining = rainIntensity > RAIN_THRESHOLD;
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (s.umbrella) s.umbrella.visible = raining && s.hasUmbrella && !s.boarded && s.avatar.visible;
    }
  }

  const EMOTE_FALLBACK_REPLIES = Object.freeze({
    wave: ['嘿，你好呀！', '逛柳州开心！'],
    dance: ['跳得真带感！', '节奏巴适！'],
    slurp: ['香迷糊了喂！', '加份炸蛋！'],
    peace: ['比耶！好看！', '咔嚓来一张！'],
    default: ['哈哈有意思！', '真热闹咧！'],
  });

  function notifyPlayerEmote(emoteId, pxOrPos, pzMaybe) {
    if (isIndoors || isOtherworld) return { ok: false, count: 0 };
    let px = 0;
    let pz = 0;
    if (pxOrPos && typeof pxOrPos === 'object') {
      px = Number(pxOrPos.x) || 0;
      pz = Number(pxOrPos.z) || 0;
    } else if (Number.isFinite(Number(pxOrPos)) && Number.isFinite(Number(pzMaybe))) {
      px = Number(pxOrPos);
      pz = Number(pzMaybe);
    } else {
      return { ok: false, count: 0 };
    }

    const id = String(emoteId || '').toLowerCase();
    let reactId = 'wave';
    let replyKey = 'default';
    let archReplyKey = 'default';
    let reactDur = 2.8;
    if (id === 'wave' || id === 'greet' || id === 'salute' || id === 'bow') {
      reactId = 'wave';
      replyKey = 'wave';
      archReplyKey = 'wave';
      reactDur = 2.8;
    } else if (
      id === 'dance' ||
      id === 'sway' ||
      id === 'robot' ||
      id === 'step' ||
      id === 'hands' ||
      id === 'slide' ||
      id === 'guitar' ||
      id === 'spin'
    ) {
      reactId = Math.random() < 0.5 ? 'sway' : (Math.random() < 0.6 ? 'step' : 'hands');
      replyKey = 'dance';
      archReplyKey = 'dance';
      reactDur = 4.0;
    } else if (id === 'peace' || id === 'heart' || id === 'cheer' || id === 'thumbsup' || id === 'clap' || id === 'happy' || id === 'laugh') {
      reactId = id === 'peace' ? 'peace' : (Math.random() < 0.5 ? 'clap' : 'thumbsup');
      replyKey = 'cheer';
      archReplyKey = id === 'peace' || id === 'heart' ? 'peace' : 'default';
      reactDur = 3.0;
    } else if (id === 'slurp') {
      reactId = 'happy';
      replyKey = 'slurp';
      archReplyKey = 'slurp';
      reactDur = 2.8;
    }

    const r2 = 8.0 * 8.0;
    _emoteHits.length = 0;
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (!s.active || s.boarded || !s.avatar.visible) continue;
      if (s.state === 'crossing' || s.state === 'crossing_wait') continue;
      const d2 = (s.x - px) ** 2 + (s.z - pz) ** 2;
      if (d2 <= r2) _emoteHits.push({ npc: s, d2 });
    }
    _emoteHits.sort((a, b) => a.d2 - b.d2);

    for (let i = 0; i < _emoteHits.length; i++) {
      const npc = _emoteHits[i].npc;
      npc.reactTimer = Math.max(npc.reactTimer || 0, reactDur);
      npc.reactYaw = Math.atan2(px - npc.x, pz - npc.z);
      npc.reactFace = 'happy';
      npc.reactEmote = makeNpcEmote(reactId, reactDur);
      if (i < 2) {
        const sharedBank = NPC_EMOTE_REACT_LINES[replyKey] || NPC_EMOTE_REACT_LINES.default;
        const repliesObj = npc.isLandmark ? npc.cfg?.emoteReplies : npc.archetype?.emoteReplies;
        const customReply = repliesObj?.[archReplyKey] || repliesObj?.default;
        let line = null;
        if (i === 0 && Array.isArray(sharedBank) && sharedBank.length > 0) {
          line = pickRandom(sharedBank);
        } else if (Array.isArray(customReply) && customReply.length > 0) {
          line = pickRandom(customReply);
        } else if (typeof customReply === 'string' && customReply) {
          line = customReply;
        } else {
          line = pickRandom(sharedBank) || pickRandom(EMOTE_FALLBACK_REPLIES[archReplyKey] || EMOTE_FALLBACK_REPLIES.default);
        }
        if (line) {
          barkPool.show(npc.id, line, npc.x, npc.y, npc.z, 3.0, { priority: true });
        }
      }
    }
    return { ok: true, count: _emoteHits.length };
  }

  const BOOMBOX_CHEER_LINES = Object.freeze([
    '这首节奏太带感咯！',
    '柳江边跳起来喂！',
    '老板这音箱音质巴适得很！',
    '好嗨咧，大家一起摇起来！',
  ]);

  function attractToBoombox(originPos, radius = 16, duration = 12) {
    if (isIndoors || !originPos) return { ok: false, count: 0 };
    const ox = Number(originPos.x) || 0;
    const oz = Number(originPos.z) || 0;
    const safeR = Math.max(3, Number(radius) || 16);
    const safeDur = Math.max(2, Number(duration) || 12);
    const r2 = safeR * safeR;
    let count = 0;
    let barked = 0;

    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (!s.active || s.boarded || !s.avatar.visible) continue;
      if (s.state === 'crossing' || s.state === 'crossing_wait') continue;
      const dx = s.x - ox;
      const dz = s.z - oz;
      if (dx * dx + dz * dz > r2) continue;

      s.cheerTimer = Math.max(s.cheerTimer || 0, safeDur + (Math.random() - 0.5) * 2.0);
      s.cheerLookYaw = Math.atan2(ox - s.x, oz - s.z);
      count++;
      if (barked < 2) {
        const line = BOOMBOX_CHEER_LINES[(barked + i) % BOOMBOX_CHEER_LINES.length];
        barkPool.show(s.id, line, s.x, s.y, s.z, 3.8, false);
        barked++;
      }
    }
    return { ok: true, count };
  }

  function handleHornAt(ox, oz, heading = 0, vehicleId = null) {
    if (isIndoors || isOtherworld) return { ok: false, count: 0, barkedCount: 0 };
    const safeHeading = Number.isFinite(Number(heading)) ? Number(heading) : lastPlayerHeading;
    const vehId = vehicleId || lastPlayerVehicleId || null;
    const fwdX = Math.sin(safeHeading);
    const fwdZ = Math.cos(safeHeading);
    const rightX = Math.cos(safeHeading);
    const rightZ = -Math.sin(safeHeading);
    const r2 = HORN_RADIUS * HORN_RADIUS;

    _hornHits.length = 0;
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (!s.active || s.boarded || !s.avatar.visible) continue;
      if (s.state === 'crossing' || s.state === 'crossing_wait') continue;
      const dx = s.x - ox;
      const dz = s.z - oz;
      const distSq = dx * dx + dz * dz;
      if (distSq <= r2) _hornHits.push({ npc: s, d2: distSq, dx, dz, isDynamic: true });
    }

    _hornHits.sort((a, b) => a.d2 - b.d2);
    let barkedCount = 0;

    for (let i = 0; i < _hornHits.length; i++) {
      const h = _hornHits[i];
      const npc = h.npc;
      const lookYaw = Math.atan2(ox - npc.x, oz - npc.z);
      if (h.isDynamic) {
        const aheadDot = h.dx * fwdX + h.dz * fwdZ;
        const sideDot = h.dx * rightX + h.dz * rightZ;
        if (aheadDot > -1.2 && Math.abs(sideDot) < 4.8) {
          const sign = sideDot >= 0 ? 1 : -1;
          let ex = rightX * sign + fwdX * 0.12;
          let ez = rightZ * sign + fwdZ * 0.12;
          if (npc.corridor) {
            const dotOut = npc.corridor.nx * ex + npc.corridor.nz * ez;
            if (dotOut >= -0.15) {
              ex = npc.corridor.nx * 0.72 + ex * 0.28;
              ez = npc.corridor.nz * 0.72 + ez * 0.28;
            }
          }
          const el = Math.hypot(ex, ez) || 1;
          npc.dodgeDirX = ex / el;
          npc.dodgeDirZ = ez / el;
          npc.dodgeTimer = Math.max(npc.dodgeTimer || 0, 1.45);
          npc.dodgeLookYaw = lookYaw;
        } else {
          npc.reactTimer = Math.max(npc.reactTimer || 0, 2.2);
          npc.reactYaw = lookYaw;
          npc.reactFace = 'surprise';
          npc.reactEmote = makeNpcEmote('wave', 2.0);
        }
      } else {
        npc.reactTimer = Math.max(npc.reactTimer || 0, 2.2);
        npc.reactYaw = lookYaw;
        npc.reactFace = 'surprise';
        npc.reactEmote = makeNpcEmote('wave', 2.0);
      }

      if (barkedCount < 2 && (npc.hornCooldown || 0) <= 0) {
        npc.hornCooldown = HORN_NPC_COOLDOWN;
        let reply = null;
        if (barkedCount === 0 && vehId && SHOWSTOPPER_VEHICLE_SET.has(vehId) && Math.random() < 0.5) {
          reply = '滴滴滴，知道你换新车啦！';
        } else if (barkedCount === 0 || Math.random() < 0.65) {
          reply = pickRandom(NPC_HORN_WITTY_LINES);
        } else {
          reply = pickRandom(npc.archetype?.hornReplies) || pickRandom(NPC_HORN_WITTY_LINES);
        }
        if (reply) {
          barkPool.show(npc.id, reply, npc.x, npc.y, npc.z, 3.3, { priority: true, isHorn: true });
          barkedCount++;
        }
      }
    }
    return { ok: true, count: _hornHits.length, barkedCount };
  }

  function notifyPlayerHorn(pxOrPos, pzOrHeading, vehicleIdMaybe = null) {
    if (isIndoors || isOtherworld) return { ok: false, count: 0, barkedCount: 0 };
    let ox = 0;
    let oz = 0;
    let heading = lastPlayerHeading;
    let vehicleId = vehicleIdMaybe || lastPlayerVehicleId;
    if (pxOrPos && typeof pxOrPos === 'object') {
      ox = Number(pxOrPos.x) || 0;
      oz = Number(pxOrPos.z) || 0;
      if (typeof pzOrHeading === 'number' && Number.isFinite(pzOrHeading)) {
        heading = pzOrHeading;
      } else if (typeof pzOrHeading === 'string') {
        vehicleId = pzOrHeading;
      }
    } else if (Number.isFinite(Number(pxOrPos)) && Number.isFinite(Number(pzOrHeading))) {
      ox = Number(pxOrPos);
      oz = Number(pzOrHeading);
    } else {
      return { ok: false, count: 0, barkedCount: 0 };
    }
    return handleHornAt(ox, oz, heading, vehicleId);
  }

  function notifyHorn(originPos, heading = 0, vehicleId = null) {
    if (!originPos) return { ok: false, count: 0, barkedCount: 0 };
    return handleHornAt(Number(originPos.x) || 0, Number(originPos.z) || 0, heading, vehicleId || lastPlayerVehicleId);
  }

  // ---------- 摆摊 & 街头卖艺真实客流吸引点 API ----------
  function setAttractionPoint(id, spec) {
    const key = String(id || '').trim();
    if (!key) return { ok: false, reason: 'invalid_id' };
    if (!spec || spec.active === false) {
      attractionPoints.delete(key);
      for (let i = 0; i < dynamicSlots.length; i++) {
        const s = dynamicSlots[i];
        if (s.attractedId === key) {
          s.attractedId = null;
          s.attractEmote = null;
          s.attractArrived = false;
          s.state = 'walk';
          s.stateTimer = 4.0 + Math.random() * 4.0;
        }
      }
      return { ok: true, id: key, active: false };
    }
    const x = Number.isFinite(Number(spec.x)) ? Number(spec.x) : Number(spec.pos?.x);
    const z = Number.isFinite(Number(spec.z)) ? Number(spec.z) : Number(spec.pos?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      return { ok: false, reason: 'invalid_coords' };
    }
    const type = spec.type === 'busking' ? 'busking' : 'stall';
    const radius = Number.isFinite(Number(spec.radius)) ? Math.max(6, Number(spec.radius)) : ATTRACTION_DEFAULT_RADIUS;
    const maxCrowd = Number.isFinite(Number(spec.maxCrowd))
      ? Math.min(6, Math.max(1, Math.floor(Number(spec.maxCrowd))))
      : ATTRACTION_MAX_CROWD;

    const prev = attractionPoints.get(key);
    const movedFar = prev && ((prev.x - x) ** 2 + (prev.z - z) ** 2 > 4.0);
    if (movedFar) {
      for (let i = 0; i < dynamicSlots.length; i++) {
        if (dynamicSlots[i].attractedId === key) {
          dynamicSlots[i].attractedId = null;
          dynamicSlots[i].attractArrived = false;
        }
      }
    }
    attractionPoints.set(key, {
      id: key,
      x,
      z,
      type,
      radius,
      maxCrowd,
      active: true,
      barkCooldown: prev ? prev.barkCooldown : 0.6,
      assignedCount: prev && !movedFar ? prev.assignedCount : 0,
    });
    attractScanTimer = 0;
    return { ok: true, id: key, active: true, type, x, z, radius, maxCrowd };
  }

  function getCrowdCountAt(xOrPos, zOrRadius, radiusMaybe = 6) {
    if (isIndoors || isOtherworld) return 0;
    let cx = 0;
    let cz = 0;
    let radius = 6;
    if (xOrPos && typeof xOrPos === 'object') {
      cx = Number(xOrPos.x) || 0;
      cz = Number(xOrPos.z) || 0;
      radius = Number.isFinite(Number(zOrRadius)) ? Math.max(0.5, Number(zOrRadius)) : 6;
    } else {
      cx = Number(xOrPos) || 0;
      cz = Number(zOrRadius) || 0;
      radius = Number.isFinite(Number(radiusMaybe)) ? Math.max(0.5, Number(radiusMaybe)) : 6;
    }
    const r2 = radius * radius;
    let count = 0;
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (!s.active || s.boarded || !s.avatar?.visible) continue;
      const dx = s.x - cx;
      const dz = s.z - cz;
      if (dx * dx + dz * dz <= r2) count++;
    }
    return count;
  }

  function getNearbyNpc(playerPos, maxDist = 4.2, yaw = null) {
    if (isIndoors || isOtherworld || !playerPos) return null;
    const px = Number(playerPos.x) || 0;
    const pz = Number(playerPos.z) || 0;
    const limitSq = maxDist * maxDist;
    let best = residents?.near(playerPos,maxDist,yaw) || null;
    if (best?.focused) return best;
    let bestDistSq = best ? best.dist ** 2 : limitSq;

    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (!s.active || s.boarded || !s.avatar.visible) continue;
      const d2 = (s.x - px) ** 2 + (s.z - pz) ** 2;
      if (d2 <= bestDistSq && Math.abs((playerPos.y ?? s.y) - s.y) < 2) {
        bestDistSq = d2;
        const isSnackVendor = Boolean(s.archetype?.isSnackVendor);
        const interactHint = isSnackVendor ? '顺手嗦口粉' : '打招呼';
        best = {
          id: s.id,
          name: s.name,
          roleLabel: s.roleLabel,
          isLandmark: false,
          landmarkId: null,
          landmarkName: null,
          stampReward: 0,
          archetypeId: s.archetypeId,
          isSnackVendor,
          interactHint,
          dialogue: s.archetype?.dialogue || null,
          pos: { x: s.x, y: s.y, z: s.z },
          dist: Math.sqrt(d2),
        };
      }
    }

    return best;
  }

  function interactWithNpc(npcId, ctx = {}) {
    if (isIndoors || isOtherworld || !npcId) return { ok: false, reason: 'unavailable' };
    const npc = findNpcById(npcId);
    if (npc?.r && npc === residents?.find(npcId)) {
      const answer = residents.greet(npcId,ctx.playerPos);
      if (!answer) return {ok:false,reason:'out_of_reach'};
      barkPool.show(npc.id,answer.replyLine,npc.x,npc.y,npc.z,4.6,{priority:true});
      return answer;
    }
    if (!npc || npc.boarded || !npc.avatar?.visible) {
      return { ok: false, reason: 'not_found' };
    }
    const px = Number.isFinite(ctx?.playerPos?.x) ? ctx.playerPos.x : npc.x;
    const pz = Number.isFinite(ctx?.playerPos?.z) ? ctx.playerPos.z : npc.z;
    const lookYaw = Math.hypot(px - npc.x, pz - npc.z) > 0.05 ? Math.atan2(px - npc.x, pz - npc.z) : (npc.isLandmark ? npc.curYaw : npc.heading);

    let kind = 'greet';
    let npcEmoteId = Math.random() < 0.5 ? 'wave' : 'thumbsup';
    let playerEmoteId = 'wave';
    let replyLine = '嘿，柳州逛得开心！';
    let landmarkId = null;
    let landmarkName = null;
    let stampReward = 0;

    if (npc.isLandmark) {
      kind = 'landmark';
      npcEmoteId = 'peace';
      playerEmoteId = 'peace';
      landmarkId = npc.landmarkId;
      landmarkName = npc.landmarkName;
      stampReward = npc.stampReward;
      replyLine = ctx?.alreadyStamped && npc.cfg?.alreadyStampedBubble
        ? npc.cfg.alreadyStampedBubble
        : (npc.cfg?.stampBubble || `咔嚓！${landmarkName}章到手！`);
    } else if (npc.archetype?.isSnackVendor) {
      kind = 'snack';
      npcEmoteId = 'slurp';
      playerEmoteId = 'slurp';
      replyLine = pickRandom(npc.archetype?.quickReact) || '现烫二两加酸笋！';
    } else {
      kind = 'greet';
      replyLine = pickRandom(npc.archetype?.quickReact) || pickWeatherBark(npc, curWeatherId, curHour, rainIntensity > RAIN_THRESHOLD) || '嘿，柳州逛得开心！';
    }

    const dur = kind === 'snack' ? 3.0 : 2.8;
    npc.reactTimer = dur;
    npc.reactYaw = lookYaw;
    npc.reactEmote = makeNpcEmote(npcEmoteId, dur);
    barkPool.show(npc.id, replyLine, npc.x, npc.y, npc.z, 3.2, { priority: true });

    const summary = {
      id: npc.id,
      name: npc.name,
      roleLabel: npc.roleLabel,
      isLandmark: Boolean(npc.isLandmark),
      archetypeId: npc.isLandmark ? 'landmark' : npc.archetypeId,
      pos: { x: npc.x, y: npc.y, z: npc.z },
    };

    return {
      ok: true,
      kind,
      npc: summary,
      replyLine,
      playerEmoteId,
      landmarkId,
      landmarkName,
      stampReward,
    };
  }

  // ---------- 阶段 4 联机动态缩容钩子 ----------
  function setRemotePlayerCount(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    crowdLimit = Math.max(4, safeMaxDynamic - Math.floor(n * 0.25));
    return crowdLimit;
  }

  function getStats() {
    let visibleBubbles = 0;
    for (let i = 0; i < barkPool.pool.length; i++) {
      if (barkPool.pool[i].sprite.visible) visibleBubbles++;
    }
    let boardedCount = 0;
    let sidewalkBoundCount = 0;
    let crossingCount = 0;
    let jaywalkingCount = 0;
    let attractedNpcCount = 0;
    for (let i = 0; i < dynamicSlots.length; i++) {
      const s = dynamicSlots[i];
      if (s.boarded) boardedCount++;
      if (s.corridor) sidewalkBoundCount++;
      if (s.active && !s.boarded && s.attractedId) attractedNpcCount++;
      if (s.state === 'crossing' || s.state === 'crossing_wait') {
        crossingCount++;
      } else if (s.active && !s.boarded && checkOnAsphalt(s.x, s.z, 0.20)) {
        jaywalkingCount++;
      }
    }
    return {
      activeDynamic: dynamicSlots.length,
      playerHeading: lastPlayerHeading,
      sidewalkBoundCount,
      sidewalkSegments: sidewalkIndex.segTotal,
      crosswalkTotal: crosswalkIndex.total,
      crossingCount,
      jaywalkingCount,
      poolCap,
      residentsInView,
      timeBand: rhythmAt(curHour).id,
      maxDynamic: safeMaxDynamic,
      activeAttractions: attractionPoints.size,
      attractedNpcCount,
      visibleBubbles,
      rainIntensity,
      weatherId: curWeatherId,
      isIndoors,
      isOtherworld,
      boardedCount,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    barkPool.dispose();
    residents?.dispose();

    for (let i = dynamicSlots.length - 1; i >= 0; i--) {
      const s = dynamicSlots[i];
      if (s.avatar?.parent) s.avatar.parent.remove(s.avatar);
      if (typeof s.avatar?.dispose === 'function') s.avatar.dispose();
      else if (s.avatar) safeDisposeInstance(s.avatar);
    }
    dynamicSlots.length = 0;

    for (const bucket of freeAvatarPool.values()) {
      for (let i = 0; i < bucket.length; i++) {
        const av = bucket[i].avatar;
        if (av?.parent) av.parent.remove(av);
        if (typeof av?.dispose === 'function') av.dispose();
        else if (av) safeDisposeInstance(av);
      }
    }
    freeAvatarPool.clear();
    freeAvatarLru.clear();

    attractionPoints.clear();

    clearNpcColliders();
    if (npcGroup.parent) npcGroup.parent.remove(npcGroup);
    tradeRoot.removeFromParent();
  }

  return {
    group: npcGroup,
    update,
    setRainIntensity,
    notifyHorn,
    notifyPlayerHorn,
    notifyPlayerEmote,
    attractToBoombox,
    setAttractionPoint,
    getCrowdCountAt,
    getNearbyNpc,
    getResidents: () => residents?.snapshot() || [],
    bindTradeCustomers: api => residents?.customers.bind(api),
    getTradeCustomers: () => residents?.customers.snapshot() || [],
    getTradeHostPosition: () => residents?.customers.host(),
    frameTradePhoto(draw) {
      const before = tradeRoot.visible;
      tradeRoot.visible = false;
      try { draw(); } finally { tradeRoot.visible = before; }
    },
    getBusker: () => residents?.getBusker() || null,
    interactWithNpc,
    setRemotePlayerCount,
    getStats,
    dispose,
  };
}
