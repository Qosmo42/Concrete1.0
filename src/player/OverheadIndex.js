import * as THREE from 'three';

const SHELTER_EXCLUDE_ROOTS = new Set([
  'PlayerDynamicRoot',
  'Player',
  'PlayerEBike',
  'PlayerNinebot',
  'PlayerAE86',
  'PlayerTaxi',
  'CityLivingTraffic',
  'GhibliSkyAndAtmosphere',
  'GhibliSkyDome',
  'SpringSkyDome',
  'MidnightOtherworldRoot',
  'LiuzhouRainStreaks',
  'LiuzhouAtmosphericMotes',
  'LiuzhouRainGroup',
  'BauhiniaPetals',
  'BauhiniaFallingPetals',
  'BauhiniaBlossomLayer',
  'StreetSakuraPetals',
  'SakuraParticles',
  'StreetChunkStreamer',
  'TerrainAndRiverLayer',
  'ProceduralBuildingsLayer',
  'SculptedTerrain',
  'UrbanParkTerraces',
  'StoneEmbankments',
  'CollectorPlinth',
  'BailiLiujiangWater',
  'BailiLiujiangSurface',
  'RiverBedPlate',
  'InlandPondsSurface',
  'LiuzhouNightLightsLayer',
  'LiuzhouNpcSystem',
  'LiujiangFireworkShowGroup',
  'LiujiangFishingSystem',
  'LiujiangWatercraftSystem',
  'RiverRushCourse',
  'NightMarketRingToss',
  'Basketball3DGameGroup',
  'StreetBoardGamesSystem',
  'StreetSpeedTraps',
  'Day1SpatialGuide',
  'RoadNavLuminousRibbon',
  'StreetPropsSystem',
  'InteractiveGateBarriers',
  'CitySpectacleCollectibles',
  'DevDebugVisualizerRoot',
  'CompanionPetSystemRoot',
  'VenueKeepClearMarkings',
  'MaanshanKarstForest',
  'MaanshanNightGlowAndCabins',
  'DebugInspectorHelpers',
]);

// 地面道路/护栏/标线/桥墩/远景LOD/树冠/窗面招牌等绝不构成真实头顶遮雨或隧道顶棚的静态网格
const SHELTER_SKIP_MESH_RE =
  /^(?:TerrainSurfaceMesh|FlatUrbanParksMesh|PlinthSkirtWall|InlandPondStoneRims|Embankment|MajorRoadCarriageway|MinorRoad|LocalRoad|Sidewalk|RoadMarkings|RoadCurb|RoadShoulder|YufengThinBarriers|YufengDualRibbonAsphaltSeam|ViaductParapetWalls|ViaductMarkings|ViaductConcretePiers|CreekBridgeParapets|BridgeHeadApproachParapets|MonorailPierBases|MonorailCatwalkBrackets)|(?:_(?:FarLOD|Foliage|ShopWindows|SignText|VerticalSigns|RooftopSigns|Outlines))(?:_Tile_-?\d+_-?\d+)?$/;

// 雨伞和隧道镜头共用同一套分帧空间索引，始终排除本地角色和当前第一人称模型。
export function createOverheadIndex({ engine, playerDynamicRoot, group, playerUmbrella, getArmsGroup }) {
  const SHELTER_GRID_CELL = 64.0;
  const INV_SHELTER_GRID_CELL = 1 / SHELTER_GRID_CELL;
  const SHELTER_LARGE_SPAN = 256.0;
  const VERT_TRI_CELL = 16.0;
  const INV_VERT_TRI_CELL = 1 / VERT_TRI_CELL;
  const VERT_TRI_THRESHOLD = 256;
  const VERT_INST_CELL = 24.0;
  const INV_VERT_INST_CELL = 1 / VERT_INST_CELL;
  const VERT_INST_THRESHOLD = 16;
  const VERT_BUILD_BUDGET_MS = 0.9;

  const _shelterRay = new THREE.Raycaster();
  _shelterRay.near = 0.05;
  _shelterRay.far = 26.0;
  const _shelterOrigin = new THREE.Vector3();
  const _shelterUp = new THREE.Vector3(0, 1, 0);
  const _shelterBox = new THREE.Box3();
  const _shelterSphere = new THREE.Sphere();
  const _instTempMat = new THREE.Matrix4();
  const _instWorldMat = new THREE.Matrix4();
  const _instWorldBox = new THREE.Box3();
  const _instProxyMesh = new THREE.Mesh();
  _instProxyMesh.matrixAutoUpdate = false;
  let _shelterGrid = new Map(); // intCellKey -> Array<{ mesh, minX, maxX, minY, maxY, minZ, maxZ, triCount }>
  let _shelterLargeEntries = []; // 跨度 > 256m 的城市级静态结构（高架/云轨/大型地标等）
  let _shelterBuildGrid = new Map();
  let _shelterBuildLarge = [];
  const _shelterBuildStack = [];
  const _shelterTargets = [];
  const _shelterHits = [];
  const _vertTriIndexCache = new WeakMap(); // THREE.Mesh -> VerticalTriIndex
  const _vertInstIndexCache = new WeakMap(); // THREE.InstancedMesh -> VerticalInstIndex
  const _vertQueryOut = { hitY: Infinity, mesh: null, hadPendingBuild: false };
  const _vertBuildBudget = { deadline: 0, exhausted: false };
  let _shelterSceneSig = -1;
  let _shelterGridReady = false;
  let _shelterBuilding = false;

  const _encodeCellKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

  const _isIdentityMat4 = (e) =>
    e[0] === 1 && e[5] === 1 && e[10] === 1 && e[15] === 1 &&
    e[1] === 0 && e[2] === 0 && e[3] === 0 &&
    e[4] === 0 && e[6] === 0 && e[7] === 0 &&
    e[8] === 0 && e[9] === 0 && e[11] === 0 &&
    e[12] === 0 && e[13] === 0 && e[14] === 0;

  const _mat4EqualsSnap = (e, s) => {
    if (!s) return false;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(e[i] - s[i]) > 1e-4) return false;
    }
    return true;
  };

  function _isShelterNodeVisibleInTree(node) {
    let p = node;
    while (p) {
      if (!p.visible) return false;
      p = p.parent;
    }
    return true;
  }

  function _computeShelterSceneSig() {
    const children = engine.scene?.children;
    if (!children) return 0;
    let sig = children.length * 131;
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (!ch) continue;
      const nm = ch.name || '';
      if (nm && SHELTER_EXCLUDE_ROOTS.has(nm)) continue;
      const ch2 = ch.children;
      const len2 = ch2 ? ch2.length : 0;
      sig = (sig * 31 + len2 + 1) | 0;
      // 深入第 3 层（mapRoot 下的流式建筑/街景/地标图层）捕获动态挂载瓦片变化
      for (let j = 0; j < len2; j++) {
        const sub = ch2[j];
        if (!sub) continue;
        const subNm = sub.name || '';
        if (subNm && SHELTER_EXCLUDE_ROOTS.has(subNm)) continue;
        const len3 = sub.children ? sub.children.length : 0;
        sig = (sig * 31 + len3 + 3) | 0;
      }
    }
    return sig;
  }

  function _shouldSkipShelterNode(node) {
    if (!node) return true;
    if (node === playerDynamicRoot || node === group || node === getArmsGroup() || node === playerUmbrella.group) return true;
    if (node.isLight || node.isCamera || node.isPoints || node.isLine || node.isSprite || node.isSkinnedMesh) return true;
    if (node.userData?.skipShelterProbe || node.userData?.isOutline || node.userData?.isAnimeFoliage || node.userData?.isWater) {
      return true;
    }
    const nm = node.name || '';
    if (
      nm &&
      (SHELTER_EXCLUDE_ROOTS.has(nm) ||
        nm.startsWith('Player') ||
        nm.startsWith('RemotePlayer') ||
        nm.startsWith('DriftSmoke') ||
        nm.startsWith('CrashLaunch'))
    ) {
      return true;
    }
    return false;
  }

  function _advanceShelterSpatialIndex(budget) {
    const sig = _computeShelterSceneSig();
    if ((!_shelterGridReady && !_shelterBuilding) || sig !== _shelterSceneSig) {
      _shelterSceneSig = sig;
      _shelterBuilding = true;
      _shelterBuildGrid.clear();
      _shelterBuildLarge.length = 0;
      _shelterBuildStack.length = 0;
      const children = engine.scene?.children;
      if (children) {
        for (let i = children.length - 1; i >= 0; i--) {
          if (children[i]) _shelterBuildStack.push(children[i]);
        }
      }
    }

    if (!_shelterBuilding) return _shelterGridReady;
    if (budget.exhausted) return _shelterGridReady;

    let processed = 0;
    while (_shelterBuildStack.length > 0) {
      const node = _shelterBuildStack.pop();
      processed++;
      if (!_shouldSkipShelterNode(node)) {
        if (node.isMesh && node.geometry) {
          const nm = node.name || '';
          const hasRaycast = typeof node.raycast === 'function' && node.raycast.length > 0;
          if (hasRaycast && !(nm && SHELTER_SKIP_MESH_RE.test(nm))) {
            const mat = Array.isArray(node.material) ? node.material[0] : node.material;
            if (!(mat && mat.transparent && mat.depthWrite === false && mat.opacity < 0.25)) {
              let hasBox = false;
              if (node.isInstancedMesh) {
                if (node.count > 0) {
                  if (node.boundingBox) {
                    _shelterBox.copy(node.boundingBox).applyMatrix4(node.matrixWorld);
                    hasBox = true;
                  } else if (node.boundingSphere) {
                    _shelterSphere.copy(node.boundingSphere).applyMatrix4(node.matrixWorld);
                    const r = _shelterSphere.radius;
                    _shelterBox.min.set(_shelterSphere.center.x - r, _shelterSphere.center.y - r, _shelterSphere.center.z - r);
                    _shelterBox.max.set(_shelterSphere.center.x + r, _shelterSphere.center.y + r, _shelterSphere.center.z + r);
                    hasBox = true;
                  }
                }
              } else {
                if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
                if (node.geometry.boundingBox) {
                  _shelterBox.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
                  hasBox = true;
                }
              }

              if (!(node.isInstancedMesh && node.count <= 0)) {
                const g = node.geometry;
                const posAttr = g.attributes?.position;
                const triCount = g.index
                  ? Math.floor(g.index.count / 3)
                  : posAttr
                    ? Math.floor(posAttr.count / 3)
                    : 0;
                if (triCount > 0) {
                  const entry = {
                    mesh: node,
                    minX: hasBox ? _shelterBox.min.x : -Infinity,
                    maxX: hasBox ? _shelterBox.max.x : Infinity,
                    minY: hasBox ? _shelterBox.min.y : -Infinity,
                    maxY: hasBox ? _shelterBox.max.y : Infinity,
                    minZ: hasBox ? _shelterBox.min.z : -Infinity,
                    maxZ: hasBox ? _shelterBox.max.z : Infinity,
                    triCount,
                  };
                  const finiteBox =
                    hasBox &&
                    Number.isFinite(entry.minX) &&
                    Number.isFinite(entry.maxX) &&
                    Number.isFinite(entry.minY) &&
                    Number.isFinite(entry.maxY) &&
                    Number.isFinite(entry.minZ) &&
                    Number.isFinite(entry.maxZ) &&
                    entry.maxX >= entry.minX &&
                    entry.maxZ >= entry.minZ;
                  const spanX = finiteBox ? entry.maxX - entry.minX : Infinity;
                  const spanZ = finiteBox ? entry.maxZ - entry.minZ : Infinity;
                  if (!finiteBox || spanX > SHELTER_LARGE_SPAN || spanZ > SHELTER_LARGE_SPAN) {
                    _shelterBuildLarge.push(entry);
                  } else {
                    const cx0 = Math.floor(entry.minX * INV_SHELTER_GRID_CELL);
                    const cx1 = Math.floor(entry.maxX * INV_SHELTER_GRID_CELL);
                    const cz0 = Math.floor(entry.minZ * INV_SHELTER_GRID_CELL);
                    const cz1 = Math.floor(entry.maxZ * INV_SHELTER_GRID_CELL);
                    for (let cx = cx0; cx <= cx1; cx++) {
                      for (let cz = cz0; cz <= cz1; cz++) {
                        const k = _encodeCellKey(cx, cz);
                        let bucket = _shelterBuildGrid.get(k);
                        if (!bucket) {
                          bucket = [];
                          _shelterBuildGrid.set(k, bucket);
                        }
                        bucket.push(entry);
                      }
                    }
                  }
                }
              }
            }
          }
        }

        const sub = node.children;
        if (sub && sub.length > 0) {
          for (let i = sub.length - 1; i >= 0; i--) {
            if (sub[i]) _shelterBuildStack.push(sub[i]);
          }
        }
      }

      if ((processed & 63) === 0 && performance.now() >= budget.deadline) {
        budget.exhausted = true;
        return _shelterGridReady;
      }
    }

    // 增量扫描完成，原子切换为活跃空间网格（零冷启动长帧尖刺）
    const oldGrid = _shelterGrid;
    _shelterGrid = _shelterBuildGrid;
    _shelterBuildGrid = oldGrid;
    _shelterBuildGrid.clear();

    const oldLarge = _shelterLargeEntries;
    _shelterLargeEntries = _shelterBuildLarge;
    _shelterBuildLarge = oldLarge;
    _shelterBuildLarge.length = 0;

    _shelterBuilding = false;
    _shelterGridReady = true;
    return true;
  }

  function _getEffectiveVerticalSide(mesh, isId) {
    if (Array.isArray(mesh.material)) return 2; // 多材质保守按 DoubleSide 处理
    const rawSide = mesh.material ? mesh.material.side : 0;
    if (rawSide === 2) return 2;
    if (!isId && mesh.matrixWorld.determinant() < 0) {
      return rawSide === 0 ? 1 : 0;
    }
    return rawSide;
  }

  function _getOrAdvanceVertTriIndex(mesh, budget) {
    const geo = mesh.geometry;
    const posAttr = geo?.attributes?.position;
    if (!posAttr) return null;
    const idxAttr = geo.index;
    const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
    const m = mesh.matrixWorld.elements;
    const isId = _isIdentityMat4(m);
    const side = _getEffectiveVerticalSide(mesh, isId);

    let rec = _vertTriIndexCache.get(mesh);
    if (
      !rec ||
      rec.geoUuid !== geo.uuid ||
      rec.posVersion !== posAttr.version ||
      rec.side !== side ||
      rec.isId !== isId ||
      (!isId && !_mat4EqualsSnap(m, rec.matSnap))
    ) {
      rec = {
        geoUuid: geo.uuid,
        posVersion: posAttr.version,
        side,
        isId,
        matSnap: isId ? null : new Float64Array(m),
        triCount,
        cursor: 0,
        ready: false,
        cells: new Map(),
        oversized: [],
        ovMinY: Infinity,
        ovMaxY: -Infinity,
      };
      _vertTriIndexCache.set(mesh, rec);
    }

    if (rec.ready) return rec;
    if (budget.exhausted) return rec;

    const interleaved = Boolean(posAttr.isInterleavedBufferAttribute);
    const arr = interleaved ? null : posAttr.array;
    const idxArr = idxAttr ? idxAttr.array : null;
    // 防御已被 armStaticCpuBufferRelease 释放为空数组的静态缓冲，避免读出 undefined 导致 NaN 射线结果
    if (
      posAttr._cpuReleased ||
      (!interleaved && (!arr || arr.length === 0)) ||
      (idxAttr && (idxAttr._cpuReleased || !idxArr || idxArr.length === 0))
    ) {
      rec.ready = true;
      rec.cursor = triCount;
      return rec;
    }
    const m0 = m[0], m1 = m[1], m2 = m[2];
    const m4 = m[4], m5 = m[5], m6 = m[6];
    const m8 = m[8], m9 = m[9], m10 = m[10];
    const m12 = m[12], m13 = m[13], m14 = m[14];
    const CHUNK = 1024;

    while (rec.cursor < triCount) {
      const end = Math.min(triCount, rec.cursor + CHUNK);
      for (let t = rec.cursor; t < end; t++) {
        const aIdx = idxArr ? idxArr[t * 3] : t * 3;
        const bIdx = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
        const cIdx = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
        let x0, y0, z0, x1, y1, z1, x2, y2, z2;
        if (interleaved) {
          x0 = posAttr.getX(aIdx); y0 = posAttr.getY(aIdx); z0 = posAttr.getZ(aIdx);
          x1 = posAttr.getX(bIdx); y1 = posAttr.getY(bIdx); z1 = posAttr.getZ(bIdx);
          x2 = posAttr.getX(cIdx); y2 = posAttr.getY(cIdx); z2 = posAttr.getZ(cIdx);
        } else {
          const i0 = aIdx * 3;
          const i1 = bIdx * 3;
          const i2 = cIdx * 3;
          x0 = arr[i0]; y0 = arr[i0 + 1]; z0 = arr[i0 + 2];
          x1 = arr[i1]; y1 = arr[i1 + 1]; z1 = arr[i1 + 2];
          x2 = arr[i2]; y2 = arr[i2 + 1]; z2 = arr[i2 + 2];
        }
        if (!isId) {
          const wx0 = m0 * x0 + m4 * y0 + m8 * z0 + m12;
          const wy0 = m1 * x0 + m5 * y0 + m9 * z0 + m13;
          const wz0 = m2 * x0 + m6 * y0 + m10 * z0 + m14;
          const wx1 = m0 * x1 + m4 * y1 + m8 * z1 + m12;
          const wy1 = m1 * x1 + m5 * y1 + m9 * z1 + m13;
          const wz1 = m2 * x1 + m6 * y1 + m10 * z1 + m14;
          const wx2 = m0 * x2 + m4 * y2 + m8 * z2 + m12;
          const wy2 = m1 * x2 + m5 * y2 + m9 * z2 + m13;
          const wz2 = m2 * x2 + m6 * y2 + m10 * z2 + m14;
          x0 = wx0; y0 = wy0; z0 = wz0;
          x1 = wx1; y1 = wy1; z1 = wz1;
          x2 = wx2; y2 = wy2; z2 = wz2;
        }
        const e1x = x1 - x0;
        const e1y = y1 - y0;
        const e1z = z1 - z0;
        const e2x = x2 - x0;
        const e2y = y2 - y0;
        const e2z = z2 - z0;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const lenSq = nx * nx + ny * ny + nz * nz;
        if (lenSq <= 1e-10) continue;
        // 仅索引非垂直且按 material.side 可被向上射线命中的顶棚/底板三角形（自动过滤全部地面与竖直墙）
        if (ny * ny <= 0.0225 * lenSq) continue;
        if (side === 0 && ny >= 0) continue;
        if (side === 1 && ny <= 0) continue;

        const tMinX = x0 < x1 ? (x0 < x2 ? x0 : x2) : (x1 < x2 ? x1 : x2);
        const tMaxX = x0 > x1 ? (x0 > x2 ? x0 : x2) : (x1 > x2 ? x1 : x2);
        const tMinY = y0 < y1 ? (y0 < y2 ? y0 : y2) : (y1 < y2 ? y1 : y2);
        const tMaxY = y0 > y1 ? (y0 > y2 ? y0 : y2) : (y1 > y2 ? y1 : y2);
        const tMinZ = z0 < z1 ? (z0 < z2 ? z0 : z2) : (z1 < z2 ? z1 : z2);
        const tMaxZ = z0 > z1 ? (z0 > z2 ? z0 : z2) : (z1 > z2 ? z1 : z2);

        const ix0 = Math.floor(tMinX * INV_VERT_TRI_CELL);
        const ix1 = Math.floor(tMaxX * INV_VERT_TRI_CELL);
        const iz0 = Math.floor(tMinZ * INV_VERT_TRI_CELL);
        const iz1 = Math.floor(tMaxZ * INV_VERT_TRI_CELL);
        const spanCells = (ix1 - ix0 + 1) * (iz1 - iz0 + 1);
        if (spanCells > 25) {
          rec.oversized.push(t);
          if (tMinY < rec.ovMinY) rec.ovMinY = tMinY;
          if (tMaxY > rec.ovMaxY) rec.ovMaxY = tMaxY;
        } else {
          for (let ix = ix0; ix <= ix1; ix++) {
            for (let iz = iz0; iz <= iz1; iz++) {
              const key = _encodeCellKey(ix, iz);
              let cell = rec.cells.get(key);
              if (!cell) {
                cell = { tris: [], minY: tMinY, maxY: tMaxY };
                rec.cells.set(key, cell);
              } else {
                if (tMinY < cell.minY) cell.minY = tMinY;
                if (tMaxY > cell.maxY) cell.maxY = tMaxY;
              }
              cell.tris.push(t);
            }
          }
        }
      }
      rec.cursor = end;
      if (rec.cursor < triCount && performance.now() >= budget.deadline) {
        budget.exhausted = true;
        return rec;
      }
    }
    rec.ready = true;
    return rec;
  }

  function _testTriListVertical(tris, geo, isId, m, px, yMin, yMax, pz, bestY) {
    const posAttr = geo.attributes.position;
    const interleaved = Boolean(posAttr.isInterleavedBufferAttribute);
    const arr = interleaved ? null : posAttr.array;
    const idxArr = geo.index ? geo.index.array : null;
    const m0 = m[0], m1 = m[1], m2 = m[2];
    const m4 = m[4], m5 = m[5], m6 = m[6];
    const m8 = m[8], m9 = m[9], m10 = m[10];
    const m12 = m[12], m13 = m[13], m14 = m[14];
    const capY = bestY < yMax ? bestY : yMax;

    for (let k = 0; k < tris.length; k++) {
      const t = tris[k];
      const aIdx = idxArr ? idxArr[t * 3] : t * 3;
      const bIdx = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
      const cIdx = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
      let x0, y0, z0, x1, y1, z1, x2, y2, z2;
      if (interleaved) {
        x0 = posAttr.getX(aIdx); y0 = posAttr.getY(aIdx); z0 = posAttr.getZ(aIdx);
        x1 = posAttr.getX(bIdx); y1 = posAttr.getY(bIdx); z1 = posAttr.getZ(bIdx);
        x2 = posAttr.getX(cIdx); y2 = posAttr.getY(cIdx); z2 = posAttr.getZ(cIdx);
      } else {
        const i0 = aIdx * 3;
        const i1 = bIdx * 3;
        const i2 = cIdx * 3;
        x0 = arr[i0]; y0 = arr[i0 + 1]; z0 = arr[i0 + 2];
        x1 = arr[i1]; y1 = arr[i1 + 1]; z1 = arr[i1 + 2];
        x2 = arr[i2]; y2 = arr[i2 + 1]; z2 = arr[i2 + 2];
      }
      if (!isId) {
        const wx0 = m0 * x0 + m4 * y0 + m8 * z0 + m12;
        const wy0 = m1 * x0 + m5 * y0 + m9 * z0 + m13;
        const wz0 = m2 * x0 + m6 * y0 + m10 * z0 + m14;
        const wx1 = m0 * x1 + m4 * y1 + m8 * z1 + m12;
        const wy1 = m1 * x1 + m5 * y1 + m9 * z1 + m13;
        const wz1 = m2 * x1 + m6 * y1 + m10 * z1 + m14;
        const wx2 = m0 * x2 + m4 * y2 + m8 * z2 + m12;
        const wy2 = m1 * x2 + m5 * y2 + m9 * z2 + m13;
        const wz2 = m2 * x2 + m6 * y2 + m10 * z2 + m14;
        x0 = wx0; y0 = wy0; z0 = wz0;
        x1 = wx1; y1 = wy1; z1 = wz1;
        x2 = wx2; y2 = wy2; z2 = wz2;
      }
      const v0x = x1 - x0;
      const v0z = z1 - z0;
      const v1x = x2 - x0;
      const v1z = z2 - z0;
      const det = v0x * v1z - v0z * v1x;
      if (Math.abs(det) <= 1e-8) continue;
      const dx = px - x0;
      const dz = pz - z0;
      const invDet = 1 / det;
      const u = (dx * v1z - dz * v1x) * invDet;
      if (u < -1e-4 || u > 1.0001) continue;
      const v = (v0x * dz - v0z * dx) * invDet;
      if (v < -1e-4 || u + v > 1.0001) continue;
      const hitY = y0 + u * (y1 - y0) + v * (y2 - y0);
      if (hitY >= yMin && hitY <= capY && hitY < bestY) {
        bestY = hitY;
      }
    }
    return bestY;
  }

  function _getOrAdvanceVertInstIndex(mesh, budget) {
    const geo = mesh.geometry;
    if (!geo) return null;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const baseBox = geo.boundingBox;
    if (!baseBox) return null;
    const count = mesh.count || 0;
    const instVer = mesh.instanceMatrix ? mesh.instanceMatrix.version : 0;
    const m = mesh.matrixWorld.elements;
    const isId = _isIdentityMat4(m);

    let rec = _vertInstIndexCache.get(mesh);
    if (
      !rec ||
      rec.geoUuid !== geo.uuid ||
      rec.count !== count ||
      rec.instVer !== instVer ||
      rec.isId !== isId ||
      (!isId && !_mat4EqualsSnap(m, rec.matSnap))
    ) {
      rec = {
        geoUuid: geo.uuid,
        count,
        instVer,
        isId,
        matSnap: isId ? null : new Float64Array(m),
        cursor: 0,
        ready: false,
        cells: new Map(),
      };
      _vertInstIndexCache.set(mesh, rec);
    }

    if (rec.ready) return rec;
    if (budget.exhausted) return rec;

    const CHUNK = 256;
    while (rec.cursor < count) {
      const end = Math.min(count, rec.cursor + CHUNK);
      for (let i = rec.cursor; i < end; i++) {
        mesh.getMatrixAt(i, _instTempMat);
        if (isId) {
          _instWorldBox.copy(baseBox).applyMatrix4(_instTempMat);
        } else {
          _instWorldMat.multiplyMatrices(mesh.matrixWorld, _instTempMat);
          _instWorldBox.copy(baseBox).applyMatrix4(_instWorldMat);
        }
        const ix0 = Math.floor(_instWorldBox.min.x * INV_VERT_INST_CELL);
        const ix1 = Math.floor(_instWorldBox.max.x * INV_VERT_INST_CELL);
        const iz0 = Math.floor(_instWorldBox.min.z * INV_VERT_INST_CELL);
        const iz1 = Math.floor(_instWorldBox.max.z * INV_VERT_INST_CELL);
        if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > 36) continue;
        const entry = {
          idx: i,
          minX: _instWorldBox.min.x,
          maxX: _instWorldBox.max.x,
          minY: _instWorldBox.min.y,
          maxY: _instWorldBox.max.y,
          minZ: _instWorldBox.min.z,
          maxZ: _instWorldBox.max.z,
        };
        for (let ix = ix0; ix <= ix1; ix++) {
          for (let iz = iz0; iz <= iz1; iz++) {
            const key = _encodeCellKey(ix, iz);
            let list = rec.cells.get(key);
            if (!list) {
              list = [];
              rec.cells.set(key, list);
            }
            list.push(entry);
          }
        }
      }
      rec.cursor = end;
      if (rec.cursor < count && performance.now() >= budget.deadline) {
        budget.exhausted = true;
        return rec;
      }
    }
    rec.ready = true;
    return rec;
  }

  function _queryOverheadVerticalRay(px, yMin, yMax, pz) {
    _vertQueryOut.hitY = Infinity;
    _vertQueryOut.mesh = null;
    _vertQueryOut.hadPendingBuild = false;

    _vertBuildBudget.deadline = performance.now() + VERT_BUILD_BUDGET_MS;
    _vertBuildBudget.exhausted = false;
    const gridReady = _advanceShelterSpatialIndex(_vertBuildBudget);
    if (_shelterBuilding) {
      _vertQueryOut.hadPendingBuild = true;
    }
    if (!gridReady) {
      return _vertQueryOut;
    }

    const cellKey = _encodeCellKey(Math.floor(px * INV_SHELTER_GRID_CELL), Math.floor(pz * INV_SHELTER_GRID_CELL));
    const localList = _shelterGrid.get(cellKey);
    const largeList = _shelterLargeEntries;

    _shelterTargets.length = 0;

    const triCellKey = _encodeCellKey(Math.floor(px * INV_VERT_TRI_CELL), Math.floor(pz * INV_VERT_TRI_CELL));
    const instCellKey = _encodeCellKey(Math.floor(px * INV_VERT_INST_CELL), Math.floor(pz * INV_VERT_INST_CELL));
    let bestY = Infinity;
    let bestMesh = null;

    const processList = (list) => {
      if (!list || list.length === 0) return;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (px < c.minX || px > c.maxX || pz < c.minZ || pz > c.maxZ) continue;
        if (c.maxY < yMin || c.minY > yMax) continue;
        const mesh = c.mesh;
        if (!mesh || !mesh.visible || !mesh.parent || !_isShelterNodeVisibleInTree(mesh)) continue;

        if (mesh.isInstancedMesh) {
          if (mesh.count <= VERT_INST_THRESHOLD) {
            _shelterTargets.push(mesh);
          } else {
            const instRec = _getOrAdvanceVertInstIndex(mesh, _vertBuildBudget);
            if (!instRec || !instRec.ready) {
              _vertQueryOut.hadPendingBuild = true;
              continue;
            }
            const candInsts = instRec.cells.get(instCellKey);
            if (!candInsts || candInsts.length === 0) continue;
            _shelterOrigin.set(px, yMin, pz);
            _shelterRay.camera = engine.camera || null;
            _shelterRay.far = Math.max(0.05, Math.min(yMax, bestY) - yMin);
            _shelterRay.set(_shelterOrigin, _shelterUp);
            _instProxyMesh.geometry = mesh.geometry;
            _instProxyMesh.material = mesh.material;
            for (let j = 0; j < candInsts.length; j++) {
              const ie = candInsts[j];
              if (px < ie.minX || px > ie.maxX || pz < ie.minZ || pz > ie.maxZ) continue;
              if (ie.maxY < yMin || ie.minY > Math.min(yMax, bestY)) continue;
              mesh.getMatrixAt(ie.idx, _instTempMat);
              if (instRec.isId) {
                _instProxyMesh.matrixWorld.copy(_instTempMat);
              } else {
                _instProxyMesh.matrixWorld.multiplyMatrices(mesh.matrixWorld, _instTempMat);
              }
              _shelterHits.length = 0;
              _instProxyMesh.raycast(_shelterRay, _shelterHits);
              for (let h = 0; h < _shelterHits.length; h++) {
                const hy = yMin + _shelterHits[h].distance;
                if (hy >= yMin && hy <= yMax && hy < bestY) {
                  bestY = hy;
                  bestMesh = mesh;
                  _shelterRay.far = Math.max(0.05, bestY - yMin);
                }
              }
            }
          }
        } else if (c.triCount >= VERT_TRI_THRESHOLD) {
          const triRec = _getOrAdvanceVertTriIndex(mesh, _vertBuildBudget);
          if (!triRec || !triRec.ready) {
            _vertQueryOut.hadPendingBuild = true;
            continue;
          }
          const cell = triRec.cells.get(triCellKey);
          const capY = bestY < yMax ? bestY : yMax;
          if (cell && cell.maxY >= yMin && cell.minY <= capY) {
            const hy = _testTriListVertical(
              cell.tris,
              mesh.geometry,
              triRec.isId,
              mesh.matrixWorld.elements,
              px,
              yMin,
              capY,
              pz,
              bestY
            );
            if (hy < bestY) {
              bestY = hy;
              bestMesh = mesh;
            }
          }
          if (triRec.oversized.length > 0 && triRec.ovMaxY >= yMin && triRec.ovMinY <= (bestY < yMax ? bestY : yMax)) {
            const hy = _testTriListVertical(
              triRec.oversized,
              mesh.geometry,
              triRec.isId,
              mesh.matrixWorld.elements,
              px,
              yMin,
              bestY < yMax ? bestY : yMax,
              pz,
              bestY
            );
            if (hy < bestY) {
              bestY = hy;
              bestMesh = mesh;
            }
          }
        } else {
          const pAttr = mesh.geometry?.attributes?.position;
          const iAttr = mesh.geometry?.index;
          const posOk =
            pAttr &&
            !pAttr._cpuReleased &&
            (pAttr.isInterleavedBufferAttribute || (pAttr.array && pAttr.array.length > 0));
          const idxOk = !iAttr || (!iAttr._cpuReleased && iAttr.array && iAttr.array.length > 0);
          if (posOk && idxOk) {
            _shelterTargets.push(mesh);
          }
        }
      }
    };

    processList(localList);
    processList(largeList);

    if (_shelterTargets.length > 0) {
      _shelterOrigin.set(px, yMin, pz);
      _shelterRay.camera = engine.camera || null;
      _shelterRay.far = Math.max(0.05, Math.min(yMax, bestY) - yMin);
      _shelterRay.set(_shelterOrigin, _shelterUp);
      _shelterHits.length = 0;
      _shelterRay.intersectObjects(_shelterTargets, false, _shelterHits);
      if (_shelterHits.length > 0) {
        const hy = yMin + _shelterHits[0].distance;
        if (hy >= yMin && hy <= yMax && hy < bestY) {
          bestY = hy;
          bestMesh = _shelterHits[0].object || null;
        }
      }
      _shelterRay.far = 26.0;
    }

    _vertQueryOut.hitY = bestY;
    _vertQueryOut.mesh = bestMesh;
    return _vertQueryOut;
  }

  function dispose() {
    _shelterGrid.clear();
    _shelterLargeEntries.length = 0;
    _shelterBuildGrid.clear();
    _shelterBuildLarge.length = 0;
    _shelterBuildStack.length = 0;
    _shelterGridReady = false;
    _shelterBuilding = false;
    _shelterSceneSig = -1;
    _shelterTargets.length = 0;
    _shelterHits.length = 0;
    _instProxyMesh.geometry = null;
    _instProxyMesh.material = null;
  }

  return { query: _queryOverheadVerticalRay, dispose };
}
