import * as THREE from 'three';
import { filterMainland } from '../IslandTableView.js';
import { measureAsset, safeDisposeInstance } from '../../player/ProceduralAssetUtils.js';
import { ARCADE, arcadeBounds, nearestStation, world, atStation } from './ArcadePlan.js';
import { makeArcadeEntry } from './ArcadeEntry.js';
import { prepareArcadeRoom } from './ArcadeRoom.js';
import { createArcadeConsole } from '../../ui/arcade/ArcadeConsole.js';

export function createArcadeHall(context) {
  const { engine, indoorManager, player, worldClock, ringToss, basketball3D, multiplayer,
    opsManager, hud, isAnyBlockingModalOpen, syncPosition } = context;
  const entry = makeArcadeEntry(context);
  const exit = world(0,22.9);
  const layer = new THREE.Group();
  layer.name = 'MixcArcadeHall';
  layer.visible = false;
  engine.scene.add(layer);
  let inside = false, room = null, resetView = null, listing = 0, counts = {};
  const sightline = { ...world(0,0,1.6), radius:38 };
  const enabled = s => opsManager.isFeatureEnabled(s.kind === 'rings' ? 'ring_toss' : 'street_games');
  const menu = createArcadeConsole({
    ...context,
    canPlay: s => inside && atStation(s,player.position) && enabled(s),
    onStart(s) {
      if (s.kind === 'rings') return ringToss.startRound(s);
      return basketball3D.startByVenueId(s.id);
    },
    onClose() {
      player.setInputLocked?.(isAnyBlockingModalOpen());
      listing = 0;
    },
  });
  function focused() { return menu.active || basketball3D.isActive() || ringToss.isActive(); }

  function prepare() {
    if (room) return;
    room = prepareArcadeRoom();
    const pending = room;
    const step = () => {
      if (inside || pending !== room) return;
      if (pending.step()) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function enter() {
    prepare();
    inside = true;
    listing = 0;
    counts = {};
    while (room.step()) { /* 门前已经预热的批次无需重建 */ }
    room.updateSeats(counts);
    layer.add(room.root);
    ringToss.mountRoom(layer);
    layer.visible = true;
    const data = engine.camera.userData, far = data.closeupFar;
    const release = filterMainland(engine);
    data.closeupFar = 68;
    worldClock.setIndoorView(true);
    resetView = () => {
      release();
      data.closeupFar = far;
      worldClock.setIndoorView(false);
    };
  }
  function leave() {
    inside = false;
    menu.close();
    basketball3D.cancel();
    basketball3D.clearFlyingBalls();
    ringToss.mountRoom(null);
    layer.visible = false;
    resetView?.(); resetView = null;
  }
  indoorManager.registerZone({
    id: ARCADE.id, name: ARCADE.name, floorY:ARCADE.y, bounds:arcadeBounds(),
    maxWalkSpeed:4.24, fov:72, exitSpawnPos:ARCADE.exit, exitSpawnYaw:ARCADE.yaw + Math.PI,
    onEnter:enter, onExit:leave, interactions:[{
      id:'arcade-exit', label:'回到万象城北门', pos:exit, radius:2.44,
      onTrigger:() => indoorManager.exitZone({ spawnPos:ARCADE.exit, spawnYaw:ARCADE.yaw + Math.PI }),
    }],
  });
  indoorManager.registerOutdoorPortal({
    id:'arcade-entry', label:'进龙城电玩城 · 免费入场', pos:ARCADE.door, radius:2.68,
    onTrigger:() => {
      if (player.mode !== 'foot' || player.isExternalRiding) return hud.toast('请先下车，步行进场');
      indoorManager.enterZone(ARCADE.id,{ spawnPos:world(0,19.96), spawnYaw:Math.PI });
    },
  });
  multiplayer.on('arcade', m => {
    if (!inside) return;
    if (m.op === 'list') {
      counts = m.counts || {};
      room.updateSeats(counts);
      menu.updateSeats(counts);
    } else menu.receive(m);
  });
  let online = multiplayer.isConnected();
  multiplayer.on('status', state => {
    if (state.connected === online) return;
    online = state.connected;
    if (!inside) return;
    listing = 0;
    counts = {};
    room.updateSeats(counts);
    if (!online) menu.offline();
    menu.updateSeats(counts);
  });

  function prompt() {
    if (!inside || focused()) return null;
    const s = nearestStation(player.position,player.lookYaw);
    if (!s) return null;
    const seats = counts[s.id] || 0;
    const guide = s.isBoard ? ['入座对弈','已有 1 人等你','对局中 · 可单练'][seats] :
      s.kind === 'rings' ? '20 柳币 / 5 圈' : '45 秒挑战';
    return {
      id:s.id, key:'F', label:s.name + ' · ' + (enabled(s) ? guide : '维护中'), ready:enabled(s),
      execute:() => {
        if (!inside || focused() || !enabled(s) || !atStation(s,player.position)) return false;
        syncPosition();
        player.setInputLocked(true);
        if (document.pointerLockElement) document.exitPointerLock?.();
        basketball3D.clearFlyingBalls();
        menu.open(s, seats);
        return true;
      },
    };
  }
  function update(dt) {
    const p = player.position;
    const dist = (p.x-ARCADE.wall.x)**2 + (p.z-ARCADE.wall.z)**2;
    entry.visible = !inside && dist < 150 ** 2;
    if (inside) {
      if (menu.active) menu.update();
      // 特写机位位于投掷线之后。只在本机隐藏角色，旁观者仍能看见玩家站在机台前。
      if ((basketball3D.isActive() || ringToss.isActive()) && player.avatar) player.avatar.visible = false;
      if ((listing -= dt) <= 0 && multiplayer.isConnected()) {
        listing = 20;
        multiplayer.sendArcade({ op:'list' });
      }
      return;
    }
    if (dist < 24**2 && Math.abs(p.y-ARCADE.street.y) < 5 && !room) prepare();
    if (dist > 140**2 && room) {
      safeDisposeInstance(room.root);
      room = null;
    }
  }
  return {
    prompt, update, sightline,
    get key() { return inside ? ARCADE.key : ''; },
    get focused() { return inside && focused(); },
    get inMenu() { return menu.active; },
    escape: () => menu.escape(),
    stats: () => ({ inside, occupied:counts, room:room && measureAsset(room.root), stage:measureAsset(layer), entry:measureAsset(entry) }),
  };
}
