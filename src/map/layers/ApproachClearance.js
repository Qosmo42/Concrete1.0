import { createStaticBoundsIndex } from '../StaticBoundsIndex.js';
import { distPointToSegment } from './RoadNetworkLayer.js';

// 洋紫荆和流式街景共用不可变的引桥中心线。只在建图时建立一次索引，
// 不把每次生成街景区块的成本变成全城引桥段数的倍数。
const segmentIndexes = new WeakMap();
const MAX_MARGIN = 8;

function indexApproaches(runs) {
  const segments = [];
  for (const run of runs) {
    const pts = run?.pts;
    if (!Array.isArray(pts)) continue;
    const halfW = Number.isFinite(run.halfW) ? run.halfW : 4.5;
    const pad = halfW + MAX_MARGIN;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      segments.push({
        ax, az, bx, bz, halfW,
        minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad,
        minZ: Math.min(az, bz) - pad, maxZ: Math.max(az, bz) + pad,
      });
    }
  }
  const at = createStaticBoundsIndex(segments, 32);
  return (x, z, margin) => {
    const candidates = margin <= MAX_MARGIN ? at(x, z) : segments;
    for (const s of candidates) {
      if (distPointToSegment(x, z, s.ax, s.az, s.bx, s.bz) < s.halfW + margin) return true;
    }
    return false;
  };
}

export function nearApproach(runs, x, z, margin) {
  if (!runs?.length) return false;
  let test = segmentIndexes.get(runs);
  if (!test) {
    test = indexApproaches(runs);
    segmentIndexes.set(runs, test);
  }
  return test(x, z, margin);
}
