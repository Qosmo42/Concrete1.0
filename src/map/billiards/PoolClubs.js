import { Group } from 'three';
import { filterMainland } from '../../game/IslandTableView.js';
import { measureAsset } from '../../player/ProceduralAssetUtils.js';
import { makePoolFront } from './PoolFront.js';
import { POOL_HALLS, CLUB_Y } from './PoolPlan.js';
import { clubBounds, prepareHall } from './PoolHall.js';

export function createPoolClubs(ctx) {
  const fronts = POOL_HALLS.map((h) => ({ h, ...makePoolFront(h, ctx) }));
  const { engine, indoorManager, player, barSystem } = ctx;
  // The city renderer caches its top-level graph. Moving through the door
  // should change only this branch, including the shared racks and camera.
  const layer = new Group();
  layer.name = 'BilliardClubInterior';
  layer.visible = false;
  engine.scene.add(layer);
  let active = null,
    room = null,
    restore = null;
  let prepared = null;
  function approach(h) {
    if (prepared?.h === h) return prepared;
    prepared?.dispose();
    const next = (prepared = prepareHall(h));
    if (!active) {
      const schedule = () => {
        if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout: 220 });
        else requestAnimationFrame(step);
      };
      function step() {
        if (active || prepared !== next) return;
        if (next.step()) requestAnimationFrame(schedule);
      }
      schedule();
    }
    return next;
  }
  function interiorVisible(show) {
    if (layer.visible === show) return;
    layer.visible = show;
    if (!show) {
      restore?.();
      restore = null;
      return;
    }
    const data = engine.camera.userData;
    const prior = data.closeupFar;
    const unfilter = filterMainland(engine);
    data.closeupFar = 64;
    restore = () => {
      unfilter();
      data.closeupFar = prior;
    };
  }
  for (const h of POOL_HALLS) {
    const exit = { x: h.bx, y: CLUB_Y, z: h.bz + 17.81 };
    indoorManager.registerZone({
      id: h.id,
      name: h.name,
      bounds: clubBounds(h),
      floorY: CLUB_Y,
      maxWalkSpeed: 3.48,
      fov: 68,
      exitSpawnPos: h.exit,
      exitSpawnYaw: h.wallYaw,
      onEnter() {
        active = h;
        room = approach(h).enter(layer);
        barSystem.setPoolHall(h, layer);
        interiorVisible(true);
      },
      onExit() {
        barSystem.setPoolHall(null);
        interiorVisible(false);
        room?.dispose();
        room = active = null;
      },
      interactions: [
        {
          id: 'exit_' + h.id,
          label: '回到' + h.road,
          pos: exit,
          radius: 2.49,
          facingTarget: exit,
          onTrigger: () => indoorManager.exitZone({ spawnPos: h.exit, spawnYaw: h.wallYaw }),
        },
      ],
    });
    indoorManager.registerOutdoorPortal({
      id: 'enter_' + h.id,
      label: '进入' + h.name + ' · 观战免费',
      pos: h.door,
      radius: 2.56,
      onTrigger: () => {
        if (player.mode !== 'foot' || player.isExternalRiding) {
          ctx.hud?.toast?.('请先下车，步行进店');
          return;
        }
        indoorManager.enterZone(h.id, {
          spawnPos: { x: h.bx, y: CLUB_Y, z: h.bz + 16.24 },
          spawnYaw: Math.PI,
        });
      },
    });
  }
  function prompt() {
    if (!active || player.isExternalRiding || barSystem.isAnyModalOpen()) return null;
    const t = barSystem.getPoolPrompt(player.position);
    return t ? { id: t.tableId, key: 'F', label: t.label, execute: () => barSystem.openPoolTable(t.tableId) } : null;
  }
  function update(p, night, clay) {
    // A drone launched indoors switches back to a city view. Never clip
    // that camera or show the back of the upstairs room from outside.
    if (active) {
      interiorVisible(
        Math.abs(p.x - active.bx) < 13.7 && Math.abs(p.z - active.bz) < 19.2 && p.y > CLUB_Y - 0.5 && p.y < CLUB_Y + 7.2
      );
    }
    for (const { h, root, forecourt } of fronts) {
      root.visible = (p.x - h.bx) ** 2 + (p.z - h.bz) ** 2 < 145 ** 2;
      if (!root.visible) continue;
      if (
        !active &&
        !player.isExternalRiding &&
        player.mode === 'foot' &&
        Math.abs(player.position.y - h.y) < 2 &&
        (player.position.x - h.door.x) ** 2 + (player.position.z - h.door.z) ** 2 < 14 ** 2
      )
        approach(h);
      forecourt.setNightMix(night);
      forecourt.setClayMode(clay);
    }
  }
  return {
    update,
    prompt,
    get active() {
      return active;
    },
    stats: () => ({ room: room && measureAsset(room.group), fronts: fronts.map(({ root }) => measureAsset(root)) }),
  };
}
