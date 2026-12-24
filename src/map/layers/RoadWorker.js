import { createMapContext } from '../MapBounds.js';
import { packBuildingLayout } from './BuildingLayoutTransfer.js';
import { buildRoadPlan } from './RoadNetworkLayer.js';
import { packRoadLayout, packRoadSurfaces } from './RoadPlanTransfer.js';

self.onmessage = ({ data: { world, sendLayout } }) => {
  try {
    // 进度来自生成器实际完成的工作。限频发送，任务卡住时不会有空转心跳。
    let progress = 0, lastSent = performance.now();
    function reportProgress() {
      const now = performance.now();
      if (now - lastSent < 250) return;
      self.postMessage({ progress: ++progress });
      lastSent = now;
    }
    const plan = buildRoadPlan(world, createMapContext(world), false, (input) => {
      if (sendLayout) {
        const buildings = packBuildingLayout(input);
        self.postMessage({ buildings }, [buildings.coordinates.buffer]);
      }
      const layout = packRoadLayout(input);
      self.postMessage({ layout }, [layout.samples.buffer]);
      lastSent = performance.now();
    }, reportProgress);
    const { surfaces, buffers } = packRoadSurfaces(plan);
    self.postMessage({ surfaces }, buffers);
  } catch (error) {
    self.postMessage({ error: error?.message || '路面构建失败' });
  } finally {
    self.close();
  }
};
