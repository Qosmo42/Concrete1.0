import * as THREE from 'three';
import { addClockCourt } from './ClockCourt.js';
import { addMuseumCourt } from './MuseumCourt.js';
import { addSquareGallery } from './SquareGallery.js';
import { addDepartureStop } from './../landmarks/liudong/ShuttleStop.js';
import { buildLiudong } from '../landmarks/liudong/Liudong.js';
import { inLiudong, LD_X, LD_Z } from '../landmarks/liudong/LiudongPlan.js';
import { addJiaheGarden } from './JiaheGarden.js';
import { addShuguangGarden } from './ShuguangGarden.js';
import { addShophouses } from './ShophouseBlocks.js';
import { addTrailFlowers } from '../landmarks/maanshan-yufeng/ForestFloor.js';
import { addSummitGarden } from './SummitGarden.js';
import { addYaobuLanes } from './YaobuLanes.js';
import { addOldTownRoofs } from './OldTownRoofs.js';
import { addGubuStreet } from './GubuStreet.js';
import { addGubuResidences } from './GubuResidences.js';
import { addLiuhouPark } from './LiuhouPark.js';
import { addBaysideCourt } from './BaysideCourt.js';
import { addPortGarden } from './PortGarden.js';
import { streetCamera } from './StreetCamera.js';
import { addLongchengSkyline } from './LongchengSkyline.js';
import { addLongchengRoofs } from './LongchengRoofs.js';
import { addLongchengSquare } from './LongchengSquare.js';
export { createCityNotebook } from '../../game/CityNotebook.js';
export { prepareShophouses } from './ShophousePlan.js';
export { updateStreetClock } from '../../game/CityRhythm.js';

// 细节与远景各按自己的半径裁剪，俯瞰时只保留城市轮廓。碰撞由同一份几何在初始化后统一收录，
// 与运行中的可见性、浏览器画质和室内镜头无关。
export async function createLivingDistricts({
  parent,
  lib,
  collision,
  mapCtx,
  geometryData,
  yieldIfNeeded,
  water,
  deferLandmarks = false,
}) {
  const city = new THREE.Group();
  city.name = 'LivingDistricts';
  city.userData.noMerge = true;
  parent.add(city);
  const groups = [];
  function zone(name, x, z, reach, compact = reach * 0.7, target = city) {
    const group = new THREE.Group();
    group.name = name;
    group.userData.noMerge = true;
    groups.push({ group, x, z, reach, compact });
    target.add(group);
    return group;
  }
  function surface(x, z, y) {
    const h = y ?? mapCtx.sampleHeight(x, z) + 0.18;
    const hit = collision.sampleWalkableY(x, z, h);
    return Number.isFinite(hit?.y) ? hit.y : h;
  }
  const ctx = { lib, collision, mapCtx, geometryData, surface, zone };
  for (const build of [
    addLongchengSquare,
    addLongchengSkyline,
    addLongchengRoofs,
    addPortGarden,
    addClockCourt,
    addBaysideCourt,
    addLiuhouPark,
    addSquareGallery,
    addOldTownRoofs,
    addYaobuLanes,
    addSummitGarden,
    addTrailFlowers,
    addShophouses,
    addShuguangGarden,
    addJiaheGarden,
    addDepartureStop,
  ]) {
    build(ctx);
    await yieldIfNeeded(100);
  }
  collision.registerCustomSurfaceProvider('street-sightlines', streetCamera(lib));
  let lastX = Infinity,
    lastY = Infinity,
    lastZ = Infinity,
    wasCompact = null;
  // 外围地标有独立的分批加载。先登记它的地面，再建摊车、店铺和座位，
  // 最后由主流程一次性收录整组障碍，避免先落到地形上，铺地出现后吃掉车轮。
  const mounted = new Set();
  function mountForLandmark(key, target) {
    if (mounted.has(key) || !['gubuXinshidaiHub', 'liuzhouMuseum'].includes(key)) return;
    const local = { lib, collision, mapCtx, surface, zone: (name, x, z, r, c) => zone(name, x, z, r, c, target) };
    if (key === 'liuzhouMuseum') addMuseumCourt(local);
    else {
      addGubuResidences(local);
      addGubuStreet(local);
    }
    mounted.add(key);
    wasCompact = null;
  }
  if (!deferLandmarks) {
    for (const id of ['gubuXinshidaiHub', 'liuzhouMuseum']) mountForLandmark(id, city);
  }
  // 独立游览区只在首次乘车、好友会合或恢复位置时构建一次，加入已就绪的障碍网格。
  let piano = null;
  function mountExcursion(x, z, obstacles) {
    if (!inLiudong(x, z) || mounted.has('liudong')) return;
    const area = zone('LiudongExhibitionPark', LD_X, LD_Z, 932, 854);
    piano = buildLiudong(area, lib, water);
    area.updateMatrixWorld(true);
    obstacles.addStaticLayer(area);
    mounted.add('liudong');
    wasCompact = null;
  }
  function update(camera, mobile) {
    const { x, y, z } = camera;
    if (wasCompact === mobile && (x - lastX) ** 2 + (z - lastZ) ** 2 + (y - lastY) ** 2 < 4) return;
    lastX = x;
    lastY = y;
    lastZ = z;
    wasCompact = mobile;
    for (const site of groups) {
      const reach = (mobile ? site.compact : site.reach) * (site.group.visible ? 1.083 : 1);
      site.group.visible = (x - site.x) ** 2 + (z - site.z) ** 2 + (y * 0.69) ** 2 < reach * reach;
    }
  }
  return {
    city,
    update,
    mountForLandmark,
    mountExcursion,
    get piano() {
      return piano;
    },
  };
}
