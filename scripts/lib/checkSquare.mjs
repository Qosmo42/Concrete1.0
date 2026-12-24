import assert from 'node:assert/strict';
import { neighbourhoodRoutes } from '../../src/npc/NeighbourhoodRoutes.js';
import { outingLabel } from '../../src/game/OutingLabels.js';
import { GALLERY_ANCHOR } from '../../src/map/landmarks/diwang-wuxing/BridgePavilions.js';

async function jump(page, name) {
  await page.keyboard.press('KeyM');
  const input = page.locator('[data-wmap-q]:visible').first();
  await input.fill(name);
  const row = page.locator('[data-wmap-row]:visible').filter({ hasText: name }).first();
  await row.locator('[data-wmap-tp]').click();
  await input.waitFor({ state: 'hidden' });
}

// 行人不穿过桥上花池，不占用桥下道路。按游戏的步行参考高度取尽可能靠近的地面，
// 忽略正在移动的其他玩家和居民，仅检验静态场景。
function surveyRoutes(plans) {
  const { collision, obstacleGrid, mapCtx } = window.__MAP_STUDIO__;
  let checks = 0;
  for (const { id, path, y: deck } of plans) {
    const [ox, oz] = path[0];
    obstacleGrid.warmAround(ox, oz, 86);
    let ref = deck;
    for (let i = 0; i < path.length; i++) {
      const [x, z] = path[i],
        [a, b] = path[Math.max(i - 1, 0)];
      const n = i ? Math.max(1, Math.ceil(Math.hypot(x - a, z - b) / 0.17)) : 1;
      for (let j = 1; j <= n; j++) {
        const u = a + ((x - a) * j) / n,
          v = b + ((z - b) * j) / n;
        const target = ref ?? mapCtx.sampleHeight(u, v) + 0.16;
        const { y, inWaterBlocked } = collision.sampleWalkableY(u, v, target);
        if (
          !Number.isFinite(y) ||
          Math.abs(y - target) > 0.82 ||
          inWaterBlocked ||
          (deck == null && collision.isPointInsideAnyBuilding(u, v, 0.26)) ||
          collision.isPointBlockedByWallSegs(u, v, 0.25, y) ||
          obstacleGrid.blockedAt(u, v, 0.255, y + 0.32, y + 1.66)
        )
          return { checks, blocked: { id, x: u, z: v, y, target } };
        ref = y;
        checks++;
      }
    }
  }
  return { checks };
}

export async function checkSquare(page, shot) {
  assert.equal(outingLabel(-551.5, -737, -2.01), '');
  assert.equal(outingLabel(-551.5, -737, 4.92), '人民广场 · ' + GALLERY_ANCHOR.name);
  await page.evaluate(() => window.__MAP_STUDIO__.setTimeHours(10.7));
  await jump(page, GALLERY_ANCHOR.name);
  await page.waitForFunction((anchor) => {
    const m = window.__MAP_STUDIO__,
      p = m.player.position;
    return (
      Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z) < 0.63 &&
      document.querySelector('[data-loc]')?.textContent === anchor.name &&
      m.engine.scene.getObjectByName('SquareFootbridgePosters')?.userData.loadedPrints === 9 &&
      m.npcSystem.getResidents().some((r) => r.id === 'resident-sq-host')
    );
  }, GALLERY_ANCHOR);
  await shot(page, 'gallery');
  await jump(page, '柳州博物馆');
  await page.waitForFunction(() => {
    const m = window.__MAP_STUDIO__,
      p = m.player.position;
    return (
      Math.hypot(p.x + 366, p.z + 607) < 0.72 &&
      p.y < 1.5 &&
      m.engine.scene.getObjectByName('MuseumCourtCars') &&
      m.npcSystem.getResidents().some((r) => r.id === 'resident-sq-photographer' && r.activity === 'photo')
    );
  });
  await shot(page, 'museum');
  const plans = neighbourhoodRoutes().filter((r) => r.id.startsWith('sq-'));
  const { checks, blocked } = await page.evaluate(surveyRoutes, plans);
  assert.ok(plans.length >= 16);
  assert.ok(!blocked, JSON.stringify(blocked));
  console.log('地图检索、天桥上层、9 幅展图和博物馆通过，' + plans.length + ' 条路线检查 ' + checks + ' 个地面采样点');
}
