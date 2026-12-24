import * as THREE from 'three';

// 只参与远处独立小网格的显示判定。地形、轮廓、航标和舞台主效果始终保留。
const KEEP = /ShorelineSkirt|ShallowsWaveRing|Beacon|Lighthouse|KelvinWake|VolumetricLaser|PyroJets|SkyBeam/i;

function collectDetails(root) {
  const meshes = [];
  function visit(obj) {
    if (obj.userData?.keepDistant || KEEP.test(obj.name)) return;
    if (obj.children.length) {
      for (const child of obj.children) visit(child);
      return;
    }
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh || obj.isBatchedMesh ||
        obj.morphTargetInfluences || !obj.geometry?.attributes?.position || obj.layers.mask !== 1) return;
    meshes.push({ mesh: obj, hidden: false });
  }
  visit(root);
  return { name: root.name, meshes, hidden: 0 };
}

/**
 * 在渲染矩阵已刷新后按包围球预测屏幕直径，使用 CSS 像素，拉近镜头时立即重算。
 * 只在绘制期间临时屏蔽默认图层。动画的 visible、射线、碰撞与船体更新均保持独立。
 */
export function createProjectedDetailCuller(roots, { hideAt = 1300 } = {}) {
  const restoreAt = Math.max(0, hideAt - 100);
  const groups = roots.map(collectDetails);
  const hidden = [];
  const masked = [];
  const center = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const previousEye = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const previousForward = new THREE.Vector3();
  let previousScale = 0;
  let threshold = 0;
  let lastTime = -Infinity;

  function refresh(camera, cssHeight, tier, now) {
    const limit = tier === 'mobile' ? 1 : 2;
    const scale = cssHeight * Math.abs(camera.projectionMatrix.elements[5]);
    eye.setFromMatrixPosition(camera.matrixWorld);
    forward.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    // 固定视角最多每 120 ms 更新一次，仍会跟踪移动中的两艘接驳船。
    if (limit === threshold && Math.abs(scale - previousScale) < 1 &&
        now - lastTime < 120 && previousEye.distanceToSquared(eye) < 4 &&
        forward.dot(previousForward) > 0.9999) return;
    previousEye.copy(eye);
    previousForward.copy(forward);
    previousScale = scale;
    threshold = limit;
    lastTime = now;
    hidden.length = 0;
    for (const group of groups) {
      group.hidden = 0;
      for (const item of group.meshes) {
        const mesh = item.mesh;
        const geo = mesh.geometry;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const sphere = geo.boundingSphere;
        if (!sphere || sphere.radius < 0) continue;
        center.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
        const radius = sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
        const depth = center.sub(eye).dot(forward) - radius;
        // 进入远景比恢复近景多留 100 米和 10% 尺寸缓冲，避免焦距微动时反复闪烁。
        const hide = depth > (item.hidden ? restoreAt : hideAt) &&
          radius * scale < depth * limit * (item.hidden ? 1.1 : 1);
        item.hidden = hide;
        if (hide) {
          group.hidden++;
          hidden.push(mesh);
        }
      }
    }
  }

  function apply(camera, cssHeight, tier, now) {
    if (!camera?.isPerspectiveCamera || !(cssHeight > 0)) return;
    refresh(camera, cssHeight, tier, now);
    for (const mesh of hidden) {
      if (mesh.layers.mask !== 1 || mesh.children.length) continue;
      mesh.layers.mask = 0;
      masked.push(mesh);
    }
  }

  function restore() {
    for (const mesh of masked) {
      if (mesh.layers.mask === 0) mesh.layers.mask = 1;
    }
    masked.length = 0;
  }

  return {
    apply,
    restore,
    getStats: () => ({
      threshold, hidden: hidden.length,
      groups: groups.map(g => ({ name: g.name, candidates: g.meshes.length, hidden: g.hidden })),
    }),
  };
}
