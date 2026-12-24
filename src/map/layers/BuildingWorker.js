import { createMapContext } from '../MapBounds.js';
import { ROOF_SETS } from '../urban/OldTownPlan.js';
import { createProceduralBuildingsLayer } from './ProceduralBuildingsLayer.js';
import { buildRoadFootprintIndex } from './RoadFootprintIndex.js';
import { tileBuffers, unpackStreets } from './BuildingLayoutTransfer.js';

// 单个加载任务只接收当前地图必需的数据。后台不读浏览器存储，也不请求任何资源。
self.onmessage = ({ data: { world, layout, mobileLite } }) => {
  try {
    const mapCtx = createMapContext(world);
    const roads = {
      groundFootprint: buildRoadFootprintIndex(unpackStreets(layout)),
      viaductCandidates: layout.viaductCandidates,
      creekBridges: layout.creekBridges,
      approachRuns: layout.approachRuns,
    };
    const group = createProceduralBuildingsLayer(world, mapCtx, roads, null, {
      mobileLite,
      emitTile(tile) {
        self.postMessage({ tile }, tileBuffers(tile));
      },
    });
    self.postMessage({
      done: {
        stats: group.userData.stats,
        indices: mapCtx.renderedBuildingIndices,
        lights: mapCtx.renderedBuildingsForNightLights,
        balconies: ROOF_SETS.get(mapCtx),
      },
    });
  } catch (error) {
    self.postMessage({ error: error.message || '建楼失败' });
  } finally {
    self.close();
  }
};
