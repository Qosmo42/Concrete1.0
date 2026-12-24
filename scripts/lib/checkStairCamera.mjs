// 只把起点放在西天井楼梯入口。三段楼梯和两处平台均由真实步行输入连续通过。
// 独立查询真实踏面，检查镜头到角色上身之间的视线，不能复用镜头对台阶的筛选上限。
export async function descendFengqingStairs(page) {
  await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    m.player.teleport(-528, 430.55, 7.6, { yaw: 0, pitch: .22, exact: true, silent: true });
  });
  await page.waitForTimeout(360);
  await page.keyboard.down('ControlLeft');
  try {
    await page.keyboard.down('KeyW');
    return await page.evaluate(() => new Promise(resolve => {
      const m = window.__MAP_STUDIO__;
      const feet = m.player.position, lens = m.engine.camera.position;
      const start = performance.now();
      const stepOpts = { stepUp: 6.5 };
      let frames = 0, clipped = 0, minGap = Infinity;
      function inspect() {
        if (feet.z >= 432 && feet.z < 450) {
          let gap = Infinity;
          for (let i = 1; i <= 8; i++) {
            const t = i / 8;
            const x = feet.x + t * (lens.x - feet.x);
            const z = feet.z + t * (lens.z - feet.z);
            const y = feet.y + 1.2 + t * (lens.y - feet.y - 1.2);
            const floor = m.collision.sampleWalkableY(x, z, feet.y, stepOpts);
            gap = Math.min(gap, y - floor.y);
          }
          frames++;
          if (gap <= 0) clipped++;
          minGap = Math.min(minGap, gap);
        }
        if (feet.z >= 449.46 || performance.now() - start > 18000) {
          resolve({ frames, clipped, minGap, x: feet.x, y: feet.y, z: feet.z, view: m.player.view });
        } else requestAnimationFrame(inspect);
      }
      inspect();
    }));
  } finally {
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ControlLeft');
  }
}
