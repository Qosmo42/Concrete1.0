import * as THREE from 'three/webgpu';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import type { Vec3Like } from '../types/game';
import {
  BLOOD_ALTAR_PLATEAU_Y,
  getTerrainHeight,
  HUANGFENG_PLATEAU_Y,
  WATER_LEVEL,
} from './TerrainMath';
import {
  createBaguaArrayMaterial,
  createBloodSealMaterial,
  createSpiritCrystalMaterial,
  type WorldShaderUniforms,
} from './shaders';

export interface SectArchitectureResult {
  group: THREE.Group;
  altarPosition: Vec3Like;
  stelePosition: Vec3Like;
  update: (dt: number, elapsed: number) => void;
}

/**
 * 构建三大宗门/禁地建筑与奇观地标（全部采用 Sculta 严密流形参数化 GLB 模型）：
 * 1. 黄枫谷主峰玉台：汉白玉双层八卦台、蟠龙玉柱与镂空石灯笼、飞檐琉璃牌坊、观星亭、青元传功石碑
 * 2. 碧波灵潭：缺口荷叶、层瓣白玉莲花、湖心聚灵水晶簇、观潭木石栈桥
 * 3. 血色禁地祭坛：黑曜石圆坛、TSL 血煞禁制法阵、8 根完整/斜断玄黑巨柱与漂浮血煞魔晶
 */
export function buildSectArchitecture(uniforms: WorldShaderUniforms): SectArchitectureResult {
  const group = new THREE.Group();
  group.name = 'SectArchitectureGroup';

  const bloodRuneRingMat = new THREE.MeshBasicNodeMaterial({
    color: '#ff3456',
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const jadeCrystalMat = createSpiritCrystalMaterial('#36d9e8', '#68fff0', 1.3);
  jadeCrystalMat.userData.scultaShared = true;
  const bloodCrystalMat = createSpiritCrystalMaterial('#8c1028', '#ff2d52', 1.55);
  bloodCrystalMat.userData.scultaShared = true;
  const orbGlowMat = createSpiritCrystalMaterial('#76ffcf', '#70ffd4', 1.45);
  orbGlowMat.userData.scultaShared = true;

  const animatedSpinners: Array<{ obj: THREE.Object3D; baseY: number; speed: number; amp: number; phase: number }> = [];

  // =========================================================================
  // 1. 黄枫谷主峰玉台 (0, HUANGFENG_PLATEAU_Y, 0)
  // =========================================================================
  const peakGroup = new THREE.Group();
  peakGroup.name = 'HuangfengPeakComplex';
  const py = HUANGFENG_PLATEAU_Y;

  // 汉白玉双层八角玉台（顶面 z=0.22 位于 py + 0.14，低于八卦阵盘 py + 0.17）
  const terrace = scultaAssets.clone('huangfeng_terrace', { receiveShadow: true });
  terrace.position.set(0, py - 0.08, 0);
  peakGroup.add(terrace);

  // TSL 八卦聚灵阵盘
  const baguaPlane = new THREE.PlaneGeometry(21.6, 21.6);
  baguaPlane.rotateX(-Math.PI / 2);
  const baguaMesh = new THREE.Mesh(baguaPlane, createBaguaArrayMaterial(uniforms));
  baguaMesh.name = 'HuangfengBaguaArray';
  baguaMesh.position.set(0, py + 0.17, 0);
  peakGroup.add(baguaMesh);

  // 四方/八方古朴石柱与石灯笼（避开北、西、东、南主出入口）
  const pillarAngles = [
    Math.PI * 0.18,
    Math.PI * 0.34,
    Math.PI * 0.66,
    Math.PI * 0.82,
    Math.PI * 1.18,
    Math.PI * 1.34,
    Math.PI * 1.66,
    Math.PI * 1.82,
  ];
  pillarAngles.forEach((ang, idx) => {
    const isMajorPillar = idx % 2 === 0;
    const radius = isMajorPillar ? 15.6 : 14.8;
    const px = Math.cos(ang) * radius;
    const pz = Math.sin(ang) * radius;

    if (isMajorPillar) {
      const pGroup = new THREE.Group();
      pGroup.position.set(px, py, pz);

      const pillar = scultaAssets.clone('jade_pillar', { castShadow: true, receiveShadow: true });
      pGroup.add(pillar);

      // 柱顶悬浮发光灵珠（带星轨金环）
      const orb = scultaAssets.clone('spirit_orb', {
        materialOverrides: { spirit_orb: orbGlowMat },
      });
      orb.position.y = 7.22;
      pGroup.add(orb);
      animatedSpinners.push({ obj: orb, baseY: 7.22, speed: 1.4, amp: 0.18, phase: idx * 0.9 });

      peakGroup.add(pGroup);
    } else {
      const lantern = scultaAssets.clone('stone_lantern', { castShadow: true, receiveShadow: true });
      lantern.position.set(px, py, pz);
      lantern.rotation.y = -ang;
      peakGroup.add(lantern);
    }
  });

  // 飞檐琉璃宗门牌坊（主峰北侧出口 (0, py, -19.2)，朝向血色禁地通道）
  const archway = scultaAssets.clone('sect_archway', { castShadow: true, receiveShadow: true });
  archway.name = 'HuangfengSectArchway';
  archway.position.set(0, py, -19.2);
  peakGroup.add(archway);

  // 主峰东南侧观星亭 (16, py, 12)
  const pavilion = new THREE.Group();
  pavilion.name = 'StarGazingPavilion';
  const pavY = getTerrainHeight(16, 12);
  pavilion.position.set(16, pavY, 12);

  const pavModel = scultaAssets.clone('stargazing_pavilion', { castShadow: true, receiveShadow: true });
  pavilion.add(pavModel);

  const starOrb = scultaAssets.clone('spirit_orb', {
    materialOverrides: { spirit_orb: orbGlowMat },
  });
  starOrb.scale.setScalar(1.08);
  starOrb.position.y = 2.05;
  pavilion.add(starOrb);
  animatedSpinners.push({ obj: starOrb, baseY: 2.05, speed: 1.6, amp: 0.22, phase: 2.1 });

  peakGroup.add(pavilion);

  // 主峰东北侧：青元传功石碑（可交互 stele）
  const steleX = 10.5;
  const steleZ = -6.5;
  const steleY = getTerrainHeight(steleX, steleZ);
  const steleGroup = new THREE.Group();
  steleGroup.name = 'QingyuanCultivationStele';
  steleGroup.position.set(steleX, steleY, steleZ);
  steleGroup.rotation.y = -Math.PI * 0.24;

  const steleModel = scultaAssets.clone('cultivation_stele', { castShadow: true, receiveShadow: true });
  steleGroup.add(steleModel);

  // 发光青金碑文光板（置于石碑正面凹龛内）
  const inscriptionMat = createSpiritCrystalMaterial('#2cd99b', '#62ffc9', 1.35);
  const inscription = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 2.95), inscriptionMat);
  inscription.position.set(0, 2.52, 0.28);
  steleGroup.add(inscription);

  // 碑顶悬浮青元剑意菱印
  const steleSigil = scultaAssets.clone('stele_sigil', {
    materialOverrides: { spirit_orb: orbGlowMat },
  });
  steleSigil.position.y = 5.65;
  steleGroup.add(steleSigil);
  animatedSpinners.push({ obj: steleSigil, baseY: 5.65, speed: 1.9, amp: 0.2, phase: 0.6 });

  peakGroup.add(steleGroup);
  group.add(peakGroup);

  // =========================================================================
  // 2. 碧波灵潭景观 (48, WATER_LEVEL, -15)
  // =========================================================================
  const pondGroup = new THREE.Group();
  pondGroup.name = 'JadePondLandmarks';

  // 湖心聚灵水晶簇（置于湖心微岛 (50, 0.35, -15)）
  const crystalCluster = scultaAssets.clone('jade_crystal_cluster', {
    castShadow: true,
    receiveShadow: true,
    materialOverrides: { jade_crystal: jadeCrystalMat },
  });
  crystalCluster.position.set(50, getTerrainHeight(50, -15) + 0.1, -15);
  pondGroup.add(crystalCluster);

  // 浮莲荷叶与发光白玉莲花（分布于碧波灵潭水面）
  const padMat = new THREE.MeshStandardNodeMaterial({
    color: '#2e8c57',
    roughness: 0.62,
    metalness: 0.05,
  });
  const lotusMat = new THREE.MeshStandardNodeMaterial({
    color: '#fff4f8',
    emissive: '#ff9ec8',
    emissiveIntensity: 0.72,
    roughness: 0.32,
  });
  lotusMat.userData.scultaShared = true;

  const padPositions: Array<[number, number, number, boolean]> = [
    [41.5, -12.0, 1.25, true],
    [43.2, -10.5, 0.95, false],
    [44.6, -19.2, 1.35, true],
    [46.8, -21.0, 1.0, false],
    [53.5, -10.2, 1.4, true],
    [55.6, -12.4, 1.05, false],
    [54.2, -20.8, 1.3, true],
    [40.4, -17.6, 1.15, true],
    [47.5, -8.8, 1.2, false],
    [51.2, -22.5, 1.1, true],
    [42.8, -21.4, 0.9, false],
    [56.4, -17.2, 1.25, true],
  ];

  const padGeo = scultaAssets.getMergedGeometry('lotus_pad');
  const padInst = new THREE.InstancedMesh(padGeo, padMat, padPositions.length);
  padInst.name = 'LotusPadsInstanced';
  padInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  padPositions.forEach(([lx, lz, scale, hasFlower], idx) => {
    dummy.position.set(lx, WATER_LEVEL + 0.02, lz);
    dummy.rotation.set(0, lx * 0.7 + lz, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    padInst.setMatrixAt(idx, dummy.matrix);

    if (hasFlower) {
      const lotus = scultaAssets.clone('lotus_flower', {
        materialOverrides: { lotus_petal: lotusMat },
      });
      lotus.position.set(lx, WATER_LEVEL + 0.08, lz);
      lotus.rotation.y = idx * 0.8;
      pondGroup.add(lotus);
    }
  });
  padInst.instanceMatrix.needsUpdate = true;
  pondGroup.add(padInst);

  // 西岸观潭木石栈桥 (34.5, WATER_LEVEL + 0.85, -13.8)
  const dock = scultaAssets.clone('pond_dock', { castShadow: true, receiveShadow: true });
  dock.position.set(34.5, WATER_LEVEL + 0.85, -13.8);
  dock.rotation.y = -0.18;
  pondGroup.add(dock);

  group.add(pondGroup);

  // =========================================================================
  // 3. 血色禁地祭坛 (0, BLOOD_ALTAR_PLATEAU_Y, -85)
  // =========================================================================
  const altarGroup = new THREE.Group();
  altarGroup.name = 'BloodAltarComplex';
  const ay = BLOOD_ALTAR_PLATEAU_Y;

  // 平坦开阔黑曜石祭坛圆盘（z0=0..0.18m）
  const altarDisc = scultaAssets.clone('blood_altar_disc', { receiveShadow: true });
  altarDisc.position.set(0, ay, -85);
  altarGroup.add(altarDisc);

  // TSL 血色禁制法阵（抬升至 ay + 0.20 避免与 0.18m 黑曜石台面产生 Z-fighting）
  const bloodSealGeo = new THREE.PlaneGeometry(32.5, 32.5);
  bloodSealGeo.rotateX(-Math.PI / 2);
  const bloodSealMesh = new THREE.Mesh(bloodSealGeo, createBloodSealMaterial(uniforms));
  bloodSealMesh.name = 'BloodAltarSealArray';
  bloodSealMesh.position.set(0, ay + 0.2, -85);
  altarGroup.add(bloodSealMesh);

  // 外围 8 根残破/完整玄黑巨柱（半径 25.8m，留出宽阔 BOSS 决战圆场）
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const rx = Math.cos(ang) * 25.8;
    const rz = -85 + Math.sin(ang) * 25.8;
    const pillarY = getTerrainHeight(rx, rz);

    const broken = i % 3 === 1;
    const pillarH = broken ? 7.6 + (i % 2) * 1.8 : 13.5 + (i % 3) * 1.4;

    const pGroup = new THREE.Group();
    pGroup.position.set(rx, pillarY, rz);

    const pillarModel = scultaAssets.clone(broken ? 'blood_pillar_broken' : 'blood_pillar', {
      castShadow: true,
      receiveShadow: true,
    });
    pillarModel.scale.y = broken ? pillarH / 8.4 : pillarH / 14.0;
    pillarModel.rotation.y = ang + i * 0.4;
    pGroup.add(pillarModel);

    // 柱身缠绕发光暗红禁制环
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.09, 8, 20), bloodRuneRingMat);
    runeRing.rotation.x = Math.PI / 2;
    runeRing.position.y = Math.min(pillarH * 0.68, 7.8);
    pGroup.add(runeRing);

    // 倒落残柱碎石块
    if (broken) {
      const fallen = scultaAssets.clone('blood_pillar_fallen', {
        castShadow: true,
        receiveShadow: true,
      });
      fallen.position.set(Math.cos(ang) * 2.8, 0.0, Math.sin(ang) * 2.8);
      fallen.rotation.y = ang;
      pGroup.add(fallen);
    }

    altarGroup.add(pGroup);
  }

  // 6 颗漂浮在祭坛高空外环的血煞魔晶
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const cx = Math.cos(ang) * 20.5;
    const cz = -85 + Math.sin(ang) * 20.5;
    const baseY = ay + 6.8 + (i % 2) * 1.9;

    const shard = scultaAssets.clone('blood_crystal', {
      castShadow: true,
      materialOverrides: { blood_crystal: bloodCrystalMat },
    });
    shard.position.set(cx, baseY, cz);
    altarGroup.add(shard);
    animatedSpinners.push({
      obj: shard,
      baseY,
      speed: 1.15 + (i % 3) * 0.25,
      amp: 0.65,
      phase: i * 1.05,
    });
  }

  // 血色禁地南侧残破石门双柱 (x = ±6.5, z = -58.5)
  for (const side of [-1, 1]) {
    const gx = side * 6.5;
    const gz = -58.5;
    const gy = getTerrainHeight(gx, gz);
    const gateCol = scultaAssets.clone('blood_gate_pillar', {
      castShadow: true,
      receiveShadow: true,
    });
    gateCol.position.set(gx, gy, gz);
    gateCol.rotation.z = side * -0.04;
    altarGroup.add(gateCol);

    const gateGem = scultaAssets.clone('blood_crystal', {
      materialOverrides: { blood_crystal: bloodCrystalMat },
    });
    gateGem.scale.setScalar(0.38);
    gateGem.position.set(gx, gy + 9.0, gz);
    altarGroup.add(gateGem);
    animatedSpinners.push({ obj: gateGem, baseY: gy + 9.0, speed: 1.5, amp: 0.25, phase: side + 2 });
  }

  group.add(altarGroup);

  return {
    group,
    altarPosition: { x: 0, y: py + 0.17, z: 0 },
    stelePosition: { x: steleX, y: steleY, z: steleZ },
    update: (_dt: number, elapsed: number) => {
      for (const item of animatedSpinners) {
        item.obj.rotation.y = elapsed * item.speed;
        item.obj.position.y = item.baseY + Math.sin(elapsed * item.speed * 1.3 + item.phase) * item.amp;
      }
    },
  };
}
