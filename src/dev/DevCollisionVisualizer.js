import * as THREE from 'three';
import { classifyObstacleObject } from '../map/physics/MeshObstacleGrid.js';
import { classifyWalkableObject } from '../map/physics/WorldCollision.js';

/**
 * 网上柳州 · 开发者 3D 碰撞可视化 & 射线检查器（DevCollisionVisualizer）
 *
 * 严格遵守碰撞契约：
 * - 所有叠加图元均挂载于 engine.scene 下的独立 DevDebugVisualizerRoot（不通过 engine.addLayer 注册），
 *   且全部显式标注 userData.obstacle = false / walkable = false / skipAnimeOutline = true / isDebugOverlay = true，
 *   绝不参与 MeshObstacleGrid、WorldCollision、StaticMerge、DetailTiler 或 AnimeOutlinePass。
 * - 默认全部关闭且 0 每帧消耗；关闭或 dispose 时完整释放全部 GPU Geometry/Material。
 */

const MAX_VOXEL_INSTANCES = 3200;
const STATIC_VOXEL_COLOR = new THREE.Color(0x00c8ff);
const DYNAMIC_VOXEL_COLOR = new THREE.Color(0xff7a1a);

function tagDebugObject(obj) {
  obj.userData.obstacle = false; // collision-allow-passthrough: developer debug wireframe overlay
  obj.userData.walkable = false;
  obj.userData.skipAnimeOutline = true;
  obj.userData.isDebugOverlay = true;
  obj.frustumCulled = false;
  obj.castShadow = false;
  obj.receiveShadow = false;
  obj.renderOrder = 950;
  return obj;
}

function pushBoxEdges(arr, minX, minY, minZ, maxX, maxY, maxZ) {
  // Bottom 4
  arr.push(
    minX, minY, minZ, maxX, minY, minZ,
    maxX, minY, minZ, maxX, minY, maxZ,
    maxX, minY, maxZ, minX, minY, maxZ,
    minX, minY, maxZ, minX, minY, minZ,
    // Top 4
    minX, maxY, minZ, maxX, maxY, minZ,
    maxX, maxY, minZ, maxX, maxY, maxZ,
    maxX, maxY, maxZ, minX, maxY, maxZ,
    minX, maxY, maxZ, minX, maxY, minZ,
    // Vertical 4
    minX, minY, minZ, minX, maxY, minZ,
    maxX, minY, minZ, maxX, maxY, minZ,
    maxX, minY, maxZ, maxX, maxY, maxZ,
    minX, minY, maxZ, minX, maxY, maxZ
  );
}

function pushObbEdges(arr, cx, cz, halfW, halfL, yaw, y0, y1) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // Local corners: (±halfW, ±halfL) rotated by yaw (heading along +sin, +cos matches PlayerController)
  const wx = cos * halfW;
  const wz = -sin * halfW;
  const lx = sin * halfL;
  const lz = cos * halfL;

  const c0x = cx - wx - lx, c0z = cz - wz - lz;
  const c1x = cx + wx - lx, c1z = cz + wz - lz;
  const c2x = cx + wx + lx, c2z = cz + wz + lz;
  const c3x = cx - wx + lx, c3z = cz - wz + lz;

  // Bottom
  arr.push(
    c0x, y0, c0z, c1x, y0, c1z,
    c1x, y0, c1z, c2x, y0, c2z,
    c2x, y0, c2z, c3x, y0, c3z,
    c3x, y0, c3z, c0x, y0, c0z,
    // Top
    c0x, y1, c0z, c1x, y1, c1z,
    c1x, y1, c1z, c2x, y1, c2z,
    c2x, y1, c2z, c3x, y1, c3z,
    c3x, y1, c3z, c0x, y1, c0z,
    // Vertical
    c0x, y0, c0z, c0x, y1, c0z,
    c1x, y0, c1z, c1x, y1, c1z,
    c2x, y0, c2z, c2x, y1, c2z,
    c3x, y0, c3z, c3x, y1, c3z,
    // Heading indicator on top face
    cx, y1 + 0.05, cz, cx + lx * 1.15, y1 + 0.05, cz + lz * 1.15
  );
}

function pushCircleCylinderEdges(arr, cx, cz, r, y0, y1, segs = 16) {
  let prevX = cx + r;
  let prevZ = cz;
  for (let i = 1; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const nx = cx + Math.cos(a) * r;
    const nz = cz + Math.sin(a) * r;
    arr.push(prevX, y0, prevZ, nx, y0, nz);
    arr.push(prevX, y1, prevZ, nx, y1, nz);
    if (i % 4 === 0) {
      arr.push(nx, y0, nz, nx, y1, nz);
    }
    prevX = nx;
    prevZ = nz;
  }
}

function updateLineSegmentsBuffer(lineObj, positionsArray) {
  const geo = lineObj.geometry;
  const attr = geo.getAttribute('position');
  if (!positionsArray || positionsArray.length === 0) {
    geo.setDrawRange(0, 0);
    lineObj.visible = false;
    return;
  }
  if (!attr || attr.array.length < positionsArray.length) {
    const nextCap = Math.max(positionsArray.length, attr ? attr.array.length * 2 : 1024);
    const buf = new Float32Array(nextCap);
    buf.set(positionsArray);
    geo.setAttribute('position', new THREE.BufferAttribute(buf, 3));
  } else {
    attr.array.set(positionsArray);
    attr.needsUpdate = true;
  }
  geo.setDrawRange(0, positionsArray.length / 3);
  geo.computeBoundingSphere();
  lineObj.visible = true;
}

function makeLineGroup(name, colorHex, opacity = 0.92, depthTest = true) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  geo.setDrawRange(0, 0);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: opacity < 1,
    opacity,
    depthTest,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = name;
  lines.visible = false;
  return tagDebugObject(lines);
}

function isInsideDebugRoot(obj) {
  for (let p = obj; p; p = p.parent) {
    if (p.userData && p.userData.isDebugOverlay) return true;
  }
  return false;
}

function isObjectWorldVisible(obj) {
  for (let p = obj; p; p = p.parent) {
    if (!p.visible) return false;
  }
  return true;
}

function countObjectTriangles(obj) {
  const geo = obj && obj.geometry;
  if (!geo) return 0;
  let baseTris = 0;
  if (geo.index) {
    baseTris = Math.floor(geo.index.count / 3);
  } else if (geo.attributes && geo.attributes.position) {
    baseTris = Math.floor(geo.attributes.position.count / 3);
  }
  if (obj.isInstancedMesh) {
    return baseTris * (obj.count || 0);
  }
  return baseTris;
}

export function createDevCollisionVisualizer({
  engine,
  player,
  collision,
  obstacleGrid,
  indoorManager,
}) {
  const root = new THREE.Group();
  root.name = 'DevDebugVisualizerRoot';
  tagDebugObject(root);
  engine.scene.add(root);

  const state = {
    obstacleGrid: false,
    dynamicOBB: false,
    walls: false,
    indoor: false,
    probe: false,
    radius: 26,
    xray: false,
  };

  // 1. MeshObstacleGrid voxel InstancedMesh
  const voxelGeo = new THREE.BoxGeometry(1, 1, 1);
  const voxelMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const voxelMesh = new THREE.InstancedMesh(voxelGeo, voxelMat, MAX_VOXEL_INSTANCES);
  voxelMesh.name = 'DevObstacleGridVoxels';
  voxelMesh.count = 0;
  voxelMesh.visible = false;
  tagDebugObject(voxelMesh);
  root.add(voxelMesh);

  // 2. Dynamic OBBs & Circles
  const obbLines = makeLineGroup('DevDynamicOBBLines', 0xccf73a, 0.96);
  const circleLines = makeLineGroup('DevDynamicCircleLines', 0xff4d5a, 0.96);
  root.add(obbLines, circleLines);

  // 3. 2D Walls, Gates, Building footprints
  const wallLines = makeLineGroup('DevWallSegLines', 0xff3eb5, 0.92);
  const gateLines = makeLineGroup('DevGateLines', 0xf59e0b, 0.96);
  const bldgLines = makeLineGroup('DevBldg2DLines', 0x3b82f6, 0.72);
  root.add(wallLines, gateLines, bldgLines);

  // 4. Indoor room bounds & furniture AABBs
  const indoorRoomLines = makeLineGroup('DevIndoorRoomLines', 0x00b894, 0.95);
  const indoorObsLines = makeLineGroup('DevIndoorObstacleLines', 0xff4d5a, 0.98);
  root.add(indoorRoomLines, indoorObsLines);

  // 5. Player ground/walkable surface probe
  const probeLines = makeLineGroup('DevSurfaceProbeLines', 0x00e5a8, 0.98, false);
  root.add(probeLines);

  // 6. Raycast Inspector highlight box + hit point sphere
  const inspectBoxLines = makeLineGroup('DevInspectBoxLines', 0xff4d5a, 1.0, false);
  const hitDotGeo = new THREE.SphereGeometry(0.18, 12, 10);
  const hitDotMat = new THREE.MeshBasicMaterial({
    color: 0xff4d5a,
    depthTest: false,
    depthWrite: false,
  });
  const hitDotMesh = new THREE.Mesh(hitDotGeo, hitDotMat);
  hitDotMesh.name = 'DevInspectHitDot';
  hitDotMesh.visible = false;
  tagDebugObject(hitDotMesh);
  root.add(inspectBoxLines, hitDotMesh);

  const _dummy = new THREE.Object3D();
  const _box = new THREE.Box3();
  const _instMat = new THREE.Matrix4();
  const _raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _scratchPos = [];
  const _scratchPos2 = [];
  const _scratchPos3 = [];

  let lastStaticRefreshAt = 0;
  let lastDynRefreshAt = 0;
  let lastAnchorX = Infinity;
  let lastAnchorZ = Infinity;
  let forceDirty = true;
  let lastVoxelStats = { count: 0, truncated: false, radius: state.radius };
  let lastSnapCounts = { obbs: 0, circles: 0, walls: 0, gates: 0, buildings: 0 };
  let lastInspectedRef = null;
  let lastInspectedInfo = null;
  let disposed = false;

  function getAnchor() {
    if (player && player.enabled && player.position) {
      return { x: player.position.x, y: player.position.y, z: player.position.z };
    }
    const t = engine.controls?.target || engine.camera.position;
    return { x: t.x, y: t.y, z: t.z };
  }

  function applyXrayState() {
    const dt = !state.xray;
    voxelMat.depthTest = dt;
    obbLines.material.depthTest = dt;
    circleLines.material.depthTest = dt;
    wallLines.material.depthTest = dt;
    gateLines.material.depthTest = dt;
    bldgLines.material.depthTest = dt;
    indoorRoomLines.material.depthTest = dt;
    indoorObsLines.material.depthTest = dt;
  }

  function refreshObstacleVoxels(anchor) {
    if (!state.obstacleGrid || !obstacleGrid || typeof obstacleGrid.getDebugSpans !== 'function') {
      voxelMesh.visible = false;
      voxelMesh.count = 0;
      lastVoxelStats = { count: 0, truncated: false, radius: state.radius };
      return;
    }
    const res = obstacleGrid.getDebugSpans(anchor.x, anchor.z, state.radius, MAX_VOXEL_INSTANCES);
    const spans = res.spans || [];
    const cell = res.cellSize || 0.35;
    const count = Math.min(spans.length, MAX_VOXEL_INSTANCES);
    for (let i = 0; i < count; i++) {
      const s = spans[i];
      const h = Math.max(0.06, s.y1 - s.y0);
      _dummy.position.set(s.x, s.y0 + h * 0.5, s.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(cell * 0.94, h, cell * 0.94);
      _dummy.updateMatrix();
      voxelMesh.setMatrixAt(i, _dummy.matrix);
      voxelMesh.setColorAt(i, s.dynamic ? DYNAMIC_VOXEL_COLOR : STATIC_VOXEL_COLOR);
    }
    voxelMesh.count = count;
    voxelMesh.instanceMatrix.needsUpdate = true;
    if (voxelMesh.instanceColor) voxelMesh.instanceColor.needsUpdate = true;
    voxelMesh.visible = count > 0;
    lastVoxelStats = { count, truncated: Boolean(res.truncated), radius: state.radius };
  }

  function refreshDynamicAndWalls(anchor, includeStaticWalls) {
    const needDyn = state.dynamicOBB;
    const needWalls = includeStaticWalls && state.walls;
    if (!needDyn && !needWalls) {
      if (!state.dynamicOBB) {
        obbLines.visible = false;
        circleLines.visible = false;
      }
      if (!state.walls) {
        wallLines.visible = false;
        gateLines.visible = false;
        bldgLines.visible = false;
      }
      return;
    }
    if (!collision || typeof collision.getDebugSnapshot !== 'function') return;
    const snap = collision.getDebugSnapshot(anchor.x, anchor.z, Math.max(30, state.radius * 1.6));
    lastSnapCounts = {
      obbs: snap.dynamicOBBs.length,
      circles: snap.dynamicCircles.length,
      walls: snap.walls.length,
      gates: snap.gates.length,
      buildings: snap.buildings.length,
    };

    if (needDyn) {
      _scratchPos.length = 0;
      for (let i = 0; i < snap.dynamicOBBs.length; i++) {
        const o = snap.dynamicOBBs[i];
        const baseY = Number.isFinite(o.yMin) ? o.yMin : (collision.sampleTerrainY?.(o.cx, o.cz) ?? anchor.y);
        const topY = Number.isFinite(o.yMax) ? Math.max(baseY + 0.4, o.yMax) : baseY + 1.85;
        pushObbEdges(_scratchPos, o.cx, o.cz, o.halfW, o.halfL, o.yaw, baseY, topY);
      }
      updateLineSegmentsBuffer(obbLines, _scratchPos);

      _scratchPos2.length = 0;
      for (let i = 0; i < snap.dynamicCircles.length; i++) {
        const c = snap.dynamicCircles[i];
        const baseY = Number.isFinite(c.yMin) ? c.yMin : (collision.sampleTerrainY?.(c.cx, c.cz) ?? anchor.y);
        const topY = Number.isFinite(c.yMax) ? Math.max(baseY + 0.4, c.yMax) : baseY + 1.5;
        pushCircleCylinderEdges(_scratchPos2, c.cx, c.cz, c.r, baseY, topY, 16);
      }
      updateLineSegmentsBuffer(circleLines, _scratchPos2);
    }

    if (needWalls) {
      _scratchPos.length = 0;
      for (let i = 0; i < snap.walls.length; i++) {
        const w = snap.walls[i];
        const ya = (collision.sampleTerrainY?.(w.ax, w.az) ?? anchor.y) + 0.08;
        const yb = (collision.sampleTerrainY?.(w.bx, w.bz) ?? anchor.y) + 0.08;
        const h = w.wallHeight || 2.25;
        _scratchPos.push(
          w.ax, ya, w.az, w.bx, yb, w.bz,
          w.ax, ya + h, w.az, w.bx, yb + h, w.bz,
          w.ax, ya, w.az, w.ax, ya + h, w.az,
          w.bx, yb, w.bz, w.bx, yb + h, w.bz
        );
      }
      updateLineSegmentsBuffer(wallLines, _scratchPos);

      _scratchPos2.length = 0;
      for (let i = 0; i < snap.gates.length; i++) {
        const g = snap.gates[i];
        const yg = (collision.sampleTerrainY?.(g.x, g.z) ?? anchor.y) + 0.1;
        pushCircleCylinderEdges(_scratchPos2, g.x, g.z, 1.4, yg, yg + 2.6, 8);
      }
      updateLineSegmentsBuffer(gateLines, _scratchPos2);

      _scratchPos3.length = 0;
      for (let i = 0; i < snap.buildings.length; i++) {
        const b = snap.buildings[i];
        const coords = b.coords;
        const n = b.n || 0;
        if (!coords || n < 3) continue;
        const by = (collision.sampleTerrainY?.(b.cx, b.cz) ?? anchor.y) + 0.25;
        const ty = Number.isFinite(b.topY) ? Math.min(b.topY, by + 18) : by + 6;
        for (let j = 0; j < n; j++) {
          const jn = (j + 1) % n;
          const x0 = coords[j * 2], z0 = coords[j * 2 + 1];
          const x1 = coords[jn * 2], z1 = coords[jn * 2 + 1];
          _scratchPos3.push(x0, by, z0, x1, by, z1);
          if (j % 2 === 0) {
            _scratchPos3.push(x0, by, z0, x0, ty, z0);
          }
        }
      }
      updateLineSegmentsBuffer(bldgLines, _scratchPos3);
    }
  }

  function refreshIndoorBounds() {
    if (!state.indoor || !indoorManager) {
      indoorRoomLines.visible = false;
      indoorObsLines.visible = false;
      return;
    }
    const zone = indoorManager.getCurrentZone?.();
    const zonesToDraw = zone ? [zone] : (indoorManager.listZones?.() || []);
    _scratchPos.length = 0;
    _scratchPos2.length = 0;
    const anchor = getAnchor();
    for (let zi = 0; zi < zonesToDraw.length; zi++) {
      const z = zonesToDraw[zi];
      const b = z && z.bounds;
      if (!b || !Number.isFinite(b.minX) || !Number.isFinite(b.maxX) || !Number.isFinite(b.minZ) || !Number.isFinite(b.maxZ)) {
        continue;
      }
      if (!zone) {
        const cx = (b.minX + b.maxX) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        if (Math.hypot(cx - anchor.x, cz - anchor.z) > Math.max(45, state.radius * 2)) continue;
      }
      const minY = Number.isFinite(b.minY) ? b.minY : (z.floorY || 0);
      const maxY = Number.isFinite(b.maxY) ? b.maxY : minY + 3.2;
      pushBoxEdges(_scratchPos, b.minX, minY, b.minZ, b.maxX, maxY, b.maxZ);
      const obsList = Array.isArray(b.obstacles) ? b.obstacles : [];
      for (let i = 0; i < obsList.length; i++) {
        const o = obsList[i];
        if (!o || !Number.isFinite(o.minX) || !Number.isFinite(o.maxX)) continue;
        const oy0 = Number.isFinite(o.minY) ? o.minY : minY;
        const oy1 = Number.isFinite(o.maxY) ? o.maxY : minY + 1.4;
        pushBoxEdges(_scratchPos2, o.minX, oy0, o.minZ, o.maxX, oy1, o.maxZ);
      }
    }
    updateLineSegmentsBuffer(indoorRoomLines, _scratchPos);
    updateLineSegmentsBuffer(indoorObsLines, _scratchPos2);
  }

  function refreshSurfaceProbe(anchor) {
    if (!state.probe || !collision) {
      probeLines.visible = false;
      return;
    }
    _scratchPos.length = 0;
    const ty = collision.sampleTerrainY?.(anchor.x, anchor.z);
    const w = collision.sampleWalkableY?.(anchor.x, anchor.z, anchor.y);
    const wy = w && Number.isFinite(w.y) ? w.y : ty;
    // Vertical axis from terrain to player+2.2
    const base = Number.isFinite(ty) ? ty : anchor.y;
    const top = Math.max(base, anchor.y) + 2.1;
    _scratchPos.push(anchor.x, base, anchor.z, anchor.x, top, anchor.z);
    // Crosshair at walkableY
    if (Number.isFinite(wy)) {
      const r = 0.75;
      _scratchPos.push(
        anchor.x - r, wy + 0.05, anchor.z, anchor.x + r, wy + 0.05, anchor.z,
        anchor.x, wy + 0.05, anchor.z - r, anchor.x, wy + 0.05, anchor.z + r
      );
      pushCircleCylinderEdges(_scratchPos, anchor.x, anchor.z, 0.52, wy + 0.04, wy + 0.06, 16);
    }
    // Player body cylinder at current pos
    pushCircleCylinderEdges(_scratchPos, anchor.x, anchor.z, 0.36, anchor.y + 0.05, anchor.y + 1.72, 12);
    updateLineSegmentsBuffer(probeLines, _scratchPos);
  }

  function findLayerName(obj) {
    if (!engine || !engine.layers) return '';
    for (let p = obj; p; p = p.parent) {
      for (const [k, group] of engine.layers.entries()) {
        if (group === p) return k;
      }
    }
    return '';
  }

  function buildAncestorPath(obj) {
    const names = [];
    for (let p = obj; p && p !== engine.scene; p = p.parent) {
      names.push(p.name || p.type || 'Object3D');
    }
    names.reverse();
    return names.join(' > ');
  }

  function highlightInspected(obj, hitPoint, instanceId = null) {
    if (!obj) {
      inspectBoxLines.visible = false;
      hitDotMesh.visible = false;
      return;
    }
    _box.makeEmpty();
    try {
      if (obj.isInstancedMesh && Number.isInteger(instanceId) && instanceId >= 0) {
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        if (obj.geometry.boundingBox) {
          _box.copy(obj.geometry.boundingBox);
          obj.getMatrixAt(instanceId, _instMat);
          _instMat.premultiply(obj.matrixWorld);
          _box.applyMatrix4(_instMat);
        }
      } else {
        _box.setFromObject(obj);
      }
    } catch {
      _box.makeEmpty();
    }
    if (!_box.isEmpty()) {
      _scratchPos.length = 0;
      pushBoxEdges(_scratchPos, _box.min.x, _box.min.y, _box.min.z, _box.max.x, _box.max.y, _box.max.z);
      updateLineSegmentsBuffer(inspectBoxLines, _scratchPos);
    } else {
      inspectBoxLines.visible = false;
    }
    if (hitPoint) {
      hitDotMesh.position.copy(hitPoint);
      hitDotMesh.visible = true;
    } else {
      hitDotMesh.visible = false;
    }
  }

  function inspectRayFromNDC(ndcX, ndcY) {
    _ndc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndc, engine.camera);
    _raycaster.far = 420;
    const rawHits = _raycaster.intersectObjects(engine.scene.children, true);
    let chosen = null;
    for (let i = 0; i < rawHits.length; i++) {
      const h = rawHits[i];
      const o = h.object;
      if (!o || !o.isMesh) continue;
      if (isInsideDebugRoot(o)) continue;
      if (!isObjectWorldVisible(o)) continue;
      if (o.name === 'SkyDome' || /SkyDome|Cloud/i.test(o.name || '')) continue;
      chosen = h;
      break;
    }
    if (!chosen) {
      lastInspectedRef = null;
      lastInspectedInfo = null;
      highlightInspected(null, null);
      return null;
    }
    const obj = chosen.object;
    const instId = Number.isInteger(chosen.instanceId) ? chosen.instanceId : null;
    const pt = chosen.point;
    highlightInspected(obj, pt, instId);

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const ud = obj.userData || {};
    let classifiedObs = null;
    let classifiedWalk = null;
    try {
      classifiedObs = Boolean(classifyObstacleObject(obj));
    } catch {
      classifiedObs = null;
    }
    try {
      classifiedWalk = Boolean(classifyWalkableObject(obj));
    } catch {
      classifiedWalk = null;
    }
    let blockedAtHit = null;
    try {
      if (obstacleGrid && typeof obstacleGrid.blockedAt === 'function') {
        blockedAtHit = Boolean(obstacleGrid.blockedAt(pt.x, pt.z, 0.22, pt.y - 0.15, pt.y + 0.55));
      }
    } catch {
      blockedAtHit = null;
    }
    const size = new THREE.Vector3();
    if (!_box.isEmpty()) _box.getSize(size);

    lastInspectedRef = obj;
    lastInspectedInfo = {
      name: obj.name || '(unnamed)',
      uuid: obj.uuid,
      type: obj.isInstancedMesh ? 'InstancedMesh' : obj.isSkinnedMesh ? 'SkinnedMesh' : obj.type,
      instanceId: instId,
      instanceCount: obj.isInstancedMesh ? obj.count : null,
      visible: Boolean(obj.visible),
      layerName: findLayerName(obj) || '(scene root)',
      ancestorPath: buildAncestorPath(obj),
      hitPoint: {
        x: Number(pt.x.toFixed(2)),
        y: Number(pt.y.toFixed(2)),
        z: Number(pt.z.toFixed(2)),
      },
      distance: Number(chosen.distance.toFixed(2)),
      triangles: countObjectTriangles(obj),
      materialType: mat ? mat.type : 'none',
      materialName: mat && mat.name ? mat.name : '',
      wireframe: Boolean(mat && mat.wireframe),
      userDataFlags: {
        obstacle: typeof ud.obstacle === 'boolean' ? ud.obstacle : undefined,
        walkable: typeof ud.walkable === 'boolean' ? ud.walkable : undefined,
        isThinBarrier: typeof ud.isThinBarrier === 'boolean' ? ud.isThinBarrier : undefined,
        extraObstacle: typeof ud.extraObstacle === 'boolean' ? ud.extraObstacle : undefined,
        tileOf: typeof ud.tileOf === 'string' ? ud.tileOf : undefined,
      },
      classifiedAsObstacle: classifiedObs,
      classifiedAsWalkable: classifiedWalk,
      blockedAtHitPoint: blockedAtHit,
      worldSize: !_box.isEmpty()
        ? {
            x: Number(size.x.toFixed(2)),
            y: Number(size.y.toFixed(2)),
            z: Number(size.z.toFixed(2)),
          }
        : null,
    };
    if (typeof window !== 'undefined') {
      window.$lzInspect = obj;
    }
    return lastInspectedInfo;
  }

  function clearInspection() {
    lastInspectedRef = null;
    lastInspectedInfo = null;
    highlightInspected(null, null);
  }

  function toggleInspectedVisibility() {
    if (!lastInspectedRef) return null;
    lastInspectedRef.visible = !lastInspectedRef.visible;
    if (lastInspectedInfo) lastInspectedInfo.visible = Boolean(lastInspectedRef.visible);
    return lastInspectedRef.visible;
  }

  function setOptions(opts = {}) {
    if (!opts || typeof opts !== 'object') return getState();
    if (typeof opts.obstacleGrid === 'boolean') state.obstacleGrid = opts.obstacleGrid;
    if (typeof opts.dynamicOBB === 'boolean') state.dynamicOBB = opts.dynamicOBB;
    if (typeof opts.walls === 'boolean') state.walls = opts.walls;
    if (typeof opts.indoor === 'boolean') state.indoor = opts.indoor;
    if (typeof opts.probe === 'boolean') state.probe = opts.probe;
    if (typeof opts.xray === 'boolean') {
      state.xray = opts.xray;
      applyXrayState();
    }
    if (Number.isFinite(Number(opts.radius))) {
      state.radius = Math.max(10, Math.min(80, Math.round(Number(opts.radius))));
    }
    forceDirty = true;
    update(true);
    return getState();
  }

  function anyOverlayEnabled() {
    return Boolean(state.obstacleGrid || state.dynamicOBB || state.walls || state.indoor || state.probe);
  }

  function update(force = false) {
    if (disposed) return;
    if (!anyOverlayEnabled() && !force && !forceDirty) return;
    const now = performance.now();
    const anchor = getAnchor();
    const movedSq = (anchor.x - lastAnchorX) ** 2 + (anchor.z - lastAnchorZ) ** 2;

    const doStatic = force || forceDirty || movedSq > 9 || now - lastStaticRefreshAt > 320;
    const doDyn = force || forceDirty || now - lastDynRefreshAt > 85;

    if (doStatic) {
      lastStaticRefreshAt = now;
      lastAnchorX = anchor.x;
      lastAnchorZ = anchor.z;
      refreshObstacleVoxels(anchor);
      refreshIndoorBounds();
    }
    if (doDyn || doStatic) {
      lastDynRefreshAt = now;
      refreshDynamicAndWalls(anchor, doStatic);
    }
    refreshSurfaceProbe(anchor);
    forceDirty = false;
  }

  function getState() {
    return {
      ...state,
      voxelStats: { ...lastVoxelStats },
      counts: { ...lastSnapCounts },
      inspected: lastInspectedInfo ? { ...lastInspectedInfo } : null,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearInspection();
    const meshes = [
      voxelMesh,
      obbLines,
      circleLines,
      wallLines,
      gateLines,
      bldgLines,
      indoorRoomLines,
      indoorObsLines,
      probeLines,
      inspectBoxLines,
      hitDotMesh,
    ];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    }
    if (root.parent) root.parent.remove(root);
  }

  return {
    root,
    setOptions,
    update,
    forceRefresh: () => update(true),
    inspectRayFromNDC,
    clearInspection,
    toggleInspectedVisibility,
    getInspectedInfo: () => lastInspectedInfo,
    getInspectedObject: () => lastInspectedRef,
    getState,
    dispose,
  };
}
