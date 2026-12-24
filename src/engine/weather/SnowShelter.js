import * as THREE from 'three';
import { underLiudongRoof } from '../../map/landmarks/liudong/LiudongPlan.js';
import { sampleWenchangUnderpass } from '../../map/layers/WenchangUnderpass.js';

// World-space top surfaces. Red is the highest hard cover, green a permeable tree crown.
// The back buffer is never sampled until the entire neighbourhood is ready.
const WIDTH = 192,
  SIZE = 512,
  CELL = WIDTH / SIZE,
  EMPTY = -2048;
const REBUILD_DISTANCE = 18,
  SNAP = 24;
const STREET = 'StreetChunkStreamer';
const STRUCTURES = [
  'LandmarksLayer',
  'UrbanDistrictsLayer',
  'PublicSchoolsLayer',
  'LiuzhouMixCLayer',
  'ViaductAndCreekBridgeLayer',
  'CrossRiverBridgesLayer',
  'SkyMonorailLayer',
  'BauhiniaBlossomLayer',
];
const ROAD_TOP = /Overhead|GantryOverheads|Wenchang.*Cap/;
const tree = /Crowns?|_Inst_canopy|BauhiniaCanopy|TreesLeavesNear|TreeFoliage|ForestCanopy/;
const decor =
  /Signage|Neon|Lettering|Lamp|Markings?|Cables?|Railing|Barrier|Lights?|Balustrade|Trunks?|Branches|Foliage|FallenPetals|WaterSurface|Plinth|Flower|Hardware|Laundry|Linen|FacadeTrim|CurtainWalls|Showcases|Flags?|Banners?|Billboard/i;
const streetStructure = /BusShelterFrames|PavilionRoof|Awning|Canopy|Pergola|KioskRoof|StreetLife_StreetKiosks/;
const sceneStructure = /^(GoldenAxisMicroLandmarks|NightMarketRingToss|StreetBoardGamesSystem)$/;

// Walking bounds end inside the walls. Expand to the exterior glass once and use
// the same bounds for both the CPU probes and GPU flakes. The salon has an open deck.
function roomVolumes(zones) {
  const volumes = [];
  for (const zone of zones) {
    const b = zone.bounds;
    const salon = zone.id === 'prop-fengqing_yacht_cabin';
    if (!b || (!salon && zone.forceFirstPerson === false)) continue;
    let maxZ = b.maxZ + 0.65;
    if (salon) maxZ = (b.minZ + b.maxZ) * 0.5 + 0.97;
    if (zone.id === 'player-apartment') maxZ = b.maxZ + 0.93;
    volumes.push({
      minX: b.minX - 0.65,
      maxX: b.maxX + 0.65,
      minY: b.minY - 0.3,
      maxY: b.maxY + 0.42,
      minZ: b.minZ - 0.65,
      maxZ,
    });
  }
  return volumes;
}

// Both baked and worker-generated cities publish the final contour list. Copy coordinates
// before the map discards that bootstrap data. Do not retain the building records or geometry.
function snapshotRoofs(list = []) {
  let length = 0;
  for (const b of list) if (b.ring?.length >= 3) length += 6 + b.ring.length * 2;
  const packed = new Float32Array(length);
  let p = 0;
  for (const b of list) {
    if (!(b.ring?.length >= 3)) continue;
    const start = p;
    p += 6;
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (const point of b.ring) {
      const x = point[0],
        z = point[1];
      packed[p++] = x;
      packed[p++] = z;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    packed[start] = p;
    packed[start + 1] = b.roofY;
    packed[start + 2] = minX;
    packed[start + 3] = minZ;
    packed[start + 4] = maxX;
    packed[start + 5] = maxZ;
  }
  return packed;
}

export function createSnowShelter({ engine, mapCtx, indoorManager, uniforms }) {
  const packed = snapshotRoofs(mapCtx.renderedBuildingsForNightLights);
  // Only these few road meshes contain shelters. Other static road buffers can still be released.
  const roads = engine.layers.get('RoadNetworkLayer');
  const roadTops = new Set();
  function rememberTop(n) {
    if (!n.isMesh || !ROAD_TOP.test(n.name)) return false;
    n.userData.cpuReleaseMode = 'attrsOnly';
    roadTops.add(n);
    return true;
  }
  roads?.traverse(rememberTop);

  const stats = {
    ready: false,
    version: 0,
    roofBytes: packed.byteLength,
    rebuilds: 0,
    lastMs: 0,
    sliceMs: 0,
    maxSliceMs: 0,
    triangles: 0,
    structures: 0,
    missing: 0,
  };
  let texture,
    back,
    x0 = 0,
    z0 = 0,
    targetX,
    targetZ,
    active,
    ms,
    dirty = true;
  let hard,
    soft,
    indexJob,
    indexRevision = 0,
    roomAge = 0,
    rooms = [];
  let scroll = false,
    oldLeft,
    oldTop,
    oldRight,
    oldBottom;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  const box = new THREE.Box3(),
    world = new THREE.Matrix4(),
    inst = new THREE.Matrix4();
  const mat = new THREE.Matrix4();
  const unsubscribe = indoorManager?.onZoneChange?.(() => {
    roomAge = 0;
  });
  const streetLayer = engine.layers.get(STREET);
  const root = streetLayer?.getObjectByName('StreamedStreetChunks') || streetLayer;
  // childadded does not bubble. Listen on the actual tile mount, not its parent.
  const lateRoofs = [];
  function markDirty() {
    dirty = true;
    stats.settled = false;
  }
  function onStreetAdd({ child }) {
    markDirty();
    if (!texture || !hard) return;
    // Cover the new shelters immediately while the fine, time-sliced raster finishes.
    // This only inspects the arriving chunk, typically a handful of small canopies.
    const entries = [];
    const additions = indexNodes([child], STREET, entries, []);
    while (!additions.next().done) {
      /* exhaust this chunk only */
    }
    for (const { minX, minZ, maxX, maxZ, maxY } of entries) {
      const roof = { minX, minZ, maxX, maxZ, maxY };
      if (active) lateRoofs.push(roof);
      if (stats.ready && stamp(roof, texture.image.data, x0, z0)) texture.needsUpdate = true;
    }
  }
  function onRoadAdd({ child }) {
    if (rememberTop(child)) markDirty();
  }
  function onRoadRemove({ child }) {
    if (roadTops.delete(child)) markDirty();
  }
  root?.addEventListener('childadded', onStreetAdd);
  root?.addEventListener('childremoved', markDirty);
  roads?.addEventListener('childadded', onRoadAdd);
  roads?.addEventListener('childremoved', onRoadRemove);

  function invalidate() {
    indexRevision++;
    lateRoofs.length = 0;
    indexJob = hard = soft = active = null;
    dirty = true;
    roomAge = 0;
  }

  // Build this compact index only during snow. The scene can have millions of triangles
  // but bounds reject distant meshes before any position/index reads.
  function* indexNodes(objects, key, solid, leaves) {
    let n = 0;
    const stack = objects.slice();
    while (stack.length) {
      const o = stack.pop();
      if (++n % 96 === 0) yield;
      if (o.children?.length) stack.push(...o.children);
      if (!o.isMesh || o.isSkinnedMesh || o.material?.isShaderMaterial) continue;
      const name = o.name;
      if (key === 'SkyMonorailLayer' && !/^Monorail(?:Station(?:PlatformDeck|Canopy)|Track_Chunk)/.test(name))
        continue;
      if (key === 'RoadNetworkLayer' && !ROAD_TOP.test(name)) continue;
      if (key === 'ViaductAndCreekBridgeLayer' && !/Deck|Slab|Sidewalk|Girder|CreekBridge/.test(name)) continue;
      // The roof, trim and furniture of each streamed shop get merged by material.
      // Its 8 cm plinth survives batching, with the shop's exact heading and footprint.
      const cornerShop = key === STREET && name === 'ShopBasePlinth';
      const leaf = o.isInstancedMesh && tree.test(name) && !name.includes('Branch');
      if (!leaf) {
        if (key === 'BauhiniaBlossomLayer' || (key === STREET && !cornerShop && !streetStructure.test(name)))
          continue;
        if ((!cornerShop && decor.test(name)) || o.material?.isMeshBasicMaterial || o.material?.alphaTest > 0.1)
          continue;
        if (o.isInstancedMesh && !streetStructure.test(name) && !/Roof|Shelter|Booth|Shade/.test(name)) continue;
        if (!o.geometry?.attributes?.position?.array?.length) {
          stats.missing++;
          continue;
        }
      }
      const g = o.geometry;
      if (!g.boundingBox && g.attributes.position?.array?.length) g.computeBoundingBox();
      if (!g.boundingBox) continue;
      o.updateWorldMatrix(true, false);
      const count = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < count; i++) {
        if (i && !(i % 256)) yield;
        if (o.isInstancedMesh) {
          o.getMatrixAt(i, inst);
          world.multiplyMatrices(o.matrixWorld, inst);
        } else if (cornerShop) {
          // Raise the plinth to the 3.70 m roof line without touching the scene object.
          world.multiplyMatrices(o.matrixWorld, inst.makeTranslation(0, 3.7 - 0.08, 0));
        } else world.copy(o.matrixWorld);
        box.copy(g.boundingBox).applyMatrix4(world);
        const { min, max } = box;
        if (max.x - min.x < 0.21 || max.z - min.z < 0.21) continue;
        if (leaf) {
          leaves.push(
            (min.x + max.x) / 2,
            (min.z + max.z) / 2,
            max.y,
            Math.min(max.x - min.x, max.z - min.z) * 0.38
          );
        } else {
          solid.push({
            g,
            matrix: o.isInstancedMesh || cornerShop ? world.clone() : o.matrixWorld,
            minX: min.x,
            minZ: min.z,
            maxX: max.x,
            maxZ: max.z,
            maxY: max.y,
          });
        }
      }
    }
  }

  function* buildIndex() {
    const meshes = [],
      crowns = [];
    stats.missing = 0;
    for (const key of STRUCTURES) {
      const layer = engine.layers.get(key);
      if (layer) yield* indexNodes([layer], key, meshes, crowns);
    }
    yield* indexNodes(
      engine.scene.children.filter((o) => sceneStructure.test(o.name)),
      '',
      meshes,
      crowns
    );
    hard = meshes;
    soft = new Float32Array(crowns);
    stats.structures = hard.length;
  }

  const px = (x) => (x - targetX) / CELL - 0.5;
  const pz = (z) => (z - targetZ) / CELL - 0.5;
  const lo = (v) => Math.max(0, Math.ceil(v));
  const hi = (v) => Math.min(SIZE - 1, Math.floor(v));

  function stamp(roof, data, left, top) {
    const x1 = lo((roof.minX - left) / CELL - 1),
      x2 = hi((roof.maxX - left) / CELL);
    const z1 = lo((roof.minZ - top) / CELL - 1),
      z2 = hi((roof.maxZ - top) / CELL);
    if (x1 > x2 || z1 > z2) return false;
    for (let z = z1; z <= z2; z++) {
      let offset = (z * SIZE + x1) * 2;
      for (let x = x1; x <= x2; x++, offset += 2) data[offset] = Math.max(data[offset], roof.maxY);
    }
    return true;
  }

  // Conservative half-cell padding seals thin seams between deck and parapet triangles.
  function triangle(a, b, c) {
    const ax = px(a.x),
      bx = px(b.x),
      cx = px(c.x);
    const az = pz(a.z),
      bz = pz(b.z),
      cz = pz(c.z);
    const ux = bx - ax,
      uz = bz - az,
      vx = cx - ax,
      vz = cz - az;
    const area = ux * vz - uz * vx;
    if (Math.abs(area) < 0.075) return;
    const x1 = lo(Math.min(ax, bx, cx) - 0.5),
      x2 = hi(Math.max(ax, bx, cx) + 0.5);
    if (x1 > x2) return;
    const z1 = lo(Math.min(az, bz, cz) - 0.5),
      z2 = hi(Math.max(az, bz, cz) + 0.5);
    if (z1 > z2 || (scroll && x1 >= oldLeft && x2 < oldRight && z1 >= oldTop && z2 < oldBottom)) return;
    const inv = 1 / area,
      pad = 0.48 * Math.abs(inv);
    const e1 = -pad * (Math.abs(vx) + Math.abs(vz)),
      e2 = -pad * (Math.abs(ux) + Math.abs(uz));
    const e3 = 1 + pad * (Math.abs(vx - ux) + Math.abs(vz - uz));
    const minY = Math.min(a.y, b.y, c.y),
      maxY = Math.max(a.y, b.y, c.y);
    const dy1 = b.y - a.y,
      dy2 = c.y - a.y;
    for (let z = z1; z <= z2; z++) {
      let s = ((x1 - ax) * vz - (z - az) * vx) * inv;
      let t = ((z - az) * ux - (x1 - ax) * uz) * inv;
      let offset = (z * SIZE + x1) * 2;
      for (let x = x1; x <= x2; x++, offset += 2, s += vz * inv, t -= uz * inv) {
        if (s < e1 || t < e2 || s + t > e3) continue;
        const y = Math.min(maxY, Math.max(minY, a.y + s * dy1 + t * dy2));
        if (y > back[offset]) back[offset] = y;
      }
    }
  }

  function* rasterMeshes(list) {
    let i = 0;
    for (const entry of list) {
      if (++i % 512 === 0) yield;
      if (
        entry.minX > targetX + WIDTH ||
        entry.maxX < targetX ||
        entry.minZ > targetZ + WIDTH ||
        entry.maxZ < targetZ
      )
        continue;
      if (
        scroll &&
        entry.minX > x0 + 0.4 &&
        entry.maxX < x0 + WIDTH - 0.4 &&
        entry.minZ > z0 + 0.4 &&
        entry.maxZ < z0 + WIDTH - 0.4
      )
        continue;
      const { g, matrix } = entry;
      const pos = g.attributes.position,
        idx = g.index?.array;
      if (!pos?.array?.length || (idx && !idx.length)) continue;
      const end = Math.min(idx ? idx.length : pos.count, g.drawRange.start + g.drawRange.count);
      mat.copy(matrix);
      for (let j = g.drawRange.start; j + 2 < end; j += 3) {
        if (++stats.triangles % 1024 === 0) yield;
        a.fromBufferAttribute(pos, idx ? idx[j] : j).applyMatrix4(mat);
        b.fromBufferAttribute(pos, idx ? idx[j + 1] : j + 1).applyMatrix4(mat);
        c.fromBufferAttribute(pos, idx ? idx[j + 2] : j + 2).applyMatrix4(mat);
        triangle(a, b, c);
      }
    }
  }

  function* rasterBuildings() {
    const cuts = [];
    let n = 0;
    for (let p = 0; p < packed.length; p = packed[p]) {
      if (++n % 256 === 0) yield;
      if (
        packed[p + 2] > targetX + WIDTH ||
        packed[p + 4] < targetX ||
        packed[p + 3] > targetZ + WIDTH ||
        packed[p + 5] < targetZ
      )
        continue;
      const y = packed[p + 1];
      const end = packed[p];
      const last = hi(pz(packed[p + 5]));
      for (let z = lo(pz(packed[p + 3])); z <= last; z++) {
        cuts.length = 0;
        const fz = targetZ + (z + 0.5) * CELL;
        for (let i = p + 6, j = end - 2; i < end; j = i, i += 2) {
          const za = packed[i + 1],
            zb = packed[j + 1];
          if (za > fz !== zb > fz) cuts.push(px(packed[i] + ((packed[j] - packed[i]) * (fz - za)) / (zb - za)));
        }
        if (cuts.length > 2) cuts.sort((a, b) => a - b);
        for (let j = 0; j + 1 < cuts.length; j += 2) {
          const right = hi(cuts[j + 1] + 0.5);
          for (let x = lo(cuts[j] - 0.5); x <= right; x++) {
            const index = (z * SIZE + x) * 2;
            if (back[index] < y) back[index] = y;
          }
        }
      }
    }
  }

  function* rasterCrowns(list) {
    for (let i = 0; i < list.length; i += 4) {
      if (i && !(i % 4096)) yield;
      const x = px(list[i]),
        z = pz(list[i + 1]),
        r = Math.min(12, list[i + 3]) / CELL;
      if (x + r < 0 || x - r >= SIZE || z + r < 0 || z - r >= SIZE) continue;
      for (let v = lo(z - r); v <= hi(z + r); v++) {
        for (let u = lo(x - r); u <= hi(x + r); u++) {
          const q = ((u - x) ** 2 + (v - z) ** 2) / (r * r);
          if (q >= 1) continue;
          const idx = (v * SIZE + u) * 2 + 1;
          // Preserve the projected crown height and a separate, feathered density.
          back[idx] = Math.max(back[idx], Math.floor(list[i + 2]) + 0.9 * (1 - q * q));
        }
      }
    }
  }

  function* rasterTunnel() {
    if (targetX > 2466 || targetX + WIDTH < 2341 || targetZ > -1060 || targetZ + WIDTH < -1100) return;
    for (let x = lo(px(2341)); x <= hi(px(2466)); x++) {
      if (!(x % 8)) yield;
      const wx = targetX + (x + 0.5) * CELL;
      for (let z = lo(pz(-1100)); z <= hi(pz(-1060)); z++) {
        const hit = sampleWenchangUnderpass(wx, targetZ + (z + 0.5) * CELL, mapCtx, -100);
        if (hit?.isCoveredTunnel) {
          // The walkable sample stops 26 cm inside the walls. Cover that gap plus a
          // possible cell on both edges and the radius of a wind-stretched billboard.
          // This apron lies in solid ground, never across the open portal at either end.
          for (let row = Math.max(0, z - 4); row <= Math.min(SIZE - 1, z + 4); row++) {
            const idx = (row * SIZE + x) * 2;
            // Clip at the upper face. A far, elongated flake centred within the 55 cm
            // slab can project part of its quad below the ceiling even with depth testing.
            back[idx] = Math.max(back[idx], hit.terrainY);
          }
        }
      }
    }
  }

  function* refresh() {
    back.fill(EMPTY);
    if (scroll) {
      // An exact integer cell shift reuses the overlap. Never resample, so parked cameras
      // and backtracking traversals have identical edges to a fresh raster.
      const dx = Math.round((x0 - targetX) / CELL),
        dz = Math.round((z0 - targetZ) / CELL);
      oldLeft = Math.max(0, dx);
      oldRight = Math.min(SIZE, SIZE + dx);
      oldTop = Math.max(0, dz);
      oldBottom = Math.min(SIZE, SIZE + dz);
      const prev = texture.image.data;
      for (let z = oldTop; z < oldBottom; z++) {
        const src = ((z - dz) * SIZE + oldLeft - dx) * 2;
        back.set(prev.subarray(src, src + 2 * (oldRight - oldLeft)), (z * SIZE + oldLeft) * 2);
      }
    }
    const street = [],
      leaves = [];
    lateRoofs.length = 0;
    if (root) yield* indexNodes([root], STREET, street, leaves);
    if (roadTops.size) yield* indexNodes([...roadTops], 'RoadNetworkLayer', street, leaves);
    yield* rasterBuildings();
    yield* rasterMeshes(hard);
    yield* rasterMeshes(street);
    yield* rasterTunnel();
    yield* rasterCrowns(soft);
    yield* rasterCrowns(leaves);
    for (const roof of lateRoofs) stamp(roof, back, targetX, targetZ);
    lateRoofs.length = 0;
    const next = texture.image.data;
    texture.image.data = back;
    back = next;
    x0 = targetX;
    z0 = targetZ;
    texture.needsUpdate = true;
    uniforms.uLzShelter.value = texture;
    uniforms.uLzBounds.value.set(x0, z0, 1 / WIDTH, 1);
    stats.rebuilds++;
    stats.version = indexRevision;
  }

  function update(camera, dt, budgetMs = 0.95) {
    const start = performance.now();
    roomAge -= dt;
    if (roomAge <= 0) {
      rooms = roomVolumes(indoorManager?.listZones() || []);
      roomAge = 0.5;
    }
    if (!texture) {
      const makeBuffer = () => new Float32Array(SIZE * SIZE * 2);
      back = makeBuffer();
      texture = new THREE.DataTexture(makeBuffer(), SIZE, SIZE, THREE.RGFormat, THREE.FloatType);
      texture.name = 'LiuzhouSnowShelter';
      texture.magFilter = texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      dirty = true;
    }
    const gap = (x, z) => Math.max(Math.abs(camera.x - x - WIDTH * 0.5), Math.abs(camera.z - z - WIDTH * 0.5));
    const valid = () => !!uniforms.uLzBounds.value.w && gap(x0, z0) < WIDTH * 0.45;
    if (active && gap(targetX, targetZ) > WIDTH * 0.4) {
      active = null;
      dirty = true;
    }
    if (!hard) {
      indexJob ??= buildIndex();
      do {
        if (indexJob.next().done) {
          indexJob = null;
          break;
        }
      } while (performance.now() - start < budgetMs);
    }
    if (hard && !active && (dirty || gap(x0, z0) > REBUILD_DISTANCE)) {
      scroll = !dirty && valid();
      dirty = false;
      targetX = Math.round(camera.x / SNAP) * SNAP - WIDTH * 0.5;
      targetZ = Math.round(camera.z / SNAP) * SNAP - WIDTH * 0.5;
      stats.triangles = 0;
      ms = 0;
      active = refresh();
    }
    while (active && performance.now() - start < budgetMs) {
      if (active.next().done) active = null;
    }
    stats.sliceMs = performance.now() - start;
    stats.maxSliceMs = Math.max(stats.maxSliceMs, stats.sliceMs);
    if (active) ms += stats.sliceMs;
    else if (ms) {
      stats.lastMs = ms + stats.sliceMs;
      ms = 0;
    }
    stats.ready = valid();
    stats.settled = stats.ready && !active && !dirty && !!hard;
    return stats.ready;
  }

  function heightAt(x, z, channel = 0) {
    if (!texture || !uniforms.uLzBounds.value.w) return EMPTY;
    const i = Math.floor((x - x0) / CELL),
      j = Math.floor((z - z0) / CELL);
    if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) return EMPTY;
    return texture.image.data[(j * SIZE + i) * 2 + channel];
  }

  function blocked(x, y, z) {
    if (underLiudongRoof(x, y, z) || y < heightAt(x, z) + 0.04) return true;
    for (const b of rooms) {
      if (x > b.minX && x < b.maxX && y > b.minY && y < b.maxY && z > b.minZ && z < b.maxZ) return true;
    }
    return false;
  }

  function reset() {
    if (!texture) return;
    invalidate();
    texture.dispose();
    back = texture = uniforms.uLzShelter.value = null;
    uniforms.uLzBounds.value.w = 0;
    stats.ready = stats.settled = false;
  }

  function dispose() {
    reset();
    unsubscribe?.();
    root?.removeEventListener('childadded', onStreetAdd);
    root?.removeEventListener('childremoved', markDirty);
    roads?.removeEventListener('childadded', onRoadAdd);
    roads?.removeEventListener('childremoved', onRoadRemove);
    roadTops.clear();
  }
  return { update, reset, invalidate, dispose, blocked, heightAt, stats, getRooms: () => rooms };
}
