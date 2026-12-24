import * as THREE from 'three';
import { getVehicleDef } from '../player/VehicleRegistry.js';

/**
 * 网上柳州 · 联机顺风车乘客视角与车上坐席控制器（RemoteRideController）
 *
 * - 乘客申请上车获车主同意后，通过 player.setExternalRide 无缝接管角色坐姿与镜头
 * - 每帧紧贴车主远端真车（驾驶中或停放态）的真实乘客座位世界坐标，0 抖动跟随穿行全城
 * - 支持 V 键自由切换「第一人称车窗观景」与「第三人称自由环绕镜头」
 * - 支持 E 键随时安全下车（自动避开墙体/建筑/江水落脚），或在车主收车/进屋/离线时自动安全着陆
 */
export function createRemoteRideController({
  player,
  remotePlayers,
  multiplayer,
  collision = null,
  hud = null,
  multiplayerHud = null,
  sound = null,
  onCoopCruiseBonus = null,
} = {}) {
  let activeRide = null; // { hostId, hostNick, vehId, vehName, seatIndex, lastCarX, lastCarY, lastCarZ, lastYaw, exitSide, isTwoWheeler, missingSec, coopDistAccum, cheerCooldown }
  const hostPassengers = new Map(); // passengerId -> { passengerId, passengerNick, vehId, seatIndex }

  const _seatEye = new THREE.Vector3();
  const _passAnimCar = { carPassenger: true, speed: 0 };
  const _passAnimPillion = { pillion: true, speed: 0, steer: 0 };

  function triggerPassengerCheer() {
    if (!activeRide) return false;
    if ((activeRide.cheerCooldown || 0) > 0) return false;
    activeRide.cheerCooldown = 3.0;
    multiplayer?.sendInteract?.(activeRide.hostId, 'like');
    multiplayer?.sendEmote?.('wave');
    multiplayer?.sendPropFx?.({
      kind: 'sparkler',
      x: activeRide.lastCarX || player?.position?.x || 0,
      y: (activeRide.lastCarY || player?.position?.y || 0) + 1.25,
      z: activeRide.lastCarZ || player?.position?.z || 0,
      yaw: activeRide.lastYaw || 0,
      paletteIdx: Math.floor(Math.random() * 6),
    });
    sound?.playUiClick?.();
    hud?.toast?.(`向 ${activeRide.hostNick} 挥手打 Call，气氛拉满！`, 2200);
    return true;
  }

  function syncHudState() {
    multiplayerHud?.setActivePassengerRide?.(
      activeRide
        ? {
            hostId: activeRide.hostId,
            hostNick: activeRide.hostNick,
            vehId: activeRide.vehId,
            vehName: activeRide.vehName,
            seatIndex: activeRide.seatIndex,
          }
        : null
    );
    multiplayerHud?.setHostPassengers?.([...hostPassengers.values()]);
  }

  function computeSafeExitPoint(carX, carY, carZ, yaw, exitSide = -1) {
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const sideSign = exitSide >= 0 ? 1 : -1;
    const candidates = [
      [carX + rightX * sideSign * 1.85, carZ + rightZ * sideSign * 1.85],
      [carX - rightX * sideSign * 1.85, carZ - rightZ * sideSign * 1.85],
      [carX - fwdX * 2.4, carZ - fwdZ * 2.4],
      [carX + fwdX * 2.4, carZ + fwdZ * 2.4],
      [carX, carZ],
    ];
    for (let i = 0; i < candidates.length; i++) {
      const [tx, tz] = candidates[i];
      if (collision && typeof collision.resolveMove === 'function') {
        const res = collision.resolveMove(carX, carY, carZ, tx, tz, 0.36, 1.1, { isVehicle: false });
        if (res && !res.inWaterBlocked && Number.isFinite(res.x) && Number.isFinite(res.z)) {
          return { x: res.x, y: Number.isFinite(res.y) ? res.y : carY, z: res.z };
        }
      }
    }
    if (collision && typeof collision.getSafeSpawnPoint === 'function') {
      const safe = collision.getSafeSpawnPoint(carX, carZ, carY);
      if (safe && Number.isFinite(safe.x) && Number.isFinite(safe.z)) {
        return { x: safe.x, y: Number.isFinite(safe.y) ? safe.y : carY, z: safe.z };
      }
    }
    return { x: carX + rightX * sideSign * 1.6, y: carY, z: carZ + rightZ * sideSign * 1.6 };
  }

  const externalCtrl = {
    onTeleport() {
      leavePassengerRide({ notifyServer: true, teleporting: true, silent: true });
    },
    onKeyDown(e) {
      if (!activeRide || e.repeat) return false;
      if (e.code === 'KeyE') {
        e.preventDefault();
        leavePassengerRide({ notifyServer: true, toast: `已从 ${activeRide.hostNick} 的${activeRide.vehName}下车` });
        return true;
      }
      if (e.code === 'KeyV') {
        e.preventDefault();
        const nextView = player.view === 'first' ? 'third' : 'first';
        player.setView?.(nextView);
        sound?.playUiClick?.();
        hud?.toast?.(nextView === 'first' ? '已切换车内第一视角（按 V 切回第三视角）' : '已切换车外环绕视角（按 V 切回第一视角）', 2000);
        return true;
      }
      if (e.code === 'Space' || e.code === 'KeyQ') {
        e.preventDefault();
        triggerPassengerCheer();
        return true;
      }
      if (e.code === 'KeyC') {
        return true;
      }
      return false;
    },
    update(dt, api) {
      if (!activeRide) {
        player.setExternalRide?.(null);
        return;
      }
      const tf = remotePlayers?.getPeerVehicleSeatWorldTransform?.(
        activeRide.hostId,
        activeRide.vehId,
        activeRide.seatIndex
      );
      if (!tf) {
        activeRide.missingSec += dt;
        // 超过 4 秒仍找不到车主（如意外掉线或切走），自动安全落地下车
        if (activeRide.missingSec > 4.0) {
          leavePassengerRide({ notifyServer: true, toast: '车主已离开附近，你已安全下车' });
        }
        return;
      }
      activeRide.missingSec = 0;
      if (activeRide.cheerCooldown > 0) {
        activeRide.cheerCooldown = Math.max(0, activeRide.cheerCooldown - dt);
      }
      const prevYaw = activeRide.hasPose ? activeRide.lastYaw : tf.yaw;
      if (activeRide.hasPose) {
        const stepDist = Math.hypot(tf.carX - activeRide.lastCarX, tf.carZ - activeRide.lastCarZ);
        if (stepDist > 0.02 && stepDist < 25 && (tf.speed || 0) > 1.6) {
          activeRide.coopDistAccum = (activeRide.coopDistAccum || 0) + stepDist;
          if (activeRide.coopDistAccum >= 180) {
            activeRide.coopDistAccum -= 180;
            activeRide.coopMilestones = (activeRide.coopMilestones || 0) + 1;
            const bonusCoins = 25;
            const bonusXp = 15;
            onCoopCruiseBonus?.({
              hostId: activeRide.hostId,
              hostNick: activeRide.hostNick,
              vehId: activeRide.vehId,
              bonusCoins,
              bonusXp,
              milestones: activeRide.coopMilestones,
            });
            hud?.toast?.(`与 ${activeRide.hostNick} 同乘兜风 180m · 默契赏金 +¥${bonusCoins}`, 2800);
          }
        }
      }
      activeRide.hasPose = true;
      activeRide.lastCarX = tf.carX;
      activeRide.lastCarY = tf.carY;
      activeRide.lastCarZ = tf.carZ;
      activeRide.lastYaw = tf.yaw;
      activeRide.exitSide = tf.exitSide;
      activeRide.isTwoWheeler = tf.isTwoWheeler;

      const anim = tf.isTwoWheeler ? _passAnimPillion : _passAnimCar;
      anim.speed = tf.speed || 0;
      if (tf.isTwoWheeler) anim.steer = tf.steer || 0;

      api.setPose(tf.x, tf.y, tf.z, tf.yaw, anim, dt, tf.seatPitch || 0);

      if (!api.photo) {
        const switchedToFirst = api.view === 'first' && activeRide.lastView !== 'first';
        activeRide.lastView = api.view;
        if (api.view === 'first') {
          if (switchedToFirst) {
            api.setLookAngles?.(tf.yaw, 0.14);
          } else {
            const dyaw = Math.atan2(Math.sin(tf.yaw - prevYaw), Math.cos(tf.yaw - prevYaw));
            if (Math.abs(dyaw) > 1e-6 && Math.abs(dyaw) < 1.2) {
              api.addLookYawDelta?.(dyaw);
            }
          }
          const eyeYOff = tf.isTwoWheeler ? 1.38 : 1.05;
          const seatPitch = Number.isFinite(tf.seatPitch) ? tf.seatPitch : 0;
          const upOff = eyeYOff * Math.cos(seatPitch);
          const fwdOff = 0.1 + Math.sin(seatPitch) * 0.25;
          _seatEye.set(
            tf.x + Math.sin(tf.yaw) * fwdOff,
            tf.y + upOff,
            tf.z + Math.cos(tf.yaw) * fwdOff
          );
          api.applyFirstPersonCamera(dt, _seatEye, 68, 0.06);
        } else {
          api.applyThirdPersonCamera(dt, tf.carX, tf.carY + (tf.isTwoWheeler ? 0.15 : 0.25), tf.carZ, true);
        }
      }
    },
  };

  function startPassengerRide({ hostId, hostNick, vehId, seatIndex = 1 }) {
    if (!hostId || !vehId || !player) return false;
    if (activeRide) {
      leavePassengerRide({ notifyServer: false, silent: true });
    }
    const def = getVehicleDef(vehId);
    const vehName = def?.name || vehId;
    const tf = remotePlayers?.getPeerVehicleSeatWorldTransform?.(hostId, vehId, seatIndex);
    activeRide = {
      hostId: String(hostId),
      hostNick: String(hostNick || '车主'),
      vehId: String(vehId),
      vehName,
      seatIndex: Number(seatIndex) || 1,
      lastCarX: tf ? tf.carX : player.position.x,
      lastCarY: tf ? tf.carY : player.position.y,
      lastCarZ: tf ? tf.carZ : player.position.z,
      lastYaw: tf ? tf.yaw : 0,
      hasPose: Boolean(tf),
      lastView: null,
      exitSide: tf ? tf.exitSide : -1,
      isTwoWheeler: tf ? tf.isTwoWheeler : Boolean(def?.isTwoWheeler),
      missingSec: 0,
      coopDistAccum: 0,
      coopMilestones: 0,
      cheerCooldown: 0,
    };
    remotePlayers?.setRideHostId?.(activeRide.hostId);
    player.setExternalRide?.(externalCtrl);
    sound?.playCarDoor?.(true);
    hud?.toast?.(`已坐上 ${activeRide.hostNick} 的${vehName} · E 下车 / V 切视角 / Space 挥手欢呼`, 3400);
    syncHudState();
    return true;
  }

  function leavePassengerRide({ notifyServer = true, teleporting = false, silent = false, toast = '' } = {}) {
    if (!activeRide) return false;
    const prev = activeRide;
    activeRide = null;
    remotePlayers?.setRideHostId?.(null);
    player?.setExternalRide?.(null);
    if (!teleporting && player) {
      const safeExit = computeSafeExitPoint(prev.lastCarX, prev.lastCarY, prev.lastCarZ, prev.lastYaw, prev.exitSide);
      player.teleport?.(safeExit.x, safeExit.z, safeExit.y, {
        yaw: prev.lastYaw + Math.PI * 0.5 * (prev.exitSide >= 0 ? 1 : -1),
        silent: true,
      });
    }
    if (notifyServer) {
      multiplayer?.sendRideLeave?.();
    }
    if (!silent) {
      sound?.playCarDoor?.(false);
      if (toast) hud?.toast?.(toast, 2600);
    }
    syncHudState();
    return true;
  }

  function onHostPassengerBoarded({ passengerId, passengerNick, vehId, seatIndex }) {
    if (!passengerId) return;
    const def = getVehicleDef(vehId);
    hostPassengers.set(String(passengerId), {
      passengerId: String(passengerId),
      passengerNick: String(passengerNick || '柳州市民'),
      vehId: String(vehId || ''),
      vehName: def?.name || vehId || '车辆',
      seatIndex: Number(seatIndex) || 1,
    });
    multiplayer?.setHighRateMove?.(hostPassengers.size > 0);
    sound?.playCarDoor?.(true);
    hud?.toast?.(`${passengerNick || '玩家'} 已上车（${seatIndex === 1 ? '副驾/后座' : `座位 ${seatIndex + 1}`}）`, 2600);
    syncHudState();
  }

  function onHostPassengerUnboarded({ passengerId, passengerNick, reason }) {
    if (!passengerId) return;
    const existed = hostPassengers.delete(String(passengerId));
    multiplayer?.setHighRateMove?.(hostPassengers.size > 0);
    if (existed) {
      sound?.playCarDoor?.(false);
      if (reason !== 'host_kicked' && reason !== 'vehicle_recalled') {
        hud?.toast?.(`${passengerNick || '乘客'} 已下车`, 2200);
      }
      syncHudState();
    }
  }

  function clearAll() {
    if (activeRide) {
      leavePassengerRide({ notifyServer: false, teleporting: true, silent: true });
    }
    remotePlayers?.setRideHostId?.(null);
    const hadPassengers = hostPassengers.size > 0;
    if (hadPassengers) {
      hostPassengers.clear();
    }
    multiplayer?.setHighRateMove?.(hostPassengers.size > 0);
    if (hadPassengers) {
      syncHudState();
    }
  }

  return {
    startPassengerRide,
    leavePassengerRide,
    triggerPassengerCheer,
    onHostPassengerBoarded,
    onHostPassengerUnboarded,
    clearAll,
    isRidingAsPassenger: () => activeRide !== null,
    getActiveRide: () => (activeRide ? { ...activeRide } : null),
    getHostPassengers: () => [...hostPassengers.values()],
  };
}
