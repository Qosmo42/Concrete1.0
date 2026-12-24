// Logical anchors use the same local coordinates as the furniture builders.
// No extra Object3Ds, raycasts over a scene, or per-frame scans of city seats.
import { REST_BED, REST_SEAT, REST_RECLINE } from '../net/NetSyncFlags.js';

const sources = new WeakMap();
const pending = new Set();
let revision = 0;
export function addSeat(owner, x, y, z, yaw = 0, label = '长椅', options = null) {
  let src = sources.get(owner);
  if (!src) {
    src = { spots: [], entries: [], owner };
    sources.set(owner, src);
  }
  src.spots.push({ x, y, z, yaw, label, ...options });
  pending.add(src);
  revision++;
}
export function addBench(owner, x, y, z, yaw, width, label = '长椅', options = null) {
  const count = options?.count || Math.max(1, Math.floor(width / 0.69));
  const step = Math.min(0.95, width / count);
  for (let i = 0; i < count; i++) {
    const u = (i - (count - 1) * 0.5) * step;
    addSeat(owner, x + Math.cos(yaw) * u, y, z - Math.sin(yaw) * u, yaw, label, options);
  }
}
export function addBenchRow(owner, placements, h, w, label = '长椅', offset = 0) {
  for (const p of placements) {
    const yaw = (p.rotY ?? p.yaw ?? 0) + offset;
    const scale = p.scale ?? p.s ?? 1;
    addBench(owner, p.x, p.y + h * (p.sy ?? scale), p.z, yaw, w * (p.sx ?? scale), label);
  }
}
export function addLocalBench(owner, cx, cy, cz, rot, x, y, z, yaw, width, label, options = null) {
  const u = Math.cos(rot),
    v = Math.sin(rot);
  addBench(owner, cx + x * u + z * v, cy + y, cz - x * v + z * u, rot + yaw, width, label, options);
}
export function addBed(owner, x, y, z, yaw, label = '躺椅', options = null) {
  addSeat(owner, x, y, z, yaw, label, { rest: REST_BED, range: 1.94, ...options });
}
// Some builders collect plain parts before they have a group to mount.
export function mountRestSpots(collector, owner) {
  const src = sources.get(collector);
  if (!src) return;
  for (const a of src.spots) addSeat(owner, a.x, a.y, a.z, a.yaw, a.label, a);
  dropRestSpots(collector);
}
export function dropRestSpots(owner) {
  const src = sources.get(owner);
  if (!src) return;
  pending.delete(src);
  src.remove?.();
  sources.delete(owner);
}

const cell = (v) => Math.floor(v / 7);
const key = (i, j) => 8192 * i + j;
function belongsTo(owner, scene) {
  for (let p = owner; p; p = p.parent) if (p === scene) return true;
  return false;
}
function visible(owner, scene) {
  for (let p = owner; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === scene) return true;
  }
  return false;
}

export function createRestIndex(scene) {
  const cells = new Map(),
    loaded = new Set();
  let seen = -1,
    retry = 0;
  function index(src) {
    const { owner } = src;
    if (!belongsTo(owner, scene)) return;
    src.remove?.();
    pending.delete(src);
    owner.updateWorldMatrix(true, false);
    const e = owner.matrixWorld.elements;
    for (const a of src.spots) {
      const x = e[0] * a.x + e[4] * a.y + e[8] * a.z + e[12];
      const y = e[1] * a.x + e[5] * a.y + e[9] * a.z + e[13];
      const z = e[2] * a.x + e[6] * a.y + e[10] * a.z + e[14];
      const fx = Math.sin(a.yaw),
        fz = Math.cos(a.yaw);
      const yaw = Math.atan2(e[0] * fx + e[8] * fz, e[2] * fx + e[10] * fz);
      if (!Number.isFinite(x + y + z + yaw)) continue;
      const rest = a.rest || REST_SEAT;
      const lying = rest === REST_BED || rest === REST_RECLINE;
      const spot = {
        ...a,
        x,
        y,
        z,
        yaw,
        owner,
        rest,
        lying,
        fx: Math.sin(yaw),
        fz: Math.cos(yaw),
        range: a.range || 1.52,
        action: (lying ? '躺下' : '坐下') + ' · ' + a.label,
      };
      const k = key(cell(x), cell(z));
      let bucket = cells.get(k);
      if (!bucket) cells.set(k, (bucket = new Set()));
      bucket.add(spot);
      src.entries.push(spot);
    }
    loaded.add(src);
    src.remove = () => {
      for (const spot of src.entries) {
        const k = key(cell(spot.x), cell(spot.z)),
          b = cells.get(k);
        if (b) {
          b.delete(spot);
          if (!b.size) cells.delete(k);
        }
      }
      src.entries.length = 0;
      src.remove = null;
      loaded.delete(src);
    };
  }
  function flush() {
    if (!pending.size) return;
    const now = performance.now();
    if (seen === revision && now < retry) return;
    seen = revision;
    retry = now + 500;
    for (const src of pending) index(src);
  }
  function find(pos, yaw, zone, taken) {
    flush();
    const i = cell(pos.x),
      j = cell(pos.z),
      fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    let best = null,
      score = Infinity;
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++) {
        const bucket = cells.get(key(u, v));
        if (!bucket) continue;
        for (const a of bucket) {
          if ((a.zone && a.zone !== zone) || (!a.zone && a.indoor !== undefined && !!a.indoor !== !!zone)) continue;
          const dy = a.y - pos.y;
          if (dy < -0.23 || dy > 1.15) continue;
          const x = a.x - pos.x,
            z = a.z - pos.z,
            d2 = x * x + z * z;
          if (d2 > a.range * a.range) continue;
          const f = x * fx + z * fz;
          // Don't pull a passer-by through the rear wall behind a booth.
          if (a.front && x * a.fx + z * a.fz > 0.34) continue;
          // A low table may block the middle cushion. Look across it to
          // select a free place. Close seats remain usable from either side.
          if (d2 > 1.55 * 1.55 && f < 0.78 * Math.sqrt(d2)) {
            if (!a.lying) continue;
            // At the foot of a long cushion the player is beside it, despite
            // being almost two metres from the hip anchor. Test its edges.
            const side = Math.max(0, Math.abs(x * a.fz - z * a.fx) - (a.halfWidth ?? 0.43));
            const end = Math.max(0, Math.abs(x * a.fx + z * a.fz - (a.padOffset ?? 0)) - (a.halfLength ?? 0.95));
            if (side * side + end * end > 1.12 * 1.12) continue;
          }
          const across = d2 - Math.max(0, f) ** 2;
          const weight = d2 * 0.22 + across * 1.58 - 0.18 * f;
          if (weight >= score || !visible(a.owner, scene) || (a.enabled && !a.enabled()) || taken?.(a)) continue;
          best = a;
          score = weight;
        }
      }
    return best;
  }
  function list() {
    flush();
    const result = [];
    for (const src of loaded) for (const spot of src.entries) result.push(spot);
    return result;
  }
  function dispose() {
    for (const src of loaded) src.remove();
  }
  return { find, list, flush, dispose };
}
