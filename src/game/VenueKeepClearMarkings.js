import * as THREE from 'three';
import { optimizeStaticCanvasTexture } from '../map/MapTextureUtils.js';

/**
 * 网上柳州 · 游戏摊位前坪「载具禁停/净空区」地面标线渲染器（VenueKeepClearMarkings）
 *
 * - 零动态光源（0 PointLight / SpotLight），使用单张低分辨率静态 CanvasTexture + polygonOffset 防 Z-fighting
 * - 严格遵守碰撞契约：全部贴地标线均设置 obstacle = false（仅视觉引导，100% 不阻碍步行）
 * - skipAnimeOutline = true、skipPlanarReflection = true，性能开销近乎为 0
 */

function createMarkingTexture(labelText = '游戏净空 · 禁止停车') {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // 1. 极淡青柠底晕（半透明贴地，保持原有地砖肌理透出）
  ctx.fillStyle = 'rgba(204, 247, 58, 0.065)';
  ctx.fillRect(14, 14, w - 28, h - 28);

  // 2. 四周醒目荧光青柠 + 深墨虚线禁停框
  ctx.lineWidth = 10;
  ctx.setLineDash([28, 18]);
  ctx.strokeStyle = 'rgba(20, 24, 31, 0.52)';
  ctx.strokeRect(18, 18, w - 36, h - 36);

  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(204, 247, 58, 0.92)';
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.setLineDash([]);

  // 3. 四角加粗 L 形护角（高辨识度防违停界碑）
  const cornerLen = 46;
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.lineCap = 'square';
  const corners = [
    [18, 18, 1, 1],
    [w - 18, 18, -1, 1],
    [18, h - 18, 1, -1],
    [w - 18, h - 18, -1, -1],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [x, y, sx, sy] = corners[i];
    ctx.beginPath();
    ctx.moveTo(x + sx * cornerLen, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + sy * cornerLen);
    ctx.stroke();
  }

  // 4. 前缘（+Z 靠近玩家驶来一侧，对应 Canvas 底部）醒目「禁停」地贴文字带
  const bandH = 62;
  const bandY = h - bandH - 28;
  ctx.fillStyle = 'rgba(20, 24, 31, 0.72)';
  ctx.fillRect(68, bandY, w - 136, bandH);
  ctx.strokeStyle = '#ccf73a';
  ctx.lineWidth = 4;
  ctx.strokeRect(68, bandY, w - 136, bandH);

  ctx.fillStyle = '#ccf73a';
  ctx.font = '900 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText, w * 0.5, bandY + bandH * 0.5 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false });
  return tex;
}

export function createVenueKeepClearMarkings({ scene = null, collision = null, registry = null } = {}) {
  const group = new THREE.Group();
  group.name = 'VenueKeepClearMarkings';
  group.userData.obstacle = false; // collision-allow-passthrough: flat painted keep-clear ground markings
  group.userData.skipAnimeOutline = true;
  group.userData.skipPlanarReflection = true;

  const meshById = new Map();
  const texByLabel = new Map();
  const matByLabel = new Map();
  const sharedPlaneGeo = new THREE.PlaneGeometry(1, 1);
  sharedPlaneGeo.rotateX(-Math.PI * 0.5);

  if (scene) scene.add(group);

  function getMaterialForLabel(label) {
    const key = String(label || '游戏净空 · 禁止停车');
    if (matByLabel.has(key)) return matByLabel.get(key);
    const tex = createMarkingTexture(key);
    if (tex) texByLabel.set(key, tex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex || null,
      color: tex ? 0xffffff : 0xccf73a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    matByLabel.set(key, mat);
    return mat;
  }

  function sampleZoneFloorY(zone) {
    const refY = Number.isFinite(zone.y) ? zone.y : -1.85;
    if (collision && typeof collision.sampleWalkableY === 'function') {
      // 在保护区中心与前缘采样较高可行走地砖，保证贴地不沉入地砖也不悬浮
      const sinY = Math.sin(zone.yaw);
      const cosY = Math.cos(zone.yaw);
      const frontX = zone.cx + sinY * (zone.halfL * 0.55);
      const frontZ = zone.cz + cosY * (zone.halfL * 0.55);
      const s0 = collision.sampleWalkableY(zone.cx, zone.cz, refY, { stepUp: 1.5 });
      const s1 = collision.sampleWalkableY(frontX, frontZ, refY, { stepUp: 1.5 });
      const y0 = s0 && !s0.inWaterBlocked && Number.isFinite(s0.y) ? s0.y : null;
      const y1 = s1 && !s1.inWaterBlocked && Number.isFinite(s1.y) ? s1.y : null;
      if (y0 !== null && y1 !== null) return Math.max(y0, y1) + 0.035;
      if (y1 !== null) return y1 + 0.035;
      if (y0 !== null) return y0 + 0.035;
    }
    return refY + 0.035;
  }

  function syncZones(zones) {
    const activeIds = new Set();
    if (Array.isArray(zones)) {
      for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        if (!z || !z.visualMarking) continue;
        activeIds.add(z.id);
        let mesh = meshById.get(z.id);
        const mat = getMaterialForLabel(z.markingLabel);
        if (!mesh) {
          mesh = new THREE.Mesh(sharedPlaneGeo, mat);
          mesh.name = `VenueKeepClearDecal_${z.id}`;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 2;
          mesh.userData.obstacle = false; // collision-allow-passthrough: flat painted keep-clear ground decal
          mesh.userData.skipAnimeOutline = true;
          mesh.userData.skipPlanarReflection = true;
          group.add(mesh);
          meshById.set(z.id, mesh);
        } else if (mesh.material !== mat) {
          mesh.material = mat;
        }
        const y = sampleZoneFloorY(z);
        mesh.position.set(z.cx, y, z.cz);
        mesh.rotation.set(0, z.yaw, 0);
        mesh.scale.set(z.halfW * 2, 1, z.halfL * 2);
      }
    }
    for (const [id, mesh] of meshById) {
      if (!activeIds.has(id)) {
        if (mesh.parent) mesh.parent.remove(mesh);
        meshById.delete(id);
      }
    }
  }

  let unsub = null;
  if (registry) {
    syncZones(registry.getZones());
    if (typeof registry.onChange === 'function') {
      unsub = registry.onChange((list) => syncZones(list));
    }
  }

  function setClayMode(isClay) {
    group.visible = !isClay;
  }

  function dispose() {
    if (typeof unsub === 'function') {
      unsub();
      unsub = null;
    }
    for (const mesh of meshById.values()) {
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    meshById.clear();
    for (const mat of matByLabel.values()) mat.dispose();
    matByLabel.clear();
    for (const tex of texByLabel.values()) tex.dispose();
    texByLabel.clear();
    sharedPlaneGeo.dispose();
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    syncZones,
    setClayMode,
    dispose,
  };
}
