import * as THREE from 'three';
import {
  getAnimeTreeGeometries,
  getAnimeTreeMaterials,
} from '../street/AnimeCityFurniture.js';

/**
 * 柳州全城半写实植物叶簇树林共享装配助手（Route 1 LookDev: RealisticFoliageHelper）
 * （src/map/urban/RealisticFoliageHelper.js）
 *
 * 彻底消灭所有几何球体/十二面体/二十面体「棒棒糖树」，统一复用带：
 * - 512×512 高密度独立尖卵叶簇镂空贴图（香樟 / 榕树 / 绿荫 / 洋紫荆 / 黄花风铃木）
 * - 256×256 灰褐纵裂树皮贴图与 4 叉自然分枝树干
 * - 25 片柔和穹弧 Alpha-Cutout 叶卡 + 球形柔化法线 + GPU 顶点微风摇曳
 * - 自动同步 `clay` / `toon` 模式、0 动态光源、极低 Draw Calls（按树种 InstancedMesh 合批）
 * - 严格遵守 Collision Contract：树干 `obstacle = true, extraObstacle = true`，树冠 `obstacle = false`
 */

const _dummy = new THREE.Object3D();

function deterministicYaw(x, z, seed = 0) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + seed * 37.719) * 43758.5453;
  return (s - Math.floor(s)) * Math.PI * 2;
}

/**
 * 获取共享半写实树木几何与材质包（自动绑定 materialLib 的 clay/toon 模式切换）
 */
export function getRealisticTreeBundle(materialLib = null) {
  const geometries = getAnimeTreeGeometries();
  const materials = getAnimeTreeMaterials(materialLib);
  return { geometries, materials };
}

/**
 * 批量装配半写实多树种 InstancedMesh 树林（默认 1 个树干 InstancedMesh + 每种实际出现的树种 1 个树冠 InstancedMesh）
 *
 * @param {THREE.Object3D} parentGroup
 * @param {Array<{x:number,y:number,z:number,scale?:number,sx?:number,sy?:number,sz?:number,rotY?:number,species?:string}>} trees
 * @param {object} [opts]
 * @returns {{ trunkMesh: THREE.InstancedMesh|null, crownMeshes: THREE.InstancedMesh[], extraObstacles: THREE.InstancedMesh[] }}
 */
export function mountRealisticTreeGroves(parentGroup, trees, opts = {}) {
  const result = { trunkMesh: null, crownMeshes: [], extraObstacles: [] };
  if (!parentGroup || !Array.isArray(trees) || trees.length === 0) return result;

  const prefix = opts.prefix || 'RealisticTrees';
  const materialLib = opts.materialLib || null;
  const trunkObstacle = opts.trunkObstacle !== false;
  const trunkExtraObstacle = opts.trunkExtraObstacle !== false;
  const castShadow = opts.castShadow !== false;
  const skipTrunks = Boolean(opts.skipTrunks);

  const { geometries, materials } = getRealisticTreeBundle(materialLib);

  const speciesMap = {
    camphor: { geo: geometries.treeCamphorCrownGeo, mat: materials.treeCamphorCrownMat, list: [] },
    banyan: { geo: geometries.treeBanyanCrownGeo, mat: materials.treeBanyanCrownMat, list: [] },
    green: { geo: geometries.treeGreenCrownGeo, mat: materials.treeGreenCrownMat, list: [] },
    bauhinia: { geo: geometries.treeBauhiniaCrownGeo, mat: materials.treeBauhiniaCrownMat, list: [] },
    golden: { geo: geometries.treeGoldenCrownGeo, mat: materials.treeGoldenCrownMat, list: [] },
  };

  const trunkMatrices = [];

  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) continue;
    const baseScale = Number.isFinite(t.scale) ? t.scale : 1.0;
    const sx = Number.isFinite(t.sx) ? t.sx : baseScale;
    const sy = Number.isFinite(t.sy) ? t.sy : baseScale;
    const sz = Number.isFinite(t.sz) ? t.sz : baseScale;
    const rotY = Number.isFinite(t.rotY) ? t.rotY : deterministicYaw(t.x, t.z, i);

    _dummy.position.set(t.x, t.y, t.z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    const mat4 = _dummy.matrix.clone();

    if (!skipTrunks) {
      trunkMatrices.push(mat4);
    }

    const spKey = speciesMap[t.species] ? t.species : 'camphor';
    speciesMap[spKey].list.push(mat4);
  }

  if (!skipTrunks && trunkMatrices.length > 0) {
    const trunkMesh = new THREE.InstancedMesh(geometries.treeTrunkGeo, materials.treeTrunkMat, trunkMatrices.length);
    trunkMesh.name = `${prefix}_Trunks`;
    for (let i = 0; i < trunkMatrices.length; i++) {
      trunkMesh.setMatrixAt(i, trunkMatrices[i]);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.castShadow = castShadow;
    trunkMesh.receiveShadow = true;
    trunkMesh.frustumCulled = false;
    trunkMesh.userData = {
      obstacle: trunkObstacle,
      walkable: false,
      skipAnimeOutline: true,
      ...(trunkExtraObstacle ? { extraObstacle: true } : {}),
    };
    parentGroup.add(trunkMesh);
    result.trunkMesh = trunkMesh;
    if (trunkObstacle && trunkExtraObstacle) {
      result.extraObstacles.push(trunkMesh);
    }
  }

  for (const [spKey, entry] of Object.entries(speciesMap)) {
    if (entry.list.length === 0) continue;
    const crownMesh = new THREE.InstancedMesh(entry.geo, entry.mat, entry.list.length);
    crownMesh.name = `${prefix}_Crown_${spKey}`;
    for (let i = 0; i < entry.list.length; i++) {
      crownMesh.setMatrixAt(i, entry.list[i]);
    }
    crownMesh.instanceMatrix.needsUpdate = true;
    crownMesh.castShadow = castShadow;
    crownMesh.receiveShadow = true;
    crownMesh.frustumCulled = false;
    crownMesh.userData = {
      obstacle: false, // collision-allow-passthrough: elevated botanical leaf-card tree canopy >= 2.7m above ground
      walkable: false,
      skipAnimeOutline: true,
    };
    parentGroup.add(crownMesh);
    result.crownMeshes.push(crownMesh);
  }

  return result;
}

export function addCanopyUplight(grove, lib) {
  for (const mesh of [grove.trunkMesh, ...grove.crownMeshes]) {
    if (!mesh) continue;
    mesh.frustumCulled = true;
    // 保留共享树冠的风动和白模逻辑。只在本区树下烘入灯笼的仰光，绝不修改全城共享材质。
    const source = mesh.material;
    const local = source.clone();
    local.customProgramCacheKey = () => source.customProgramCacheKey() + '_canopy_uplight';
    local.onBeforeCompile = (shader) => {
      source.onBeforeCompile(shader);
      shader.uniforms.uPortNight = lib.pbrUniforms.uNightFactor;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n varying float vUplight;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vUplight = 1.0 - .82 * smoothstep(1., 6.8, position.y);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n varying float vUplight; uniform float uPortNight;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * vec3(.54,.38,.29)
            * uPortNight * vUplight * (1. - uFoliageClay);`);
    };
    mesh.material = local;
  }
}
