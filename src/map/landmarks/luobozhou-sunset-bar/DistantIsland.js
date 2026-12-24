import * as THREE from 'three';
import { createPalmBatches } from './PalmBatches.js';

// 大件在前，小件在后。只对无透明排序要求的静态批次做稳定分区。
// 远看只提交同一顶点缓冲的前半段，无需另一份海岛或简化碰撞几何。
export function reserveIslandSilhouette(bucket) {
  const { items, material, walkable } = bucket;
  if (material.transparent || walkable) return null;
  const small = [];
  let keep = 0;
  for (const item of items) {
    const { obj, matrix } = item;
    const { boundingBox } = obj.geometry;
    const size = boundingBox.max.distanceToSquared(boundingBox.min) * matrix.getMaxScaleOnAxis() ** 2;
    if (size < 2.3 ** 2 && !obj.userData.keepDistant && !/Beacon|Lighthouse|Shoreline/i.test(obj.name)) {
      small.push(item);
    } else {
      items[keep++] = item;
    }
  }
  if (!small.length) return null;
  items.length = keep;
  for (const item of small) items.push(item);
  return keep;
}

// 远处树冠按中心、朝向和叶幅生成共享实例。保留原材质的昼夜、白模、透明镂空。
function distantPalmCrowns(root, leaves, name) {
  if (!leaves.length) return null;
  const { geometry, material } = leaves[0];
  const batch = new THREE.InstancedMesh(geometry, material, leaves.length);
  batch.name = name;
  batch.userData.obstacle = false; // collision-allow-passthrough: distant duplicate of the overhead crowns
  batch.userData.skipAnimeOutline = true;
  batch.visible = false;
  const local = new THREE.Matrix4();
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const s = new THREE.Vector3();
  for (let i = 0; i < leaves.length; i++) {
    const leaf = leaves[i];
    if (!leaf.geometry.boundingSphere) leaf.geometry.computeBoundingSphere();
    const scale = leaf.geometry.boundingSphere.radius / geometry.boundingSphere.radius;
    local.multiplyMatrices(inverse, leaf.matrixWorld).scale(s.setScalar(scale));
    batch.setMatrixAt(i, local);
  }
  root.add(batch);
  return batch;
}

// 只在绘制阶段启用。岛上相机、对岸长焦和玩家乘船抵达时照常绘制完整模型。
// 以岛心深度留出朝镜头一侧 245m 前景，长焦或高分屏会在更远处恢复细节。
export function createIslandView(root, ranges, canopyName = 'LuobozhouDistantCanopy') {
  const details = [];
  const leaves = [];
  const saved = [];
  const clips = [];
  let far = false;
  const eye = new THREE.Vector3();
  const center = new THREE.Vector3();
  const forward = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((node) => {
    if (node.userData.keepDistant) return;
    if (node.name === 'PalmFrondsMerged') {
      leaves.push(node);
      details.push(node);
    } else if (
      /^(StringLightGarland|OverheadFairyCanopy|StoneFireBowl|TropicalHedgeBand_|RattanLantern_|TropicalSignBoard)/.test(
        node.name
      ) ||
      (node.isMesh && node.parent.name.startsWith('PalmGroveCluster_')) ||
      (node.isMesh && node.parent?.parent?.name === 'SavayaClubVolumetricLasers' && !node.material.transparent)
    ) {
      details.push(node);
    }
  });
  const canopy = distantPalmCrowns(root, leaves, canopyName);
  const nearby = createPalmBatches(root, leaves);
  for (const [mesh, count] of ranges) {
    if (count === 0) details.push(mesh);
    else clips.push({ geometry: mesh.geometry, count, previous: Infinity });
  }
  let changed = 0;

  function apply(camera, height) {
    if (!camera?.isPerspectiveCamera || !(height > 0)) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    forward.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    const depth = center.setFromMatrixPosition(root.matrixWorld).sub(eye).dot(forward) - 245;
    const scale = height * Math.abs(camera.projectionMatrix.elements[5]);
    far = depth > Math.max(far ? 420 : 510, scale * (far ? 0.385 : 0.45));
    if (!far) return nearby.apply();
    for (const node of details) {
      if (!node.visible) continue;
      saved.push(node);
      node.visible = false;
    }
    for (const clip of clips) {
      const range = clip.geometry.drawRange;
      clip.previous = range.count;
      changed++;
      range.count = Math.min(clip.count, range.count);
    }
    if (canopy) canopy.visible = true;
  }

  function restore() {
    nearby.restore();
    for (const node of saved) node.visible = true;
    saved.length = 0;
    for (let i = 0; i < changed; i++) {
      const clip = clips[i];
      clip.geometry.drawRange.count = clip.previous;
    }
    changed = 0;
    if (canopy) canopy.visible = false;
  }
  function dispose() {
    restore();
    nearby.dispose();
    canopy?.removeFromParent();
    canopy?.dispose();
  }
  return { apply, restore, dispose, isDistant: () => far };
}

// 海岛和陆侧码头共用一套薄玻璃。只有两边都进入远景，才将玻璃正反面
// 合在一遍绘制，避免每个窗格反复切换程序。长焦、靠岸和外部相机沿用双遍。
export function createDistantGlassFilter(glass, islandView, terminalView) {
  let applied = false;
  let singlePassVersion = -1;
  function apply(camera, height) {
    if (!camera?.isPerspectiveCamera || !(height > 0) || glass.forceSinglePass ||
        !glass.transparent || glass.depthWrite || glass.side !== THREE.DoubleSide ||
        !islandView.isDistant() || !terminalView.isDistant()) return;
    glass.forceSinglePass = true;
    applied = true;
    // Three 双遍绘制会递增 version，最后缓存的是正面程序。切回单遍时刷新一次。
    if (glass.version !== singlePassVersion) {
      glass.needsUpdate = true;
      singlePassVersion = glass.version;
    }
  }
  function restore() {
    if (applied) glass.forceSinglePass = false;
    applied = false;
  }
  return { apply, restore, dispose: restore };
}
