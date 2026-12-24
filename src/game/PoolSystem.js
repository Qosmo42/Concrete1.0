import * as THREE from 'three';
import {
  POOL_TABLES,
  POOL_CLOTH as Y,
  POOL_R as R,
  poolRailDistance,
} from '../map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import { POOL_FPS, POOL_WINDUP, freePoolPoint, newPoolGame, rollPool } from './PoolRules.js';
import { MATCH_VERSION, PASS_PRICE } from './TableRules.js';
import { createPoolRoom } from './PoolRoom.js';
import { createPoolProps } from './PoolProps.js';
import { createPoolHud } from '../ui/PoolHud.js';
import { holdTableView } from './IslandTableView.js';

const empty = newPoolGame();
const idle = (t) => ({ table: t.id, names: [], seat: -1, game: null, motion: null, remaining: 0, epoch: 0 });
const turn = (s) =>
  s?.game && s.seat >= 0 && s.game.winner === -1 && s.game.turn === s.seat && !s.motion && !s.settling;
const landscape = () => window.innerWidth > window.innerHeight;
const frameY = Y + R;

export function createPoolSystem({ engine, player, multiplayer, sound, parent, onChange, onWallet, getLocalUserId }) {
  let online = !!multiplayer?.getStatus?.()?.connected;
  const visitor = { nick: '你' };
  const list = (entries) => entries.map((t) => ({ t, msg: idle(t), props: null, replay: null }));
  let hall = null,
    hallLayer = null,
    tables = list(POOL_TABLES);
  const first = POOL_TABLES[0];
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const ray = new THREE.Raycaster(),
    screen = new THREE.Vector2(),
    hit = new THREE.Vector3();
  let near = false,
    initialized = null,
    preparing = false,
    watched = false,
    retryAt = 0,
    active = null,
    solo = null;
  let view = null,
    hud = null,
    input = null,
    prevX = 0;
  const send = (p) => multiplayer?.sendPool?.(p);
  let account = null,
    purchasing = '',
    reconnecting = false,
    leaveAt = 0;
  const latency = () => Math.max(0, Math.min(750, Number(multiplayer?.getRttMs?.() || 0) * 0.5));
  const access = () => {
    const a = account?.userId && account.userId === getLocalUserId?.() ? account : null;
    return { ...a, connected: online || !!solo, offline: !!solo, reconnecting, purchasing: !!purchasing, hall: !!hall };
  };
  function refreshHud() {
    if (!active || !hud) return;
    hud.render(input.departure || active.msg, input, access());
    syncAim();
  }
  function onAccess(message) {
    if (message.userId && message.userId !== getLocalUserId?.()) return;
    const expiry = message.expiresAt || 0;
    account = { ...message, passUntil: performance.now() + expiry - message.serverNowMs - latency() };
    if (message.userId) onWallet?.(message.coins, message.saveRevision);
    if (message.purchase !== undefined) {
      const join = purchasing && active?.t.id === purchasing;
      purchasing = '';
      if (join && message.purchase) {
        hud.flash(message.charged ? '已扣 ' + message.charged + ' 柳币 · 五店通用' : '通票仍有效，本次未扣费');
        if (active.msg.seat < 0) request({ op: 'sit' });
      }
    }
    refreshHud();
  }
  function ensureProps() {
    if (initialized || !engine?.scene || typeof document === 'undefined') return;
    const batch = (initialized = createPoolProps(hallLayer || parent || engine.scene, hall));
    for (const d of tables) {
      d.props = initialized.build(d.t);
      d.props.rack(empty.balls, true);
      d.props.root.visible = false;
    }
    // Submit the shared ball program while the room is still out of sight.
    // Drawing it on the same frame would stall on the driver's link check.
    const compiling = engine.compileForScene?.(tables[0].props.root);
    if (compiling) {
      preparing = true;
      const ready = () => {
        if (initialized !== batch) return;
        preparing = false;
        if (near && initialized) for (const d of tables) d.props.root.visible = true;
      };
      compiling.then(ready, ready);
    }
  }
  function syncAim() {
    if (!active || !turn(active.msg)) return;
    const { game } = active.msg;
    const cue = input.place || game.balls[0];
    const id = active.props.aim(game, cue, input.angle, input.power);
    hud.feedback(input, id);
  }
  function placeCue(p) {
    const { game } = active.msg;
    if (!freePoolPoint(game.balls, p)) {
      hud.flash('这里放不下，换个空位');
      return;
    }
    input.place = p;
    input.placing = false;
    const rack = game.balls.slice();
    rack[0] = p;
    active.props.rack(rack, landscape());
    syncAim();
  }
  function pointer(e, down) {
    if (!turn(active.msg) || input.pending || (!online && !solo)) return;
    if (input.closeUp) {
      if (!down) input.angle += (e.clientX - prevX) * 0.0032;
      prevX = e.clientX;
    } else {
      const { camera } = engine;
      camera.updateMatrixWorld();
      screen.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
      ray.setFromCamera(screen, camera);
      plane.constant = -(active.t.y + frameY);
      if (!ray.ray.intersectPlane(plane, hit)) return;
      view.root.worldToLocal(hit);
      if (input.placing) {
        if (down) placeCue({ x: hit.x, z: hit.z });
        return;
      }
      const cue = input.place || active.msg.game.balls[0],
        dx = hit.x - cue.x,
        dz = hit.z - cue.z;
      if (dx * dx + dz * dz < 0.0006) return;
      input.angle = Math.atan2(dx, -dz);
    }
    syncAim();
  }
  function power(p) {
    if (!turn(active.msg) || input.pending || (!online && !solo)) return;
    input.power = Math.min(1, Math.max(0.03, p));
    syncAim();
  }
  function request(payload) {
    if (!active) return;
    const req = { ...payload, table: active.t.id, matchVersion: MATCH_VERSION };
    if (!online && !solo) {
      hud.flash('正在重连，倒计时继续');
      return;
    }
    if (solo) {
      const result = solo.receive(visitor, req, performance.now());
      if (result && result !== 'watch') hud.flash(result);
    } else if (!send(req)) {
      purchasing = '';
      hud.flash('正在重连，倒计时继续');
    }
  }
  function command(key, wager = 0) {
    if (!active || input.departure) return;
    const { game, epoch } = active.msg;
    if (key === 'buy') {
      if (purchasing || !online || !account || !hall) return;
      purchasing = active.t.id;
      request({ op: 'pass', price: PASS_PRICE, expectedExpiry: account.expiresAt });
      return refreshHud();
    }
    if (key === 'after') return request({ op: 'after', epoch, value: !active.msg.after?.[active.msg.seat] });
    if (key === 'resign') {
      if (solo) return close(true);
      if (!online) return hud.flash('断线期间无法主动认输');
      return request({ op: 'leave', forfeit: true, epoch });
    }
    if (key === 'start' || key === 'practice')
      return request({ op: 'start', epoch, wager, practice: key === 'practice' });
    if (key === 'accept' || key === 'reject') {
      const q = active.msg.quote;
      if (q) request({ op: 'confirm', epoch, proposalId: q.id, wager: q.stake, cancel: key === 'reject' });
      return;
    }
    if (key === 'join') return request({ op: 'sit' });
    if (!turn(active.msg) || input.pending) return;
    if (key === 'view') {
      input.closeUp = !input.closeUp;
      input.placing = false;
    }
    if (key === 'place' && game.inHand) {
      input.closeUp = false;
      input.placing = !input.placing;
    }
    if (key === 'left' || key === 'right') input.angle += (key === 'left' ? -1 : 1) * 0.003;
    if (key === 'raise' || key === 'lower') return power(input.power + (key === 'raise' ? 0.02 : -0.02));
    if (key === 'shoot' && !input.placing) {
      input.pending = true;
      input.since = performance.now();
      request({
        op: 'stroke',
        epoch,
        shots: game.shots,
        angle: Math.atan2(Math.sin(input.angle), Math.cos(input.angle)),
        power: input.power,
        place: input.place,
      });
    }
    syncAim();
  }
  function updateCamera(dt, frame, camera) {
    const p = active?.msg;
    if (!p) return;
    const wide = landscape();
    if (wide !== input.wide && !p.motion) {
      input.wide = wide;
      const rack = (p.game || empty).balls.slice();
      if (input.place) rack[0] = input.place;
      active.props.rack(rack, wide);
    }
    if (input.closeUp && p.game && (turn(p) || p.motion)) {
      const cue = input.place || p.motion?.shot.place || p.game.balls[0];
      const a = p.motion?.shot.angle ?? input.angle;
      const dx = Math.sin(a),
        dz = -Math.cos(a);
      frame(
        cue.x - dx * 0.79,
        frameY + 0.435,
        cue.z - dz * 0.79,
        cue.x + dx * 0.46,
        frameY + 0.058,
        cue.z + dz * 0.46,
        wide ? 55 : 66
      );
      return;
    }
    const h = window.innerHeight,
      w = window.innerWidth;
    const pad = wide ? (h <= 550 ? 119 : 178) : w < 530 ? 246 : 195;
    const height = Math.max((wide ? 2.02 : 3.46) / Math.max(0.48, 1 - pad / h), (wide ? 3.42 : 2.05) / camera.aspect);
    const top = 2.86,
      tilt = 0.117;
    const fov = (2 * Math.atan(height / (2 * (top - frameY))) * 180) / Math.PI;
    frame(wide ? tilt : 0, top, wide ? 0 : tilt, 0, frameY, 0, fov);
  }
  function animate(d, now) {
    const r = d.replay;
    if (!r) return;
    const time = now - r.start;
    if (time < POOL_WINDUP) {
      const t = time / POOL_WINDUP;
      const pull = t < 0.7 ? 0.05 + t * 0.26 : (0.232 * (1 - t)) / 0.3;
      d.props.cueAt(r.shot.place, r.shot.angle, R + pull);
      return;
    }
    if (!r.struck) {
      d.props.clear();
      r.struck = true;
      if (active === d && time - POOL_WINDUP < 140) sound?.playPoolImpact?.('cue', 0.3 + 0.7 * r.shot.power);
    }
    if (input && active === d && time > POOL_WINDUP + 430) input.closeUp = false;
    const ms = time - POOL_WINDUP;
    while (r.audio < r.sounds.length && r.sounds[r.audio].at <= ms) {
      const e = r.sounds[r.audio++];
      if (active === d && ms - e.at < 120) sound?.playPoolImpact?.(e.kind, e.gain);
    }
    const f = Math.min(r.frames.length - 1, (ms * POOL_FPS) / 1000);
    const n = Math.floor(f);
    d.props.rack(null, true, r.frames[n], r.frames[n + 1], f - n);
    if (f >= r.frames.length - 1) d.replay = null;
  }
  function receive(msg) {
    const d = tables.find((entry) => entry.t.id === msg.table);
    if (!d || !d.props || !near) return;
    if (solo && d === active && !msg.offline) return;
    const old = d.msg;
    msg = { ...msg, until: performance.now() + msg.remaining - (msg.offline ? 0 : latency()) };
    d.msg = msg;
    const { motion, game } = msg;
    d.props.clear();
    d.replay = null;
    const layout = (game || empty).balls;
    // A ball-in-hand shot starts where the player placed it, including
    // the cue pullback witnessed by the opponent and nearby spectators.
    const positions = motion ? [motion.shot.place, ...layout.slice(1)] : layout;
    d.props.rack(positions, d !== active || landscape());
    if (motion) {
      const { frames, sounds } = rollPool(game.balls, motion.shot, true);
      d.replay = {
        shot: motion.shot,
        frames,
        sounds,
        audio: 0,
        struck: false,
        start: performance.now() - motion.elapsed,
      };
    }
    if (active !== d || !hud) return;
    reconnecting = false;
    // The opponent can vacate the table (or a new game can begin) while
    // our result is still on screen. Keep the exit tied to our own verdict.
    if (msg.result && !input.departure) {
      const resigned = msg.result.reason === '主动认输' && msg.resultSeat >= 0 && msg.resultSeat !== msg.result.winner;
      if (resigned || old.after?.[old.seat]) {
        input.departure = msg;
        leaveAt = performance.now() + (resigned ? 1800 : 2600);
      }
    }
    const nextTurn = old.epoch !== msg.epoch || old.game?.shots !== game?.shots || !game;
    if (nextTurn) {
      input.power = game?.shots ? 0.44 : 0.92;
      input.angle = 0;
      input.placing = false;
      input.place = null;
      input.closeUp = false;
    } else if (!motion && input.place && turn(msg)) {
      const balls = game.balls.slice();
      balls[0] = input.place;
      d.props.rack(balls, landscape());
    }
    input.pending = false;
    refreshHud();
  }
  function close(force = false) {
    if (!active) return false;
    if (!force && hud?.askExit()) return true;
    leaveAt = 0;
    const d = active;
    active = null;
    if (!solo && d.msg.seat >= 0) send({ op: 'leave', table: d.t.id, epoch: d.msg.epoch });
    d.props.clear();
    if (solo) {
      solo = null;
      d.msg = idle(d.t);
      d.replay = null;
      d.props.rack(empty.balls, true);
      watched = false;
    }
    hud.dispose();
    hud = null;
    view.release();
    view = null;
    input = null;
    onChange();
    return true;
  }
  function open(id) {
    const d = tables.find((entry) => entry.t.id === id);
    if (!d || active || !engine?.scene || !player?.externalRideApi) return false;
    ensureProps();
    near = true;
    d.props.root.visible = true;
    active = d;
    input = { power: 0.92, angle: 0, place: null, placing: false, closeUp: false, pending: false, wide: landscape() };
    view = holdTableView({
      engine,
      player,
      parent: hallLayer || parent,
      table: d.t,
      enclosed: true,
      onClose: () => close(true),
      update: updateCamera,
    });
    hud = createPoolHud(d.t, { close, pointer, power, command });
    if (!online && !hall) {
      solo = createPoolRoom(d.t, (msg, seats) => receive({ ...msg, offline: true, seat: seats.indexOf(visitor) }));
    }
    refreshHud();
    if (online) request({ op: 'watch' });
    if (!hall) request({ op: 'sit' });
    onChange();
    return true;
  }
  function target(p) {
    let candidate = null,
      dist = 1.17;
    for (const d of tables) {
      const r = poolRailDistance(d.t, p);
      if (hall && r < dist) {
        const dx = d.t.x - p.x,
          dz = d.t.z - p.z;
        // While looking down an aisle, do not join the table at your back.
        const forward = dx * Math.sin(player.lookYaw) + dz * Math.cos(player.lookYaw);
        if (forward < -0.44 * Math.hypot(dx, dz)) continue;
      }
      if (r < dist) {
        candidate = d;
        dist = r;
      }
    }
    if (!candidate) return null;
    const { msg, t } = candidate;
    return {
      kind: 'pool_table',
      tableId: t.id,
      label: t.name + ' · ' + (msg.names.length >= 2 ? '观战' : msg.names.length ? '加入对战' : '打台球'),
    };
  }
  function setHall(next, layer = null) {
    if (next === hall) return;
    close(true);
    if (watched) send({ op: 'unwatch' });
    watched = near = preparing = false;
    retryAt = 0;
    initialized?.dispose();
    initialized = null;
    purchasing = '';
    reconnecting = false;
    hall = next;
    hallLayer = layer;
    tables = list(next?.tables || POOL_TABLES);
  }
  function update() {
    const p = player?.position;
    if (!p || !engine?.scene) return;
    const nearNow =
      !!hall || (Math.abs(p.x - first.x) < 17 && Math.abs(p.z - first.z) < 15 && Math.abs(p.y - first.y) < 5);
    if (!nearNow && !near) {
      if (!initialized && Math.abs(p.z - first.z) < 33 && Math.abs(p.x - first.x) < 29 && Math.abs(p.y - first.y) < 7)
        ensureProps();
      return;
    }
    if (!nearNow) {
      close(true);
      if (watched) send({ op: 'unwatch' });
      watched = near = false;
      for (const d of tables) {
        d.props.root.visible = false;
        d.replay = null;
        d.msg = idle(d.t);
      }
      return;
    }
    const now = performance.now();
    if (!near) {
      near = true;
      ensureProps();
      for (const d of tables) {
        d.props.root.visible = !preparing;
        d.props.rack(empty.balls, true);
      }
    }
    if (!watched && online && now >= retryAt) {
      watched = send({ op: 'watch', table: active?.t.id });
      retryAt = now + 1100;
    }
    if (solo) solo.tick(now);
    if (leaveAt && now >= leaveAt) close(true);
    for (const d of tables) {
      if (hall) d.props.detailed(active ? active === d : (p.x - d.t.x) ** 2 + (p.z - d.t.z) ** 2 < 16);
      if (d.replay) animate(d, now);
    }
    if (input?.pending && now - input.since > 3800) {
      input.pending = false;
      if (!solo) send({ op: 'watch' });
      hud.flash('同步球局中');
    }
  }
  const off = [
    multiplayer?.on?.('pool', receive),
    multiplayer?.on?.('pool_access', onAccess),
    multiplayer?.on?.('pool_error', (msg) => {
      if (!active || (msg.table && active.t.id !== msg.table)) return;
      purchasing = '';
      input.pending = false;
      refreshHud();
      hud.flash(msg.reason);
    }),
    multiplayer?.on?.('status', (status) => {
      if (status.connected === online) return;
      online = status.connected;
      watched = false;
      retryAt = 0;
      if (solo) return;
      if (!online) {
        purchasing = '';
        account = null;
        reconnecting = !!active;
        for (const d of tables) if (d !== active && d.props) receive(idle(d.t));
      }
      refreshHud();
    }),
  ];
  return {
    open,
    close,
    setHall,
    isOpen: () => !!active,
    getState: () => input?.departure || active?.msg,
    target,
    update,
    dispose() {
      close(true);
      if (watched) send({ op: 'unwatch' });
      for (const fn of off) fn?.();
      initialized?.dispose();
      initialized = null;
    },
  };
}
