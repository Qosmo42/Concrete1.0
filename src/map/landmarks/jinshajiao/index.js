import * as THREE from 'three';
import { resolveJinshajiaoDatums } from './JinshajiaoKit.js';
import { createJinshajiaoShipDeck } from './JinshajiaoShipDeck.js';
import { createJinshajiaoWavePlazaAndBeaches } from './JinshajiaoWavePlazaAndBeaches.js';
import { createJinshajiaoPromenadeAndLandscape } from './JinshajiaoPromenadeAndLandscape.js';

/**
 * 阶段 4.6「柳州金沙角（船形观景台 × 波浪广场 × 南北双人工沙滩 × 北侧木栈桥 × 同心圆入口广场与滨江绿廊）」
 * 总装配入口（Clean-Slate 模块化组装）
 * - 统一调用 `resolveJinshajiaoDatums(mapCtx)` 同步全区 3 大模块共 6 个独立命名子 THREE.Group 的基准标高；
 * - 严格保留全部 6 个独立命名子 Group 并挂入 `userData.subGroups`，支持按名称单独检索、显隐或局部精修。
 */

const MODULE_SPECS = [
  {
    key: 'shipDeck',
    label: '金沙角船形悬挑亲水观景台（双层实心船壳/4处凹进圆舷窗/海青玻璃三角眺望台/船艏桅杆与阶梯门厅）',
    factory: createJinshajiaoShipDeck,
  },
  {
    key: 'wavePlazaAndBeaches',
    label: '金沙角波浪广场与南北双人工金色沙滩（4道S形波浪石带/弧形阶梯看台/南北弯月沙滩与挡沙石堰/北端木栈桥与4处江面浮台）',
    factory: createJinshajiaoWavePlazaAndBeaches,
  },
  {
    key: 'promenadeAndLandscape',
    label: '西侧同心圆入口广场、浮雕地标景墙、滨江观景遮阳长廊/白帆亭、20根景观灯柱与椰林乔木绿带',
    factory: createJinshajiaoPromenadeAndLandscape,
  },
];

function measureGroup(group) {
  let triangles = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let instanceCount = 0;
  let outlineLines = 0;
  let nanVertices = 0;
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();

  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (obj.isLineSegments) {
      outlineLines++;
      return;
    }
    if (!obj.isMesh || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;

    const count = obj.isInstancedMesh ? obj.count : 1;
    const idx = obj.geometry.getIndex();
    const triPerInst = idx ? idx.count / 3 : pos.count / 3;
    triangles += Math.round(triPerInst * count);

    if (obj.isInstancedMesh) {
      instancedMeshes++;
      instanceCount += obj.count;
    } else {
      meshes++;
    }

    const arr = pos.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        nanVertices++;
        break;
      }
    }

    if (obj.isInstancedMesh && obj.instanceMatrix && obj.instanceMatrix.array) {
      const mArr = obj.instanceMatrix.array;
      for (let i = 0; i < mArr.length; i++) {
        if (!Number.isFinite(mArr[i])) {
          nanVertices++;
          break;
        }
      }
    }

    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (obj.isInstancedMesh) {
      if (typeof obj.computeBoundingBox === 'function') obj.computeBoundingBox();
      if (obj.boundingBox) {
        tmpBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(tmpBox);
      }
    } else if (obj.geometry.boundingBox) {
      tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      box.union(tmpBox);
    }
  });

  const round2 = (v) => Number(v.toFixed(2));
  return {
    name: group.name,
    triangles,
    meshes,
    instancedMeshes,
    instanceCount,
    outlineLines,
    nanVertices,
    bbox: box.isEmpty()
      ? null
      : {
          min: [round2(box.min.x), round2(box.min.y), round2(box.min.z)],
          max: [round2(box.max.x), round2(box.max.y), round2(box.max.z)],
        },
  };
}

/**
 * 构建并装配阶段 4.6 柳州金沙角地标群。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'JinshajiaoLandmark'`
 */
export function createJinshajiaoLayer(geometryData, mapCtx, materialLib) {
  const datums = resolveJinshajiaoDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'JinshajiaoLandmark';

  const moduleGroups = {};
  const subGroups = {};
  const subGroupStats = [];

  let totalTriangles = 0;
  let totalMeshes = 0;
  let totalInstancedMeshes = 0;
  let totalInstances = 0;
  let totalOutlineLines = 0;
  let totalNanVertices = 0;
  const totalBox = new THREE.Box3();

  for (const spec of MODULE_SPECS) {
    const modGroup = spec.factory(datums, mapCtx, materialLib, geometryData);
    if (!modGroup) continue;
    moduleGroups[spec.key] = modGroup;
    layerGroup.add(modGroup);

    for (const child of modGroup.children) {
      if (!child || !child.isGroup || !child.name) continue;
      subGroups[child.name] = child;
      const st = measureGroup(child);
      subGroupStats.push(st);
      totalTriangles += st.triangles;
      totalMeshes += st.meshes;
      totalInstancedMeshes += st.instancedMeshes;
      totalInstances += st.instanceCount;
      totalOutlineLines += st.outlineLines;
      totalNanVertices += st.nanVertices;
      if (st.bbox) {
        totalBox.expandByPoint(new THREE.Vector3(...st.bbox.min));
        totalBox.expandByPoint(new THREE.Vector3(...st.bbox.max));
      }
    }
  }

  const bbox = totalBox.isEmpty()
    ? null
    : {
        min: [
          Number(totalBox.min.x.toFixed(2)),
          Number(totalBox.min.y.toFixed(2)),
          Number(totalBox.min.z.toFixed(2)),
        ],
        max: [
          Number(totalBox.max.x.toFixed(2)),
          Number(totalBox.max.y.toFixed(2)),
          Number(totalBox.max.z.toFixed(2)),
        ],
      };

  layerGroup.userData.datums = datums;
  layerGroup.userData.moduleGroups = moduleGroups;
  layerGroup.userData.subGroups = subGroups;
  layerGroup.userData.stats = {
    name: layerGroup.name,
    moduleCount: Object.keys(moduleGroups).length,
    subGroupCount: subGroupStats.length,
    subGroupNames: subGroupStats.map((s) => s.name),
    // 兼容 maanshan-yufeng/index.js 命名与简洁汇总别名
    totalTriangles,
    totalMeshes,
    totalInstancedMeshes,
    totalInstances,
    totalOutlineLines,
    totalNanVertices,
    triangles: totalTriangles,
    meshes: totalMeshes,
    instancedMeshes: totalInstancedMeshes,
    instanceCount: totalInstances,
    outlineLines: totalOutlineLines,
    nanVertices: totalNanVertices,
    bbox,
    subGroups: subGroupStats,
  };

  return layerGroup;
}
