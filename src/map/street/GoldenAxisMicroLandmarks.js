import * as THREE from 'three';
import { addSeat } from '../RestSpots.js';
import { REST_STOOL } from '../../net/NetSyncFlags.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import {
  buildCutoutAnimeFoliageClusterGeo,
  getAnimeTreeMaterials,
} from './AnimeCityFurniture.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 网上柳州 · 黄金漫步轴 3 处手工精雕三渲二复古吉卜力微地标（GoldenAxisMicroLandmarks）
 *
 * - 100% 遵守 art-style-contract.md：
 *   * 0 `MeshStandardMaterial`（全部实体严格使用 `MeshToonMaterial('crisp3')`，玻璃用低不透明度 `MeshBasicMaterial(0x9fc3bc, opacity: 0.22)`，招牌与暖灯泡用 `MeshBasicMaterial`）；
 *   * 统一锚定 `LiuzhouDioramaAssets.js` × `LiujiangNightBus.js` 复古低饱和吉卜力色调（#387c70 / #28574f / #a8c6a6 / #f4dfaf / #d59f54 / #8b7960 / #c25542 / #946747 / #303937）；
 *   * 0 `IcosahedronGeometry` 雪球植物（全部使用 `buildCutoutAnimeFoliageClusterGeo` 透明镂空日漫绿植）、0 系统 Emoji、0 动态光源；
 *   * 完整 Collision Contract：全部实体标记 `obstacle = true` & `extraObstacle = true` 并导出 `group.userData.extraObstacleMeshes`。
 */

export const GOLDEN_AXIS_MICRO_SITES = Object.freeze({
  // 曙光东路南侧宽阔人行广场（距曙光东路沥青 +3.60m，距周边建筑 +2.79m，朝北直面曙光东路，0 穿楼 0 侵路）
  shuguangNoodleCorner: Object.freeze({ x: -77.3, z: 316.2, yaw: 3.53, name: '曙光东路·烟火螺蛳粉外摆小角' }),
  // 1802 门前滨江东路东南侧亲水观江步道平台（与滨江东路/柳江岸线平行，距机动车道沥青 +4.16m、距滨江步道 +1.72m、0 侵路 0 穿柱）
  apartmentCoffeeDeck: Object.freeze({ x: -31.3, z: 383.6, yaw: -2.49, name: '1802楼下·紫荆花岸手冲咖啡角' }),
  fengqingRestWest: Object.freeze({ x: -424.0, z: 463.0, yaw: 0.08, name: '风情港滨江·亲水花境休息角(西)' }),
  fengqingRestEast: Object.freeze({ x: -396.0, z: 463.5, yaw: -0.05, name: '风情港滨江·亲水花境休息角(东)' }),
});

const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3();

function boxSpec(w, h, d, x, y, z, color, rot = null) {
  return { geo: new THREE.BoxGeometry(w, h, d), pos: [x, y, z], rot, color, disposeSource: true };
}

function cylSpec(rt, rb, h, segs, x, y, z, color, rot = null) {
  return { geo: new THREE.CylinderGeometry(rt, rb, h, segs), pos: [x, y, z], rot, color, disposeSource: true };
}

function torusSpec(r, tube, rSegs, tSegs, x, y, z, color, rot = null, arc = Math.PI * 2) {
  return { geo: new THREE.TorusGeometry(r, tube, rSegs, tSegs, arc), pos: [x, y, z], rot, color, disposeSource: true };
}

function latheSpec(pts2d, segs, x, y, z, color, rot = null) {
  const vecs = pts2d.map(([r, py]) => new THREE.Vector2(Math.max(0.002, r), py));
  return { geo: new THREE.LatheGeometry(vecs, segs), pos: [x, y, z], rot, color, disposeSource: true };
}

function beveledSpec(w, h, d, radius, bevel, x, y, z, color, rot = null) {
  const hw = Math.max(0.02, w * 0.5 - bevel);
  const hh = Math.max(0.02, h * 0.5 - bevel);
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  const depth = Math.max(0.02, d - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.translate(0, 0, -depth * 0.5);
  return { geo, pos: [x, y, z], rot, color, disposeSource: true };
}

function mergeColorBucket(parts, name) {
  const normalized = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    const count = g.attributes.position.count;
    if (p.pos || p.rot || p.scale) {
      _tmpPos.set(p.pos ? p.pos[0] : 0, p.pos ? p.pos[1] : 0, p.pos ? p.pos[2] : 0);
      if (p.rot) {
        _tmpEuler.set(p.rot[0] || 0, p.rot[1] || 0, p.rot[2] || 0, 'XYZ');
        _tmpQuat.setFromEuler(_tmpEuler);
      } else {
        _tmpQuat.identity();
      }
      if (p.scale) {
        if (Array.isArray(p.scale)) _tmpScale.set(p.scale[0], p.scale[1], p.scale[2]);
        else _tmpScale.setScalar(p.scale);
      } else {
        _tmpScale.set(1, 1, 1);
      }
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      g.applyMatrix4(_tmpMat4);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    _tmpColor.set(p.color !== undefined ? p.color : 0xffffff);
    const colArr = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      colArr[k * 3] = _tmpColor.r;
      colArr[k * 3 + 1] = _tmpColor.g;
      colArr[k * 3 + 2] = _tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    }
    if (p.disposeSource) p.geo.dispose();
    normalized.push(g);
  }
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < normalized.length; i++) normalized[i].dispose();
  merged.name = name;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function generateShrubCutoutCards(clusters) {
  const specs = [];
  for (let c = 0; c < clusters.length; c++) {
    const cl = clusters[c];
    const n = cl.count || 10;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const ang = i * 2.39996 + (cl.seed || c * 1.7);
      const layer = i % 3;
      const rad = cl.r * (0.24 + 0.52 * Math.sqrt(u));
      const cx = cl.x + Math.cos(ang) * rad;
      const cz = cl.z + Math.sin(ang) * rad;
      const cy = cl.baseY + cl.h * (0.30 + layer * 0.28 + ((i * 7) % 5) * 0.04);
      const w = cl.r * (1.25 + ((i * 11) % 4) * 0.14);
      const h = cl.h * (0.85 + ((i * 13) % 4) * 0.12);
      const tilt = -0.22 + layer * 0.24;
      const roll = ((i % 5) - 2) * 0.34;
      specs.push([cx, cy, cz, w, h, tilt, roll, 0.16]);
    }
  }
  return specs;
}

/** 0-Emoji 复古宋体搪瓷招牌贴图（风格对齐 LiujiangNightBus.js，安全 Node 无头降级） */
function createSignTexture(title, subtitle, bgHex, accentHex, textHex) {
  const W = 512;
  const H = 256;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = 'rgba(48, 57, 55, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, W - 52, H - 52);

  ctx.fillStyle = textHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 50px "Songti SC", "STSong", "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(title, W * 0.5, 108);

  ctx.fillStyle = accentHex;
  ctx.font = '600 28px "PingFang SC", "Hiragino Sans GB", sans-serif';
  ctx.fillText(subtitle, W * 0.5, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 12 });
}

function createVerticalMenuTexture() {
  const W = 256;
  const H = 512;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#f4dfaf';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#c25542';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, W - 24, H - 24);

  ctx.fillStyle = '#c25542';
  ctx.fillRect(26, 28, W - 52, 74);
  ctx.fillStyle = '#f7ecd0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 34px "Songti SC", "STSong", "PingFang SC", serif';
  ctx.fillText('老字号螺蛳粉', W * 0.5, 65);

  const items = [
    ['原味螺蛳粉', '12元'],
    ['炸蛋鸭脚粉', '18元'],
    ['木薯糖水', '8元'],
    ['冰渣豆花', '6元'],
    ['鲜榨甘蔗汁', '10元'],
  ];
  for (let i = 0; i < items.length; i++) {
    const y = 152 + i * 64;
    ctx.fillStyle = '#303937';
    ctx.textAlign = 'left';
    ctx.font = '700 25px "Songti SC", "PingFang SC", serif';
    ctx.fillText(items[i][0], 28, y);
    ctx.fillStyle = '#c25542';
    ctx.textAlign = 'right';
    ctx.font = '700 23px "PingFang SC", sans-serif';
    ctx.fillText(items[i][1], W - 28, y);
    ctx.fillStyle = 'rgba(194,85,66,0.22)';
    ctx.fillRect(28, y + 24, W - 56, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 12 });
}

/** 0-Emoji 紫荆花岸手冲咖啡精致招牌贴图（暖奶油底×柳江复古绿边×手冲滴滤几何徽标） */
function createCoffeeFasciaTexture() {
  const W = 512;
  const H = 160;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#f8f2e2';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#387c70';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = '#d59f54';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  // 左侧简约手冲滤杯几何线稿徽标（纯矢量路径，0 Emoji）
  ctx.save();
  ctx.translate(64, 80);
  ctx.strokeStyle = '#387c70';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#387c70';
  ctx.beginPath();
  ctx.moveTo(-14, -8);
  ctx.lineTo(14, -8);
  ctx.lineTo(7, 8);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d59f54';
  ctx.fillRect(-10, 12, 20, 4);
  ctx.restore();

  ctx.fillStyle = '#263532';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 40px "Songti SC", "STSong", "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText('紫荆花岸 · 手冲咖啡', 284, 66);

  ctx.fillStyle = '#387c70';
  ctx.font = '600 18px "PingFang SC", "Hiragino Sans GB", sans-serif';
  ctx.fillText('LIUJIANG RIVERSIDE POUR-OVER & BAKERY', 284, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 12 });
}

/** 0-Emoji 咖啡角实木黑板菜单贴图（暖木框×深墨黑板×粉笔暖白手写体） */
function createCoffeeMenuBoardTexture() {
  const W = 256;
  const H = 512;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#253230';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d59f54';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = 'rgba(244, 223, 175, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  ctx.fillStyle = '#f4dfaf';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 30px "Songti SC", "STSong", "PingFang SC", serif';
  ctx.fillText('今日手冲菜单', W * 0.5, 68);
  ctx.fillStyle = '#a8c6a6';
  ctx.font = '600 15px "PingFang SC", sans-serif';
  ctx.fillText('RIVERSIDE BREW BAR', W * 0.5, 102);

  ctx.fillStyle = '#d59f54';
  ctx.fillRect(42, 124, W - 84, 2);

  const items = [
    ['耶加雪菲手冲', '28元'],
    ['紫荆花拿铁', '24元'],
    ['柳江海盐美式', '20元'],
    ['冷萃柑橘特调', '26元'],
    ['黄油牛角可颂', '16元'],
    ['抹茶巴斯克', '24元'],
  ];
  for (let i = 0; i < items.length; i++) {
    const y = 166 + i * 52;
    ctx.fillStyle = '#f8f2e2';
    ctx.textAlign = 'left';
    ctx.font = '600 21px "Songti SC", "PingFang SC", serif';
    ctx.fillText(items[i][0], 34, y);
    ctx.fillStyle = '#e8b974';
    ctx.textAlign = 'right';
    ctx.font = '700 19px "PingFang SC", sans-serif';
    ctx.fillText(items[i][1], W - 34, y);
    ctx.fillStyle = 'rgba(168, 198, 166, 0.2)';
    ctx.fillRect(34, y + 20, W - 68, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 12 });
}

/** 构造精致 8 片拼色斜坡八角遮阳伞顶（带顶部透气帽与伞骨，告别粗糙圆锥） */
function appendOctagonalUmbrellaCanopy(parts, cx, rimY, cz, radius, crownH, colA, colB, woodCol) {
  const segs = 8;
  const topY = rimY + crownH;
  const rMid = radius * 0.56;
  const yMid = rimY + crownH * 0.54;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const col = i % 2 === 0 ? colA : colB;

    const pTop = [cx, topY, cz];
    const m0 = [cx + Math.cos(a0) * rMid, yMid, cz + Math.sin(a0) * rMid];
    const m1 = [cx + Math.cos(a1) * rMid, yMid, cz + Math.sin(a1) * rMid];
    const e0 = [cx + Math.cos(a0) * radius, rimY, cz + Math.sin(a0) * radius];
    const e1 = [cx + Math.cos(a1) * radius, rimY, cz + Math.sin(a1) * radius];
    const drop = 0.085;
    const d0 = [e0[0], rimY - drop, e0[2]];
    const d1 = [e1[0], rimY - drop, e1[2]];
    const dMid = [cx + Math.cos(am) * (radius + 0.02), rimY - drop - 0.03, cz + Math.sin(am) * (radius + 0.02)];

    const pos = [
      // 上半片（正反双面）
      ...pTop, ...m1, ...m0,
      ...pTop, ...m0, ...m1,
      // 下半片（正反双面）
      ...m0, ...m1, ...e1, ...m0, ...e1, ...e0,
      ...m0, ...e1, ...m1, ...m0, ...e0, ...e1,
      // 精致垂边裙沿（正反双面）
      ...e0, ...e1, ...d1, ...e0, ...d1, ...d0,
      ...e0, ...d1, ...e1, ...e0, ...d0, ...d1,
      ...d0, ...d1, ...dMid,
      ...d0, ...dMid, ...d1,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    parts.push({ geo: g, color: col, disposeSource: true });

    // 伞骨细木条
    const ribLen = Math.hypot(radius * 0.94, crownH * 0.92);
    const ribPitch = Math.atan2(crownH, radius);
    const rx = cx + Math.cos(a0) * (radius * 0.47);
    const rz = cz + Math.sin(a0) * (radius * 0.47);
    const ry = rimY + crownH * 0.45 - 0.02;
    parts.push(boxSpec(ribLen, 0.022, 0.022, rx, ry, rz, woodCol, [0, -a0, -ribPitch]));
  }
  // 顶部双层透气风帽与木质顶珠
  parts.push(cylSpec(0.06, 0.28, 0.10, 8, cx, topY + 0.04, cz, colA));
  parts.push(cylSpec(0.035, 0.045, 0.09, 8, cx, topY + 0.11, cz, woodCol));
}

/** 构造精致斜拉条纹帆布遮阳棚（平整绷紧条纹帆布 + 纤细竖向荷叶裙边 + 锻铁斜撑，告别粗大圆筒） */
function appendCrispScallopedAwning(parts, x0, x1, stripes, backY, backZ, depth, dropY, colA, colB, ironCol) {
  const totalW = x1 - x0;
  const sw = totalW / stripes;
  const slopeLen = Math.hypot(depth, dropY);
  const tiltX = Math.atan2(dropY, depth);
  const midY = backY - dropY * 0.5;
  const midZ = backZ + depth * 0.5;
  const frontY = backY - dropY;
  const frontZ = backZ + depth;

  // 顶部后沿壁装横梁
  parts.push(boxSpec(totalW + 0.08, 0.055, 0.06, (x0 + x1) * 0.5, backY + 0.01, backZ, ironCol));

  for (let i = 0; i < stripes; i++) {
    const sx = x0 + (i + 0.5) * sw;
    const col = i % 2 === 0 ? colA : colB;
    // 绷紧平整条纹帆布面板（薄 0.026m，留 4mm 柔和缝隙增加立体层次）
    parts.push(boxSpec(sw - 0.004, 0.026, slopeLen, sx, midY, midZ, col, [tiltX, 0, 0]));
    // 精致垂坠荷叶波浪裙边（双层阶梯薄片，厚度仅 0.022m，绝不鼓包！）
    parts.push(boxSpec(sw * 0.94, 0.135, 0.022, sx, frontY - 0.068, frontZ, col));
    parts.push(boxSpec(sw * 0.68, 0.055, 0.022, sx, frontY - 0.155, frontZ, col));
  }

  // 前沿细铁管卷轴与两端锻铁斜拉支架
  parts.push(cylSpec(0.016, 0.016, totalW + 0.06, 8, (x0 + x1) * 0.5, frontY - 0.01, frontZ - 0.02, ironCol, [0, 0, Math.PI / 2]));
  for (const bx of [x0 + 0.06, x1 - 0.06]) {
    parts.push(boxSpec(0.028, 0.028, depth * 1.02, bx, frontY - 0.16, backZ + depth * 0.5, ironCol, [-0.28, 0, 0]));
    parts.push(boxSpec(0.032, 0.24, 0.032, bx, frontY - 0.28, backZ + 0.02, ironCol));
  }
}

/** 螺蛳粉滚烫汤锅上方柔和上升透明白气着色器（0 点光源，clay 模式自动隐藏） */
function createNoodleSteamMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: uniforms.uTime,
      uPbrMix: uniforms.uPbrMix,
    },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vUv = uv;
        float cyc = fract(uTime * 0.36 + aPhase);
        vec3 p = position;
        p.y += cyc * 0.72;
        p.x *= (0.72 + cyc * 0.65);
        p.x += sin(uTime * 1.9 + aPhase * 6.2831 + uv.y * 4.2) * 0.08 * cyc;
        p.z += cos(uTime * 1.5 + aPhase * 6.2831 + uv.y * 3.6) * 0.06 * cyc;
        vFade = smoothstep(0.0, 0.22, cyc) * (1.0 - smoothstep(0.55, 1.0, cyc));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uPbrMix;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vec2 c = vUv - vec2(0.5, 0.45);
        float radial = exp(-dot(c * vec2(2.4, 2.0), c * vec2(2.4, 2.0)));
        float alpha = radial * vFade * 0.34 * uPbrMix;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(vec3(0.98, 0.96, 0.90), alpha);
      }
    `,
  });
}

function buildNoodleSteamGeo(spots) {
  const planes = [];
  for (let s = 0; s < spots.length; s++) {
    const [sx, sy, sz] = spots[s];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(0.36, 0.52);
      g.rotateY((k / 3) * Math.PI);
      g.translate(sx, sy + 0.24, sz);
      const nonIdx = g.index ? g.toNonIndexed() : g.clone();
      g.dispose();
      const ph = new Float32Array(nonIdx.attributes.position.count).fill((s * 0.37 + k * 0.33) % 1);
      nonIdx.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
      planes.push(nonIdx);
    }
  }
  const merged = mergeGeometries(planes, false);
  for (let i = 0; i < planes.length; i++) planes[i].dispose();
  merged.computeBoundingSphere();
  return merged;
}

function sampleSiteGroundY(x, z, collision, mapCtx) {
  if (collision && typeof collision.sampleGround === 'function') {
    const res = collision.sampleGround(x, z);
    if (res && Number.isFinite(res.y)) return res.y;
  }
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const h = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(h)) return h;
  }
  return -1.5;
}

export function createGoldenAxisMicroLandmarks({ mapCtx = null, collision = null, materials = null } = {}) {
  const group = new THREE.Group();
  group.name = 'GoldenAxisMicroLandmarks';

  const extraObstacleMeshes = [];
  const walkableMeshes = [];
  const disposables = [];
  const pbrEntries = []; // { mesh, toonMat }
  const hideInClayMeshes = [];
  const steamUniforms = { uTime: { value: 0 }, uPbrMix: { value: 1.0 } };

  // 100% 三渲二材质系统（0 MeshStandardMaterial!）
  const clayMat = new THREE.MeshToonMaterial({
    color: 0xebe6de,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  disposables.push(clayMat);

  const solidToonMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  disposables.push(solidToonMat);

  const glassMat = new THREE.MeshBasicMaterial({
    color: 0x9fc3bc,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  glassMat.userData.isAnimeGlass = true;
  disposables.push(glassMat);

  const bulbDayColor = new THREE.Color(0xf4dfaf);
  const bulbNightColor = new THREE.Color(0xffcb83);
  const bulbMat = new THREE.MeshBasicMaterial({
    color: bulbDayColor.clone(),
    toneMapped: false,
  });
  disposables.push(bulbMat);

  // 共享 @ninebot-model 透明镂空日漫绿植与紫荆花材质（带微风轻摆与 Clay 模式同步）
  const treeMats = typeof getAnimeTreeMaterials === 'function' ? getAnimeTreeMaterials(materials) : null;
  const shrubCutoutMat = (treeMats && treeMats.treeGreenCrownMat) || solidToonMat;
  const bauhiniaCutoutMat = (treeMats && treeMats.treeBauhiniaCrownMat) || solidToonMat;

  const registerSolidMesh = (parent, mesh, isThin = false) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = true;
    mesh.userData.extraObstacle = true;
    if (isThin) mesh.userData.isThinBarrier = true;
    parent.add(mesh);
    extraObstacleMeshes.push(mesh);
    pbrEntries.push({ mesh, toonMat: mesh.material });
    return mesh;
  };

  // 车削翻边陶盆剖面
  const terracottaPotProfile = [
    [0.24, 0.0],
    [0.26, 0.04],
    [0.32, 0.32],
    [0.36, 0.42],
    [0.36, 0.48],
    [0.30, 0.48],
    [0.29, 0.41],
  ];

  // 车削圆润塑料凳剖面
  const stoolProfile = [
    [0.165, 0.0],
    [0.145, 0.39],
    [0.165, 0.43],
    [0.155, 0.455],
    [0.01, 0.462],
  ];

  // 车削不锈钢卷边圆桌面
  const roundTableTopProfile = [
    [0.01, 0.72],
    [0.45, 0.72],
    [0.47, 0.735],
    [0.465, 0.76],
    [0.01, 0.76],
  ];

  // 车削瓷质螺蛳粉海碗
  const noodleBowlProfile = [
    [0.06, 0.0],
    [0.075, 0.02],
    [0.115, 0.09],
    [0.122, 0.10],
    [0.110, 0.10],
  ];

  /* --------------------------------------------------------------------------
   * 1. 曙光东路 · 烟火螺蛳粉外摆小角（复古吉卜力配色 + 精雕粉车 + 镂空竹影）
   * -------------------------------------------------------------------------- */
  {
    const s = GOLDEN_AXIS_MICRO_SITES.shuguangNoodleCorner;
    const baseY = sampleSiteGroundY(s.x, s.z, collision, mapCtx);
    const pocket = new THREE.Group();
    pocket.name = 'MicroLandmark_ShuguangNoodleCorner';
    pocket.position.set(s.x, baseY, s.z);
    pocket.rotation.y = s.yaw;

    const wood = 0x946747;
    const woodDark = 0x6e4c34;
    const steel = 0xd6ddd8;
    const steelDark = 0x5c6864;
    const brickRed = 0xc25542;
    const brickDark = 0x9c4030;
    const ivory = 0xf4dfaf;
    const stoolCoral = 0xc87462;
    const stoolTeal = 0x5e948c;
    const potCol = 0xb8684e;
    const soil = 0x544234;
    const bambooStem = 0x5a8462;

    const solidParts = [];

    for (const px of [-3.0, 3.0]) {
      for (const pz of [-2.2, 2.2]) {
        solidParts.push(beveledSpec(0.32, 0.18, 0.32, 0.05, 0.02, px, 0.09, pz, 0x8b7960));
        solidParts.push(beveledSpec(0.18, 2.94, 0.18, 0.04, 0.018, px, 1.60, pz, woodDark));
      }
    }

    // 复古陶红×不锈钢柳州螺蛳粉推车
    solidParts.push(beveledSpec(2.42, 0.68, 1.02, 0.08, 0.025, 0.1, 0.62, -1.25, brickRed));
    for (let rx = -0.96; rx <= 1.16; rx += 0.24) {
      solidParts.push(boxSpec(0.05, 0.60, 0.04, rx, 0.62, -0.73, brickDark));
    }
    solidParts.push(beveledSpec(2.58, 0.09, 1.16, 0.06, 0.02, 0.1, 0.99, -1.25, steel));
    solidParts.push(cylSpec(0.022, 0.022, 0.92, 8, -1.28, 0.96, -1.25, steel, [Math.PI / 2, 0, 0]));
    solidParts.push(cylSpec(0.02, 0.02, 0.24, 6, -1.18, 0.96, -1.66, steel, [0, 0, Math.PI / 2]));
    solidParts.push(cylSpec(0.02, 0.02, 0.24, 6, -1.18, 0.96, -0.84, steel, [0, 0, Math.PI / 2]));

    // 4 只真实带辐条推车轮
    for (const wx of [-0.88, 1.08]) {
      for (const wz of [-1.76, -0.74]) {
        solidParts.push(torusSpec(0.16, 0.038, 7, 14, wx, 0.20, wz, 0x303937));
        solidParts.push(cylSpec(0.042, 0.042, 0.06, 8, wx, 0.20, wz, steelDark, [Math.PI / 2, 0, 0]));
        for (let sp = 0; sp < 3; sp++) {
          solidParts.push(cylSpec(0.008, 0.008, 0.28, 4, wx, 0.20, wz, steel, [0, 0, (sp / 3) * Math.PI]));
        }
      }
    }

    // 2 口车削不锈钢滚烫螺蛳汤锅 + 调味罐群 + 挂勺架
    const potOuterProfile = [
      [0.21, 0.0],
      [0.24, 0.28],
      [0.27, 0.30],
      [0.27, 0.32],
      [0.23, 0.32],
    ];
    solidParts.push(latheSpec(potOuterProfile, 14, -0.52, 0.98, -1.25, steel));
    solidParts.push(cylSpec(0.225, 0.225, 0.02, 12, -0.52, 1.27, -1.25, 0xc25542));
    solidParts.push(latheSpec(potOuterProfile, 14, 0.14, 0.98, -1.25, steel));
    solidParts.push(cylSpec(0.225, 0.225, 0.02, 12, 0.14, 1.27, -1.25, ivory));
    solidParts.push(cylSpec(0.012, 0.012, 0.44, 6, 0.26, 1.38, -1.16, wood, [0.42, 0, -0.35]));

    const jarProfile = [
      [0.055, 0.0],
      [0.072, 0.04],
      [0.070, 0.14],
      [0.056, 0.17],
      [0.062, 0.185],
    ];
    solidParts.push(latheSpec(jarProfile, 10, 0.72, 1.03, -1.18, brickRed));
    solidParts.push(latheSpec(jarProfile, 10, 0.92, 1.03, -1.22, 0x387c70));
    solidParts.push(latheSpec(jarProfile, 10, 1.10, 1.03, -1.16, 0xd59f54));

    for (const cx of [-1.06, 1.26]) {
      for (const cz of [-1.72, -0.78]) {
        solidParts.push(cylSpec(0.024, 0.024, 1.36, 8, cx, 1.70, cz, steel));
      }
    }
    solidParts.push(cylSpec(0.016, 0.016, 2.28, 6, 0.10, 1.98, -1.25, steelDark, [0, 0, Math.PI / 2]));
    for (let l = -2; l <= 2; l++) {
      solidParts.push(cylSpec(0.008, 0.008, 0.28, 5, 0.10 + l * 0.28, 1.84, -1.25, steel));
      solidParts.push(cylSpec(0.048, 0.032, 0.035, 8, 0.10 + l * 0.28, 1.69, -1.25, steel));
    }

    // 3 组卷边圆桌 + 模塑圆凳 + 螺蛳粉碗
    const tables = [
      [-1.55, 0.92],
      [0.15, 1.18],
      [1.75, 0.86],
    ];
    for (let t = 0; t < tables.length; t++) {
      const [tx, tz] = tables[t];
      solidParts.push(latheSpec(roundTableTopProfile, 16, tx, 0, tz, steel));
      solidParts.push(cylSpec(0.018, 0.018, 0.82, 6, tx, 0.36, tz, steelDark, [0.36, 0, 0.24]));
      solidParts.push(cylSpec(0.018, 0.018, 0.82, 6, tx, 0.36, tz, steelDark, [-0.36, 0, -0.24]));
      solidParts.push(cylSpec(0.018, 0.018, 0.82, 6, tx, 0.36, tz, steelDark, [0.36, 0, -0.24]));
      solidParts.push(cylSpec(0.018, 0.018, 0.82, 6, tx, 0.36, tz, steelDark, [-0.36, 0, 0.24]));
      solidParts.push(latheSpec(noodleBowlProfile, 12, tx - 0.16, 0.76, tz - 0.06, 0xf7f0e2));
      solidParts.push(cylSpec(0.105, 0.105, 0.015, 10, tx - 0.16, 0.84, tz - 0.06, brickRed));
      solidParts.push(cylSpec(0.005, 0.005, 0.22, 4, tx - 0.16, 0.865, tz - 0.02, wood, [0, 0.35, Math.PI / 2]));
      solidParts.push(latheSpec(noodleBowlProfile, 12, tx + 0.16, 0.76, tz + 0.08, 0xf7f0e2));
      solidParts.push(cylSpec(0.105, 0.105, 0.015, 10, tx + 0.16, 0.84, tz + 0.08, 0xd59f54));
      solidParts.push(beveledSpec(0.15, 0.08, 0.10, 0.02, 0.01, tx + 0.02, 0.80, tz - 0.17, brickRed));
      for (let st = 0; st < 3; st++) {
        const ang = st * ((Math.PI * 2) / 3) + t * 0.45;
        const sx = tx + Math.cos(ang) * 0.74;
        const sz = tz + Math.sin(ang) * 0.74;
        addSeat(pocket, sx, 0.462, sz, Math.atan2(tx - sx, tz - sz), '粉摊圆凳', { desk: true });
        solidParts.push(latheSpec(stoolProfile, 12, sx, 0, sz, (st + t) % 2 === 0 ? stoolCoral : stoolTeal));
      }
    }

    solidParts.push(beveledSpec(0.78, 1.58, 0.10, 0.04, 0.015, -2.55, 0.80, 1.65, woodDark));
    solidParts.push(beveledSpec(0.86, 0.10, 0.42, 0.04, 0.015, -2.55, 0.05, 1.65, woodDark));

    const potSpots = [[-2.95, -0.55], [-2.95, 0.90], [2.95, -0.55], [2.95, 0.90]];
    for (let i = 0; i < potSpots.length; i++) {
      const [bx, bz] = potSpots[i];
      solidParts.push(latheSpec(terracottaPotProfile, 14, bx, 0, bz, potCol));
      solidParts.push(cylSpec(0.28, 0.28, 0.04, 12, bx, 0.41, bz, soil));
      for (let b = 0; b < 3; b++) {
        const ba = b * 2.1 + i * 0.7;
        solidParts.push(
          cylSpec(0.016, 0.022, 0.88 + (b % 2) * 0.22, 6, bx + Math.cos(ba) * 0.10, 0.82, bz + Math.sin(ba) * 0.10, bambooStem, [Math.sin(ba) * 0.10, 0, -Math.cos(ba) * 0.10])
        );
      }
    }

    const solidGeo = mergeColorBucket(solidParts, 'ShuguangNoodleCorner_Solid_v3');
    disposables.push(solidGeo);
    registerSolidMesh(pocket, new THREE.Mesh(solidGeo, solidToonMat), true);

    // 透明镂空日漫竹叶绿植
    const noodleShrubCards = generateShrubCutoutCards(
      potSpots.map(([bx, bz], idx) => ({ x: bx, baseY: 0.48, z: bz, r: 0.42, h: 0.82, count: 10, seed: 1.5 + idx * 2.1 }))
    );
    const noodleShrubGeo = buildCutoutAnimeFoliageClusterGeo(
      'ShuguangNoodleCorner_CutoutFoliage',
      noodleShrubCards,
      0.88,
      [0xa8c6a6, 0x5c9472, 0x386e5c],
      1.2
    );
    disposables.push(noodleShrubGeo);
    const noodleFoliageMesh = new THREE.Mesh(noodleShrubGeo, shrubCutoutMat);
    noodleFoliageMesh.castShadow = true;
    noodleFoliageMesh.receiveShadow = true;
    noodleFoliageMesh.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout planter foliage
    pocket.add(noodleFoliageMesh);

    // 推车弧形清透玻璃防尘罩（MeshBasicMaterial 0x9fc3bc opacity: 0.22）
    const hoodGeo = new THREE.CylinderGeometry(0.42, 0.42, 2.28, 12, 1, true, 0, Math.PI * 0.55);
    hoodGeo.rotateZ(Math.PI * 0.5);
    hoodGeo.translate(0.10, 1.04, -1.04);
    disposables.push(hoodGeo);
    const sneezeGuard = new THREE.Mesh(hoodGeo, glassMat);
    sneezeGuard.userData.skipAnimeOutline = true;
    sneezeGuard.userData.obstacle = false; // collision-allow-passthrough: translucent cart glass hood
    pocket.add(sneezeGuard);
    hideInClayMeshes.push(sneezeGuard);

    // 顶部木格栅棚架 + 陶红×象牙白波浪顶棚
    const overheadParts = [
      boxSpec(6.4, 0.14, 0.16, 0, 3.04, -2.2, wood),
      boxSpec(6.4, 0.14, 0.16, 0, 3.04, 2.2, wood),
      boxSpec(0.16, 0.14, 4.6, -3.0, 3.04, 0, wood),
      boxSpec(0.16, 0.14, 4.6, 3.0, 3.04, 0, wood),
    ];
    for (let x = -2.6; x <= 2.65; x += 0.65) {
      overheadParts.push(boxSpec(0.08, 0.10, 4.55, x, 3.14, 0, wood));
    }
    for (let k = 0; k < 7; k++) {
      const sx = -1.04 + k * 0.38;
      const col = k % 2 === 0 ? brickRed : ivory;
      overheadParts.push(boxSpec(0.376, 0.034, 1.32, sx, 2.42, -1.24, col, [0.16, 0, 0]));
      overheadParts.push(boxSpec(0.34, 0.13, 0.022, sx, 2.24, -0.58, col));
      overheadParts.push(boxSpec(0.24, 0.05, 0.022, sx, 2.155, -0.58, col));
    }
    overheadParts.push(cylSpec(0.014, 0.014, 2.66, 8, 0.10, 2.31, -0.60, steelDark, [0, 0, Math.PI / 2]));
    const overheadGeo = mergeColorBucket(overheadParts, 'ShuguangNoodleCorner_PergolaTop_v3');
    disposables.push(overheadGeo);
    const pergolaTop = new THREE.Mesh(overheadGeo, solidToonMat);
    pergolaTop.castShadow = true;
    pergolaTop.receiveShadow = true;
    pergolaTop.userData.obstacle = false; // collision-allow-passthrough: overhead pergola beams and cart awning
    pocket.add(pergolaTop);
    pbrEntries.push({ mesh: pergolaTop, toonMat: solidToonMat });

    // 16 颗温暖夜市悬链灯泡（MeshBasicMaterial，夜间转暖琥珀）
    const bulbParts = [];
    for (let row = 0; row < 2; row++) {
      const bz = row === 0 ? -0.9 : 1.0;
      for (let i = 0; i < 8; i++) {
        const u = i / 7;
        const bx = -2.7 + u * 5.4;
        const sag = 4 * u * (1 - u) * 0.24;
        bulbParts.push(cylSpec(0.045, 0.062, 0.10, 8, bx, 2.94 - sag, bz, 0xf4dfaf));
      }
    }
    const bulbsGeo = mergeColorBucket(bulbParts, 'ShuguangNoodleCorner_Bulbs');
    disposables.push(bulbsGeo);
    const fairyBulbs = new THREE.Mesh(bulbsGeo, bulbMat);
    fairyBulbs.userData.skipAnimeOutline = true;
    fairyBulbs.userData.noOutline = true;
    fairyBulbs.userData.obstacle = false; // collision-allow-passthrough: overhead string lights
    pocket.add(fairyBulbs);
    hideInClayMeshes.push(fairyBulbs);

    // 汤锅上方上升蒸汽
    const steamGeo = buildNoodleSteamGeo([[-0.52, 1.30, -1.25], [0.14, 1.30, -1.25]]);
    const steamMat = createNoodleSteamMaterial(steamUniforms);
    disposables.push(steamGeo, steamMat);
    const steamWisps = new THREE.Mesh(steamGeo, steamMat);
    steamWisps.renderOrder = 8;
    steamWisps.userData.skipAnimeOutline = true;
    steamWisps.userData.noOutline = true;
    steamWisps.userData.obstacle = false; // collision-allow-passthrough: rising noodle steam
    pocket.add(steamWisps);
    hideInClayMeshes.push(steamWisps);

    // 0-Emoji 宋体竖向菜单面（MeshBasicMaterial）
    const menuTex = createVerticalMenuTexture();
    if (menuTex) disposables.push(menuTex);
    const menuMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: menuTex,
    });
    disposables.push(menuMat);
    const menuPlaneGeo = new THREE.PlaneGeometry(0.68, 1.38);
    disposables.push(menuPlaneGeo);
    const menuFace = new THREE.Mesh(menuPlaneGeo, menuMat);
    menuFace.position.set(-2.55, 0.82, 1.71);
    menuFace.userData.skipAnimeOutline = true;
    menuFace.userData.obstacle = false; // collision-allow-passthrough: menu face on solid stand
    pocket.add(menuFace);
    hideInClayMeshes.push(menuFace);

    group.add(pocket);
  }

  /* --------------------------------------------------------------------------
   * 2. 1802 江景公寓楼下 · 紫荆花岸手冲咖啡角（精致日漫滨江木构咖啡亭 × 双向通透吧台）
   *    - 坐落于滨江东路东南侧平坦亲水步道平台 (-31.3, 383.6)，yaw = -2.49（平行滨江东路与柳江岸线）
   *    - +Z 面朝 1802 公寓与滨江东路人行道（主点单窗口 + 精致条纹荷叶遮阳棚 + 玻璃点心柜 + 实木黑板菜单）
   *    - -Z 面朝百里柳江与亲水步道（通透观江高脚吧台 + 露台八角遮阳伞卡座 + 爱迪生暖光串灯）
   * -------------------------------------------------------------------------- */
  {
    const s = GOLDEN_AXIS_MICRO_SITES.apartmentCoffeeDeck;
    const baseY = sampleSiteGroundY(s.x, s.z, collision, mapCtx);
    const pocket = new THREE.Group();
    pocket.name = 'MicroLandmark_1802CoffeeCorner';
    pocket.position.set(s.x, baseY, s.z);
    pocket.rotation.y = s.yaw;

    // 1) 可行走抬升防腐木露台平台（深扎 -0.16m 防悬空，表面微拼木板色差 + 双向缓坡踏步板）
    const deckParts = [
      beveledSpec(7.72, 0.24, 4.72, 0.16, 0.02, 0, -0.04, 0, 0x5d412d),
      beveledSpec(7.60, 0.14, 4.60, 0.14, 0.022, 0, 0.07, 0, 0x996b48),
      // 双向入口浅阶踏板（+Z 滨江路侧 & -Z 观江步道侧）
      beveledSpec(2.80, 0.07, 0.34, 0.04, 0.014, 0.45, 0.035, 2.42, 0x7c563a),
      beveledSpec(2.80, 0.07, 0.34, 0.04, 0.014, 0.90, 0.035, -2.42, 0x7c563a),
    ];
    for (let p = -10; p <= 10; p++) {
      const pz = p * 0.21;
      const tone = p % 2 === 0 ? 0xa37550 : 0x8f6240;
      deckParts.push(boxSpec(7.42, 0.014, 0.185, 0, 0.142, pz, tone));
    }
    const deckGeo = mergeColorBucket(deckParts, 'CoffeeCorner_TimberDeck_v4');
    disposables.push(deckGeo);
    const timberDeck = new THREE.Mesh(deckGeo, solidToonMat);
    timberDeck.receiveShadow = true;
    timberDeck.userData.walkable = true;
    timberDeck.userData.obstacle = false; // collision-allow-passthrough: walkable low timber deck
    pocket.add(timberDeck);
    walkableMeshes.push(timberDeck);
    pbrEntries.push({ mesh: timberDeck, toonMat: solidToonMat });

    // 精致动漫滨江手冲咖啡色板（协调 1802 暖象牙现代公寓与百里柳江复古绿）
    const creamStucco = 0xf6f0e2;
    const warmStone = 0xeae3d4;
    const stoneCap = 0xf5f0e4;
    const liujiangGreen = 0x367569;
    const deepGreen = 0x28584f;
    const sage = 0x88b09c;
    const cedar = 0x9e6e48;
    const cedarDark = 0x62442d;
    const oakSlab = 0xd9aa6c;
    const inkSlate = 0x2f3836;
    const chrome = 0xe1e6e3;
    const bronze = 0xc5824b;
    const marbleTop = 0xf6f1e6;
    const coffeeDark = 0x5c361e;

    const solidParts = [];

    // 2) 双向通透木格栅×奶油灰泥手冲咖啡吧亭（x ∈ [-3.25, -0.05], z ∈ [-1.45, +0.35]）
    const barCx = -1.65;
    const barCz = -0.55;
    // 2a. 石材踢脚线 + 深胡桃阴影内胆 + 四面竖向雪松木格栅装饰
    solidParts.push(beveledSpec(3.16, 0.16, 1.76, 0.06, 0.018, barCx, 0.22, barCz, warmStone));
    solidParts.push(beveledSpec(3.02, 0.82, 1.64, 0.05, 0.018, barCx, 0.69, barCz, cedarDark));
    // 正面 (+Z 街景侧) 与背面 (-Z 柳江侧) 精致竖向雪松木条格栅
    for (let x = -3.02; x <= -0.28; x += 0.13) {
      solidParts.push(boxSpec(0.056, 0.78, 0.036, x, 0.69, 0.28, cedar));
      solidParts.push(boxSpec(0.056, 0.78, 0.036, x, 0.69, -1.38, cedar));
    }
    // 左右两端面竖向木格栅 + 奶油灰泥护角柱
    for (let z = -1.28; z <= 0.18; z += 0.14) {
      solidParts.push(boxSpec(0.036, 0.78, 0.056, -3.17, 0.69, z, cedar));
      solidParts.push(boxSpec(0.036, 0.78, 0.056, -0.13, 0.69, z, cedar));
    }
    for (const px of [-3.18, -0.12]) {
      for (const pz of [-1.38, 0.28]) {
        solidParts.push(beveledSpec(0.14, 0.96, 0.14, 0.03, 0.014, px, 0.62, pz, creamStucco));
      }
    }

    // 2b. 厚实倒角暖橡木环绕吧台台面（+Z 点单出杯台 + -Z 观江高脚品鉴台）
    solidParts.push(beveledSpec(3.34, 0.085, 2.08, 0.06, 0.018, barCx, 1.135, barCz + 0.04, oakSlab));
    // 两侧细钢支撑角托
    for (const sx of [-2.85, -1.65, -0.45]) {
      solidParts.push(boxSpec(0.04, 0.14, 0.24, sx, 1.02, 0.42, inkSlate, [0.45, 0, 0]));
      solidParts.push(boxSpec(0.04, 0.14, 0.22, sx, 1.02, -1.48, inkSlate, [-0.45, 0, 0]));
    }

    // 2c. 观江侧 (-Z) 2 把纤细高脚吧台凳（面向百里柳江）
    for (const stx of [-2.28, -1.08]) {
      const stz = -1.86;
      addSeat(pocket, stx, 0.821, stz, Math.PI, '咖啡角高脚凳', { rest: REST_STOOL });
      solidParts.push(cylSpec(0.185, 0.185, 0.042, 12, stx, 0.80, stz, cedar));
      for (const [lx, lz] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) {
        solidParts.push(cylSpec(0.014, 0.017, 0.66, 6, stx + lx, 0.47, stz + lz, inkSlate));
      }
      solidParts.push(torusSpec(0.14, 0.012, 6, 12, stx, 0.34, stz, bronze, [Math.PI / 2, 0, 0]));
    }

    // 2d. 开放通透建筑构架柱与两侧奶油灰泥陈列端墙（完全敞开前后端视野，告别实心方块！）
    for (const px of [-3.18, -0.12]) {
      for (const pz of [-1.38, 0.28]) {
        solidParts.push(beveledSpec(0.105, 1.32, 0.105, 0.025, 0.012, px, 1.82, pz, inkSlate));
      }
      // 奶油灰泥弧角短翼墙 + 内嵌实木商品壁龛
      solidParts.push(beveledSpec(0.12, 1.26, 0.88, 0.03, 0.014, px, 1.80, barCz, creamStucco));
      solidParts.push(boxSpec(0.15, 0.04, 0.72, px, 1.62, barCz, oakSlab));
      solidParts.push(boxSpec(0.15, 0.04, 0.72, px, 1.98, barCz, oakSlab));
    }
    // 顶部细钢横梁与内挂黄铜橡木杯架（陈列咖啡豆袋、糖浆瓶与叠放陶瓷杯）
    solidParts.push(boxSpec(3.16, 0.08, 0.09, barCx, 2.42, 0.28, inkSlate));
    solidParts.push(boxSpec(3.16, 0.08, 0.09, barCx, 2.42, -1.38, inkSlate));
    solidParts.push(boxSpec(2.44, 0.045, 0.34, barCx, 2.04, -0.78, oakSlab));
    for (const rx of [-2.72, -0.58]) {
      solidParts.push(cylSpec(0.012, 0.012, 0.42, 6, rx, 2.25, -0.78, bronze));
    }
    // 吊架上的手冲咖啡豆袋（柳江绿 / 奶油白 / 陶土橙）与糖浆玻璃瓶
    const bagCols = [liujiangGreen, creamStucco, bronze, sage, creamStucco];
    for (let i = 0; i < bagCols.length; i++) {
      solidParts.push(beveledSpec(0.11, 0.20, 0.075, 0.018, 0.008, -2.56 + i * 0.18, 2.16, -0.78, bagCols[i]));
    }
    const syrupCols = [0xc97b36, 0x6f9e66, 0xd8a85a, 0x9b4e38];
    for (let i = 0; i < syrupCols.length; i++) {
      solidParts.push(cylSpec(0.022, 0.036, 0.22, 8, -1.48 + i * 0.14, 2.17, -0.78, syrupCols[i]));
      solidParts.push(cylSpec(0.012, 0.012, 0.06, 6, -1.48 + i * 0.14, 2.30, -0.78, bronze));
    }
    // 叠放白色拿铁杯
    for (let c = 0; c < 3; c++) {
      solidParts.push(cylSpec(0.042, 0.034, 0.075, 8, -0.82 + c * 0.11, 2.10, -0.78, 0xfaf7ef));
      solidParts.push(cylSpec(0.042, 0.034, 0.075, 8, -0.82 + c * 0.11, 2.18, -0.78, 0xfaf7ef));
    }

    // 3) 车库级精雕双头商用半自动意式咖啡机 + 锥刀磨豆机（一眼可辨！）
    const esX = -2.38;
    const esZ = -0.34;
    // 机身（拉丝铬银倒角主体 + 墨绿侧颊板 + 复古铜装饰带）
    solidParts.push(beveledSpec(0.68, 0.42, 0.42, 0.05, 0.016, esX, 1.39, esZ, chrome));
    solidParts.push(beveledSpec(0.06, 0.44, 0.44, 0.03, 0.012, esX - 0.34, 1.39, esZ, deepGreen));
    solidParts.push(beveledSpec(0.06, 0.44, 0.44, 0.03, 0.012, esX + 0.34, 1.39, esZ, deepGreen));
    solidParts.push(boxSpec(0.66, 0.065, 0.02, esX, 1.50, esZ + 0.215, bronze));
    // 不锈钢沥水盘与黑色格栅
    solidParts.push(beveledSpec(0.66, 0.06, 0.18, 0.02, 0.008, esX, 1.21, esZ + 0.28, chrome));
    solidParts.push(boxSpec(0.58, 0.015, 0.13, esX, 1.245, esZ + 0.28, inkSlate));
    // 双萃取冲煮头 + 倾斜黑柄手柄 + 两侧蒸汽棒
    for (const gx of [esX - 0.15, esX + 0.15]) {
      solidParts.push(cylSpec(0.044, 0.038, 0.085, 10, gx, 1.39, esZ + 0.26, chrome));
      solidParts.push(cylSpec(0.040, 0.036, 0.042, 10, gx, 1.34, esZ + 0.26, inkSlate));
      solidParts.push(cylSpec(0.014, 0.018, 0.16, 6, gx, 1.33, esZ + 0.36, inkSlate, [Math.PI / 2 + 0.15, 0, 0]));
    }
    solidParts.push(cylSpec(0.009, 0.009, 0.18, 6, esX - 0.27, 1.34, esZ + 0.25, chrome, [0.22, 0, 0.20]));
    solidParts.push(cylSpec(0.009, 0.009, 0.18, 6, esX + 0.27, 1.34, esZ + 0.25, chrome, [0.22, 0, -0.20]));
    // 圆形压力表 + 顶部温杯护栏与 4 只浓缩瓷杯
    solidParts.push(cylSpec(0.038, 0.038, 0.02, 10, esX, 1.49, esZ + 0.22, 0xfaf7ef, [Math.PI / 2, 0, 0]));
    solidParts.push(boxSpec(0.62, 0.04, 0.018, esX, 1.62, esZ + 0.18, chrome));
    solidParts.push(boxSpec(0.62, 0.04, 0.018, esX, 1.62, esZ - 0.18, chrome));
    for (let c = 0; c < 4; c++) {
      solidParts.push(cylSpec(0.034, 0.026, 0.068, 8, esX - 0.21 + c * 0.14, 1.635, esZ, 0xfaf7ef));
    }
    // 伴生锥刀磨豆机（机座 + 咖啡豆仓）
    const grX = -2.90;
    solidParts.push(beveledSpec(0.18, 0.28, 0.20, 0.03, 0.01, grX, 1.32, esZ, inkSlate));
    solidParts.push(cylSpec(0.088, 0.042, 0.18, 10, grX, 1.54, esZ, coffeeDark));
    solidParts.push(cylSpec(0.092, 0.092, 0.022, 10, grX, 1.64, esZ, inkSlate));

    // 4) 精品手冲吧台组（实木双孔滤架 + V60 陶瓷滤杯 + 分享壶 + 细口手冲壶 + 电子秤）
    const poX = -1.56;
    const poZ = 0.06;
    solidParts.push(boxSpec(0.56, 0.026, 0.18, poX, 1.19, poZ, cedarDark));
    solidParts.push(boxSpec(0.56, 0.026, 0.14, poX, 1.38, poZ, cedarDark));
    solidParts.push(boxSpec(0.032, 0.20, 0.14, poX - 0.25, 1.285, poZ, cedarDark));
    solidParts.push(boxSpec(0.032, 0.20, 0.14, poX + 0.25, 1.285, poZ, cedarDark));
    for (const [dx, dripCol] of [[-0.12, 0xfaf7ef], [0.12, liujiangGreen]]) {
      // V60 锥形陶瓷滤杯
      solidParts.push(cylSpec(0.062, 0.018, 0.095, 10, poX + dx, 1.43, poZ, dripCol));
      // 下方咖啡液分享壶
      solidParts.push(cylSpec(0.044, 0.064, 0.105, 10, poX + dx, 1.255, poZ, coffeeDark));
    }
    // 细口鹅颈手冲壶（哑光黑 + 胡桃木顶珠 + 细弯壶嘴）
    const ktX = -1.16;
    const ktZ = -0.22;
    const kettleProfile = [
      [0.066, 0.0],
      [0.072, 0.03],
      [0.060, 0.14],
      [0.052, 0.165],
      [0.010, 0.175],
    ];
    solidParts.push(boxSpec(0.16, 0.02, 0.16, ktX, 1.185, ktZ, inkSlate));
    solidParts.push(latheSpec(kettleProfile, 12, ktX, 1.195, ktZ, inkSlate));
    solidParts.push(cylSpec(0.016, 0.014, 0.028, 8, ktX, 1.38, ktZ, cedar));
    solidParts.push(cylSpec(0.008, 0.011, 0.13, 6, ktX + 0.085, 1.29, ktZ, inkSlate, [0, 0, -0.58]));
    solidParts.push(torusSpec(0.042, 0.009, 6, 10, ktX - 0.065, 1.285, ktZ, inkSlate, [0, 0, Math.PI * 0.5], Math.PI));
    // 出杯台 2 只拉花拿铁杯
    solidParts.push(cylSpec(0.044, 0.034, 0.088, 10, -1.68, 1.22, 0.36, 0xfaf7ef));
    solidParts.push(cylSpec(0.040, 0.040, 0.012, 10, -1.68, 1.262, 0.36, 0xc99668));
    solidParts.push(cylSpec(0.044, 0.034, 0.088, 10, -1.48, 1.22, 0.38, sage));

    // 5) 玻璃点心展示柜内部陈列（底座 + 双层橡木托盘 + 黄油牛角包 + 抹茶/莓果千层 + 蛋挞）
    const shX = -0.66;
    const shZ = 0.08;
    solidParts.push(beveledSpec(0.80, 0.05, 0.48, 0.02, 0.008, shX, 1.20, shZ, inkSlate));
    solidParts.push(boxSpec(0.72, 0.022, 0.38, shX, 1.235, shZ, oakSlab));
    solidParts.push(boxSpec(0.68, 0.020, 0.28, shX, 1.43, shZ - 0.04, oakSlab));
    // 展示柜细黑金属包边骨架（仅 16mm 细框，凸显透明玻璃感）
    for (const fx of [shX - 0.39, shX + 0.39]) {
      solidParts.push(boxSpec(0.018, 0.46, 0.018, fx, 1.45, shZ - 0.23, inkSlate));
      solidParts.push(boxSpec(0.018, 0.46, 0.018, fx, 1.45, shZ + 0.16, inkSlate, [-0.16, 0, 0]));
    }
    solidParts.push(boxSpec(0.80, 0.018, 0.018, shX, 1.68, shZ - 0.23, inkSlate));
    solidParts.push(boxSpec(0.80, 0.018, 0.018, shX, 1.68, shZ + 0.12, inkSlate));
    // 底层：3 只金黄法式牛角可颂 + 2 只葡式蛋挞
    for (let k = 0; k < 3; k++) {
      solidParts.push(torusSpec(0.046, 0.022, 6, 10, shX - 0.22 + k * 0.12, 1.27, shZ + 0.04, k === 1 ? 0xdca04e : 0xcf8c3d, [Math.PI / 2, 0, k * 0.5], Math.PI * 1.35));
    }
    for (let t = 0; t < 2; t++) {
      solidParts.push(cylSpec(0.044, 0.032, 0.032, 10, shX + 0.18 + t * 0.11, 1.26, shZ + 0.05, 0xd8a156));
      solidParts.push(cylSpec(0.035, 0.035, 0.010, 10, shX + 0.18 + t * 0.11, 1.278, shZ + 0.05, 0xf6cf6d));
    }
    // 上层：抹茶千层与紫荆莓果蛋糕切件
    solidParts.push(boxSpec(0.11, 0.085, 0.09, shX - 0.16, 1.485, shZ - 0.03, 0x6c9c64));
    solidParts.push(boxSpec(0.114, 0.018, 0.094, shX - 0.16, 1.525, shZ - 0.03, 0xfaf2e2));
    solidParts.push(boxSpec(0.11, 0.085, 0.09, shX + 0.04, 1.485, shZ - 0.03, 0xe896aa));
    solidParts.push(boxSpec(0.114, 0.018, 0.094, shX + 0.04, 1.525, shZ - 0.03, 0xfaf2e2));
    solidParts.push(cylSpec(0.068, 0.068, 0.072, 10, shX + 0.22, 1.478, shZ - 0.03, 0xd99b4e));

    // 6) 纤细法式露台小圆桌 × 2 + 真实镂空弧背铁艺咖啡椅 × 4（彻底告别粗圆筒椅背！）
    const bistroSpots = [
      [1.38, -0.78],
      [1.76, 1.02],
    ];
    for (let bi = 0; bi < bistroSpots.length; bi++) {
      const [bx, bz] = bistroSpots[bi];
      // 铸铁旋削柱脚 + 奶油大理石圆桌面 + 古铜包边
      solidParts.push(cylSpec(0.24, 0.28, 0.04, 12, bx, 0.16, bz, inkSlate));
      solidParts.push(cylSpec(0.036, 0.050, 0.72, 10, bx, 0.52, bz, inkSlate));
      solidParts.push(cylSpec(0.45, 0.44, 0.038, 16, bx, 0.89, bz, marbleTop));
      solidParts.push(torusSpec(0.45, 0.014, 6, 16, bx, 0.89, bz, bronze, [Math.PI / 2, 0, 0]));
      // 露台伞中心实木杆
      solidParts.push(cylSpec(0.026, 0.030, 2.38, 8, bx, 1.33, bz, cedar));
      // 桌面精致冰美式/拿铁饮品杯与小甜点盘
      solidParts.push(cylSpec(0.038, 0.030, 0.11, 8, bx - 0.16, 0.96, bz - 0.08, 0x875432));
      solidParts.push(cylSpec(0.039, 0.037, 0.035, 8, bx - 0.16, 1.01, bz - 0.08, 0xf7eee0));
      solidParts.push(cylSpec(0.005, 0.005, 0.15, 5, bx - 0.15, 1.03, bz - 0.08, liujiangGreen, [0.16, 0, 0.12]));
      solidParts.push(cylSpec(0.09, 0.075, 0.016, 10, bx + 0.15, 0.92, bz + 0.09, 0xfaf7ef));
      solidParts.push(torusSpec(0.032, 0.014, 6, 8, bx + 0.15, 0.94, bz + 0.09, 0xdca04e, [Math.PI / 2, 0, 0.6], Math.PI * 1.35));

      // 2 把精致镂空弧背小咖啡椅
      for (const sgn of [-1, 1]) {
        const cx = bx + sgn * 0.76;
        const cz = bz + (bi === 0 ? sgn * 0.08 : -sgn * 0.08);
        addSeat(pocket, cx, 0.607, cz, Math.atan2(bx - cx, bz - cz), '咖啡椅', { desk: true });
        // 纤细暖木圆座面
        solidParts.push(cylSpec(0.20, 0.195, 0.034, 12, cx, 0.59, cz, cedar));
        // 4 条纤细外撇铁艺椅腿
        for (const [lx, lz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) {
          solidParts.push(cylSpec(0.013, 0.015, 0.45, 6, cx + lx, 0.365, cz + lz, inkSlate));
        }
        // 镂空半圆弧形木靠背 + 3 根竖向细铁立柱（优雅通透！）
        const arcStart = sgn > 0 ? -Math.PI * 0.42 : Math.PI * 0.58;
        solidParts.push(torusSpec(0.20, 0.022, 6, 12, cx, 0.90, cz, cedar, [Math.PI / 2, 0, arcStart], Math.PI * 0.84));
        for (let sp = -1; sp <= 1; sp++) {
          const sa = (sgn > 0 ? 0 : Math.PI) + sp * 0.56;
          solidParts.push(cylSpec(0.011, 0.011, 0.31, 6, cx + Math.cos(sa) * 0.19, 0.745, cz + Math.sin(sa) * 0.19, inkSlate));
        }
      }
    }

    // 7) 实木折叠 A 字黑板菜单架（面向过往步行街客流）
    const abX = 0.24;
    const abZ = 1.66;
    const abRot = -0.26;
    solidParts.push(beveledSpec(0.66, 1.08, 0.048, 0.03, 0.012, abX, 0.66, abZ, cedarDark, [-0.16, abRot, 0]));
    solidParts.push(beveledSpec(0.66, 1.08, 0.048, 0.03, 0.012, abX - 0.07, 0.66, abZ - 0.26, cedarDark, [0.16, abRot, 0]));
    solidParts.push(cylSpec(0.016, 0.016, 0.64, 6, abX - 0.035, 1.17, abZ - 0.13, bronze, [0, abRot, Math.PI / 2]));

    // 8) 露台两端纤细暖光串灯黑钢立柱（支撑露台上空爱迪生串灯）
    for (const pz of [-1.92, 1.92]) {
      solidParts.push(cylSpec(0.048, 0.068, 0.08, 8, 3.44, 0.18, pz, inkSlate));
      solidParts.push(cylSpec(0.028, 0.034, 2.74, 8, 3.44, 1.55, pz, inkSlate));
      solidParts.push(cylSpec(0.042, 0.042, 0.04, 8, 3.44, 2.94, pz, bronze));
    }

    // 9) 整洁倒角暖石材围边紫荆花槽 × 3
    const troughs = [
      [-3.44, 0.96, 0.58, 2.26],
      [-1.58, 1.98, 2.52, 0.58],
      [3.44, 0.06, 0.58, 2.58],
    ];
    const cafeFlowerClusters = [];
    const cafeGreenClusters = [];
    for (let ti = 0; ti < troughs.length; ti++) {
      const [tx, tz, tw, td] = troughs[ti];
      solidParts.push(beveledSpec(tw, 0.42, td, 0.06, 0.02, tx, 0.35, tz, warmStone));
      solidParts.push(beveledSpec(tw + 0.07, 0.065, td + 0.07, 0.07, 0.018, tx, 0.58, tz, stoneCap));
      solidParts.push(boxSpec(tw - 0.12, 0.04, td - 0.12, tx, 0.57, tz, 0x544234));
      for (let i = 0; i < 3; i++) {
        const f = (i + 0.5) / 3 - 0.5;
        const fx = tx + (tw > td ? f * (tw - 0.55) : 0);
        const fz = tz + (td > tw ? f * (td - 0.55) : 0);
        cafeGreenClusters.push({ x: fx, baseY: 0.56, z: fz, r: 0.34, h: 0.44, count: 7, seed: 2.3 + ti * 2.7 + i * 1.5 });
        cafeFlowerClusters.push({ x: fx, baseY: 0.66, z: fz, r: 0.32, h: 0.48, count: 7, seed: 4.9 + ti * 3.1 + i * 1.9 });
      }
    }

    const solidGeo = mergeColorBucket(solidParts, 'CoffeeCorner_Solid_v4');
    disposables.push(solidGeo);
    registerSolidMesh(pocket, new THREE.Mesh(solidGeo, solidToonMat), true);

    // 透明镂空紫荆花与绿植花境（0 IcosahedronGeometry 雪球！）
    const cafeGreenGeo = buildCutoutAnimeFoliageClusterGeo(
      'CoffeeCorner_GreenCutout',
      generateShrubCutoutCards(cafeGreenClusters),
      0.78,
      [0xa8c6a6, 0x5c9472, 0x386e5c],
      2.1
    );
    const cafeFlowerGeo = buildCutoutAnimeFoliageClusterGeo(
      'CoffeeCorner_BauhiniaCutout',
      generateShrubCutoutCards(cafeFlowerClusters),
      0.86,
      [0xf8e2ea, 0xefc2d2, 0xd89cb4],
      3.7
    );
    disposables.push(cafeGreenGeo, cafeFlowerGeo);
    const cafeGreenMesh = new THREE.Mesh(cafeGreenGeo, shrubCutoutMat);
    cafeGreenMesh.castShadow = true;
    cafeGreenMesh.receiveShadow = true;
    cafeGreenMesh.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout planter greenery
    const cafeBlossoms = new THREE.Mesh(cafeFlowerGeo, bauhiniaCutoutMat);
    cafeBlossoms.castShadow = true;
    cafeBlossoms.receiveShadow = true;
    cafeBlossoms.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout bauhinia flower trough
    pocket.add(cafeGreenMesh, cafeBlossoms);

    // 透明斜玻璃点心展示柜玻璃罩（清晰透视内部牛角包与千层蛋糕）
    const glassParts = [
      // 前斜玻璃面
      (() => { const g = new THREE.PlaneGeometry(0.76, 0.45); g.rotateX(-0.16); g.translate(shX, 1.45, shZ + 0.16); return g; })(),
      // 顶面玻璃
      (() => { const g = new THREE.PlaneGeometry(0.76, 0.34); g.rotateX(-Math.PI / 2); g.translate(shX, 1.68, shZ - 0.05); return g; })(),
      // 两侧端面玻璃
      (() => { const g = new THREE.PlaneGeometry(0.38, 0.44); g.rotateY(Math.PI / 2); g.translate(shX - 0.385, 1.45, shZ - 0.03); return g; })(),
      (() => { const g = new THREE.PlaneGeometry(0.38, 0.44); g.rotateY(-Math.PI / 2); g.translate(shX + 0.385, 1.45, shZ - 0.03); return g; })(),
    ];
    const vitrineGeo = mergeGeometries(glassParts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    for (const g of glassParts) g.dispose();
    disposables.push(vitrineGeo);
    const pastryVitrine = new THREE.Mesh(vitrineGeo, glassMat);
    pastryVitrine.userData.skipAnimeOutline = true;
    pastryVitrine.userData.obstacle = false; // collision-allow-passthrough: counter transparent glass pastry showcase
    pocket.add(pastryVitrine);
    hideInClayMeshes.push(pastryVitrine);

    // 10) 高空遮阳屋顶 + 精致条纹荷叶帆布遮阳棚 + 2 座八角拼色露台伞 + 爱迪生串灯细钢索（obstacle = false）
    const canopyParts = [
      // 建筑微坡立边咬口屋顶（暖木吊顶底面 + 奶油灰泥檐口 + 柳江复古绿立边屋面板）
      beveledSpec(3.48, 0.11, 2.30, 0.06, 0.018, barCx, 2.50, barCz, creamStucco),
      boxSpec(3.32, 0.04, 2.12, barCx, 2.435, barCz, cedar),
      beveledSpec(3.58, 0.12, 2.40, 0.07, 0.02, barCx, 2.61, barCz, liujiangGreen, [0.05, 0, 0]),
    ];
    // 屋顶立边咬口竖肋
    for (let rx = -3.25; rx <= -0.05; rx += 0.40) {
      canopyParts.push(boxSpec(0.035, 0.055, 2.36, rx, 2.68, barCz, deepGreen, [0.05, 0, 0]));
    }
    // 观江侧 (-Z) 纤细雪松木挑檐遮阳格栅
    canopyParts.push(boxSpec(3.26, 0.06, 0.06, barCx, 2.44, -1.96, cedarDark));
    for (let lx = -3.16; lx <= -0.14; lx += 0.25) {
      canopyParts.push(boxSpec(0.042, 0.05, 0.62, lx, 2.44, -1.68, cedar));
    }
    // 正面 (+Z 街景侧) 精致柳江绿×奶油白斜拉条纹帆布荷叶遮阳棚（彻底替代粗大青色圆筒！）
    appendCrispScallopedAwning(canopyParts, -3.22, -0.08, 8, 2.38, 0.34, 0.96, 0.38, liujiangGreen, 0xf7efd9, inkSlate);

    // 2 座八角拼色露台遮阳伞（奶油白 × 淡鼠尾草绿）
    appendOctagonalUmbrellaCanopy(canopyParts, 1.38, 2.16, -0.78, 1.36, 0.44, 0xf7efd9, sage, cedar);
    appendOctagonalUmbrellaCanopy(canopyParts, 1.76, 2.16, 1.02, 1.36, 0.44, 0xf7efd9, sage, cedar);

    // 吧台内 3 盏复古黄铜圆锥吊灯罩
    for (const px of [-2.32, -1.65, -0.98]) {
      canopyParts.push(cylSpec(0.008, 0.008, 0.36, 5, px, 2.26, -0.18, inkSlate));
      canopyParts.push(cylSpec(0.032, 0.115, 0.085, 10, px, 2.06, -0.18, bronze));
    }

    // 露台上空爱迪生串灯细黑电线（从咖啡亭屋檐拉向露台两根黑钢立柱）
    const stringSpans = [
      [[-0.08, 2.52, 0.28], [3.44, 2.86, 1.92]],
      [[-0.08, 2.52, -1.38], [3.44, 2.86, -1.92]],
      [[3.44, 2.86, -1.92], [3.44, 2.86, 1.92]],
    ];
    const cafeBulbs = [];
    for (const [pA, pB] of stringSpans) {
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs;
        const u1 = (i + 1) / segs;
        const sag0 = 4 * u0 * (1 - u0) * 0.22;
        const sag1 = 4 * u1 * (1 - u1) * 0.22;
        const ax = pA[0] + (pB[0] - pA[0]) * u0;
        const ay = pA[1] + (pB[1] - pA[1]) * u0 - sag0;
        const az = pA[2] + (pB[2] - pA[2]) * u0;
        const bx = pA[0] + (pB[0] - pA[0]) * u1;
        const by = pA[1] + (pB[1] - pA[1]) * u1 - sag1;
        const bz = pA[2] + (pB[2] - pA[2]) * u1;
        const segLen = Math.hypot(bx - ax, by - ay, bz - az);
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const mz = (az + bz) * 0.5;
        const yawW = Math.atan2(bx - ax, bz - az);
        const pitchW = -Math.asin(THREE.MathUtils.clamp((by - ay) / Math.max(0.001, segLen), -1, 1));
        canopyParts.push(boxSpec(0.012, 0.012, segLen, mx, my, mz, inkSlate, [pitchW, yawW, 0]));
        if (i > 0) {
          // 暖光爱迪生水滴灯泡（带细灯座）
          canopyParts.push(cylSpec(0.016, 0.014, 0.036, 6, ax, ay - 0.025, az, inkSlate));
          cafeBulbs.push(cylSpec(0.022, 0.038, 0.078, 8, ax, ay - 0.075, az, 0xffe4a8));
        }
      }
    }
    // 屋檐前侧串灯灯泡 + 吧台 3 盏黄铜吊灯暖灯泡
    for (let i = 0; i < 8; i++) {
      const bx = -3.02 + (i / 7) * 2.74;
      cafeBulbs.push(cylSpec(0.018, 0.032, 0.066, 8, bx, 1.97, 1.24, 0xffe4a8));
    }
    for (const px of [-2.32, -1.65, -0.98]) {
      cafeBulbs.push(cylSpec(0.034, 0.044, 0.064, 8, px, 2.00, -0.18, 0xffdf9e));
    }

    // 屋顶双面实木边框招牌框（+Z 滨江路主招牌 & -Z 柳江步道副招牌）
    canopyParts.push(beveledSpec(2.58, 0.62, 0.08, 0.04, 0.014, barCx, 2.98, 0.34, cedarDark));
    canopyParts.push(beveledSpec(2.26, 0.54, 0.07, 0.04, 0.012, barCx, 2.94, -1.42, cedarDark));

    const canopyGeo = mergeColorBucket(canopyParts, 'CoffeeCorner_RoofAndCanopies_v4');
    disposables.push(canopyGeo);
    const parasolTops = new THREE.Mesh(canopyGeo, solidToonMat);
    parasolTops.castShadow = true;
    parasolTops.receiveShadow = true;
    parasolTops.userData.obstacle = false; // collision-allow-passthrough: overhead architectural roof, scalloped awning and parasols
    pocket.add(parasolTops);
    pbrEntries.push({ mesh: parasolTops, toonMat: solidToonMat });

    // 双面 0-Emoji 精致品牌灯箱招牌面
    const cafeTex = createCoffeeFasciaTexture();
    if (cafeTex) disposables.push(cafeTex);
    const cafeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: cafeTex,
    });
    disposables.push(cafeMat);
    const frontSignGeo = new THREE.PlaneGeometry(2.44, 0.52);
    disposables.push(frontSignGeo);
    const cafeSignFront = new THREE.Mesh(frontSignGeo, cafeMat);
    cafeSignFront.position.set(barCx, 2.98, 0.39);
    cafeSignFront.userData.skipAnimeOutline = true;
    cafeSignFront.userData.obstacle = false; // collision-allow-passthrough: overhead cafe signboard
    pocket.add(cafeSignFront);
    hideInClayMeshes.push(cafeSignFront);

    const rearSignGeo = new THREE.PlaneGeometry(2.12, 0.45);
    disposables.push(rearSignGeo);
    const cafeSignRear = new THREE.Mesh(rearSignGeo, cafeMat);
    cafeSignRear.position.set(barCx, 2.94, -1.465);
    cafeSignRear.rotation.y = Math.PI;
    cafeSignRear.userData.skipAnimeOutline = true;
    cafeSignRear.userData.obstacle = false; // collision-allow-passthrough: overhead river-facing cafe signboard
    pocket.add(cafeSignRear);
    hideInClayMeshes.push(cafeSignRear);

    // A 字木黑板菜单贴面（0 Emoji）
    const coffeeMenuTex = createCoffeeMenuBoardTexture();
    if (coffeeMenuTex) disposables.push(coffeeMenuTex);
    const coffeeMenuMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: coffeeMenuTex,
    });
    disposables.push(coffeeMenuMat);
    const coffeeMenuGeo = new THREE.PlaneGeometry(0.56, 0.96);
    disposables.push(coffeeMenuGeo);
    const coffeeMenuFace = new THREE.Mesh(coffeeMenuGeo, coffeeMenuMat);
    coffeeMenuFace.position.set(abX + 0.008, 0.67, abZ + 0.032);
    coffeeMenuFace.rotation.set(-0.16, abRot, 0);
    coffeeMenuFace.userData.skipAnimeOutline = true;
    coffeeMenuFace.userData.obstacle = false; // collision-allow-passthrough: chalkboard menu face on solid A-frame
    pocket.add(coffeeMenuFace);
    hideInClayMeshes.push(coffeeMenuFace);

    const cafeBulbGeo = mergeColorBucket(cafeBulbs, 'CoffeeCorner_EdisonBulbs_v4');
    disposables.push(cafeBulbGeo);
    const cafeLightMesh = new THREE.Mesh(cafeBulbGeo, bulbMat);
    cafeLightMesh.userData.skipAnimeOutline = true;
    cafeLightMesh.userData.noOutline = true;
    cafeLightMesh.userData.obstacle = false; // collision-allow-passthrough: overhead Edison string lights
    pocket.add(cafeLightMesh);
    hideInClayMeshes.push(cafeLightMesh);

    group.add(pocket);
  }

  /* --------------------------------------------------------------------------
   * 3. 风情港滨江观景带 · 双组亲水花境木栈休息角
   * -------------------------------------------------------------------------- */
  const buildFengqingPocket = (site, tag, seedBase) => {
    const baseY = sampleSiteGroundY(site.x, site.z, collision, mapCtx);
    const pocket = new THREE.Group();
    pocket.name = `MicroLandmark_FengqingRest_${tag}`;
    pocket.position.set(site.x, baseY, site.z);
    pocket.rotation.y = site.yaw;

    const stone = 0xe6decb;
    const stoneCap = 0xf2eadc;
    const soil = 0x544234;
    const cedar = 0x946747;
    const iron = 0x303937;

    const solidParts = [];
    const greenClusters = [];
    const flowerClusters = [];

    for (const sgn of [-1, 1]) {
      const fx = sgn * 2.45;
      solidParts.push(beveledSpec(2.68, 0.42, 1.34, 0.12, 0.03, fx, 0.21, -0.45, stone));
      solidParts.push(beveledSpec(2.80, 0.09, 1.46, 0.14, 0.025, fx, 0.44, -0.45, stoneCap));
      solidParts.push(boxSpec(2.38, 0.05, 1.06, fx, 0.44, -0.45, soil));
      for (let i = 0; i < 3; i++) {
        const lx = fx - 0.78 + i * 0.78;
        greenClusters.push({ x: lx, baseY: 0.48, z: -0.48, r: 0.44, h: 0.62, count: 9, seed: seedBase + sgn * 3 + i });
        if (i === 1) {
          flowerClusters.push({ x: lx, baseY: 0.62, z: -0.38, r: 0.36, h: 0.50, count: 8, seed: seedBase + sgn * 5 + 1.4 });
        }
      }
      solidParts.push(cylSpec(0.068, 0.095, 0.64, 10, fx + sgn * 1.22, 0.32, 0.36, iron));
      solidParts.push(cylSpec(0.098, 0.098, 0.04, 10, fx + sgn * 1.22, 0.80, 0.36, iron));
    }

    for (const seg of [
      { x: -0.68, z: 0.22, ry: 0.12 },
      { x: 0.68, z: 0.22, ry: -0.12 },
    ]) {
      for (const slatZ of [-0.16, 0.0, 0.16]) {
        solidParts.push(beveledSpec(1.32, 0.055, 0.13, 0.02, 0.01, seg.x, 0.46, seg.z + slatZ, cedar, [0, seg.ry, 0]));
      }
      for (const backY of [0.64, 0.80]) {
        solidParts.push(beveledSpec(1.32, 0.13, 0.05, 0.02, 0.01, seg.x, backY, seg.z - 0.24, cedar, [-0.14, seg.ry, 0]));
      }
      for (const armX of [-0.52, 0.52]) {
        solidParts.push(beveledSpec(0.07, 0.44, 0.46, 0.03, 0.012, seg.x + armX, 0.22, seg.z, iron, [0, seg.ry, 0]));
        solidParts.push(torusSpec(0.14, 0.025, 6, 10, seg.x + armX, 0.52, seg.z + 0.02, iron, [0, Math.PI / 2 + seg.ry, 0], Math.PI));
      }
    }

    const solidGeo = mergeColorBucket(solidParts, `FengqingRest_${tag}_Solid_v3`);
    disposables.push(solidGeo);
    registerSolidMesh(pocket, new THREE.Mesh(solidGeo, solidToonMat), true);

    const greenGeo = buildCutoutAnimeFoliageClusterGeo(
      `FengqingRest_${tag}_GreenCutout`,
      generateShrubCutoutCards(greenClusters),
      0.78,
      [0xa8c6a6, 0x5c9472, 0x386e5c],
      seedBase
    );
    const flowerGeo = buildCutoutAnimeFoliageClusterGeo(
      `FengqingRest_${tag}_FlowerCutout`,
      generateShrubCutoutCards(flowerClusters),
      0.86,
      [0xf8e2ea, 0xefc2d2, 0xd89cb4],
      seedBase + 2.2
    );
    disposables.push(greenGeo, flowerGeo);
    const greenMesh = new THREE.Mesh(greenGeo, shrubCutoutMat);
    greenMesh.castShadow = true;
    greenMesh.receiveShadow = true;
    greenMesh.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout planter shrubs
    const flowerMesh = new THREE.Mesh(flowerGeo, bauhiniaCutoutMat);
    flowerMesh.castShadow = true;
    flowerMesh.receiveShadow = true;
    flowerMesh.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout planter flowers
    pocket.add(greenMesh, flowerMesh);

    const glowParts = [
      cylSpec(0.068, 0.068, 0.15, 10, -3.67, 0.71, 0.36, 0xf4dfaf),
      cylSpec(0.068, 0.068, 0.15, 10, 3.67, 0.71, 0.36, 0xf4dfaf),
    ];
    const glowGeo = mergeColorBucket(glowParts, `FengqingRest_${tag}_BollardGlow`);
    disposables.push(glowGeo);
    const lanternCap = new THREE.Mesh(glowGeo, bulbMat);
    lanternCap.userData.skipAnimeOutline = true;
    lanternCap.userData.noOutline = true;
    lanternCap.userData.obstacle = false; // collision-allow-passthrough: bollard lamp lens cap
    pocket.add(lanternCap);
    hideInClayMeshes.push(lanternCap);

    group.add(pocket);
  };

  buildFengqingPocket(GOLDEN_AXIS_MICRO_SITES.fengqingRestWest, 'West', 1.1);
  buildFengqingPocket(GOLDEN_AXIS_MICRO_SITES.fengqingRestEast, 'East', 5.7);

  group.userData.extraObstacleMeshes = extraObstacleMeshes;
  group.userData.walkableMeshes = walkableMeshes;

  let currentPbrMix = 1.0;

  function setPbrMix(mix) {
    const m = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 1.0, 0, 1);
    currentPbrMix = m;
    steamUniforms.uPbrMix.value = m;
    const useClay = m <= 0.05;
    for (let i = 0; i < pbrEntries.length; i++) {
      const e = pbrEntries[i];
      e.mesh.material = useClay ? clayMat : e.toonMat;
    }
    for (let i = 0; i < hideInClayMeshes.length; i++) {
      hideInClayMeshes[i].visible = !useClay;
    }
  }

  function update(dt = 0.016, elapsed = 0, nightGlow = 0.08) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    steamUniforms.uTime.value = Number.isFinite(elapsed) ? elapsed : steamUniforms.uTime.value + safeDt;
    const ng = Number.isFinite(nightGlow) ? THREE.MathUtils.clamp(nightGlow, 0, 1.35) : 0.08;
    const shimmer = 0.96 + 0.04 * Math.sin(steamUniforms.uTime.value * 2.6);
    bulbMat.color.copy(bulbDayColor).lerp(bulbNightColor, Math.min(1, ng)).multiplyScalar(1.0 + ng * 0.25 * shimmer);
  }

  function getStats() {
    return {
      pockets: 4,
      extraObstacles: extraObstacleMeshes.length,
      walkableDecks: walkableMeshes.length,
      pbrMix: currentPbrMix,
    };
  }

  function dispose() {
    for (let i = 0; i < disposables.length; i++) {
      if (disposables[i] && typeof disposables[i].dispose === 'function') {
        disposables[i].dispose();
      }
    }
    disposables.length = 0;
    extraObstacleMeshes.length = 0;
    walkableMeshes.length = 0;
    while (group.children.length > 0) group.remove(group.children[0]);
  }

  group.userData.update = update;
  group.userData.setPbrMix = setPbrMix;
  group.userData.getStats = getStats;
  group.userData.dispose = dispose;

  return { group, update, setPbrMix, getStats, dispose };
}
