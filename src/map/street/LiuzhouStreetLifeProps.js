import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import { createEBike } from '../../player/EBike.js';
import { createWulingMiniEV } from '../../player/WulingMiniEV.js';

/**
 * 网上柳州 · 纯代码三渲二复古日漫街头烟火气道具套件（LiuzhouStreetLifeProps）
 *
 * - 100% 遵守 art-style-contract.md：
 *   * 0 `MeshStandardMaterial`（全部实体材质严格使用 `MeshToonMaterial` + `getAnimeToonGradient('crisp3')`，完整支持 Clay 白模切换）；
 *   * 100% 复用 `src/player/EBike.js`（真实柳快送电动车）与 `src/player/WulingMiniEV.js`（真实镂空座舱五菱宏光 Mini EV），零山寨翻模；
 *   * 统一锚定项目经典复古吉卜力 / 柳州色调（#387c70 / #28574f / #a8c6a6 / #f4dfaf / #d59f54 / #8b7960 / #c25542 / #303937）；
 *   * 0 `IcosahedronGeometry` 雪球植物、0 系统 Emoji、0 动态 PointLight / SpotLight。
 */

const CACHE = new Map();

const sharedUniforms = {
  uNightGlow: { value: 0.08 },
  uPbrMix: { value: 1.0 },
};

const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3();

function getCached(key, factory) {
  if (CACHE.has(key)) return CACHE.get(key);
  const v = factory();
  CACHE.set(key, v);
  return v;
}

function markShared(obj) {
  if (obj) {
    obj.userData = obj.userData || {};
    obj.userData.shared = true;
  }
  return obj;
}

function boxPart(w, h, d, x, y, z, color, rot = null, extras = null) {
  return {
    geo: new THREE.BoxGeometry(w, h, d),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
    extras,
  };
}

function cylPart(rt, rb, h, segs, x, y, z, color, rot = null, extras = null) {
  return {
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
    extras,
  };
}

function lathePart(pts2d, segs, x, y, z, color, rot = null, scale = null, extras = null) {
  const vecs = pts2d.map(([r, py]) => new THREE.Vector2(Math.max(0.002, r), py));
  return {
    geo: new THREE.LatheGeometry(vecs, segs),
    pos: [x, y, z],
    rot,
    scale,
    color,
    disposeSource: true,
    extras,
  };
}

/** 倒角圆润矩形挤出壳体 */
function buildBeveledBlockGeo(w, h, d, radius = 0.06, bevel = 0.024) {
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
  return geo;
}

/** 雕塑级单片舒展弯曲植物叶片几何（双面拱弯、尖端轻垂，彻底替代球体灌木） */
function buildCurvedLeafBladeGeo(length = 0.42, width = 0.16, arch = 0.11) {
  const segs = 4;
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * length;
    const y = Math.sin(t * Math.PI * 0.85) * arch - t * t * arch * 0.35;
    const w = Math.sin(Math.pow(t, 0.72) * Math.PI) * width * 0.5;
    positions.push(-w, y + 0.012, z);
    positions.push(0, y, z);
    positions.push(w, y + 0.012, z);
  }
  for (let i = 0; i < segs; i++) {
    const r0 = i * 3;
    const r1 = (i + 1) * 3;
    indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
    indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 为花池/盆栽添加自然放射状弯曲叶片与五瓣紫荆花簇（复古低饱和吉卜力配色，0 雪球） */
function appendBotanicalFoliageParts(parts, cx, baseY, cz, count, spreadR, leafLen, leafW, greens, blossomCols = null, seed = 1) {
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const ang = i * 2.39996 + seed * 1.37;
    const tier = i % 3;
    const rad = spreadR * (0.15 + 0.78 * Math.sqrt(u));
    const lx = cx + Math.cos(ang) * rad * 0.55;
    const lz = cz + Math.sin(ang) * rad * 0.55;
    const ly = baseY + tier * 0.075;
    const pitch = -(0.32 + tier * 0.22 + ((i * 19) % 7) * 0.04);
    const len = leafLen * (0.78 + ((i * 13) % 5) * 0.11);
    const w = leafW * (0.85 + ((i * 7) % 4) * 0.08);
    const col = greens[(i + tier) % greens.length];
    parts.push({
      geo: buildCurvedLeafBladeGeo(len, w, len * 0.28),
      pos: [lx, ly, lz],
      rot: [pitch, ang, ((i % 3) - 1) * 0.12],
      color: col,
      disposeSource: true,
    });
  }

  if (Array.isArray(blossomCols) && blossomCols.length > 0) {
    const flowerCount = Math.max(3, Math.floor(count / 3));
    for (let f = 0; f < flowerCount; f++) {
      const ang = f * 2.39996 + seed * 3.1;
      const r = spreadR * (0.25 + 0.58 * ((f + 0.5) / flowerCount));
      const fx = cx + Math.cos(ang) * r;
      const fz = cz + Math.sin(ang) * r;
      const fy = baseY + 0.22 + (f % 3) * 0.08;
      const pCol = blossomCols[f % blossomCols.length];
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2 + f * 0.5;
        parts.push({
          geo: buildCurvedLeafBladeGeo(0.11, 0.075, 0.03),
          pos: [fx, fy, fz],
          rot: [-0.28, pa, 0],
          color: pCol,
          disposeSource: true,
        });
      }
      parts.push(cylPart(0.022, 0.018, 0.03, 6, fx, fy + 0.015, fz, 0xf4dfaf));
    }
  }
}

/**
 * 从真实 `src/player/*` 模型组中提取全部可见实体几何（保留原模型 Baked Vertex Colors，跳过光束/假影/透明贴片）
 */
function extractRealVehicleGeometries(root, opts = {}) {
  const skipNames = opts.skipNames || /GroundBeam|BlobShadow|GlassDecal|MiddleBody/i;
  const fallbackColorMap = opts.fallbackColorMap || null;
  const paintTint = opts.paintTint ? new THREE.Color(opts.paintTint) : null;
  const tintMeshRe = opts.tintMeshRe || null;

  root.updateMatrixWorld(true);
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    if (skipNames.test(o.name || '')) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mat && mat.transparent && mat.opacity < 0.85) return;

    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();

    const count = g.attributes.position.count;
    if (!g.attributes.color) {
      const hex =
        (fallbackColorMap && fallbackColorMap(o.name || '')) ||
        (mat && mat.color ? mat.color.getHex() : 0xf4dfaf);
      _tmpColor.set(hex);
      const colArr = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        colArr[k * 3] = _tmpColor.r;
        colArr[k * 3 + 1] = _tmpColor.g;
        colArr[k * 3 + 2] = _tmpColor.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    } else if (paintTint && tintMeshRe && tintMeshRe.test(o.name || '')) {
      // 柔和调色：仅对亮色漆面顶点做轻度复古马卡龙染色，保持深色轮胎/塑料件原色
      const colAttr = g.attributes.color;
      const arr = new Float32Array(colAttr.array);
      for (let k = 0; k < count; k++) {
        const r = arr[k * 3];
        const gg = arr[k * 3 + 1];
        const b = arr[k * 3 + 2];
        const lum = r * 0.299 + gg * 0.587 + b * 0.114;
        if (lum > 0.36) {
          arr[k * 3] = r * (0.42 + paintTint.r * 0.62);
          arr[k * 3 + 1] = gg * (0.42 + paintTint.g * 0.62);
          arr[k * 3 + 2] = b * (0.42 + paintTint.b * 0.62);
        }
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }

    // 统一只保留 position / normal / color
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    }
    out.push(g);
  });

  if (out.length === 0) return null;
  const merged = mergeGeometries(out, false);
  for (let i = 0; i < out.length; i++) out[i].dispose();
  if (!merged) return null;
  merged.computeBoundingBox();
  // 精准落地 min.y = 0
  if (merged.boundingBox && Math.abs(merged.boundingBox.min.y) > 0.001) {
    merged.translate(0, -merged.boundingBox.min.y, 0);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function mergeLifeParts(parts, name, attrDefs = []) {
  const attrNames = attrDefs.map((d) => d.name);
  const normalized = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    const count = g.attributes.position.count;

    for (let a = 0; a < attrNames.length; a++) {
      const an = attrNames[a];
      const def = attrDefs[a];
      const val = p.extras && Number.isFinite(p.extras[an]) ? p.extras[an] : def.defaultValue;
      const arr = new Float32Array(count).fill(val);
      g.setAttribute(an, new THREE.BufferAttribute(arr, 1));
    }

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

    if (!p.keepExistingVertexColors || !g.attributes.color) {
      _tmpColor.set(p.color !== undefined ? p.color : 0xffffff);
      const colArr = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        colArr[k * 3] = _tmpColor.r;
        colArr[k * 3 + 1] = _tmpColor.g;
        colArr[k * 3 + 2] = _tmpColor.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    }

    const allowed = new Set(['position', 'normal', 'color', ...attrNames]);
    for (const k of Object.keys(g.attributes)) {
      if (!allowed.has(k)) g.deleteAttribute(k);
    }

    if (p.disposeSource) p.geo.dispose();
    normalized.push(g);
  }

  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < normalized.length; i++) normalized[i].dispose();
  if (!merged) {
    throw new Error(`[LiuzhouStreetLifeProps] mergeGeometries failed for ${name}`);
  }
  merged.name = name;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return markShared(merged);
}

/* ============================================================================
 * 1. 共享三渲二 MeshToonMaterial('crisp3')（0 MeshStandardMaterial，完整 Clay 同步）
 * ============================================================================ */

function getCleanToonPropMat() {
  return getCached('mat_lz_street_life_toon_crisp3_v1', () => {
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    mat.customProgramCacheKey = () => 'lz_streetlife_toon_clean_v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPbrMix = sharedUniforms.uPbrMix;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uPbrMix;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb = mix(vec3(0.91, 0.89, 0.86), diffuseColor.rgb, uPbrMix);
          `
        );
    };
    return markShared(mat);
  });
}

function getGlowToonPropMat() {
  return getCached('mat_lz_street_life_toon_glow_crisp3_v1', () => {
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    mat.customProgramCacheKey = () => 'lz_streetlife_toon_glow_v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNightGlow = sharedUniforms.uNightGlow;
      shader.uniforms.uPbrMix = sharedUniforms.uPbrMix;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlowMask;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlowMask = aGlow;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uNightGlow;\nuniform float uPbrMix;\nvarying float vGlowMask;'
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb = mix(vec3(0.91, 0.89, 0.86), diffuseColor.rgb, uPbrMix);
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * vGlowMask * mix(0.10, 0.92, clamp(uNightGlow, 0.0, 1.0)) * uPbrMix;
          `
        );
    };
    return markShared(mat);
  });
}

/* ============================================================================
 * 2. 六套柳州街头烟火气几何原型（100% 复用真实 EBike + WulingMiniEV + 复古吉卜力色板）
 * ============================================================================ */

/** 1) 真实 `createEBike` 复用停放组：白色非机动车停车标线框 + 3 辆真实微斜柳州电动车 */
function buildParkedScooterRowGeo(materials = null) {
  return getCached('geo_lz_real_ebike_row_v3', () => {
    const parts = [];
    const paintWhite = 0xf2ece0;

    // 地面白色非机动车停车标线框（3.06m × 1.98m，y = 0.015m）
    parts.push(boxPart(3.06, 0.014, 0.08, 0, 0.015, 0.96, paintWhite));
    parts.push(boxPart(3.06, 0.014, 0.08, 0, 0.015, -0.96, paintWhite));
    parts.push(boxPart(0.08, 0.014, 1.92, -1.49, 0.015, 0, paintWhite));
    parts.push(boxPart(0.08, 0.014, 1.92, 1.49, 0.015, 0, paintWhite));

    const slots = [
      { ox: -0.96, oz: 0.04, ry: 0.12, tint: 0x387c70 }, // 柳江复古青绿
      { ox: 0.00, oz: -0.05, ry: -0.07, tint: 0xf4dfaf }, // 暖象牙奶白
      { ox: 0.96, oz: 0.05, ry: 0.09, tint: 0xc26e5a },   // 陶红珊瑚
    ];

    const ebikeInstance = createEBike(materials, { isRemote: true });
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const bikeGeo = extractRealVehicleGeometries(ebikeInstance.group, {
        paintTint: s.tint,
        tintMeshRe: /EBikeBody|EBikeFork/i,
        fallbackColorMap: (name) => (/Lamp/i.test(name) ? 0xf7e8be : 0x303937),
      });
      if (!bikeGeo) continue;
      bikeGeo.rotateZ(0.055); // 脚撑微倾自然停放
      bikeGeo.rotateY(s.ry);
      bikeGeo.translate(s.ox, 0, s.oz);
      parts.push({ geo: bikeGeo, keepExistingVertexColors: true, disposeSource: true });
    }
    if (typeof ebikeInstance.dispose === 'function') ebikeInstance.dispose();

    return mergeLifeParts(parts, 'StreetLife_ParkedScooterRow');
  });
}

/** 2) 真实 `createWulingMiniEV` 复用停放车（原版镂空座舱 + 方向盘 + 车轮，零山寨翻模！） */
function buildParkedMiniEVGeo(materials = null) {
  return getCached('geo_lz_real_mini_ev_v3', () => {
    const miniInstance = createWulingMiniEV(materials, { isRemote: true });
    const miniGeo = extractRealVehicleGeometries(miniInstance.group, {
      skipNames: /GroundBeam|BlobShadow|GlassDecal|MiddleBody/i,
      paintTint: 0xa8c6a6, // 柔和吉卜力薄荷豆绿
      tintMeshRe: /MiniEvBodyPaint/i,
      fallbackColorMap: (name) => (/Lamp/i.test(name) ? 0xf7e8c2 : 0x303937),
    });
    if (typeof miniInstance.dispose === 'function') miniInstance.dispose();
    if (!miniGeo) {
      throw new Error('[LiuzhouStreetLifeProps] Failed to extract real WulingMiniEV geometry');
    }
    miniGeo.name = 'StreetLife_ParkedMiniEV';
    return markShared(miniGeo);
  });
}

/** 3) 复古吉卜力配色倒角冷饮售货机（20 瓶车削饮料瓶/易拉罐 + 夜间柔光橱窗） */
function buildVendingMachineGeo() {
  return getCached('geo_lz_vending_machine_v3', () => {
    const ivoryBody = 0xf4dfaf;
    const liujiangGreen = 0x387c70;
    const inkSlate = 0x303937;
    const glowPanel = 0xfaf2dc;
    const drinks = [0xc25542, 0x387c70, 0xd59f54, 0x628fa4, 0xa8c6a6];

    const bottleProfile = [
      [0.032, 0.0],
      [0.034, 0.08],
      [0.022, 0.11],
      [0.014, 0.13],
      [0.016, 0.145],
    ];

    const parts = [
      { geo: buildBeveledBlockGeo(1.18, 1.92, 0.76, 0.08, 0.03), pos: [0, 0.96, 0], color: ivoryBody, disposeSource: true, extras: { aGlow: 0 } },
      { geo: buildBeveledBlockGeo(1.20, 0.24, 0.78, 0.08, 0.028), pos: [0, 1.84, 0], color: liujiangGreen, disposeSource: true, extras: { aGlow: 0 } },
      { geo: buildBeveledBlockGeo(0.76, 0.28, 0.09, 0.05, 0.018), pos: [-0.10, 0.34, 0.37], color: inkSlate, disposeSource: true, extras: { aGlow: 0 } },
      { geo: buildBeveledBlockGeo(0.84, 1.06, 0.05, 0.06, 0.015), pos: [-0.10, 1.12, 0.37], color: inkSlate, disposeSource: true, extras: { aGlow: 0 } },
      boxPart(0.74, 0.96, 0.03, -0.10, 1.12, 0.385, glowPanel, null, { aGlow: 0.92 }),
      { geo: buildBeveledBlockGeo(0.20, 0.44, 0.05, 0.04, 0.012), pos: [0.42, 1.14, 0.38], color: 0x45534f, disposeSource: true, extras: { aGlow: 0.35 } },
      boxPart(0.14, 0.16, 0.03, 0.42, 1.24, 0.40, 0xf7e4b2, null, { aGlow: 0.95 }),
    ];

    for (let row = 0; row < 4; row++) {
      const ry = 0.72 + row * 0.23;
      parts.push(boxPart(0.72, 0.022, 0.06, -0.10, ry - 0.01, 0.39, 0xd8d0be, null, { aGlow: 0.18 }));
      for (let col = 0; col < 5; col++) {
        const rx = -0.36 + col * 0.13;
        const dc = drinks[(row * 3 + col) % drinks.length];
        if (row % 2 === 0) {
          parts.push(lathePart(bottleProfile, 7, rx, ry, 0.40, dc, null, null, { aGlow: 0.70 }));
        } else {
          parts.push(cylPart(0.033, 0.033, 0.11, 7, rx, ry + 0.055, 0.40, dc, null, { aGlow: 0.70 }));
        }
      }
    }

    return mergeLifeParts(parts, 'StreetLife_VendingMachine', [{ name: 'aGlow', defaultValue: 0 }]);
  });
}

/** 4) 复古橡木折叠 A 字黑板架 + 车削翻边陶盆舒展绿植（0 雪球！） */
function buildShopAboardGeo() {
  return getCached('geo_lz_shop_aboard_v3', () => {
    const cedar = 0x946747;
    const cedarDark = 0x6b4a33;
    const slate = 0x303937;
    const chalkA = 0xf4dfaf;
    const chalkB = 0xe8b4be;
    const potCol = 0xb8684e;
    const soil = 0x524034;

    const potProfile = [
      [0.14, 0.0],
      [0.16, 0.04],
      [0.21, 0.26],
      [0.24, 0.32],
      [0.24, 0.36],
      [0.19, 0.36],
      [0.18, 0.31],
    ];

    const parts = [
      { geo: buildBeveledBlockGeo(0.68, 1.00, 0.05, 0.04, 0.014), pos: [-0.20, 0.48, 0.13], rot: [-0.18, 0, 0], color: cedar, disposeSource: true },
      { geo: buildBeveledBlockGeo(0.68, 1.00, 0.05, 0.04, 0.014), pos: [-0.20, 0.48, -0.13], rot: [0.18, 0, 0], color: cedar, disposeSource: true },
      cylPart(0.022, 0.022, 0.66, 8, -0.20, 0.96, 0, cedarDark, [0, 0, Math.PI / 2]),
      boxPart(0.54, 0.74, 0.02, -0.20, 0.54, 0.155, slate, [-0.18, 0, 0]),
      boxPart(0.40, 0.065, 0.018, -0.20, 0.74, 0.168, chalkA, [-0.18, 0, 0]),
      boxPart(0.32, 0.045, 0.018, -0.20, 0.58, 0.185, chalkB, [-0.18, 0, 0]),
      boxPart(0.36, 0.045, 0.018, -0.20, 0.44, 0.205, chalkA, [-0.18, 0, 0]),
      boxPart(0.54, 0.74, 0.02, -0.20, 0.54, -0.155, slate, [0.18, 0, 0]),
      lathePart(potProfile, 12, 0.48, 0, 0, potCol),
      cylPart(0.18, 0.18, 0.04, 10, 0.48, 0.31, 0, soil),
    ];

    appendBotanicalFoliageParts(
      parts,
      0.48,
      0.34,
      0.0,
      14,
      0.24,
      0.38,
      0.13,
      [0x387c70, 0x629674, 0xa8c6a6],
      [0xefc2d2, 0xf8e2ea],
      3.2
    );

    return mergeLifeParts(parts, 'StreetLife_ShopAboard');
  });
}

/** 5) 复古柳江绿×暖象牙街角便民亭（同款 LiujiangNightBus 色系，波浪遮阳棚 + 侧挂报刊架） */
function buildStreetKioskGeo() {
  return getCached('geo_lz_street_kiosk_v3', () => {
    const ivory = 0xf4dfaf;
    const liujiangGreen = 0x387c70;
    const deepGreen = 0x28574f;
    const inkSlate = 0x303937;
    const ochreWood = 0xd59f54;
    const brickRed = 0xc25542;
    const warmInner = 0xffdf9e;
    const magCols = [0xc25542, 0x387c70, 0xd59f54, 0x8b7960];

    const parts = [
      { geo: buildBeveledBlockGeo(2.74, 0.16, 1.74, 0.07, 0.025), pos: [0, 0.08, 0], color: 0x5c6460, disposeSource: true, extras: { aGlow: 0 } },
      { geo: buildBeveledBlockGeo(2.58, 0.98, 1.58, 0.08, 0.025), pos: [0, 0.64, 0], color: liujiangGreen, disposeSource: true, extras: { aGlow: 0 } },
      { geo: buildBeveledBlockGeo(2.58, 1.34, 1.58, 0.08, 0.025), pos: [0, 1.79, 0], color: ivory, disposeSource: true, extras: { aGlow: 0 } },
      { geo: buildBeveledBlockGeo(2.90, 0.18, 1.94, 0.09, 0.03), pos: [0, 2.54, 0.04], color: deepGreen, disposeSource: true, extras: { aGlow: 0 } },
      boxPart(1.88, 0.92, 0.14, 0, 1.60, 0.74, warmInner, null, { aGlow: 0.85 }),
      { geo: buildBeveledBlockGeo(2.18, 0.09, 0.38, 0.05, 0.02), pos: [0, 1.12, 0.89], color: ochreWood, disposeSource: true, extras: { aGlow: 0 } },
      boxPart(0.10, 0.96, 0.10, -0.96, 1.60, 0.79, inkSlate, null, { aGlow: 0 }),
      boxPart(0.10, 0.96, 0.10, 0.96, 1.60, 0.79, inkSlate, null, { aGlow: 0 }),
      boxPart(2.14, 0.24, 0.10, 0, 2.24, 0.82, 0xfaf0d4, null, { aGlow: 0.92 }),
    ];

    for (let x = -1.12; x <= 1.13; x += 0.22) {
      parts.push(boxPart(0.06, 0.88, 0.04, x, 0.64, 0.80, deepGreen, null, { aGlow: 0 }));
    }

    for (let s = 0; s < 7; s++) {
      const sx = -1.14 + s * 0.38;
      const col = s % 2 === 0 ? brickRed : ivory;
      parts.push(boxPart(0.375, 0.045, 0.92, sx, 2.20, 1.18, col, [0.34, 0, 0], { aGlow: 0 }));
      // Crisp thin architectural scalloped valance skirt (replaces bulky cylinder discs)
      parts.push(boxPart(0.34, 0.16, 0.025, sx, 1.98, 1.60, col, null, { aGlow: 0 }));
      parts.push(boxPart(0.24, 0.07, 0.025, sx, 1.88, 1.60, col, null, { aGlow: 0 }));
    }
    // Slim matte-charcoal awning front roller bar & side support struts
    parts.push(cylPart(0.018, 0.018, 2.66, 8, 0, 2.05, 1.60, inkSlate, [0, 0, Math.PI / 2], { aGlow: 0 }));
    for (const bx of [-1.28, 1.28]) {
      parts.push(boxPart(0.032, 0.032, 0.88, bx, 1.88, 1.18, inkSlate, [-0.32, 0, 0], { aGlow: 0 }));
    }

    parts.push(boxPart(0.18, 0.86, 1.18, 1.36, 0.84, 0, inkSlate, null, { aGlow: 0 }));
    for (let row = 0; row < 2; row++) {
      for (let m = 0; m < 4; m++) {
        parts.push(
          boxPart(0.04, 0.26, 0.20, 1.45, 0.66 + row * 0.36, -0.38 + m * 0.25, magCols[(row * 2 + m) % 4], [0, 0, -0.22], { aGlow: 0 })
        );
      }
    }

    return mergeLifeParts(parts, 'StreetLife_StreetKiosk', [{ name: 'aGlow', defaultValue: 0 }]);
  });
}

/** 6) 倒角暖石花岗岩广场花池 + 36 片复古吉卜力弧形叶片与紫荆花簇（0 雪球！） */
function buildPlazaFlowerbedGeo() {
  return getCached('geo_lz_plaza_flowerbed_v3', () => {
    const warmStone = 0xe6decb;
    const stoneCap = 0xf2eadc;
    const soil = 0x5c4a3c;

    const parts = [
      { geo: buildBeveledBlockGeo(3.32, 0.38, 1.62, 0.14, 0.03), pos: [0, 0.19, 0], color: warmStone, disposeSource: true },
      { geo: buildBeveledBlockGeo(3.44, 0.09, 1.74, 0.16, 0.025), pos: [0, 0.40, 0], color: stoneCap, disposeSource: true },
      boxPart(2.96, 0.06, 1.28, 0, 0.39, 0, soil),
    ];

    const centers = [
      { x: -0.96, z: 0.06, r: 0.56, seed: 1.1 },
      { x: 0.02, z: -0.04, r: 0.64, seed: 2.7 },
      { x: 0.98, z: 0.05, r: 0.56, seed: 4.3 },
    ];
    for (const c of centers) {
      appendBotanicalFoliageParts(
        parts,
        c.x,
        0.43,
        c.z,
        12,
        c.r,
        0.54,
        0.18,
        [0x387c70, 0x629674, 0xa8c6a6],
        [0xefc2d2, 0xf8e2ea, 0xf4dfaf],
        c.seed
      );
    }

    return mergeLifeParts(parts, 'StreetLife_PlazaFlowerbed');
  });
}

/* ============================================================================
 * 3. 导出公共 API
 * ============================================================================ */

export function getLiuzhouStreetLifePrototypes(materials = null) {
  return getCached('lz_street_life_prototypes_toon_v3', () => ({
    parkedScooterRow: {
      name: 'StreetLife_ParkedScooterRows',
      geo: buildParkedScooterRowGeo(materials),
      mat: getCleanToonPropMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: true,
      receiveShadow: true,
    },
    parkedMiniEV: {
      name: 'StreetLife_ParkedMiniEVs',
      geo: buildParkedMiniEVGeo(materials),
      mat: getCleanToonPropMat(),
      obstacle: true,
      isThinBarrier: false,
      castShadow: true,
      receiveShadow: true,
    },
    vendingMachine: {
      name: 'StreetLife_VendingMachines',
      geo: buildVendingMachineGeo(),
      mat: getGlowToonPropMat(),
      obstacle: true,
      isThinBarrier: false,
      castShadow: true,
      receiveShadow: true,
    },
    shopAboard: {
      name: 'StreetLife_ShopAboards',
      geo: buildShopAboardGeo(),
      mat: getCleanToonPropMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: false,
      receiveShadow: true,
    },
    streetKiosk: {
      name: 'StreetLife_StreetKiosks',
      geo: buildStreetKioskGeo(),
      mat: getGlowToonPropMat(),
      obstacle: true,
      isThinBarrier: false,
      castShadow: true,
      receiveShadow: true,
    },
    plazaFlowerbed: {
      name: 'StreetLife_PlazaFlowerbeds',
      geo: buildPlazaFlowerbedGeo(),
      mat: getCleanToonPropMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: false,
      receiveShadow: true,
    },
  }));
}

export function setLiuzhouStreetLifeNightGlow(ng) {
  let glow = 0.08;
  if (typeof ng === 'number' && Number.isFinite(ng)) {
    glow = THREE.MathUtils.clamp(ng, 0, 1.35);
  } else if (ng === 'night') {
    glow = 1.0;
  } else if (ng === 'sunset' || ng === 'dusk') {
    glow = 0.58;
  }
  sharedUniforms.uNightGlow.value = glow;
}

export function setLiuzhouStreetLifePbrMix(mix) {
  const m = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 1.0, 0, 1);
  sharedUniforms.uPbrMix.value = m;
}
