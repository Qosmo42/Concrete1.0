import { createBikeMove } from '../../src/player/BikeClearance.js';

// 从车位上车时，两轮车的一端可能已与围挡轻微重合。必须能退出，且不能向里挤。
export function checkBikeParking() {
  const failures = [];
  let cases = 0;
  const check = (ok, label) => {
    cases++;
    if (!ok) failures.push(label);
  };
  for (const halfL of [0.94, 1.1]) {
    const dims = { radius: 0.36, halfL, halfW: 0.36, height: 1.2 };
    for (const sign of [1, -1]) {
      const freeMove = (x, y, z, nx, nz) => ({ x: nx, y, z: nz, blocked: false });
      const barrier = (x, z, radius) => sign * z + radius > 0;
      for (const source of ['grid', 'building', 'wall', 'dynamic']) {
        const move = createBikeMove({
          move: freeMove, groundAt: () => 0,
          obstacleGrid: source === 'grid' ? { blockedAt: barrier } : null,
          collision: {
            isPointInsideAnyBuilding: source === 'building' ? barrier : undefined,
            isPointBlockedByWallSegs: source === 'wall' ? barrier : undefined,
            isDynamicBlocked: source === 'dynamic' ? barrier : undefined,
          },
        });
        const tag = `${source}/${halfL}/${sign}`;
        const bike = { x: 0, z: -(halfL + 0.02) * sign, y: 0, heading: 0, grounded: true };
        const push = (dx, dz) => move(bike, dims, 0, dx, bike.z + sign * dz);
        const hit = push(0, 0.04);
        check(hit.blocked && hit.z === bike.z, tag + '/approach');
        const graze = push(0.06, 0.03);
        check(graze.blocked && graze.z === bike.z && graze.x > 0.05, tag + '/graze');
        bike.z = -sign * (halfL - 0.16);
        check(push(0, 0.02).z === bike.z, tag + '/blocked-inward');
        for (let i = 0; i < 50; i++) bike.z = push(0, -0.004).z;
        check(-sign * bike.z > halfL + 0.03, tag + '/exit');
      }
    }
  }
  return { cases, failures };
}

/** 固定步进真实控制器，覆盖会在一次微步内越过矮墙的三个起点。 */
export async function checkBikeApproach(page) {
  await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    m.setPlayMode(true);
    m.setWeather('clear', { lock: true });
    m.setTimeHours(11.85);
    m.setTimeOfDay('day');
    m.obstacleGrid.warmAround(-265, 415, 140);
    m.engine.pause();
  });
  try {
    await page.keyboard.down('KeyS');
    const parking = await page.evaluate(() => {
      const { player: p, collision: c } = window.__MAP_STUDIO__;
      const x = -265, z = 401.06, y = c.sampleWalkableY(x, z, -2).y;
      p.dismount({ silent: true });
      p.recallAllVehicles({ silent: true });
      p.teleport(x, z, y, { yaw: Math.PI, exact: true, silent: true });
      p.enterVehicle('ninebot', { silent: true });
      const b = p.bikeState;
      Object.assign(b, { x, y, z, heading: Math.PI, speed: 0, steer: 0, grounded: true });
      let closest = z;
      for (let i = 0; i < 48; i++) {
        p.update(1 / 60);
        closest = Math.min(closest, b.z);
      }
      return { closest, z: b.z, speed: b.speed, mode: p.mode,
        front: Math.cos(p.facingYaw), direction: Math.cos(p.travelYaw) };
    });
    await page.keyboard.up('KeyS');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    const impacts = await page.evaluate(() => {
      const { player: p, collision: c } = window.__MAP_STUDIO__;
      const trial = (x, steps) => {
        const z = 419.5, y = c.sampleWalkableY(x, z, -2).y;
        const count = p.getCrashState().launchCount;
        p.teleport(x, z, y, { yaw: Math.PI, exact: true, silent: true });
        if (p.mode === 'ride') p.dismount({ silent: true });
        p.recallAllVehicles({ silent: true });
        p.teleport(x, z, y, { yaw: Math.PI, exact: true, silent: true });
        p.enterVehicle('ninebot', { silent: true });
        const b = p.bikeState;
        Object.assign(b, { x, y, z, heading: Math.PI, grounded: true, velY: 0,
          speed: 0, steer: 0, steerHold: 0, nitrous: 100, nitrousActive: false, lean: 0 });
        for (let i = 0; i < 350 && p.mode === 'ride'; i++) p.update(steps[i % steps.length]);
        const state = p.getCrashState();
        return { x, z: b.z, offset: b.x - x, launches: state.launchCount - count,
          speed: state.lastLaunchSpeed, threshold: p.getHandling('ninebot').maxSpeed * 0.72 };
      };
      return [
        ...[-265.60, -265.36, -265.24].map(x => trial(x, [0.0167, 0.0166, 0.0167])),
        trial(-265, [1 / 120]), trial(-265, [1 / 30]), trial(-265, [1 / 20]),
      ];
    });
    const escaped = parking.mode === 'ride' && parking.closest >= 401.05 && parking.z > 401.5 &&
      parking.speed < 0 && parking.front < -0.99 && parking.direction > 0.99;
    const failed = impacts.filter(s => !(s.z > 401 && s.z < 402 && Math.abs(s.offset) < 0.1 &&
      s.launches === 1 && s.speed >= s.threshold && s.threshold > 10.4));
    return { ok: escaped && !failed.length, parking, tests: impacts.length, failed };
  } finally {
    await page.keyboard.up('KeyS');
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await page.evaluate(() => {
      const { player: p, engine } = window.__MAP_STUDIO__;
      try {
        p.teleport(-265, 419.5, -2.2, { yaw: Math.PI, exact: true, silent: true });
        p.dismount({ silent: true });
        p.recallAllVehicles({ silent: true });
      } finally {
        engine.resume();
      }
    });
  }
}
