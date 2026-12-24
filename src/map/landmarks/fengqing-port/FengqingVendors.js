import { onDuty, streetUniforms } from '../../../game/CityRhythm.js';
import { steamPlume, counterMotion, servingGrip } from '../../../npc/CounterService.js';
import * as THREE from 'three';
import { createStreetAvatar, DEFAULT_LOOK, FEMALE_DEFAULT_LOOK } from '../../../player/StreetAvatar.js';
import { markShared, measureAsset } from '../../../player/ProceduralAssetUtils.js';
import { CARTS } from './FengqingSnackCarts.js';
import { promenadeMaterial } from '../../urban/PromenadeMaterials.js';

const COOK = {
  ...DEFAULT_LOOK, showBag: false, cap: 0x763c2c, hoodie: 0xffebc5,
  vest: 0xb04932, vestTrim: 0xffd599, mouthStyle: 'smile',
};
const SERVER = {
  ...FEMALE_DEFAULT_LOOK, showBag: false, hairStyle: 'bun', hoodie: 0xf4dcaf,
  vest: 0x267662, vestTrim: 0xf6c45b,
};

// 在地标静态合批及障碍注册之后挂载，避免把骨骼和热气并进地面或反复创建。
// 摊主固定在车厢内，无交易、任务或对话触发器。只有上肢动作，脚点和碰撞不漂移。
export function createFengqingVendors(parent, lib, deckY, { camera, collision, obstacleGrid }) {
  const group = new THREE.Group();
  group.name = 'FengqingVendors';
  group.userData.noMerge = true;
  const apronLight = markShared(promenadeMaterial(lib, { vertex: true, fill: .53, bounce: .29 }));
  const people = [];
  const details = ['FengqingPromenadeDetails', 'FengqingRiverArcade', 'FengqingRiverArcadeEast']
    .map(name => parent.getObjectByName(name)).filter(Boolean)
    .map(object => ({ object, bounds: new THREE.Box3().setFromObject(object) }));
  const steam = steamPlume(lib);
  const time=streetUniforms(lib).hour;
  for (const site of CARTS) {
    const {id,x,z,yaw,sweet}=site;
    const stand = new THREE.Group();
    stand.position.set(x, deckY, z);
    stand.rotation.y = yaw;
    if (!sweet) {
      steam.position.set(-.794, 1.355, .48);
      stand.add(steam);
    }
    group.add(stand);
    const localZ = -.145, y = deckY + .286;
    const cx = x + Math.sin(yaw) * localZ, cz = z + Math.cos(yaw) * localZ;
    // 脚点位于后挡与台面之间的 81 cm 车厢；仅在柜台上沿以上检查上身余量。
    if (obstacleGrid.blockedAt(cx, cz, .25, deckY + 1.06, y + 1.72)) continue;
    const actor = createStreetAvatar(lib, sweet ? SERVER : COOK, { isRemote: true });
    actor.name = `PortVendor_${id}`;
    actor.position.set(0, .286, localZ);
    actor.traverse((part) => {
      if (!part.isMesh) return;
      part.userData.obstacle = false; // collision-allow-passthrough: 动态圆覆盖摊主，手臂和骨骼不重复制障
      part.userData.walkable = false;
      part.castShadow = false;
      if (part.material?.isMeshToonMaterial && part.material.vertexColors) part.material = apronLight;
    });
    stand.add(actor);
    const key = `fq-vendor-${id}`;
    const circle={cx,cz,r:.28,yMin:y-.06,yMax:y+1.72,tag:'npc'};
    people.push({ key, actor, circle, stand, site, open:null, motion: counterMotion(sweet), grip: sweet ? null : servingGrip(actor) });
  }
  parent.add(group);
  group.userData.budget = measureAsset(group);

  function update(dt, elapsed) {
    const p = camera.position;
    // 花叶、树篦和两段橱窗分别做距离裁剪。缓冲区避免反复显隐，主结构与碰撞常驻。
    for (const { object, bounds } of details) {
      object.visible = bounds.distanceToPoint(p) < (object.visible ? 205 : 175);
    }
    const d2 = (p.x + 451) ** 2 + (p.y - deckY - 1) ** 2 + (p.z - 445) ** 2;
    let any=false;
    for(const seller of people){
      const open=onDuty(seller.site,time.value);
      if(open!==seller.open){
        seller.open=open;
        seller.stand.visible=open;
        if(open)collision.setDynamicCircle(seller.key,seller.circle);
        else collision.removeDynamicCircle(seller.key);
      }
      if(open)any=true;
    }
    group.visible = any && d2 < 84 * 84;
    if (!group.visible) return;
    steam.visible = d2 < 36 * 36;
    steam.material.uniforms.uTime.value = elapsed;
    for (const { actor, motion, grip, open } of people) {
      if(!open)continue;
      motion.emote.t = elapsed;
      actor.userData.animate(dt, motion);
      grip?.(elapsed);
    }
  }
  function dispose() {
    for (const { key, actor } of people) {
      collision.removeDynamicCircle(key);
      actor.dispose();
    }
    people.length = 0;
    steam.geometry.dispose();
    steam.material.dispose();
    apronLight.dispose();
    group.removeFromParent();
  }
  update(0, 0);
  return { update, dispose };
}
