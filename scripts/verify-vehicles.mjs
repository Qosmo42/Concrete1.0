// Exercise the shipping Three.js constructors and shaders without a player
// account, a public server, or changes to the player's world clock.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find((p) => p && existsSync(p));
assert.ok(executablePath, '需要 Chrome 或 CHROME_PATH');

async function checkFleet() {
  const T = await import('three');
  const { VEHICLE_CATALOG, isTwoWheelerVehicle } = await import('/src/player/VehicleRegistry.js');
  const { isShared } = await import('/src/player/ProceduralAssetUtils.js');
  const { buildRealRemoteVehicle, roadDetailLevel } = await import('/src/net/RemotePlayerManager.js');
  const { WATERCRAFT_CATALOG, createWatercraftModel } = await import('/src/game/WatercraftSystem.js');
  const { createDroneMeshInstance } = await import('/src/game/AerialDroneSystem.js');
  const { createLandmarkVesselInstance } = await import('/src/map/transit/BailiLiujiangFleet.js');
  const { createBaliShuttleYachtMesh } = await import('/src/map/landmarks/luobozhou-sunset-bar/BaliShuttleFerry.js');
  const { createLuobozhouBarMaterials } = await import('/src/map/landmarks/luobozhou-sunset-bar/LuobozhouBarKit.js');
  const { createLiuzhouTaxi } = await import('/src/player/LiuzhouTaxi.js');
  const { createEBike } = await import('/src/player/EBike.js');
  const { createLiujiangNightBus } = await import('/src/player/LiujiangNightBus.js');
  const { createDriftSmokeSystem } = await import('/src/player/DriftSmokeSystem.js');
  const { createNinebotScooter, NINEBOT_DIMS } = await import('/src/player/NinebotScooter.js');
  const { createAE86, AE86_DIMS } = await import('/src/player/AE86Car.js');
  const { syncVehicleGroundContact } = await import('/src/player/VehicleGroundContact.js');
  const { classicMotoFactories } = await import('/src/player/MotorcyclesClassic.js');
  const { performanceMotoFactories } = await import('/src/player/MotorcyclesPerformance.js');
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(44, 1.6, 0.01, 600);
  const renderer = new T.WebGLRenderer();
  renderer.setSize(360, 225);
  scene.add(new T.HemisphereLight(0xffffff, 0x99aabb, 1.8));
  const sun = new T.DirectionalLight(0xffeecc, 2);
  sun.position.set(7, 9, 4);
  scene.add(sun);
  const stats = [],
    inspected = new WeakSet(),
    shared = new WeakSet(),
    disposed = [];
  const check = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };
  const { getStaticGarageThumbnailUrl } = await import('/src/ui/GarageThumbnailStudio.js');
  const thumbnail = '/public/textures/garage/r34.webp';
  check(getStaticGarageThumbnailUrl('r34') === thumbnail, '开发模式车库缩略图地址异常');
  window.__LZ_DATA_HASHES__ = { [thumbnail]: 'd19bc4a2' };
  check(getStaticGarageThumbnailUrl('r34') === thumbnail + '?v=d19bc4a2', '换图后仍会读取旧车库缓存');
  check(getStaticGarageThumbnailUrl('ninebot', { mods: { spoiler: true } }) === null, '改装九号应使用实时预览');
  delete window.__LZ_DATA_HASHES__;
  const watch = (resource, id) => {
    if (!isShared(resource) || shared.has(resource)) return;
    shared.add(resource);
    resource.addEventListener('dispose', () => disposed.push(id + '/' + (resource.name || resource.type)));
  };
  function inspect(id, model, remote = false) {
    model.updateMatrixWorld(true);
    let tris = 0,
      draws = 0;
    model.traverseVisible((mesh) => {
      check(mesh.matrixWorld.elements.every(Number.isFinite), id + ' 变换无效');
      check(!mesh.isLight, id + ' 模型内含动态光源');
      if (!mesh.isMesh) return;
      if (remote) check(!mesh.castShadow, id + ' 远端阴影 ' + mesh.name);
      const g = mesh.geometry,
        p = g.attributes.position,
        index = g.index;
      watch(g, id);
      if (!inspected.has(g)) {
        inspected.add(g);
        check(p?.count > 0 && (index?.count ?? p.count) % 3 === 0, id + ' 空模型或索引损坏');
        if (index)
          check(
            index.array.every((i) => i < p.count),
            id + ' 顶点越界',
          );
        for (const [key, attr] of Object.entries(g.attributes)) {
          check(
            attr.count === p.count && attr.array.every(Number.isFinite),
            id + ' 无效属性 ' + key + ' ' + mesh.name,
          );
        }
      }
      const mats = [mesh.material].flat();
      for (const mat of mats) {
        watch(mat, id);
        watch(mat.map, id);
      }
      const instances = mesh.isInstancedMesh ? mesh.count : 1;
      tris += (Math.min(g.drawRange.count, index?.count ?? p.count) / 3) * instances;
      draws += mats.length === 1 ? 1 : g.groups.length;
    });
    check(tris > 0 && draws > 0, id + ' 模型意外隐藏');
    return { tris, draws };
  }
  function render(id, g) {
    const sphere = new T.Box3().setFromObject(g, true).getBoundingSphere(new T.Sphere());
    check(sphere.radius > 0.05 && sphere.radius < 100, id + ' 模型尺寸异常');
    camera.position.copy(sphere.center).addScaledVector(new T.Vector3(1.9, 1.1, 2.1), sphere.radius);
    camera.lookAt(sphere.center);
    scene.add(g);
    renderer.render(scene, camera);
    scene.remove(g);
    check(renderer.info.render.triangles > 0 && !renderer.getContext().isContextLost(), id + ' 渲染失败');
  }
  function inspectLevels(id, obj, { maxTris, maxDraws, remote = true, levels = true }) {
    const g = obj.group;
    g.visible = true;
    const change = obj.setLod || obj.setLOD;
    const near = inspect(id, g, remote);
    check(near.tris <= maxTris && near.draws <= maxDraws, id + ' 超出模型预算 ' + JSON.stringify(near));
    render(id, g);
    let mid = near;
    if (levels) {
      check(change, id + ' 缺少远景切换');
      const anchors = () =>
        JSON.stringify((obj.rawSeats || obj.seats || []).map((a) => a?.mount?.matrixWorld.elements));
      const seats = anchors();
      const refs = () => {
        const all = [];
        g.traverseVisible((m) => {
          if (m.isMesh) all.push(m.geometry.uuid);
        });
        return all.join('/');
      };
      const original = refs();
      change(1);
      mid = inspect(id, g, remote);
      const reduced = refs();
      check(mid.tris < near.tris && mid.draws <= near.draws, id + ' 远景未减负 ' + JSON.stringify(mid));
      check(seats === anchors(), id + ' 远景座位漂移');
      render(id, g);
      for (const level of [0, 1, 1, 0]) {
        change(level);
        const now = inspect(id, g, remote);
        check(
          refs() === (level ? reduced : original) && now.tris === (level ? mid : near).tris,
          id + ' 切换时重复创建或丢失部件',
        );
        check(anchors() === seats, id + ' 切换后座位漂移');
      }
    }
    stats.push({ id, near: near.tris, mid: mid.tris, draws: near.draws });
  }
  for (const [tier, car, bike] of [
    ['high', 32, 24],
    ['balanced', 27, 20],
    ['mobile', 22, 16],
  ]) {
    for (const [id, d] of [
      ['r34', car],
      ['ninebot', bike],
    ]) {
      check(
        roadDetailLevel(id, tier, (d + 1) ** 2, 0) === 0 && roadDetailLevel(id, tier, (d - 1) ** 2, 1) === 1,
        id + ' 距离迟滞失效',
      );
      check(
        roadDetailLevel(id, tier, (d + 3) ** 2, 0) === 1 && roadDetailLevel(id, tier, (d - 3) ** 2, 1) === 0,
        id + ' 距离切换失效',
      );
    }
  }
  // Include the deployable bike even though it has no separate garage tile.
  for (const id of [...VEHICLE_CATALOG.map((v) => v.id), 'motocompo']) {
    const vehicle = buildRealRemoteVehicle(id);
    check(vehicle.isRealModel, id + ' 使用了替代模型');
    check(vehicle.seatLayouts.length > 0, id + ' 缺失驾驶位');
    check(
      vehicle.seatLayouts.every((s) => [s.x, s.y, s.z, s.pitch].every(Number.isFinite)),
      id + ' 非法座位',
    );
    const bike = isTwoWheelerVehicle(id) || id === 'motocompo';
    inspectLevels(id, vehicle, { maxTris: bike ? 5800 : 11000, maxDraws: bike ? 7 : 12 });
    const animate = (active) => {
      vehicle.setHeadlights(active);
      vehicle.setStallOpen(active, true);
      vehicle.setAwningOpen(active, true);
      vehicle.setBootOpen(active, true);
      for (let i = 0; i < 30; i++)
        vehicle.update(0.05, {
          speed: active ? 0 : 11,
          parked: active,
          braking: active,
          headlightsOn: active,
          isNight: active,
          nightFactor: +active,
        });
      if (['nightvan', 'flowertruck'].includes(id)) check(vehicle.getStallOpen() === active, id + ' 摊位');
      if (id === 'yepcamp') check(vehicle.getAwningOpen() === active, id + ' 遮阳棚');
      if (id === 'citymoto') {
        check(vehicle.getBootOpen() === active, id + ' 尾门');
        vehicle.setMotoStowed(active);
        check(vehicle.group.getObjectByName('StowedMotocompo')?.visible === active, id + ' 收纳');
      }
      if (id === 'countach') check(Math.abs(vehicle.getDoorOpening() - Number(active)) < 0.01, '剪刀门');
      if (['rx7', 'ae86'].includes(id))
        check(Math.abs(vehicle.getPopupProgress() - Number(active)) < 0.02, id + ' 跳灯');
    };
    animate(true);
    if (id === 'motocompo') {
      const lights = vehicle.group.getObjectByName('MotocompoLights');
      check(lights?.visible, '小摩托前后灯未开启');
      vehicle.update(0.05, { headlightsOn: false, braking: true });
      check(
        lights.visible && lights.geometry.attributes.position.array.every((v, i) => i % 3 !== 2 || v < 0),
        '小摩托单独刹车时误亮前灯',
      );
      vehicle.update(0.05, { headlightsOn: false, braking: false });
      check(!lights.visible, '小摩托未关闭灯组');
    }
    if (id === 'ninebot') vehicle.applyMods({ windscreen: true, spoiler: true, underglow: 'cyan' });
    vehicle.setLod(1);
    inspect(id, vehicle.group, true);
    vehicle.setLod(0);
    inspect(id, vehicle.group, true);
    render(id, vehicle.group);
    animate(false);
    vehicle.dispose();
  }
  // Enable the rider-only glow mesh before eviction. The remote variant
  // doesn't allocate it and wouldn't catch a leaked bone texture here.
  for (const [id, create] of Object.entries({ ...classicMotoFactories, ...performanceMotoFactories })) {
    const bike = create(null, { isRemote: false });
    bike.update(0.02, { headlightsOn: true, hazardsOn: true, isNight: true, steer: 0.32 });
    bike.group.visible = true;
    render(id, bike.group);
    const skins = [];
    bike.group.traverseVisible((m) => {
      if (m.isSkinnedMesh) skins.push(m.skeleton);
    });
    check(skins.length === 2 && new Set(skins).size === 1, id + ' 灯组未共享骨骼');
    check(skins[0].boneTexture, id + ' 骨骼未上传');
    bike.dispose();
    check(!skins[0].boneTexture, id + ' 骨骼纹理未释放');
  }
  // All the tyre spots and the body must batch into a single local draw.
  for (const [id, factory, dims, bike] of [
    ['ae86', createAE86, AE86_DIMS, false],
    ['ninebot', createNinebotScooter, NINEBOT_DIMS, true],
  ]) {
    const vehicle = factory(null);
    vehicle.group.visible = true;
    render(id, vehicle.group);
    const { calls, triangles } = renderer.info.render;
    const sync = (extra = {}) => syncVehicleGroundContact(vehicle, dims, { grounded: true, ...extra }, bike);
    sync();
    const patch = vehicle.group.getObjectByName('VehicleGroundContact');
    check(patch?.visible && !patch.castShadow && !patch.material.depthWrite, id + ' 贴地阴影渲染状态');
    check(isShared(patch.material.map) && !isShared(patch.geometry), id + ' 贴地阴影未复用贴图或误用共享几何');
    inspect(id, patch);
    render(id, vehicle.group);
    check(
      renderer.info.render.calls === calls + 1 && renderer.info.render.triangles === triangles + (bike ? 6 : 10),
      id + ' 轮胎与车底阴影超出一次绘制',
    );
    sync({ grounded: false });
    check(!patch.visible, id + ' 腾空后阴影仍跟随车身');
    if (bike) {
      sync({ tippedOver: true });
      check(!patch.visible, id + ' 倒地后仍有轮胎阴影');
      sync({ wheelie: 0.48 });
      check(patch.visible && patch.geometry.drawRange.count === 12, id + ' 翘头时前轮阴影未收起');
    }
    sync({ speed: -4 });
    check(patch.visible && (!bike || patch.geometry.drawRange.count === 18), id + ' 倒车时阴影缺失');
    let released = false;
    patch.geometry.addEventListener('dispose', () => (released = true));
    vehicle.dispose();
    check(released, id + ' 车底阴影未回收');
  }

  // Water spray and custom coloured smoke share one particle pool. A
  // transition may overlap, but the spray must keep its own colour.
  const smoke = createDriftSmokeSystem({ poolSize: 32 });
  const particles = smoke.mesh,
    alpha = particles.geometry.attributes.aAlpha;
  const wheel = { active: true, x: 0, y: 0, z: 0, heading: 0, speed: 23, intensity: 0.8, halfTrack: 0.62 };
  smoke.update(0.05, camera, { ...wheel, spray: true });
  check(particles.count === smoke.activeCount && particles.count === 2, '雨雾活跃范围错误');
  check(alpha.getX(0) < 0 && alpha.getX(1) < 0, '轮胎雨雾颜色通道');
  particles.updateMatrixWorld();
  scene.add(particles);
  renderer.render(scene, camera);
  scene.remove(particles);
  check(renderer.info.render.calls === 1, '轮胎雨雾增加了额外绘制');
  smoke.update(0.05, camera, { ...wheel, smokeId: 'gold' });
  check(smoke.getSmokeColor() === 'golden_stardust' && particles.count === 32, '彩烟星尘索引变化');
  check(alpha.array.some((x) => x < 0) && alpha.array.some((x) => x > 0), '彩烟和雨雾混合错误');
  for (let i = 0; i < 6; i++) smoke.update(0.05, camera, { active: false, smokeId: 'white' });
  check(particles.count > 0 && particles.count === smoke.activeCount, '彩烟切换后提交了闲置粒子');
  check(
    alpha.array.slice(0, particles.count).every((x) => x > 0),
    '短时雨雾未回收',
  );
  for (let i = 0; i < 30; i++) smoke.update(0.05, camera);
  check(!particles.visible && !particles.count && !smoke.activeCount, '胎烟自然回收失败');
  smoke.update(0.05, camera, { ...wheel, spray: true, halfTrack: 0 });
  check(particles.count === 1, '两轮车生成双排水雾');
  smoke.clear();
  check(!particles.visible && !particles.count && !smoke.activeCount, '收车后胎烟未清理');
  smoke.dispose();
  const a = createNinebotScooter(null),
    b = createNinebotScooter(null);
  for (const windscreen of [false, true, false]) {
    a.applyMods({ windscreen, spoiler: true });
    b.applyMods({ windscreen, spoiler: false });
    const uv = a.parts.forkMesh.geometry.attributes.uv;
    const other = b.parts.forkMesh.geometry.attributes.uv;
    check(uv !== other, '九号速度表的 UV 错误共享');
    const before = other.array.slice();
    a.update(0.016, { speed: 0 });
    const zero = uv.array.slice();
    a.update(0.016, { speed: 13.1 });
    check(
      uv.array.some((v, i) => zero[i] !== v),
      '九号速度表未更新',
    );
    check(
      other.array.every((v, i) => before[i] === v),
      '九号速度表串车',
    );
    const version = uv.version;
    a.update(0.016, { speed: 13.1 });
    check(version === uv.version, '匀速时重复上传速度表');
  }
  a.dispose();
  b.dispose();
  for (const [id, factory, maxTris] of [
    ['ebike', createEBike, 3000],
    ['taxi', createLiuzhouTaxi, 6300],
    ['bus', createLiujiangNightBus, 14000],
  ]) {
    const model = factory(null, { isRemote: true });
    inspectLevels(id, model, { maxTris, maxDraws: 11 });
    model.dispose();
  }
  for (const { id } of WATERCRAFT_CATALOG) {
    const boat = createWatercraftModel(id, { isRemote: true });
    inspectLevels(id, boat, { maxTris: 15000, maxDraws: 9 });
    boat.setNightMix(1);
    boat.setSteer(0.2);
    boat.setCaptainVisible(true);
    boat.setLod(2);
    check(!boat.group.visible, id + ' 远处未隐藏');
    boat.setLod(0);
    check(boat.group.visible, id + ' 近处未恢复');
    render(id, boat.group);
    boat.dispose();
  }
  for (const id of ['waterBus', 'feifanYacht', 'jinlongBoat']) {
    const boat = createLandmarkVesselInstance(id);
    inspectLevels(id, boat, { maxTris: 16000, maxDraws: 5, levels: false, remote: false });
    boat.update(0.016, { nightFactor: 1 });
    boat.setClayMode(true);
    check(!boat.group.getObjectByName(id + '_Lamps')?.visible, id + ' 白模灯组仍然可见');
    render(id, boat.group);
    boat.setClayMode(false);
    boat.dispose();
  }
  const mats = createLuobozhouBarMaterials();
  const ferry = createBaliShuttleYachtMesh({ mats });
  inspectLevels('ferry', ferry, { maxTris: 9600, maxDraws: 13, levels: false, remote: false });
  ferry.updateWake(1, 8);
  ferry.setNightMix(1);
  render('ferry', ferry.group);
  ferry.dispose();
  mats.dispose();
  const drone = createDroneMeshInstance();
  for (const id of ['drone_mini', 'drone_pro']) {
    drone.setModel(id);
    inspectLevels(id, drone, { maxTris: 4600, maxDraws: 6, levels: false, remote: false });
    const slots = drone.rotorHubs;
    const blades = slots[0].bladeMesh;
    const version = blades.instanceMatrix.version;
    drone.spinRotors(0.016);
    check(blades.instanceMatrix.version > version && blades.count === 4, id + ' 桨叶状态');
    check(
      slots.filter((s) => s.dir > 0).length === 2 && slots.filter((s) => s.dir < 0).length === 2,
      id + ' 桨叶转向',
    );
    const m = new T.Matrix4();
    for (const [idx, s] of slots.entries()) {
      blades.getMatrixAt(idx, m);
      check(
        m.elements.every((v, i) => Math.abs(v - s.hub.matrix.elements[i]) < 1e-5),
        id + ' 旋翼错位 ' + idx,
      );
    }
  }
  drone.dispose();
  check(!disposed.length, '误释放共享资源 ' + disposed.slice(0, 4).join(', '));
  check(renderer.getContext().getError() === 0, 'WebGL 错误');
  renderer.dispose();

  // Use the real crossing detector. Switching modes must hide the driving
  // overlay, without freezing the bonus window or triggering a second reward.
  const { createStreetSpeedTraps } = await import('/src/game/StreetSpeedTraps.js');
  const { modelPlates, modelPlateStyle, readVehiclePlate } = await import('/src/player/VehiclePlates.js');
  const player = { mode: 'drive', activeVehicle: 'r34', position: new T.Vector3(), vehicleInfo: { speedKmh: 106 } };
  let equipped = '';
  const progressStore = {
    getActivePlate: () => equipped,
    getOwnedPlates: () => [{ plateText: '桂B·P2312', style: 'gold' }],
  };
  check(!readVehiclePlate(progressStore, 'r34').plateText, '车身样牌被误认为已拥有车牌');
  check(modelPlates.cb400 === '桂B·C400F' && modelPlateStyle('cb400') === 'motorcycle', '摩托车样牌不匹配');
  check(modelPlateStyle('miniev') === 'emerald_gold', '新能源样牌配色不匹配');
  check(
    readVehiclePlate({ getActivePlate: () => ({ text: '桂B·A0111', style: 'lime' }) }, 'r34').plateStyle === 'lime',
    '预览车牌缺少配色',
  );
  const gates = createStreetSpeedTraps({ player, progressStore });
  let pulses = 0;
  gates.onTrigger(() => pulses++);
  const gate = gates.sites.find((s) => s.id === 'wenhui-bridge');
  const tick = (steps) => {
    for (let i = 0; i < steps; ++i) gates.update(0.1);
  };
  for (const d of [-4, 1]) {
    player.position.set(gate.x + Math.sin(gate.yaw) * d, gate.y, gate.z + Math.cos(gate.yaw) * d);
    tick(1);
  }
  const score = document.querySelector('.lz-speedtrap-banner');
  const chain = document.querySelector('.lz-st-chain-pill');
  check(score?.classList.contains('is-show') && chain?.hidden, '抓拍时连穿计时条未互斥');
  const sample = score.querySelector('.lz-st-plate');
  check(sample.textContent === '桂B·R3402' && sample.classList.contains('sample'), '抓拍与 R34 车身样牌不匹配');
  check(score.getBoundingClientRect().top > 120, '抓拍遮挡顶部导航');
  tick(41);
  check(!score.classList.contains('is-show') && !chain.hidden && chain.textContent.includes('1/6'), '连穿计时未显示');
  const remaining = gates.getChainState().chainTimerSec;
  player.mode = 'foot';
  tick(11);
  check(chain.hidden, '下车后连穿计时遮挡界面');
  player.mode = 'ride';
  player.activeVehicle = 'ninebot';
  tick(1);
  check(!chain.hidden && chain.getBoundingClientRect().top > 120, '重新上车后连穿提示缺失或遮挡导航');
  const resumed = gates.getChainState();
  check(resumed.chainTimerSec < remaining && resumed.chainCount === 1 && pulses === 1, '换车时连穿计时或结算错误');
  tick(960);
  check(chain.hidden && !gates.getChainState().chainCount && pulses === 1, '连穿结束时未清理或重复触发');
  equipped = '桂B·P2312';
  player.position.set(gate.x - Math.sin(gate.yaw) * 4, gate.y, gate.z - Math.cos(gate.yaw) * 4);
  tick(1);
  const customPlate = score.querySelector('.lz-st-plate');
  check(
    pulses === 2 &&
      customPlate.textContent === equipped &&
      customPlate.classList.contains('style-gold') &&
      !customPlate.classList.contains('sample'),
    '已装备车牌的号码或配色未正确显示',
  );
  gates.dispose();
  check(!score.isConnected && !chain.isConnected, '销毁后留有测速提示');
  return stats;
}

const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-500));
  });
  // Supply only the same ES modules the development server would serve.
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>',
      });
    if (!/^\/(src|node_modules\/three)\/.+\.js$/.test(path)) return route.abort();
    return route.fulfill({ path: join(root, path) });
  });
  await page.goto('http://127.0.0.1/');
  const rows = await page.evaluate(checkFleet);
  console.table(rows);
  assert.deepEqual(errors, []);
  console.log('载具检验通过，共 ' + rows.length + ' 款。');
} finally {
  await browser.close();
}
