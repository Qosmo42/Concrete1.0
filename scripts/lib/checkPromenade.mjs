import * as THREE from 'three';
import { ClayToonMaterialLibrary } from '../../src/engine/ClayToonMaterials.js';
import { measureAsset } from '../../src/player/ProceduralAssetUtils.js';
import { createPlayerApartmentLayer } from '../../src/map/landmarks/PlayerApartmentBuilding.js';
import { distToLiujiangRoad, FENGQING_DEFAULT_DATUMS } from '../../src/map/landmarks/fengqing-port/FengqingKit.js';
import { createFengqingPlazaAndQuayside } from '../../src/map/landmarks/fengqing-port/FengqingPlazaAndQuayside.js';
import { createFengqingGatehouseAndParking } from '../../src/map/landmarks/fengqing-port/FengqingGatehouseAndParking.js';
import { createFengqingVendors } from '../../src/map/landmarks/fengqing-port/FengqingVendors.js';
import { CARTS } from '../../src/map/landmarks/fengqing-port/FengqingSnackCarts.js';

// 梁侧灯筒不得侵入车道净空。灯画紧贴原窗，不进入静态障碍与可走表面。
function checkArcade(check, root, materials, datums) {
  const east = createFengqingGatehouseAndParking(datums, null, materials);
  root.add(east);
  const runs = ['FengqingRiverArcade', 'FengqingRiverArcadeEast'].map(name => root.getObjectByName(name));
  const stats = runs.map(o => measureAsset(o));
  check('下穿画廊与东侧橱窗合计至多六批，无实时光与动态投影',
    stats.every(s => s.meshes === 3 && s.tris > 0 && s.tris <= 5000 && !s.lights && !s.shadows), stats);
  const meshes = runs.flatMap(group => group.children);
  let intrusion = 0;
  for (const obj of meshes) {
    const p = obj.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (!Number.isFinite(x + y + z) ||
        (y < datums.roadY + 3.8 && distToLiujiangRoad(x, z) < 5.2)) intrusion++;
    }
  }
  check('画廊不新增可走面或障碍，灯具避开柳江路 3.8 米净高',
    intrusion === 0 && meshes.every(o => o.userData.obstacle === false && o.userData.walkable === false), { intrusion });
  check('两区展画都有完整有效的图集坐标', runs.every(group => {
    const { position, uv } = group.getObjectByName(group.name + '_paint').geometry.attributes;
    return uv.count === position.count && uv.array.every(x => x > 0 && x < 1);
  }));
  return runs;
}

export function checkArrivalArt(check) {
  const materials = new ClayToonMaterialLibrary();
  const home = createPlayerApartmentLayer(null, null, materials);
  const exterior = measureAsset(home.getObjectByName('PlayerApartment_Exterior'));
  check('公寓花池、彩窗和檐下光照不新增实时灯，外立面至多六份材质',
    !measureAsset(home).lights && exterior.uniqueMats <= 6 && !!home.getObjectByName('PlayerApartment_PorchBlossoms'), exterior);

  const { roomBounds: room, outdoorPetalScale: petalScale } = home.userData.apartment;
  const y = room.minY + 1.55;
  const at = (z) => petalScale((room.minX + room.maxX) / 2, y, z);
  check('客厅及窗内不飘花，玻璃外渐显，楼上楼下不受影响',
    at(room.maxZ) === 0 && at(room.minZ) === 0 && at(room.maxZ + 1.2) > 0 &&
    at(room.maxZ + 1.2) < 1 && at(room.maxZ + 2) === 1 &&
    petalScale(room.minX, room.minY - 2, room.minZ) === 1 && petalScale(room.maxX, room.maxY + 2, room.maxZ) === 1);

  const datums = FENGQING_DEFAULT_DATUMS;
  const port = createFengqingPlazaAndQuayside(datums, null, materials);
  const promenade = port.getObjectByName('FengqingPromenade');
  const paving = promenade.getObjectByName('FengqingPromenadePaving');
  const soil = port.getObjectByName('UpperPlazaRimSoil');
  const budget = measureAsset(promenade);
  check('风情港上层的花叶、灯饰与餐车静态预算含全部实例', budget.lights === 0 &&
    budget.tris <= 90000 && budget.meshes <= 22 && budget.shadows <= 7, budget);
  const floor = paving.geometry.attributes;
  check('步道保留地面，花土不改变行走高度，纹理坐标完整',
    paving.userData.walkable === true && !paving.userData.obstacle &&
    soil.userData.walkable === false && soil.userData.obstacle === false &&
    [floor.uv, floor.uv1, floor.color].every(a => a.count === floor.position.count && a.array.every(Number.isFinite)));
  const trunks = promenade.getObjectByName('FengqingAvenue_Trunks');
  check('树干和餐车柜体均为实体',
    trunks.userData.obstacle === true && CARTS.length === 2 && CARTS.every(({ id }) =>
      promenade.getObjectByName('PortCart_' + id).getObjectByName('CartCountersAndUprights').userData.obstacle === true));

  const arcades = checkArcade(check, port, materials, datums);
  const camera = new THREE.PerspectiveCamera();
  const circles = new Map();
  const collision = {
    setDynamicCircle(id, shape) { circles.set(id, shape); },
    removeDynamicCircle(id) { circles.delete(id); },
  };
  const obstacleGrid = { blockedAt: () => false };
  camera.position.set(-461, datums.deckY + 1.6, 451);
  const live = createFengqingVendors(port, materials, datums.deckY, { camera, collision, obstacleGrid });
  const vendors = port.getObjectByName('FengqingVendors');
  const detail = port.getObjectByName('FengqingPromenadeDetails');
  const people = measureAsset(vendors);
  check('两位摊主复用街头人物骨架，有独立的动态碰撞且不投射实时灯',
    circles.size === 2 && people.tris <= 8400 && !people.lights && !people.shadows && vendors.visible && detail.visible,
    people);
  // 抬头、低头、拌粉时都不能将碗口翻转。
  const bowl = vendors.getObjectByName('PropBowl');
  let minUp = 1;
  for (let i = 0; i < 120; i++) {
    live.update(1 / 12, i / 12);
    const q = bowl.getWorldQuaternion(new THREE.Quaternion());
    minUp = Math.min(minUp, new THREE.Vector3(0, 1, 0).applyQuaternion(q).y);
  }
  check('摊主动作循环中碗口保持向上', minUp > .999);
  camera.position.set(-55, 55, 348);
  live.update(.16, 10);
  check('远景隐藏花叶、摊主和水汽，保留地面及碰撞',
    !vendors.visible && !detail.visible && paving.visible && circles.size === 2);
  check('离开风情港后关闭画廊细节', arcades.every(group => !group.visible));
  camera.position.set(-461, datums.deckY + 1.6, 451);
  live.update(.16, 10.2);
  check('走回步道时恢复两段橱窗', arcades.every(group => group.visible));
  check('回到风情港重新显示近景和两位摊主', vendors.visible && detail.visible && circles.size === 2);
  live.dispose();
  check('卸载时移除人物及其动态碰撞', circles.size === 0 && !port.getObjectByName('FengqingVendors'));
}

// 读实际生产构建在静态合批后注册的场景和碰撞，保持游戏原有位置、时间与玩法。
export function readPromenade() {
  const m = window.__MAP_STUDIO__;
  const port = m.fengqingPort, deck = port.userData.datums.deckY;
  const vendors = port.getObjectByName('FengqingVendors');
  const circles = m.collision.getDebugSnapshot(-451, 445, 10).dynamicCircles
    .filter(c => String(c.id).startsWith('fq-vendor-') && c.tag === 'npc');
  const blocked = (x, z) => m.obstacleGrid.blockedAt(x, z, .28, deck + .28, deck + 1.72);
  const countertop = circles.filter(c =>
    vendors?.getObjectByName('PortVendor_' + c.id.slice('fq-vendor-'.length)) && blocked(c.cx, c.cz + .54));
  const closed = [];
  for (let x = -507; x <= -445; x += .5) {
    const { y } = m.collision.sampleWalkableY(x, 451, deck);
    if (Math.abs(y - deck) > .04 || blocked(x, 451)) closed.push([x, y]);
  }
  // 按 PlayerController.stepMove 在两端较高的脚点检测身体。单独探测路缘缝隙的低点会误判台阶。
  const west = [];
  for (const dir of [-1, 1]) {
    const start = dir < 0 ? 463 : 450;
    let previous = m.collision.sampleWalkableY(-528, start - dir * .5, -1.9).y;
    for (let i = 0; i <= 26; i++) {
      const z = start + dir * i * .5;
      const { y } = m.collision.sampleWalkableY(-528, z, previous);
      const foot = Math.max(y, previous);
      if (!(y > -2.5 && y < -.7) || m.obstacleGrid.blockedAt(-528, z, .32 * .85, foot + .24, foot + 1.7)) {
        west.push([z, y, dir]);
      }
      previous = y;
    }
  }
  return {
    west,
    actors: circles.length,
    countertop: countertop.length,
    steam: !!vendors?.getObjectByName('NoodlePotSteam')?.visible,
    closed,
    between: !blocked(-450.7, 444.85),
  };
}
