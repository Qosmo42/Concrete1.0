import { createTradeCustomers } from './TradeCustomers.js';
import { readingMotion } from './LiudongNeighbours.js';
import { residentWardrobe } from './ResidentWardrobe.js';
import { seatedMotion } from './BaysideNeighbours.js';
import { EMOTE_BY_ID } from '../player/Emotes.js';
import { STREET_NPC_ARCHETYPES } from './NpcCatalog.js';
import { neighbourhoodRoutes } from './NeighbourhoodRoutes.js';
import { counterMotion, steamPlume, servingGrip } from './CounterService.js';
import { streetMaterial } from '../map/urban/StreetLight.js';

// 生活动作不显示循环表情贴纸。保留玩家主动发出的表情和交谈气泡。
const MOVES = new Map([...EMOTE_BY_ID].map(([id, def]) => [id, { ...def, bubble: null }]));
const LOOKS = new Map(STREET_NPC_ARCHETYPES.map((a) => [a.id, a]));
const DONT_FLUSH = Object.freeze({ allowSyncFlush: false });
const sq = (x) => x * x;
const yawTo = (a, b, f) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, f);

import { onDuty } from '../game/CityRhythm.js';

import { cameraGrip, streetMusicians } from './StreetGestures.js';

function createPart(r, lib, parent) {
  if (!r.steam) return null;
  const [x, z, yaw] = r.steam;
  const steam = steamPlume(lib);
  const u = r.style === 0 ? -0.794 : -0.664,
    v = r.style === 0 ? 0.353 : 0.143;
  steam.position.set(x + u * Math.cos(yaw) + v * Math.sin(yaw), 0, z - u * Math.sin(yaw) + v * Math.cos(yaw));
  parent.add(steam);
  return steam;
}

// 按街区空间索引筛选，从通用 NPC 池借角色。热循环只遍历附近在场的人，远处居民不占骨骼预算。
export function createStreetResidents({
  parent,
  tradeRoot,
  makeSpeech,
  lib,
  mapCtx,
  collision,
  obstacleGrid,
  acquire,
  release,
  sync,
  umbrellaPose,
  isAsphalt,
}) {
  const CELL = 100,
    cells = new Map(),
    live = new Map();
  const origin = neighbourhoodRoutes();
  const performers = streetMusicians();
  for (const [index, r] of origin.entries()) {
    r.seed = index * 73 + 19;
    r.key = 'resident-' + r.id;
    const xs = r.path.map((p) => p[0]),
      zs = r.path.map((p) => p[1]);
    for (let i = Math.floor((Math.min(...xs) - 90) / CELL); i <= Math.floor((Math.max(...xs) + 90) / CELL); i++) {
      for (let j = Math.floor((Math.min(...zs) - 90) / CELL); j <= Math.floor((Math.max(...zs) + 90) / CELL); j++) {
        const key = i * 1000 + j;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(r);
      }
    }
  }
  const nearby = [],
    wanted = new Set();
  let scanIn = 0,
    spawnIn = 0,
    tick = 0,
    wet = false,
    lastSlot = NaN,
    currentCap = 0;
  let bounce;
  let playing = null;
  function floor(x, z, ref, r, omit = null) {
    const h = ref ?? r.y ?? mapCtx.sampleHeight(x, z) + 0.16;
    const hit = collision.sampleWalkableY(x, z, h);
    const y = hit?.y;
    if (!Number.isFinite(y) || hit.inWaterBlocked || Math.abs(y - h) > 0.82) return null;
    if (r.y == null && (collision.isPointInsideAnyBuilding(x, z, 0.26) || isAsphalt(x, z, 0.08))) return null;
    if (collision.isPointBlockedByWallSegs(x, z, 0.25, y)) return null;
    if (obstacleGrid.blockedAt(x, z, 0.255, y + (r.seat ? 0.512 : 0.32), y + 1.66, DONT_FLUSH)) return null;
    if (collision.isDynamicBlocked(x, z, 0.242, y + 0.18, y + 1.61, omit)) return null;
    return y;
  }
  function lightResident(actor) {
    const restored = [];
    if (!bounce) bounce = streetMaterial(lib, { vertex: true, fill: 0.46, day: 0.135 });
    actor.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.obstacle = false; // collision-allow-passthrough: 人物站位采用单独的动态圆
      if (o.material?.isMeshToonMaterial && o.material.vertexColors) {
        restored.push([o, o.material]);
        o.material = bounce;
      }
    });
    return restored;
  }

  const customers = createTradeCustomers({
    origin, tradeRoot, makeSpeech, lightResident, looks: LOOKS, moves: MOVES, acquire, release, floor, sync, collision, umbrellaPose,
  });

  function spawn(r, player) {
    const idx = r.initial ?? 0,
      pt = r.path[idx];
    const [, , , action, yaw] = pt;
    let [x, z] = pt;
    if (sq(player.x - x) + sq(player.z - z) < 0.95) return;
    let y = floor(x, z, null, r);
    if (y == null && action === 'serve') {
      // 檐柱与扶梯侧板会落入同一个障碍单元。只允许沿工作台背面挪步，不能进入柜台或通道。
      for (const u of [-0.18, 0.18, -0.36, 0.36, -0.48, 0.48]) {
        x = pt[0] + Math.cos(yaw) * u;
        z = pt[1] - Math.sin(yaw) * u;
        if (sq(player.x - x) + sq(player.z - z) < 0.95) continue;
        y = floor(x, z, null, r);
        if (y != null) break;
      }
    }
    if (y == null) return;
    const archetype = LOOKS.get(r.role);
    const { look, choice } = residentWardrobe(r, archetype.looks);
    const poolKey = `${action === 'serve' ? 'serve:' : ''}${r.role}:${choice}${r.hand ? ':' + r.hand : ''}`;
    const entry = acquire(poolKey, look, r.seed);
    const actor = entry.avatar;
    actor.setLod(0);
    actor.position.set(x, y, z);
    const restored = lightResident(actor);
    const emote = { id: null, t: 0, w: 0, def: null, loop: true };
    const service = action === 'serve' ? counterMotion(r.style === 1) : null;
    const s = {
      entry,
      restored,
      r,
      avatar: actor,
      archetype,
      archetypeId: r.role,
      id: r.key,
      name: r.name,
      roleLabel: archetype.roleLabel,
      x,
      y,
      z,
      heading: yaw ?? 0,
      step: idx,
      dir: idx === r.path.length - 1 ? -1 : 1,
      wait: pt[2] ?? 0,
      activity: action || 'walk',
      speed: 0,
      blocked: 0,
      lod: -1,
      animateIn: 0,
      delta: 0,
      omit: { ignoreDynamicId: 'npc-' + r.key },
      react: 0,
      emote,
      motion: { speed: 0, grounded: true, face: 'happy', emote: null },
      seated: action === 'read' ? readingMotion(r.phase) : r.seat ? seatedMotion(r.phase) : null,
      camera: r.hand === 'hand_film_camera' ? cameraGrip(actor) : null,
      service,
      music: performers.equip(actor, r.id, bounce),
      grip: service && r.style !== 1 ? servingGrip(actor) : null,
      steam: createPart(r, lib, parent),
    };
    if (s.steam)
      s.steam.position.y = y + (r.style === 0 ? 1.352 : r.style === 2 ? 1.25 : r.style === 4 ? 1.369 : 1.457);
    live.set(r.key, s);
    return s;
  }
  function remove(s) {
    live.delete(s.id);
    if (s === playing) playing = null;
    collision.removeDynamicCircle(s.omit.ignoreDynamicId);
    for (const [part, mat] of s.restored) part.material = mat;
    if (s.steam) {
      s.steam.removeFromParent();
      s.steam.geometry.dispose();
      s.steam.material.dispose();
    }
    s.music?.dispose();
    s.camera?.dispose();
    release(s.entry);
  }
  function hide() {
    customers.hide();
    for (const s of live.values()) remove(s);
    wanted.clear();
    nearby.length = 0;
    scanIn = 0;
    spawnIn = 0;
  }
  function select(player, hour, cap) {
    nearby.length = 0;
    wanted.clear();
    const candidates = cells.get(Math.floor(player.x / CELL) * 1000 + Math.floor(player.z / CELL));
    if (candidates)
      for (const r of candidates) {
        if (customers.reserved(r.key) || !onDuty(r, hour) || (r.dry && wet)) continue;
        const existing = live.get(r.key);
        const [x, z] = r.path[r.initial ?? 0];
        const dx = (existing?.x ?? x) - player.x,
          dz = (existing?.z ?? z) - player.z;
        const near = sq(dx) + sq(dz);
        if (near > sq(existing ? 83 : 68)) continue;
        const ground = r.y ?? mapCtx.sampleHeight(x, z);
        if (Math.abs(ground - player.y) > 26) continue;
        r.cost = Math.sqrt(near) - (r.priority || 1) * 3 - (existing ? 11 : 0);
        nearby.push(r);
      }
    nearby.sort((a, b) => a.cost - b.cost || a.seed - b.seed);
    nearby.length = Math.min(cap, nearby.length);
    for (const r of nearby) wanted.add(r.key);
    for (const s of live.values()) if (!wanted.has(s.id)) remove(s);
  }
  function walk(s, dt, player) {
    const { r } = s,
      path = r.path;
    s.speed = 0;
    if (s.react > 0 && !r.seat) {
      s.react = Math.max(0, s.react - dt);
      const aim = Math.atan2(player.x - s.x, player.z - s.z);
      s.heading = yawTo(s.heading, aim, dt * 6);
      s.activity = 'wave';
      return;
    }
    const shelter = wet && r.roof && path.length > 1;
    if (shelter) {
      // 不能从一段路线中途抄近路，先退回脚下这段的低序号端点。
      if (s.dir > 0 && s.wait === 0) s.step = Math.max(0, s.step - 1);
      s.dir = -1;
      s.wait = 0;
    }
    const [x, z, hold, action, yaw] = path[s.step],
      dx = x - s.x,
      dz = z - s.z;
    const dist = Math.hypot(dx, dz);
    if (path.length === 1 || s.wait > 0 || dist < 0.082) {
      if ((shelter && s.step === 0) || path.length === 1 || s.wait > 0) {
        s.wait = Math.max(0, s.wait - dt);
        s.activity = action || 'idle';
        if (Number.isFinite(yaw)) s.heading = yawTo(s.heading, yaw, dt * 4.25);
        if (path.length === 1 || shelter || s.wait > 0) return;
      } else if (hold && !shelter) {
        s.wait = hold;
        return;
      }
      if (s.step === path.length - 1) s.dir = -1;
      else if (s.step === 0) s.dir = 1;
      s.step += s.dir;
      return;
    }
    const speed = shelter ? Math.max(2.55, r.speed) : r.speed;
    const distance = Math.min(dt * speed, dist);
    const ux = dx / dist,
      uz = dz / dist;
    let chosen = false;
    // 只在前方被占用时试两次侧让。短时等候交会，长时受阻沿原路折返。
    for (let i = 0; i < 3; i++) {
      const turn = i === 0 ? 0 : (i === 1 ? 1 : -1) * (r.seed % 2 ? 1 : -1);
      const step = turn ? 0.54 : 1;
      const ax = step * ux - 0.84 * turn * uz,
        az = step * uz + 0.84 * turn * ux;
      const tx = s.x + ax * distance,
        tz = s.z + az * distance;
      if (sq(tx - player.x) + sq(tz - player.z) < 0.79 && Math.abs(player.y - s.y) < 1.72) continue;
      const y = floor(tx, tz, s.y, r, s.omit);
      if (y == null) continue;
      s.speed = speed;
      s.heading = yawTo(s.heading, Math.atan2(ax, az), dt * 8);
      s.x = tx;
      s.y += Math.min(1, dt * 17) * (y - s.y);
      s.z = tz;
      s.activity = shelter ? 'sheltering' : speed > 1.94 ? 'jog' : 'walk';
      chosen = true;
      break;
    }
    if (chosen) {
      s.blocked = 0;
      return;
    }
    s.activity = 'idle';
    s.blocked += dt;
    if (s.blocked > 2.4 && !shelter) {
      s.step = Math.max(0, Math.min(path.length - 1, s.step - s.dir));
      s.dir *= -1;
      s.blocked = 0;
    }
  }
  function pose(s, dt, dist) {
    const { avatar, motion, activity, emote, r } = s;
    const close = dist < sq(s.lod === 0 ? 35 : 30),
      lod = close ? 0 : 1;
    if (lod !== s.lod) {
      avatar.setLod(lod);
      s.lod = lod;
    }
    const underCover = r.roof && (r.path.length === 1 || sq(s.x - r.path[0][0]) + sq(s.z - r.path[0][1]) < 0.15);
    const umbrella = wet && !underCover;
    if (s.entry.umbrella) s.entry.umbrella.visible = umbrella;
    if (s.steam) {
      s.steam.visible = close;
      s.steam.material.uniforms.uTime.value = tick + r.seed;
    }
    avatar.position.set(s.x, s.y, s.z);
    avatar.rotation.y = s.heading;
    s.delta += dt;
    s.animateIn -= dt;
    if (s.animateIn > 0) return;
    s.animateIn = close ? 0 : 0.092;
    if (emote.id !== activity) {
      emote.id = activity;
      emote.t = 0;
      emote.def = s.seated || s.music?.def || (activity === 'photo' ? s.camera?.def : MOVES.get(activity));
    }
    emote.t += s.delta;
    emote.w = Math.min(1, emote.t * 4);
    if (s.music || activity === 'photo') emote.w = 1;
    if (s.seated) {
      emote.t = tick;
      emote.w = 1;
    }
    if (activity === 'cloud_hands') {
      emote.t = tick + (r.phase || 0);
      emote.w = 1;
    }
    motion.speed = s.speed;
    motion.emote = !umbrella && emote.def ? emote : null;
    if (activity === 'serve') {
      s.service.emote.t = tick + r.seed;
      avatar.userData.animate(s.delta, s.service);
      if (close) s.grip?.(tick + r.seed);
    } else {
      avatar.userData.animate(s.delta, motion);
      s.music?.play(emote.t, close);
      s.camera?.aim(activity === 'photo' && close && !umbrella);
      if (umbrella) umbrellaPose(avatar, true);
    }
    s.delta = 0;
  }
  function update(dt, player, hour, rain, cap) {
    tick += dt;
    scanIn -= dt;
    spawnIn -= dt;
    const raining = rain > 0.15,
      slot = Math.floor(hour * 2);
    const reserved = customers.update(dt, player, cap, raining);
    cap = Math.max(0, cap - reserved);
    if (scanIn <= 0 || lastSlot !== slot || wet !== raining || cap !== currentCap) {
      wet = raining;
      lastSlot = slot;
      currentCap = cap;
      select(player, hour, cap);
      scanIn = 0.43;
    }
    // 限制单帧新骨架数，出生点、进屋、传送后均分批补齐。
    if (spawnIn <= 0 && live.size < nearby.length) {
      spawnIn = 0.109;
      for (const r of nearby) if (!live.has(r.key) && spawn(r, player)) break;
    }
    playing = null;
    for (const s of live.values()) {
      const d = sq(s.x - player.x) + sq(s.z - player.z);
      if (d > sq(91)) {
        remove(s);
        continue;
      }
      walk(s, dt, player);
      pose(s, dt, d);
      if (d < 19 * 19 && s.activity === 'emote_guitar_riff') playing = s;
      if (d < sq(42)) sync(s.omit.ignoreDynamicId, s.x, s.y, s.z);
    }
    return live.size + reserved;
  }
  function info(s, dist) {
    return {
      id: s.id,
      name: s.name,
      roleLabel: s.roleLabel,
      pos: { x: s.x, y: s.y, z: s.z },
      archetypeId: s.r.role,
      interactHint: s.r.hint || '打招呼',
      dist,
      isResident: true,
    };
  }
  function near(player, limit, yaw) {
    let best = null,
      rank = Infinity;
    const hasYaw = Number.isFinite(yaw);
    for (const s of live.values()) {
      if (Math.abs(player.y - s.y) > 2) continue;
      const dx = s.x - player.x,
        dz = s.z - player.z,
        d = Math.hypot(dx, dz);
      if (d >= limit || d > (s.service ? 3.66 : 2.81)) continue;
      const facing = hasYaw ? (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(0.1, d) : 1;
      const priority = s.r.hint && facing > 0.4;
      const cost = d + (1 - facing) * 0.6 - (priority ? 2.52 : 0);
      if (cost >= rank) continue;
      best = info(s, d);
      best.focused = !!priority;
      rank = cost;
    }
    return best;
  }
  function greet(id, p) {
    const s = live.get(id);
    if (!s || !p || Math.hypot(s.x - p.x, s.z - p.z) > 3.67 || Math.abs(p.y - s.y) > 2) return null;
    if (!s.music && s.activity !== 'cloud_hands') s.react = 2.35;
    return {
      ok: true,
      kind: 'neighbour',
      npc: info(s, Math.hypot(s.x - p.x, s.z - p.z)),
      replyLine: customers.greet(id) || s.r.reply,
      playerEmoteId: s.r.action || 'wave',
    };
  }
  function snapshot() {
    return Array.from(live.values(), (s) => ({
      id: s.id,
      name: s.name,
      x: s.x,
      y: s.y,
      z: s.z,
      activity: s.activity,
      step: s.step,
      umbrella: !!s.entry.umbrella?.visible,
      steam: !!s.steam?.visible,
      lod: s.lod,
    }));
  }
  return {
    update,
    hide,
    near,
    greet,
    snapshot, customers,
    getBusker: () => playing,
    find: (id) => live.get(id),
    dispose() {
      hide();
      customers.dispose();
      performers.dispose();
      bounce?.dispose();
      cells.clear();
    },
  };
}
