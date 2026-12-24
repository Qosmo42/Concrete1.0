#!/usr/bin/env node
// 只比较可复现的几何、索引和相机行为。真实 WebGL 帧耗时由 verify:performance 测量。
import assert from 'node:assert/strict';
import { ClayToonMaterialLibrary } from '../src/engine/ClayToonMaterials.js';
import { DISTANT_FOG, DISTANT_ROOMS } from '../src/engine/DistantFacade.js';
import { createDiwangTower } from '../src/map/landmarks/diwang-wuxing/DiwangTower.js';
import { windowActivity } from '../src/game/CityRhythm.js';
import { checkStaticGeometry, checkRoadPages, checkPeakSurface } from './lib/checkStaticGeometry.mjs';
import { checkGeometrySource } from './lib/checkGeometrySource.mjs';
import { checkRiverside } from './lib/checkRiverside.mjs';
import * as THREE from 'three';
import { trafficOccludesView } from '../src/game/TrafficSightline.js';
import { createCreaseEdges } from '../src/engine/CreaseEdges.js';
import { registerBuildingView } from '../src/map/layers/BuildingTiles.js';
import { createDistanceCuller, splitMeshIntoTiles, splitInstancedIntoTiles } from '../src/engine/DetailTiler.js';
import { MapStudioEngine } from '../src/engine/MapStudioEngine.js';
import { createProjectedDetailCuller } from '../src/engine/ProjectedDetailCuller.js';
import { parseQualityTier } from '../src/engine/QualityTier.js';
import { createStaticBoundsIndex } from '../src/map/StaticBoundsIndex.js';
import { pointInStaticRing, pointInRing } from '../src/map/MapBounds.js';
import { finishBuild, finishBuildAsync } from '../src/map/BuildSteps.js';

import { AnimeOutlinePass } from '../src/engine/AnimeOutlinePass.js';
import { createStaticMapMatrices } from '../src/engine/StaticMapMatrices.js';
import { createGroveDetail } from '../src/engine/GroveDetail.js';
import { getAnimeTreeGeometries } from '../src/map/street/AnimeCityFurniture.js';
import { worldChecksum } from '../src/map/BakedWorldSignature.js';
import { computeRoadGeometrySignature } from '../src/map/layers/RoadNetworkLayer.js';
import { createMeshObstacleGrid } from '../src/map/physics/MeshObstacleGrid.js';
import { createIslandView } from '../src/map/landmarks/luobozhou-sunset-bar/DistantIsland.js';

let passed = 0;
function test(label, run) {
  run();
  passed++;
  console.log('[通过]', label);
}

function trafficView(yaw, halfW, halfL, longitudinal, lateral) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const slot = { x: -117, y: -2, z: 432, yaw, fx, fz, spec: { halfW, halfL, height: 1.7 } };
  const nx = longitudinal * fx + lateral * fz;
  const nz = longitudinal * fz - lateral * fx;
  const d = (longitudinal ? halfL : halfW) + 0.322;
  const ray = {
    hasRay: true, hasZone: false,
    camX: slot.x + nx * (d + 5), camY: 0.4, camZ: slot.z + nz * (d + 5),
    tgtX: slot.x + nx * d, tgtY: -0.65, tgtZ: slot.z + nz * d,
  };
  return { slot, ray };
}

test('走到车身前后或两侧时，镜头边距不会让实体车消失', () => {
  for (const [w, l] of [[0.42, 1.04], [0.78, 1.48], [0.88, 2.2], [1.24, 4.35]]) {
    for (let i = 0; i < 8; i++) {
      for (const [front, side] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const { slot, ray } = trafficView(i * Math.PI / 4, w, l, front, side);
        assert.equal(trafficOccludesView(slot, ray), false);
        assert.equal(trafficOccludesView(slot, { ...ray, hasZone: true }), true);
      }
    }
  }
});

test('车辆真的挡在镜头与玩家之间时仍让出视线', () => {
  const { slot, ray } = trafficView(0, 0.88, 2.2, 1, 0);
  assert.equal(trafficOccludesView(slot, { ...ray, camZ: slot.z - 4 }), true);
  assert.equal(trafficOccludesView(slot, { ...ray, tgtZ: slot.z }), true);
  assert.equal(trafficOccludesView(slot, { ...ray, camX: slot.x + 5, camZ: ray.tgtZ }), false);
});

test('停用视线过滤或从高架和旁边经过时保持车流', () => {
  const { slot, ray } = trafficView(0.37, 1.24, 4.35, 0, -1);
  assert.equal(trafficOccludesView(slot, { ...ray, hasZone: true, hasRay: false }), false);
  assert.equal(trafficOccludesView(slot, { ...ray, hasZone: true, camY: 7, tgtY: 7 }), false);
  assert.equal(trafficOccludesView(slot, { ...ray, hasZone: true, camZ: 500, tgtZ: 505 }), false);
});


function interleave(geometry) {
  const pos = geometry.attributes.position;
  const array = new Float32Array(pos.count * 5);
  for (let i = 0; i < pos.count; i++) {
    array.set([pos.getX(i), pos.getY(i), pos.getZ(i)], 5 * i + 1);
  }
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(array, 5), 3, 1));
  return geometry;
}

const terrain = new THREE.PlaneGeometry(5400, 5000, 60, 36).rotateX(-Math.PI / 2);
const points = terrain.attributes.position;
for (let i = 0; i < points.count; i++) points.setY(i, Math.sin(points.getZ(i)) * 3);
const repeated = new THREE.BoxGeometry().toNonIndexed();
repeated.attributes.position.setXYZ(
  0,
  ...new THREE.Vector3().fromBufferAttribute(repeated.attributes.position, 1).toArray()
);
const duplicate = new THREE.BoxGeometry();
duplicate.setIndex([...duplicate.index.array, ...duplicate.index.array]);
for (const [label, geometry] of [
  ['共享顶点', terrain],
  ['非索引', terrain.toNonIndexed()],
  ['球面', new THREE.SphereGeometry(50, 32, 18)],
  ['退化三角形', repeated],
  ['非流形重复面', duplicate],
  ['交错属性', interleave(terrain.clone())],
  ['小网格', new THREE.PlaneGeometry(2, 2)],
  ['圆柱与端盖', new THREE.CylinderGeometry(2, 2, 6, 32)],
]) {
  test(label + '的折痕线逐坐标匹配 Three.js', () => {
    for (const angle of [0, 1, 24, 90, 179]) {
      const actual = createCreaseEdges(geometry, angle);
      const expected = new THREE.EdgesGeometry(geometry, angle);
      assert.deepEqual(actual.attributes.position.array, expected.attributes.position.array);
      assert.equal(actual.parameters.geometry, geometry);
      assert.equal(actual.parameters.thresholdAngle, angle);
      actual.dispose();
      expected.dispose();
    }
  });
}

function verifyTiles(geometry, tileSize, transform) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geometry);
  group.add(mesh);
  mesh.name = 'roads';
  mesh.layers.enable(3);
  if (transform) {
    group.position.set(210, -8, -50);
    group.rotation.y = 0.91;
    mesh.scale.set(1.2, 2, 1.1);
    mesh.position.set(8, 5, 26);
  }
  group.updateMatrixWorld(true);
  const oldIndex = geometry.index;
  const count = oldIndex?.count ?? geometry.attributes.position.count;
  const expected = new Map();
  const point = new THREE.Vector3();
  const sum = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    const tri = [];
    sum.set(0, 0, 0);
    for (let j = 0; j < 3; j++) {
      const k = oldIndex ? oldIndex.getX(i + j) : i + j;
      tri.push(k);
      sum.add(point.fromBufferAttribute(geometry.attributes.position, k).applyMatrix4(mesh.matrixWorld));
    }
    const key =
      'roads_Tile_' + Math.floor(sum.x * (1 / 3) * (1 / tileSize)) + '_' + Math.floor(sum.z * (1 / 3) * (1 / tileSize));
    if (!expected.has(key)) expected.set(key, []);
    expected.get(key).push(...tri);
  }
  const tiles = splitMeshIntoTiles(mesh, tileSize);
  assert.equal(geometry.index, oldIndex);
  assert.equal(tiles.length, expected.size);
  assert.deepEqual(
    tiles.map((t) => t.name),
    [...expected.keys()]
  );
  group.updateMatrixWorld(true);
  for (const tile of tiles) {
    assert.equal(tile.geometry.attributes.position, geometry.attributes.position);
    assert.equal(tile.layers.mask, mesh.layers.mask);
    assert.deepEqual([...tile.geometry.index.array], expected.get(tile.name));
    const bounds = tile.userData.worldBox.clone().expandByScalar(1e-6);
    for (const id of tile.geometry.index.array) {
      assert.ok(
        bounds.containsPoint(
          point.fromBufferAttribute(tile.geometry.attributes.position, id).applyMatrix4(tile.matrixWorld)
        )
      );
    }
  }
}
test('共享几何体分块保留源索引、图层与三角形顺序', () => verifyTiles(terrain.clone(), 400, false));
test('带父变换的交错属性和负坐标分块', () => verifyTiles(interleave(terrain.clone()), 110, true));
test('非索引网格和自定义细网格跨出默认范围', () => verifyTiles(terrain.toNonIndexed(), 5, true));
test('超过 65535 个顶点不截断高位索引', () =>
  verifyTiles(new THREE.PlaneGeometry(2100, 2300, 160, 80).rotateX(-Math.PI / 2).toNonIndexed(), 400, false));
test('归一化坐标分块使用解码后的顶点', () => {
  const geom = terrain.clone();
  geom.setAttribute(
    'position',
    new THREE.Int16BufferAttribute(
      points.array.map((v) => Math.round(v * 10)),
      3,
      true
    )
  );
  verifyTiles(geom, 0.15, false);
});
test('部分绘制及多材质分组保持原有绘制范围', () => {
  const mesh = new THREE.Mesh(terrain.clone());
  mesh.geometry.setDrawRange(0, 6000);
  assert.deepEqual(splitMeshIntoTiles(mesh), [mesh]);
  mesh.geometry.setDrawRange(0, Infinity);
  mesh.geometry.addGroup(0, 6000, 0);
  mesh.material = [mesh.material];
  assert.deepEqual(splitMeshIntoTiles(mesh), [mesh]);
});
test('实例分块不丢实例颜色或变换', () => {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 90);
  const expected = new Map();
  for (let i = 0; i < m.count; i++) {
    m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 300 - 7000, 2, i * 3));
    m.setColorAt(i, new THREE.Color(i / 100, 0.21, 0.54));
    expected.set(i * 300 - 7000, Math.fround(i / 100));
  }
  const tiles = splitInstancedIntoTiles(m, 400);
  assert.ok(tiles.length > 2);
  for (const tile of tiles)
    for (let i = 0; i < tile.count; i++) {
      const x = tile.instanceMatrix.array[i * 16 + 12];
      assert.equal(expected.get(x), tile.instanceColor.array[i * 3]);
      expected.delete(x);
    }
  assert.equal(expected.size, 0);
});

test('静态多边形边界、凹面、负坐标与直接射线相交结果一致', () => {
  const ring = Array.from({ length: 173 }, (_, i) => {
    const a = (2 * Math.PI * i) / 173,
      radius = 320 + 60 * Math.sin(a * 13);
    return [Math.round(radius * Math.cos(a)) - 16, Math.round(radius * Math.sin(a))];
  });
  ring.push([...ring[0]]);
  const check = (x, z) => assert.equal(pointInStaticRing(x, z, ring), pointInRing(x, z, ring));
  for (const [x, z] of ring) {
    check(x, z);
    check(x + 0.00001, z - 0.00001);
  }
  for (let x = -600; x <= 600; x += 6) for (let z = -400; z <= 400; z += 8) check(x, z);
});
test('重叠区域的矩形筛选保留原始优先级', () => {
  const items = Array.from({ length: 180 }, (_, i) => ({
    minX: 7 * i - 700,
    maxX: 8 * i - 610,
    minZ: 5 * i - 520,
    maxZ: 6 * i - 340,
  }));
  const find = createStaticBoundsIndex(items, 32);
  for (let i = -800; i < 800; i += 3) {
    const x = i,
      z = Math.floor(i * 0.7);
    const contains = (r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
    assert.deepEqual(find(x, z).filter(contains), items.filter(contains));
  }
});
test('画质别名只在显式指定时覆盖自动检测', () => {
  assert.deepEqual(['low', 'mobile', 'High', ' balanced ', 'ultra', '', null].map(parseQualityTier), [
    'mobile',
    'mobile',
    'high',
    'balanced',
    null,
    null,
    null,
  ]);
});
function* steps() {
  yield 'a';
  yield 'b';
  return 42;
}
const order = [];
const built = await finishBuildAsync(steps(), async (value) => order.push(value));
test('分批生成和离线同步入口使用相同返回值', () => {
  assert.equal(finishBuild(steps()), built);
  assert.deepEqual(order, ['a', 'b']);
});

function fixture() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 10000);
  const ferry = new THREE.Group();
  scene.add(ferry);
  ferry.position.z = -1800;
  const node = (name, size = 1) => {
    const child = new THREE.Mesh(new THREE.BoxGeometry(size, size, size));
    child.name = name;
    ferry.add(child);
    return child;
  };
  const small = node('handrail');
  const medium = node('kiosk', 2);
  const large = node('pier', 32);
  const beacon = node('LighthouseBeacon', 0.25);
  const signal = node('navigation', 0.1);
  signal.userData.keepDistant = true;
  const hidden = node('already-hidden');
  hidden.visible = false;
  const other = node('other');
  other.layers.enable(5);
  const filter = createProjectedDetailCuller([ferry]);
  function apply(t = 0, tier = 'high', height = 800) {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    filter.apply(camera, height, tier, t);
  }
  return { ferry, camera, filter, scene, small, medium, large, beacon, signal, hidden, other, apply };
}
test('远景隐藏小网格，保留轮廓、灯塔、指定保留物与特殊图层', () => {
  const f = fixture();
  f.apply();
  assert.deepEqual(
    [f.small, f.medium, f.large, f.beacon, f.signal, f.other].map((m) => m.layers.mask),
    [0, 0, 1, 1, 1, 33]
  );
  f.filter.restore();
  assert.equal(f.hidden.visible, false);
  assert.equal(f.small.layers.mask, 1);
  f.apply(5, 'mobile');
  assert.deepEqual([f.small.layers.mask, f.medium.layers.mask], [0, 1]);
  f.filter.restore();
});
test('长焦和视口高度扩大立即恢复可见细节', () => {
  const f = fixture();
  f.apply();
  f.filter.restore();
  f.camera.zoom = 5;
  f.apply(10);
  assert.equal(f.small.layers.mask, 1);
  f.filter.restore();
  f.camera.zoom = 1;
  f.apply(20, 'high', 3200);
  assert.equal(f.small.layers.mask, 1);
  f.filter.restore();
});
test('移动接驳船经过远近阈值不会反复闪烁', () => {
  const f = fixture();
  const masks = [1800, 1250, 1190, 1250, 1320].map((distance, i) => {
    f.ferry.position.z = -distance;
    f.apply(i * 130);
    const m = f.small.layers.mask;
    f.filter.restore();
    return m;
  });
  assert.deepEqual(masks, [0, 0, 1, 1, 0]);
  f.camera.position.z = -1200;
  f.apply(530);
  assert.equal(f.small.layers.mask, 1);
  f.filter.restore();
});
test('主绘制异常后恢复场景矩阵更新和所有图层', () => {
  const f = fixture();
  const engine = Object.assign(Object.create(MapStudioEngine.prototype), {
    scene: f.scene,
    camera: f.camera,
    renderer: { getSize: () => ({ y: 800 }) },
    _qualityTier: 'high',
    _frameCount: 0,
    _detailFilters: new Set(),
    _recordFrameTime() {},
    _applyAtmosphericFog() {},
    _renderScenePasses() {
      assert.equal(f.small.layers.mask, 0);
      throw Error('interrupted');
    },
  });
  const unregister = engine.registerDetailFilter(f.filter);
  assert.throws(() => engine._renderFrame(), /interrupted/);
  assert.equal(f.scene.matrixWorldAutoUpdate, true);
  assert.equal(f.small.layers.mask, 1);
  unregister();
  assert.equal(engine._detailFilters.size, 0);
});
test('固定道路和楼群跳过重复变换，父坐标变化、加减节点与车辆运动正常更新',()=>{
 const map=new THREE.Group(), scene=new THREE.Scene();
 scene.add(map);
 const roads=new THREE.Group(), lane=new THREE.Group(), bus=new THREE.Group();
 const ground=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));
 ground.position.x=4;roads.add(lane);lane.add(ground);
 map.add(roads,bus);
 const matrices=createStaticMapMatrices();
 matrices.track(roads);
 matrices.update(scene,map);
 assert.equal(ground.matrixWorld.elements[12],4);
 let calls=0;
 const refresh=ground.updateMatrixWorld;
 ground.updateMatrixWorld=function(...args){calls++;return refresh.apply(this,args)};
 bus.position.x=10;
 matrices.update(scene,map);
 assert.equal(calls,0);
 assert.equal(bus.matrixWorld.elements[12],10);
 const bay=new THREE.Group();
 bay.position.x=3;
 lane.add(bay);
 matrices.update(scene,map);
 assert.equal(bay.matrixWorld.elements[12],3);
 assert.equal(calls,1);
 lane.remove(bay);
 matrices.update(scene,map);
 assert.equal(calls,2);
 map.position.x=70;
 matrices.update(scene,map);
 assert.equal(ground.matrixWorld.elements[12],74);
 assert.equal(bus.matrixWorld.elements[12],80);
 matrices.forget(roads);
 ground.position.x=-8;
 matrices.update(scene,map);
 assert.equal(ground.matrixWorld.elements[12],62);
 matrices.dispose();
});

test('即使车辆停在远处，共用车灯在法线描边阶段仍属于同一个场景',()=>{
 const light=new THREE.DirectionalLight();
 light.name='PlayerSharedHeadSpotLight';
 light.position.set(111,2,-400);
 const hidden=[];
 const pass=Object.create(AnimeOutlinePass.prototype);
 pass._processDynamicRoot(light,0,0,0,hidden);
 assert.equal(light.visible,true);
 assert.equal(hidden.length,0);
});

test('远景树冠沿用镂空材质、每张叶片和实例位置，长焦即时恢复原模型',()=>{
 const grove=createGroveDetail();
 const proto=getAnimeTreeGeometries();
 const group=new THREE.Group();
 const mat=new THREE.MeshNormalMaterial();
 const crown=new THREE.InstancedMesh(proto.treeBanyanCrownGeo,mat,2);
 const trunk=new THREE.InstancedMesh(proto.treeTrunkGeo,mat,2);
 for (const mesh of [trunk,crown]) {
    mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(4,0,0));
    group.add(mesh);
 }
 group.position.z=-700;
 const camera=new THREE.PerspectiveCamera(60,1,.1,4400);
 grove.add(group);
 grove.add(group);
 grove.apply(camera,900);
 assert.equal(grove.getStats().far,2);
 assert.equal(crown.count,2);
 assert.equal(crown.material,mat);
 assert.equal(crown.geometry.index.count*4,proto.treeBanyanCrownGeo.attributes.position.count);
 assert.ok(trunk.geometry.attributes.position.count<proto.treeTrunkGeo.attributes.position.count);
 const uv=crown.geometry.attributes.uv;
 for(let i=0;i<uv.count;i+=4) {
   const points=new Set();
   for(let j=i;j<i+4;j++)points.add(uv.getX(j)+uv.getY(j)*2);
   assert.deepEqual(points,new Set([0,1,2,3]));
 }
 grove.restore();
 assert.equal(trunk.geometry,proto.treeTrunkGeo);
 assert.equal(crown.geometry,proto.treeBanyanCrownGeo);
 camera.zoom=6;
 camera.updateProjectionMatrix();
 grove.apply(camera,900);
 assert.equal(crown.geometry,proto.treeBanyanCrownGeo);
 grove.restore();grove.dispose();
});

test('萝卜洲远景不改变原有显隐和碰撞，靠近和缩放时立即恢复动态树冠',()=>{
 const root=new THREE.Group();
 root.position.z=-1750;
 const material=new THREE.MeshBasicMaterial();
 const palm=new THREE.Mesh(new THREE.BoxGeometry(6,3,5),material);
 const lamps=new THREE.Group(), hidden=new THREE.Group();
 const deck=new THREE.Mesh(new THREE.BoxGeometry(),material);
 deck.userData.obstacle=true;
 lamps.name='StringLightGarland';
 hidden.visible=false;
 hidden.name='StoneFireBowl';
 palm.name='PalmFrondsMerged';
 root.add(palm,lamps,hidden,deck);
 const view=createIslandView(root,new Map([[deck,12]]));
 const camera=new THREE.PerspectiveCamera(60);
 view.apply(camera,800);
 const proxy=root.getObjectByName('LuobozhouDistantCanopy');
 assert.ok(view.isDistant()&&proxy.visible&&!palm.visible&&!lamps.visible);
 assert.equal(deck.geometry.drawRange.count,12);
 assert.equal(deck.userData.obstacle,true);
 view.restore();
 assert.ok(!proxy.visible&&palm.visible&&lamps.visible&&!hidden.visible);
 assert.equal(deck.geometry.drawRange.count,Infinity);
 camera.zoom=6;
 camera.updateProjectionMatrix();
 view.apply(camera,800);
 assert.ok(!view.isDistant()&&!proxy.visible&&palm.visible);
 view.restore();
 camera.zoom=1;camera.updateProjectionMatrix();
 camera.position.z=-1630;camera.updateMatrixWorld();
 view.apply(camera,800);
 assert.ok(!view.isDistant()&&palm.visible);
 view.dispose();
 assert.equal(proxy.parent,null);
});
test('整栋楼在各档距离边界始终只显示一份墙体和屋顶',()=>{
  const group=new THREE.Group();
  const tile=new THREE.Group();
  tile.userData.isBuildingTile=true;
  tile.name='BuildingTile_0_0';
  group.add(tile);
  const piece=(part,x)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,18,14));
    mesh.name=tile.name+'_'+part;
    mesh.position.x=x;
    mesh.userData.isBuildingFarLod=part==='FarLOD';
    mesh.userData.isBuildingNearDetail=!mesh.userData.isBuildingFarLod;
    tile.add(mesh);
    return mesh;
  };
  const near=[piece('Primary',0),piece('Roof',40),piece('Glass',20),piece('Secondary',6)];
  const far=piece('FarLOD',21);
  const camera=new THREE.PerspectiveCamera();
  const culler=createDistanceCuller();
  registerBuildingView(group,culler);
  for(const [tier,ground,air] of [['high',700,1100],['balanced',650,1100],['mobile',480,900]]){
    culler.setTier(tier);
    for(const [x,y,expected] of [[ground+41,0,false],[ground+41.1,0,true],[ground,0,false],[0,air+9,false],[0,air+9.1,true]]) {
      camera.position.set(x,y,0);
      culler.update(0,camera,true);
      assert.equal(far.visible,expected);
      assert.ok(near.every(item=>item.visible!==expected));
    }
  }
});
test('航拍时保留玩家身边的碰撞，镜头落回远处后仍能淘汰旧块', () => {
  const grid=createMeshObstacleGrid({mapCtx:{sampleHeight:()=>0}});
  const world=new THREE.Group();
  const box=new THREE.BoxGeometry(1,3,1);
  const mat=new THREE.MeshBasicMaterial();
  function place(x,z) {
    const mesh=new THREE.Mesh(box,mat);
    mesh.position.set(x,1.5,z);
    mesh.userData.obstacle=true;
    world.add(mesh);
  }
  place(24,24);
  place(120,24);
  for(let x=620;x<3200;x+=112)for(let z=-620;z<620;z+=112)place(x,z);
  grid.addStaticLayer(world);
  grid.warmAround(24,24,140);
  const hasWall=x=>grid.blockedAt(x+.5,24,.32,.4,1.63,{allowSyncFlush:false});
  assert.ok(hasWall(24)&&hasWall(120));
  for(let x=620;x<3000;x+=48){
    grid.work(1,x,12,{x:24,z:24});
    assert.ok(hasWall(24)&&hasWall(120));
    assert.ok(grid.stats.activeChunks<=56);
  }
  grid.work(10,3072,12);
  assert.ok(!hasWall(24)&&!hasWall(120));
  assert.ok(grid.blockedAt(24.5,24,.32,.4,1.63));
  grid.warmAround(24,24,140);
  assert.ok(hasWall(24)&&hasWall(120));
  box.dispose();
  mat.dispose();
});
test('路型、折点、高度、河岸变化时淘汰同数量的预生成文件', () => {
  const world = {
    buildings:[{ring:[[0,0],[1,0],[0,1]],height:16}],
    roads:[{path:[[0,0],[1,2],[2,4]],kind:'service',width:6}],
    waters:[{ring:[[3,4],[4,5],[3,6]]}],
    terrain:{heights:[.1,0,0,0]},
  };
  const sig=worldChecksum(world);
  assert.equal(computeRoadGeometrySignature(world).geometryHash,sig);
  assert.equal(worldChecksum(structuredClone(world)),sig);
  for(const change of [
    g=>g.buildings[0].height+=.4, g=>g.buildings[0].ring[0][1]+=.01,
    g=>g.roads[0].kind='footway', g=>g.roads[0].path[1][0]-=.2,
    g=>g.waters[0].ring[0][1]-=.11, g=>g.terrain.heights[1]+=.02
  ]) {
    const modified=structuredClone(world);
    change(modified);
    assert.notEqual(worldChecksum(modified),sig);
  }
});

test('柳州大桥南端塔楼和裙房的定位、玻璃、轮廓和两档几何', checkRiverside);

test('地王公馆和远景楼群共用窗格及作息，主楼暗槽与近景墙体保留独立材质', () => {
  const lib = new ClayToonMaterialLibrary();
  // Node 不创建画布。用三张不同的空纹理检查着色器接线，WebGL 编译由浏览器测试。
  for (const slot of ['concrete', 'facade', 'nightWindowMask']) lib.pbrTextures[slot] = new THREE.Texture();
  lib._applyUrbanPBRShaders();
  const tower = createDiwangTower({ groundY: -2.2 }, null, lib);
  const core = tower.getObjectByName('DiwangCompanionWindowCores');
  const wall = lib.get('buildingFarVC');
  assert.equal(core.material, wall);
  assert.equal(core.geometry.attributes.position.count, core.geometry.attributes.color.count);
  assert.equal(tower.getObjectByName('DiwangTowerCenterSlotsAndRefuge').material, lib.get('cbdScreenDark'));

  const compile = (material) => {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    return shader;
  };
  const { fragmentShader, uniforms } = compile(wall);
  assert.equal(uniforms.uPbrTex.value, lib.pbrTextures.facade);
  assert.equal(uniforms.uPbrNightMask.value, lib.pbrTextures.nightWindowMask);
  assert.equal(uniforms.uOccupiedWindows, lib.pbrUniforms.uOccupiedWindows);
  assert.equal(uniforms.uRainIntensity, lib.pbrUniforms.uRainIntensity);
  assert.ok(fragmentShader.includes(DISTANT_ROOMS) && fragmentShader.includes(DISTANT_FOG));
  for (const name of ['cbdScreenDark', 'buildingPrimaryVC', 'buildingSecondaryVC']) {
    const other = lib.get(name);
    assert.notEqual(other.customProgramCacheKey(), wall.customProgramCacheKey());
    const { fragmentShader: source } = compile(other);
    assert.ok(!source.includes(DISTANT_ROOMS) && !source.includes(DISTANT_FOG));
  }

  lib.setMode('clay');
  assert.equal(uniforms.uPbrMix.value, 0);
  lib.setMode('toon');
  assert.equal(uniforms.uPbrMix.value, 1);
  const [dusk, midnight, late, morning] = [20, 0, 3, 8].map(windowActivity);
  assert.ok(dusk > midnight && midnight > late && late > 0 && morning === dusk);
  tower.traverse((obj) => obj.geometry?.dispose());
  lib.dispose();
});

test('建筑法线与包围盒、包围球和变形几何与原算法一致', checkStaticGeometry);
test('道路三角形跨页合并、正反绕序、长索引及释放', checkRoadPages);
test('山体重叠、边界和变换网格的垂直采样与完整射线一致', checkPeakSurface);
await checkGeometrySource();
passed++;
console.log('[通过] 路网提前可用、楼栋延迟到达、重排与截断数据、完整地图一致');
console.log('Rendering verification: ' + passed + '/' + passed + ' passed, 0 failed');
