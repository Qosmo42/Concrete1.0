import * as THREE from 'three';

// Keep the original leaf transforms instead of approximating every palm with
// one canopy shape. The object hierarchy remains authoritative for wind and
// collision, even if the renderer is temporarily drawing the instances.
const crowns = new WeakMap();
export function rememberFronds(node, geometry, transforms) {
  crowns.set(node, { geometry, transforms });
}

export function createPalmBatches(root, leaves) {
  const buckets = new Map();
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const posed = new THREE.Matrix4();
  const bounds = new THREE.Sphere();
  const saved = [];
  const add = (node, geometry, transforms) => {
    if (!node || node.castShadow || node.receiveShadow || node.material.transparent || node.layers.mask !== 1)
      return;
    local.multiplyMatrices(inverse, node.matrixWorld);
    const zone = Math.floor(local.elements[14] / 52);
    const key = [zone, geometry.id, node.material.id].join('/');
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { geometry, material: node.material, items: [], count: 0, box: new THREE.Box3(), zone };
      buckets.set(key, bucket);
    }
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    bounds.copy(node.geometry.boundingSphere).applyMatrix4(local);
    bounds.radius += 0.75;
    bucket.box.union(bounds.getBoundingBox(new THREE.Box3()));
    bucket.items.push({ node, transforms });
    bucket.count += transforms?.length || 1;
  };
  for (const node of leaves) {
    const fronds = crowns.get(node);
    if (!fronds) continue;
    add(node, fronds.geometry, fronds.transforms);
    const nuts = node.parent?.children.find((n) => n.name === 'PalmCoconuts');
    if (nuts) add(nuts, nuts.geometry, null);
  }
  const batches = [];
  for (const bucket of buckets.values()) {
    if (bucket.items.length < 3) continue;
    const { geometry, material, count, items, box, zone } = bucket;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'Grove_' + items[0].node.name + '_' + zone;
    mesh.userData.obstacle = false; // collision-allow-passthrough: render-only copies of the elevated leaf and fruit meshes
    mesh.userData.skipAnimeOutline = true;
    mesh.visible = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingBox = box;
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    root.add(mesh);
    batches.push({ mesh, items });
  }
  function apply() {
    inverse.copy(root.matrixWorld).invert();
    for (const { mesh, items } of batches) {
      let count = 0;
      for (const { node, transforms } of items) {
        if (!node.visible || node.layers.mask !== 1) continue;
        let parent = node.parent;
        while (parent && parent !== root && parent.visible) parent = parent.parent;
        if (parent !== root) continue;
        local.multiplyMatrices(inverse, node.matrixWorld);
        if (transforms) {
          for (const matrix of transforms) mesh.setMatrixAt(count++, posed.multiplyMatrices(local, matrix));
        } else {
          mesh.setMatrixAt(count++, local);
        }
        saved.push(node);
        node.visible = false;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = count > 0;
    }
  }
  function restore() {
    for (const node of saved) node.visible = true;
    saved.length = 0;
    for (const { mesh } of batches) mesh.visible = false;
  }
  function dispose() {
    restore();
    for (const { mesh } of batches) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    batches.length = 0;
  }
  return { apply, restore, dispose };
}
