import { createRestIndex } from '../map/RestSpots.js';
import { REST_RECLINE } from '../net/NetSyncFlags.js';

const moveKeys = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
  'KeyE',
]);
const stand = { speed: 0, grounded: true, rest: 0, emote: null };

export function createRestSystem({ scene, player, indoorManager, taken }) {
  const index = createRestIndex(scene);
  const api = player.externalRideApi;
  let current = null;
  function leave(restore = true) {
    if (!current) return false;
    const { exit, yaw, pitch, facing } = current;
    current = null;
    if (restore) {
      api.setPose(exit.x, exit.y, exit.z, facing, stand, 0);
      api.setLookAngles(yaw, pitch);
    }
    player.setExternalRide(null);
    return true;
  }
  const controller = {
    id: 'furniture',
    keepIndoorZone: true,
    get restPose() {
      return current?.spot.rest || 0;
    },
    get restExit() {
      return current?.exit;
    },
    allowEmotes: () => false,
    onTeleport: () => leave(false),
    onReplaced: () => leave(),
    onUnstuck: () => leave(),
    onKeyDown(e) {
      if (!moveKeys.has(e.code)) return false;
      if (e.code === 'Space') e.preventDefault?.();
      leave();
      return true;
    },
    update(dt, input) {
      const c = current;
      if (!c) return;
      if (input.movingStick && !player.isInputLocked && !input.photo) {
        leave();
        return;
      }
      const a = c.spot;
      input.setPose(a.x, a.y, a.z, a.yaw, c.motion, dt);
      if (input.photo) return;
      const first = input.view === 'first';
      if (first !== c.first) {
        c.first = first;
        input.setLookAngles(
          first ? a.yaw : a.yaw + Math.PI - (a.lying || a.desk ? 1.01 : 0.48),
          first ? (a.desk ? 0.37 : 0.18) : a.desk ? 0.57 : a.lying ? 0.48 : 0.26
        );
      }
      if (first) {
        const tilt = a.lying ? (a.rest === REST_RECLINE ? -0.64 : -0.99) : 0.03;
        input.applyFirstPersonCamera(dt, c.eye, 66, tilt);
      } else {
        input.applyThirdPersonCamera(dt, a.x, a.y, a.z, false, c.distance, a.lying ? 0.23 : 0.49);
      }
    },
  };
  function use(spot, trigger) {
    if (!player.canRest || current || taken(spot)) return false;
    const lounge = spot.rest === REST_RECLINE;
    const forward = spot.lying ? (lounge ? -0.54 : -0.7) : 0.126;
    const dy = spot.lying ? (lounge ? 0.63 : 0.33) : 0.86;
    const eye = player.position.clone().set(spot.x + spot.fx * forward, spot.y + dy, spot.z + spot.fz * forward);
    current = {
      spot,
      eye,
      exit: player.position.clone(),
      facing: player.facingYaw,
      yaw: api.camYaw,
      pitch: api.camPitch,
      distance: spot.distance || (spot.lying ? 2.74 : 2.65),
      motion: { speed: 0, grounded: true, rest: spot.rest, emote: null },
    };
    player.setExternalRide(controller);
    controller.update(0, api);
    if (current) trigger?.();
    return true;
  }
  function prompt(indoor) {
    if (current) return { id: 'leave-seat', key: 'F', label: '起身 · ' + current.spot.label, execute: () => leave() };
    if (!player.canRest) return null;
    const p = player.position;
    const spot = index.find(p, player.lookYaw, indoorManager?.getCurrentZone?.()?.id, taken);
    if (!spot) return null;
    const d = Math.hypot(spot.x - p.x, spot.z - p.z);
    const matches =
      indoor?.id && (spot.trigger === indoor.id || (spot.trigger instanceof RegExp && spot.trigger.test(indoor.id)));
    if (indoor && !matches) {
      // A chair and the screen above it often share the same horizontal
      // direction. Aim at the screen/card to use it, down at the cushion to sit.
      const along = (spot.x - p.x) * Math.sin(player.lookYaw) + (spot.z - p.z) * Math.cos(player.lookYaw);
      const looksAtSeat = api.camPitch >= 0.66 && along >= 0.85 * d;
      if (!looksAtSeat && (indoor.inFocus || indoor.distance < d + 0.22)) return null;
    }
    return {
      id: 'rest-spot',
      key: 'F',
      label: spot.action,
      distance: d,
      execute: () => use(spot, matches ? indoor.onTrigger : spot.onUse),
    };
  }
  return {
    prompt,
    leave,
    isResting: () => !!current,
    list: () =>
      index.list().map(({ x, y, z, yaw, rest, label, range, owner, zone }) => ({
        x,
        y,
        z,
        yaw,
        rest,
        label,
        range,
        source: owner.name,
        zone,
      })),
    dispose() {
      leave();
      index.dispose();
    },
  };
}
