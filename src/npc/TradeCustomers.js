import { BY_STOP, PEOPLE, distance } from '../game/trades/TradeCatalog.js';
import { residentWardrobe } from './ResidentWardrobe.js';

// 与街坊共用造型、骨骼池、近景碰撞、远景裁剪和座椅挂点。乘车后由车体 OBB 接管。
export function createTradeCustomers({ origin, tradeRoot, makeSpeech, lightResident, looks, moves, acquire, release, floor, sync, collision, umbrellaPose }) {
  const source = PEOPLE.map(p => origin.find(r => r.id === p.key));
  const visible = new Map();
  const busy = new Set();
  const retryAfter = new WeakMap();
  let provider = null;
  let elapsed = 0;
  let speech = null, talker = null;

  // 沿用街坊手绘气泡。只给眼前正在交接的人说话，乘车后和离场时立刻收掉。
  function speak(s, player, rain) {
    if (!s) {
      if (talker) speech?.hideAll();
      talker = null;
      return;
    }
    if (!speech) speech = makeSpeech();
    if (talker !== s || elapsed >= s.lineAt) {
      const line = provider.line(s.id, s.spec);
      if (talker !== s || s.line !== line) {
        talker = s;
        s.line = line;
        speech.show(s.id, line, s.p.x, s.p.y, s.p.z, 8, { priority: true });
        s.since = elapsed;
      }
      s.lineAt = elapsed + 0.6;
    }
    const b = speech.pool[0];
    const d = distance(s.p, player);
    const pop = Math.min(1, (elapsed - s.since) * 6);
    const size = Math.min(3.25, (s.spec.stall ? 1.04 : 1.5) + d * 0.085) * (0.8 + 0.2 * pop);
    b.mat.opacity = pop * Math.min(1, (26 - d) / 7);
    const road = BY_STOP[s.spec.place];
    // 路沿往车道内侧探出一点，避开风情港紧贴站位的廊柱，保留建筑物正常遮挡。
    const x = s.p.x + (road ? (road.x - road.curb.x) * .08 : 0);
    const z = s.p.z + (road ? (road.z - road.curb.z) * .08 : 0);
    b.sprite.position.set(x, s.p.y + b.worldYOffset + (rain ? 0.49 : 0.13), z);
    b.sprite.scale.set(b.baseW * size, b.baseH * size, 1);
  }

  function remove(id, s) {
    collision.removeDynamicCircle(s.circle);
    s.entry.avatar.rotation.set(0, 0, 0, 'XYZ');
    for (const [part, mat] of s.restored) part.material = mat;
    release(s.entry);
    visible.delete(id);
  }

  function hide() {
    for (const [id, s] of visible) remove(id, s);
    busy.clear();
    speak(null);
  }

  function berth(spec, player, host) {
    const stall = spec.stall;
    const road = BY_STOP[spec.place];
    const a = stall || road?.curb;
    if (!a || distance(a, player) > 65 || Math.abs(a.y - player.y) > 16) return null;
    const angle = stall ? stall.face : Math.atan2(a.x - road.x, a.z - road.z);
    const offset = (spec.kitchen || spec.pickup ? 7.8 : 4.2) * (spec.forward || 1);
    for (let k = 0; k < 16; k++) {
      const yaw = stall ? angle + [-1, 1, -2, 2, 3, -3, 4, 0][k % 8] * Math.PI / 4 : angle + (k >= 8 ? Math.PI : 0);
      const d = stall ? (k < 8 ? 2.45 : 3.9) : 5.95 + ((k % 2) * 0.78);
      const u = stall ? 0 : (k < 8 ? -1 : 1) * (host ? [6, -6, 8, -8] : [offset, offset * 0.7, 0, -2])[Math.floor(k % 8 / 2)];
      const x = (stall || road).x + Math.sin(yaw) * d + Math.cos(yaw) * u;
      const z = (stall || road).z + Math.cos(yaw) * d - Math.sin(yaw) * u;
      if (Math.hypot(player.x - x, player.z - z) < 1.1) continue;
      const y = floor(x, z, a.y, a);
      if (y != null && !collision.isPointInsideAnyBuilding(x, z, 0.27)) return { x, y, z };
    }
    return null;
  }

  function spawn(id, spec, r, p) {
    const { look, choice } = residentWardrobe(r, looks.get(r.role).looks);
    const entry = acquire(r.role + ':' + choice, look, r.seed);
    const emote = { id: 'wave', def: moves.get('wave'), t: 0, w: 1, loop: true };
    const s = { id, entry, spec, p, circle: 'npc-order-' + id, r, emote, anim: { speed: 0, grounded: true, face: 'happy' } };
    tradeRoot?.add(entry.avatar);
    entry.avatar.setLod(0);
    s.restored = lightResident(entry.avatar);
    visible.set(id, s);
    return s;
  }

  function update(dt, player, cap, rain) {
    if (!provider) return 0;
    const cast = provider.cast();
    if (!cast.size && !visible.size) return 0;
    const limit = Math.min(3, Math.max(0, cap));
    busy.clear();
    for (const [id, s] of visible) if (s.spec !== cast.get(id) || !limit) remove(id, s);
    elapsed += dt;
    let created = false, speaker = null;
    for (const [id, spec] of cast) {
      const r = source[spec.index];
      let s = visible.get(id);
      if (!r || busy.size >= limit || busy.has(r.key)) {
        if (s) remove(id, s);
        continue;
      }
      if (!s && (created || retryAfter.get(spec) > elapsed)) continue;
      const p = spec.aboard ? provider.seat(id, spec.aboard) : s?.p || berth(spec, player, id === 'event');
      if (!p || distance(p, player) > 75) {
        if (s) remove(id, s);
        if (!spec.aboard) retryAfter.set(spec, elapsed + 0.35);
        continue;
      }
      if (!s) {
        s = spawn(id, spec, r, p);
        created = true;
      }
      busy.add(r.key);
      s.p = p;
      const a = s.entry.avatar;
      a.position.set(p.x, p.y, p.z);
      if (s.entry.umbrella) s.entry.umbrella.visible = !spec.aboard && rain;
      if (spec.aboard) {
        a.rotation.set(p.seatPitch || 0, p.yaw, 0, 'YXZ');
        s.anim.carPassenger = true;
        s.anim.speed = p.speed;
      } else {
        const face = spec.stall || player;
        a.rotation.y = Math.atan2(face.x - p.x, face.z - p.z);
        s.emote.t = elapsed % 4.5;
        s.anim.emote = !rain && s.emote.t < 2.3 ? s.emote : null;
        sync(s.circle, p.x, p.y, p.z);
        if (!speaker && (id === 'self' || id === 'event') && distance(p, player) < 26 && Math.abs(p.y - player.y) < 3.6) speaker = s;
      }
      a.userData.animate(dt, s.anim);
      if (s.entry.umbrella?.visible) umbrellaPose(a, true);
    }
    speak(speaker, player, rain);
    return busy.size;
  }

  return {
    bind(p) { hide(); provider = p; },
    reserved: id => busy.has(id),
    greet: id => provider?.greet(id),
    update, hide,
    dispose() { hide(); speech?.dispose(); speech = null; provider = null; },
    host: () => visible.get('event')?.p,
    snapshot: () => Array.from(visible, ([id, s]) => ({
      id, name: s.r.name, aboard: !!s.spec.aboard, x: s.p.x, y: s.p.y, z: s.p.z,
    })),
  };
}
