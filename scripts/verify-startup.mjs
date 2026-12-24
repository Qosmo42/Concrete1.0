#!/usr/bin/env node
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStaticMapMatrices } from '../src/engine/StaticMapMatrices.js';
import { createDistantGlassFilter } from '../src/map/landmarks/luobozhou-sunset-bar/DistantIsland.js';
import { collectWarmupDraws, primeFirstFramePrograms, primeReadyPrograms, sortNormals, sortOpaque } from '../src/engine/SceneShaderWarmup.js';
import { TrianglePositions } from '../src/engine/TrianglePositions.js';
import { buildRoadFootprintIndex } from '../src/map/layers/RoadFootprintIndex.js';
import { createRoadBuckets, createRoadMeshWriter, FINAL_SURFACE_UV } from '../src/map/layers/RoadSurfaceMesh.js';
import { packRoadLayout, packRoadSurfaces, unpackRoadLayout, unpackRoadPlan } from '../src/map/layers/RoadPlanTransfer.js';
import { prepareBuildingWorker } from '../src/map/layers/ParallelBuildings.js';
import { prepareRoadWorker } from '../src/map/layers/ParallelRoads.js';
import { mergeWithVertexColors } from '../src/player/ProceduralAssetUtils.js';
import { createStudioReadback, studioProgramsReady, releaseAfterCompile } from '../src/ui/StudioReadback.js';
import { checkAudioStartup } from './lib/checkAudioStartup.mjs';

function checkMerge() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 2, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  geo.setIndex([0, 1, 2]);
  const source = geo.attributes.position.array.slice();
  const part = { geo, keepUv: true, scale: [-1, 2, 1], pos: [3, 2, 0], color: 0xff0000 };
  const indexed = mergeWithVertexColors([part, { geo }]);
  assert.deepEqual([...indexed.index.array], [0, 2, 1, 3, 4, 5]);
  const mixed = mergeWithVertexColors([part, { geo: geo.toNonIndexed() }]);
  assert.equal(mixed.index, null);
  assert.deepEqual([...mixed.attributes.position.array.slice(0, 9)], [3, 2, 0, 3, 6, 0, 2, 2, 0]);
  assert.deepEqual([...mixed.attributes.uv.array.slice(0, 6)], [0, 0, 0, 1, 1, 0]);
  assert.deepEqual([...mixed.attributes.color.array.slice(0, 3)], [1, 0, 0]);
  assert.equal(mixed.attributes.normal.getZ(1), 1);
  assert.deepEqual(geo.attributes.position.array, source);
  assert.equal(geo.attributes.normal, undefined);
  assert.deepEqual([...geo.index.array], [0, 1, 2]);
  const pages = new TrianglePositions();
  for (let i = 0; i < 10001; i++) pages.push(i, 0, 0, 0, i, 0, 0, 0, i);
  const out = pages.toFloat32Array();
  assert.equal(out.length, 90009);
  for (let i = 0; i <= 10000; i++) assert.equal(out[i * 9 + 8], i);
}

async function checkShaders() {
  const reads = [];
  const stub = (name, ready) => ({
    isReady: () => ready,
    getUniforms: () => reads.push(name),
  });
  primeReadyPrograms({});
  primeReadyPrograms({ info: { programs: [
    stub('island', true), stub('pending', false), {}, stub('car', true),
  ] } });
  assert.deepEqual(reads, ['island', 'car']);

  // 只跳过已成功链接的程序日志。链接失败、仍在编译或意外抛错均应保留诊断。
  const debug = { checkShaderErrors: true };
  const queried = [], checked = [];
  const gl = {
    LINK_STATUS: 0x8b82,
    getProgramParameter: (p, name) => {
      assert.equal(name, gl.LINK_STATUS);
      queried.push(p);
      return p !== 'failed';
    },
  };
  const entry = (program) => ({
    program,
    isReady: () => program !== 'pending',
    getUniforms: () => checked.push([program, debug.checkShaderErrors]),
  });
  const renderer = { getContext: () => gl, debug, info: { programs: ['ok', 'failed', 'pending'].map(entry) } };
  primeReadyPrograms(renderer);
  primeReadyPrograms(renderer);
  assert.deepEqual(queried, ['ok', 'failed']);
  assert.deepEqual(checked, [['ok', false], ['failed', true]]);
  const retry = entry('retry');
  renderer.info.programs = [retry];
  const load = retry.getUniforms;
  retry.getUniforms = () => { throw new Error('uniform read'); };
  assert.throws(() => primeReadyPrograms(renderer), /uniform read/);
  assert.equal(debug.checkShaderErrors, true);
  retry.getUniforms = load;
  primeReadyPrograms(renderer);
  assert.deepEqual(checked.at(-1), ['retry', false]);
  assert.equal(debug.checkShaderErrors, true);

  const mobile = entry('mobile');
  const removed = entry('disposed');
  const warmFail = entry('failed');
  const late = entry('late');
  renderer.info.programs = [mobile, removed, warmFail];
  const batch = primeFirstFramePrograms(renderer, Promise.resolve());
  renderer.info.programs.push(late);
  removed.program = null;
  // 入口暂停时到达的街景只能处理自己的程序。已销毁的材质不能再查询。
  primeReadyPrograms(renderer);
  assert.equal(checked.at(-1)[0], 'late');
  assert.ok(!queried.includes('mobile') && !queried.includes(null));
  await batch;
  assert.deepEqual(checked.slice(-3), [['late', false], ['mobile', false], ['failed', true]]);
  renderer.info.programs = [mobile, warmFail, late];
  const previous = checked.length;
  primeReadyPrograms(renderer);
  assert.equal(checked.length, previous);
  const lost = entry('context');
  renderer.info.programs = [lost];
  gl.isContextLost = () => true;
  await primeFirstFramePrograms(renderer);
  assert.equal(checked.length, previous);
  gl.isContextLost = () => false;
  const resume = lost.getUniforms;
  lost.getUniforms = () => { throw new Error('mobile read'); };
  await assert.rejects(primeFirstFramePrograms(renderer), /mobile read/);
  assert.equal(debug.checkShaderErrors, true);
  lost.getUniforms = resume;
  primeReadyPrograms(renderer);
  assert.deepEqual(checked.at(-1), ['context', false]);

  const root = new THREE.Group();
  const box = new THREE.BoxGeometry();
  const mat = new THREE.MeshStandardMaterial();
  const ordinary = () => new THREE.Mesh(box, mat);
  const instances = new THREE.InstancedMesh(box, mat, 2);
  const colored = new THREE.InstancedMesh(box, mat, 2);
  colored.setColorAt(0, new THREE.Color('red'));
  const hidden = new THREE.Mesh(box, new THREE.MeshBasicMaterial());
  hidden.visible = false;
  const skinned = new THREE.SkinnedMesh(box, mat);
  const body = ordinary();
  root.add(body, ordinary(), instances, colored, skinned, hidden);
  for (const visibleOnly of [true, false]) {
    const drawn = [];
    collectWarmupDraws(root, visibleOnly).traverse((o) => drawn.push(o));
    const expected = [body, instances, colored, skinned];
    if (!visibleOnly) expected.push(hidden);
    assert.deepEqual(drawn.map(o => o.id), expected.map(o => o.id));
    assert.equal(hidden.visible, false);
    assert.ok(root.children.every(o => o.parent === root));
  }
}

function checkDistantGlass() {
  const glass = new THREE.MeshToonMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const camera = new THREE.PerspectiveCamera();
  let island = true, terminal = true;
  const filter = createDistantGlassFilter(glass, { isDistant: () => island }, { isDistant: () => terminal });
  const apply = () => filter.apply(camera, 800);
  apply();
  assert.equal(glass.forceSinglePass, true);
  const version = glass.version;
  filter.restore();
  assert.equal(glass.forceSinglePass, false);
  apply();
  assert.equal(glass.version, version);
  filter.restore();
  terminal = false;
  apply();
  assert.equal(glass.forceSinglePass, false);
  island = false;
  terminal = true;
  apply();
  assert.equal(glass.forceSinglePass, false);
  glass.needsUpdate = true; // 近景绘制已换回双遍
  island = true;
  const previous = glass.version;
  apply();
  assert.equal(glass.version, previous + 1);
  filter.dispose();
  assert.equal(glass.forceSinglePass, false);
  glass.dispose();
}

async function checkStudioReadback() {
  let ready = false, released = 0;
  const programs = [{ program: {}, isReady: () => ready }, { isReady: () => assert.fail('访问已释放的程序') }];
  assert.ok(!studioProgramsReady(programs));
  const cleared = new Promise(resolve => releaseAfterCompile(programs, () => { released++; resolve(); }));
  assert.equal(released, 0);
  ready = true;
  await cleared;
  assert.equal(released, 1);
  releaseAfterCompile(programs, () => { released++; });
  assert.equal(released, 2);

  const pixels = new Uint8Array(4);
  const rt = { width: 1, height: 1 };
  const reads = [];
  const gl = {
    PIXEL_PACK_BUFFER: 1,
    bindBuffer(target, buffer) {
      assert.equal(target, this.PIXEL_PACK_BUFFER);
      this.bound = buffer;
    },
  };
  let shown = 0;
  const queue = createStudioReadback({
    getContext: () => gl,
    readRenderTargetPixelsAsync: () => {
      gl.bound = true;
      return new Promise((resolve, reject) => reads.push({ resolve, reject }));
    },
  }, () => shown++);
  assert.ok(queue.submit(rt, pixels));
  assert.equal(gl.bound, null);
  assert.ok(queue.pending);
  assert.ok(!queue.submit(rt, pixels));
  queue.invalidate(); // 切车、缩放、关闭展台都应丢弃尚未送达的旧画面
  reads[0].resolve(pixels);
  await Promise.resolve();
  assert.equal(shown, 0);
  assert.ok(!queue.pending && queue.submit(rt, pixels));
  reads[1].resolve(pixels);
  await Promise.resolve();
  assert.equal(shown, 1);
  assert.ok(queue.submit(rt, pixels));
  reads[2].reject(new Error('read failed'));
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!queue.pending && !queue.submit(rt, pixels));
  assert.equal(shown, 1);
  assert.ok(!createStudioReadback({}, () => {}).submit(rt, pixels));
}

function checkDrawOrder() {
  const plain = { object: {}, renderOrder: 2, groupOrder: 0, id: 2, z: 3, material: { id: 8 } };
  const inst = { ...plain, object: { isInstancedMesh: true }, id: 1, z: 1 };
  const tint = { ...inst, object: { isInstancedMesh: true, instanceColor: {} }, z: 0 };
  for (const compare of [sortOpaque, sortNormals]) {
    assert.deepEqual([tint, inst, plain].sort(compare), [plain, inst, tint]);
    assert.ok(compare({ ...inst, renderOrder: 0 }, plain) < 0);
    assert.ok(compare({ ...inst, groupOrder: -1 }, plain) < 0);
    assert.ok(compare({ ...inst, z: -1 }, inst) < 0);
    assert.ok(compare({ ...inst, id: 3 }, inst) > 0);
  }
  assert.ok(sortOpaque({ ...inst, material: { id: 0 } }, plain) < 0);
}

function checkStaticMatrices() {
  const scene = new THREE.Scene();
  const root = new THREE.Group(), map = new THREE.Group();
  const isle = new THREE.Group(), ferry = new THREE.Group();
  const tree = new THREE.Object3D();
  scene.add(map, root);
  root.add(isle, ferry);
  isle.add(tree);
  const matrices = createStaticMapMatrices();
  const tick = () => matrices.update(scene, map);
  const wake = matrices.track(isle);
  tree.position.x = 7;
  tick();
  assert.equal(tree.matrixWorld.elements[12], 7);
  // 远岛休眠不影响实时渡船，唤醒后当帧恢复。
  tree.position.x = 9;
  ferry.position.x = 11;
  tick();
  assert.equal(tree.matrixWorld.elements[12], 7);
  assert.equal(ferry.matrixWorld.elements[12], 11);
  wake();
  tick();
  assert.equal(tree.matrixWorld.elements[12], 9);
  root.position.x = 3;
  tick();
  assert.equal(tree.matrixWorld.elements[12], 12);
  const palm = new THREE.Object3D();
  palm.position.x = 13;
  isle.add(palm);
  tick();
  assert.equal(palm.matrixWorld.elements[12], 16);
  matrices.forget(isle);
  tree.position.x = 0;
  tick();
  assert.equal(tree.matrixWorld.elements[12], 3);
  matrices.dispose();
}

function roadData() {
  const road = {
    id: 42, pts: [[9.589741324, 5], [-2, 7], [-9, 7]], spec: { rank: 3 }, width: 6,
    frames: {
      nxArr: [1, 1, 1], nzArr: [0, 0, 0], yDeckArr: [0, 0.123456789, 1],
      ySkirtLArr: [0.14, -0.0234567891, 1], ySkirtRArr: [-0.14, 0.04, 0.02],
    },
  };
  return { groundRoads: [road], placedCrosswalks: [{ road, index: 1 }] };
}

function checkRoads() {
  const original = roadData();
  const packed = packRoadLayout({ groundRoads: original.groundRoads });
  const layout = unpackRoadLayout(structuredClone(packed, { transfer: [packed.samples.buffer] }));
  assert.equal(packed.samples.byteLength, 0);
  assert.deepEqual(layout.groundRoads[0].pts, original.groundRoads[0].pts);
  for (const [key, values] of Object.entries(original.groundRoads[0].frames)) {
    assert.deepEqual([...layout.groundRoads[0].frames[key]], values, key);
  }
  assert.throws(() => unpackRoadLayout({ samples: new Float64Array(4), groundRoads: [{ pointCount: 2 }] }));
  const buckets = createRoadBuckets();
  const matrix = new THREE.Matrix4().makeTranslation(0.1, -2, 3);
  // 主干道的标线到主线程还要继续绘制，人行道和路缘在后台阶段就已定型。
  const triangle = [0, 0, 0, 1.03125, 0, 0, 0, 0, 1];
  buckets.markingWhite.push(...triangle);
  buckets.sidewalk.push(...triangle);
  buckets.curb.push(...triangle);
  const { surfaces, buffers } = packRoadSurfaces({ ...original, buckets, instances: { post: [matrix] } });
  const plan = unpackRoadPlan(layout, structuredClone(surfaces, { transfer: buffers }));
  assert.ok(buffers.every(b => !b.byteLength));
  assert.equal(plan.placedCrosswalks[0].road, plan.groundRoads[0]);
  assert.deepEqual(plan.instances.post, new Float32Array(matrix.elements));
  plan.buckets.markingWhite.push(0, 0, 1, 1, 0, 0, 1, 0, 1);
  assert.equal(plan.buckets.markingWhite.count, 2);
  assert.equal(plan.buckets.markingWhite.pages[0][11], 1);
  for (const key of ['sidewalk', 'curb']) {
    const bucket = plan.buckets[key];
    const baseline = createRoadBuckets()[key];
    baseline.push(...triangle);
    assert.ok(bucket.packed && !bucket.pages.length);
    assert.throws(() => bucket.push(...triangle));
    const mat = new THREE.MeshBasicMaterial({ map: key === 'sidewalk' ? new THREE.Texture() : null });
    const write = createRoadMeshWriter(new THREE.Group(), { get: () => mat });
    const mesh = b => write(b, key, key, false, FINAL_SURFACE_UV[key]).geometry;
    const prepared = mesh(bucket), local = mesh(baseline);
    assert.equal(bucket.packed, null);
    assert.deepEqual(prepared.boundingBox, local.boundingBox);
    assert.deepEqual(prepared.index.array, local.index.array);
    assert.deepEqual(Object.keys(prepared.attributes), Object.keys(local.attributes));
    for (const [name, attr] of Object.entries(local.attributes)) {
      assert.deepEqual(prepared.attributes[name].array, attr.array);
    }
  }
  const index = buildRoadFootprintIndex(plan.groundRoads);
  const seg = index.readSegment(0, {});
  assert.equal(seg.bx, -2);
  assert.equal(seg.bz, 7);
  assert.ok(index.isInsideAny(-6, 7));
  index.releaseBuildIndex();
  assert.deepEqual(index.readSegment(0, {}), seg);
  assert.equal(index.segments[0].roadId, 42);
  assert.ok(index.isInsideAny(-6, 7));
  assert.ok(!index.isInsideAny(-6, 24));
}

async function checkWorkerFallback() {
  // 真实的 worker 构建已由浏览器验收覆盖。这里模拟交付第一批前后分别失败。
  const globals = ['document', 'navigator', 'Worker'];
  const saved = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true });
  try {
    set('document', { querySelector: () => ({ content: '/road-worker.js' }) });
    set('Worker', class { constructor() { throw new Error('unavailable'); } });
    set('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    assert.equal(prepareRoadWorker({}), null);
    for (const delivered of [false, true]) {
      let stopped = 0;
      set('Worker', class extends EventTarget {
        postMessage() {
          queueMicrotask(() => {
            if (delivered) this.onmessage({ data: { layout: packRoadLayout(roadData()) } });
            this.dispatchEvent(new Event('messageerror'));
          });
        }
        terminate() { stopped++; }
      });
      const task = prepareRoadWorker({});
      assert.equal(!!(await task.waitForLayout()), delivered);
      assert.equal(await task.waitForPlan(), null);
      assert.equal(stopped, 1);
    }
    // Worker 两阶段均可能静默失联。主线程抵达等待点后应及时回退，且各自只终止一次。
    let terminated = 0;
    set('Worker', class extends EventTarget {
      postMessage() { }
      terminate() { terminated++; }
    });
    const stalledLayout = prepareRoadWorker({});
    set('Worker', class extends EventTarget {
      postMessage() {
        queueMicrotask(() => this.onmessage({ data: { layout: packRoadLayout(roadData()) } }));
      }
      terminate() { terminated++; }
    });
    const stalledSurface = prepareRoadWorker({});
    assert.ok(await stalledSurface.waitForLayout());
    // 路面耗时可以超过最初的等待期，只要继续完成批次就不应丢弃已经算好的布局。
    let slowStopped = 0;
    set('Worker', class extends EventTarget {
      postMessage() {
        queueMicrotask(() => this.onmessage({ data: { layout: packRoadLayout(roadData()) } }));
        setTimeout(() => this.onmessage({ data: { progress: 1 } }), 650);
        setTimeout(() => {
          const { surfaces } = packRoadSurfaces({ ...roadData(), buckets: createRoadBuckets(), instances: {} });
          this.onmessage({ data: { surfaces } });
        }, 1350);
      }
      terminate() { slowStopped++; }
    });
    const slow = prepareRoadWorker({});
    assert.ok(await slow.waitForLayout());
    const slowPlan = slow.waitForPlan();
    // 楼栋瓦片连续送达时继续等待，避免路面刚装好就把整座城市的楼群再建一次。
    let buildingStopped = 0;
    set('Worker', class extends EventTarget {
      postMessage() {
        setTimeout(() => this.onmessage({ data: { tile: { info: { tx: 1, tz: 2 }, layers: {} } } }), 600);
        setTimeout(() => this.onmessage({ data: { done: { stats: { tileCount: 1 } } } }), 1250);
      }
      terminate() { buildingStopped++; }
    });
    const building = prepareBuildingWorker({ roads: [] }, false);
    building.submitPacked({ coordinates: new Float64Array() });
    const buildings = building.assemble({}, {});
    const start = performance.now();
    const failed = await Promise.all([stalledLayout.waitForLayout(), stalledSurface.waitForPlan()]);
    assert.deepEqual(failed, [null, null]);
    assert.equal(await stalledLayout.waitForPlan(), null);
    assert.equal(terminated, 2);
    assert.ok(performance.now() - start < 3500, '主线程仍在等待无响应的建图任务');
    assert.equal((await slowPlan)?.groundRoads[0].id, 42, '误杀仍在生成路面的线程');
    assert.equal(slowStopped, 1);
    assert.equal((await buildings)?.children[0]?.name, 'BuildingTile_1_2');
    assert.equal(buildingStopped, 1);
    set('navigator', { hardwareConcurrency: 2 });
    assert.equal(prepareRoadWorker({}), null);
  } finally {
    globals.forEach((key, i) => {
      if (saved[i]) Object.defineProperty(globalThis, key, saved[i]);
      else delete globalThis[key];
    });
  }
}

checkMerge();
await checkShaders();
checkDistantGlass();
checkDrawOrder();
checkStaticMatrices();
checkRoads();
await checkWorkerFallback();
await checkStudioReadback();
await checkAudioStartup();
console.log('启动回归通过，覆盖模型合批、车库读回、着色器变体、移动首帧分批预热、远景玻璃、绘制顺序、远景动画唤醒、路网两阶段传输、主线程回退和首次音频交互。');
