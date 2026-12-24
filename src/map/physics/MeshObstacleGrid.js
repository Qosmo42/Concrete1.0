import * as THREE from 'three';

/**
 * 网格障碍碰撞（MeshObstacleGrid）—— 直接用「看得见的模型」生成精确 3D 障碍碰撞
 *
 * - 只对竖直/陡峭阻挡面（ny < 0.45）生成障碍，平缓路面/踏面/广场彻底不写入；
 * - 静态图层按 112m×112m 空间块建索引，按玩家位置懒加载（≤280m）+ 远处淘汰（>420m），
 *   提供 warmAround(x, z, radius) 同步预热，常驻内存控制在 <30MB 且开场/传送即刻就绪；
 * - 街景动态分块（长椅、凉亭、树干、路灯杆…）随分块加载/卸载增删。
 */

const CELL = 0.35;
const INV = 1 / CELL;
const TILE_CELLS = 32; // SpanGrid 每块 32×32 格（11.2m × 11.2m）
const CHUNK_TILES = 10; // 每静态空间块 10×10 块 = 320×320 格 = 112.0m × 112.0m
const CHUNK_CELLS = TILE_CELLS * CHUNK_TILES;
const CHUNK_SIZE = CHUNK_CELLS * CELL;

const LOAD_DIST = 280;
const EVICT_DIST = 420;
// 自由镜头可飞离玩家，原地的居民仍会在 95m 内试步、查路。仅保留这圈已加载块及少量余量。
const NEIGHBOUR_RADIUS = 104;
const MAX_ACTIVE_CHUNKS = 56;
const EVICT_TARGET_CHUNKS = 44;

const MAX_DIST_FACTOR = 0.52; // 竖直面栅格覆盖半径（CELL * 0.52 ≈ 0.182m）
const QUERY_PAD_FACTOR = 0.15; // 查询补偿（CELL * 0.15 ≈ 0.0525m）
const MIN_WALL_HEIGHT = 0.38; // 过滤低矮路缘石/单级台阶踢面
const MIN_THIN_HEIGHT = 0.015; // 栏杆横杆/扶手/栅栏允许细横杆进入障碍网格
const DYN_INDEX_CELL = 64; // 动态源 2D 空间索引单元（64m×64m）
const DYN_SUBBUCKET_SIZE = 40; // 动态大跨度 InstancedMesh 空间子桶尺寸（~40m×40m，局部按需 flush 零大掉帧）

// 斜墙沿边步进光栅化去重印章表（128×128 直接映射，44.8m 内零冲突、永不漏格，消除 20–36× 重复 distPointTri2）
const _triStampId = new Uint32Array(16384);
const _triStampKey = new Int32Array(16384);
let _triStampCounter = 1;

// 静态网格分块零 GC 计数排序暂存缓冲（单次扫描直接写入最终 Uint16/Uint32Array，彻底消除数百万次 JS Array.push 与扩容复制）
const _regSlotCounts = new Int32Array(4096);
const _regSlotCursors = new Int32Array(4096);
const _regSlotOut = new Array(4096);
let _regTriSlot = new Int16Array(0);
const _regMultiTris = [];

function ensureRegTriSlot(triCount) {
  if (_regTriSlot.length < triCount) {
    let next = _regTriSlot.length > 0 ? _regTriSlot.length : 16384;
    while (next < triCount) next *= 2;
    _regTriSlot = new Int16Array(next);
  }
  return _regTriSlot;
}

// 提升到模块作用域的纯几何数学辅助函数（零三角形/逐格闭包分配）
function segDistSq2D(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const L2 = dx * dx + dz * dz;
  if (L2 <= 1e-12) {
    const ex = x0 - px;
    const ez = z0 - pz;
    return ex * ex + ez * ez;
  }
  let t = ((px - x0) * dx + (pz - z0) * dz) / L2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = x0 + dx * t - px;
  const ez = z0 + dz * t - pz;
  return ex * ex + ez * ez;
}

function distPointTri2Sq(px, pz, ax, az, bx, bz, cx, cz) {
  const s1 = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
  const s2 = (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
  const s3 = (ax - cx) * (pz - cz) - (az - cz) * (px - cx);
  if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return 0;
  let best = segDistSq2D(px, pz, ax, az, bx, bz);
  const d2 = segDistSq2D(px, pz, bx, bz, cx, cz);
  if (d2 < best) best = d2;
  const d3 = segDistSq2D(px, pz, cx, cz, ax, az);
  return d3 < best ? d3 : best;
}

function clipEdgeY(s1, y1, s2, y2, lo, hi, out) {
  if (s1 > s2) {
    const ts = s1; s1 = s2; s2 = ts;
    const ty = y1; y1 = y2; y2 = ty;
  }
  if (s2 < lo || s1 > hi) return;
  const ds = s2 - s1;
  if (ds < 1e-6) {
    if (y1 < out[0]) out[0] = y1;
    if (y1 > out[1]) out[1] = y1;
    if (y2 < out[0]) out[0] = y2;
    if (y2 > out[1]) out[1] = y2;
    return;
  }
  const cs0 = s1 > lo ? s1 : lo;
  const cs1 = s2 < hi ? s2 : hi;
  const ly0 = y1 + ((y2 - y1) * (cs0 - s1)) / ds;
  const ly1 = y1 + ((y2 - y1) * (cs1 - s1)) / ds;
  if (ly0 < out[0]) out[0] = ly0;
  if (ly0 > out[1]) out[1] = ly0;
  if (ly1 < out[0]) out[0] = ly1;
  if (ly1 > out[1]) out[1] = ly1;
}

const _clipOut = [0, 0];
const _rt = {
  target: null,
  minY: 0,
  maxY: 0,
  isSlanted: false,
  clipVert: false,
  ax: 0,
  ay: 0,
  az: 0,
  by: 0,
  cy: 0,
  nx: 0,
  nyy: 0,
  nz: 0,
  halfSpanY: 0,
  ux: 0,
  uz: 0,
  sHalf: 0,
  sa: 0,
  sb: 0,
  sc: 0,
  isRoadCurb: false,
  terrainY: null,
};

function addCellSpan(ix, iz, px, pz) {
  let yLo = _rt.minY;
  let yHi = _rt.maxY;
  if (_rt.isSlanted) {
    const yc = _rt.ay - (_rt.nx * (px - _rt.ax) + _rt.nz * (pz - _rt.az)) / _rt.nyy;
    yLo = Math.max(_rt.minY, yc - _rt.halfSpanY);
    yHi = Math.min(_rt.maxY, yc + _rt.halfSpanY);
    if (yHi <= yLo) return;
  } else if (_rt.clipVert) {
    const s0 = px * _rt.ux + pz * _rt.uz;
    const lo = s0 - _rt.sHalf;
    const hi = s0 + _rt.sHalf;
    _clipOut[0] = Infinity;
    _clipOut[1] = -Infinity;
    clipEdgeY(_rt.sa, _rt.ay, _rt.sb, _rt.by, lo, hi, _clipOut);
    clipEdgeY(_rt.sb, _rt.by, _rt.sc, _rt.cy, lo, hi, _clipOut);
    clipEdgeY(_rt.sc, _rt.cy, _rt.sa, _rt.ay, lo, hi, _clipOut);
    if (_clipOut[1] <= _clipOut[0]) return;
    yLo = _clipOut[0];
    yHi = _clipOut[1];
  }
  // 道路路基侧裙（RoadCurbs3D）：仅保留高于当地地形 > 0.40m 的垫高路基挡墙，普通 18~34cm 路缘石（含缓坡路段）完全放行
  if (_rt.isRoadCurb && yHi <= _rt.terrainY(px, pz) + 0.40) return;
  _rt.target.add(ix, iz, yLo, yHi);
}

// 明确属于立体结构/实体障碍的关键词（优先于通用地面/广场词）
const OBSTACLE_KEEP_RE =
  /railing|guardrail|handrail|balustrade|fence|barrier|parapet|bench|bollard|column|pillar|pier|pylon|post|pole|trunk|wall|bastion|tower|pavilion|kiosk|arch|gatehouse|pagoda|sculpture|stele|stage|mast|truss|mall|podium|cinema|building|compound|hall|shop|counter|cabinet|cooler|table|vending|rack|booth|plinth|rib|vleg|spandrel|floodwall|embankment|masonry|cheek|frame|mullion|glazing|glasswall|curtainglass|retailglass|entranceglass|shop.*glass|glassdoor|glassbooth|branch/i;

// 绝对非障碍物（植被枝叶/草坪/花瓣/水体/喷泉/灯光/标线/招牌/桥面/拉索吊杆/贴地路面/玻璃地板/天空…）
// 注：不排除 RoadCurbs3D（由 rasterTri 按当地地形高差 > 0.40m 仅保留真正高于地面的高路基挡土侧壁，放行 18~34cm 普通路缘石）
const OBSTACLE_SKIP_ALWAYS_RE =
  /grass|lawn|turf|flower|petal|blossom|shrub|hedge|foliage|leaf|leaves|frond|canop(?!y.*frame)|crown|bougainvillea|meadow|soil|greenery|understory|treebauhinia|watersurface|mirrorwater|poolwater|reflectingpool|baililiujiangwater|baililiujiangsurface|inlandpondssurface|riverbed|fountain|spray|mist|waterdrop|waterparticle|waterfallcurtain|pontoon|nozzle|marking|glow|halo|bokeh|bulb|lantern|lampglobe|lamphead|diffuser|umbrella|shadow|signtext|signagelettering|signagefascia|signpanel|plaque|flag(?!pole)|banner|billboard|outline|crease|contour|drain|grate|deckasphalt|decksidewalk|deckexpansionjoint|deckfasciatrim|viaductdeck|creekbridgedeck|bridgeheadapproaches(?!.*parapet)|cable(?!.*rail)|suspender|hanger|glass[a-z0-9_]*deck|glass[a-z0-9_]*floor|glass[a-z0-9_]*platform|helipad|crosswalk|tactile|majorroad|minorroad|raisedsidewalk|pedestrianfootway|urbancourt|urbantrack|urbanparkpath|urbanparktile|urbanplaza|flat.*park|sandbar|beach|inlay|medallion|compass|terrazzofloor|deckfloor|boardwalkdeck|semicircledeck|balconydeck|roofgarden|awning|sakurapetal|skydome|cloud|balloon|top$/i;

// 纯非障碍祖先图层（仅限明确不含真实立面障碍的容器）
const OBSTACLE_SKIP_ANCESTOR_RE =
  /^(?:GhibliSkyAndAtmosphere|LiuzhouNightLightsLayer|SkyDome|FengqingMusicalFountain|StreetSakuraPetals|CurbPetalDrifts)$/i;

// 细横杆/栏杆/防撞护栏墙/长椅/护桩：不能按 maxY - minY <= 0.38 裁掉横杆或渐变收口段
const THIN_BARRIER_RE =
  /rail|guardrail|handrail|balustrade|fence|barrier|parapet|bench|bollard|slat/i;

/**
 * 判定一个 Three.js 对象是否应参与 3D 模型障碍碰撞。
 * 供 StaticMerge 合并前打标与 MeshObstacleGrid 统一复用。
 * 说明：由于 rasterTri 已彻底跳过平缓顶面（ny >= 0.45）与低矮踢面（≤0.38m），
 * 地标石材广场/高台/台阶（含梯帮挡土墙与台壁）保持为 true，由几何法线与高度精确区分可行走面与侧挡墙。
 * @param {THREE.Object3D} obj
 * @returns {boolean}
 */
export function classifyObstacleObject(obj) {
  if (!obj || !obj.isMesh || !obj.geometry) return false;
  if (obj.userData) {
    if (typeof obj.userData.obstacle === 'boolean') return obj.userData.obstacle;
    if (obj.userData.farLod || obj.userData.isOutline) return false;
  }

  for (let p = obj.parent; p; p = p.parent) {
    if (p.userData && typeof p.userData.obstacle === 'boolean') return p.userData.obstacle;
    if (p.name && OBSTACLE_SKIP_ANCESTOR_RE.test(p.name)) return false;
  }

  const name = obj.name || '';
  if (OBSTACLE_SKIP_ALWAYS_RE.test(name)) {
    // 少数复合命名（如同时含 Rail/Balustrade/Parapet/Post/Pole/Trunk/RetailGlass）仍保留
    const forceKeep =
      /(?:railing|guardrail|handrail|balustrade|parapet|fence|barrier|post|pole|trunk|retailglass)/i.test(name) &&
      !/(?:lampglobe|lamphead|diffuser|canopy|foliage|leaf|leaves|petal|flower|grass|lawn|turf|shrub|water|marking|outline)/i.test(name);
    if (!forceKeep) return false;
  }

  // 跳过极透明的非玻璃装饰贴片（如光晕/雾片）
  const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
  if (mat && mat.transparent && typeof mat.opacity === 'number' && mat.opacity < 0.15 && !OBSTACLE_KEEP_RE.test(name)) {
    return false;
  }

  // InstancedMesh 跳过超量细碎叶卡，但保留树干/栏杆/灯杆/桥墩等结构实例
  if (obj.isInstancedMesh) {
    const posAttr = obj.geometry.attributes && obj.geometry.attributes.position;
    if (!posAttr) return false;
    const tc = obj.geometry.index ? obj.geometry.index.count / 3 : posAttr.count / 3;
    if (tc * obj.count > 250000 && !OBSTACLE_KEEP_RE.test(name)) return false;
  }

  return true;
}

/**
 * 紧凑的竖直区间网格：32×32 格一块，每格一条链表，节点存在共享 Int32Array（厘米精度）。
 */
class SpanGrid {
  constructor(cap = 1024) {
    this.tiles = new Map();
    this.pool = new Int32Array(3 * cap);
    this.n = 1; // 0 = 空指针
    this.cells = 0;
    this.minX = Infinity;
    this.minZ = Infinity;
    this.maxX = -Infinity;
    this.maxZ = -Infinity;
    this._idxCx0 = 1;
    this._idxCx1 = 0;
    this._idxCz0 = 1;
    this._idxCz1 = 0;
    this._qStamp = 0;
    this._lastTk = -1;
    this._lastTile = null;
  }
  _alloc() {
    if ((this.n + 1) * 3 > this.pool.length) {
      const np = new Int32Array(this.pool.length * 2);
      np.set(this.pool);
      this.pool = np;
    }
    return this.n++;
  }
  add(ix, iz, y0, y1) {
    const tk = ((ix >> 5) + 32768) * 65536 + ((iz >> 5) + 32768);
    let t;
    if (tk === this._lastTk) {
      t = this._lastTile;
    } else {
      t = this.tiles.get(tk);
      if (!t) {
        t = new Int32Array(1024);
        this.tiles.set(tk, t);
      }
      this._lastTk = tk;
      this._lastTile = t;
    }
    const ci = (ix & 31) | ((iz & 31) << 5);
    const a = Math.floor(y0 * 100);
    const b = Math.ceil(y1 * 100);
    const P = this.pool;
    // 收紧合并容差为 2cm，避免楼梯踢面/相邻构件隔空粘连成实心墙
    for (let k = t[ci]; k; k = P[k * 3 + 2]) {
      const k3 = k * 3;
      if (a <= P[k3 + 1] + 2 && b >= P[k3] - 2) {
        if (a < P[k3]) P[k3] = a;
        if (b > P[k3 + 1]) P[k3 + 1] = b;
        return;
      }
    }
    if (!t[ci]) this.cells++;
    const k = this._alloc();
    const k3 = k * 3;
    this.pool[k3] = a;
    this.pool[k3 + 1] = b;
    this.pool[k3 + 2] = t[ci];
    t[ci] = k;
    const x = ix * CELL;
    const z = iz * CELL;
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (z < this.minZ) this.minZ = z;
    if (z > this.maxZ) this.maxZ = z;
  }
  hit(ix, iz, a, b) {
    const tk = ((ix >> 5) + 32768) * 65536 + ((iz >> 5) + 32768);
    let t;
    if (tk === this._lastTk) {
      t = this._lastTile;
    } else {
      t = this.tiles.get(tk);
      if (!t) return false;
      this._lastTk = tk;
      this._lastTile = t;
    }
    const P = this.pool;
    for (let k = t[(ix & 31) | ((iz & 31) << 5)]; k; k = P[k * 3 + 2]) {
      const k3 = k * 3;
      if (P[k3] < b && P[k3 + 1] > a) return true;
    }
    return false;
  }
  get bytes() {
    return this.tiles.size * 4096 + this.pool.byteLength;
  }
}

function chunkKey(cx, cz) {
  return (cx + 32768) * 65536 + (cz + 32768);
}

function distToAABB(x, z, minX, maxX, minZ, maxZ) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

function isRoadCurbEmbankmentMesh(mesh) {
  const n = (mesh.userData && mesh.userData.tileOf) || mesh.name || '';
  return /^RoadCurbs3D/i.test(n);
}

function isThinBarrierMesh(mesh) {
  if (mesh.userData && typeof mesh.userData.isThinBarrier === 'boolean') return mesh.userData.isThinBarrier;
  for (let p = mesh.parent; p; p = p.parent) {
    if (p.userData && typeof p.userData.isThinBarrier === 'boolean') return p.userData.isThinBarrier;
  }
  if (mesh.userData && mesh.userData.isBridgeApproachParapet) return true;
  if (isRoadCurbEmbankmentMesh(mesh)) return false;
  if (THIN_BARRIER_RE.test(mesh.name || '')) return true;
  // StaticMerge 合并后的纯障碍非可行走桶（主要是栏杆/护栏/栅栏/扶手）保留细横杆
  if (mesh.userData && mesh.userData.walkable === false && mesh.userData.obstacle === true) return true;
  return false;
}

export function createMeshObstacleGrid({ mapCtx }) {
  // 静态空间索引：chunkKey -> { cx, cz, minX, maxX, minZ, maxZ, ix0, ix1, iz0, iz1, items }
  const chunkEntries = new Map();
  // 活跃静态块：chunkKey -> { key, entry, grid, state (1=排队中, 2=就绪), job, lastUse, totalTris, doneTris }
  const activeChunks = new Map();
  // 动态街景源：srcId -> SpanGrid + 2D 空间桶索引（避免 blockedAt 线性扫描全部动态源）
  const dynamics = new Map();
  const dynGrid = new Map();
  const _dynScratch = [];
  let dynQueryStamp = 1;
  // 后台分时队列（含静态块任务与动态源任务，采用 queueHead 指针替代 O(N) queue.shift()）
  const queue = [];
  let queueHead = 0;
  let activeQueueCount = 0;
  let pendingDynamicJobs = 0;

  function pushQueueJob(job) {
    job.inQueue = true;
    job.cancelled = false;
    queue.push(job);
    activeQueueCount++;
    if (job.kind === 'dynamic') pendingDynamicJobs++;
  }

  function cancelQueueJob(job) {
    if (!job || !job.inQueue) return;
    job.inQueue = false;
    job.cancelled = true;
    activeQueueCount--;
    if (job.kind === 'dynamic') pendingDynamicJobs--;
  }

  function compactQueueIfNeeded(force = false) {
    if (queueHead >= queue.length) {
      queue.length = 0;
      queueHead = 0;
      return;
    }
    if (!force && (queueHead < 64 || queueHead * 2 < queue.length)) return;
    let write = 0;
    for (let i = queueHead; i < queue.length; i++) {
      const j = queue[i];
      if (!j.cancelled) queue[write++] = j;
    }
    queue.length = write;
    queueHead = 0;
  }

  function syncDynamicGridBounds(target, minX, maxX, minZ, maxZ) {
    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minZ) || !Number.isFinite(maxZ)) return;
    const ncx0 = Math.floor((minX - 1) / DYN_INDEX_CELL);
    const ncx1 = Math.floor((maxX + 1) / DYN_INDEX_CELL);
    const ncz0 = Math.floor((minZ - 1) / DYN_INDEX_CELL);
    const ncz1 = Math.floor((maxZ + 1) / DYN_INDEX_CELL);
    if (target._idxCx0 > target._idxCx1) {
      target._idxCx0 = ncx0;
      target._idxCx1 = ncx1;
      target._idxCz0 = ncz0;
      target._idxCz1 = ncz1;
      for (let cx = ncx0; cx <= ncx1; cx++) {
        for (let cz = ncz0; cz <= ncz1; cz++) {
          const k = chunkKey(cx, cz);
          let list = dynGrid.get(k);
          if (!list) {
            list = [];
            dynGrid.set(k, list);
          }
          list.push(target);
        }
      }
      return;
    }
    const ocx0 = target._idxCx0;
    const ocx1 = target._idxCx1;
    const ocz0 = target._idxCz0;
    const ocz1 = target._idxCz1;
    const ucx0 = ncx0 < ocx0 ? ncx0 : ocx0;
    const ucx1 = ncx1 > ocx1 ? ncx1 : ocx1;
    const ucz0 = ncz0 < ocz0 ? ncz0 : ocz0;
    const ucz1 = ncz1 > ocz1 ? ncz1 : ocz1;
    if (ucx0 === ocx0 && ucx1 === ocx1 && ucz0 === ocz0 && ucz1 === ocz1) return;
    for (let cx = ucx0; cx <= ucx1; cx++) {
      for (let cz = ucz0; cz <= ucz1; cz++) {
        if (cx >= ocx0 && cx <= ocx1 && cz >= ocz0 && cz <= ocz1) continue;
        const k = chunkKey(cx, cz);
        let list = dynGrid.get(k);
        if (!list) {
          list = [];
          dynGrid.set(k, list);
        }
        list.push(target);
      }
    }
    target._idxCx0 = ucx0;
    target._idxCx1 = ucx1;
    target._idxCz0 = ucz0;
    target._idxCz1 = ucz1;
  }

  function removeDynamicFromGrid(target) {
    if (target._idxCx0 > target._idxCx1) return;
    for (let cx = target._idxCx0; cx <= target._idxCx1; cx++) {
      for (let cz = target._idxCz0; cz <= target._idxCz1; cz++) {
        const k = chunkKey(cx, cz);
        const list = dynGrid.get(k);
        if (!list) continue;
        const idx = list.indexOf(target);
        if (idx >= 0) {
          const last = list.length - 1;
          if (idx !== last) list[idx] = list[last];
          list.pop();
          if (list.length === 0) dynGrid.delete(k);
        }
      }
    }
    target._idxCx0 = 1;
    target._idxCx1 = 0;
  }

  let accessTick = 0;
  let focusX = 0;
  let focusZ = 0;
  let hasFocus = false;
  let lastStreamX = Infinity;
  let lastStreamZ = Infinity;
  let lastStreamT = 0;
  let needSort = false;

  const terrainY = (x, z) => {
    const h = mapCtx && mapCtx.sampleHeight ? mapCtx.sampleHeight(x, z) : 0;
    return Number.isFinite(h) ? h : 0;
  };

  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _c = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _e1 = new THREE.Vector3();
  const _e2 = new THREE.Vector3();
  const _box = new THREE.Box3();
  const _mTmp = new THREE.Matrix4();
  const _imTmp = new THREE.Matrix4();

  const MAX_DIST = CELL * MAX_DIST_FACTOR;
  const MAX_DIST_SQ = MAX_DIST * MAX_DIST;

  // 栅格化一个世界坐标三角形（纯标量零 Vector3 开销；仅竖直/陡峭面；彻底跳过平缓面与微坡细长退化三角片）
  function rasterTriCoords(target, ax, ay, az, bx, by, bz, cxv, cy, czv, minH, bounds, isRoadCurb = false) {
    const minY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
    const maxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
    // 先按高度跨度快速剪枝：平缓面（dy≈0）与低矮踢面/路缘石立面直接跳过
    if (maxY - minY <= minH) return;

    const minX = ax < bx ? (ax < cxv ? ax : cxv) : (bx < cxv ? bx : cxv);
    const maxX = ax > bx ? (ax > cxv ? ax : cxv) : (bx > cxv ? bx : cxv);
    const minZ = az < bz ? (az < czv ? az : czv) : (bz < czv ? bz : czv);
    const maxZ = az > bz ? (az > czv ? az : czv) : (bz > czv ? bz : czv);

    if (bounds) {
      if (maxX < bounds.minX - MAX_DIST || minX > bounds.maxX + MAX_DIST || maxZ < bounds.minZ - MAX_DIST || minZ > bounds.maxZ + MAX_DIST) {
        return;
      }
    }

    // 剔除平缓坡面细长退化三角片（如 earcut 切分广场微坡顶面产生的厘米级细条，3 条边坡度全 <= 0.45 但叉积法线侧倾导致 ny < 0.45）
    const eabX = bx - ax, eabZ = bz - az;
    const ebcX = cxv - bx, ebcZ = czv - bz;
    const ecaX = ax - cxv, ecaZ = az - czv;
    const eabY = by > ay ? by - ay : ay - by;
    const ebcY = cy > by ? cy - by : by - cy;
    const ecaY = ay > cy ? ay - cy : cy - ay;
    const eabXZSq = eabX * eabX + eabZ * eabZ;
    const ebcXZSq = ebcX * ebcX + ebcZ * ebcZ;
    const ecaXZSq = ecaX * ecaX + ecaZ * ecaZ;
    if (eabY * eabY <= eabXZSq * 0.2025 && ebcY * ebcY <= ebcXZSq * 0.2025 && ecaY * ecaY <= ecaXZSq * 0.2025) return;

    // 高空塔楼上半截与人无关，跳过以省时间与内存（留足 55m 容差覆盖悬挑观景台与高架桥）
    const g = terrainY((minX + maxX) * 0.5, (minZ + maxZ) * 0.5);
    if (minY > g + 55) return;

    const e1y = by - ay;
    const e2x = cxv - ax, e2y = cy - ay, e2z = czv - az;
    const nx = e1y * e2z - eabZ * e2y;
    const nyy = eabZ * e2x - eabX * e2z;
    const nz = eabX * e2y - e1y * e2x;
    const area2Sq = nx * nx + nyy * nyy + nz * nz;
    if (area2Sq < 1e-12) return;
    const area2 = Math.sqrt(area2Sq);
    const absNy = nyy < 0 ? -nyy : nyy;
    const ny = absNy / area2;
    // 彻底移除平缓面写入：普通网格仅 ny < 0.45；栏杆/护栏等细杆件（6 边形横管侧面 ny=0.500）放宽至 ny < 0.58
    const maxNy = minH < 0.1 ? 0.58 : 0.45;
    if (ny >= maxNy) return;

    let jx0 = Math.floor((minX - MAX_DIST) * INV);
    let jx1 = Math.floor((maxX + MAX_DIST) * INV);
    let jz0 = Math.floor((minZ - MAX_DIST) * INV);
    let jz1 = Math.floor((maxZ + MAX_DIST) * INV);
    if (bounds) {
      if (jx0 < bounds.ix0) jx0 = bounds.ix0;
      if (jx1 > bounds.ix1) jx1 = bounds.ix1;
      if (jz0 < bounds.iz0) jz0 = bounds.iz0;
      if (jz1 > bounds.iz1) jz1 = bounds.iz1;
      if (jx0 > jx1 || jz0 > jz1) return;
    }

    const spanArea = (jx1 - jx0 + 1) * (jz1 - jz0 + 1);

    // 斜墙（0.05 < ny < 0.45）按平面方程计算每格局部高度，避免外挑高空斜墙在地面投出空气墙；
    // 纯竖直墙（ny <= 0.05）且水平跨度 > CELL 时，沿墙面水平轴裁剪三角面 3 条边求每格精确 [localMinY, localMaxY]，
    // 防止斜顶/三角形竖墙（如 30m 长的 MARKET_DROP 边板或斜坡护栏）把远端高点横向泄漏成通道口空气墙。
    const isSlanted = ny > 0.05 && absNy > 1e-6 && maxY - minY > 0.25;
    const halfSpanY = isSlanted ? ((Math.abs(nx) + Math.abs(nz)) / absNy) * (CELL * 0.55) : 0;

    let clipVert = false;
    let ux = 0, uz = 0, sHalf = 0;
    let sa = 0, sb = 0, sc = 0;
    if (!isSlanted) {
      const hLenSq = nx * nx + nz * nz;
      if (hLenSq > 1e-12) {
        const invHLen = 1 / Math.sqrt(hLenSq);
        ux = -nz * invHLen;
        uz = nx * invHLen;
        sa = ax * ux + az * uz;
        sb = bx * ux + bz * uz;
        sc = cxv * ux + czv * uz;
        const sMin = sa < sb ? (sa < sc ? sa : sc) : (sb < sc ? sb : sc);
        const sMax = sa > sb ? (sa > sc ? sa : sc) : (sb > sc ? sb : sc);
        if (sMax - sMin > CELL) {
          clipVert = true;
          sHalf = (Math.abs(ux) + Math.abs(uz)) * (CELL * 0.52) + 1e-4;
        }
      }
    }

    _rt.target = target;
    _rt.minY = minY;
    _rt.maxY = maxY;
    _rt.isSlanted = isSlanted;
    _rt.clipVert = clipVert;
    _rt.ax = ax;
    _rt.ay = ay;
    _rt.az = az;
    _rt.by = by;
    _rt.cy = cy;
    _rt.nx = nx;
    _rt.nyy = nyy;
    _rt.nz = nz;
    _rt.halfSpanY = halfSpanY;
    _rt.ux = ux;
    _rt.uz = uz;
    _rt.sHalf = sHalf;
    _rt.sa = sa;
    _rt.sb = sb;
    _rt.sc = sc;
    _rt.isRoadCurb = isRoadCurb;
    _rt.terrainY = terrainY;

    // 对较长的斜向竖直墙面做沿边步进，避免遍历整个 2D 外接矩形（放在 spanArea > 40000 保护之前，避免长斜墙被误丢）
    if (spanArea > 100) {
      const dab = Math.sqrt(eabXZSq);
      const dbc = Math.sqrt(ebcXZSq);
      const dca = Math.sqrt(ecaXZSq);
      let p0x = ax, p0z = az, p1x = bx, p1z = bz, maxL = dab;
      if (dbc > maxL) {
        p0x = bx; p0z = bz; p1x = cxv; p1z = czv; maxL = dbc;
      }
      if (dca > maxL) {
        p0x = cxv; p0z = czv; p1x = ax; p1z = az; maxL = dca;
      }
      const area2D = Math.abs(eabX * e2z - eabZ * e2x);
      const perpW = maxL > 1e-4 ? area2D / maxL : Infinity;
      if (maxL > 1e-4 && perpW <= 3.0) {
        const band = perpW <= MAX_DIST ? 1 : Math.min(10, Math.ceil((perpW + MAX_DIST) * INV));
        const steps = Math.max(1, Math.ceil(maxL / (CELL * 0.5)));
        if (++_triStampCounter >= 0x7fffffff) {
          _triStampId.fill(0);
          _triStampCounter = 1;
        }
        const stamp = _triStampCounter;
        const invSteps = 1 / steps;
        const stepDx = p1x - p0x;
        const stepDz = p1z - p0z;
        for (let s = 0; s <= steps; s++) {
          const u = s * invSteps;
          const sx = p0x + stepDx * u;
          const sz = p0z + stepDz * u;
          const cx = Math.floor(sx * INV);
          const cz = Math.floor(sz * INV);
          const xStart = cx - band > jx0 ? cx - band : jx0;
          const xEnd = cx + band < jx1 ? cx + band : jx1;
          const zStart = cz - band > jz0 ? cz - band : jz0;
          const zEnd = cz + band < jz1 ? cz + band : jz1;
          for (let ix = xStart; ix <= xEnd; ix++) {
            const px = (ix + 0.5) * CELL;
            const ixLo = ix & 127;
            const ixKey = (ix & 0xffff) << 16;
            for (let iz = zStart; iz <= zEnd; iz++) {
              const slot = ixLo | ((iz & 127) << 7);
              const cellTag = ixKey | (iz & 0xffff);
              if (_triStampId[slot] === stamp && _triStampKey[slot] === cellTag) continue;
              _triStampId[slot] = stamp;
              _triStampKey[slot] = cellTag;
              const pz = (iz + 0.5) * CELL;
              if (distPointTri2Sq(px, pz, ax, az, bx, bz, cxv, czv) <= MAX_DIST_SQ) {
                addCellSpan(ix, iz, px, pz);
              }
            }
          }
        }
        return;
      }
    }

    if (spanArea > 40000) return;

    for (let ix = jx0; ix <= jx1; ix++) {
      const px = (ix + 0.5) * CELL;
      for (let iz = jz0; iz <= jz1; iz++) {
        const pz = (iz + 0.5) * CELL;
        if (distPointTri2Sq(px, pz, ax, az, bx, bz, cxv, czv) <= MAX_DIST_SQ) {
          addCellSpan(ix, iz, px, pz);
        }
      }
    }
  }

  function rasterTri(target, a, b, c, minH, bounds, isRoadCurb = false) {
    rasterTriCoords(target, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, minH, bounds, isRoadCurb);
  }

  function getOrCreateChunkEntry(cx, cz) {
    const key = chunkKey(cx, cz);
    let entry = chunkEntries.get(key);
    if (!entry) {
      const ix0 = cx * CHUNK_CELLS;
      const iz0 = cz * CHUNK_CELLS;
      entry = {
        key,
        cx,
        cz,
        ix0,
        ix1: ix0 + CHUNK_CELLS - 1,
        iz0,
        iz1: iz0 + CHUNK_CELLS - 1,
        minX: cx * CHUNK_SIZE,
        maxX: (cx + 1) * CHUNK_SIZE,
        minZ: cz * CHUNK_SIZE,
        maxZ: (cz + 1) * CHUNK_SIZE,
        items: [],
        pendingSplits: null,
      };
      chunkEntries.set(key, entry);
    }
    return entry;
  }

  function evictChunk(key) {
    const ac = activeChunks.get(key);
    if (!ac) return;
    activeChunks.delete(key);
    if (ac.job) {
      cancelQueueJob(ac.job);
      ac.job = null;
    }
  }

  let neighbours = null;
  function keepForWalkers(e) {
    return neighbours && distToAABB(neighbours.x, neighbours.z, e.minX, e.maxX, e.minZ, e.maxZ) <= NEIGHBOUR_RADIUS;
  }

  function evictFarAndExcess(rx, rz) {
    for (const [key, ac] of activeChunks) {
      const e = ac.entry;
      if (distToAABB(rx, rz, e.minX, e.maxX, e.minZ, e.maxZ) > EVICT_DIST && !keepForWalkers(e)) {
        evictChunk(key);
      }
    }
    if (activeChunks.size > MAX_ACTIVE_CHUNKS) {
      const list = [...activeChunks.values()];
      list.sort((a, b) => a.lastUse - b.lastUse);
      // 遇到需要保留的块，继续检查下一个候选。双焦点共用原有上限。
      for (let i = 0; i < list.length && activeChunks.size > EVICT_TARGET_CHUNKS; i++) {
        const e = list[i].entry;
        if (distToAABB(rx, rz, e.minX, e.maxX, e.minZ, e.maxZ) > CHUNK_SIZE * 0.75 && !keepForWalkers(e)) {
          evictChunk(list[i].key);
        }
      }
    }
  }

  function activateChunk(entry, enqueue = true) {
    if (entry.pendingSplits) {
      resolvePendingSplits(entry);
    }
    let ac = activeChunks.get(entry.key);
    if (ac) {
      ac.lastUse = ++accessTick;
      return ac;
    }
    let totalTris = 0;
    for (let i = 0; i < entry.items.length; i++) {
      const it = entry.items[i];
      totalTris += it.triCount * (it.instIndices ? it.instIndices.length : 1);
    }
    if (totalTris === 0) {
      if (entry.items.length === 0 && !entry.pendingSplits) {
        chunkEntries.delete(entry.key);
      }
      return null;
    }
    const grid = new SpanGrid(1024);
    ac = {
      key: entry.key,
      entry,
      grid,
      state: 1,
      job: null,
      lastUse: ++accessTick,
      totalTris,
      doneTris: 0,
    };
    activeChunks.set(entry.key, ac);
    const job = {
      kind: 'chunk',
      chunk: ac,
      itemIdx: 0,
      instCursor: 0,
      tri: 0,
      m: new THREE.Matrix4(),
      im: new THREE.Matrix4(),
    };
    ac.job = job;
    if (enqueue) {
      pushQueueJob(job);
      needSort = true;
    }
    return ac;
  }

  function stepChunkJob(job, maxTris) {
    const ac = job.chunk;
    const entry = ac.entry;
    const items = entry.items;
    const target = ac.grid;
    let processed = 0;

    while (job.itemIdx < items.length && processed < maxTris) {
      const it = items[job.itemIdx];
      const instList = it.instIndices;
      const instTotal = instList ? instList.length : 1;
      if (job.instCursor >= instTotal) {
        job.itemIdx++;
        job.instCursor = 0;
        job.tri = 0;
        continue;
      }
      if (job.tri === 0) {
        job.m.copy(it.mesh.matrixWorld);
        if (instList) {
          it.mesh.getMatrixAt(instList[job.instCursor], job.im);
          job.m.multiply(job.im);
        }
      }
      const { pos, idx, triCount, triIndices, minH, isRoadCurb } = it;
      const m = job.m;
      const end = Math.min(triCount, job.tri + (maxTris - processed));
      if (!pos.isInterleavedBufferAttribute && pos.array) {
        const posArr = pos.array;
        const posStride = pos.itemSize || 3;
        const idxArr = idx ? idx.array : null;
        const me = m.elements;
        const m0 = me[0], m1 = me[1], m2 = me[2];
        const m4 = me[4], m5 = me[5], m6 = me[6];
        const m8 = me[8], m9 = me[9], m10 = me[10];
        const m12 = me[12], m13 = me[13], m14 = me[14];
        const isId =
          m0 === 1 && m1 === 0 && m2 === 0 &&
          m4 === 0 && m5 === 1 && m6 === 0 &&
          m8 === 0 && m9 === 0 && m10 === 1 &&
          m12 === 0 && m13 === 0 && m14 === 0;
        if (isId) {
          for (let k = job.tri; k < end; k++) {
            const t3 = (triIndices ? triIndices[k] : k) * 3;
            const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
            const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
            const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
            rasterTriCoords(
              target,
              posArr[v0], posArr[v0 + 1], posArr[v0 + 2],
              posArr[v1], posArr[v1 + 1], posArr[v1 + 2],
              posArr[v2], posArr[v2 + 1], posArr[v2 + 2],
              minH, entry, isRoadCurb
            );
          }
        } else {
          for (let k = job.tri; k < end; k++) {
            const t3 = (triIndices ? triIndices[k] : k) * 3;
            const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
            const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
            const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
            const x0 = posArr[v0], y0 = posArr[v0 + 1], z0 = posArr[v0 + 2];
            const x1 = posArr[v1], y1 = posArr[v1 + 1], z1 = posArr[v1 + 2];
            const x2 = posArr[v2], y2 = posArr[v2 + 1], z2 = posArr[v2 + 2];
            rasterTriCoords(
              target,
              m0 * x0 + m4 * y0 + m8 * z0 + m12, m1 * x0 + m5 * y0 + m9 * z0 + m13, m2 * x0 + m6 * y0 + m10 * z0 + m14,
              m0 * x1 + m4 * y1 + m8 * z1 + m12, m1 * x1 + m5 * y1 + m9 * z1 + m13, m2 * x1 + m6 * y1 + m10 * z1 + m14,
              m0 * x2 + m4 * y2 + m8 * z2 + m12, m1 * x2 + m5 * y2 + m9 * z2 + m13, m2 * x2 + m6 * y2 + m10 * z2 + m14,
              minH, entry, isRoadCurb
            );
          }
        }
      } else {
        for (let k = job.tri; k < end; k++) {
          const t = triIndices ? triIndices[k] : k;
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          _a.fromBufferAttribute(pos, i0).applyMatrix4(m);
          _b.fromBufferAttribute(pos, i1).applyMatrix4(m);
          _c.fromBufferAttribute(pos, i2).applyMatrix4(m);
          rasterTri(target, _a, _b, _c, minH, entry, isRoadCurb);
        }
      }
      const count = end - job.tri;
      processed += count;
      ac.doneTris += count;
      job.tri = end;
      if (job.tri >= triCount) {
        job.tri = 0;
        job.instCursor++;
        if (job.instCursor >= instTotal) {
          job.itemIdx++;
          job.instCursor = 0;
        }
      }
    }

    if (job.itemIdx >= items.length) {
      ac.state = 2;
      ac.doneTris = ac.totalTris;
      ac.job = null;
      return true;
    }
    return false;
  }

  function ensureChunkReady(cx, cz) {
    const key = chunkKey(cx, cz);
    const entry = chunkEntries.get(key);
    if (!entry) return null;
    let ac = activeChunks.get(key);
    if (ac && ac.state === 2) {
      ac.lastUse = ++accessTick;
      return ac.grid;
    }
    if (!ac) {
      ac = activateChunk(entry, false);
      if (!ac) return null;
    } else if (ac.job) {
      cancelQueueJob(ac.job);
    }
    if (ac.job) {
      while (!stepChunkJob(ac.job, 100000)) {
        // 同步完成该单块栅格化
      }
    }
    ac.lastUse = ++accessTick;
    if (activeChunks.size > MAX_ACTIVE_CHUNKS) {
      if (hasFocus) {
        evictFarAndExcess(focusX, focusZ);
      } else {
        evictFarAndExcess(entry.minX + CHUNK_SIZE * 0.5, entry.minZ + CHUNK_SIZE * 0.5);
      }
    }
    return ac.grid;
  }

  function updateActiveWindow(fx, fz) {
    const cx0 = Math.floor((fx - LOAD_DIST) / CHUNK_SIZE);
    const cx1 = Math.floor((fx + LOAD_DIST) / CHUNK_SIZE);
    const cz0 = Math.floor((fz - LOAD_DIST) / CHUNK_SIZE);
    const cz1 = Math.floor((fz + LOAD_DIST) / CHUNK_SIZE);

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const entry = chunkEntries.get(chunkKey(cx, cz));
        if (!entry) continue;
        if (distToAABB(fx, fz, entry.minX, entry.maxX, entry.minZ, entry.maxZ) <= LOAD_DIST) {
          activateChunk(entry, true);
        }
      }
    }
    evictFarAndExcess(fx, fz);
  }

  function sortQueue() {
    needSort = false;
    compactQueueIfNeeded(true);
    if (queue.length < 2) return;
    const d = (j) => {
      if (j.kind === 'dynamic') return Math.max(0, Math.hypot(j.cx - focusX, j.cz - focusZ) - j.rad);
      const e = j.chunk.entry;
      return distToAABB(focusX, focusZ, e.minX, e.maxX, e.minZ, e.maxZ);
    };
    queue.sort((p, q) => d(p) - d(q));
  }

  /**
   * 同步预热指定位置周围 radius 米内的静态碰撞块（开场出生点 / 传送后立刻 100% 就绪）。
   */
  function warmAround(x, z, radius = 140) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const rad = Math.max(0, Number.isFinite(radius) ? radius : 140);
    neighbours = null;
    focusX = x;
    focusZ = z;
    hasFocus = true;
    lastStreamX = x;
    lastStreamZ = z;
    lastStreamT = performance.now();

    evictFarAndExcess(x, z);

    const cx0 = Math.floor((x - rad) / CHUNK_SIZE);
    const cx1 = Math.floor((x + rad) / CHUNK_SIZE);
    const cz0 = Math.floor((z - rad) / CHUNK_SIZE);
    const cz1 = Math.floor((z + rad) / CHUNK_SIZE);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const entry = chunkEntries.get(chunkKey(cx, cz));
        if (!entry) continue;
        if (distToAABB(x, z, entry.minX, entry.maxX, entry.minZ, entry.maxZ) <= rad) {
          ensureChunkReady(cx, cz);
        }
      }
    }

    // 同时把外圈（radius ~ LOAD_DIST）加入后台渐进队列
    updateActiveWindow(x, z);
    needSort = true;
  }

  function splitPendingMeshIntoChunks(pm, activatingKey = -1) {
    const { mesh: o, pos, idx, triCount, minH, isRoadCurb, pad, cx0, cx1, cz0, cz1, spanZ, chunkSpan, me } = pm;
    const invChunk = 1 / CHUNK_SIZE;
    const m0 = me[0], m1 = me[1], m2 = me[2];
    const m4 = me[4], m5 = me[5], m6 = me[6];
    const m8 = me[8], m9 = me[9], m10 = me[10];
    const m12 = me[12], m13 = me[13], m14 = me[14];
    const isIdentity =
      m0 === 1 && m1 === 0 && m2 === 0 &&
      m4 === 0 && m5 === 1 && m6 === 0 &&
      m8 === 0 && m9 === 0 && m10 === 1 &&
      m12 === 0 && m13 === 0 && m14 === 0;
    const posArr = pos.array;
    const posStride = pos.itemSize || 3;
    const idxArr = idx ? idx.array : null;
    const useFlatSlots = chunkSpan <= 4096;

    if (useFlatSlots) {
      // 零 GC 两遍计数排序分桶：直接分配精确长度的 Uint16/Uint32Array，彻底消除数百万次 JS Array.push 与装箱复制
      const triSlot = ensureRegTriSlot(triCount);
      const usedSlots = [];
      _regMultiTris.length = 0;

      if (isIdentity) {
        for (let t = 0; t < triCount; t++) {
          const t3 = t * 3;
          const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
          const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
          const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
          const ay = posArr[v0 + 1], by = posArr[v1 + 1], cy = posArr[v2 + 1];
          const tMinY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
          const tMaxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
          if (tMaxY - tMinY <= minH) {
            triSlot[t] = -1;
            continue;
          }

          const ax = posArr[v0], bx = posArr[v1], cxv = posArr[v2];
          const az = posArr[v0 + 2], bz = posArr[v1 + 2], czv = posArr[v2 + 2];
          const tMinX = ax < bx ? (ax < cxv ? ax : cxv) : (bx < cxv ? bx : cxv);
          const tMaxX = ax > bx ? (ax > cxv ? ax : cxv) : (bx > cxv ? bx : cxv);
          const tMinZ = az < bz ? (az < czv ? az : czv) : (bz < czv ? bz : czv);
          const tMaxZ = az > bz ? (az > czv ? az : czv) : (bz > czv ? bz : czv);
          if (!Number.isFinite(tMinX) || !Number.isFinite(tMaxZ)) {
            triSlot[t] = -1;
            continue;
          }

          let tcx0 = Math.floor((tMinX - pad) * invChunk);
          let tcx1 = Math.floor((tMaxX + pad) * invChunk);
          let tcz0 = Math.floor((tMinZ - pad) * invChunk);
          let tcz1 = Math.floor((tMaxZ + pad) * invChunk);
          if (tcx0 < cx0) tcx0 = cx0;
          if (tcx1 > cx1) tcx1 = cx1;
          if (tcz0 < cz0) tcz0 = cz0;
          if (tcz1 > cz1) tcz1 = cz1;

          if (tcx0 === tcx1 && tcz0 === tcz1) {
            const si = (tcx0 - cx0) * spanZ + (tcz0 - cz0);
            triSlot[t] = si;
            if (_regSlotCounts[si]++ === 0) usedSlots.push(si);
          } else {
            triSlot[t] = -2;
            _regMultiTris.push(t, tcx0, tcx1, tcz0, tcz1);
            for (let cx = tcx0; cx <= tcx1; cx++) {
              const rowBase = (cx - cx0) * spanZ - cz0;
              for (let cz = tcz0; cz <= tcz1; cz++) {
                const si = rowBase + cz;
                if (_regSlotCounts[si]++ === 0) usedSlots.push(si);
              }
            }
          }
        }
      } else {
        for (let t = 0; t < triCount; t++) {
          const t3 = t * 3;
          const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
          const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
          const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
          const x0 = posArr[v0], y0 = posArr[v0 + 1], z0 = posArr[v0 + 2];
          const x1 = posArr[v1], y1 = posArr[v1 + 1], z1 = posArr[v1 + 2];
          const x2 = posArr[v2], y2 = posArr[v2 + 1], z2 = posArr[v2 + 2];

          const ay = m1 * x0 + m5 * y0 + m9 * z0 + m13;
          const by = m1 * x1 + m5 * y1 + m9 * z1 + m13;
          const cy = m1 * x2 + m5 * y2 + m9 * z2 + m13;
          const tMinY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
          const tMaxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
          if (tMaxY - tMinY <= minH) {
            triSlot[t] = -1;
            continue;
          }

          const ax = m0 * x0 + m4 * y0 + m8 * z0 + m12;
          const bx = m0 * x1 + m4 * y1 + m8 * z1 + m12;
          const cxv = m0 * x2 + m4 * y2 + m8 * z2 + m12;
          const az = m2 * x0 + m6 * y0 + m10 * z0 + m14;
          const bz = m2 * x1 + m6 * y1 + m10 * z1 + m14;
          const czv = m2 * x2 + m6 * y2 + m10 * z2 + m14;

          const tMinX = ax < bx ? (ax < cxv ? ax : cxv) : (bx < cxv ? bx : cxv);
          const tMaxX = ax > bx ? (ax > cxv ? ax : cxv) : (bx > cxv ? bx : cxv);
          const tMinZ = az < bz ? (az < czv ? az : czv) : (bz < czv ? bz : czv);
          const tMaxZ = az > bz ? (az > czv ? az : czv) : (bz > czv ? bz : czv);
          if (!Number.isFinite(tMinX) || !Number.isFinite(tMaxZ)) {
            triSlot[t] = -1;
            continue;
          }

          let tcx0 = Math.floor((tMinX - pad) * invChunk);
          let tcx1 = Math.floor((tMaxX + pad) * invChunk);
          let tcz0 = Math.floor((tMinZ - pad) * invChunk);
          let tcz1 = Math.floor((tMaxZ + pad) * invChunk);
          if (tcx0 < cx0) tcx0 = cx0;
          if (tcx1 > cx1) tcx1 = cx1;
          if (tcz0 < cz0) tcz0 = cz0;
          if (tcz1 > cz1) tcz1 = cz1;

          if (tcx0 === tcx1 && tcz0 === tcz1) {
            const si = (tcx0 - cx0) * spanZ + (tcz0 - cz0);
            triSlot[t] = si;
            if (_regSlotCounts[si]++ === 0) usedSlots.push(si);
          } else {
            triSlot[t] = -2;
            _regMultiTris.push(t, tcx0, tcx1, tcz0, tcz1);
            for (let cx = tcx0; cx <= tcx1; cx++) {
              const rowBase = (cx - cx0) * spanZ - cz0;
              for (let cz = tcz0; cz <= tcz1; cz++) {
                const si = rowBase + cz;
                if (_regSlotCounts[si]++ === 0) usedSlots.push(si);
              }
            }
          }
        }
      }

      if (usedSlots.length > 0) {
        const useU16 = triCount <= 65535;
        for (let ui = 0; ui < usedSlots.length; ui++) {
          const si = usedSlots[ui];
          const cnt = _regSlotCounts[si];
          _regSlotOut[si] = useU16 ? new Uint16Array(cnt) : new Uint32Array(cnt);
          _regSlotCursors[si] = 0;
          _regSlotCounts[si] = 0;
        }
        for (let t = 0; t < triCount; t++) {
          const si = triSlot[t];
          if (si >= 0) {
            _regSlotOut[si][_regSlotCursors[si]++] = t;
          }
        }
        for (let mi = 0; mi < _regMultiTris.length; mi += 5) {
          const t = _regMultiTris[mi];
          const tcx0 = _regMultiTris[mi + 1];
          const tcx1 = _regMultiTris[mi + 2];
          const tcz0 = _regMultiTris[mi + 3];
          const tcz1 = _regMultiTris[mi + 4];
          for (let cx = tcx0; cx <= tcx1; cx++) {
            const rowBase = (cx - cx0) * spanZ - cz0;
            for (let cz = tcz0; cz <= tcz1; cz++) {
              const si = rowBase + cz;
              _regSlotOut[si][_regSlotCursors[si]++] = t;
            }
          }
        }
        for (let ui = 0; ui < usedSlots.length; ui++) {
          const si = usedSlots[ui];
          const triIndices = _regSlotOut[si];
          _regSlotOut[si] = null;
          const dz = si % spanZ;
          const dx = (si - dz) / spanZ;
          const entry = getOrCreateChunkEntry(cx0 + dx, cz0 + dz);
          entry.items.push({
            mesh: o,
            pos,
            idx,
            triCount: triIndices.length,
            triIndices,
            minH,
            isRoadCurb,
            instIndices: null,
          });
          if (entry.key !== activatingKey && activeChunks.has(entry.key)) evictChunk(entry.key);
        }
      }
      _regMultiTris.length = 0;
      if (_regTriSlot.length > 131072) {
        _regTriSlot = new Int16Array(0);
      }
    } else {
      const byChunk = new Map();
      for (let t = 0; t < triCount; t++) {
        const t3 = t * 3;
        const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
        const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
        const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
        const x0 = posArr[v0], y0 = posArr[v0 + 1], z0 = posArr[v0 + 2];
        const x1 = posArr[v1], y1 = posArr[v1 + 1], z1 = posArr[v1 + 2];
        const x2 = posArr[v2], y2 = posArr[v2 + 1], z2 = posArr[v2 + 2];

        const ay = m1 * x0 + m5 * y0 + m9 * z0 + m13;
        const by = m1 * x1 + m5 * y1 + m9 * z1 + m13;
        const cy = m1 * x2 + m5 * y2 + m9 * z2 + m13;
        const tMinY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
        const tMaxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
        if (tMaxY - tMinY <= minH) continue;

        const ax = m0 * x0 + m4 * y0 + m8 * z0 + m12;
        const bx = m0 * x1 + m4 * y1 + m8 * z1 + m12;
        const cxv = m0 * x2 + m4 * y2 + m8 * z2 + m12;
        const az = m2 * x0 + m6 * y0 + m10 * z0 + m14;
        const bz = m2 * x1 + m6 * y1 + m10 * z1 + m14;
        const czv = m2 * x2 + m6 * y2 + m10 * z2 + m14;

        const tMinX = ax < bx ? (ax < cxv ? ax : cxv) : (bx < cxv ? bx : cxv);
        const tMaxX = ax > bx ? (ax > cxv ? ax : cxv) : (bx > cxv ? bx : cxv);
        const tMinZ = az < bz ? (az < czv ? az : czv) : (bz < czv ? bz : czv);
        const tMaxZ = az > bz ? (az > czv ? az : czv) : (bz > czv ? bz : czv);
        if (!Number.isFinite(tMinX) || !Number.isFinite(tMaxZ)) continue;

        const tcx0 = Math.floor((tMinX - pad) * invChunk);
        const tcx1 = Math.floor((tMaxX + pad) * invChunk);
        const tcz0 = Math.floor((tMinZ - pad) * invChunk);
        const tcz1 = Math.floor((tMaxZ + pad) * invChunk);
        for (let cx = tcx0; cx <= tcx1; cx++) {
          for (let cz = tcz0; cz <= tcz1; cz++) {
            const key = chunkKey(cx, cz);
            let rec = byChunk.get(key);
            if (!rec) {
              rec = { cx, cz, tris: [] };
              byChunk.set(key, rec);
            }
            rec.tris.push(t);
          }
        }
      }
      const useU16 = triCount <= 65535;
      for (const rec of byChunk.values()) {
        const triIndices = useU16 ? new Uint16Array(rec.tris) : new Uint32Array(rec.tris);
        const entry = getOrCreateChunkEntry(rec.cx, rec.cz);
        entry.items.push({
          mesh: o,
          pos,
          idx,
          triCount: triIndices.length,
          triIndices,
          minH,
          isRoadCurb,
          instIndices: null,
        });
        if (entry.key !== activatingKey && activeChunks.has(entry.key)) evictChunk(entry.key);
      }
    }
    pm.me = null;
  }

  function resolvePendingSplits(entry) {
    const list = entry.pendingSplits;
    if (!list || list.length === 0) return;
    entry.pendingSplits = null;
    for (let i = 0; i < list.length; i++) {
      const pm = list[i];
      if (!pm.split) {
        pm.split = true;
        splitPendingMeshIntoChunks(pm, entry.key);
      }
    }
  }

  function registerStaticMesh(o) {
    if (!classifyObstacleObject(o)) return;
    const geo = o.geometry;
    const pos = geo.attributes && geo.attributes.position;
    if (!pos) return;
    const idx = geo.index;
    const triCount = Math.floor(idx ? idx.count / 3 : pos.count / 3);
    if (triCount <= 0) return;

    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    if (!bb || bb.isEmpty()) return;

    const pad = 0.5;
    const isRoadCurb = isRoadCurbEmbankmentMesh(o);
    const minH = isThinBarrierMesh(o) ? MIN_THIN_HEIGHT : MIN_WALL_HEIGHT;

    if (o.isInstancedMesh) {
      const count = o.count || 0;
      if (count <= 0) return;
      // Arvo 中心+半轴 AABB 变换（比 8 角点 Box3.applyMatrix4 快 5× 且 100% 数学等价）
      const bbCx = (bb.min.x + bb.max.x) * 0.5;
      const bbCy = (bb.min.y + bb.max.y) * 0.5;
      const bbCz = (bb.min.z + bb.max.z) * 0.5;
      const bbHx = (bb.max.x - bb.min.x) * 0.5;
      const bbHy = (bb.max.y - bb.min.y) * 0.5;
      const bbHz = (bb.max.z - bb.min.z) * 0.5;
      const wm = o.matrixWorld.elements;
      const worldIsId =
        wm[0] === 1 && wm[1] === 0 && wm[2] === 0 &&
        wm[4] === 0 && wm[5] === 1 && wm[6] === 0 &&
        wm[8] === 0 && wm[9] === 0 && wm[10] === 1 &&
        wm[12] === 0 && wm[13] === 0 && wm[14] === 0;
      const invChunk = 1 / CHUNK_SIZE;
      // 按实例位置精确分桶到各 112m 空间块
      const byChunk = new Map();
      for (let i = 0; i < count; i++) {
        o.getMatrixAt(i, _imTmp);
        const e = _imTmp.elements;
        // 跳过零缩放隐藏实例
        if (
          e[0] * e[0] + e[1] * e[1] + e[2] * e[2] < 1e-10 ||
          e[4] * e[4] + e[5] * e[5] + e[6] * e[6] < 1e-10 ||
          e[8] * e[8] + e[9] * e[9] + e[10] * e[10] < 1e-10
        ) {
          continue;
        }
        const me = worldIsId ? e : _mTmp.multiplyMatrices(o.matrixWorld, _imTmp).elements;
        const wCx = me[0] * bbCx + me[4] * bbCy + me[8] * bbCz + me[12];
        const wCz = me[2] * bbCx + me[6] * bbCy + me[10] * bbCz + me[14];
        const wHx = Math.abs(me[0]) * bbHx + Math.abs(me[4]) * bbHy + Math.abs(me[8]) * bbHz;
        const wHz = Math.abs(me[2]) * bbHx + Math.abs(me[6]) * bbHy + Math.abs(me[10]) * bbHz;
        if (!Number.isFinite(wCx) || !Number.isFinite(wCz)) continue;
        const cx0 = Math.floor((wCx - wHx - pad) * invChunk);
        const cx1 = Math.floor((wCx + wHx + pad) * invChunk);
        const cz0 = Math.floor((wCz - wHz - pad) * invChunk);
        const cz1 = Math.floor((wCz + wHz + pad) * invChunk);
        for (let cx = cx0; cx <= cx1; cx++) {
          for (let cz = cz0; cz <= cz1; cz++) {
            const key = chunkKey(cx, cz);
            let list = byChunk.get(key);
            if (!list) {
              list = { cx, cz, indices: [] };
              byChunk.set(key, list);
            }
            list.indices.push(i);
          }
        }
      }
      for (const rec of byChunk.values()) {
        const entry = getOrCreateChunkEntry(rec.cx, rec.cz);
        entry.items.push({ mesh: o, pos, idx, triCount, minH, isRoadCurb, instIndices: rec.indices });
        if (activeChunks.has(entry.key)) evictChunk(entry.key);
      }
    } else {
      _box.copy(bb).applyMatrix4(o.matrixWorld);
      if (!Number.isFinite(_box.min.x) || !Number.isFinite(_box.max.x)) return;
      const invChunk = 1 / CHUNK_SIZE;
      const cx0 = Math.floor((_box.min.x - pad) * invChunk);
      const cx1 = Math.floor((_box.max.x + pad) * invChunk);
      const cz0 = Math.floor((_box.min.z - pad) * invChunk);
      const cz1 = Math.floor((_box.max.z + pad) * invChunk);
      const spanX = cx1 - cx0 + 1;
      const spanZ = cz1 - cz0 + 1;
      const chunkSpan = spanX * spanZ;
      // 跨多块的静态网格在启动阶段仅登记轻量 AABB 描述符，首次进入 280m 活跃窗或碰撞查询时再按需计数排序切分：
      // 100% 比特等价碰撞，同时将启动注册耗时与全城冷区内存直接削减 95%+！
      if (chunkSpan > 1 && triCount >= 64 && !pos.isInterleavedBufferAttribute && pos.array) {
        const pm = {
          split: false,
          mesh: o,
          pos,
          idx,
          triCount,
          minH,
          isRoadCurb,
          pad,
          cx0,
          cx1,
          cz0,
          cz1,
          spanZ,
          chunkSpan,
          me: new Float32Array(o.matrixWorld.elements),
        };
        for (let cx = cx0; cx <= cx1; cx++) {
          for (let cz = cz0; cz <= cz1; cz++) {
            const entry = getOrCreateChunkEntry(cx, cz);
            if (!entry.pendingSplits) entry.pendingSplits = [];
            entry.pendingSplits.push(pm);
            if (activeChunks.has(entry.key)) evictChunk(entry.key);
          }
        }
      } else {
        const item = { mesh: o, pos, idx, triCount, triIndices: null, minH, isRoadCurb, instIndices: null };
        for (let cx = cx0; cx <= cx1; cx++) {
          for (let cz = cz0; cz <= cz1; cz++) {
            const entry = getOrCreateChunkEntry(cx, cz);
            entry.items.push(item);
            if (activeChunks.has(entry.key)) evictChunk(entry.key);
          }
        }
      }
    }
  }

  /** 静态图层或单个静态网格：仅登记世界包围盒空间索引（零 SpanGrid 内存），实际栅格化按玩家位置懒加载 */
  function addStaticLayer(layer) {
    if (!layer) return;
    if (Array.isArray(layer)) {
      for (let i = 0; i < layer.length; i++) addStaticLayer(layer[i]);
      return;
    }
    if (typeof layer.updateWorldMatrix === 'function') {
      layer.updateWorldMatrix(true, true);
    }
    if (typeof layer.traverse === 'function') {
      layer.traverse((o) => registerStaticMesh(o));
    } else if (layer.isMesh) {
      registerStaticMesh(layer);
    }

    if (hasFocus) {
      updateActiveWindow(focusX, focusZ);
    }
    if (_regTriSlot.length > 131072) {
      _regTriSlot = new Int16Array(0);
    }
    _regMultiTris.length = 0;
  }

  /** 注册单个静态 Mesh（或 Mesh 数组）参与障碍碰撞 */
  function addStaticMesh(mesh) {
    addStaticLayer(mesh);
  }

  function enqueueDynamicMesh(mesh, target, onDone) {
    const geo = mesh.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return;
    const pos = geo.attributes.position;
    const idx = geo.index;
    const triCount = Math.floor(idx ? idx.count / 3 : pos.count / 3);
    if (triCount <= 0) return;
    mesh.updateWorldMatrix(true, false);
    const instCount = mesh.isInstancedMesh ? mesh.count : 1;
    if (instCount <= 0) return;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingSphere) geo.computeBoundingSphere();

    const minH = isThinBarrierMesh(mesh) ? MIN_THIN_HEIGHT : MIN_WALL_HEIGHT;
    const isRoadCurb = isRoadCurbEmbankmentMesh(mesh);

    // 对大跨度动态 InstancedMesh（如 160m 街景分块）按实例世界 AABB 拆分为 ~40m 空间子桶：
    // 碰撞 100% 完整，且 blockedAt 仅同步 flush 玩家身旁 1–2 个局部子桶，彻底消除整块瞬时大掉帧！
    if (mesh.isInstancedMesh && geo.boundingBox && instCount > 4) {
      const bb = geo.boundingBox;
      const buckets = new Map();
      const invSub = 1 / DYN_SUBBUCKET_SIZE;
      for (let i = 0; i < instCount; i++) {
        mesh.getMatrixAt(i, _imTmp);
        const e = _imTmp.elements;
        if (
          e[0] * e[0] + e[1] * e[1] + e[2] * e[2] < 1e-10 ||
          e[4] * e[4] + e[5] * e[5] + e[6] * e[6] < 1e-10 ||
          e[8] * e[8] + e[9] * e[9] + e[10] * e[10] < 1e-10
        ) {
          continue;
        }
        _mTmp.multiplyMatrices(mesh.matrixWorld, _imTmp);
        _box.copy(bb).applyMatrix4(_mTmp);
        if (!Number.isFinite(_box.min.x) || !Number.isFinite(_box.max.z)) continue;
        const midX = (_box.min.x + _box.max.x) * 0.5;
        const midZ = (_box.min.z + _box.max.z) * 0.5;
        const bx = Math.floor(midX * invSub);
        const bz = Math.floor(midZ * invSub);
        const bk = chunkKey(bx, bz);
        let b = buckets.get(bk);
        if (!b) {
          b = {
            indices: [],
            minX: Infinity,
            maxX: -Infinity,
            minZ: Infinity,
            maxZ: -Infinity,
          };
          buckets.set(bk, b);
        }
        b.indices.push(i);
        if (_box.min.x < b.minX) b.minX = _box.min.x;
        if (_box.max.x > b.maxX) b.maxX = _box.max.x;
        if (_box.min.z < b.minZ) b.minZ = _box.min.z;
        if (_box.max.z > b.maxZ) b.maxZ = _box.max.z;
      }

      if (buckets.size === 0) return;
      let remaining = buckets.size;
      const bucketDone = onDone
        ? () => {
            remaining--;
            if (remaining === 0) onDone();
          }
        : undefined;

      for (const b of buckets.values()) {
        syncDynamicGridBounds(target, b.minX, b.maxX, b.minZ, b.maxZ);
        const cx = (b.minX + b.maxX) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        const rad = Math.hypot((b.maxX - b.minX) * 0.5, (b.maxZ - b.minZ) * 0.5);
        pushQueueJob({
          kind: 'dynamic',
          mesh,
          pos,
          idx,
          triCount,
          instIndices: b.indices,
          instCount: b.indices.length,
          inst: 0,
          tri: 0,
          target,
          minH,
          isRoadCurb,
          onDone: bucketDone,
          cx,
          cz,
          rad,
          minX: b.minX,
          maxX: b.maxX,
          minZ: b.minZ,
          maxZ: b.maxZ,
          m: new THREE.Matrix4(),
          im: new THREE.Matrix4(),
        });
      }
      needSort = true;
      return;
    }

    let sph = geo.boundingSphere;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    if (mesh.isInstancedMesh) {
      if (!mesh.boundingSphere) mesh.computeBoundingSphere();
      sph = mesh.boundingSphere || sph;
      if (geo.boundingBox) {
        for (let i = 0; i < instCount; i++) {
          mesh.getMatrixAt(i, _mTmp);
          _mTmp.premultiply(mesh.matrixWorld);
          _box.copy(geo.boundingBox).applyMatrix4(_mTmp);
          if (_box.min.x < minX) minX = _box.min.x;
          if (_box.max.x > maxX) maxX = _box.max.x;
          if (_box.min.z < minZ) minZ = _box.min.z;
          if (_box.max.z > maxZ) maxZ = _box.max.z;
        }
      }
    } else if (geo.boundingBox) {
      _box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
      minX = _box.min.x;
      maxX = _box.max.x;
      minZ = _box.min.z;
      maxZ = _box.max.z;
    }
    const c = sph ? sph.center.clone().applyMatrix4(mesh.matrixWorld) : new THREE.Vector3();
    const rad = sph ? sph.radius * mesh.matrixWorld.getMaxScaleOnAxis() : 0;
    if (!Number.isFinite(minX)) {
      minX = c.x - rad;
      maxX = c.x + rad;
      minZ = c.z - rad;
      maxZ = c.z + rad;
    }
    syncDynamicGridBounds(target, minX, maxX, minZ, maxZ);
    pushQueueJob({
      kind: 'dynamic',
      mesh,
      pos,
      idx,
      triCount,
      instIndices: null,
      instCount,
      inst: 0,
      tri: 0,
      target,
      minH,
      isRoadCurb,
      onDone,
      cx: c.x,
      cz: c.z,
      rad,
      minX,
      maxX,
      minZ,
      maxZ,
      m: new THREE.Matrix4(),
      im: new THREE.Matrix4(),
    });
    needSort = true;
  }

  /** 动态来源（街景分块 / 动态机关墙等）：同时支持普通 THREE.Mesh 与 InstancedMesh */
  function addDynamicSource(srcId, root) {
    removeDynamicSource(srcId);
    if (!root) return;
    if (typeof root.updateWorldMatrix === 'function') {
      root.updateWorldMatrix(true, true);
    }
    const target = new SpanGrid(1024);
    dynamics.set(srcId, target);
    if (typeof root.traverse === 'function') {
      root.traverse((o) => {
        if (o.isMesh && classifyObstacleObject(o)) enqueueDynamicMesh(o, target);
      });
    } else if (root.isMesh && classifyObstacleObject(root)) {
      enqueueDynamicMesh(root, target);
    }
  }

  function rasterMeshTriRange(target, pos, idx, m, startTri, endTri, minH, bounds, isRoadCurb) {
    if (!pos.isInterleavedBufferAttribute && pos.array) {
      const posArr = pos.array;
      const posStride = pos.itemSize || 3;
      const idxArr = idx ? idx.array : null;
      const me = m.elements;
      const m0 = me[0], m1 = me[1], m2 = me[2];
      const m4 = me[4], m5 = me[5], m6 = me[6];
      const m8 = me[8], m9 = me[9], m10 = me[10];
      const m12 = me[12], m13 = me[13], m14 = me[14];
      const isId =
        m0 === 1 && m1 === 0 && m2 === 0 &&
        m4 === 0 && m5 === 1 && m6 === 0 &&
        m8 === 0 && m9 === 0 && m10 === 1 &&
        m12 === 0 && m13 === 0 && m14 === 0;
      if (isId) {
        for (let t = startTri; t < endTri; t++) {
          const t3 = t * 3;
          const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
          const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
          const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
          rasterTriCoords(
            target,
            posArr[v0], posArr[v0 + 1], posArr[v0 + 2],
            posArr[v1], posArr[v1 + 1], posArr[v1 + 2],
            posArr[v2], posArr[v2 + 1], posArr[v2 + 2],
            minH, bounds, isRoadCurb
          );
        }
      } else {
        for (let t = startTri; t < endTri; t++) {
          const t3 = t * 3;
          const v0 = (idxArr ? idxArr[t3] : t3) * posStride;
          const v1 = (idxArr ? idxArr[t3 + 1] : t3 + 1) * posStride;
          const v2 = (idxArr ? idxArr[t3 + 2] : t3 + 2) * posStride;
          const x0 = posArr[v0], y0 = posArr[v0 + 1], z0 = posArr[v0 + 2];
          const x1 = posArr[v1], y1 = posArr[v1 + 1], z1 = posArr[v1 + 2];
          const x2 = posArr[v2], y2 = posArr[v2 + 1], z2 = posArr[v2 + 2];
          rasterTriCoords(
            target,
            m0 * x0 + m4 * y0 + m8 * z0 + m12, m1 * x0 + m5 * y0 + m9 * z0 + m13, m2 * x0 + m6 * y0 + m10 * z0 + m14,
            m0 * x1 + m4 * y1 + m8 * z1 + m12, m1 * x1 + m5 * y1 + m9 * z1 + m13, m2 * x1 + m6 * y1 + m10 * z1 + m14,
            m0 * x2 + m4 * y2 + m8 * z2 + m12, m1 * x2 + m5 * y2 + m9 * z2 + m13, m2 * x2 + m6 * y2 + m10 * z2 + m14,
            minH, bounds, isRoadCurb
          );
        }
      }
      return;
    }
    for (let t = startTri; t < endTri; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      _a.fromBufferAttribute(pos, i0).applyMatrix4(m);
      _b.fromBufferAttribute(pos, i1).applyMatrix4(m);
      _c.fromBufferAttribute(pos, i2).applyMatrix4(m);
      rasterTri(target, _a, _b, _c, minH, bounds, isRoadCurb);
    }
  }

  function finishDynamicJob(j) {
    const { pos, idx, minH, isRoadCurb, instIndices } = j;
    while (j.inst < j.instCount) {
      if (j.tri === 0) {
        j.m.copy(j.mesh.matrixWorld);
        if (j.mesh.isInstancedMesh) {
          const instId = instIndices ? instIndices[j.inst] : j.inst;
          j.mesh.getMatrixAt(instId, j.im);
          j.m.multiply(j.im);
        }
      }
      rasterMeshTriRange(j.target, pos, idx, j.m, j.tri, j.triCount, minH, null, isRoadCurb);
      j.tri = 0;
      j.inst++;
    }
    if (j.target.cells > 0) {
      syncDynamicGridBounds(j.target, j.target.minX, j.target.maxX, j.target.minZ, j.target.maxZ);
    }
    if (j.onDone) j.onDone();
  }

  function flushDynamicJobsAt(x, z, q) {
    if (pendingDynamicJobs === 0) return;
    const pad = q + 1.0;
    for (let i = queueHead; i < queue.length; i++) {
      const j = queue[i];
      if (j.cancelled || j.kind !== 'dynamic') continue;
      if (x + pad < j.minX || x - pad > j.maxX || z + pad < j.minZ || z - pad > j.maxZ) continue;
      cancelQueueJob(j);
      finishDynamicJob(j);
    }
  }

  function removeDynamicSource(srcId) {
    const t = dynamics.get(srcId);
    if (!t) return;
    dynamics.delete(srcId);
    removeDynamicFromGrid(t);
    if (pendingDynamicJobs > 0) {
      for (let i = queueHead; i < queue.length; i++) {
        const j = queue[i];
        if (!j.cancelled && j.kind === 'dynamic' && j.target === t) {
          cancelQueueJob(j);
        }
      }
    }
  }

  // 每帧调用：更新活跃空间窗并在 budgetMs 内处理后台栅格化
  function work(budgetMs = 4, fx, fz, actor = null) {
    neighbours = actor && Number.isFinite(actor.x) && Number.isFinite(actor.z) ? actor : null;
    const t0 = performance.now();
    if (Number.isFinite(fx) && Number.isFinite(fz)) {
      focusX = fx;
      focusZ = fz;
      hasFocus = true;
      if (Math.hypot(fx - lastStreamX, fz - lastStreamZ) > 32 || t0 - lastStreamT > 1200) {
        lastStreamX = fx;
        lastStreamZ = fz;
        lastStreamT = t0;
        updateActiveWindow(fx, fz);
        needSort = true;
      }
    }
    if (needSort) sortQueue();

    while (queueHead < queue.length) {
      const j = queue[queueHead];
      if (j.cancelled) {
        queueHead++;
        continue;
      }
      if (j.kind === 'chunk') {
        const done = stepChunkJob(j, 400);
        if (done) {
          cancelQueueJob(j);
          queueHead++;
        }
      } else {
        if (j.tri === 0) {
          j.m.copy(j.mesh.matrixWorld);
          if (j.mesh.isInstancedMesh) {
            const instId = j.instIndices ? j.instIndices[j.inst] : j.inst;
            j.mesh.getMatrixAt(instId, j.im);
            j.m.multiply(j.im);
          }
        }
        const { pos, idx, m, minH, isRoadCurb } = j;
        const end = Math.min(j.triCount, j.tri + 400);
        rasterMeshTriRange(j.target, pos, idx, m, j.tri, end, minH, null, isRoadCurb);
        j.tri = end;
        if (j.tri >= j.triCount) {
          j.tri = 0;
          j.inst++;
          if (j.inst >= j.instCount) {
            cancelQueueJob(j);
            queueHead++;
            if (j.target.cells > 0) {
              syncDynamicGridBounds(j.target, j.target.minX, j.target.maxX, j.target.minZ, j.target.maxZ);
            }
            if (j.onDone) j.onDone();
          }
        }
      }
      if (performance.now() - t0 > budgetMs) break;
    }
    compactQueueIfNeeded(false);
  }

  /**
   * 非阻塞查询已激活块的 SpanGrid：若尚未就绪则仅将其入队后台 work()，绝不同步卡死主线程
   */
  function peekChunkGrid(cx, cz) {
    const key = chunkKey(cx, cz);
    const ac = activeChunks.get(key);
    if (ac) {
      ac.lastUse = ++accessTick;
      return ac.grid;
    }
    const entry = chunkEntries.get(key);
    if (entry) {
      if (!hasFocus || keepForWalkers(entry) || distToAABB(focusX, focusZ, entry.minX, entry.maxX, entry.minZ, entry.maxZ) <= LOAD_DIST + 80) {
        activateChunk(entry, true);
      }
    }
    return null;
  }

  /**
   * 在 (x, z) 半径 r 内，高度区间 [y0, y1] 是否有障碍。
   * @param {object} [opts] { allowSyncFlush?: boolean } 默认 true（确保玩家运动 100% 零穿模）；
   *                        传入 false 时仅查已就绪静/动态网格并入队后台 work()，绝不同步阻塞主线程。
   */
  function blockedAt(x, z, r, y0, y1, opts = null) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(y0) || !Number.isFinite(y1)) {
      return false;
    }
    const allowSyncFlush = !opts || opts.allowSyncFlush !== false;
    const safeR = Math.min(Math.max(0, Number(r) || 0), 16);
    const q = safeR + CELL * QUERY_PAD_FACTOR;
    const q2 = q * q;
    const ix0 = Math.floor((x - q) * INV);
    const ix1 = Math.floor((x + q) * INV);
    const iz0 = Math.floor((z - q) * INV);
    const iz1 = Math.floor((z + q) * INV);
    const a = Math.floor(y0 * 100);
    const b = Math.ceil(y1 * 100);

    const cx0 = Math.floor(ix0 / CHUNK_CELLS);
    const cx1 = Math.floor(ix1 / CHUNK_CELLS);
    const cz0 = Math.floor(iz0 / CHUNK_CELLS);
    const cz1 = Math.floor(iz1 / CHUNK_CELLS);

    const singleChunk = cx0 === cx1 && cz0 === cz1;
    let singleGrid = null;
    if (allowSyncFlush) {
      singleGrid = singleChunk ? ensureChunkReady(cx0, cz0) : null;
      if (!singleChunk) {
        for (let cx = cx0; cx <= cx1; cx++) {
          for (let cz = cz0; cz <= cz1; cz++) {
            ensureChunkReady(cx, cz);
          }
        }
      }
      flushDynamicJobsAt(x, z, q);
    } else {
      singleGrid = singleChunk ? peekChunkGrid(cx0, cz0) : null;
      if (!singleChunk) {
        for (let cx = cx0; cx <= cx1; cx++) {
          for (let cz = cz0; cz <= cz1; cz++) {
            peekChunkGrid(cx, cz);
          }
        }
      }
    }

    _dynScratch.length = 0;
    if (dynamics.size > 0) {
      dynQueryStamp++;
      if (dynQueryStamp >= 0x7fffffff) {
        for (const t of dynamics.values()) t._qStamp = 0;
        dynQueryStamp = 1;
      }
      const dcx0 = Math.floor((x - q - 1) / DYN_INDEX_CELL);
      const dcx1 = Math.floor((x + q + 1) / DYN_INDEX_CELL);
      const dcz0 = Math.floor((z - q - 1) / DYN_INDEX_CELL);
      const dcz1 = Math.floor((z + q + 1) / DYN_INDEX_CELL);
      for (let dcx = dcx0; dcx <= dcx1; dcx++) {
        for (let dcz = dcz0; dcz <= dcz1; dcz++) {
          const list = dynGrid.get(chunkKey(dcx, dcz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const t = list[i];
            if (t._qStamp === dynQueryStamp) continue;
            t._qStamp = dynQueryStamp;
            if (t.cells === 0) continue;
            if (x + q < t.minX - 1 || x - q > t.maxX + 1 || z + q < t.minZ - 1 || z - q > t.maxZ + 1) continue;
            _dynScratch.push(t);
          }
        }
      }
    }
    const dynLen = _dynScratch.length;

    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = (ix + 0.5) * CELL - x;
      const dx2 = dx * dx;
      const cx = singleChunk ? cx0 : Math.floor(ix / CHUNK_CELLS);
      for (let iz = iz0; iz <= iz1; iz++) {
        const dz = (iz + 0.5) * CELL - z;
        if (dx2 + dz * dz > q2) continue;
        if (singleChunk) {
          if (singleGrid && singleGrid.hit(ix, iz, a, b)) return true;
        } else {
          const cz = Math.floor(iz / CHUNK_CELLS);
          const ac = activeChunks.get(chunkKey(cx, cz));
          if (ac && ac.grid.hit(ix, iz, a, b)) return true;
        }
        if (dynLen > 0) {
          for (let i = 0; i < dynLen; i++) {
            if (_dynScratch[i].hit(ix, iz, a, b)) return true;
          }
        }
      }
    }
    return false;
  }

  function computeProgress() {
    if (activeQueueCount === 0) return 1;
    let total = 0;
    let done = 0;
    for (const ac of activeChunks.values()) {
      total += ac.totalTris;
      done += ac.doneTris;
    }
    if (total <= 0) return activeQueueCount === 0 ? 1 : 0;
    return Math.min(1, done / total);
  }

  /**
   * 仅供开发者调试可视化使用的只读查询：返回以 (cx, cz) 为圆心、radius 半径内的所有障碍体素柱。
   * 未调用时 0 内存/0 CPU 消耗。
   */
  function getDebugSpans(cx, cz, radius = 24, maxSpans = 2400) {
    const out = [];
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
      return { cellSize: CELL, spans: out, truncated: false };
    }
    const r = Math.max(2, Math.min(90, Number(radius) || 24));
    const cap = Math.max(100, Math.min(8000, Number(maxSpans) || 2400));
    const r2 = r * r;
    const ix0 = Math.floor((cx - r) * INV);
    const ix1 = Math.ceil((cx + r) * INV);
    const iz0 = Math.floor((cz - r) * INV);
    const iz1 = Math.ceil((cz + r) * INV);

    const nearbyDyn = [];
    if (dynamics.size > 0) {
      for (const t of dynamics.values()) {
        if (t.cells === 0) continue;
        if (cx + r < t.minX - 1 || cx - r > t.maxX + 1 || cz + r < t.minZ - 1 || cz - r > t.maxZ + 1) continue;
        nearbyDyn.push(t);
      }
    }

    let truncated = false;
    function collectFromGrid(grid, isDynamic) {
      const tx0 = ix0 >> 5;
      const tx1 = ix1 >> 5;
      const tz0 = iz0 >> 5;
      const tz1 = iz1 >> 5;
      const P = grid.pool;
      for (let tx = tx0; tx <= tx1; tx++) {
        for (let tz = tz0; tz <= tz1; tz++) {
          const tk = (tx + 32768) * 65536 + (tz + 32768);
          const tile = grid.tiles.get(tk);
          if (!tile) continue;
          const baseIx = tx << 5;
          const baseIz = tz << 5;
          const lx0 = Math.max(0, ix0 - baseIx);
          const lx1 = Math.min(31, ix1 - baseIx);
          const lz0 = Math.max(0, iz0 - baseIz);
          const lz1 = Math.min(31, iz1 - baseIz);
          for (let lz = lz0; lz <= lz1; lz++) {
            const wiz = baseIz + lz;
            const wz = (wiz + 0.5) * CELL;
            const dz = wz - cz;
            const dz2 = dz * dz;
            if (dz2 > r2) continue;
            const row = lz << 5;
            for (let lx = lx0; lx <= lx1; lx++) {
              const head = tile[lx | row];
              if (!head) continue;
              const wix = baseIx + lx;
              const wx = (wix + 0.5) * CELL;
              const dx = wx - cx;
              if (dx * dx + dz2 > r2) continue;
              for (let k = head; k; k = P[k * 3 + 2]) {
                if (out.length >= cap) {
                  truncated = true;
                  return;
                }
                out.push({
                  x: wx,
                  z: wz,
                  y0: P[k * 3] * 0.01,
                  y1: P[k * 3 + 1] * 0.01,
                  dynamic: isDynamic,
                });
              }
            }
          }
        }
      }
    }

    const cMinX = Math.floor(ix0 / CHUNK_CELLS);
    const cMaxX = Math.floor(ix1 / CHUNK_CELLS);
    const cMinZ = Math.floor(iz0 / CHUNK_CELLS);
    const cMaxZ = Math.floor(iz1 / CHUNK_CELLS);
    for (let chx = cMinX; chx <= cMaxX && !truncated; chx++) {
      for (let chz = cMinZ; chz <= cMaxZ && !truncated; chz++) {
        const ac = activeChunks.get(chunkKey(chx, chz));
        if (ac && ac.grid && ac.grid.cells > 0) {
          collectFromGrid(ac.grid, false);
        }
      }
    }
    for (let i = 0; i < nearbyDyn.length && !truncated; i++) {
      collectFromGrid(nearbyDyn[i], true);
    }

    return { cellSize: CELL, spans: out, truncated };
  }

  return {
    addStaticLayer,
    addStaticMesh,
    addDynamicSource,
    removeDynamicSource,
    warmAround,
    blockedAt,
    work,
    getDebugSpans,
    get progress() {
      return computeProgress();
    },
    get busy() {
      return activeQueueCount > 0;
    },
    get stats() {
      let staticBytes = 0;
      let staticCells = 0;
      for (const ac of activeChunks.values()) {
        staticBytes += ac.grid.bytes;
        staticCells += ac.grid.cells;
      }
      let dynBytes = 0;
      for (const t of dynamics.values()) dynBytes += t.bytes;
      return {
        staticCells,
        staticMB: +(staticBytes / 1e6).toFixed(1),
        dynamicMB: +(dynBytes / 1e6).toFixed(1),
        dynamicSources: dynamics.size,
        activeChunks: activeChunks.size,
        totalChunks: chunkEntries.size,
        queue: activeQueueCount,
        progress: +computeProgress().toFixed(3),
      };
    },
  };
}
