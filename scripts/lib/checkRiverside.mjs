import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeRingMetrics } from '../../src/map/layers/ProceduralBuildingsLayer.js';
import { pickBuildingVisualProfile } from '../../src/map/layers/LiuzhouDistrictPalettes.js';
import { applyLiunanProfileOverride } from '../../src/map/layers/LiunanBuildingOverrides.js';
import { emitBuilding3D } from '../../src/map/layers/BuildingDetailGeometries.js';
import { isYintaiMall, isYintaiTower } from '../../src/map/layers/YintaiTower.js';
import { pointInRing } from '../../src/map/MapBounds.js';

// 直接用发布地图的足迹验算。停用按序号匹配的捷径，重排数据后也必须认出裙房。
export function checkRiverside() {
  const { buildings } = JSON.parse(readFileSync(new URL('../../public/data/geometry.json', import.meta.url), 'utf8'));
  for (const [name, match, expected] of [
    ['临江塔楼', isYintaiTower, 'modern_office'],
    ['商场裙楼', isYintaiMall, 'commercial_mall'],
  ]) {
    const found = buildings.filter((b) => {
      if (b.height < 26 || !b.ring?.length) return false;
      return match({ ...b, ...computeRingMetrics(b.ring) });
    });
    assert.equal(found.length, 1, name);
    const b = found[0],
      metrics = computeRingMetrics(b.ring);
    const { cx, cz, area } = metrics;
    assert.equal(match({ ...b, cx: cx + 10, cz }), false);
    const defaults = pickBuildingVisualProfile(cx, cz, area, b.height, 0);
    const profile = applyLiunanProfileOverride(defaults, b, undefined, cx, cz, area, b.height);
    assert.equal(profile.archetype, expected, name);
    for (const mobileLite of [false, true]) {
      const parts = {};
      for (const id of ['primary', 'secondary', 'roof', 'glass', 'shopGlass', 'signage'])
        parts[id] = { pos: [], col: [], base: [] };
      const result = emitBuilding3D({ ...b, ...metrics, baseY: b.base }, profile, parts, null, { mobileLite });
      assert.ok(result.skipNightContour, name + '不应有悬空的矩形灯罩');
      assert.ok(result.roofTopY > b.base + b.height);
      if (match === isYintaiTower) {
        assert.ok(result.roofContourRing.length >= 32);
        assert.ok(
          result.roofContourRing.every(([x, z]) => pointInRing(x, z, b.ring)),
          name + '楼体超出平台'
        );
      }
      for (const { pos, col } of Object.values(parts)) {
        assert.ok(pos.length > 0 && pos.length % 9 === 0 && pos.every(Number.isFinite), name + '三角面无效');
        assert.ok(col.length === pos.length && col.every(Number.isFinite), name + '顶点色缺失');
      }
      for (const { base, pos } of [parts.glass, parts.shopGlass]) {
        assert.equal(base.length, pos.length / 3);
        assert.ok(base.every(Number.isFinite));
      }
    }
  }
}
