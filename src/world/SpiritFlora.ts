import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import type { HerbType, SpiritHerb, ZoneId } from '../types/game';
import {
  getTerrainHeight,
  isFloraForbidden,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
} from './TerrainMath';
import {
  createHerbAuraMaterial,
  createQiDustMaterial,
  type FloatUniform,
  type WorldShaderUniforms,
} from './shaders';

/** 确定性线性同余伪随机数，确保场景布局美观稳定 */
function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

interface HerbVisualNode {
  data: SpiritHerb;
  baseQiValue: number;
  baseAgeYears: number;
  root: THREE.Group;
  plantGroup: THREE.Group;
  burstRing: THREE.Mesh;
  burstMat: THREE.MeshBasicNodeMaterial;
  maturedPillar: THREE.Mesh;
  maturedUniform: FloatUniform;
  activeUniform: FloatUniform;
  burstTimer: number;
  phase: number;
}

export interface SpiritFloraResult {
  group: THREE.Group;
  getHerbs: () => SpiritHerb[];
  collectHerb: (id: string) => SpiritHerb | null;
  respawnOrMatureHerb: (id: string) => SpiritHerb | null;
  resetHerbs: () => void;
  update: (dt: number, elapsed: number) => void;
}

interface HerbPlacementSpec {
  id: string;
  type: HerbType;
  zoneId: ZoneId;
  x: number;
  z: number;
}

const HERB_METADATA: Record<
  HerbType,
  { name: string; qiValue: number; ageYears: number; auraColor: string; primaryHex: string; emissiveHex: string }
> = {
  nichang: {
    name: '霓裳草',
    qiValue: 48,
    ageYears: 120,
    auraColor: '#4df7b8',
    primaryHex: '#63ffd0',
    emissiveHex: '#3ef0a8',
  },
  tianling: {
    name: '天灵果',
    qiValue: 64,
    ageYears: 240,
    auraColor: '#ffd863',
    primaryHex: '#ffcf54',
    emissiveHex: '#ffaa33',
  },
  lingzhi: {
    name: '千年灵芝',
    qiValue: 78,
    ageYears: 380,
    auraColor: '#c98aff',
    primaryHex: '#b366ff',
    emissiveHex: '#8f4dff',
  },
};

const HERB_PLACEMENTS: readonly HerbPlacementSpec[] = [
  // 黄枫谷主峰边缘灵脉（3 株）
  { id: 'herb_peak_1', type: 'nichang', zoneId: 'huangfeng_peak', x: -14.5, z: 11.5 },
  { id: 'herb_peak_2', type: 'tianling', zoneId: 'huangfeng_peak', x: 13.8, z: -13.2 },
  { id: 'herb_peak_3', type: 'lingzhi', zoneId: 'huangfeng_peak', x: -16.2, z: -11.5 },

  // 青竹灵林（6 株）
  { id: 'herb_bamboo_1', type: 'nichang', zoneId: 'bamboo_forest', x: -34.0, z: -15.0 },
  { id: 'herb_bamboo_2', type: 'tianling', zoneId: 'bamboo_forest', x: -44.5, z: -11.5 },
  { id: 'herb_bamboo_3', type: 'nichang', zoneId: 'bamboo_forest', x: -54.0, z: -22.5 },
  { id: 'herb_bamboo_4', type: 'lingzhi', zoneId: 'bamboo_forest', x: -49.0, z: -34.0 },
  { id: 'herb_bamboo_5', type: 'tianling', zoneId: 'bamboo_forest', x: -36.0, z: -31.5 },
  { id: 'herb_bamboo_6', type: 'nichang', zoneId: 'bamboo_forest', x: -61.5, z: -12.0 },

  // 碧波灵潭（4 株）
  { id: 'herb_pond_1', type: 'nichang', zoneId: 'jade_pond', x: 31.5, z: -7.5 },
  { id: 'herb_pond_2', type: 'lingzhi', zoneId: 'jade_pond', x: 44.0, z: -33.5 },
  { id: 'herb_pond_3', type: 'tianling', zoneId: 'jade_pond', x: 58.5, z: -2.5 },
  { id: 'herb_pond_4', type: 'nichang', zoneId: 'jade_pond', x: 37.5, z: -27.5 },

  // 血色禁地祭坛外围（2 株）
  { id: 'herb_altar_1', type: 'lingzhi', zoneId: 'blood_altar', x: -19.5, z: -66.5 },
  { id: 'herb_altar_2', type: 'tianling', zoneId: 'blood_altar', x: 19.5, z: -67.5 },
];

const HERB_RESPAWN_SECONDS = 45;

/**
 * 构建大规模实例化植被（青竹林、黄枫树、苍松、奇石）、天地灵气光尘与 15 株可采集/催熟 3D 灵草
 */
export function buildSpiritFlora(uniforms: WorldShaderUniforms): SpiritFloraResult {
  const group = new THREE.Group();
  group.name = 'SpiritFloraGroup';

  const rng = createSeededRng(20260718);
  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. 大规模 InstancedMesh 青竹林（青竹灵林核心 + 山谷点缀）
  // =========================================================================
  const bambooStalks: Array<{ x: number; y: number; z: number; h: number; r: number; leanX: number; leanZ: number; yaw: number }> = [];
  const bambooTarget = 340;
  let attempts = 0;

  while (bambooStalks.length < bambooTarget && attempts < 2600) {
    attempts++;
    // 78% 集中在青竹灵林 (-45, -20) 周围，22% 散布在西坡与山道周边
    const inBambooZone = rng() < 0.78;
    let x: number;
    let z: number;
    if (inBambooZone) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 37;
      x = -45 + Math.cos(ang) * rad;
      z = -20 + Math.sin(ang) * rad;
    } else {
      x = (rng() - 0.5) * 175;
      z = -75 + rng() * 120;
    }

    if (isFloraForbidden(x, z)) continue;
    // 避开血色禁地近处
    if (Math.hypot(x, z + 85) < 42) continue;

    const y = getTerrainHeight(x, z);
    const h = 6.2 + rng() * 6.8;
    const r = 0.14 + rng() * 0.1;
    bambooStalks.push({
      x,
      y,
      z,
      h,
      r,
      leanX: (rng() - 0.5) * 0.14,
      leanZ: (rng() - 0.5) * 0.14,
      yaw: rng() * Math.PI * 2,
    });
  }

  const stalkGeo = scultaAssets.getMergedGeometry('bamboo_stalk');
  const stalkMat = new THREE.MeshStandardNodeMaterial({
    color: '#469e63',
    roughness: 0.58,
    metalness: 0.05,
    vertexColors: stalkGeo.hasAttribute('color'),
  });
  const bambooMesh = new THREE.InstancedMesh(stalkGeo, stalkMat, bambooStalks.length);
  bambooMesh.name = 'InstancedBambooStalks';
  bambooMesh.castShadow = true;
  bambooMesh.receiveShadow = true;

  // 每根竹子配 2 簇 Sculta 飘逸竹叶冠
  const leafClusterCount = bambooStalks.length * 2;
  const leafGeo = scultaAssets.getMergedGeometry('bamboo_canopy');
  const leafMat = new THREE.MeshStandardNodeMaterial({
    color: '#348a54',
    roughness: 0.7,
    metalness: 0.04,
    vertexColors: leafGeo.hasAttribute('color'),
  });
  const bambooLeafMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafClusterCount);
  bambooLeafMesh.name = 'InstancedBambooLeaves';
  bambooLeafMesh.castShadow = true;

  const tintColor = new THREE.Color();
  bambooStalks.forEach((b, idx) => {
    dummy.position.set(b.x, b.y - 0.25, b.z);
    dummy.rotation.set(b.leanX, b.yaw, b.leanZ);
    dummy.scale.set(b.r, b.h, b.r);
    dummy.updateMatrix();
    bambooMesh.setMatrixAt(idx, dummy.matrix);

    tintColor.setHSL(0.37 + ((idx * 17) % 9) * 0.006, 0.48, 0.36 + ((idx * 13) % 7) * 0.02);
    bambooMesh.setColorAt(idx, tintColor);

    // 顶部两层蓬松竹叶簇
    for (let layer = 0; layer < 2; layer++) {
      const topFrac = layer === 0 ? 0.78 : 0.96;
      const lx = b.x + Math.sin(b.leanZ) * b.h * topFrac;
      const lz = b.z + Math.sin(b.leanX) * b.h * topFrac;
      const ly = b.y + b.h * topFrac;
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0.15 * (layer - 0.5), b.yaw + layer * 1.4, -0.15 * (layer - 0.5));
      const ls = (layer === 0 ? 1.15 : 0.85) * (0.85 + ((idx + layer) % 4) * 0.12);
      dummy.scale.set(ls, ls * 0.72, ls);
      dummy.updateMatrix();
      const leafIdx = idx * 2 + layer;
      bambooLeafMesh.setMatrixAt(leafIdx, dummy.matrix);
      tintColor.setHSL(0.38 + ((idx + layer) % 6) * 0.008, 0.52, 0.31 + layer * 0.05);
      bambooLeafMesh.setColorAt(leafIdx, tintColor);
    }
  });
  bambooMesh.instanceMatrix.needsUpdate = true;
  if (bambooMesh.instanceColor) bambooMesh.instanceColor.needsUpdate = true;
  bambooLeafMesh.instanceMatrix.needsUpdate = true;
  if (bambooLeafMesh.instanceColor) bambooLeafMesh.instanceColor.needsUpdate = true;
  group.add(bambooMesh, bambooLeafMesh);

  // =========================================================================
  // 2. 实例化灵树：金红黄枫树（呼应黄枫谷）+ 苍翠古松
  // =========================================================================
  interface TreeSpot {
    x: number;
    y: number;
    z: number;
    scale: number;
    yaw: number;
    isMaple: boolean;
  }
  const trees: TreeSpot[] = [];
  attempts = 0;
  while (trees.length < 96 && attempts < 2200) {
    attempts++;
    const x = (rng() - 0.5) * 215;
    const z = -115 + rng() * 175;
    if (isFloraForbidden(x, z)) continue;
    // 避开青竹林最核心
    if (Math.hypot(x + 45, z + 20) < 22) continue;

    const y = getTerrainHeight(x, z);
    const distPeak = Math.hypot(x, z);
    // 主峰周边 60m 内以金红黄枫为主，远山以苍松为主
    const isMaple = distPeak < 58 ? rng() < 0.72 : rng() < 0.25;
    trees.push({
      x,
      y,
      z,
      scale: 0.85 + rng() * 0.85,
      yaw: rng() * Math.PI * 2,
      isMaple,
    });
  }

  const trunkGeo = scultaAssets.getMergedGeometry('tree_trunk');
  const trunkMat = new THREE.MeshStandardNodeMaterial({
    color: '#4d382b',
    roughness: 0.88,
    vertexColors: trunkGeo.hasAttribute('color'),
  });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const mapleTrees = trees.filter((t) => t.isMaple);
  const pineTrees = trees.filter((t) => !t.isMaple);

  const mapleCanopyGeo = scultaAssets.getMergedGeometry('maple_canopy');
  const mapleMat = new THREE.MeshStandardNodeMaterial({
    color: '#e28f3b',
    roughness: 0.72,
    vertexColors: mapleCanopyGeo.hasAttribute('color'),
  });
  const mapleInst = new THREE.InstancedMesh(mapleCanopyGeo, mapleMat, Math.max(1, mapleTrees.length * 2));
  mapleInst.castShadow = true;

  const pineCanopyGeo = scultaAssets.getMergedGeometry('pine_canopy');
  const pineMat = new THREE.MeshStandardNodeMaterial({
    color: '#265c44',
    roughness: 0.78,
    vertexColors: pineCanopyGeo.hasAttribute('color'),
  });
  const pineInst = new THREE.InstancedMesh(pineCanopyGeo, pineMat, Math.max(1, pineTrees.length * 2));
  pineInst.castShadow = true;

  trees.forEach((t, idx) => {
    dummy.position.set(t.x, t.y - 0.2, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;

  mapleTrees.forEach((t, idx) => {
    for (let k = 0; k < 2; k++) {
      dummy.position.set(
        t.x + (k === 0 ? 0 : Math.cos(t.yaw) * 1.15 * t.scale),
        t.y + (4.2 + k * 1.35) * t.scale,
        t.z + (k === 0 ? 0 : Math.sin(t.yaw) * 1.15 * t.scale)
      );
      dummy.rotation.set(0.2 * k, t.yaw + k, 0);
      const s = t.scale * (k === 0 ? 1.05 : 0.78);
      dummy.scale.set(s * 1.25, s * 0.78, s * 1.25);
      dummy.updateMatrix();
      const mIdx = idx * 2 + k;
      mapleInst.setMatrixAt(mIdx, dummy.matrix);
      // 鎏金与枫红渐变
      tintColor.setHSL(0.065 + ((idx + k) % 5) * 0.015, 0.76, 0.48 + k * 0.06);
      mapleInst.setColorAt(mIdx, tintColor);
    }
  });
  mapleInst.instanceMatrix.needsUpdate = true;
  if (mapleInst.instanceColor) mapleInst.instanceColor.needsUpdate = true;

  pineTrees.forEach((t, idx) => {
    for (let k = 0; k < 2; k++) {
      dummy.position.set(t.x, t.y + (4.4 + k * 2.1) * t.scale, t.z);
      dummy.rotation.set(0, t.yaw + k * 0.6, 0);
      const s = t.scale * (k === 0 ? 1.05 : 0.74);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      const pIdx = idx * 2 + k;
      pineInst.setMatrixAt(pIdx, dummy.matrix);
      tintColor.setHSL(0.42 + ((idx + k) % 5) * 0.01, 0.44, 0.24 + k * 0.04);
      pineInst.setColorAt(pIdx, tintColor);
    }
  });
  pineInst.instanceMatrix.needsUpdate = true;
  if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;

  group.add(trunkInst);
  if (mapleTrees.length > 0) group.add(mapleInst);
  if (pineTrees.length > 0) group.add(pineInst);

  // =========================================================================
  // 3. 实例化山间奇石（130 块青灰/墨崖太湖石）
  // =========================================================================
  const rockGeo = scultaAssets.getMergedGeometry('spirit_rock');
  const rockMat = new THREE.MeshStandardNodeMaterial({
    color: '#5b6f70',
    roughness: 0.86,
    metalness: 0.08,
    vertexColors: rockGeo.hasAttribute('color'),
  });
  const rockSpots: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number }> = [];
  attempts = 0;
  while (rockSpots.length < 130 && attempts < 1500) {
    attempts++;
    const x = (rng() - 0.5) * 210;
    const z = -115 + rng() * 175;
    if (isFloraForbidden(x, z)) continue;
    const y = getTerrainHeight(x, z);
    rockSpots.push({
      x,
      y: y - 0.15,
      z,
      sx: 0.8 + rng() * 2.4,
      sy: 0.65 + rng() * 2.1,
      sz: 0.8 + rng() * 2.3,
      yaw: rng() * Math.PI * 2,
    });
  }

  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
  rockInst.name = 'InstancedSpiritRocks';
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockSpots.forEach((r, idx) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(rng() * 0.5, r.yaw, rng() * 0.5);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
    const inBlood = Math.hypot(r.x, r.z + 85) < 42;
    tintColor.set(inBlood ? '#33242b' : idx % 3 === 0 ? '#4d6063' : '#657877');
    rockInst.setColorAt(idx, tintColor);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  group.add(rockInst);

  // =========================================================================
  // 4. 天地灵气光尘粒子（InstancedMesh + TSL 飘浮闪烁，双后端清晰发光）
  // =========================================================================
  const dustCount = 380;
  const dustGeo = new THREE.OctahedronGeometry(0.14, 0);
  const dustMat = createQiDustMaterial(uniforms);
  const dustInst = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
  dustInst.name = 'AmbientSpiritQiDust';
  dustInst.frustumCulled = false;

  for (let i = 0; i < dustCount; i++) {
    const x = (rng() - 0.5) * (WORLD_HALF_SIZE * 1.45);
    const z = -112 + rng() * 155;
    const baseY = Math.max(WATER_LEVEL + 0.5, getTerrainHeight(x, z));
    const y = baseY + 1.2 + rng() * 16.5;
    const s = 0.55 + rng() * 1.15;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    dustInst.setMatrixAt(i, dummy.matrix);
  }
  dustInst.instanceMatrix.needsUpdate = true;
  group.add(dustInst);

  // =========================================================================
  // 5. 可采集灵草与掌天瓶催熟系统（15 株 3D 发光仙草）
  // =========================================================================
  const herbsGroup = new THREE.Group();
  herbsGroup.name = 'CollectibleSpiritHerbs';
  const herbNodes: HerbVisualNode[] = [];
  const herbMap = new Map<string, HerbVisualNode>();

  const stemMat = new THREE.MeshStandardNodeMaterial({ color: '#2e8b57', roughness: 0.55 });
  stemMat.userData.scultaShared = true;
  const pillarGeo = new THREE.CylinderGeometry(0.32, 0.85, 5.2, 12, 1, true);
  pillarGeo.translate(0, 2.6, 0);
  const pillarMat = new THREE.MeshBasicNodeMaterial({
    color: '#62ffb8',
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  HERB_PLACEMENTS.forEach((spec, idx) => {
    const meta = HERB_METADATA[spec.type];
    const groundY = Math.max(WATER_LEVEL + 0.25, getTerrainHeight(spec.x, spec.z));

    const herbData: SpiritHerb = {
      id: spec.id,
      type: spec.type,
      name: meta.name,
      position: { x: spec.x, y: groundY, z: spec.z },
      zoneId: spec.zoneId,
      qiValue: meta.qiValue,
      ageYears: meta.ageYears,
      isMatured: false,
      collected: false,
      respawnTimer: 0,
    };

    const root = new THREE.Group();
    root.position.set(spec.x, groundY, spec.z);
    root.name = `Herb_${spec.id}`;

    const maturedUniform = uniform(0);
    const activeUniform = uniform(1);

    // 底座 TSL 聚灵光环
    const auraGeo = new THREE.PlaneGeometry(2.6, 2.6);
    auraGeo.rotateX(-Math.PI / 2);
    const auraMat = createHerbAuraMaterial(meta.auraColor, maturedUniform, activeUniform);
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.position.y = 0.08;
    root.add(auraMesh);

    // 掌天瓶催熟爆发翠绿扩散光环（初始隐藏）
    const burstMat = new THREE.MeshBasicNodeMaterial({
      color: '#5aff9e',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.35, 28), burstMat);
    burstRing.rotation.x = -Math.PI / 2;
    burstRing.position.y = 0.25;
    burstRing.visible = false;
    root.add(burstRing);

    // 催熟千年灵药专属柔和灵气光柱
    const maturedPillar = new THREE.Mesh(pillarGeo, pillarMat);
    maturedPillar.visible = false;
    root.add(maturedPillar);

    // 灵草本体 3D 造型（Sculta 参数化模型）
    const blossomMat = new THREE.MeshStandardNodeMaterial({
      color: meta.primaryHex,
      emissive: meta.emissiveHex,
      emissiveIntensity: 1.05,
      roughness: 0.26,
      metalness: 0.12,
    });
    const herbAssetId = spec.type === 'nichang' ? 'herb_nichang' : spec.type === 'tianling' ? 'herb_tianling' : 'herb_lingzhi';
    const plantGroup = scultaAssets.clone(herbAssetId, {
      castShadow: true,
      materialOverrides: {
        herb_stem: stemMat,
        [herbAssetId]: blossomMat,
        spirit_orb: blossomMat,
      },
    });
    plantGroup.position.y = 0.15;

    root.add(plantGroup);
    herbsGroup.add(root);

    const node: HerbVisualNode = {
      data: herbData,
      baseQiValue: meta.qiValue,
      baseAgeYears: meta.ageYears,
      root,
      plantGroup,
      burstRing,
      burstMat,
      maturedPillar,
      maturedUniform,
      activeUniform,
      burstTimer: 0,
      phase: idx * 0.85,
    };
    herbNodes.push(node);
    herbMap.set(spec.id, node);
  });

  group.add(herbsGroup);

  const syncVisualState = (node: HerbVisualNode): void => {
    if (node.data.collected) {
      node.activeUniform.value = 0.08;
      node.maturedUniform.value = 0;
      node.maturedPillar.visible = false;
      node.plantGroup.scale.setScalar(0.34);
    } else if (node.data.isMatured) {
      node.activeUniform.value = 1.0;
      node.maturedUniform.value = 1.0;
      node.maturedPillar.visible = true;
      node.plantGroup.scale.setScalar(1.38);
    } else {
      node.activeUniform.value = 1.0;
      node.maturedUniform.value = 0;
      node.maturedPillar.visible = false;
      node.plantGroup.scale.setScalar(1.0);
    }
  };

  return {
    group,
    getHerbs: () => herbNodes.map((n) => n.data),
    collectHerb: (id: string) => {
      const node = herbMap.get(id);
      if (!node || node.data.collected) return null;
      node.data.collected = true;
      node.data.respawnTimer = HERB_RESPAWN_SECONDS;
      syncVisualState(node);
      return node.data;
    },
    respawnOrMatureHerb: (id: string) => {
      const node = herbMap.get(id);
      if (!node) return null;
      node.data.collected = false;
      node.data.respawnTimer = 0;
      node.data.isMatured = true;
      node.data.ageYears = 1000;
      node.data.qiValue = Math.round(node.baseQiValue * 1.35);
      node.burstTimer = 1.8;
      node.burstRing.visible = true;
      syncVisualState(node);
      return node.data;
    },
    resetHerbs: () => {
      for (const node of herbNodes) {
        node.data.collected = false;
        node.data.respawnTimer = 0;
        node.data.isMatured = false;
        node.data.ageYears = node.baseAgeYears;
        node.data.qiValue = node.baseQiValue;
        node.burstTimer = 0;
        node.burstRing.visible = false;
        syncVisualState(node);
      }
    },
    update: (dt: number, elapsed: number) => {
      for (const node of herbNodes) {
        // 采集后的再生倒计时
        if (node.data.collected) {
          node.data.respawnTimer = Math.max(0, node.data.respawnTimer - dt);
          if (node.data.respawnTimer <= 0) {
            node.data.collected = false;
            node.data.isMatured = false;
            node.data.ageYears = node.baseAgeYears;
            node.data.qiValue = node.baseQiValue;
            syncVisualState(node);
          }
        } else {
          // 灵株优雅旋转与悬浮呼吸
          const bobAmp = node.data.isMatured ? 0.22 : 0.14;
          const rotSpeed = node.data.isMatured ? 1.25 : 0.72;
          node.plantGroup.position.y = 0.22 + Math.sin(elapsed * 2.2 + node.phase) * bobAmp;
          node.plantGroup.rotation.y = elapsed * rotSpeed + node.phase;

          if (node.data.isMatured) {
            const pScale = 0.92 + Math.sin(elapsed * 3.5 + node.phase) * 0.12;
            node.maturedPillar.scale.set(pScale, 1, pScale);
            node.maturedPillar.rotation.y = -elapsed * 0.8;
          }
        }

        // 掌天瓶催熟瞬间翠绿光环爆发动画
        if (node.burstTimer > 0) {
          node.burstTimer = Math.max(0, node.burstTimer - dt);
          const progress = 1 - node.burstTimer / 1.8;
          const ringScale = 0.6 + progress * 4.8;
          node.burstRing.scale.set(ringScale, ringScale, 1);
          node.burstRing.position.y = 0.22 + progress * 2.4;
          node.burstMat.opacity = Math.max(0, (1 - progress) * 0.95);
          if (node.burstTimer <= 0) {
            node.burstRing.visible = false;
          }
        }
      }
    },
  };
}
