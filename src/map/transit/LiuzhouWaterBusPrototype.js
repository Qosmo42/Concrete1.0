import * as THREE from 'three';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import {
  getBailiLiujiangFleetPrototypes,
  createLandmarkVesselInstance,
} from './BailiLiujiangFleet.js';

/**
 * 柳州水上公交 302（实拍 1:1 复刻金黄车厢 + 钢蓝船壳 + 双弧肋拱 + 鲨鱼鳍尾翼）独立原型入口
 *
 * 直接复用 `BailiLiujiangFleet.js` 中按柳州实拍照片打造的 13.6m × 3.5m 单层水巴原型
 * （`MeshToonMaterial` + `getAnimeToonGradient('crisp3')` + 高通透玻璃窗 + 1024×512 铭牌图集 + GLSL 尾浪），
 * 保持与单品样式验证脚本 100% 接口兼容。
 */

export const WATER_BUS_PROTO_DIMS = Object.freeze({
  length: 19.6,
  width: 4.9,
  height: 5.27,
  halfW: 2.45,
  halfL: 9.8,
  draft: 0.55,
  deckY: 0.89,
  cabinTopY: 3.32,
});

export function getWaterBusSharedPrototype() {
  const fleet = getBailiLiujiangFleetPrototypes();
  const wb = fleet.waterBus;
  // 保障显式绑定 crisp3 Toon 梯度
  if (!wb.paint.gradientMap) {
    wb.paint.gradientMap = getAnimeToonGradient('crisp3');
  }
  return {
    body: wb.body,
    glass: wb.glass,
    signs: wb.signs,
    lamps: wb.lamps,
    wake: fleet.wakeGeo,
    paint: wb.paint,
    lettering: wb.lettering,
    glazing: wb.glazing,
    lampsMat: wb.lampsMat,
    dims: wb.dims,
  };
}

export function createLiuzhouWaterBusPrototype(materials = null, { includeWake = true } = {}) {
  const inst = createLandmarkVesselInstance('waterBus', materials, { includeWake });
  // 保持 MeshToonMaterial 校验契约兼容
  if (inst?.getPrototypeParts) {
    const parts = inst.getPrototypeParts();
    if (parts?.materials?.paint instanceof THREE.MeshToonMaterial && !parts.materials.paint.gradientMap) {
      parts.materials.paint.gradientMap = getAnimeToonGradient('crisp3');
    }
  }
  return inst;
}
