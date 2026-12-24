import * as THREE from 'three/webgpu';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import {
  createCloudSeaMaterial,
  createSkyDomeMaterial,
  createSpiritCrystalMaterial,
  type WorldShaderUniforms,
} from './shaders';

interface FloatingIslandEntry {
  group: THREE.Group;
  baseY: number;
  bobAmp: number;
  bobSpeed: number;
  phase: number;
  rotSpeed: number;
}

interface SpiritCraneEntry {
  group: THREE.Group;
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
  centerX: number;
  centerZ: number;
  orbitRadius: number;
  baseY: number;
  speed: number;
  phase: number;
}

export interface SkyAndCloudsResult {
  group: THREE.Group;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
}

/**
 * 构建仙侠天空穹顶、双层动态 TSL 云海与 Sculta 浮空仙山 / 高空灵鹤 / 宗门飞舟
 */
export function buildSkyAndClouds(uniforms: WorldShaderUniforms): SkyAndCloudsResult {
  const group = new THREE.Group();
  group.name = 'SkyAndCloudsGroup';

  // 1. TSL 仙侠天空穹顶（半径 420，始终小于相机 far=650，并跟随玩家水平位置）
  const skyGeo = new THREE.SphereGeometry(420, 48, 32);
  const skyMat = createSkyDomeMaterial(uniforms);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'XianxiaSkyDome';
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // 2. 双层 TSL 动态云海（在主峰周边与低谷翻涌流动）
  const cloudLowerGeo = new THREE.PlaneGeometry(540, 540, 72, 72);
  cloudLowerGeo.rotateX(-Math.PI / 2);
  const cloudLowerMat = createCloudSeaMaterial(uniforms, 0);
  const cloudLower = new THREE.Mesh(cloudLowerGeo, cloudLowerMat);
  cloudLower.name = 'CloudSeaLower';
  cloudLower.position.set(0, -4.6, -20);
  group.add(cloudLower);

  const cloudUpperGeo = new THREE.PlaneGeometry(520, 520, 60, 60);
  cloudUpperGeo.rotateX(-Math.PI / 2);
  const cloudUpperMat = createCloudSeaMaterial(uniforms, 1);
  const cloudUpper = new THREE.Mesh(cloudUpperGeo, cloudUpperMat);
  cloudUpper.name = 'CloudSeaUpper';
  cloudUpper.position.set(0, -1.9, -20);
  group.add(cloudUpper);

  // 3. 远景奇观：6 座 Sculta 浮空仙山
  const islandSpecs = [
    { x: -102, y: 34, z: -92, scale: 1.35, hasPavilion: true, phase: 0.2 },
    { x: 108, y: 39, z: -82, scale: 1.45, hasPavilion: true, phase: 1.4 },
    { x: -118, y: 27, z: 32, scale: 1.1, hasPavilion: false, phase: 2.5 },
    { x: 112, y: 30, z: 46, scale: 1.18, hasPavilion: true, phase: 3.7 },
    { x: -16, y: 46, z: -158, scale: 1.65, hasPavilion: true, phase: 4.8 },
    { x: 56, y: 26, z: 106, scale: 0.96, hasPavilion: false, phase: 5.4 },
  ];

  const crystalMat = createSpiritCrystalMaterial('#47f0d2', '#5cffdb', 1.25);
  crystalMat.userData.scultaShared = true;

  const floatingIslands: FloatingIslandEntry[] = [];

  for (const spec of islandSpecs) {
    const island = scultaAssets.clone(
      spec.hasPavilion ? 'floating_island_pavilion' : 'floating_island_bare',
      {
        materialOverrides: { jade_crystal: crystalMat },
      }
    );
    island.position.set(spec.x, spec.y, spec.z);
    island.scale.setScalar(spec.scale);
    group.add(island);

    floatingIslands.push({
      group: island,
      baseY: spec.y,
      bobAmp: 1.4 + (spec.phase % 1) * 0.9,
      bobSpeed: 0.42 + (spec.phase % 0.5) * 0.3,
      phase: spec.phase,
      rotSpeed: (spec.phase % 2 > 1 ? 1 : -1) * 0.028,
    });
  }

  // 4. 高空盘旋 Sculta 丹顶灵鹤群（6 只）
  const cranes: SpiritCraneEntry[] = [];
  for (let i = 0; i < 6; i++) {
    const crane = new THREE.Group();
    const body = scultaAssets.clone('spirit_crane_body');
    const leftWing = scultaAssets.clone('spirit_crane_wing_left');
    const rightWing = scultaAssets.clone('spirit_crane_wing_right');
    crane.add(body, leftWing, rightWing);
    group.add(crane);

    cranes.push({
      group: crane,
      leftWing,
      rightWing,
      centerX: i % 2 === 0 ? -12 : 18,
      centerZ: -28 - (i % 3) * 18,
      orbitRadius: 34 + i * 9,
      baseY: 28 + (i % 3) * 6.5,
      speed: 0.14 + (i % 3) * 0.035,
      phase: i * 1.15,
    });
  }

  // 5. 远空巡游 Sculta 宗门灵舟
  const airship = new THREE.Group();
  airship.name = 'SectSpiritBoat';
  const boatModel = scultaAssets.clone('sect_spirit_boat', {
    materialOverrides: { jade_crystal: crystalMat },
  });
  airship.add(boatModel);

  const wakeMat = new THREE.MeshBasicNodeMaterial({
    color: '#62ffd8',
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const wake = new THREE.Mesh(new THREE.ConeGeometry(0.9, 6.2, 8), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.25, -7.2);
  airship.add(wake);

  group.add(airship);

  return {
    group,
    update: (_dt: number, elapsed: number, playerPos: THREE.Vector3) => {
      skyDome.position.set(playerPos.x, 0, playerPos.z);

      for (const isl of floatingIslands) {
        isl.group.position.y = isl.baseY + Math.sin(elapsed * isl.bobSpeed + isl.phase) * isl.bobAmp;
        isl.group.rotation.y = elapsed * isl.rotSpeed;
      }

      for (const c of cranes) {
        const ang = elapsed * c.speed + c.phase;
        const nx = c.centerX + Math.cos(ang) * c.orbitRadius;
        const nz = c.centerZ + Math.sin(ang) * c.orbitRadius;
        const ny = c.baseY + Math.sin(elapsed * 0.7 + c.phase) * 1.6;
        c.group.position.set(nx, ny, nz);
        const tx = -Math.sin(ang);
        const tz = Math.cos(ang);
        c.group.rotation.y = Math.atan2(tx, tz);
        c.group.rotation.z = -0.22;

        const flap = Math.sin(elapsed * 5.2 + c.phase * 2.0) * 0.46;
        c.leftWing.rotation.z = flap;
        c.rightWing.rotation.z = -flap;
      }

      const shipAng = elapsed * 0.065 + 0.9;
      const sx = Math.cos(shipAng) * 96;
      const sz = -32 + Math.sin(shipAng) * 86;
      const sy = 44 + Math.sin(elapsed * 0.5) * 2.1;
      airship.position.set(sx, sy, sz);
      airship.rotation.y = Math.atan2(-Math.sin(shipAng) * 96, Math.cos(shipAng) * 86);
      wake.scale.set(1, 0.85 + Math.sin(elapsed * 5.5) * 0.2, 1);
    },
  };
}
