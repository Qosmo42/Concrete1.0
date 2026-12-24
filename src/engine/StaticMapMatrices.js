import { Matrix4 } from 'three';

// 仅登记变换固定或有明确更新通知的地图分组。固定的是空间变换，
// 材质、昼夜、风动、显隐、LOD、射线和碰撞不受影响。
export function createStaticMapMatrices() {
  const fixed = new Map();
  // 支持场景下与地图同级的分组。一个父节点可同时拥有静态布景和每帧移动的子节点。
  const parents = new WeakSet();

  function track(layer) {
    if (!layer) return;
    if (fixed.has(layer)) return fixed.get(layer).refresh;
    const entry = { matrix: new Matrix4(), dirty: true, changed: true, groups: [] };
    entry.refresh = () => { entry.changed = true; };
    if (layer.parent) parents.add(layer.parent);
    const invalidate = () => {
      entry.dirty = true;
    };
    entry.attach = () => {
      layer.traverse((o) => {
        if (!o.isGroup && !o.children.length) return;
        entry.groups.push(o);
        o.addEventListener('childadded', invalidate);
        o.addEventListener('childremoved', invalidate);
      });
    };
    entry.detach = () => {
      for (const o of entry.groups) {
        o.removeEventListener('childadded', invalidate);
        o.removeEventListener('childremoved', invalidate);
      }
      entry.groups.length = 0;
    };
    fixed.set(layer, entry);
    return entry.refresh;
  }

  function forget(layer) {
    fixed.get(layer)?.detach();
    fixed.delete(layer);
    const parent = layer?.parent;
    if (parent && !parent.children.some(child => fixed.has(child))) parents.delete(parent);
  }

  function update(scene, mapRoot) {
    // 不改写 Three 对象上的更新函数。场景外手动的 updateMatrixWorld(true) 始终有效。
    scene.updateWorldMatrix(false, false);
    for (const root of scene.children) {
      if (root !== mapRoot && !parents.has(root)) {
        root.updateMatrixWorld(true);
        continue;
      }
      root.updateWorldMatrix(false, false);
      for (const layer of root.children) {
        const entry = fixed.get(layer);
        if (!entry) {
          layer.updateMatrixWorld(true);
          continue;
        }
        layer.updateWorldMatrix(false, false);
        if (!entry.dirty && !entry.changed && entry.matrix.equals(layer.matrixWorld)) continue;
        entry.changed = false;
        if (entry.dirty) {
          entry.detach();
          entry.attach();
          entry.dirty = false;
        }
        layer.updateMatrixWorld(true);
        entry.matrix.copy(layer.matrixWorld);
      }
    }
  }
  function dispose() {
    for (const layer of fixed.keys()) forget(layer);
  }
  return { track, forget, update, dispose };
}
