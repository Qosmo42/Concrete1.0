import { createWorkerProgress } from './WorkerProgress.js';
import { unpackRoadLayout, unpackRoadPlan } from './RoadPlanTransfer.js';

// 桌面多核设备并行构建路网。源几何始终留在主线程，遇到加载/运算失败
// 仍使用同一个生成器；只对长时间没有进展的任务执行超时回退。
export function prepareRoadWorker(geometryData, buildingJob) {
  const src = document.querySelector('meta[name="lz-road-worker"]')?.content;
  if (!src || typeof Worker !== 'function' || (navigator.hardwareConcurrency || 1) < 4 ||
      (navigator.deviceMemory && navigator.deviceMemory < 8)) return null;
  let worker;
  try {
    worker = new Worker(src, { type: 'module', name: 'liuzhou-roads' });
  } catch {
    return null;
  }
  let resolveLayout, resolvePlan, layout;
  const layoutReady = new Promise((resolve) => { resolveLayout = resolve; });
  const planReady = new Promise((resolve) => { resolvePlan = resolve; });
  let watchdog, progress = 0;
  const activity = createWorkerProgress(1100, () => finish(null));
  function allowWork(ms) {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => finish(null), ms);
  }
  function finish(plan) {
    if (!worker) return;
    clearTimeout(watchdog);
    worker.terminate();
    worker = null;
    resolveLayout(null);
    resolvePlan(plan);
  }
  worker.onerror = (error) => {
    error.preventDefault();
    finish(null);
  };
  worker.addEventListener('messageerror', () => finish(null));
  worker.onmessage = ({ data }) => {
    if (!worker) return;
    try {
      if (Number.isSafeInteger(data?.progress)) {
        if (data.progress > progress) {
          progress = data.progress;
          activity.mark();
        }
      } else if (data?.buildings) {
        activity.mark();
        buildingJob?.submitPacked(data.buildings);
      } else if (data?.layout) {
        layout = unpackRoadLayout(data.layout);
        activity.mark();
        resolveLayout(layout);
        allowWork(8000);
      } else {
        finish(data?.surfaces && layout ? unpackRoadPlan(layout, data.surfaces) : null);
      }
    } catch {
      finish(null);
    }
  };
  try {
    const { roads, terrain, waters, waterY } = geometryData;
    allowWork(6000);
    worker.postMessage({ world: { roads, terrain, waters, waterY }, sendLayout: !!buildingJob });
  } catch {
    finish(null);
  }
  return {
    waitForLayout: () => activity.wait(layoutReady),
    waitForPlan: () => activity.wait(planReady),
  };
}
