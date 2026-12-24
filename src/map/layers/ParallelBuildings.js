import { Group } from 'three';
import { createWorkerProgress } from './WorkerProgress.js';
import { ROOF_SETS } from '../urban/OldTownPlan.js';
import { packBuildingLayout } from './BuildingLayoutTransfer.js';
import { attachBuildingTile, bindBuildingLights } from './BuildingTiles.js';

// 开发与生产均用同源模块 Worker。低内存、预烘焙及不支持模块线程的环境沿用分帧构建。
export function prepareBuildingWorker(geometryData, mobileLite, geometryReady = null) {
  const src = document.querySelector('meta[name="lz-building-worker"]')?.content;
  if (
    !src ||
    typeof Worker !== 'function' ||
    (navigator.hardwareConcurrency || 1) < 4 ||
    (navigator.deviceMemory && navigator.deviceMemory < 4)
  )
    return null;
  const tiles = [];
  let worker;
  try {
    worker = new Worker(src, { type: 'module', name: 'liuzhou-buildings' });
  } catch {
    return null;
  }

  let resolve,
    complete = false;
  const ready = new Promise((r) => {
    resolve = r;
  });
  const watchdog = setTimeout(cancel, 20000);
  const activity = createWorkerProgress(1000, cancel);
  function finish(data) {
    if (complete) return;
    complete = true;
    clearTimeout(watchdog);
    worker.terminate();
    worker = null;
    if (!data) tiles.length = 0;
    resolve(data);
  }
  function cancel() {
    finish(null);
  }
  worker.onerror = (e) => {
    e.preventDefault();
    cancel();
  };
  // 有的浏览器会派发 messageerror，却没有对应的 Worker.onmessageerror 属性。
  worker.addEventListener('messageerror', cancel);
  worker.onmessage = ({ data }) => {
    if (complete) return;
    if (data.tile) {
      tiles.push(data.tile);
      activity.mark();
    } else if (data.done && data.done.stats?.tileCount === tiles.length && tiles.length) finish(data.done);
    else cancel();
  };

  let submitted = false;
  function submit(layout, alreadyPacked) {
    // 路网线程可能已交付避让数据，随后才在挤出路面时失败。回退时不能重复建楼。
    if (complete || submitted) return;
    submitted = true;
    try {
      const { buildings, terrain, waters, waterY, roads } = geometryData;
      const world = { buildings, terrain, waters, waterY, roads: roads.filter((r) => r.bridge) };
      const packed = alreadyPacked ? layout : packBuildingLayout(layout);
      worker.postMessage({ world, mobileLite, layout: packed }, [packed.coordinates.buffer]);
    } catch {
      cancel();
    }
  }

  async function assemble(mapCtx, lib) {
    // 路面和高架完成后，连续一秒收不到新分块再回退，避免重建已接近完成的楼群。
    const result = await activity.wait(ready);
    if (!result) return null;
    const { stats, indices, lights, balconies } = result;
    const group = new Group();
    group.name = 'ProceduralBuildingsLayer';
    try {
      for (const tile of tiles) attachBuildingTile(group, lib, tile);
      bindBuildingLights(group);
    } catch {
      group.traverse((node) => node.geometry?.dispose());
      return null;
    } finally {
      tiles.length = 0;
    }
    group.userData.stats = stats;
    group.userData.renderedBuildingIndices = indices;
    group.userData.builtInWorker = true;
    mapCtx.renderedBuildingIndices = indices;
    mapCtx.renderedBuildingsForNightLights = lights;
    if (balconies) ROOF_SETS.set(mapCtx, balconies);
    return group;
  }
  function afterGround(layout, alreadyPacked) {
    if (!geometryReady) return submit(layout, alreadyPacked);
    // 路网先算好时，等同一份几何数据的后半段到齐后再投递，避免漏楼。
    geometryReady.then(() => submit(layout, alreadyPacked), cancel);
  }
  return {
    submit: (layout) => afterGround(layout, false),
    submitPacked: (layout) => afterGround(layout, true),
    assemble,
  };
}
