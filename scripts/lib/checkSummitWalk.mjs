import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from 'three';
import { ClayToonMaterialLibrary } from '../../src/engine/ClayToonMaterials.js';
import { createMaanshanScenicMountain } from '../../src/map/landmarks/maanshan-yufeng/MaanshanScenicMountain.js';
import { createMaanshanSummitAndElevator } from '../../src/map/landmarks/maanshan-yufeng/MaanshanSummitAndElevator.js';
import { AMPHITHEATER, amphitheaterPoint } from '../../src/map/landmarks/maanshan-yufeng/SummitTerraces.js';

export function checkSummitGeometry() {
  const materials = new ClayToonMaterialLibrary();
  const summit = createMaanshanSummitAndElevator(null, null, materials);
  const stone = summit.getObjectByName('Summit_DeepFoundations');
  const { yaw, tiers, halfAngle, divisions } = AMPHITHEATER;
  const ray = new Raycaster();
  ray.far = 0.86;
  summit.updateMatrixWorld(true);
  // 从内侧逐块正视弧形石墙，专门检查凹面两端的三角形是否翻面。
  for (const { rIn, y } of tiers) {
    for (let i = 0; i < divisions; i++) {
      const a = halfAngle * ((2 * i + 1) / divisions - 1);
      const [x, z] = amphitheaterPoint(rIn - 0.6, a);
      const dir = new Vector3(Math.sin(yaw + a), 0, Math.cos(yaw + a));
      ray.set(new Vector3(x, y - 0.5, z), dir);
      const hit = ray.intersectObject(stone, false)[0];
      assert.ok(
        hit && hit.face.normal.dot(dir) < -0.97 && Math.abs(hit.distance - 0.6) < 0.1,
        '看台内侧石墙有缺口，半径 ' + rIn + '，第 ' + (i + 1) + ' 段'
      );
    }
  }

  // 旧山道收口与石坪面砖重面时，远看正常，走近后会看见随视角变化的三角形。
  const mountain = createMaanshanScenicMountain(null, null, materials);
  const steps = mountain.getObjectByName('Maanshan_HikingStairs').geometry.getAttribute('position');
  let highest = -Infinity;
  for (let i = 0; i < steps.count; i++) {
    const x = steps.getX(i), z = steps.getZ(i);
    if (x > -264.3 && x < -259.4 && z > 1441.96 && z < 1445.55) highest = Math.max(highest, steps.getY(i));
  }
  assert.ok(highest > 179.35 && highest < 179.39, '登山口需与石坪面砖错层 ' + highest);
}

// 东侧登山口独立起步，中途不重置角色。梯脚的树池曾挡住中线，
// 地面高度仍然正确，单测每级台阶的标高发现不了这个问题。
export async function checkSummitWalk(page) {
  checkSummitGeometry();
  await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    m.player.teleport(-261.8, 1443.36, 179.4, { exitIndoor: true, silent: true, yaw: Math.PI });
    m.obstacleGrid.warmAround(-261.8, 1440, 85);
  });
  await page.waitForFunction(() => {
    const { position, mode } = window.__MAP_STUDIO__.player;
    return mode === 'foot' && Math.hypot(position.x + 261.8, position.z - 1443.36, position.y - 179.4) < 0.09;
  });
  const survey = await page.evaluate(() => {
    const { collision, obstacleGrid } = window.__MAP_STUDIO__;
    let count = 0;
    // 台阶宽 3.4 米，中轴距梯帮至少半米。底部从茶寮后柱外侧开始，
    // 顶部一直查到登山口中线，包含石坎和上层平台的横接处。
    for (let col = -12; col <= 12; col++) {
      for (let row = -19; row <= 48; row++) {
        const x = -261.8 + col / 10;
        const z = 1439.2 + row / 10;
        const { y, inWaterBlocked } = collision.sampleWalkableY(x, z, 179.4, { stepUp: 0.55 });
        if (
          !Number.isFinite(y) ||
          y < 178.5 ||
          y > 179.41 ||
          inWaterBlocked ||
          obstacleGrid.blockedAt(x, z, 0.32 * 0.85, y + 0.24, y + 1.7)
        ) return { blocked: { x, z, y } };
        count++;
      }
    }
    // 仍需拦住花池边缘，不能靠关碰撞让测试通过。
    const solid = (x, z) => obstacleGrid.blockedAt(x, z, 0.272, 178.84, 180.3);
    return { count, rim: solid(-264.2, 1438.88), pillar: solid(-261.8, 1436.73) };
  });
  assert.ok(!survey.blocked, '马鞍山东梯被挡 ' + JSON.stringify(survey.blocked));
  assert.ok(survey.rim, '马鞍山东梯旁的花池边缘缺少碰撞');
  assert.ok(survey.pillar, '茶寮靠梯口的立柱缺少碰撞');

  for (const up of [false, true]) {
    await page.evaluate((up) => {
      const p = window.__MAP_STUDIO__.player;
      const delta = (up ? 0 : Math.PI) - p.lookYaw;
      p.applyTouchLookDelta(-Math.atan2(Math.sin(delta), Math.cos(delta)) / 0.0044, 0);
    }, up);
    await page.keyboard.down('KeyW');
    let result;
    try {
      result = await page.evaluate((up) => new Promise((resolve) => {
        const p = window.__MAP_STUDIO__.player.position;
        const start = performance.now();
        let lastZ = p.z, moved = start, drift = 0;
        function check() {
          const now = performance.now();
          if (Math.abs(p.z - lastZ) > 0.001) moved = now;
          lastZ = p.z;
          drift = Math.max(drift, Math.abs(p.x + 261.8));
          const arrived = up ? p.z > 1443.22 : p.z < 1437.39;
          if (arrived || now - moved > 500 || now - start > 6000) {
            resolve({ arrived, drift, z: p.z, y: p.y, stalled: now - moved });
          } else requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      }), up);
    } finally {
      await page.keyboard.up('KeyW');
    }
    const route = up ? '上台阶' : '下台阶';
    assert.ok(
      result.arrived && result.stalled <= 500 && result.drift < 0.09 && Math.abs(result.y - (up ? 179.4 : 178.6)) < 0.12,
      route + '未直行到平台 ' + JSON.stringify(result)
    );
    await page.waitForTimeout(280);
  }
  console.log('马鞍山看台内弧、石坪、东梯 ' + survey.count + ' 个采样点、树池和键盘往返通过');
}
